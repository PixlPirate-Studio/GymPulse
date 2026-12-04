import datetime as dt
import io
import os
import sys
import zipfile

os.environ["GYMPULSE_NO_THREADS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from test_app import app, client, setup_admin, H  # noqa: F401,E402


def workout(c, cid, date, weight, reps, sets=3, target="8-10"):
    t = int(dt.datetime.fromisoformat(date + "T18:00:00").timestamp())
    p = {"cid": cid, "plan": "Beginner routine", "date": date, "started_at": t, "ended_at": t + 1800,
         "exercises": [{"cid": cid + "e", "name": "Leg Press", "kind": "sets", "sets_total": sets, "sets_done": sets, "reps": target,
                        "sets": [{"set_no": i + 1, "weight_lb": weight, "reps": reps} for i in range(sets)]}]}
    assert c.post("/api/sync/workout", json=p, headers=H).status_code == 200


def test_go_up_suggestion(app):
    c = client(app); setup_admin(c)
    workout(c, "a", "2026-03-02", 100, 10)
    assert c.get("/api/exercise-history?name=Leg Press").get_json()["suggest"] is None   # only once so far
    workout(c, "b", "2026-03-04", 100, 10)
    s = c.get("/api/exercise-history?name=Leg Press").get_json()["suggest"]
    assert s == {"weight_lb": 105, "from": 100, "reps": 10}
    workout(c, "c", "2026-03-06", 105, 7)   # missed reps at the new weight: no suggestion
    assert c.get("/api/exercise-history?name=Leg Press").get_json()["suggest"] is None
    workout(c, "d", "2026-03-08", 20, 10, target="10")
    workout(c, "e", "2026-03-10", 20, 10, target="10")
    assert c.get("/api/exercise-history?name=Leg Press").get_json()["suggest"]["weight_lb"] == 22.5   # light weights go up 2.5


def test_schedule(app):
    c = client(app); setup_admin(c)
    r = c.put("/api/schedule", json={"days": {"0": "Beginner routine", "2": "rest", "3": "No such plan", "9": "rest"}}, headers=H).get_json()
    assert r["days"] == {"0": "Beginner routine", "2": "rest"}
    assert c.get("/api/schedule").get_json()["days"]["2"] == "rest"


def test_quick_calories(app):
    c = client(app); setup_admin(c)
    assert c.post("/api/diary/quick", json={"meal": "lunch", "date": "2026-03-02"}, headers=H).status_code == 400
    c.post("/api/diary/quick", json={"meal": "lunch", "date": "2026-03-02", "calories": 640, "protein": 30, "name": "Burger"}, headers=H)
    d = c.get("/api/diary?date=2026-03-02").get_json()
    assert d["entries"][0]["name"] == "Burger" and d["totals"]["calories"] == 640 and d["totals"]["protein"] == 30


def test_recap_and_alert(app):
    c = client(app); setup_admin(c)
    workout(c, "r1", "2026-03-02", 100, 10)
    workout(c, "r2", "2026-03-05", 100, 10)
    c.post("/api/diary/quick", json={"date": "2026-03-03", "calories": 2000}, headers=H)
    c.post("/api/diary/quick", json={"date": "2026-03-04", "calories": 1800}, headers=H)
    c.post("/api/weight", json={"weight_lb": 250, "date": "2026-02-27"}, headers=H)
    c.post("/api/weight", json={"weight_lb": 248, "date": "2026-03-07"}, headers=H)
    r = c.get("/api/recap?end=2026-03-08").get_json()
    assert r["workouts"] == 2 and r["avg_calories"] == 1900 and r["weight_change"] == -2.0 and r["minutes"] == 60
    assert "2 workouts" in r["line"] and "−2.0 lb" in r["line"]
    c.put("/api/prefs/planner", json={"tz": "America/Indiana/Indianapolis"}, headers=H)
    sunday_7pm = dt.datetime(2026, 3, 9, 0, 0, tzinfo=dt.timezone.utc)   # Sun Mar 8, 7 pm in Indiana
    assert app.process_recaps(sunday_7pm) == 1
    assert app.process_recaps(sunday_7pm) == 0   # only once
    notes = c.get("/api/notifications").get_json()["items"]
    assert any(n["kind"] == "recap" for n in notes)
    c.put("/api/prefs/planner", json={"recap": False}, headers=H)
    assert app.process_recaps(sunday_7pm + dt.timedelta(days=7)) == 0


def test_export(app):
    c = client(app); setup_admin(c)
    workout(c, "x1", "2026-03-02", 100, 10)
    c.post("/api/diary/quick", json={"date": "2026-03-03", "calories": 500, "name": "Pizza"}, headers=H)
    r = c.get("/api/export")
    assert r.status_code == 200 and r.mimetype == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(r.data))
    assert {"workouts.csv", "food.csv", "weight.csv", "measurements.csv", "water.csv"} <= set(z.namelist())
    assert "Leg Press" in z.read("workouts.csv").decode("utf-8-sig") and "Pizza" in z.read("food.csv").decode("utf-8-sig")
    assert client(app).get("/api/export").status_code == 401


def test_admin_deletes_user(app):
    from test_nutrition_recipes import jpeg
    c = client(app); setup_admin(c)
    c.post("/api/admin/users", json={"username": "pat", "password": "password1"}, headers=H)
    pat = client(app)
    pat.post("/api/login", json={"username": "pat", "password": "password1"}, headers=H)
    pat.post("/api/diary/quick", json={"calories": 300}, headers=H)
    pat.post("/api/photos", data={"photo": (jpeg(), "p.jpg")}, headers=H, content_type="multipart/form-data")
    pid = [u for u in c.get("/api/admin/users").get_json()["users"] if u["username"] == "pat"][0]["id"]
    me = c.get("/api/me").get_json()["user"]["id"]
    assert c.delete("/api/admin/users/%d" % me, headers=H).status_code == 400          # not yourself
    assert pat.delete("/api/admin/users/%d" % me, headers=H).status_code == 403        # admins only
    folder = os.path.join(app.h.data_dir, "photos", str(pid))
    assert os.path.isdir(folder)
    users = c.delete("/api/admin/users/%d" % pid, headers=H).get_json()["users"]
    assert all(u["username"] != "pat" for u in users)
    assert not os.path.exists(folder)
    with app.app_context():
        assert app.h.one("SELECT COUNT(*) AS n FROM diary WHERE user_id=?", (pid,))["n"] == 0
    assert pat.get("/api/me").get_json().get("user") is None   # their sign-in stops working
    assert pat.get("/api/diary").status_code == 401


def test_new_workout_then_add_exercise(app):
    c = client(app); setup_admin(c)
    assert c.post("/api/plans", json={"name": "Leg day", "copy_from": ""}, headers=H).status_code == 200
    r = c.post("/api/routine", json={"plan": "Leg day", "name": "Squat", "category": "Legs", "kind": "sets",
                                     "sets_total": 3, "reps": "8-10"}, headers=H)
    assert r.status_code == 200
    d = c.get("/api/routine?plan=Leg day").get_json()
    assert "Leg day" in d["plans"] and any(e["name"] == "Squat" and e.get("plan", "Leg day") == "Leg day" for e in d["routine"])


def test_delete_last_workout_and_wipe_all(app):
    c = client(app); setup_admin(c)
    plans = c.get("/api/routine").get_json()["plans"]
    for p in plans[:-1]:
        c.delete("/api/plans?name=" + p, headers=H)
    r = c.delete("/api/plans?name=" + plans[-1], headers=H)
    assert r.status_code == 200
    d = r.get_json()
    assert d["plans"] == ["My workout"] and d["routine"] == []
    c.post("/api/plans", json={"name": "Push", "copy_from": ""}, headers=H)
    c.post("/api/routine", json={"plan": "Push", "name": "Bench", "kind": "sets", "sets_total": 3}, headers=H)
    assert c.post("/api/reset", json={"what": ["plans"]}, headers=H).status_code == 200
    d = c.get("/api/routine").get_json()
    assert d["plans"] == ["My workout"] and d["routine"] == []


def test_templates_and_library(app):
    import guide
    c = client(app); setup_admin(c)
    ts = c.get("/api/programs/templates").get_json()["templates"]
    assert any(t["key"] == "circuit" for t in ts) and all(t["exercises"] for t in ts)
    r = c.post("/api/programs/template", json={"key": "circuit"}, headers=H).get_json()
    rt = c.get("/api/routine?plan=" + r["plan"]).get_json()
    assert r["plan"] == "30-Minute Circuit" and len([x for x in rt["routine"] if x["plan"] == r["plan"]]) == 17
    assert c.post("/api/programs/template", json={"key": "circuit"}, headers=H).get_json()["plan"] == "30-Minute Circuit (2)"
    assert len(c.get("/api/exercise-guide").get_json()["cards"]) == len(guide.G) >= 60
    assert c.get("/api/exercise-guide?name=Gravitron").get_json()["card"]["slug"] == "assisted-pullup"
