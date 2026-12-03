import datetime as dt
import io
import os
import sys

os.environ["GYMPULSE_NO_THREADS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from test_app import app, client, setup_admin, add_user, H  # noqa: F401,E402
from test_insights import befriend  # noqa: E402


def test_ui_prefs(app):
    c = client(app); setup_admin(c)
    p = c.get("/api/ui-prefs").get_json()
    assert p["simple"] is True and p["welcomed"] is False and p["tips"] == []
    p = c.put("/api/ui-prefs", json={"simple": False, "welcomed": True, "tip": "today", "food_time": "20:15", "bogus": 1}, headers=H).get_json()
    assert p["simple"] is False and p["welcomed"] and p["tips"] == ["today"] and p["food_time"] == "20:15" and "bogus" not in p
    assert c.put("/api/ui-prefs", json={"reset_tips": True}, headers=H).get_json()["tips"] == []


def test_machine_photos(app):
    from PIL import Image
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    buf = io.BytesIO(); Image.new("RGB", (2000, 1500), "purple").save(buf, "JPEG")
    r = pat.post("/api/machine-photo", data={"name": "Seated Leg Press Machine", "photo": (io.BytesIO(buf.getvalue()), "m.jpg")},
                 headers=H, content_type="multipart/form-data").get_json()
    assert r["key"] == "seated-leg-press"
    assert "seated-leg-press" in c.get("/api/machine-photos").get_json()["photos"]
    img = Image.open(io.BytesIO(c.get("/api/machine-photo/seated-leg-press").data))
    assert max(img.size) == 1200
    lee = add_user(c, "lee")
    assert lee.delete("/api/machine-photo/seated-leg-press", headers=H).status_code == 404     # not theirs
    assert c.delete("/api/machine-photo/seated-leg-press", headers=H).status_code == 200       # admin can
    assert c.get("/api/machine-photo/seated-leg-press").status_code == 404


def test_family_week(app):
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    befriend(c, pat, "pat")
    today = dt.date.today()
    t = int(dt.datetime.now().timestamp())
    pat.post("/api/sync/workout", json={"cid": "q", "plan": "Quick workout", "date": today.isoformat(), "started_at": t - 600, "ended_at": t,
                                        "exercises": [{"cid": "e", "name": "Walk", "kind": "timed", "completed": True, "seconds": 600}]}, headers=H)
    r = c.get("/api/family-week?today=" + today.isoformat()).get_json()
    assert len(r["members"]) == 2 and r["done"] == 1 and r["goal"] == 6
    assert [m for m in r["members"] if m["me"]][0]["done"] == 0


def test_food_nudge(app):
    c = client(app); setup_admin(c)
    c.put("/api/prefs/planner", json={"tz": "America/New_York"}, headers=H)
    c.put("/api/ui-prefs", json={"remind_food": True, "food_time": "19:30"}, headers=H)
    utc = dt.timezone.utc
    assert app.process_nudges(dt.datetime(2026, 3, 3, 23, 0, tzinfo=utc)) == 0     # 6:00pm, too early
    assert app.process_nudges(dt.datetime(2026, 3, 4, 0, 35, tzinfo=utc)) == 1     # 7:35pm, nothing logged
    assert app.process_nudges(dt.datetime(2026, 3, 4, 0, 40, tzinfo=utc)) == 0     # only once a day
