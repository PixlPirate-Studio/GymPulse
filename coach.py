"""
AI Coach: a chat that answers fitness and food questions, using a model running on your own
server with Ollama. It sees the person's own goals, food and workouts, and can suggest two kinds
of actions (make a workout, log food) that only happen after the person taps to confirm.
"""

import datetime as dt
import json
import os
import re
import time
import urllib.error
import urllib.request

from flask import Response, g, jsonify, request, stream_with_context

import guide

SCHEMA = """
CREATE TABLE IF NOT EXISTS coach_messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  action TEXT,
  action_state TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coach_user ON coach_messages(user_id, id);
CREATE TABLE IF NOT EXISTS coach_chats(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coach_chats ON coach_chats(user_id, updated_at);
"""
MIGRATIONS = (("coach_messages", "chat_id", "INTEGER"),)

DEFAULT_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434")
DEFAULT_MODEL = os.environ.get("OLLAMA_MODEL", "qwen2.5:7b")
DEFAULT_VISION = os.environ.get("OLLAMA_VISION_MODEL", "qwen2.5vl:7b")

# How the "snap a machine" questions go for each library card.
FLOWS = {
    "treadmill": ("treadmill", "treadmill-jog", "incline-walk"),
    "bike": ("bike", "recumbent-bike"),
    "elliptical": ("elliptical", "arc-trainer"),
    "stairs": ("stair-climber",),
    "rower": ("rowing",),
    "recovery": ("stretch", "foam-roll", "hydromassage"),
    "hold": ("plank", "side-plank"),
    "bodyweight": ("pushup", "lunge", "glute-bridge", "crunch", "step-up", "captains-chair", "ball-crunch", "dead-bug",
                   "band-pull-apart", "goblet-squat", "back-extension", "calf-raise"),
}


def flow_for(slug):
    for k, v in FLOWS.items():
        if slug in v:
            return k
    return "strength"


def card_out(r, photos=None):
    import onboard
    k = onboard.key_for(r[1])
    p = (photos or {}).get(k)
    return {"slug": r[0], "name": r[1], "category": r[2], "kind": r[3], "sets": r[4] or 3, "reps": r[5] or "10-12",
            "rest": r[6] or 75, "muscles": r[8], "flow": flow_for(r[0]), "photo": (k + "?v=%d" % p["updated_at"]) if p else None}


def custom_out(p):
    """A machine someone added with their own name and photo."""
    timed = p.get("kind") == "timed"
    return {"slug": "my-" + p["key"], "name": p["name"], "category": p.get("category") or ("Cardio" if timed else "Other"),
            "kind": "timed" if timed else "sets", "sets": 3, "reps": "10-12", "rest": 75, "muscles": "",
            "flow": "cardio" if timed else "strength", "photo": p["key"] + "?v=%d" % p["updated_at"], "custom": True}
MEALS = ("breakfast", "lunch", "dinner", "snacks")

TOOLS = [
    {"type": "function", "function": {
        "name": "create_workout",
        "description": "Suggest a new saved workout for the person. Use exercise names from the GymPulse library when possible. "
                       "The person must confirm before it is saved.",
        "parameters": {"type": "object", "required": ["name", "exercises"], "properties": {
            "name": {"type": "string", "description": "Short workout name, like 'Leg Day'"},
            "exercises": {"type": "array", "items": {"type": "object", "required": ["name"], "properties": {
                "name": {"type": "string"},
                "sets": {"type": "integer", "description": "Number of sets (0 for timed cardio)"},
                "reps": {"type": "string", "description": "Rep range, like '10-12'"},
                "minutes": {"type": "number", "description": "Minutes, for timed cardio or stretching"}}}}}}}},
    {"type": "function", "function": {
        "name": "log_food",
        "description": "Suggest adding foods the person says they ate to their food diary, with your best calorie and macro estimates. "
                       "The person must confirm before it is saved.",
        "parameters": {"type": "object", "required": ["meal", "items"], "properties": {
            "meal": {"type": "string", "enum": list(MEALS)},
            "items": {"type": "array", "items": {"type": "object", "required": ["name", "calories"], "properties": {
                "name": {"type": "string", "description": "Food and amount, like '2 large eggs'"},
                "calories": {"type": "number"}, "protein": {"type": "number"},
                "carbs": {"type": "number"}, "fat": {"type": "number"}}}}}}}},
]


def _post(url, payload, timeout=300, stream=False):
    req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"),
                                 headers={"Content-Type": "application/json"})
    r = urllib.request.urlopen(req, timeout=timeout)
    return r if stream else json.loads(r.read().decode("utf-8"))


def register(app, h):
    db, rows, one, err, body, num, text = h.db, h.rows, h.one, h.err, h.body, h.num, h.text
    login_required, now = h.login_required, h.now

    def settings():
        s = {r["key"]: r["value"] for r in rows("SELECT key, value FROM app_settings WHERE key LIKE 'ollama_%'")}
        return {"url": (s.get("ollama_url") or DEFAULT_URL).rstrip("/"), "model": s.get("ollama_model") or DEFAULT_MODEL,
                "on": s.get("ollama_on", "1") != "0", "name": (s.get("ollama_name") if s.get("ollama_name") not in (None, "", "Jim") else "Max"),
                "vision": s.get("ollama_vision") or DEFAULT_VISION}

    # ---------------- what the coach knows about this person ----------------
    def context_for(uid):
        today = h.valid_date(None)
        me = one("SELECT COALESCE(NULLIF(display_name,''), username) AS name FROM users WHERE id=?", (uid,))
        p = one("SELECT * FROM profiles WHERE user_id=?", (uid,)) or {}
        gl = h.goals_on(uid, today)
        food = rows("SELECT meal, name, calories, protein FROM diary WHERE user_id=? AND date=? ORDER BY id", (uid, today))
        eaten = {k: round(sum((f[k] or 0) for f in food)) for k in ("calories", "protein")}
        w = one("SELECT weight_lb, date FROM weights WHERE user_id=? ORDER BY date DESC LIMIT 1", (uid,))
        recent = rows("SELECT s.date, s.plan, GROUP_CONCAT(e.name, ', ') AS ex FROM sessions s JOIN session_exercises e ON e.session_id=s.id "
                      "WHERE s.user_id=? AND s.ended_at IS NOT NULL AND (e.completed=1 OR e.sets_done>0) "
                      "GROUP BY s.id ORDER BY s.date DESC, s.id DESC LIMIT 6", (uid,))
        best = rows("SELECT e.name, MAX(l.weight_lb) AS w FROM set_logs l JOIN session_exercises e ON e.id=l.session_exercise_id "
                    "JOIN sessions s ON s.id=e.session_id WHERE s.user_id=? AND l.weight_lb>0 AND COALESCE(l.kind,'')<>'w' "
                    "GROUP BY LOWER(e.name) ORDER BY MAX(s.date) DESC LIMIT 12", (uid,))
        plans = h.plan_names(uid)
        lines = [
            "Today is %s (%s)." % (today, dt.date.fromisoformat(today).strftime("%A")),
            "Name: %s." % (me["name"] if me else "friend"),
            "Profile: %s" % ", ".join("%s %s" % (k, p[k]) for k in ("age", "sex", "height_in", "activity", "workouts_per_week", "goal_weight_lb") if p.get(k)),
            "Latest weight: %s lb (%s)." % (w["weight_lb"], w["date"]) if w else "No weigh-ins yet.",
            "Daily goals: %d calories (includes %d from exercise today), %dg protein, %dg carbs, %dg fat." % (
                gl["calories"], gl.get("steps_bonus", 0), gl["protein"], gl["carbs"], gl["fat"]),
            "Eaten today: %d calories, %dg protein. Items: %s." % (eaten["calories"], eaten["protein"],
                                                                   "; ".join("%s (%s, %d cal)" % (f["name"], f["meal"], f["calories"] or 0) for f in food) or "nothing yet"),
            "Saved workouts: %s." % (", ".join(plans) or "none"),
            "Recent workouts: %s." % (" | ".join("%s %s: %s" % (r["date"], r["plan"] or "Workout", r["ex"]) for r in recent) or "none yet"),
            "Heaviest recent lifts: %s." % (", ".join("%s %g lb" % (r["name"], r["w"]) for r in best) or "none yet"),
        ]
        return "\n".join(lines)

    def gear(r):
        slug, name, cat = r[0], r[1].lower(), r[2]
        if cat == "Cardio":
            return "cardio machine"
        if cat in ("Recovery", "Flexibility") or slug in ("stretch",):
            return "stretch/recovery"
        if "smith" in slug:
            return "Smith machine (guided bar)"
        if "cable" in slug or slug in ("triceps-pushdown", "cable-crossover"):
            return "cable machine"
        if slug.startswith("db-") or slug in ("goblet-squat", "rdl", "incline-db-press", "db-bench"):
            return "free weights"
        if slug in ("plank", "side-plank", "dead-bug", "crunch", "lunge", "step-up", "glute-bridge", "push-up", "calf-raise",
                    "ball-crunch", "band-pull-apart", "bird-dog", "wall-sit"):
            return "bodyweight/mat"
        return "machine"

    LIB = "\n".join("- %s [%s, %s]" % (r[1], gear(r), r[2]) for r in guide.G)
    SYSTEM = (
        "You are %(name)s, the friendly fitness and nutrition coach inside GymPulse, a family workout and food tracker. "
        "The people using it are mostly beginners at a big, friendly gym full of machines. Use plain, warm, encouraging words; no jargon. "
        "Keep answers short (a few sentences or a short list) unless asked for detail. "
        "Use the person's data below to make answers personal. Never invent data you weren't given.\n"
        "When the person asks for a workout, call create_workout. Use ONLY exercise names from this library, and respect "
        "what they ask for: if they say machines only or no free weights, use only [machine] and [cardio machine] items "
        "(not free weights, cables, Smith or bodyweight). Match the body area they ask for (leg day = Lower Body).\n"
        "Fit the time they give: count about 2.5 minutes per set including rest, plus the minutes of any cardio or stretching. "
        "A 30 minute workout is roughly a 5 minute warm-up, 8-9 sets total, and 3 minutes of stretching.\n"
        "Beginners: 2-3 sets of 10-12 reps. Give the workout a short clear name.\nLibrary:\n%(lib)s\n"
        "When they tell you what they ate and want it logged, call log_food with honest estimates.\n"
        "Safety: you are not a doctor. For pain, injuries, chest pain, dizziness, pregnancy, eating disorders or medical conditions, "
        "suggest stopping and checking with a doctor. Never recommend eating under 1,200 calories a day or losing more than 2 lb a week."
    )

    # ---------------- conversations ----------------
    def tidy_old(uid):
        """Messages from before conversations existed become one conversation."""
        if one("SELECT 1 FROM coach_messages WHERE user_id=? AND chat_id IS NULL LIMIT 1", (uid,)):
            first = one("SELECT content, created_at FROM coach_messages WHERE user_id=? AND chat_id IS NULL AND role='user' ORDER BY id LIMIT 1", (uid,))
            last = one("SELECT MAX(created_at) t FROM coach_messages WHERE user_id=? AND chat_id IS NULL", (uid,))
            t = (last and last["t"]) or now()
            cid = db().execute("INSERT INTO coach_chats(user_id,title,created_at,updated_at) VALUES(?,?,?,?)",
                               (uid, title_for(first["content"] if first else "Earlier chat"), (first and first["created_at"]) or t, t)).lastrowid
            db().execute("UPDATE coach_messages SET chat_id=? WHERE user_id=? AND chat_id IS NULL", (cid, uid))
            db().commit()

    def title_for(msg):
        t = " ".join((msg or "").split())
        short = re.sub(r"^((hey|hi|hello|yo|ok|okay)\b[,!. ]*)?((max|jim)\b[,!. ]*|\w+[,!]\s*(?=\w))?", "", t, flags=re.I)
        if len(short.split()) >= 3:     # "hey Max, build me a leg day" -> "Build me a leg day"; "hello there" stays
            t = short
        t = t[:1].upper() + t[1:]
        return (t[:46].rsplit(" ", 1)[0] + "…") if len(t) > 48 else (t or "New chat")

    def my_chat(uid, cid):
        try:
            return one("SELECT * FROM coach_chats WHERE id=? AND user_id=?", (int(cid), uid))
        except (TypeError, ValueError):
            return None

    def chat_list(uid):
        return [{"id": c["id"], "title": c["title"], "updated_at": c["updated_at"], "count": c["n"]} for c in rows(
            "SELECT c.*, (SELECT COUNT(*) FROM coach_messages m WHERE m.chat_id=c.id) n FROM coach_chats c "
            "WHERE c.user_id=? ORDER BY c.updated_at DESC, c.id DESC LIMIT 100", (uid,))]

    def history(uid, cid, n=16):
        msgs = rows("SELECT role, content FROM coach_messages WHERE user_id=? AND chat_id=? ORDER BY id DESC LIMIT ?", (uid, cid, n))
        return [{"role": m["role"], "content": m["content"]} for m in reversed(msgs) if m["content"]]

    # ---------------- turning a tool call into a confirmable action ----------------
    def clean_action(name, args):
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except ValueError:
                return None
        if name == "create_workout":
            exs = []
            for e in (args.get("exercises") or [])[:15]:
                nm = text(e.get("name"), 60)
                if not nm:
                    continue
                row = guide.find_by_name(nm)
                mins = num(e.get("minutes"), 0, 120, 0)
                timed = (row and row[3] == "timed") or (mins and not e.get("sets"))
                exs.append({"name": row[1] if row else nm, "category": row[2] if row else "Other",
                            "kind": "timed" if timed else "sets",
                            "sets_total": 0 if timed else int(num(e.get("sets"), 1, 10, row[4] if row and row[4] else 3)),
                            "reps": "" if timed else (text(e.get("reps"), 20) or (row[5] if row else "10-12")),
                            "seconds": int(mins * 60) if timed and mins else (row[6] if row else 60), "known": bool(row)})
            if not exs:
                return None
            return {"type": "create_workout", "name": text(args.get("name"), 40) or "Coach workout", "exercises": exs}
        if name == "log_food":
            meal = args.get("meal") if args.get("meal") in MEALS else "snacks"
            items = []
            for it in (args.get("items") or [])[:12]:
                nm = text(it.get("name"), 80)
                if nm:
                    items.append({"name": nm, "calories": round(num(it.get("calories"), 0, 5000, 0)),
                                  "protein": round(num(it.get("protein"), 0, 400, 0), 1), "carbs": round(num(it.get("carbs"), 0, 800, 0), 1),
                                  "fat": round(num(it.get("fat"), 0, 400, 0), 1)})
            if not items:
                return None
            return {"type": "log_food", "meal": meal, "items": items}
        return None

    def save_msg(uid, cid, role, content, action=None):
        t = now()
        cur = db().execute("INSERT INTO coach_messages(user_id,chat_id,role,content,action,action_state,created_at) VALUES(?,?,?,?,?,?,?)",
                           (uid, cid, role, content, json.dumps(action) if action else None, "pending" if action else None, t))
        db().execute("UPDATE coach_chats SET updated_at=? WHERE id=?", (t, cid))
        db().commit()
        return cur.lastrowid

    def msg_out(m):
        return {"id": m["id"], "role": m["role"], "content": m["content"],
                "action": json.loads(m["action"]) if m["action"] else None, "action_state": m["action_state"], "at": m["created_at"]}

    def prepare(uid, msg, chat_id, cfg, compact=False):
        """Find or start the conversation, save the person's message, and build what the AI is told."""
        tidy_old(uid)
        chat = my_chat(uid, chat_id)
        if not chat:     # a new conversation, named after its first message
            t = now()
            new_id = db().execute("INSERT INTO coach_chats(user_id,title,created_at,updated_at) VALUES(?,?,?,?)", (uid, title_for(msg), t, t)).lastrowid
            db().commit()
            chat = {"id": new_id, "title": title_for(msg)}
        cid = chat["id"]
        past = history(uid, cid, 6 if compact else 16)
        save_msg(uid, cid, "user", msg)
        food = h.food_on()
        system = SYSTEM % {"name": cfg["name"], "lib": LIB}
        about = context_for(uid)
        if not food:     # food tracking is hidden in this household: workouts only
            system = system.replace("fitness and nutrition coach", "fitness coach").replace(" and food tracker", " tracker").replace(
                "When they tell you what they ate and want it logged, call log_food with honest estimates.\n",
                "This app doesn't track food. You can give general healthy-eating tips, but you can't log meals.\n")
            about = "\n".join(l for l in about.split("\n") if not l.startswith(("Eaten today", "Food eaten", "Daily goals")))
        tools = TOOLS if food else [t for t in TOOLS if t["function"]["name"] != "log_food"]
        instructions = system + "\n\nAbout this person:\n" + about
        if compact and past:     # the iPhone's model takes one prompt, so earlier turns go into its instructions
            instructions += "\n\nEarlier in this conversation:\n" + "\n".join(
                ("Person: " if m["role"] == "user" else cfg["name"] + ": ") + m["content"][:400] for m in past)
        return {"chat": {"id": cid, "title": chat["title"]}, "cid": cid, "past": past, "tools": tools, "instructions": instructions}

    # ---------------- Max on the iPhone: the phone's own AI answers, GymPulse keeps the conversation ----------------
    @app.post("/api/coach/prompt")
    @login_required()
    def api_coach_prompt():
        uid, b = g.user["id"], body()
        msg = text(b.get("message"), 2000).strip()
        if not msg:
            return err("Type a question first.")
        prep = prepare(uid, msg, b.get("chat"), settings(), compact=True)
        return jsonify({"chat": prep["chat"], "instructions": prep["instructions"]})

    @app.post("/api/coach/reply")
    @login_required()
    def api_coach_reply():
        uid, b = g.user["id"], body()
        c = my_chat(uid, b.get("chat"))
        if not c:
            return err("Not found.", 404)
        action = clean_action("create_workout", b["workout"]) if isinstance(b.get("workout"), dict) else None
        reply = text(b.get("text"), 8000).strip()
        if action and not reply:
            reply = "Here's a workout I put together. Want me to save it?"
        if not reply:
            reply = "Sorry, I didn't catch that. Could you ask another way?"
        mid = save_msg(uid, c["id"], "assistant", reply, action)
        return jsonify({"done": msg_out(one("SELECT * FROM coach_messages WHERE id=?", (mid,)))})

    # ---------------- endpoints ----------------
    @app.get("/api/coach")
    @login_required()
    def api_coach():
        cfg = settings()
        uid = g.user["id"]
        tidy_old(uid)
        chats = chat_list(uid)
        want = request.args.get("chat")
        c = my_chat(uid, want) if want and want != "new" else (None if want == "new" or not chats else my_chat(uid, chats[0]["id"]))
        ms = rows("SELECT * FROM coach_messages WHERE user_id=? AND chat_id=? ORDER BY id DESC LIMIT 200", (uid, c["id"])) if c else []
        return jsonify({"on": cfg["on"], "model": cfg["model"], "name": cfg["name"], "chats": chats,
                        "chat": {"id": c["id"], "title": c["title"]} if c else None, "messages": [msg_out(m) for m in reversed(ms)]})

    @app.delete("/api/coach/chats/<int:cid>")
    @login_required()
    def api_coach_chat_delete(cid):
        uid = g.user["id"]
        if not my_chat(uid, cid):
            return err("Not found.", 404)
        db().execute("DELETE FROM coach_messages WHERE chat_id=? AND user_id=?", (cid, uid))
        db().execute("DELETE FROM coach_chats WHERE id=? AND user_id=?", (cid, uid))
        db().commit()
        return jsonify({"ok": True, "chats": chat_list(uid)})

    @app.post("/api/coach/chat")
    @login_required()
    def api_coach_chat():
        """Send a message. The answer streams back as lines of JSON: {"t": text}, then {"done": message}."""
        uid = g.user["id"]
        cfg = settings()
        if not cfg["on"]:
            return err("The coach is turned off on this server.", 503)
        msg = text(body().get("message"), 2000).strip()
        if not msg:
            return err("Type a question first.")
        prep = prepare(uid, msg, body().get("chat"), cfg)
        chat, cid, past, tools = prep["chat"], prep["cid"], prep["past"], prep["tools"]
        messages = [{"role": "system", "content": prep["instructions"]}] + past + [{"role": "user", "content": msg}]

        def ask(with_tools):
            payload = {"model": cfg["model"], "messages": messages, "stream": True, "options": {"temperature": 0.4}}
            if with_tools:
                payload["tools"] = tools
            return _post(cfg["url"] + "/api/chat", payload, stream=True)

        def gen():
            yield json.dumps({"chat": {"id": cid, "title": chat["title"]}}) + "\n"
            out, calls = [], []
            try:
                try:
                    r = ask(True)
                except urllib.error.HTTPError as e:
                    detail = e.read().decode("utf-8", "replace")
                    if "does not support tools" not in detail:
                        raise RuntimeError(detail[:200])
                    r = ask(False)          # older models can still chat, just not make workouts or log food
                for line in r:
                    if not line.strip():
                        continue
                    part = json.loads(line)
                    if part.get("error"):
                        raise RuntimeError(part["error"])
                    m = part.get("message") or {}
                    if m.get("content"):
                        out.append(m["content"])
                        yield json.dumps({"t": m["content"]}) + "\n"
                    for tc in m.get("tool_calls") or []:
                        calls.append(tc.get("function") or {})
                    if part.get("done"):
                        break
            except urllib.error.URLError as e:
                yield json.dumps({"error": "Can't reach the AI on the server (%s). Check the Coach settings." % getattr(e, "reason", e)}) + "\n"
                return
            except Exception as e:
                yield json.dumps({"error": "The AI had a problem: %s" % str(e)[:160]}) + "\n"
                return
            action = None
            for c in calls:
                action = clean_action(c.get("name"), c.get("arguments") or {})
                if action:
                    break
            reply = "".join(out).strip()
            if action and not reply:
                reply = ("Here's a workout I put together. Want me to save it?" if action["type"] == "create_workout"
                         else "Here's what I'd log. Want me to add it?")
            if not reply:
                reply = "Sorry, I didn't catch that. Could you ask another way?"
            with app.app_context():
                g.user = {"id": uid}
                mid = save_msg(uid, cid, "assistant", reply, action)
                m = one("SELECT * FROM coach_messages WHERE id=?", (mid,))
                yield json.dumps({"done": msg_out(m)}) + "\n"

        return Response(stream_with_context(gen()), mimetype="application/x-ndjson",
                        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.post("/api/coach/action/<int:mid>")
    @login_required()
    def api_coach_action(mid):
        """Do (or dismiss) what the coach suggested, once the person confirms."""
        uid = g.user["id"]
        m = one("SELECT * FROM coach_messages WHERE id=? AND user_id=?", (mid, uid))
        if not m or not m["action"] or m["action_state"] != "pending":
            return err("That suggestion isn't available any more.", 404)
        if body().get("dismiss"):
            db().execute("UPDATE coach_messages SET action_state='dismissed' WHERE id=?", (mid,))
            db().commit()
            return jsonify({"ok": True, "state": "dismissed"})
        a = json.loads(m["action"])
        result = {}
        if a["type"] == "create_workout":
            names = h.plan_names(uid)
            name, n = a["name"], 2
            while name in names:
                name = "%s (%d)" % (a["name"], n)
                n += 1
            db().execute("INSERT INTO plans(user_id,name) VALUES(?,?)", (uid, name))
            for pos, e in enumerate(a["exercises"]):
                db().execute("INSERT INTO routine(user_id,position,name,category,note,kind,sets_total,seconds,reps,plan) VALUES(?,?,?,?,?,?,?,?,?,?)",
                             (uid, pos, e["name"], e["category"], "", e["kind"], e["sets_total"], e["seconds"], e["reps"], name))
            result = {"plan": name}
        elif a["type"] == "log_food":
            d = h.valid_date(body().get("date"))
            for it in a["items"]:
                h.add_diary(uid, d, a["meal"], it["name"], "1 serving", 1, it["calories"], it["protein"], it["carbs"], it["fat"])
            result = {"meal": a["meal"], "date": d}
        db().execute("UPDATE coach_messages SET action_state='done' WHERE id=?", (mid,))
        db().commit()
        return jsonify({"ok": True, "state": "done", **result})

    @app.delete("/api/coach")
    @login_required()
    def api_coach_clear():
        db().execute("DELETE FROM coach_messages WHERE user_id=?", (g.user["id"],))
        db().execute("DELETE FROM coach_chats WHERE user_id=?", (g.user["id"],))
        db().commit()
        return jsonify({"ok": True})

    # ---------------- snap a machine: which one is in this photo? ----------------
    SEE = "\n".join("- %s (%s; works %s)" % (r[1], gear(r), (r[8] or "").lower()) for r in guide.G)
    SEE_PROMPT = (
        "You look at a photo taken inside a gym (usually a big gym full of weight machines) and say which exercise machine or equipment it shows. "
        "Gym machines often have a sticker or placard with the machine's name printed on it: read it if you can see it. "
        "Pick from this list, using the exact names:\n%s\n"
        "Reply with JSON only, like {\"best\": \"exact name from the list\", \"others\": [\"next most likely\", \"another\"], "
        "\"seen\": \"a few words about what you see\"}. If nothing on the list fits, put a short plain name for the machine in best."
    )

    def gym_machines():
        """Photos people took at their gym: key -> row. Ones that aren't library cards are their own machines."""
        import onboard
        lib = {onboard.key_for(r[1]) for r in guide.G}
        ps = {p["key"]: dict(p) for p in rows("SELECT * FROM machine_photos")}
        return ps, [p for k, p in ps.items() if k not in lib]

    def find_machine(nm, ps, custom):
        import onboard
        k = onboard.key_for(nm)
        for p in custom:
            if p["key"] == k or (len(k) > 4 and (k in p["key"] or p["key"] in k)):
                return custom_out(p)
        r = guide.find_by_name(nm)
        return card_out(r, ps) if r else None

    @app.post("/api/coach/identify")
    @login_required()
    def api_coach_identify():
        cfg = settings()
        if not cfg["on"]:
            return err("The coach is turned off. An admin can turn it on in Settings.")
        f = request.files.get("photo")
        if not f:
            return err("No photo came through. Try again.")
        raw = f.read()
        if not raw or len(raw) > 8 * 1024 * 1024:
            return err("That photo is too big. Try again.")
        import base64
        payload = {"model": cfg["vision"] or cfg["model"], "stream": False, "format": "json", "keep_alive": "15m",
                   "options": {"temperature": 0.1},
                   "messages": [{"role": "system", "content": SEE_PROMPT % (SEE + "".join(
                       "\n- %s (a machine at this gym)" % p["name"] for p in gym_machines()[1]))},
                                {"role": "user", "content": "Which machine is this?", "images": [base64.b64encode(raw).decode("ascii")]}]}
        try:
            out = _post(cfg["url"] + "/api/chat", payload, timeout=180)
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")[:300]
            if "not found" in msg:
                return err("The photo model isn't installed yet. An admin can add it: in the Ollama console run "
                           "ollama pull %s" % (cfg["vision"] or cfg["model"]), 503)
            if "image" in msg or "vision" in msg:
                return err("The model %s can't look at photos. Pick a photo model in Settings." % (cfg["vision"] or cfg["model"]), 503)
            return err("Couldn't read the photo: %s" % msg[:120], 502)
        except Exception as e:
            return err("Can't reach %s right now (%s). Pick the machine from the list instead." %
                       (cfg["name"], str(getattr(e, "reason", e))[:80]), 503)
        content = ((out or {}).get("message") or {}).get("content") or ""
        try:
            ans = json.loads(content[content.find("{"): content.rfind("}") + 1])
        except ValueError:
            ans = {"best": content.strip()[:60]}
        names = [ans.get("best")] + list(ans.get("others") or [])[:3]
        cands, guess = [], None
        ps, custom = gym_machines()
        for nm in names:
            nm = text(nm, 60) if isinstance(nm, str) else ""
            if not nm:
                continue
            c = find_machine(nm, ps, custom)
            if c and all(x["slug"] != c["slug"] for x in cands):
                cands.append(c)
            elif not c and guess is None and not cands:
                guess = nm
        return jsonify({"candidates": cands, "guess": guess, "seen": text(ans.get("seen"), 120) or ""})

    STOP = {"machine", "the", "and", "with", "seated", "a", "of"}

    def words(t):
        return [w for w in re.split(r"[^a-z0-9]+", (t or "").lower()) if w]

    @app.post("/api/coach/identify-text")
    @login_required()
    def api_coach_identify_text():
        """The iPhone read the words on the machine (its name sticker) and maybe a few labels; match them to the list.
        Or, with "answer", map the phone AI's pick ({best, others}) to machines."""
        b = body()
        ps, custom = gym_machines()
        cands = []
        if isinstance(b.get("answer"), dict):
            a = b["answer"]
            for nm in [a.get("best")] + list(a.get("others") or [])[:3]:
                c = find_machine(text(nm, 60), ps, custom) if isinstance(nm, str) and nm.strip() else None
                if c and all(x["slug"] != c["slug"] for x in cands):
                    cands.append(c)
            return jsonify({"candidates": cands, "guess": None if cands else text(a.get("best"), 60), "seen": ""})
        seen = " ".join(text(l, 120) for l in (b.get("lines") or [])[:60] if isinstance(l, str))
        got = set(words(seen))
        joined = " ".join(words(seen))

        def score(name, aliases):
            best = 0.0
            for n in [name] + list(aliases or []):
                ws = [w for w in words(n) if w not in STOP] or words(n)
                if not ws:
                    continue
                if " ".join(words(n)) in joined and len(" ".join(words(n))) > 5:
                    return 1.0 + len(ws) / 10.0          # the full name is printed on the machine
                hit = sum(1 for w in ws if w in got or (len(w) > 5 and any(g.endswith(w[-5:]) or w.startswith(g) and len(g) > 4 for g in got)))
                best = max(best, hit / len(ws) + len(ws) / 100.0)
            return best

        pool = [(score(p["name"], []), custom_out(p)) for p in custom] + [(score(r[1], r[7]), card_out(r, ps)) for r in guide.G]
        pool = sorted([p for p in pool if p[0] >= 0.6], key=lambda p: -p[0])
        for sc, c in pool[:4]:
            if all(x["slug"] != c["slug"] for x in cands):
                cands.append(c)
        return jsonify({"candidates": cands, "seen": seen[:120], "names": [] if cands else
                        [p["name"] for p in custom] + [r[1] for r in guide.G if gear(r) not in ("free weights", "bodyweight/mat")]})

    @app.get("/api/coach/machines")
    @login_required()
    def api_coach_machines():
        ps, custom = gym_machines()
        out = [dict(custom_out(p), gear="machine") for p in custom] + [dict(card_out(r, ps), gear=gear(r)) for r in guide.G]
        out.sort(key=lambda m: 0 if m["photo"] else 1)     # your gym's machines first
        return jsonify({"machines": out})

    # ---------------- admin: where the AI lives ----------------
    @app.get("/api/admin/coach")
    @login_required(admin=True)
    def api_coach_settings():
        cfg = settings()
        models, error = [], None
        try:
            req = urllib.request.Request(cfg["url"] + "/api/tags")
            with urllib.request.urlopen(req, timeout=5) as r:
                models = [m["name"] for m in json.loads(r.read().decode("utf-8")).get("models", [])]
        except Exception as e:
            error = str(getattr(e, "reason", e))[:120]
        return jsonify(dict(cfg, models=models, error=error))

    @app.put("/api/admin/coach")
    @login_required(admin=True)
    def api_coach_settings_set():
        b = body()
        if "url" in b:
            u = text(b.get("url"), 200).strip().rstrip("/")
            if u and not re.match(r"^https?://", u):
                u = "http://" + u
            db().execute("INSERT OR REPLACE INTO app_settings(key,value) VALUES('ollama_url',?)", (u,))
        if "model" in b:
            db().execute("INSERT OR REPLACE INTO app_settings(key,value) VALUES('ollama_model',?)", (text(b.get("model"), 80).strip(),))
        if "name" in b:
            db().execute("INSERT OR REPLACE INTO app_settings(key,value) VALUES('ollama_name',?)", (text(b.get("name"), 20).strip() or "Jim",))
        if "vision" in b:
            db().execute("INSERT OR REPLACE INTO app_settings(key,value) VALUES('ollama_vision',?)", (text(b.get("vision"), 80).strip(),))
        if "on" in b:
            db().execute("INSERT OR REPLACE INTO app_settings(key,value) VALUES('ollama_on',?)", ("1" if b.get("on") else "0",))
        db().commit()
        return api_coach_settings()

    h.features.append("coach")
