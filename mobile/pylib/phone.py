"""Starts GymPulse inside the iPhone app.

The app runs the very same server code as a GymPulse install on Unraid, but here it runs inside the phone
(with Pyodide) and every request from the screens is handed straight to it instead of going over the network.
Everything is stored in /data, which the app saves to the phone's own storage.
"""
import hashlib
import hmac
import json
import os
import secrets
import sys

os.environ.setdefault("DATA_DIR", "/data")
os.environ.setdefault("GYMPULSE_DATA", "/data")
os.environ["GYMPULSE_NO_THREADS"] = "1"
os.environ["GYMPULSE_PHONE"] = "1"
os.makedirs("/data", exist_ok=True)

# The phone's Python has no OpenSSL, so the server's usual password hashing (scrypt) isn't there. On the phone
# there's only one person and no password is ever typed, so a simple salted hash is plenty.
import werkzeug.security as _ws  # noqa: E402


def _gen(pw, method=None, salt_length=16):
    salt = secrets.token_hex(8)
    return "phone$%s$%s" % (salt, hashlib.sha256((salt + pw).encode()).hexdigest())


def _chk(h, pw):
    try:
        _, salt, d = h.split("$", 2)
    except (ValueError, AttributeError):
        return False
    return hmac.compare_digest(d, hashlib.sha256((salt + pw).encode()).hexdigest())


_ws.generate_password_hash, _ws.check_password_hash = _gen, _chk

import app as gp  # noqa: E402

APP = gp.app
C = APP.test_client()
H = {"X-GymPulse": "1"}


def start(name="", food=False):
    """Make sure there is one person and they're signed in. Returns {"new": True} the first time."""
    new = False
    r = C.get("/api/me", headers=H).get_json()
    if r.get("needs_setup"):
        nm = (name or "").strip()[:30] or "Me"
        pw = secrets.token_urlsafe(24)
        res = C.post("/api/setup", json={"username": "iphone", "password": pw, "name": nm}, headers=H)
        if res.status_code != 200:
            raise RuntimeError(res.get_data(as_text=True))
        new = True
        C.put("/api/admin/app", json={"food": bool(food)}, headers=H)
        if (name or "").strip():
            C.put("/api/account", json={"display_name": nm}, headers=H)
    else:
        import sqlite3
        con = sqlite3.connect(os.path.join(os.environ["DATA_DIR"], "gympulse.db"))
        row = con.execute("SELECT id FROM users WHERE disabled=0 ORDER BY id LIMIT 1").fetchone()
        con.close()
        uid = row[0] if row else None
        with C.session_transaction() as s:
            s["uid"] = uid
            s.permanent = True
    return json.dumps({"new": new})


def handle(method, path, headers_json, body):
    """One request from the app's screens. Returns (status, headers as JSON, body bytes)."""
    headers = json.loads(headers_json or "{}")
    data = bytes(body) if body is not None and type(body).__name__ not in ("JsNull", "JsProxy") else None
    r = C.open(path, method=method, headers=headers, data=data)
    out = r.get_data()
    hdrs = {k: v for k, v in r.headers.items() if k.lower() not in ("set-cookie", "content-length")}
    return r.status_code, json.dumps(hdrs), out
