"""
Planning extras: a weekly workout schedule, quick calories, the Sunday recap
(an in-app card plus a lock-screen alert), and "download my data".
"""

import csv
import datetime as dt
import io
import json
import time
import zipfile

from flask import g, jsonify, request, send_file

SCHEMA = ""
MIGRATIONS = (("profiles", "schedule", "TEXT DEFAULT ''"), ("profiles", "tz", "TEXT DEFAULT ''"),
              ("profiles", "recap", "INTEGER NOT NULL DEFAULT 1"), ("profiles", "recap_sent", "TEXT DEFAULT ''"))
MEALS = ("breakfast", "lunch", "dinner", "snacks")
DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def register(app, h):
    db, rows, one, err, body, num, text = h.db, h.rows, h.one, h.err, h.body, h.num, h.text
    login_required, valid_date, now = h.login_required, h.valid_date, h.now

    def profile(uid):
        return one("SELECT * FROM profiles WHERE user_id=?", (uid,)) or {}

    def ensure_profile(uid):
        db().execute("INSERT OR IGNORE INTO profiles(user_id) VALUES(?)", (uid,))

    # ---------------- weekly schedule ----------------
    def schedule_for(uid):
        try:
            raw = json.loads(profile(uid).get("schedule") or "{}")
        except ValueError:
            raw = {}
        names = h.plan_names(uid)
        return {k: v for k, v in raw.items() if k in [str(i) for i in range(7)] and (v == "rest" or v in names)}

    @app.get("/api/schedule")
    @login_required()
    def api_schedule():
        """Which workout goes on which day. Keys 0-6 are Monday-Sunday; "rest" means a rest day."""
        return jsonify({"days": schedule_for(g.user["id"]), "plans": h.plan_names(g.user["id"])})

    @app.put("/api/schedule")
    @login_required()
    def api_schedule_set():
        uid, names = g.user["id"], h.plan_names(g.user["id"])
        days = body().get("days") or {}
        clean = {}
        for k, v in (days.items() if isinstance(days, dict) else []):
            if str(k) in [str(i) for i in range(7)] and (v == "rest" or v in names):
                clean[str(k)] = v
        ensure_profile(uid)
        db().execute("UPDATE profiles SET schedule=? WHERE user_id=?", (json.dumps(clean), uid))
        db().commit()
        return jsonify({"days": clean, "plans": names})

    # ---------------- quick calories ----------------
    @app.post("/api/diary/quick")
    @login_required()
    def api_diary_quick():
        """Log a number of calories (and macros if you know them) without making a food."""
        b = body()
        cal = num(b.get("calories"), 0, 10000)
        if cal is None:
            return err("Type how many calories.")
        meal = b.get("meal") if b.get("meal") in MEALS else "snacks"
        name = text(b.get("name"), 80) or "Quick calories"
        h.add_diary(g.user["id"], valid_date(b.get("date")), meal, name, "quick add", 1, cal,
                    num(b.get("protein"), 0, 500, 0), num(b.get("carbs"), 0, 800, 0), num(b.get("fat"), 0, 500, 0))
        return jsonify({"ok": True})

    # ---------------- weekly recap ----------------
    def recap(uid, end):
        """The 7 days ending on `end` (a date)."""
        start = end - dt.timedelta(days=6)
        a, z = start.isoformat(), end.isoformat()
        pa, pz = (start - dt.timedelta(days=7)).isoformat(), (start - dt.timedelta(days=1)).isoformat()
        done = ("s.ended_at IS NOT NULL AND EXISTS(SELECT 1 FROM session_exercises e WHERE e.session_id=s.id "
                "AND (e.completed=1 OR e.sets_done>0))")
        w = one("SELECT COUNT(DISTINCT s.date) AS days, COALESCE(SUM(s.duration_sec),0) AS secs FROM sessions s "
                "WHERE s.user_id=? AND s.date BETWEEN ? AND ? AND " + done, (uid, a, z))
        pw = one("SELECT COUNT(DISTINCT s.date) AS days FROM sessions s WHERE s.user_id=? AND s.date BETWEEN ? AND ? AND " + done,
                 (uid, pa, pz))
        sets = one("SELECT COALESCE(SUM(e.sets_done),0) AS n FROM session_exercises e JOIN sessions s ON s.id=e.session_id "
                   "WHERE s.user_id=? AND s.date BETWEEN ? AND ? AND s.ended_at IS NOT NULL", (uid, a, z))
        prs = one("SELECT COUNT(*) AS n FROM set_logs l JOIN session_exercises e ON e.id=l.session_exercise_id "
                  "JOIN sessions s ON s.id=e.session_id WHERE s.user_id=? AND s.date BETWEEN ? AND ? AND l.is_pr=1", (uid, a, z))
        food = rows("SELECT date, SUM(calories) AS cal, SUM(protein) AS pro FROM diary WHERE user_id=? AND date BETWEEN ? AND ? "
                    "GROUP BY date", (uid, a, z))
        water = rows("SELECT oz FROM water WHERE user_id=? AND date BETWEEN ? AND ?", (uid, a, z))
        wgoal = (profile(uid).get("water_goal_oz") or 64)
        before = one("SELECT weight_lb FROM weights WHERE user_id=? AND date<? ORDER BY date DESC LIMIT 1", (uid, a))
        inside = rows("SELECT date, weight_lb FROM weights WHERE user_id=? AND date BETWEEN ? AND ? ORDER BY date", (uid, a, z))
        first = before["weight_lb"] if before else (inside[0]["weight_lb"] if inside else None)
        last = inside[-1]["weight_lb"] if inside else None
        goal = (profile(uid).get("workouts_per_week") or 3)
        return {
            "start": a, "end": z,
            "workouts": w["days"], "workouts_goal": goal, "minutes": round(w["secs"] / 60), "sets": sets["n"],
            "records": prs["n"], "workouts_prev": pw["days"],
            "food_days": len(food),
            "avg_calories": round(sum(f["cal"] or 0 for f in food) / len(food)) if food else None,
            "avg_protein": round(sum(f["pro"] or 0 for f in food) / len(food)) if food else None,
            "calorie_goal": h.goals_for(uid)["calories"],
            "avg_water_oz": round(sum(x["oz"] for x in water) / 7) if water else 0,
            "water_days_met": sum(1 for x in water if x["oz"] >= wgoal), "water_goal_oz": wgoal,
            "weight_start": first, "weight_end": last,
            "weight_change": round(last - first, 1) if (first is not None and last is not None and inside) else None,
        }

    def recap_line(r):
        bits = ["%d workout%s" % (r["workouts"], "" if r["workouts"] == 1 else "s")]
        if r["records"]:
            bits.append("%d new record%s" % (r["records"], "" if r["records"] == 1 else "s"))
        if r["avg_calories"] is not None and h.food_on():
            bits.append("avg %s cal" % format(r["avg_calories"], ","))
        if r["avg_water_oz"]:
            bits.append("%d oz water a day" % r["avg_water_oz"])
        if r["weight_change"]:
            bits.append("%s%s lb" % ("+" if r["weight_change"] > 0 else "−", abs(r["weight_change"])))
        return " · ".join(bits)

    @app.get("/api/recap")
    @login_required()
    def api_recap():
        """Your week: workouts, food, water and weight for the 7 days ending on `end` (default today)."""
        end = dt.date.fromisoformat(valid_date(request.args.get("end")))
        r = recap(g.user["id"], end)
        r["line"] = recap_line(r)
        r["enabled"] = bool(profile(g.user["id"]).get("recap", 1))
        return jsonify(r)

    @app.put("/api/prefs/planner")
    @login_required()
    def api_planner_prefs():
        """Time zone (so the recap comes on your Sunday evening) and whether to send it."""
        from zoneinfo import ZoneInfo
        b, uid = body(), g.user["id"]
        ensure_profile(uid)
        tz = text(b.get("tz"), 60)
        if tz:
            try:
                ZoneInfo(tz)
                db().execute("UPDATE profiles SET tz=? WHERE user_id=?", (tz, uid))
            except Exception:
                pass
        if "recap" in b:
            db().execute("UPDATE profiles SET recap=? WHERE user_id=?", (1 if b.get("recap") else 0, uid))
        db().commit()
        p = profile(uid)
        return jsonify({"tz": p.get("tz") or "", "recap": bool(p.get("recap", 1))})

    def process_recaps(at_utc=None):
        """Sunday between 6 and 9 pm in each person's time zone: one recap alert."""
        from zoneinfo import ZoneInfo
        at_utc = at_utc or dt.datetime.now(dt.timezone.utc)
        conn = h.connect()
        conn.row_factory = __import__("sqlite3").Row
        due = []
        try:
            for p in conn.execute("SELECT p.user_id, p.tz, p.recap_sent FROM profiles p JOIN users u ON u.id=p.user_id "
                                  "WHERE u.disabled=0 AND p.recap=1 AND COALESCE(p.tz,'')<>''").fetchall():
                try:
                    local = at_utc.astimezone(ZoneInfo(p["tz"]))
                except Exception:
                    continue
                if local.weekday() == 6 and 18 <= local.hour < 21 and p["recap_sent"] != local.date().isoformat():
                    due.append((p["user_id"], local.date()))
        finally:
            conn.close()
        if not due:
            return 0
        with app.app_context():
            for uid, day in due:
                r = recap(uid, day)
                line = recap_line(r)
                db().execute("UPDATE profiles SET recap_sent=? WHERE user_id=?", (day.isoformat(), uid))
                db().execute("INSERT INTO alerts(user_id,due_at,title,body,nudges_left) VALUES(?,?,?,?,0)",
                             (uid, int(time.time()), "Your week in GymPulse", line[:160]))
                db().execute("INSERT INTO notifications(user_id,kind,text,created_at) VALUES(?,?,?,?)",
                             (uid, "recap", "Your week: " + line, int(time.time())))
            db().commit()
        return len(due)

    app.process_recaps = process_recaps
    h.periodic.append(process_recaps)

    # ---------------- download my data ----------------
    def table_csv(head, data):
        out = io.StringIO()
        wr = csv.writer(out)
        wr.writerow(head)
        for r in data:
            wr.writerow(["" if r[k] is None else r[k] for k in head])
        return out.getvalue()

    @app.get("/api/export")
    @login_required()
    def api_export():
        """A .zip of spreadsheets (CSV) with your workouts, food, weight, measurements and water."""
        uid = g.user["id"]
        files = {
            "workouts.csv": table_csv(
                ["date", "workout", "minutes", "exercise", "set", "weight_lb", "reps", "record"],
                rows("SELECT s.date, s.plan AS workout, ROUND(s.duration_sec/60.0) AS minutes, e.name AS exercise, "
                     "l.set_no AS 'set', l.weight_lb, l.reps, CASE WHEN l.is_pr=1 THEN 'yes' ELSE '' END AS record "
                     "FROM sessions s JOIN session_exercises e ON e.session_id=s.id "
                     "LEFT JOIN set_logs l ON l.session_exercise_id=e.id WHERE s.user_id=? AND s.ended_at IS NOT NULL "
                     "ORDER BY s.date, s.id, e.id, l.set_no", (uid,))),
            "food.csv": table_csv(
                ["date", "meal", "name", "serving", "servings", "calories", "protein", "carbs", "fat", "fiber", "sugar", "sodium"],
                rows("SELECT date, meal, name, serving, servings, calories, protein, carbs, fat, fiber, sugar, sodium "
                     "FROM diary WHERE user_id=? ORDER BY date, id", (uid,))),
            "weight.csv": table_csv(["date", "weight_lb"],
                                    rows("SELECT date, weight_lb FROM weights WHERE user_id=? ORDER BY date", (uid,))),
            "measurements.csv": table_csv(
                ["date", "waist_in", "hips_in", "chest_in", "arm_in", "thigh_in"],
                rows("SELECT date, waist_in, hips_in, chest_in, arm_in, thigh_in FROM measurements WHERE user_id=? "
                     "ORDER BY date", (uid,))),
            "water.csv": table_csv(["date", "oz"], rows("SELECT date, oz FROM water WHERE user_id=? ORDER BY date", (uid,))),
        }
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for name, data in files.items():
                z.writestr(name, "﻿" + data)   # the mark at the start makes Excel read it correctly
            z.writestr("README.txt", "Your GymPulse data, exported %s.\nEach .csv file opens in Excel, Numbers or Google Sheets.\n"
                       % dt.date.today().isoformat())
        buf.seek(0)
        return send_file(buf, mimetype="application/zip", as_attachment=True,
                         download_name="gympulse-data-%s.zip" % dt.date.today().isoformat())

    h.features.extend(["schedule", "quick_calories", "recap", "export"])
