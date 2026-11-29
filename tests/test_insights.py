import datetime as dt
import os
import sys

os.environ["GYMPULSE_NO_THREADS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from test_app import app, client, setup_admin, add_user, H  # noqa: F401,E402
from test_planner import workout  # noqa: E402


def befriend(a, b, bname):
    a.post("/api/friends/request", json={"username": bname}, headers=H)
    req = b.get("/api/friends").get_json()["incoming"][0]
    b.post("/api/friends/%d/accept" % req["id"], headers=H)


def test_exercise_stats(app):
    c = client(app); setup_admin(c)
    workout(c, "a", "2026-03-02", 100, 10)
    workout(c, "b", "2026-03-04", 110, 8)
    r = c.get("/api/exercise-stats?name=leg press").get_json()
    assert [p["heaviest"] for p in r["points"]] == [100, 110]
    assert r["records"]["heaviest"]["value"] == 110 and r["records"]["most_reps"]["value"] == 10
    assert r["records"]["e1rm"]["value"] == round(110 * (1 + 8 / 30), 1)
    assert r["history"][0]["date"] == "2026-03-04" and len(r["history"][0]["sets"]) == 3
    names = [e["name"] for e in c.get("/api/my-exercises").get_json()["exercises"]]
    assert names == ["Leg Press"]


def test_friend_profile_and_compare(app):
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    stranger = add_user(c, "lee")
    workout(c, "a", "2026-03-02", 100, 10)
    workout(pat, "p", "2026-03-03", 140, 5)
    pid = pat.get("/api/me").get_json()["user"]["id"]
    assert c.get("/api/friends/%d/profile" % pid).status_code == 404      # not friends yet
    befriend(c, pat, "pat")
    p = c.get("/api/friends/%d/profile" % pid).get_json()
    assert p["workouts"] == 1 and len(p["weeks"]) == 12 and p["lifts"] == ["Leg Press"]
    cmp_ = c.get("/api/compare?friend=%d&name=Leg Press" % pid).get_json()
    assert cmp_["friend"]["heaviest"] == 140 and cmp_["me"]["heaviest"] == 100 and cmp_["shared"] == ["Leg Press"]
    lid = stranger.get("/api/me").get_json()["user"]["id"]
    assert c.get("/api/compare?friend=%d&name=Leg Press" % lid).status_code == 404
    pat.put("/api/prefs/sharing", json={"share_lifts": False}, headers=H)
    assert c.get("/api/compare?friend=%d&name=Leg Press" % pid).status_code == 403
    assert c.get("/api/friends/%d/profile" % pid).get_json()["lifts"] == []


def test_superset_pairing(app):
    c = client(app); setup_admin(c)
    rt = [r for r in c.get("/api/routine").get_json()["routine"] if r["kind"] == "sets"]
    a = rt[0]
    assert c.post("/api/routine/%d/superset" % a["id"], headers=H).status_code == 200
    after = c.get("/api/routine").get_json()["routine"]
    paired = [r for r in after if r["superset"]]
    assert len(paired) == 2 and paired[0]["superset"] == a["id"]
    c.post("/api/routine/%d/superset" % a["id"], headers=H)    # tap again to split
    assert not any(r["superset"] for r in c.get("/api/routine").get_json()["routine"])


def test_favorite_foods(app):
    c = client(app); setup_admin(c)
    f = c.post("/api/foods", json={"name": "Greek yogurt", "serving": "1 cup", "calories": 130}, headers=H).get_json()["food"]
    c.post("/api/foods/%d/fav" % f["id"], headers=H)
    assert [x["name"] for x in c.get("/api/foods/favs").get_json()["foods"]] == ["Greek yogurt"]
    c.delete("/api/foods/%d/fav" % f["id"], headers=H)
    assert c.get("/api/foods/favs").get_json()["foods"] == []


def test_water_reminder(app):
    c = client(app); setup_admin(c)
    c.put("/api/prefs/planner", json={"tz": "America/Indiana/Indianapolis"}, headers=H)
    c.put("/api/prefs/water", json={"on": True, "from": "09:00", "to": "21:00"}, headers=H)
    at = dt.datetime(2026, 3, 2, 18, 5, tzinfo=dt.timezone.utc)     # 1:05 pm in Indiana, 4 hours in
    assert app.process_water(at) == 1
    assert app.process_water(at) == 0                                # once per 2-hour slot
    c.post("/api/water", json={"date": "2026-03-02", "add_oz": 64}, headers=H)
    assert app.process_water(at + dt.timedelta(hours=2)) == 0          # on track: no nudge


def test_bodyfat_measurement(app):
    c = client(app); setup_admin(c)
    m = c.post("/api/measurements", json={"date": "2026-03-02", "bodyfat_pct": 24.5, "waist_in": 40}, headers=H).get_json()
    assert m["measurements"][0]["bodyfat_pct"] == 24.5


def test_day_summary(app):
    c = client(app); setup_admin(c)
    workout(c, "d1", "2026-03-02", 100, 10)
    c.post("/api/diary/quick", json={"date": "2026-03-02", "meal": "lunch", "calories": 600, "name": "Sandwich"}, headers=H)
    c.post("/api/water", json={"date": "2026-03-02", "add_oz": 24}, headers=H)
    c.post("/api/weight", json={"weight_lb": 250, "date": "2026-03-02"}, headers=H)
    d = c.get("/api/day?date=2026-03-02").get_json()
    assert d["sessions"][0]["exercises"][0]["name"] == "Leg Press" and len(d["sessions"][0]["exercises"][0]["sets"]) == 3
    assert d["meals"]["lunch"]["items"] == ["Sandwich"] and d["totals"]["calories"] == 600
    assert d["water_oz"] == 24 and d["weight_lb"] == 250
    assert c.get("/api/day?date=2026-03-03").get_json()["sessions"] == []
