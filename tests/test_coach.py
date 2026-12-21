import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

os.environ["GYMPULSE_NO_THREADS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from test_app import app, client, setup_admin, add_user, H  # noqa: F401,E402

SEEN = {}


class FakeOllama(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        self.send_response(200); self.end_headers()
        self.wfile.write(json.dumps({"models": [{"name": "qwen2.5:7b"}]}).encode())

    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        SEEN["req"] = req
        self.send_response(200); self.end_headers()
        if req["messages"][-1].get("images"):
            SEEN["vision"] = req
            ans = {"best": "leg extension machine", "others": ["Seated Leg Curl", "Leg Extension", "Space Laser"], "seen": "a seated machine with a shin pad"}
            if b"tread" in __import__("base64").b64decode(req["messages"][-1]["images"][0]):
                ans = {"best": "Treadmill", "others": []}
            self.wfile.write(json.dumps({"message": {"role": "assistant", "content": json.dumps(ans)}, "done": True}).encode())
            return
        last = req["messages"][-1]["content"].lower()
        lines = [{"message": {"role": "assistant", "content": "Sure! "}, "done": False}]
        if "leg day" in last:
            lines.append({"message": {"role": "assistant", "content": "", "tool_calls": [{"function": {"name": "create_workout", "arguments": {
                "name": "30-Min Leg Machines", "exercises": [{"name": "Treadmill", "minutes": 5}, {"name": "Leg Press", "sets": 3, "reps": "10-12"},
                                                             {"name": "outer thigh machine", "sets": 2}, {"name": "Made Up Machine", "sets": 2}]}}}]}, "done": False})
        elif "ate" in last:
            lines.append({"message": {"role": "assistant", "content": "", "tool_calls": [{"function": {"name": "log_food", "arguments": json.dumps({
                "meal": "breakfast", "items": [{"name": "2 large eggs", "calories": 143, "protein": 12.6, "fat": 9.5}]})}}]}, "done": False})
        else:
            lines.append({"message": {"role": "assistant", "content": "Drink water and keep going."}, "done": False})
        lines.append({"done": True})
        for l in lines:
            self.wfile.write((json.dumps(l) + "\n").encode())


def start():
    srv = HTTPServer(("127.0.0.1", 0), FakeOllama)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return "http://127.0.0.1:%d" % srv.server_port


def chat(c, msg, cid=None):
    r = c.post("/api/coach/chat", json={"message": msg, "chat": cid}, headers=H)
    lines = [json.loads(l) for l in r.get_data(as_text=True).splitlines() if l.strip()]
    return lines


def test_coach_flow(app):
    url = start()
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    assert pat.put("/api/admin/coach", json={"url": url}, headers=H).status_code == 403
    s = c.put("/api/admin/coach", json={"url": url, "model": "qwen2.5:7b"}, headers=H).get_json()
    assert s["models"] == ["qwen2.5:7b"] and s["name"] == "Max" and not s["error"]

    lines = chat(c, "hey Jim, put together a 30 min leg day workout that just uses the machines")
    assert lines[0]["chat"]["title"].startswith("Put together a 30 min")
    assert lines[1] == {"t": "Sure! "}
    first_chat = lines[0]["chat"]["id"]
    done = lines[-1]["done"]
    a = done["action"]
    assert a["type"] == "create_workout" and done["action_state"] == "pending"
    assert [e["name"] for e in a["exercises"]] == ["Treadmill Walk", "Seated Leg Press", "Hip Abductor (Outer Thigh)", "Made Up Machine"]
    assert a["exercises"][0]["kind"] == "timed" and a["exercises"][0]["seconds"] == 300
    sysmsg = SEEN["req"]["messages"][0]["content"]
    assert "You are Max" in sysmsg and "[machine, Lower Body]" in sysmsg and SEEN["req"]["tools"]

    r = c.post("/api/coach/action/%d" % done["id"], json={}, headers=H).get_json()
    assert r["plan"] == "30-Min Leg Machines"
    rt = c.get("/api/routine").get_json()
    assert "30-Min Leg Machines" in rt["plans"]
    assert c.post("/api/coach/action/%d" % done["id"], json={}, headers=H).status_code == 404   # only once

    done = chat(c, "I ate 2 eggs for breakfast, log it", first_chat)[-1]["done"]
    c.post("/api/coach/action/%d" % done["id"], json={}, headers=H)
    d = c.get("/api/diary").get_json()
    assert any(e["name"] == "2 large eggs" and e["calories"] == 143 and e["meal"] == "breakfast" for e in d["entries"])

    msgs = c.get("/api/coach").get_json()["messages"]
    assert len(msgs) == 4 and msgs[0]["role"] == "user"
    assert pat.get("/api/coach").get_json()["messages"] == []          # private per person
    c.delete("/api/coach", headers=H)
    assert c.get("/api/coach").get_json()["messages"] == []


def test_coach_unreachable(app):
    c = client(app); setup_admin(c)
    c.put("/api/admin/coach", json={"url": "http://127.0.0.1:1"}, headers=H)
    lines = chat(c, "hi")
    assert "error" in lines[-1] and "reach" in lines[-1]["error"]


def test_snap_machine(app):
    import io
    url = start()
    c = client(app); setup_admin(c)
    c.put("/api/admin/coach", json={"url": url, "vision": "qwen2.5vl:7b"}, headers=H)
    assert c.get("/api/admin/coach", headers=H).get_json()["vision"] == "qwen2.5vl:7b"
    r = c.post("/api/coach/identify", data={"photo": (io.BytesIO(b"jpegbytes"), "m.jpg")}, headers=H, content_type="multipart/form-data").get_json()
    assert [x["name"] for x in r["candidates"]] == ["Leg Extension", "Seated Leg Curl"]
    assert r["candidates"][0]["flow"] == "strength" and r["seen"]
    assert SEEN["vision"]["model"] == "qwen2.5vl:7b" and SEEN["vision"]["format"] == "json"
    r = c.post("/api/coach/identify", data={"photo": (io.BytesIO(b"treadmill"), "m.jpg")}, headers=H, content_type="multipart/form-data").get_json()
    assert r["candidates"][0]["flow"] == "treadmill"
    assert c.post("/api/coach/identify", data={}, headers=H, content_type="multipart/form-data").status_code == 400
    ms = c.get("/api/coach/machines", headers=H).get_json()["machines"]
    assert any(m["flow"] == "rower" for m in ms) and any(m["flow"] == "bodyweight" for m in ms)
    c.put("/api/admin/coach", json={"url": "http://127.0.0.1:9"}, headers=H)
    r = c.post("/api/coach/identify", data={"photo": (io.BytesIO(b"x"), "m.jpg")}, headers=H, content_type="multipart/form-data")
    assert r.status_code == 503 and "list" in r.get_json()["error"]


def test_gym_machines(app):
    import io
    from PIL import Image
    url = start()
    c = client(app); setup_admin(c)
    c.put("/api/admin/coach", json={"url": url}, headers=H)

    def jpg():
        b = io.BytesIO(); Image.new("RGB", (40, 30), (9, 9, 9)).save(b, "JPEG"); b.seek(0); return b
    # a photo of a library machine, and a machine of the gym's own
    assert c.post("/api/machine-photo", data={"name": "Leg Extension", "photo": (jpg(), "a.jpg")}, headers=H, content_type="multipart/form-data").status_code == 200
    assert c.post("/api/machine-photo", data={"name": "Hydro Rower 3000", "kind": "timed", "category": "Cardio", "photo": (jpg(), "a.jpg")},
                  headers=H, content_type="multipart/form-data").status_code == 200
    ms = c.get("/api/coach/machines", headers=H).get_json()["machines"]
    top = [m["name"] for m in ms[:2]]
    assert "Leg Extension" in top and "Hydro Rower 3000" in top and not ms[2]["photo"]
    mine = next(m for m in ms if m["name"] == "Hydro Rower 3000")
    assert mine["custom"] and mine["flow"] == "cardio" and mine["kind"] == "timed"
    # the photo model gets to choose the gym's own machines too
    r = c.post("/api/coach/identify", data={"photo": (io.BytesIO(b"jpeg"), "m.jpg")}, headers=H, content_type="multipart/form-data").get_json()
    assert "Hydro Rower 3000" in SEEN["vision"]["messages"][0]["content"]
    assert r["candidates"][0]["photo"].startswith("leg-extension")
    # big phone photos are allowed through
    big = io.BytesIO(b"x" * (3 * 1024 * 1024))
    assert c.post("/api/machine-photo", data={"name": "Leg Press", "photo": (big, "b.jpg")}, headers=H, content_type="multipart/form-data").status_code == 400


def test_food_switch(app):
    url = start()
    c = client(app); setup_admin(c)
    assert c.get("/api/me", headers=H).get_json()["food"] is True
    assert c.put("/api/admin/app", json={"food": False}, headers=H).get_json() == {"food": False}
    assert c.get("/api/me", headers=H).get_json()["food"] is False
    c.put("/api/admin/coach", json={"url": url}, headers=H)
    c.post("/api/coach/chat", json={"message": "hello"}, headers=H).get_data()
    req = SEEN["req"]
    if True:
        names = [t["function"]["name"] for t in req.get("tools") or []]
        assert "log_food" not in names
        assert "log_food" not in req["messages"][0]["content"]
    c.put("/api/admin/app", json={"food": True}, headers=H)
    assert c.get("/api/me", headers=H).get_json()["food"] is True


def test_photo_filed_under_library_name(app):
    import io
    from PIL import Image
    c = client(app); setup_admin(c)
    b = io.BytesIO(); Image.new("RGB", (40, 30)).save(b, "JPEG"); b.seek(0)
    r = c.post("/api/machine-photo", data={"name": "Leg Press", "photo": (b, "a.jpg")}, headers=H, content_type="multipart/form-data").get_json()
    assert r["key"] == "seated-leg-press"
    assert c.get("/api/machine-photo/seated-leg-press", headers=H).status_code == 200
    assert "seated-leg-press" in c.get("/api/machine-photos", headers=H).get_json()["photos"]



def test_conversations(app):
    url = start()
    c = client(app); setup_admin(c)
    c.put("/api/admin/coach", json={"url": url}, headers=H)
    a = chat(c, "hello there")[0]["chat"]
    b = [l for l in c.post("/api/coach/chat", json={"message": "and again", "chat": a["id"]}, headers=H).get_data(as_text=True).splitlines()]
    assert json.loads(b[0])["chat"]["id"] == a["id"]
    n = chat(c, "a brand new question about legs")[0]["chat"]
    assert n["id"] != a["id"]
    r = c.get("/api/coach", headers=H).get_json()
    assert [x["id"] for x in r["chats"]] == [n["id"], a["id"]] and r["chat"]["id"] == n["id"]
    r = c.get("/api/coach?chat=%d" % a["id"], headers=H).get_json()
    assert len(r["messages"]) == 4 and r["chat"]["title"] == "Hello there"
    assert c.get("/api/coach?chat=new", headers=H).get_json()["messages"] == []
    other = add_user(c, "sam")
    assert other.delete("/api/coach/chats/%d" % a["id"], headers=H).status_code == 404
    left = c.delete("/api/coach/chats/%d" % a["id"], headers=H).get_json()["chats"]
    assert [x["id"] for x in left] == [n["id"]]


def test_phone_max_and_photo_words(app):
    c = client(app); setup_admin(c)
    r = c.post("/api/coach/prompt", json={"message": "hey Max, make me a leg day"}, headers=H).get_json()
    assert "Library:" in r["instructions"] and r["chat"]["title"] == "Make me a leg day"
    d = c.post("/api/coach/reply", json={"chat": r["chat"]["id"], "text": "", "workout": {"name": "Legs", "exercises": [
        {"name": "Leg Press", "sets": 3, "reps": "10-12", "minutes": 0}, {"name": "Treadmill", "sets": 0, "reps": "", "minutes": 5}]}},
        headers=H).get_json()["done"]
    assert d["action"]["exercises"][0]["name"] == "Seated Leg Press" and d["action"]["exercises"][1]["kind"] == "timed"
    r2 = c.post("/api/coach/prompt", json={"message": "thanks", "chat": r["chat"]["id"]}, headers=H).get_json()
    assert "Earlier in this conversation" in r2["instructions"] and "make me a leg day" in r2["instructions"]
    m = c.post("/api/coach/identify-text", json={"lines": ["TRICEPS EXTENSION", "1", "2"]}, headers=H).get_json()
    assert m["candidates"][0]["name"] == "Triceps Extension Machine"
    m = c.post("/api/coach/identify-text", json={"lines": ["PEC FLY / REAR DELT"]}, headers=H).get_json()
    assert {x["name"] for x in m["candidates"][:2]} == {"Pec Fly Machine", "Rear Delt Fly Machine"}
    m = c.post("/api/coach/identify-text", json={"lines": ["MATRIX"]}, headers=H).get_json()
    assert m["candidates"] == [] and "Seated Leg Press" in m["names"]
    m = c.post("/api/coach/identify-text", json={"answer": {"best": "leg extension", "others": ["Seated Leg Curl"]}}, headers=H).get_json()
    assert [x["name"] for x in m["candidates"]] == ["Leg Extension", "Seated Leg Curl"]


def test_iphone_app_can_call_the_server(app):
    c = client(app); setup_admin(c)
    r = c.open("/api/me", method="OPTIONS", headers={"Origin": "capacitor://localhost", "Access-Control-Request-Method": "GET"})
    assert r.status_code == 204 and r.headers["Access-Control-Allow-Origin"] == "capacitor://localhost"
    assert "Authorization" in r.headers["Access-Control-Allow-Headers"]
    r = c.get("/api/me", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in r.headers


def test_privacy_and_support_pages(app):
    c = client(app)
    for p in ("/privacy", "/support"):
        r = c.get(p)
        assert r.status_code == 200 and b"GymPulse" in r.data and b"{{EMAIL}}" not in r.data
