import io
import os
import sys

os.environ["GYMPULSE_NO_THREADS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from test_app import app, client, setup_admin, add_user, H  # noqa: F401,E402
from test_insights import befriend  # noqa: E402
import datetime as dt  # noqa: E402


def sync(c, cid, date, sets, name="Bench Press", category="Chest"):
    t = int(dt.datetime.fromisoformat(date + "T18:00:00").timestamp())
    p = {"cid": cid, "plan": "Push", "date": date, "started_at": t, "ended_at": t + 1800,
         "exercises": [{"cid": cid + "e", "name": name, "kind": "sets", "category": category, "sets_total": len(sets),
                        "sets_done": len(sets), "reps": "8-10", "sets": [dict(s, set_no=i + 1) for i, s in enumerate(sets)]}]}
    r = c.post("/api/sync/workout", json=p, headers=H)
    assert r.status_code == 200
    return r.get_json()


def test_set_types_rpe_and_warmups_never_records(app):
    c = client(app); setup_admin(c)
    sync(c, "a", "2026-03-02", [{"weight_lb": 100, "reps": 8}])
    s = sync(c, "b", "2026-03-04", [{"weight_lb": 200, "reps": 10, "kind": "w"}, {"weight_lb": 105, "reps": 8, "rpe": 8.5},
                                    {"weight_lb": 90, "reps": 12, "kind": "d"}, {"weight_lb": 1, "reps": 1, "kind": "zzz"}])
    sets = c.get("/api/day?date=2026-03-04").get_json()["sessions"][0]["exercises"][0]["sets"]
    assert [x["kind"] for x in sets] == ["w", "", "d", ""] and sets[1]["rpe"] == 8.5
    assert [x["is_pr"] for x in sets[:2]] == [0, 1]                  # the heavy warm-up isn't a record
    st = c.get("/api/exercise-stats?name=bench press").get_json()
    assert st["records"]["heaviest"]["value"] == 105                 # warm-ups left out of stats


def test_muscle_week_and_repeat(app):
    c = client(app); setup_admin(c)
    today = dt.date.today().isoformat()
    sync(c, "a", today, [{"weight_lb": 50, "reps": 10, "kind": "w"}, {"weight_lb": 100, "reps": 8}, {"weight_lb": 100, "reps": 8}])
    r = c.get("/api/muscle-week?days=7&today=" + today).get_json()
    assert r["exercises"] == [{"name": "Bench Press", "category": "Chest", "sets": 2}]
    sid = c.get("/api/day?date=" + today).get_json()["sessions"][0]["id"]
    rp = c.get("/api/session/%d/repeat" % sid).get_json()
    assert rp["plan"] == "Push" and rp["exercises"][0]["name"] == "Bench Press" and rp["exercises"][0]["sets_total"] == 3
    pat = add_user(c, "pat")
    assert pat.get("/api/session/%d/repeat" % sid).status_code == 404


def test_comments(app):
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    lee = add_user(c, "lee")
    befriend(c, pat, "pat")
    sync(c, "a", "2026-03-02", [{"weight_lb": 100, "reps": 8}])
    ev = pat.get("/api/feed").get_json()["events"][0]
    r = pat.post("/api/feed/%d/comments" % ev["id"], json={"text": "Strong!"}, headers=H).get_json()
    assert r["comments"][0]["text"] == "Strong!" and r["owner_id"] == ev["user_id"]
    assert lee.post("/api/feed/%d/comments" % ev["id"], json={"text": "hi"}, headers=H).status_code == 404   # not a friend
    assert pat.post("/api/feed/%d/comments" % ev["id"], json={"text": "  "}, headers=H).status_code == 400
    assert c.get("/api/feed").get_json()["events"][0]["comments"] == 1
    assert any(n["kind"] == "comment" for n in c.get("/api/notifications").get_json()["items"])
    cid = r["comments"][0]["id"]
    assert lee.delete("/api/comments/%d" % cid, headers=H).status_code == 404
    assert c.delete("/api/comments/%d" % cid, headers=H).get_json()["comments"] == []   # post owner can remove


def test_folders_and_checkin(app):
    c = client(app); setup_admin(c)
    c.post("/api/plans", json={"name": "Push", "copy_from": ""}, headers=H)
    assert c.put("/api/plan-folders", json={"plan": "Push", "folder": "PPL"}, headers=H).get_json()["folders"] == {"Push": "PPL"}
    assert c.put("/api/plan-folders", json={"plan": "Nope", "folder": "PPL"}, headers=H).status_code == 404
    c.put("/api/plans", json={"old": "Push", "new": "Push A"}, headers=H)
    assert c.get("/api/plan-folders").get_json()["folders"] == {"Push A": "PPL"}   # folder follows a rename
    assert c.put("/api/plan-folders", json={"plan": "Push A", "folder": ""}, headers=H).get_json()["folders"] == {}
    r = c.put("/api/checkin", json={"date": "2026-03-02", "feel": 4}, headers=H).get_json()
    assert r["checkin"]["feel"] == 4
    assert c.put("/api/checkin", json={"date": "2026-03-02", "feel": 0}, headers=H).status_code == 400


def test_avatars(app):
    from PIL import Image
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    buf = io.BytesIO(); Image.new("RGB", (900, 600), "purple").save(buf, "JPEG")
    r = c.post("/api/me/avatar", data={"photo": (io.BytesIO(buf.getvalue()), "me.jpg")}, headers=H, content_type="multipart/form-data")
    assert r.status_code == 200
    me = c.get("/api/me").get_json()["user"]["id"]
    assert str(me) in pat.get("/api/avatars").get_json()["avatars"]
    img = Image.open(io.BytesIO(pat.get("/api/avatar/%d" % me).data))
    assert img.size == (400, 400)
    bad = c.post("/api/me/avatar", data={"photo": (io.BytesIO(b"nope"), "x.jpg")}, headers=H, content_type="multipart/form-data")
    assert bad.status_code == 400
    c.delete("/api/me/avatar", headers=H)
    assert pat.get("/api/avatar/%d" % me).status_code == 404


def test_discard_unfinished_by_phone_id(app):
    c = client(app); setup_admin(c)
    t = int(dt.datetime.now().timestamp())
    c.post("/api/sync/workout", json={"cid": "live1", "plan": "Push", "date": dt.date.today().isoformat(), "started_at": t,
                                      "exercises": [{"cid": "e", "name": "Bench", "kind": "sets", "sets_total": 3}]}, headers=H)
    assert c.get("/api/session/active").get_json()["session"]
    assert c.delete("/api/sync/workout/live1", headers=H).status_code == 200
    assert not c.get("/api/session/active").get_json()["session"]


def test_quick_workout_counts(app):
    c = client(app); setup_admin(c)
    today = dt.date.today().isoformat()
    t = int(dt.datetime.now().timestamp())
    r = c.post("/api/sync/workout", json={"cid": "q1", "plan": "Quick workout", "date": today, "started_at": t - 1200, "ended_at": t,
                                          "exercises": [{"cid": "q1e", "name": "Treadmill Walk", "kind": "timed", "sets_total": 0,
                                                         "sets_done": 0, "completed": True, "category": "Cardio",
                                                         "note": "1 mi · 3 mph · 20 min", "seconds": 1200, "sets": []}]}, headers=H)
    assert r.status_code == 200
    d = c.get("/api/day?date=" + today).get_json()
    assert d["sessions"][0]["plan"] == "Quick workout" and d["sessions"][0]["exercises"][0]["name"] == "Treadmill Walk"
    assert c.get("/api/progress?today=" + today).get_json()["streak"] >= 1


def test_fix_finished_workout_sets(app):
    c = client(app); setup_admin(c)
    sync(c, "a", "2026-03-02", [{"weight_lb": 100, "reps": 8}, {"weight_lb": 1000, "reps": 8}])
    s = c.get("/api/day?date=2026-03-02").get_json()["sessions"][0]
    e = s["exercises"][0]
    assert e["sets"][1]["is_pr"] == 1
    c.put("/api/session/%d/exercise/%d/set/2" % (s["id"], e["id"]), json={"weight_lb": 100, "reps": 9}, headers=H)
    e = c.get("/api/day?date=2026-03-02").get_json()["sessions"][0]["exercises"][0]
    assert e["sets"][1]["weight_lb"] == 100 and e["sets"][1]["reps"] == 9
    c.delete("/api/session/%d/exercise/%d/set/2" % (s["id"], e["id"]), headers=H)
    e = c.get("/api/day?date=2026-03-02").get_json()["sessions"][0]["exercises"][0]
    assert len(e["sets"]) == 1 and e["sets_done"] == 1


def test_add_numbers_to_unlogged_and_extra_sets(app):
    c = client(app); setup_admin(c)
    t = int(dt.datetime(2026, 3, 2, 8).timestamp())
    c.post("/api/sync/workout", json={"cid": "m", "plan": "Legs", "date": "2026-03-02", "started_at": t, "ended_at": t + 1800,
                                      "exercises": [{"cid": "me", "name": "Seated Leg Press", "kind": "sets", "sets_total": 2, "sets_done": 2, "sets": []}]}, headers=H)
    s = c.get("/api/day?date=2026-03-02").get_json()["sessions"][0]
    e = s["exercises"][0]
    for n in (1, 2, 3):
        c.put("/api/session/%d/exercise/%d/set/%d" % (s["id"], e["id"], n), json={"weight_lb": 140, "reps": 12}, headers=H)
    e = c.get("/api/day?date=2026-03-02").get_json()["sessions"][0]["exercises"][0]
    assert [x["weight_lb"] for x in e["sets"]] == [140, 140, 140] and e["sets_done"] == 3
