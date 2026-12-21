"""
Making GymPulse easy for new people: per-person app settings (simple mode, welcome done,
tips seen, reminders), photos of your own gym's machines shared with everyone, the family
weekly goal, and reminders on workout days and for logging food.
"""

import datetime as dt
import io
import json
import os
import re
import time

from flask import g, jsonify, request, send_file

SCHEMA = """
CREATE TABLE IF NOT EXISTS ui_prefs(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS machine_photos(
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at INTEGER NOT NULL
);
"""
MIGRATIONS = (("profiles", "step_cal", "INTEGER DEFAULT 1"), ("machine_photos", "kind", "TEXT DEFAULT ''"),
              ("machine_photos", "category", "TEXT DEFAULT ''"))

DEFAULTS = {"simple": True, "welcomed": False, "tips": [], "remind_workout": True, "workout_time": "17:00",
            "remind_food": True, "food_time": "19:30", "sent": {}}


def key_for(name):
    """'Seated Leg Press Machine' and 'seated leg press' share a photo."""
    k = re.sub(r"[^a-z0-9]+", " ", (name or "").lower()).strip()
    k = re.sub(r"\b(machine|the|a)\b", " ", k)
    return re.sub(r"\s+", "-", k.strip())[:60]


def hm(v, default):
    m = re.match(r"^(\d{1,2}):(\d{2})$", v or "")
    if not m:
        m = re.match(r"^(\d{1,2}):(\d{2})$", default)
    return int(m.group(1)), int(m.group(2))


def register(app, h):
    db, rows, one, err, body, num, text = h.db, h.rows, h.one, h.err, h.body, h.num, h.text
    login_required, now = h.login_required, h.now
    mp_dir = os.path.join(h.data_dir, "machines")
    os.makedirs(mp_dir, exist_ok=True)

    # ================= per-person app settings =================
    def prefs_for(uid, conn=None):
        r = (conn.execute("SELECT data FROM ui_prefs WHERE user_id=?", (uid,)).fetchone() if conn
             else one("SELECT data FROM ui_prefs WHERE user_id=?", (uid,)))
        try:
            data = json.loads(r[0] if conn else r["data"]) if r else {}
        except (ValueError, TypeError):
            data = {}
        out = dict(DEFAULTS)
        out.update(data)
        return out

    def save_prefs(uid, p, conn=None):
        p = {k: p[k] for k in DEFAULTS if k in p}
        (conn or db()).execute("INSERT OR REPLACE INTO ui_prefs(user_id,data) VALUES(?,?)", (uid, json.dumps(p)))
        (conn or db()).commit()

    @app.get("/api/ui-prefs")
    @login_required()
    def api_ui_prefs():
        p = prefs_for(g.user["id"])
        p.pop("sent", None)
        return jsonify(p)

    @app.put("/api/ui-prefs")
    @login_required()
    def api_ui_prefs_set():
        uid, b = g.user["id"], body()
        p = prefs_for(uid)
        for k in ("simple", "welcomed", "remind_workout", "remind_food"):
            if k in b:
                p[k] = bool(b[k])
        for k in ("workout_time", "food_time"):
            if k in b and re.match(r"^\d{1,2}:\d{2}$", str(b[k])):
                p[k] = b[k]
        if "tip" in b:      # mark one first-time tip as seen
            t = text(b.get("tip"), 30)
            if t and t not in p["tips"]:
                p["tips"] = (p["tips"] + [t])[-40:]
        if b.get("reset_tips"):
            p["tips"] = []
        save_prefs(uid, p)
        return api_ui_prefs()

    # ================= photos of your gym's machines =================
    def mp_path(k):
        return os.path.join(mp_dir, k + ".jpg")

    @app.get("/api/machine-photos")
    @login_required()
    def api_machine_photos():
        rs = rows("SELECT key, name, updated_at, kind, category FROM machine_photos")
        return jsonify({"photos": {r["key"]: r["updated_at"] for r in rs},
                        "details": {r["key"]: {"name": r["name"], "kind": r["kind"] or "", "category": r["category"] or ""} for r in rs}})

    @app.post("/api/machine-photo")
    @login_required()
    def api_machine_photo_set():
        """Save a photo of the machine at your gym. Everyone on this GymPulse sees it on that exercise."""
        from PIL import Image, ImageOps
        name = request.form.get("name")
        if request.form.get("kind") not in ("sets", "timed"):
            # one photo per machine, whatever it's called: "Leg Press" and "Seated Leg Press" are the same card
            import guide
            n = guide.norm(name)
            for row in guide.G:
                if n and (n == guide.norm(row[1]) or n in [guide.norm(a) for a in row[7]]):
                    name = row[1]
                    break
        k = key_for(name)
        f = request.files.get("photo")
        if not k or not f:
            return err("Choose a photo.")
        try:
            img = ImageOps.exif_transpose(Image.open(f.stream)).convert("RGB")
        except Exception:
            return err("That file doesn't look like a photo.")
        img.thumbnail((1200, 1200))
        img.save(mp_path(k), "JPEG", quality=82)
        kind = request.form.get("kind") if request.form.get("kind") in ("sets", "timed") else ""
        cat = text(request.form.get("category"), 30)
        prev = one("SELECT kind, category FROM machine_photos WHERE key=?", (k,)) or {}
        db().execute("INSERT OR REPLACE INTO machine_photos(key,name,user_id,updated_at,kind,category) VALUES(?,?,?,?,?,?)",
                     (k, text(name, 80), g.user["id"], now(), kind or prev.get("kind") or "",
                      cat or prev.get("category") or ""))
        db().commit()
        return jsonify({"key": k, "v": now()})

    @app.get("/api/machine-photo/<key>")
    @login_required()
    def api_machine_photo_get(key):
        k = key_for(key.replace("-", " "))
        if not os.path.exists(mp_path(k)):
            return err("No photo.", 404)
        with open(mp_path(k), "rb") as fh:
            r = send_file(io.BytesIO(fh.read()), mimetype="image/jpeg")
        r.headers["Cache-Control"] = "private, max-age=604800"
        return r

    @app.delete("/api/machine-photo/<key>")
    @login_required()
    def api_machine_photo_del(key):
        """Whoever added it, or an admin, can take it down."""
        k = key_for(key.replace("-", " "))
        r = one("SELECT * FROM machine_photos WHERE key=?", (k,))
        if not r or (r["user_id"] != g.user["id"] and g.user["role"] != "admin"):
            return err("Not found.", 404)
        try:
            os.remove(mp_path(k))
        except OSError:
            pass
        db().execute("DELETE FROM machine_photos WHERE key=?", (k,))
        db().commit()
        return jsonify({"ok": True})

    # ================= family weekly goal =================
    @app.get("/api/family-week")
    @login_required()
    def api_family_week():
        """You and your friends this week: workouts done against each person's own weekly goal."""
        uid = g.user["id"]
        today = dt.date.fromisoformat(h.valid_date(request.args.get("today")))
        start = today - dt.timedelta(days=today.weekday())
        ids = [uid] + [i for i in h.friend_ids(uid) if i != uid]
        out = []
        for i in ids:
            u = one("SELECT u.id, COALESCE(NULLIF(u.display_name,''), u.username) AS name, COALESCE(p.workouts_per_week,3) AS goal "
                    "FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=? AND u.disabled=0", (i,))
            if not u:
                continue
            n = one("SELECT COUNT(DISTINCT s.date) AS n FROM sessions s WHERE s.user_id=? AND s.ended_at IS NOT NULL AND s.date BETWEEN ? AND ? "
                    "AND EXISTS(SELECT 1 FROM session_exercises e WHERE e.session_id=s.id AND (e.completed=1 OR e.sets_done>0))",
                    (i, start.isoformat(), today.isoformat()))["n"]
            out.append({"id": u["id"], "name": u["name"], "goal": u["goal"], "done": n, "me": i == uid})
        goal = sum(m["goal"] for m in out)
        done = sum(min(m["done"], m["goal"]) for m in out)
        return jsonify({"members": out, "goal": goal, "done": done, "week_start": start.isoformat(),
                        "days_left": 6 - today.weekday()})

    # ================= reminders =================
    def process_nudges(at_utc=None):
        """On days with a planned workout, a nudge at your chosen time if you haven't worked out.
        Every evening, a nudge at your food time if you haven't logged anything today."""
        from zoneinfo import ZoneInfo
        at_utc = at_utc or dt.datetime.now(dt.timezone.utc)
        conn = h.connect()
        conn.row_factory = __import__("sqlite3").Row
        due = []
        try:
            r = conn.execute("SELECT value FROM app_settings WHERE key='food_on'").fetchone()
            food = not r or r[0] != "0"
        except Exception:
            food = True
        try:
            for p in conn.execute("SELECT p.user_id, p.tz, p.schedule FROM profiles p JOIN users u ON u.id=p.user_id "
                                  "WHERE u.disabled=0 AND COALESCE(p.tz,'')<>''").fetchall():
                try:
                    local = at_utc.astimezone(ZoneInfo(p["tz"]))
                except Exception:
                    continue
                uid, day = p["user_id"], local.date().isoformat()
                pr = prefs_for(uid, conn)
                mins = local.hour * 60 + local.minute
                for kind in ("food",):     # workout-day reminders are the existing Reminders feature
                    if not food or not pr.get("remind_" + kind) or pr["sent"].get(kind) == day:
                        continue
                    hh, mm = hm(pr.get(kind + "_time"), DEFAULTS[kind + "_time"])
                    if not (0 <= mins - (hh * 60 + mm) <= 20):
                        continue
                    if kind == "workout":
                        try:
                            plan = json.loads(p["schedule"] or "{}").get(str(local.weekday()))
                        except (ValueError, TypeError):
                            plan = None
                        if not plan or plan == "rest":
                            continue
                        done = conn.execute("SELECT 1 FROM sessions WHERE user_id=? AND date=? AND ended_at IS NOT NULL", (uid, day)).fetchone()
                        if done:
                            continue
                        due.append((uid, kind, day, "Workout day 💪", "%s is on for today. Open GymPulse when you're ready." % plan))
                    else:
                        ate = conn.execute("SELECT 1 FROM diary WHERE user_id=? AND date=?", (uid, day)).fetchone()
                        if ate:
                            continue
                        due.append((uid, kind, day, "What did you eat today? 🍽️", "Nothing logged yet. A quick entry keeps your calories on track."))
        finally:
            conn.close()
        with app.app_context():
            for uid, kind, day, title, msg in due:
                pr = prefs_for(uid)
                pr["sent"] = dict(pr.get("sent") or {}, **{kind: day})
                save_prefs(uid, pr)
                db().execute("INSERT INTO alerts(user_id,due_at,title,body,nudges_left) VALUES(?,?,?,?,0)",
                             (uid, int(time.time()), title, msg))
            db().commit()
        return len(due)

    app.process_nudges = process_nudges
    h.periodic.append(process_nudges)
    h.features.extend(["simple_mode", "welcome", "machine_photos", "family_week", "reminders", "tips"])
