"""
Extras: profile photos, comments on friends' posts, workout folders, rest-day check-ins,
sets-per-muscle for the week, and "do this workout again".
"""

import io
import os

from flask import g, jsonify, request, send_file

SCHEMA = """
CREATE TABLE IF NOT EXISTS comments(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_event ON comments(event_id);
CREATE TABLE IF NOT EXISTS plan_folders(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL, folder TEXT NOT NULL,
  PRIMARY KEY(user_id, plan)
);
CREATE TABLE IF NOT EXISTS checkins(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL, feel INTEGER NOT NULL, note TEXT DEFAULT '',
  PRIMARY KEY(user_id, date)
);
"""
MIGRATIONS = ()


def register(app, h):
    db, rows, one, err, body, num, text = h.db, h.rows, h.one, h.err, h.body, h.num, h.text
    login_required, now, valid_date = h.login_required, h.now, h.valid_date
    av_dir = os.path.join(h.data_dir, "avatars")
    os.makedirs(av_dir, exist_ok=True)

    def av_path(uid):
        return os.path.join(av_dir, "%d.jpg" % int(uid))

    def display(uid):
        u = one("SELECT COALESCE(NULLIF(display_name,''), username) AS n FROM users WHERE id=?", (uid,))
        return u["n"] if u else "Someone"

    # ================= profile photos =================
    @app.post("/api/me/avatar")
    @login_required()
    def api_avatar_set():
        """Save a profile photo: cropped to a square and shrunk, so it loads fast."""
        from PIL import Image, ImageOps
        f = request.files.get("photo")
        if not f:
            return err("Choose a photo.")
        try:
            img = ImageOps.exif_transpose(Image.open(f.stream)).convert("RGB")
        except Exception:
            return err("That file doesn't look like a photo.")
        img = ImageOps.fit(img, (400, 400), Image.LANCZOS)
        img.save(av_path(g.user["id"]), "JPEG", quality=85)
        return jsonify({"ok": True, "v": int(os.path.getmtime(av_path(g.user["id"])))})

    @app.delete("/api/me/avatar")
    @login_required()
    def api_avatar_del():
        try:
            os.remove(av_path(g.user["id"]))
        except OSError:
            pass
        return jsonify({"ok": True})

    @app.get("/api/avatars")
    @login_required()
    def api_avatars():
        """Which people have a photo, with a version number so phones pick up new ones."""
        out = {}
        for fn in os.listdir(av_dir):
            if fn.endswith(".jpg") and fn[:-4].isdigit():
                out[fn[:-4]] = int(os.path.getmtime(os.path.join(av_dir, fn)))
        return jsonify({"avatars": out})

    @app.get("/api/avatar/<int:uid>")
    @login_required()
    def api_avatar_get(uid):
        p = av_path(uid)
        if not os.path.exists(p):
            return err("No photo.", 404)
        with open(p, "rb") as fh:
            data = fh.read()
        r = send_file(io.BytesIO(data), mimetype="image/jpeg")
        r.headers["Cache-Control"] = "private, max-age=604800"
        return r

    def drop_avatar(uid):
        try:
            os.remove(av_path(uid))
        except OSError:
            pass
    h.drop_avatar = drop_avatar

    # ================= comments on posts =================
    def can_see(ev, uid):
        return ev and (ev["user_id"] == uid or ev["user_id"] in h.friend_ids(uid))

    def comment_counts(evs, uid):
        if not evs:
            return
        marks = ",".join("?" * len(evs))
        c = {r["event_id"]: r["n"] for r in rows(
            "SELECT event_id, COUNT(*) AS n FROM comments WHERE event_id IN (%s) GROUP BY event_id" % marks,
            [e["id"] for e in evs])}
        for e in evs:
            e["comments"] = c.get(e["id"], 0)
    h.feed_extras.append(comment_counts)

    def comment_list(eid):
        return rows("SELECT c.id, c.user_id, c.text, c.created_at, COALESCE(NULLIF(u.display_name,''), u.username) AS name "
                    "FROM comments c JOIN users u ON u.id=c.user_id WHERE c.event_id=? ORDER BY c.id", (eid,))

    @app.get("/api/feed/<int:eid>/comments")
    @login_required()
    def api_comments(eid):
        ev = one("SELECT * FROM events WHERE id=?", (eid,))
        if not can_see(ev, g.user["id"]):
            return err("Not found.", 404)
        return jsonify({"comments": comment_list(eid), "owner_id": ev["user_id"]})

    @app.post("/api/feed/<int:eid>/comments")
    @login_required()
    def api_comment_add(eid):
        uid = g.user["id"]
        ev = one("SELECT * FROM events WHERE id=?", (eid,))
        if not can_see(ev, uid):
            return err("Not found.", 404)
        msg = text(body().get("text"), 300).strip()
        if not msg:
            return err("Write something first.")
        db().execute("INSERT INTO comments(event_id,user_id,text,created_at) VALUES(?,?,?,?)", (eid, uid, msg, now()))
        db().commit()
        notify = getattr(h, "notify", None)
        if notify and ev["user_id"] != uid:
            notify(ev["user_id"], "comment", "%s commented: %s" % (display(uid), msg[:80]), eid,
                   push=("New comment", "%s: %s" % (display(uid), msg[:100])))
        return jsonify({"comments": comment_list(eid), "owner_id": ev["user_id"]})

    @app.delete("/api/comments/<int:cid>")
    @login_required()
    def api_comment_del(cid):
        """Delete your own comment, or any comment on your own post."""
        uid = g.user["id"]
        c = one("SELECT c.*, e.user_id AS owner FROM comments c JOIN events e ON e.id=c.event_id WHERE c.id=?", (cid,))
        if not c or uid not in (c["user_id"], c["owner"]):
            return err("Not found.", 404)
        db().execute("DELETE FROM comments WHERE id=?", (cid,))
        db().commit()
        return jsonify({"comments": comment_list(c["event_id"]), "owner_id": c["owner"]})

    # ================= workout folders =================
    def folders_for(uid):
        names = set(h.plan_names(uid))
        return {r["plan"]: r["folder"] for r in rows("SELECT plan, folder FROM plan_folders WHERE user_id=?", (uid,))
                if r["plan"] in names}

    @app.get("/api/plan-folders")
    @login_required()
    def api_folders():
        return jsonify({"folders": folders_for(g.user["id"])})

    @app.put("/api/plan-folders")
    @login_required()
    def api_folder_set():
        """Put a workout in a folder (like "Push / Pull / Legs"). An empty folder name takes it out."""
        uid, b = g.user["id"], body()
        plan, folder = text(b.get("plan"), 40), text(b.get("folder"), 30).strip()
        if plan not in h.plan_names(uid):
            return err("That workout doesn't exist.", 404)
        if folder:
            db().execute("INSERT OR REPLACE INTO plan_folders(user_id,plan,folder) VALUES(?,?,?)", (uid, plan, folder))
        else:
            db().execute("DELETE FROM plan_folders WHERE user_id=? AND plan=?", (uid, plan))
        db().commit()
        return jsonify({"folders": folders_for(uid)})

    # ================= rest-day check-in =================
    @app.get("/api/checkin")
    @login_required()
    def api_checkin():
        d = valid_date(request.args.get("date"))
        return jsonify({"checkin": one("SELECT date, feel, note FROM checkins WHERE user_id=? AND date=?", (g.user["id"], d))})

    @app.put("/api/checkin")
    @login_required()
    def api_checkin_set():
        """How do you feel today, 1 (wiped out) to 5 (great)."""
        b = body()
        d = valid_date(b.get("date"))
        feel = int(num(b.get("feel"), 1, 5, 0))
        if not feel:
            return err("Pick how you feel.")
        db().execute("INSERT OR REPLACE INTO checkins(user_id,date,feel,note) VALUES(?,?,?,?)",
                     (g.user["id"], d, feel, text(b.get("note"), 200)))
        db().commit()
        return jsonify({"checkin": one("SELECT date, feel, note FROM checkins WHERE user_id=? AND date=?", (g.user["id"], d))})

    # ================= sets per muscle this week =================
    @app.get("/api/muscle-week")
    @login_required()
    def api_muscle_week():
        """Working sets per exercise over the last N days (warm-ups left out). The app maps them to muscles."""
        import datetime as dt
        days = int(num(request.args.get("days"), 1, 90, 7))
        today = valid_date(request.args.get("today"))
        since = (dt.date.fromisoformat(today) - dt.timedelta(days=days - 1)).isoformat()
        out = rows(
            "SELECT e.name, e.category, "
            "  CASE WHEN EXISTS(SELECT 1 FROM set_logs l WHERE l.session_exercise_id=e.id) "
            "       THEN (SELECT COUNT(*) FROM set_logs l WHERE l.session_exercise_id=e.id AND COALESCE(l.kind,'')<>'w') "
            "       ELSE e.sets_done END AS sets "
            "FROM session_exercises e JOIN sessions s ON s.id=e.session_id "
            "WHERE s.user_id=? AND s.date BETWEEN ? AND ? AND e.kind='sets'", (g.user["id"], since, today))
        merged = {}
        for r in out:
            if r["sets"]:
                k = r["name"].strip().lower()
                m = merged.setdefault(k, {"name": r["name"], "category": r["category"], "sets": 0})
                m["sets"] += r["sets"]
        return jsonify({"since": since, "until": today, "exercises": sorted(merged.values(), key=lambda x: -x["sets"])})

    # ================= do a past workout again =================
    @app.get("/api/session/<int:sid>/repeat")
    @login_required()
    def api_session_repeat(sid):
        s = one("SELECT * FROM sessions WHERE id=? AND user_id=?", (sid, g.user["id"]))
        if not s:
            return err("Not found.", 404)
        exs = rows("SELECT name, kind, sets_total, category, note, reps, seconds FROM session_exercises "
                   "WHERE session_id=? ORDER BY id", (sid,))
        return jsonify({"plan": s["plan"] or "Workout", "date": s["date"], "exercises": exs})

    h.features.extend(["avatars", "comments", "plan_folders", "checkins", "muscle_week", "repeat_workout", "set_types"])
