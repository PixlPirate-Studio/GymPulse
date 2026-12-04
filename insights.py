"""
Progress insights: strength history for each exercise, friend profiles and lift
comparisons, supersets, favorite foods and water reminders.
"""

import datetime as dt
import time

from flask import g, jsonify, request

SCHEMA = """
CREATE TABLE IF NOT EXISTS food_favs(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_id INTEGER NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, food_id)
);
"""
MIGRATIONS = (("routine", "superset", "INTEGER NOT NULL DEFAULT 0"),
              ("profiles", "share_lifts", "INTEGER NOT NULL DEFAULT 1"),
              ("profiles", "water_remind", "INTEGER NOT NULL DEFAULT 0"),
              ("profiles", "water_from", "TEXT DEFAULT '09:00'"),
              ("profiles", "water_to", "TEXT DEFAULT '20:00'"),
              ("profiles", "water_sent", "TEXT DEFAULT ''"))

DONE = ("s.ended_at IS NOT NULL AND EXISTS(SELECT 1 FROM session_exercises e2 WHERE e2.session_id=s.id "
        "AND (e2.completed=1 OR e2.sets_done>0))")


def e1rm(w, r):
    return round(w * (1 + r / 30.0), 1) if w > 0 and r > 0 else 0.0


def register(app, h):
    db, rows, one, err, body, num, text = h.db, h.rows, h.one, h.err, h.body, h.num, h.text
    login_required, now = h.login_required, h.now

    def name_of(uid):
        u = one("SELECT COALESCE(NULLIF(display_name,''), username) AS n, role FROM users WHERE id=? AND disabled=0", (uid,))
        return u

    def can_see(viewer, uid):
        return viewer == uid or uid in h.friend_ids(viewer)

    def shares(uid):
        p = one("SELECT share_lifts FROM profiles WHERE user_id=?", (uid,))
        return True if not p else bool(p["share_lifts"])

    # ---------------- strength history for one exercise ----------------
    def exercise_sets(uid, name, since=None):
        q = ("SELECT s.id AS sid, s.date, l.set_no, l.weight_lb, l.reps, l.is_pr FROM set_logs l "
             "JOIN session_exercises e ON e.id=l.session_exercise_id JOIN sessions s ON s.id=e.session_id "
             "WHERE s.user_id=? AND s.ended_at IS NOT NULL AND LOWER(e.name)=LOWER(?) AND (l.weight_lb>0 OR l.reps>0) "
             "AND COALESCE(l.kind,'')<>'w'")
        args = [uid, name]
        if since:
            q += " AND s.date>=?"
            args.append(since)
        return rows(q + " ORDER BY s.date, s.id, l.set_no", args)

    def summarize(sets):
        by = {}
        for x in sets:
            by.setdefault((x["date"], x["sid"]), []).append(x)
        points, history = [], []
        rec = {"heaviest": None, "e1rm": None, "best_set": None, "most_reps": None, "best_session": None}
        for (date, sid), ss in by.items():
            heavy = max(ss, key=lambda x: (x["weight_lb"], x["reps"]))
            best = max(ss, key=lambda x: e1rm(x["weight_lb"], x["reps"]))
            bset = max(ss, key=lambda x: x["weight_lb"] * x["reps"])
            vol = round(sum(x["weight_lb"] * x["reps"] for x in ss))
            reps = max(ss, key=lambda x: x["reps"])
            points.append({"date": date, "heaviest": heavy["weight_lb"], "e1rm": e1rm(best["weight_lb"], best["reps"]),
                           "best_set": round(bset["weight_lb"] * bset["reps"]), "volume": vol,
                           "reps": sum(x["reps"] for x in ss)})
            history.append({"date": date, "sets": [{"set_no": x["set_no"], "weight_lb": x["weight_lb"], "reps": x["reps"],
                                                    "pr": bool(x["is_pr"])} for x in ss], "volume": vol})

            def better(key, val, item):
                if rec[key] is None or val > rec[key]["value"]:
                    rec[key] = dict(item, value=val, date=date)
            better("heaviest", heavy["weight_lb"], {"weight_lb": heavy["weight_lb"], "reps": heavy["reps"]})
            better("e1rm", e1rm(best["weight_lb"], best["reps"]), {"weight_lb": best["weight_lb"], "reps": best["reps"]})
            better("best_set", bset["weight_lb"] * bset["reps"], {"weight_lb": bset["weight_lb"], "reps": bset["reps"]})
            better("most_reps", reps["reps"], {"weight_lb": reps["weight_lb"], "reps": reps["reps"]})
            better("best_session", vol, {"sets": len(ss)})
        history.reverse()
        return points, history, rec

    @app.get("/api/exercise-stats")
    @login_required()
    def api_exercise_stats():
        """Chart points, records and past sessions for one exercise. ?range=30|90|365|all"""
        name = text(request.args.get("name"), 80)
        rng = request.args.get("range", "all")
        since = None
        if rng in ("30", "90", "365"):
            since = (dt.date.today() - dt.timedelta(days=int(rng))).isoformat()
        points, _, _ = summarize(exercise_sets(g.user["id"], name, since))
        _, history, rec = summarize(exercise_sets(g.user["id"], name))
        return jsonify({"name": name, "points": points, "history": history[:40], "records": rec,
                        "sessions": len(history)})

    @app.get("/api/my-exercises")
    @login_required()
    def api_my_exercises():
        """Every exercise you've logged, most recent first."""
        data = rows("SELECT e.name, MAX(s.date) AS last, COUNT(DISTINCT s.id) AS times, "
                    "MAX(l.weight_lb) AS heaviest FROM session_exercises e JOIN sessions s ON s.id=e.session_id "
                    "LEFT JOIN set_logs l ON l.session_exercise_id=e.id "
                    "WHERE s.user_id=? AND s.ended_at IS NOT NULL AND e.kind='sets' AND (e.sets_done>0 OR e.completed=1) "
                    "GROUP BY LOWER(e.name) ORDER BY last DESC", (g.user["id"],))
        return jsonify({"exercises": data})

    # ---------------- friend profile ----------------
    @app.get("/api/friends/<int:fid>/profile")
    @login_required()
    def api_friend_profile(fid):
        me = g.user["id"]
        if not can_see(me, fid):
            return err("You can only see friends' profiles.", 404)
        u = name_of(fid)
        if not u:
            return err("Not found.", 404)
        today = dt.date.today()
        total = one("SELECT COUNT(DISTINCT s.date) AS n FROM sessions s WHERE s.user_id=? AND " + DONE, (fid,))["n"]
        weeks = []
        monday = today - dt.timedelta(days=today.weekday())
        for i in range(11, -1, -1):
            a = monday - dt.timedelta(weeks=i)
            z = a + dt.timedelta(days=6)
            r = one("SELECT COALESCE(SUM(s.duration_sec),0) AS secs, COUNT(DISTINCT s.date) AS days FROM sessions s "
                    "WHERE s.user_id=? AND s.date BETWEEN ? AND ? AND " + DONE, (fid, a.isoformat(), z.isoformat()))
            weeks.append({"week": a.isoformat(), "minutes": round(r["secs"] / 60), "workouts": r["days"]})
        plans = []
        for p in rows("SELECT name FROM plans WHERE user_id=? ORDER BY id", (fid,)):
            exs = [r["name"] for r in rows("SELECT name FROM routine WHERE user_id=? AND plan=? ORDER BY position, id",
                                           (fid, p["name"]))]
            plans.append({"name": p["name"], "exercises": exs})
        recent = rows("SELECT s.date, s.plan, ROUND(s.duration_sec/60.0) AS minutes FROM sessions s WHERE s.user_id=? AND "
                      + DONE + " ORDER BY s.started_at DESC LIMIT 8", (fid,))
        lifts = []
        if shares(fid) and shares(me):
            lifts = [r["name"] for r in rows(
                "SELECT e.name FROM session_exercises e JOIN sessions s ON s.id=e.session_id JOIN set_logs l ON l.session_exercise_id=e.id "
                "WHERE s.user_id=? AND l.weight_lb>0 GROUP BY LOWER(e.name) ORDER BY COUNT(*) DESC LIMIT 30", (fid,))]
        return jsonify({"id": fid, "name": u["n"], "role": u["role"], "me": fid == me, "workouts": total,
                        "streak": h.streak_for(fid, today.isoformat()), "weeks": weeks, "plans": plans,
                        "recent": recent, "lifts": lifts, "shares_lifts": shares(fid) and shares(me)})

    @app.get("/api/compare")
    @login_required()
    def api_compare():
        """Your best lifts on one exercise next to a friend's."""
        me, fid = g.user["id"], int(num(request.args.get("friend"), 1, 10 ** 12, 0))
        name = text(request.args.get("name"), 80)
        if fid == me or fid not in h.friend_ids(me):
            return err("You can only compare with friends.", 404)
        if not (shares(fid) and shares(me)):
            return err("Lift comparing is turned off for one of you.", 403)
        out = {}
        for who, uid in (("me", me), ("friend", fid)):
            _, hist, rec = summarize(exercise_sets(uid, name))
            out[who] = {"name": name_of(uid)["n"], "sessions": len(hist),
                        "e1rm": rec["e1rm"]["value"] if rec["e1rm"] else 0,
                        "heaviest": rec["heaviest"]["value"] if rec["heaviest"] else 0,
                        "best_set": round(rec["best_set"]["value"]) if rec["best_set"] else 0,
                        "most_reps": rec["most_reps"]["value"] if rec["most_reps"] else 0}
        mine = {r["n"] for r in rows("SELECT LOWER(e.name) AS n FROM session_exercises e JOIN sessions s ON s.id=e.session_id "
                                     "JOIN set_logs l ON l.session_exercise_id=e.id WHERE s.user_id=? AND l.weight_lb>0", (me,))}
        both = sorted({r["name"] for r in rows(
            "SELECT e.name FROM session_exercises e JOIN sessions s ON s.id=e.session_id JOIN set_logs l ON l.session_exercise_id=e.id "
            "WHERE s.user_id=? AND l.weight_lb>0 GROUP BY LOWER(e.name)", (fid,)) if r["name"].lower() in mine})
        return jsonify({"name": name, "me": out["me"], "friend": out["friend"], "shared": both})

    @app.put("/api/prefs/sharing")
    @login_required()
    def api_pref_sharing():
        db().execute("INSERT OR IGNORE INTO profiles(user_id) VALUES(?)", (g.user["id"],))
        db().execute("UPDATE profiles SET share_lifts=? WHERE user_id=?", (1 if body().get("share_lifts") else 0, g.user["id"]))
        db().commit()
        return jsonify({"share_lifts": shares(g.user["id"])})

    # ---------------- supersets ----------------
    @app.post("/api/routine/<int:rid>/superset")
    @login_required()
    def api_superset(rid):
        """Pair this exercise with the next one in the workout (or split the pair)."""
        uid = g.user["id"]
        r = one("SELECT * FROM routine WHERE id=? AND user_id=?", (rid, uid))
        if not r:
            return err("Not found.", 404)
        lst = rows("SELECT * FROM routine WHERE user_id=? AND plan=? ORDER BY position, id", (uid, r["plan"]))
        i = [x["id"] for x in lst].index(rid)
        if r["superset"]:
            db().execute("UPDATE routine SET superset=0 WHERE user_id=? AND superset=?", (uid, r["superset"]))
        else:
            if i + 1 >= len(lst):
                return err("Add another exercise after this one first.")
            nxt = lst[i + 1]
            if nxt["superset"]:
                db().execute("UPDATE routine SET superset=0 WHERE user_id=? AND superset=?", (uid, nxt["superset"]))
            if r["kind"] != "sets" or nxt["kind"] != "sets":
                return err("Supersets work with sets-and-reps exercises, not timers.")
            db().execute("UPDATE routine SET superset=? WHERE id IN (?,?)", (rid, rid, nxt["id"]))
        db().commit()
        return jsonify({"ok": True})

    # ---------------- favorite foods ----------------
    @app.get("/api/foods/favs")
    @login_required()
    def api_favs():
        return jsonify({"foods": rows("SELECT f.*, 1 AS fav FROM food_favs v JOIN foods f ON f.id=v.food_id "
                                      "WHERE v.user_id=? ORDER BY v.created_at DESC", (g.user["id"],))})

    @app.post("/api/foods/<int:fid>/fav")
    @login_required()
    def api_fav_add(fid):
        f = one("SELECT * FROM foods WHERE id=? AND (owner_id IS NULL OR owner_id=?)", (fid, g.user["id"]))
        if not f:
            return err("Food not found.", 404)
        db().execute("INSERT OR IGNORE INTO food_favs(user_id,food_id,created_at) VALUES(?,?,?)", (g.user["id"], fid, now()))
        db().commit()
        return jsonify({"fav": True})

    @app.delete("/api/foods/<int:fid>/fav")
    @login_required()
    def api_fav_del(fid):
        db().execute("DELETE FROM food_favs WHERE user_id=? AND food_id=?", (g.user["id"], fid))
        db().commit()
        return jsonify({"fav": False})

    # ---------------- water reminders ----------------
    def hm(v, dflt):
        try:
            a, b = map(int, (v or dflt).split(":"))
            return max(0, min(23, a)), max(0, min(59, b))
        except ValueError:
            return map(int, dflt.split(":"))

    @app.put("/api/prefs/water")
    @login_required()
    def api_pref_water():
        b, uid = body(), g.user["id"]
        db().execute("INSERT OR IGNORE INTO profiles(user_id) VALUES(?)", (uid,))
        fr, to = "%02d:%02d" % tuple(hm(b.get("from"), "09:00")), "%02d:%02d" % tuple(hm(b.get("to"), "20:00"))
        db().execute("UPDATE profiles SET water_remind=?, water_from=?, water_to=? WHERE user_id=?",
                     (1 if b.get("on") else 0, fr, to, uid))
        db().commit()
        p = one("SELECT water_remind, water_from, water_to FROM profiles WHERE user_id=?", (uid,))
        return jsonify({"on": bool(p["water_remind"]), "from": p["water_from"], "to": p["water_to"]})

    def process_water(at_utc=None):
        """Every 2 hours inside your window: a nudge, only if you're behind on water."""
        from zoneinfo import ZoneInfo
        at_utc = at_utc or dt.datetime.now(dt.timezone.utc)
        conn = h.connect()
        conn.row_factory = __import__("sqlite3").Row
        due = []
        try:
            for p in conn.execute("SELECT p.* FROM profiles p JOIN users u ON u.id=p.user_id WHERE u.disabled=0 AND "
                                  "p.water_remind=1 AND COALESCE(p.tz,'')<>''").fetchall():
                try:
                    local = at_utc.astimezone(ZoneInfo(p["tz"]))
                except Exception:
                    continue
                fh, fm = hm(p["water_from"], "09:00")
                th, tm = hm(p["water_to"], "20:00")
                start, end, cur = fh * 60 + fm, th * 60 + tm, local.hour * 60 + local.minute
                if cur < start + 120 or cur > end:      # first nudge 2 hours in
                    continue
                slot = "%s-%d" % (local.date().isoformat(), (cur - start) // 120)
                if (cur - start) % 120 > 20 or p["water_sent"] == slot:
                    continue
                goal = p["water_goal_oz"] or 64
                had = conn.execute("SELECT oz FROM water WHERE user_id=? AND date=?",
                                   (p["user_id"], local.date().isoformat())).fetchone()
                oz = had["oz"] if had else 0
                pace = goal * min(1.0, (cur - start) / max(60, end - start))
                due.append((p["user_id"], slot, oz, goal, oz + 4 < pace))
        finally:
            conn.close()
        sent = 0
        with app.app_context():
            for uid, slot, oz, goal, behind in due:
                db().execute("UPDATE profiles SET water_sent=? WHERE user_id=?", (slot, uid))
                if behind:
                    db().execute("INSERT INTO alerts(user_id,due_at,title,body,nudges_left) VALUES(?,?,?,?,0)",
                                 (uid, int(time.time()), "Water break 💧",
                                  "You're at %d of %d oz today. A glass now keeps you on track." % (round(oz), goal)))
                    sent += 1
            db().commit()
        return sent

    # ---------------- one day at a glance ----------------
    @app.get("/api/day")
    @login_required()
    def api_day():
        """Everything for one date: workouts with sets, food by meal, water, weight, steps."""
        uid, d = g.user["id"], h.valid_date(request.args.get("date"))
        sessions = []
        for s in rows("SELECT * FROM sessions WHERE user_id=? AND date=? AND ended_at IS NOT NULL ORDER BY started_at", (uid, d)):
            exs = []
            for e in rows("SELECT * FROM session_exercises WHERE session_id=? ORDER BY id", (s["id"],)):
                if not (e["completed"] or e["sets_done"]):
                    continue
                sets = rows("SELECT set_no, weight_lb, reps, is_pr, COALESCE(kind,'') AS kind, COALESCE(rpe,0) AS rpe FROM set_logs WHERE session_exercise_id=? ORDER BY set_no", (e["id"],))
                exs.append({"id": e["id"], "name": e["name"], "kind": e["kind"], "sets_done": e["sets_done"], "sets_total": e["sets_total"],
                            "seconds": e["seconds"], "sets": sets,
                            "note": e["note"] if s["plan"] == "Quick workout" else ""})
            if exs:
                sessions.append({"id": s["id"], "date": s["date"], "plan": s["plan"], "minutes": round((s["duration_sec"] or 0) / 60), "exercises": exs,
                                 "started_at": s["started_at"]})
        food = rows("SELECT meal, name, calories, protein, carbs, fat FROM diary WHERE user_id=? AND date=? ORDER BY id", (uid, d))
        meals = {}
        for f in food:
            m = meals.setdefault(f["meal"], {"calories": 0, "items": []})
            m["calories"] += f["calories"] or 0
            m["items"].append(f["name"])
        tot = {k: round(sum((f[k] or 0) for f in food), 1) for k in ("calories", "protein", "carbs", "fat")}
        w = one("SELECT oz FROM water WHERE user_id=? AND date=?", (uid, d))
        p = one("SELECT water_goal_oz FROM profiles WHERE user_id=?", (uid,)) or {}
        wt = one("SELECT weight_lb FROM weights WHERE user_id=? AND date=?", (uid, d))
        hd = one("SELECT steps, distance_mi FROM health_daily WHERE user_id=? AND date=?", (uid, d))
        ph = one("SELECT COUNT(*) AS n FROM photos WHERE user_id=? AND date=?", (uid, d))
        return jsonify({"date": d, "sessions": sessions, "meals": meals, "totals": tot,
                        "calorie_goal": h.goals_on(uid, d)["calories"] if getattr(h, "goals_on", None) else h.goals_for(uid)["calories"], "water_oz": w["oz"] if w else 0,
                        "water_goal_oz": p.get("water_goal_oz") or 64, "weight_lb": wt["weight_lb"] if wt else None,
                        "steps": hd["steps"] if hd else None, "photos": ph["n"] if ph else 0})

    app.process_water = process_water
    h.periodic.append(process_water)
    h.features.extend(["exercise_stats", "friend_profiles", "compare", "supersets", "favorite_foods", "water_reminders"])
