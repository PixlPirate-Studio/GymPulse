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


def chat(c, msg):
    r = c.post("/api/coach/chat", json={"message": msg}, headers=H)
    lines = [json.loads(l) for l in r.get_data(as_text=True).splitlines() if l.strip()]
    return lines


def test_coach_flow(app):
    url = start()
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    assert pat.put("/api/admin/coach", json={"url": url}, headers=H).status_code == 403
    s = c.put("/api/admin/coach", json={"url": url, "model": "qwen2.5:7b"}, headers=H).get_json()
    assert s["models"] == ["qwen2.5:7b"] and s["name"] == "Jim" and not s["error"]

    lines = chat(c, "hey Jim, put together a 30 min leg day workout that just uses the machines")
    assert lines[0] == {"t": "Sure! "}
    done = lines[-1]["done"]
    a = done["action"]
    assert a["type"] == "create_workout" and done["action_state"] == "pending"
    assert [e["name"] for e in a["exercises"]] == ["Treadmill Walk", "Seated Leg Press", "Hip Abductor (Outer Thigh)", "Made Up Machine"]
    assert a["exercises"][0]["kind"] == "timed" and a["exercises"][0]["seconds"] == 300
    sysmsg = SEEN["req"]["messages"][0]["content"]
    assert "You are Jim" in sysmsg and "[machine, Lower Body]" in sysmsg and SEEN["req"]["tools"]

    r = c.post("/api/coach/action/%d" % done["id"], json={}, headers=H).get_json()
    assert r["plan"] == "30-Min Leg Machines"
    rt = c.get("/api/routine").get_json()
    assert "30-Min Leg Machines" in rt["plans"]
    assert c.post("/api/coach/action/%d" % done["id"], json={}, headers=H).status_code == 404   # only once

    done = chat(c, "I ate 2 eggs for breakfast, log it")[-1]["done"]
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
