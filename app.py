#!/usr/bin/env python3
"""
GymPulse - a self-hosted workout, food and friends tracker.

One file, one database (SQLite), no outside services needed to run.
Everything it saves lives in the data folder (default /config, which you
map to /mnt/user/appdata/gympulse on Unraid).
"""

import base64
import datetime as dt
import hashlib
import json
import math
import os
import re
import secrets
import shutil
import sqlite3
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from functools import wraps

from flask import (Flask, g, jsonify, request, send_file, send_from_directory,
                   session)
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash
from types import SimpleNamespace

import api_tokens
import workouts_plus
import social_plus
import food_plus
import guide
import tidy
import programs
import planner
import insights
import food_search
import extras
import onboard
import coach

MODULES = [api_tokens, workouts_plus, social_plus, food_plus, guide, tidy, programs, planner, insights, food_search, extras, onboard, coach]

APP_VERSION = "1.0.0"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

MEALS = ("breakfast", "lunch", "dinner", "snacks")
NUTS = ("calories", "protein", "carbs", "fat", "fiber", "sugar", "sodium")
ACTIVITY = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "very": 1.725,
}

DEFAULT_PLAN = "Beginner routine"
BLANK_PLAN = "My workout"
# (name, category, tip, kind, sets, seconds, reps) - seconds = rest between sets, or length if timed
DEFAULT_ROUTINE = [
    ("Treadmill Warm-Up", "Warm-Up", "Brisk walk to warm up your joints", "timed", 0, 480, ""),
    ("Seated Leg Press Machine", "Lower Body", "Push through your heels", "sets", 3, 75, "10-12"),
    ("Lat Pulldown Machine", "Upper Back", "Pull the bar to your upper chest", "sets", 3, 75, "10-12"),
    ("Chest Press Machine", "Chest & Arms", "Handles at mid-chest height", "sets", 3, 75, "10-12"),
    ("Seated Cable Row", "Mid Back", "Squeeze your shoulder blades together", "sets", 3, 75, "10-12"),
    ("Bodyweight or Assisted Squats", "Legs & Core", "Hold a support if you need it", "sets", 3, 75, "8-10"),
    ("Elliptical Finisher", "Cardio", "Steady, comfortable pace", "timed", 0, 720, ""),
    ("Cool Down & Stretch", "Recovery", "Slow walk, then gentle chest, back and leg stretches", "timed", 0, 240, ""),
]

# Starter foods (approximate, typical values). Import the USDA files with
# import_usda.py for thousands more.  (name, serving, cal, protein, carbs, fat)
SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pw_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  disabled INTEGER NOT NULL DEFAULT 0,
  display_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  age INTEGER, sex TEXT, height_in REAL, goal_weight_lb REAL,
  activity TEXT DEFAULT 'light',
  workouts_per_week INTEGER DEFAULT 3,
  nudge INTEGER DEFAULT 1,
  auto_rest INTEGER DEFAULT 1,
  apple_timer INTEGER DEFAULT 0,
  shortcut_name TEXT DEFAULT 'GymPulse Timer'
);
CREATE TABLE IF NOT EXISTS weights(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL, weight_lb REAL NOT NULL,
  UNIQUE(user_id, date)
);
CREATE TABLE IF NOT EXISTS routine(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL, category TEXT DEFAULT '', note TEXT DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'sets',
  sets_total INTEGER NOT NULL DEFAULT 3,
  seconds INTEGER NOT NULL DEFAULT 75,
  reps TEXT DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'Beginner routine'
);
CREATE TABLE IF NOT EXISTS plans(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  UNIQUE(user_id, name)
);
CREATE TABLE IF NOT EXISTS sessions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL, started_at INTEGER NOT NULL,
  ended_at INTEGER, duration_sec INTEGER DEFAULT 0,
  strength INTEGER DEFAULT 0,
  plan TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS session_exercises(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  routine_id INTEGER, name TEXT NOT NULL,
  kind TEXT NOT NULL, sets_total INTEGER NOT NULL DEFAULT 0,
  sets_done INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0,
  category TEXT DEFAULT '', note TEXT DEFAULT '', reps TEXT DEFAULT '',
  seconds INTEGER NOT NULL DEFAULT 75
);
CREATE TABLE IF NOT EXISTS friendships(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  UNIQUE(requester_id, addressee_id)
);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, text TEXT NOT NULL, ref_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cheers(
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(event_id, user_id)
);
CREATE TABLE IF NOT EXISTS foods(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, brand TEXT DEFAULT '', serving TEXT NOT NULL DEFAULT '1 serving',
  calories REAL NOT NULL, protein REAL DEFAULT 0, carbs REAL DEFAULT 0, fat REAL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'custom', barcode TEXT
);
CREATE INDEX IF NOT EXISTS idx_foods_name ON foods(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_foods_barcode ON foods(barcode);
CREATE TABLE IF NOT EXISTS diary(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL, meal TEXT NOT NULL,
  food_id INTEGER, name TEXT NOT NULL, serving TEXT DEFAULT '',
  servings REAL NOT NULL DEFAULT 1,
  calories REAL NOT NULL, protein REAL DEFAULT 0, carbs REAL DEFAULT 0, fat REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_diary_user_date ON diary(user_id, date);
CREATE TABLE IF NOT EXISTS recipes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, servings INTEGER NOT NULL DEFAULT 1,
  minutes INTEGER DEFAULT 0, ingredients TEXT DEFAULT '', steps TEXT DEFAULT '',
  calories REAL DEFAULT 0, protein REAL DEFAULT 0, carbs REAL DEFAULT 0, fat REAL DEFAULT 0,
  shared INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recipe_cheers(
  recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(recipe_id, user_id)
);
CREATE TABLE IF NOT EXISTS recipe_tips(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS push_subs(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE, sub_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS alerts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  due_at INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
  nudges_left INTEGER NOT NULL DEFAULT 0
);
"""


def now():
    return int(time.time())


def create_app():
    data_dir = os.environ.get("GYMPULSE_DATA", "/config")
    os.makedirs(data_dir, exist_ok=True)
    db_path = os.path.join(data_dir, "gympulse.db")

    app = Flask(__name__, static_folder=None)
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
    inner_wsgi = app.wsgi_app

    def v1_alias(environ, start_response):
        # /api/v1/... is the stable name for /api/... so apps can pin a version.
        path = environ.get("PATH_INFO", "")
        if path.startswith("/api/v1/"):
            environ["PATH_INFO"] = "/api/" + path[8:]
        return inner_wsgi(environ, start_response)

    app.wsgi_app = v1_alias
    app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    app.config["SESSION_COOKIE_SECURE"] = os.environ.get("GYMPULSE_SECURE_COOKIES", "0") == "1"
    app.config["PERMANENT_SESSION_LIFETIME"] = dt.timedelta(days=90)

    # ---- secret key (kept in the data folder so logins survive restarts) ----
    key_path = os.path.join(data_dir, "secret_key")
    if not os.path.exists(key_path):
        with open(key_path, "w") as fh:
            fh.write(secrets.token_hex(32))
        os.chmod(key_path, 0o600)
    with open(key_path) as fh:
        app.secret_key = fh.read().strip()

    # ---- database helpers ----
    def connect():
        conn = sqlite3.connect(db_path, timeout=15)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        if not os.environ.get("GYMPULSE_PHONE"):     # on the iPhone the database is saved as one file
            conn.execute("PRAGMA journal_mode=WAL")
        return conn

    def add_missing_columns(boot, migrations):
        for table, col, ddl in migrations:
            have = [r[1] for r in boot.execute("PRAGMA table_info(%s)" % table)]
            if col not in have:
                boot.execute("ALTER TABLE %s ADD COLUMN %s %s" % (table, col, ddl))

    with connect() as boot:
        boot.executescript(SCHEMA)
        add_missing_columns(boot, (("users", "display_name", "TEXT NOT NULL DEFAULT ''"),
                                   ("routine", "reps", "TEXT DEFAULT ''"),
                                   ("routine", "plan", "TEXT NOT NULL DEFAULT 'Beginner routine'"),
                                   ("sessions", "plan", "TEXT DEFAULT ''"),
                                   ("session_exercises", "category", "TEXT DEFAULT ''"),
                                   ("session_exercises", "note", "TEXT DEFAULT ''"),
                                   ("session_exercises", "reps", "TEXT DEFAULT ''"),
                                   ("session_exercises", "seconds", "INTEGER NOT NULL DEFAULT 75"),
                                   ("profiles", "rest_note", "INTEGER NOT NULL DEFAULT 1"),
                                   ("foods", "fiber", "REAL DEFAULT 0"), ("foods", "sugar", "REAL DEFAULT 0"),
                                   ("foods", "sodium", "REAL DEFAULT 0"),
                                   ("diary", "fiber", "REAL DEFAULT 0"), ("diary", "sugar", "REAL DEFAULT 0"),
                                   ("diary", "sodium", "REAL DEFAULT 0"), ("diary", "created_at", "INTEGER DEFAULT 0"),
                                   ("recipes", "fiber", "REAL DEFAULT 0"), ("recipes", "sugar", "REAL DEFAULT 0"),
                                   ("recipes", "sodium", "REAL DEFAULT 0"), ("recipes", "description", "TEXT DEFAULT ''"),
                                   ("recipes", "items", "TEXT DEFAULT ''"), ("recipes", "photo", "INTEGER NOT NULL DEFAULT 0"),
                                   ("recipes", "prep_minutes", "INTEGER DEFAULT 0"), ("recipes", "cook_minutes", "INTEGER DEFAULT 0")))
        for mod in MODULES:
            boot.executescript(mod.SCHEMA)
            add_missing_columns(boot, getattr(mod, "MIGRATIONS", ()))
            boot.executescript(getattr(mod, "POST_SCHEMA", ""))
        boot.execute("INSERT OR IGNORE INTO plans(user_id,name) SELECT DISTINCT user_id, plan FROM routine")
        # The old built-in sample foods are gone; search covers your own foods, scans and the USDA import.
        boot.execute("DELETE FROM foods WHERE source='starter'")
        boot.commit()

    def db():
        if "db" not in g:
            g.db = connect()
        return g.db

    @app.teardown_appcontext
    def close_db(_exc):
        conn = g.pop("db", None)
        if conn is not None:
            conn.close()

    def rows(sql, args=()):
        return [dict(r) for r in db().execute(sql, args).fetchall()]

    def one(sql, args=()):
        r = db().execute(sql, args).fetchone()
        return dict(r) if r else None

    def err(message, code=400):
        return jsonify({"error": message}), code

    # ---- VAPID keys for push alerts ----
    vapid = {"path": None, "public": None}
    try:
        from py_vapid import Vapid
        from cryptography.hazmat.primitives import serialization
        vpath = os.path.join(data_dir, "vapid_private.pem")
        if os.path.exists(vpath):
            v = Vapid.from_file(vpath)
        else:
            v = Vapid()
            v.generate_keys()
            v.save_key(vpath)
            os.chmod(vpath, 0o600)
        raw = v.public_key.public_bytes(serialization.Encoding.X962,
                                        serialization.PublicFormat.UncompressedPoint)
        vapid["path"] = vpath
        vapid["public"] = base64.urlsafe_b64encode(raw).rstrip(b"=").decode()
    except Exception as exc:  # push is optional; the app still works without it
        print("Push alerts unavailable:", exc)

    # ---- request guards ----
    def issue_token(uid, name="", scope="full"):
        """Create a revocable API token. Only its hash is stored."""
        raw = "gp_" + secrets.token_urlsafe(32)
        cur = db().execute(
            "INSERT INTO api_tokens(user_id,token_hash,name,scope,created_at) VALUES(?,?,?,?,?)",
            (uid, hashlib.sha256(raw.encode()).hexdigest(), text(name, 60) or "App", scope, now()))
        db().commit()
        return raw, cur.lastrowid

    def bearer_token():
        auth = request.headers.get("Authorization", "")
        if auth[:7].lower() == "bearer ":
            return auth[7:].strip()
        return None

    # The GymPulse iPhone app runs from its own built-in pages (capacitor://localhost) and talks to this server
    # with an API token, so it needs to be allowed to call it from that origin. Cookies are never sent from there.
    APP_ORIGINS = ("capacitor://localhost", "ionic://localhost")

    @app.before_request
    def app_preflight():
        if request.method == "OPTIONS" and request.path.startswith("/api/") and request.headers.get("Origin") in APP_ORIGINS:
            return "", 204

    @app.after_request
    def app_cors(resp):
        if request.path.startswith("/api/") and request.headers.get("Origin") in APP_ORIGINS:
            resp.headers["Access-Control-Allow-Origin"] = request.headers["Origin"]
            resp.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type, X-GymPulse, Idempotency-Key"
            resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
            resp.headers["Access-Control-Max-Age"] = "86400"
            resp.headers["Vary"] = "Origin"
        return resp

    @app.before_request
    def csrf_guard():
        if request.path.startswith("/api/") and request.method not in ("GET", "HEAD", "OPTIONS"):
            # Apps using an API token send an Authorization header, which a
            # web page on another site cannot add, so no CSRF header is needed.
            if bearer_token():
                return None
            # These two never set a browser cookie when an app uses them.
            if request.path == "/api/auth/token":
                return None
            if request.path.startswith("/api/invite/") and (body().get("device_name") if request.is_json else False):
                return None
            if request.headers.get("X-GymPulse") != "1":
                return err("Blocked request.", 403)

    def login_required(admin=False, scopes=("full",)):
        def deco(fn):
            @wraps(fn)
            def wrapper(*a, **k):
                tok = bearer_token()
                if tok:
                    u = None
                    row = one("SELECT * FROM api_tokens WHERE token_hash=? AND revoked=0",
                              (hashlib.sha256(tok.encode()).hexdigest(),))
                    if row and row["scope"] in scopes:
                        u = one("SELECT * FROM users WHERE id=? AND disabled=0", (row["user_id"],))
                    if not u:
                        return err("Please sign in.", 401)
                    if now() - (row["last_used"] or 0) > 300:
                        db().execute("UPDATE api_tokens SET last_used=? WHERE id=?", (now(), row["id"]))
                        db().commit()
                    g.user = u
                    g.token = row
                    if admin and u["role"] != "admin":
                        return err("Admins only.", 403)
                    return fn(*a, **k)
                uid = session.get("uid")
                if not uid:
                    return err("Please sign in.", 401)
                u = one("SELECT * FROM users WHERE id=? AND disabled=0", (uid,))
                if not u:
                    session.clear()
                    return err("Please sign in.", 401)
                g.user = u
                g.token = None
                if admin and u["role"] != "admin":
                    return err("Admins only.", 403)
                return fn(*a, **k)
            wrapper.gp_auth = "admin" if admin else ("user" if "health" not in scopes else "user or health token")
            return wrapper
        return deco

    # ---- small validators ----
    def body():
        return request.get_json(silent=True) or {}

    def num(v, lo, hi, default=None):
        try:
            x = float(v)
        except (TypeError, ValueError):
            return default
        if math.isnan(x) or x < lo or x > hi:
            return default
        return x

    def text(v, maxlen):
        return (v or "").strip()[:maxlen] if isinstance(v, str) else ""

    def user_today():
        """Today where the signed-in person lives (the server clock is UTC)."""
        try:
            u = getattr(g, "user", None)
            if u:
                r = one("SELECT tz FROM profiles WHERE user_id=?", (u["id"],))
                if r and r["tz"]:
                    from zoneinfo import ZoneInfo
                    return dt.datetime.now(ZoneInfo(r["tz"])).date().isoformat()
        except Exception:
            pass
        return dt.date.today().isoformat()

    def valid_date(s, default=None):
        try:
            dt.datetime.strptime(s, "%Y-%m-%d")
            return s
        except (TypeError, ValueError):
            return default or user_today()

    USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,24}$")

    def public_user(u):
        return {"id": u["id"], "username": u["username"], "role": u["role"],
                "display_name": u["display_name"], "name": u["display_name"] or u["username"]}

    def make_user(username, password, role):
        if not USERNAME_RE.match(username or ""):
            return None, "Usernames can't have spaces. Use 3 to 24 letters or numbers (dots, dashes and underscores are OK too)."
        if len(password or "") < 8:
            return None, "Passwords need at least 8 characters."
        if one("SELECT id FROM users WHERE username=?", (username,)):
            return None, "That username is taken."
        cur = db().execute("INSERT INTO users(username,pw_hash,role,created_at) VALUES(?,?,?,?)",
                           (username, generate_password_hash(password), role, now()))
        uid = cur.lastrowid
        db().execute("INSERT INTO profiles(user_id) VALUES(?)", (uid,))
        load_default_routine(uid)
        db().commit()
        return uid, None

    def load_default_routine(uid):
        db().execute("DELETE FROM routine WHERE user_id=? AND plan=?", (uid, DEFAULT_PLAN))
        db().execute("INSERT OR IGNORE INTO plans(user_id,name) VALUES(?,?)", (uid, DEFAULT_PLAN))
        for pos, (name, cat, note, kind, sets, secs, reps) in enumerate(DEFAULT_ROUTINE):
            db().execute(
                "INSERT INTO routine(user_id,position,name,category,note,kind,sets_total,seconds,reps,plan) "
                "VALUES(?,?,?,?,?,?,?,?,?,?)", (uid, pos, name, cat, note, kind, sets, secs, reps, DEFAULT_PLAN))

    # ---- login rate limit (in memory) ----
    attempts = {}

    def too_many(key):
        cutoff = time.time() - 900
        attempts[key] = [t for t in attempts.get(key, []) if t > cutoff]
        return len(attempts[key]) >= 8

    # =====================================================================
    # Pages and files
    # =====================================================================
    static_dir = os.path.join(BASE_DIR, "static")

    def build_tag():
        """A short fingerprint of the app files. It changes with every update, so phones
        and Cloudflare can never keep showing an old copy of the app."""
        hsh = hashlib.sha1()
        for nm in ("app.js", "features.js", "more.js", "hevy.js", "extras.js", "anim.js", "style.css"):
            try:
                with open(os.path.join(static_dir, nm), "rb") as fh:
                    hsh.update(fh.read())
            except OSError:
                pass
        return hsh.hexdigest()[:10]

    page_cache = {}

    # Public pages the App Store listing links to. Set GYMPULSE_SUPPORT_EMAIL to the address people should write to.
    def legal(name):
        with open(os.path.join(static_dir, "legal", name), encoding="utf-8") as f:
            html = f.read()
        email = os.environ.get("GYMPULSE_SUPPORT_EMAIL", "").strip()
        if email:
            html = html.replace("{{EMAIL}}", email)
        else:
            html = html.replace('<a href="mailto:{{EMAIL}}">{{EMAIL}}</a>', "the person who runs this GymPulse").replace("{{EMAIL}}", "")
        return app.response_class(html, mimetype="text/html")

    @app.get("/privacy")
    @app.get("/privacy.html")
    def privacy_page():
        return legal("privacy.html")

    @app.get("/support")
    @app.get("/support.html")
    def support_page():
        return legal("support.html")

    @app.get("/")
    def index():
        if "html" not in page_cache or app.debug:
            tag = build_tag()
            with open(os.path.join(static_dir, "index.html"), encoding="utf-8") as fh:
                html = fh.read()
            html = re.sub(r'(/static/(?:app|features|more|hevy|extras|anim)\.js|/static/style\.css)"', r'\1?v=' + tag + '"', html)
            page_cache["html"] = html
        resp = app.response_class(page_cache["html"], mimetype="text/html")
        resp.headers["Cache-Control"] = "no-cache"
        return resp

    @app.get("/sw.js")
    def service_worker():
        resp = send_from_directory(static_dir, "sw.js")
        resp.headers["Cache-Control"] = "no-cache"
        resp.headers["Service-Worker-Allowed"] = "/"
        return resp

    @app.get("/static/<path:name>")
    def static_files(name):
        resp = send_from_directory(static_dir, name)
        resp.headers["Cache-Control"] = "no-cache"
        return resp

    @app.get("/manifest.webmanifest")
    def manifest():
        return send_from_directory(static_dir, "manifest.webmanifest",
                                   mimetype="application/manifest+json")

    @app.get("/healthz")
    def healthz():
        return jsonify({"ok": True, "version": APP_VERSION})

    # =====================================================================
    # Sign in / accounts
    # =====================================================================
    def food_on():
        """The admin can hide everything about food for the whole household."""
        try:
            r = one("SELECT value FROM app_settings WHERE key='food_on'")
        except Exception:
            return True
        return not r or r["value"] != "0"

    @app.get("/api/admin/app")
    @login_required(admin=True)
    def api_admin_app():
        return jsonify({"food": food_on()})

    @app.put("/api/admin/app")
    @login_required(admin=True)
    def api_admin_app_set():
        b = body()
        if "food" in b:
            db().execute("INSERT OR REPLACE INTO app_settings(key,value) VALUES('food_on',?)", ("1" if b.get("food") else "0",))
            db().commit()
        return api_admin_app()

    @app.get("/api/me")
    def api_me():
        count = one("SELECT COUNT(*) AS c FROM users")["c"]
        uid = session.get("uid")
        tok = bearer_token()
        if tok:
            row = one("SELECT user_id FROM api_tokens WHERE token_hash=? AND revoked=0",
                      (hashlib.sha256(tok.encode()).hexdigest(),))
            uid = row["user_id"] if row else None
        u = one("SELECT * FROM users WHERE id=? AND disabled=0", (uid,)) if uid else None
        return jsonify({"user": public_user(u) if u else None,
                        "needs_setup": count == 0, "version": APP_VERSION, "food": food_on()})

    @app.post("/api/setup")
    def api_setup():
        if one("SELECT COUNT(*) AS c FROM users")["c"] > 0:
            return err("Setup is already done.", 403)
        b = body()
        uid, problem = make_user(text(b.get("username"), 24), b.get("password") or "", "admin")
        if problem:
            return err(problem)
        session.clear()
        session["uid"] = uid
        session.permanent = True
        out = {"ok": True}
        if b.get("device_name"):
            out["token"] = issue_token(uid, b.get("device_name"))[0]
        return jsonify(out)

    @app.post("/api/login")
    def api_login():
        b = body()
        username = text(b.get("username"), 24)
        key = (request.remote_addr or "") + "|" + username.lower()
        if too_many(key):
            return err("Too many tries. Please wait 15 minutes and try again.", 429)
        u = one("SELECT * FROM users WHERE username=?", (username,))
        if not u or u["disabled"] or not check_password_hash(u["pw_hash"], b.get("password") or ""):
            attempts.setdefault(key, []).append(time.time())
            return err("That username or password is not right.", 401)
        attempts.pop(key, None)
        session.clear()
        session["uid"] = u["id"]
        session.permanent = bool(b.get("remember", True))
        return jsonify({"ok": True})

    @app.post("/api/logout")
    def api_logout():
        session.clear()
        return jsonify({"ok": True})

    @app.post("/api/password")
    @login_required()
    def api_password():
        b = body()
        if not check_password_hash(g.user["pw_hash"], b.get("current") or ""):
            return err("Your current password is not right.", 403)
        if len(b.get("new") or "") < 8:
            return err("Passwords need at least 8 characters.")
        db().execute("UPDATE users SET pw_hash=? WHERE id=?",
                     (generate_password_hash(b["new"]), g.user["id"]))
        db().commit()
        return jsonify({"ok": True})

    # =====================================================================
    # Body, profile and numbers
    # =====================================================================
    def latest_weight(uid):
        r = one("SELECT weight_lb FROM weights WHERE user_id=? ORDER BY date DESC LIMIT 1", (uid,))
        return r["weight_lb"] if r else None

    def body_stats(uid):
        p = one("SELECT * FROM profiles WHERE user_id=?", (uid,)) or {}
        w = latest_weight(uid)
        h = p.get("height_in")
        out = {"weight_lb": w, "bmi": None, "healthy_min": None, "healthy_max": None,
               "stay_cal": None, "goal_cal": None, "personalized": False,
               "lbs_to_goal": None, "weeks_to_goal": None}
        if h:
            out["healthy_min"] = round(18.5 * h * h / 703, 1)
            out["healthy_max"] = round(24.9 * h * h / 703, 1)
        if h and w:
            out["bmi"] = round(w * 703 / (h * h), 1)
        if h and w and p.get("age") and p.get("sex") in ("male", "female"):
            kg, cm = w * 0.45359237, h * 2.54
            bmr = 10 * kg + 6.25 * cm - 5 * p["age"] + (5 if p["sex"] == "male" else -161)
            stay = bmr * ACTIVITY.get(p.get("activity") or "light", 1.375)
            out["stay_cal"] = int(round(stay))
            goal = p.get("goal_weight_lb")
            if goal and goal < w - 1:
                cal = stay - 500
            elif goal and goal > w + 1:
                cal = stay + 300
            else:
                cal = stay
            floor = 1500 if p["sex"] == "male" else 1200
            out["goal_cal"] = int(round(max(cal, floor)))
            out["personalized"] = True
        goal = p.get("goal_weight_lb")
        if goal and w:
            out["lbs_to_goal"] = round(abs(w - goal), 1)
            out["weeks_to_goal"] = int(math.ceil(abs(w - goal) / 1.0)) if abs(w - goal) >= 1 else 0
        return out

    @app.put("/api/account")
    @login_required()
    def api_account():
        """Change the name friends see. The login username never changes."""
        raw = body().get("display_name")
        name = " ".join(raw.split()) if isinstance(raw, str) else ""
        if len(name) > 30:
            return err("Display names can be up to 30 characters.")
        if any(ord(ch) < 32 for ch in name):
            return err("That name has characters we can't use.")
        if name:
            clash = one("SELECT id FROM users WHERE id<>? AND (username=? COLLATE NOCASE OR display_name=? COLLATE NOCASE)",
                        (g.user["id"], name, name))
            if clash:
                return err("Someone else already uses that name. Try another.")
        db().execute("UPDATE users SET display_name=? WHERE id=?", (name, g.user["id"]))
        db().commit()
        u = one("SELECT * FROM users WHERE id=?", (g.user["id"],))
        return jsonify({"user": public_user(u)})

    @app.get("/api/profile")
    @login_required()
    def api_profile_get():
        p = one("SELECT * FROM profiles WHERE user_id=?", (g.user["id"],))
        return jsonify({"profile": p, "stats": body_stats(g.user["id"]), "user": public_user(g.user)})

    @app.put("/api/profile")
    @login_required()
    def api_profile_put():
        b, uid = body(), g.user["id"]
        cur = one("SELECT * FROM profiles WHERE user_id=?", (uid,))
        age = num(b.get("age"), 13, 110, cur["age"]) if "age" in b else cur["age"]
        sex = b.get("sex") if b.get("sex") in ("male", "female") else cur["sex"]
        height = num(b.get("height_in"), 36, 96, cur["height_in"]) if "height_in" in b else cur["height_in"]
        goal = num(b.get("goal_weight_lb"), 70, 500, cur["goal_weight_lb"]) if "goal_weight_lb" in b else cur["goal_weight_lb"]
        act = b.get("activity") if b.get("activity") in ACTIVITY else cur["activity"]
        if "step_cal" in b:
            db().execute("UPDATE profiles SET step_cal=? WHERE user_id=?", (1 if b.get("step_cal") else 0, uid))
        wpw = int(num(b.get("workouts_per_week"), 1, 7, cur["workouts_per_week"] or 3))
        nudge = int(bool(b["nudge"])) if "nudge" in b else cur["nudge"]
        auto = int(bool(b["auto_rest"])) if "auto_rest" in b else cur["auto_rest"]
        rnote = int(bool(b["rest_note"])) if "rest_note" in b else cur["rest_note"]
        age = int(age) if age else None
        db().execute(
            "UPDATE profiles SET age=?,sex=?,height_in=?,goal_weight_lb=?,activity=?,"
            "workouts_per_week=?,nudge=?,auto_rest=?,rest_note=? WHERE user_id=?",
            (age, sex, height, goal, act, wpw, nudge, auto, rnote, uid))
        db().commit()
        return api_profile_get()

    @app.post("/api/weight")
    @login_required()
    def api_weight_post():
        b = body()
        w = num(b.get("weight_lb"), 50, 700)
        if w is None:
            return err("Please enter a weight between 50 and 700 lb.")
        d = valid_date(b.get("date"))
        db().execute(
            "INSERT INTO weights(user_id,date,weight_lb) VALUES(?,?,?) "
            "ON CONFLICT(user_id,date) DO UPDATE SET weight_lb=excluded.weight_lb",
            (g.user["id"], d, round(w, 1)))
        db().commit()
        return jsonify({"ok": True, "stats": body_stats(g.user["id"])})

    @app.get("/api/weights")
    @login_required()
    def api_weights():
        return jsonify({"weights": rows(
            "SELECT date, weight_lb FROM weights WHERE user_id=? ORDER BY date ASC LIMIT 800",
            (g.user["id"],))})

    # =====================================================================
    # Routine (your list of exercises)
    # =====================================================================
    def clean_exercise(b, cur=None):
        cur = cur or {}
        name = text(b.get("name"), 80) or cur.get("name")
        if not name:
            return None, "Please give the exercise a name."
        kind = b.get("kind") if b.get("kind") in ("sets", "timed") else cur.get("kind", "sets")
        sets = int(num(b.get("sets_total"), 0, 20, cur.get("sets_total", 3)))
        if kind == "timed":
            sets = 0
        elif sets < 1:
            sets = 3
        secs = num(b.get("seconds"), 5, 10800, None)
        if secs is None:
            if "seconds" in b:
                return None, "Please enter a time of at least 5 seconds."
            secs = cur.get("seconds", 75)
        return {"name": name,
                "category": text(b.get("category"), 40) if "category" in b else cur.get("category", ""),
                "note": text(b.get("note"), 200) if "note" in b else cur.get("note", ""),
                "reps": text(b.get("reps"), 20) if "reps" in b else cur.get("reps", ""),
                "kind": kind, "sets_total": sets, "seconds": int(secs)}, None

    def plan_names(uid):
        return [r["name"] for r in rows("SELECT name FROM plans WHERE user_id=? ORDER BY id", (uid,))]

    def clean_plan(v, uid):
        name = text(v, 40)
        return name if name else (plan_names(uid) or [DEFAULT_PLAN])[0]

    @app.get("/api/routine")
    @login_required()
    def api_routine_get():
        return jsonify({"routine": rows(
            "SELECT * FROM routine WHERE user_id=? ORDER BY position, id", (g.user["id"],)),
            "plans": plan_names(g.user["id"])})

    @app.post("/api/routine")
    @login_required()
    def api_routine_add():
        uid = g.user["id"]
        ex, problem = clean_exercise(body())
        if problem:
            return err(problem)
        plan = clean_plan(body().get("plan"), uid)
        if plan not in plan_names(uid):
            return err("That workout doesn't exist.", 404)
        pos = one("SELECT COALESCE(MAX(position),-1)+1 AS p FROM routine WHERE user_id=? AND plan=?", (uid, plan))["p"]
        db().execute(
            "INSERT INTO routine(user_id,position,name,category,note,kind,sets_total,seconds,reps,plan) "
            "VALUES(?,?,?,?,?,?,?,?,?,?)",
            (uid, pos, ex["name"], ex["category"] or "Custom", ex["note"], ex["kind"], ex["sets_total"],
             ex["seconds"], ex["reps"], plan))
        db().commit()
        return api_routine_get()

    @app.put("/api/routine/<int:rid>")
    @login_required()
    def api_routine_edit(rid):
        cur = one("SELECT * FROM routine WHERE id=? AND user_id=?", (rid, g.user["id"]))
        if not cur:
            return err("Not found.", 404)
        ex, problem = clean_exercise(body(), cur)
        if problem:
            return err(problem)
        db().execute("UPDATE routine SET name=?,category=?,note=?,kind=?,sets_total=?,seconds=?,reps=? WHERE id=?",
                     (ex["name"], ex["category"], ex["note"], ex["kind"], ex["sets_total"], ex["seconds"], ex["reps"], rid))
        db().commit()
        return api_routine_get()

    @app.delete("/api/routine/<int:rid>")
    @login_required()
    def api_routine_delete(rid):
        db().execute("DELETE FROM routine WHERE id=? AND user_id=?", (rid, g.user["id"]))
        db().commit()
        return api_routine_get()

    @app.post("/api/routine/<int:rid>/move")
    @login_required()
    def api_routine_move(rid):
        direction = -1 if body().get("direction") == "up" else 1
        cur = one("SELECT plan FROM routine WHERE id=? AND user_id=?", (rid, g.user["id"]))
        if cur:
            items = rows("SELECT id FROM routine WHERE user_id=? AND plan=? ORDER BY position, id",
                         (g.user["id"], cur["plan"]))
            ids = [r["id"] for r in items]
            i = ids.index(rid)
            j = i + direction
            if 0 <= j < len(ids):
                ids[i], ids[j] = ids[j], ids[i]
                for pos, x in enumerate(ids):
                    db().execute("UPDATE routine SET position=? WHERE id=?", (pos, x))
                db().commit()
        return api_routine_get()

    @app.post("/api/routine/template")
    @login_required()
    def api_routine_template():
        load_default_routine(g.user["id"])
        db().commit()
        return api_routine_get()

    # ---- named workouts (plans) ----
    @app.post("/api/plans")
    @login_required()
    def api_plan_create():
        uid, b = g.user["id"], body()
        name = text(b.get("name"), 40)
        if not name:
            return err("Please name your workout.")
        if name in plan_names(uid):
            return err("You already have a workout with that name.")
        db().execute("INSERT INTO plans(user_id,name) VALUES(?,?)", (uid, name))
        src = text(b.get("copy_from"), 40)
        if src in plan_names(uid):
            for r in rows("SELECT * FROM routine WHERE user_id=? AND plan=? ORDER BY position, id", (uid, src)):
                db().execute(
                    "INSERT INTO routine(user_id,position,name,category,note,kind,sets_total,seconds,reps,plan) "
                    "VALUES(?,?,?,?,?,?,?,?,?,?)",
                    (uid, r["position"], r["name"], r["category"], r["note"], r["kind"], r["sets_total"],
                     r["seconds"], r["reps"], name))
        db().commit()
        return api_routine_get()

    @app.put("/api/plans")
    @login_required()
    def api_plan_rename():
        uid, b = g.user["id"], body()
        old, new = text(b.get("old"), 40), text(b.get("new"), 40)
        if old not in plan_names(uid) or not new:
            return err("Not found.", 404)
        if new != old and new in plan_names(uid):
            return err("You already have a workout with that name.")
        db().execute("UPDATE plans SET name=? WHERE user_id=? AND name=?", (new, uid, old))
        db().execute("UPDATE routine SET plan=? WHERE user_id=? AND plan=?", (new, uid, old))
        db().execute("UPDATE plan_folders SET plan=? WHERE user_id=? AND plan=?", (new, uid, old))
        db().commit()
        return api_routine_get()

    @app.delete("/api/plans")
    @login_required()
    def api_plan_delete():
        uid = g.user["id"]
        name = text(request.args.get("name"), 40)
        names = plan_names(uid)
        if name not in names:
            return err("Not found.", 404)
        db().execute("DELETE FROM routine WHERE user_id=? AND plan=?", (uid, name))
        db().execute("DELETE FROM plans WHERE user_id=? AND name=?", (uid, name))
        if len(names) <= 1:     # deleted the last one: leave a blank workout to build from
            db().execute("INSERT OR IGNORE INTO plans(user_id,name) VALUES(?,?)", (uid, BLANK_PLAN))
        db().commit()
        return api_routine_get()

    def wipe_plans(uid):
        """Delete every saved workout and leave one blank one (the app always needs one to show)."""
        db().execute("DELETE FROM routine WHERE user_id=?", (uid,))
        db().execute("DELETE FROM plans WHERE user_id=?", (uid,))
        db().execute("INSERT INTO plans(user_id,name) VALUES(?,?)", (uid, BLANK_PLAN))

    # =====================================================================
    # Workout sessions
    # =====================================================================
    payload_extras = []   # modules add per-exercise details (set logs, last time...)
    after_finish = []     # modules react when a workout ends (badges, challenges...)

    def session_payload(s):
        exs = rows("SELECT * FROM session_exercises WHERE session_id=? ORDER BY id", (s["id"],))
        for f in payload_extras:
            f(s, exs)
        return {"session": s, "exercises": exs}

    def own_active_session(sid):
        return one("SELECT * FROM sessions WHERE id=? AND user_id=? AND ended_at IS NULL", (sid, g.user["id"]))

    @app.get("/api/session/active")
    @login_required()
    def api_session_active():
        s = one("SELECT * FROM sessions WHERE user_id=? AND ended_at IS NULL ORDER BY id DESC LIMIT 1",
                (g.user["id"],))
        if s and now() - s["started_at"] > 12 * 3600:  # forgotten session: close it quietly
            db().execute("UPDATE sessions SET ended_at=started_at+duration_sec WHERE id=?", (s["id"],))
            db().commit()
            s = None
        return jsonify(session_payload(s) if s else {"session": None, "exercises": []})

    @app.post("/api/session/start")
    @login_required()
    def api_session_start():
        uid = g.user["id"]
        existing = one("SELECT * FROM sessions WHERE user_id=? AND ended_at IS NULL ORDER BY id DESC LIMIT 1", (uid,))
        if existing and now() - existing["started_at"] <= 12 * 3600:
            return jsonify(session_payload(existing))
        plan = clean_plan(body().get("plan"), uid)
        if plan not in plan_names(uid):
            return err("That workout doesn't exist.", 404)
        cur = db().execute("INSERT INTO sessions(user_id,date,started_at,plan) VALUES(?,?,?,?)",
                           (uid, valid_date(body().get("date")), now(), plan))
        sid = cur.lastrowid
        for r in rows("SELECT * FROM routine WHERE user_id=? AND plan=? ORDER BY position, id", (uid, plan)):
            db().execute(
                "INSERT INTO session_exercises(session_id,routine_id,name,kind,sets_total,category,note,reps,seconds) "
                "VALUES(?,?,?,?,?,?,?,?,?)",
                (sid, r["id"], r["name"], r["kind"], r["sets_total"], r["category"], r["note"], r["reps"], r["seconds"]))
        db().commit()
        return jsonify(session_payload(one("SELECT * FROM sessions WHERE id=?", (sid,))))

    @app.post("/api/session/<int:sid>/exercise/<int:seid>")
    @login_required()
    def api_session_exercise(sid, seid):
        s = one("SELECT * FROM sessions WHERE id=? AND user_id=?", (sid, g.user["id"]))
        ex = one("SELECT * FROM session_exercises WHERE id=? AND session_id=?", (seid, sid))
        if not s or not ex:
            return err("Not found.", 404)
        b = body()
        if ex["kind"] == "sets":
            done = int(num(b.get("sets_done"), 0, ex["sets_total"], ex["sets_done"]))
            completed = 1 if done >= ex["sets_total"] else 0
        else:
            done = 0
            completed = 1 if b.get("completed") else 0
        db().execute("UPDATE session_exercises SET sets_done=?, completed=? WHERE id=?", (done, completed, seid))
        db().commit()
        return jsonify(session_payload(s))

    @app.post("/api/session/<int:sid>/exercises")
    @login_required()
    def api_session_add_exercise(sid):
        s = own_active_session(sid)
        if not s:
            return err("Not found.", 404)
        b = body()
        ex, problem = clean_exercise(b)
        if problem:
            return err(problem)
        rid = None
        if b.get("save_to_plan") and s["plan"] in plan_names(g.user["id"]):
            pos = one("SELECT COALESCE(MAX(position),-1)+1 AS p FROM routine WHERE user_id=? AND plan=?",
                      (g.user["id"], s["plan"]))["p"]
            rid = db().execute(
                "INSERT INTO routine(user_id,position,name,category,note,kind,sets_total,seconds,reps,plan) "
                "VALUES(?,?,?,?,?,?,?,?,?,?)",
                (g.user["id"], pos, ex["name"], ex["category"] or "Custom", ex["note"], ex["kind"],
                 ex["sets_total"], ex["seconds"], ex["reps"], s["plan"])).lastrowid
        db().execute(
            "INSERT INTO session_exercises(session_id,routine_id,name,kind,sets_total,category,note,reps,seconds) "
            "VALUES(?,?,?,?,?,?,?,?,?)",
            (sid, rid, ex["name"], ex["kind"], ex["sets_total"], ex["category"] or "Custom", ex["note"], ex["reps"], ex["seconds"]))
        db().commit()
        return jsonify(session_payload(s))

    @app.put("/api/session/<int:sid>/exercise/<int:seid>")
    @login_required()
    def api_session_edit_exercise(sid, seid):
        s = own_active_session(sid)
        cur = one("SELECT * FROM session_exercises WHERE id=? AND session_id=?", (seid, sid))
        if not s or not cur:
            return err("Not found.", 404)
        b = body()
        ex, problem = clean_exercise(b, cur)
        if problem:
            return err(problem)
        done, completed = cur["sets_done"], cur["completed"]
        if ex["kind"] != cur["kind"]:
            done, completed = 0, 0
        elif ex["kind"] == "sets":
            done = min(done, ex["sets_total"])
            completed = 1 if done >= ex["sets_total"] else 0
        db().execute(
            "UPDATE session_exercises SET name=?,kind=?,sets_total=?,category=?,note=?,reps=?,seconds=?,sets_done=?,completed=? WHERE id=?",
            (ex["name"], ex["kind"], ex["sets_total"], ex["category"], ex["note"], ex["reps"], ex["seconds"], done, completed, seid))
        if b.get("save_to_plan") and cur["routine_id"]:
            db().execute("UPDATE routine SET name=?,category=?,note=?,kind=?,sets_total=?,seconds=?,reps=? WHERE id=? AND user_id=?",
                         (ex["name"], ex["category"], ex["note"], ex["kind"], ex["sets_total"], ex["seconds"], ex["reps"],
                          cur["routine_id"], g.user["id"]))
        db().commit()
        return jsonify(session_payload(s))

    @app.delete("/api/session/<int:sid>/exercise/<int:seid>")
    @login_required()
    def api_session_delete_exercise(sid, seid):
        s = own_active_session(sid)
        if not s:
            return err("Not found.", 404)
        db().execute("DELETE FROM session_exercises WHERE id=? AND session_id=?", (seid, sid))
        db().commit()
        return jsonify(session_payload(s))

    def finish_session(s, paused=0, ended=None):
        """Close a workout once: totals, feed post, then module hooks."""
        if s["ended_at"] is not None:
            return False
        sid = s["id"]
        exs = rows("SELECT * FROM session_exercises WHERE session_id=?", (sid,))
        did = [e for e in exs if e["completed"] or e["sets_done"] > 0]
        strength = 1 if any(e["kind"] == "sets" and e["sets_done"] > 0 for e in exs) else 0
        ended = ended or now()
        total = max(0, ended - s["started_at"])
        db().execute("UPDATE sessions SET ended_at=?, duration_sec=?, strength=? WHERE id=?",
                     (ended, max(0, total - min(paused, total)), strength, sid))
        if did:
            done_count = sum(1 for e in exs if e["completed"])
            db().execute("INSERT INTO events(user_id,type,text,ref_id,created_at) VALUES(?,?,?,?,?)",
                         (s["user_id"], "workout",
                          "finished a workout (%d of %d exercises)" % (done_count, len(exs)), sid, ended))
        db().commit()
        for f in after_finish:
            f(one("SELECT * FROM sessions WHERE id=?", (sid,)), bool(did))
        return True

    @app.post("/api/session/<int:sid>/finish")
    @login_required()
    def api_session_finish(sid):
        s = one("SELECT * FROM sessions WHERE id=? AND user_id=?", (sid, g.user["id"]))
        if not s:
            return err("Not found.", 404)
        out = {"ok": True}
        if finish_session(s, int(num(body().get("paused_sec"), 0, 43200, 0))):
            out["extras"] = g.get("finish_extras", {})
        return jsonify(out)

    @app.delete("/api/session/<int:sid>")
    @login_required()
    def api_session_discard(sid):
        # Deleting a workout also removes its posts from the activity feed.
        db().execute("DELETE FROM events WHERE ref_id=? AND user_id=? AND type IN ('workout','pr')", (sid, g.user["id"]))
        db().execute("DELETE FROM sessions WHERE id=? AND user_id=?", (sid, g.user["id"]))
        db().commit()
        return jsonify({"ok": True})

    # ---- history and progress ----
    def worked_dates(uid):
        return [r["date"] for r in rows(
            "SELECT DISTINCT s.date FROM sessions s WHERE s.user_id=? AND s.ended_at IS NOT NULL AND "
            "EXISTS(SELECT 1 FROM session_exercises e WHERE e.session_id=s.id AND (e.completed=1 OR e.sets_done>0)) "
            "ORDER BY s.date DESC", (uid,))]

    def streak_for(uid, today):
        ds = worked_dates(uid)
        if not ds:
            return 0
        t = dt.date.fromisoformat(today)
        latest = dt.date.fromisoformat(ds[0])
        if (t - latest).days > 2:
            return 0
        count, prev = 1, latest
        for d in ds[1:]:
            cur = dt.date.fromisoformat(d)
            if (prev - cur).days <= 2:
                count += 1
                prev = cur
            else:
                break
        return count

    def week_for(uid, today):
        t = dt.date.fromisoformat(today)
        monday = t - dt.timedelta(days=t.weekday())
        sunday = monday + dt.timedelta(days=6)
        ss = rows("SELECT s.* FROM sessions s WHERE s.user_id=? AND s.ended_at IS NOT NULL AND s.date BETWEEN ? AND ?",
                  (uid, monday.isoformat(), sunday.isoformat()))
        worked = set(worked_dates_in(uid, monday.isoformat(), sunday.isoformat()))
        minutes = int(round(sum(s["duration_sec"] or 0 for s in ss if s["date"] in worked) / 60.0))
        strength_days = len({s["date"] for s in ss if s["strength"] and s["date"] in worked})
        days = [(monday + dt.timedelta(days=i)).isoformat() for i in range(7)]
        return {"workouts": len(worked), "minutes": minutes, "strength_days": strength_days,
                "days": [{"date": d, "worked": d in worked} for d in days]}

    def worked_dates_in(uid, a, b):
        return [d for d in worked_dates(uid) if a <= d <= b]

    @app.get("/api/progress")
    @login_required()
    def api_progress():
        today = valid_date(request.args.get("today"))
        uid = g.user["id"]
        p = one("SELECT * FROM profiles WHERE user_id=?", (uid,))
        weights = rows("SELECT date, weight_lb FROM weights WHERE user_id=? ORDER BY date ASC", (uid,))
        total = one("SELECT COUNT(DISTINCT date) AS c FROM sessions WHERE user_id=? AND ended_at IS NOT NULL", (uid,))["c"]
        return jsonify({"streak": streak_for(uid, today), "week": week_for(uid, today),
                        "total_sessions": total, "weights": weights[-120:],
                        "goal_weight_lb": p["goal_weight_lb"], "workouts_per_week": p["workouts_per_week"],
                        "stats": body_stats(uid)})

    @app.get("/api/history")
    @login_required()
    def api_history():
        month = request.args.get("month") or dt.date.today().strftime("%Y-%m")
        if not re.match(r"^\d{4}-\d{2}$", month):
            return err("Bad month.")
        ss = rows("SELECT s.*, "
                  "(SELECT COUNT(*) FROM session_exercises e WHERE e.session_id=s.id) AS total, "
                  "(SELECT COUNT(*) FROM session_exercises e WHERE e.session_id=s.id AND e.completed=1) AS done, "
                  "(SELECT COALESCE(SUM(e.sets_done),0) FROM session_exercises e WHERE e.session_id=s.id) AS sets "
                  "FROM sessions s WHERE s.user_id=? AND s.date LIKE ? ORDER BY s.date DESC, s.id DESC",
                  (g.user["id"], month + "-%"))
        days = sorted({s["date"] for s in ss if s["ended_at"] and (s["done"] or s["sets"])})
        recent = rows("SELECT s.*, "
                      "(SELECT COUNT(*) FROM session_exercises e WHERE e.session_id=s.id) AS total, "
                      "(SELECT COUNT(*) FROM session_exercises e WHERE e.session_id=s.id AND e.completed=1) AS done, "
                      "(SELECT COALESCE(SUM(e.sets_done),0) FROM session_exercises e WHERE e.session_id=s.id) AS sets "
                      "FROM sessions s WHERE s.user_id=? AND (s.ended_at IS NULL OR EXISTS(SELECT 1 FROM session_exercises e WHERE e.session_id=s.id AND (e.completed=1 OR e.sets_done>0))) ORDER BY s.date DESC, s.id DESC LIMIT 8",
                      (g.user["id"],))
        return jsonify({"month": month, "days": days, "month_sessions": len(days), "recent": recent})

    # =====================================================================
    # Food
    # =====================================================================
    def goals_for(uid):
        st = body_stats(uid)
        cal = st["goal_cal"] or 2000
        return {"calories": cal, "protein": int(round(cal * 0.25 / 4)), "carbs": int(round(cal * 0.45 / 4)),
                "fat": int(round(cal * 0.30 / 9)), "fiber": int(round(cal / 1000.0 * 14)),
                "sugar": int(round(cal * 0.10 / 4)), "sodium": 2300,
                "personalized": st["personalized"], "stay_cal": st.get("stay_cal"), "goal_weight_lb": st.get("goal_weight_lb")}

    @app.get("/api/foods/search")
    @login_required()
    def api_food_search():
        q = text(request.args.get("q"), 60)
        scope = request.args.get("scope", "all")
        uid = g.user["id"]
        if scope == "recent":
            res = rows("SELECT f.* FROM foods f JOIN (SELECT food_id, MAX(id) AS last FROM diary "
                       "WHERE user_id=? AND food_id IS NOT NULL GROUP BY food_id ORDER BY last DESC LIMIT 25) d "
                       "ON d.food_id=f.id ORDER BY d.last DESC", (uid,))
            return jsonify({"foods": res})
        where, args = ["(f.owner_id IS NULL OR f.owner_id=?)"], [uid]
        if scope == "mine":
            where = ["(f.owner_id=? OR (f.owner_id IS NULL AND f.verified_by=?))"]
            args = [uid, uid]
        elif scope == "verified":
            where.append("f.verified=1")
        for tok in q.split()[:5]:
            where.append("(f.name LIKE ? OR f.brand LIKE ?)")
            args += ["%" + tok + "%", "%" + tok + "%"]
        sql = ("SELECT f.* FROM foods f WHERE " + " AND ".join(where) +
               " ORDER BY COALESCE(f.verified,0) DESC, (f.owner_id IS NULL), (f.name LIKE ?) DESC, length(f.name) LIMIT 30")
        args.append(q + "%")
        return jsonify({"foods": rows(sql, args)})

    def clean_food(b):
        name = text(b.get("name"), 90)
        cal = num(b.get("calories"), 0, 5000)
        if not name or cal is None:
            return None
        return {"name": name, "brand": text(b.get("brand"), 60), "serving": text(b.get("serving"), 60) or "1 serving",
                "calories": cal, "protein": num(b.get("protein"), 0, 500, 0), "carbs": num(b.get("carbs"), 0, 800, 0),
                "fat": num(b.get("fat"), 0, 500, 0), "fiber": num(b.get("fiber"), 0, 300, 0),
                "sugar": num(b.get("sugar"), 0, 800, 0), "sodium": num(b.get("sodium"), 0, 20000, 0)}

    @app.post("/api/foods")
    @login_required()
    def api_food_create():
        f = clean_food(body())
        if not f:
            return err("Please enter a name and the calories.")
        cur = db().execute(
            "INSERT INTO foods(owner_id,name,brand,serving,calories,protein,carbs,fat,fiber,sugar,sodium,source) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?, 'custom')",
            (None if body().get("verified") else g.user["id"], f["name"], f["brand"], f["serving"], f["calories"], f["protein"], f["carbs"], f["fat"],
             f["fiber"], f["sugar"], f["sodium"]))
        if body().get("verified"):     # read from a package photo: shared with everyone and marked verified
            db().execute("UPDATE foods SET verified=1, verified_by=?, verified_at=? WHERE id=?", (g.user["id"], now(), cur.lastrowid))
        ps = num(body().get("package_servings"), 0.1, 500, None)
        if ps:
            db().execute("UPDATE foods SET package_servings=? WHERE id=?", (ps, cur.lastrowid))
        db().commit()
        return jsonify({"food": one("SELECT * FROM foods WHERE id=?", (cur.lastrowid,))})

    def fetch_off(code):
        """Look one barcode up on Open Food Facts. Returns a dict or None."""
        url = ("https://world.openfoodfacts.org/api/v2/product/" + urllib.parse.quote(code) +
               ".json?fields=" + food_search.OFF_FIELDS)
        req = urllib.request.Request(url, headers={"User-Agent": "GymPulse/%s (self-hosted)" % APP_VERSION})
        with urllib.request.urlopen(req, timeout=6) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if data.get("status") != 1:
            return None
        f = food_search.off_parse(data.get("product") or {})
        if f:
            f.pop("portions", None)
        return f

    app.fetch_off = fetch_off  # lets the tests swap in a fake

    @app.get("/api/foods/barcode/<code>")
    @login_required()
    def api_food_barcode(code):
        if not re.match(r"^\d{6,14}$", code):
            return err("Barcodes are 6 to 14 digits.")
        have = one("SELECT * FROM foods WHERE barcode=? AND (owner_id IS NULL OR owner_id=?) LIMIT 1", (code, g.user["id"]))
        if have:
            return jsonify({"food": have})
        try:
            found = app.fetch_off(code)
        except (urllib.error.URLError, TimeoutError, ValueError, OSError):
            return err("Couldn't reach Open Food Facts right now. Check your server's internet, or add the food yourself.", 502)
        if not found:
            return err("That barcode wasn't found. You can add the food yourself.", 404)
        cur = db().execute(
            "INSERT INTO foods(owner_id,name,brand,serving,calories,protein,carbs,fat,fiber,sugar,sodium,source,barcode,package_g) "
            "VALUES(NULL,?,?,?,?,?,?,?,?,?,?, 'off', ?, ?)",
            (found["name"], found["brand"], found["serving"], found["calories"], found["protein"],
             found["carbs"], found["fat"], found.get("fiber", 0), found.get("sugar", 0), found.get("sodium", 0), code,
             found.get("package_g")))
        db().commit()
        return jsonify({"food": one("SELECT * FROM foods WHERE id=?", (cur.lastrowid,))})

    STEP_BASE = {"sedentary": 3000, "light": 5000, "moderate": 7500, "very": 10000}
    STEP_ACTS = re.compile(r"walk|run|jog|hike|treadmill|stair|elliptical", re.I)

    def burn_for(uid, d):
        """Extra food calories earned on a day, counted once, from the best source available:
        1. Apple Watch / iPhone active calories (already includes workouts and walking),
        2. otherwise steps, plus logged workouts that steps can't see (weights, bike, swim...),
        3. otherwise logged workouts alone.
        Only movement beyond what the person's activity level already assumes counts."""
        p = one("SELECT * FROM profiles WHERE user_id=?", (uid,)) or {}
        out = {"source": None, "bonus": 0, "active": 0, "steps": 0, "workouts": 0, "assumed": 0, "on": p.get("step_cal") != 0}
        w = latest_weight(uid) or 170
        kg = w * 0.45359237
        act = p.get("activity") or "light"
        if p.get("height_in") and p.get("age") and p.get("sex") in ("male", "female"):
            bmr = 10 * kg + 6.25 * p["height_in"] * 2.54 - 5 * p["age"] + (5 if p["sex"] == "male" else -161)
        else:
            bmr = 22 * kg      # rough resting burn when height/age/sex aren't set
        hd = one("SELECT steps, active_calories, updated_at FROM health_daily WHERE user_id=? AND date=?", (uid, d)) or {}
        last = one("SELECT MAX(updated_at) AS t FROM health_daily WHERE user_id=?", (uid,))
        out["synced_at"] = hd.get("updated_at") or None
        out["uses_health"] = bool(last and last["t"])
        out["steps"] = int(hd.get("steps") or 0)
        out["active"] = int(round(hd.get("active_calories") or 0))
        # logged workouts, estimated
        step_like, other = 0.0, 0.0
        for se in rows("SELECT s.plan, s.duration_sec, e.name, e.kind, e.seconds, e.note, e.completed, e.sets_done FROM sessions s "
                       "JOIN session_exercises e ON e.session_id=s.id WHERE s.user_id=? AND s.date=? AND s.ended_at IS NOT NULL", (uid, d)):
            if not (se["completed"] or se["sets_done"]):
                continue
            m = re.search(r"about (\d+) cal", se["note"] or "")
            if se["kind"] == "sets":
                cal = 3.5 * kg * (se["sets_done"] * 2.5) / 60      # about 2.5 working minutes per set
            elif m:
                cal = float(m.group(1))
            else:
                cal = (6.0 if STEP_ACTS.search(se["name"] or "") else 5.0) * kg * (se["seconds"] or 0) / 3600
            if STEP_ACTS.search(se["name"] or ""):
                step_like += cal
            else:
                other += cal
        out["workouts"] = int(round(step_like + other))
        if out["active"] > 0:
            out["source"] = "active"
            out["assumed"] = int(round(max(0.0, ACTIVITY.get(act, 1.375) - 1.05) * bmr))
            extra = out["active"] - out["assumed"]
        elif out["steps"] > 0:
            out["source"] = "steps"
            out["assumed"] = STEP_BASE.get(act, 5000)
            extra = max(0, out["steps"] - out["assumed"]) * w * 0.000285 + other     # walking workouts are already in the steps
        elif out["workouts"]:
            out["source"] = "workouts"
            extra = step_like + other
        else:
            extra = 0
        out["bonus"] = int(round(max(0, extra))) if out["on"] else 0
        return out

    def goals_on(uid, d):
        gl = dict(goals_for(uid))
        b = burn_for(uid, d)
        gl.update(base_calories=gl["calories"], burn=b, steps=b["steps"], steps_bonus=b["bonus"], calories=gl["calories"] + b["bonus"])
        return gl

    @app.get("/api/diary")
    @login_required()
    def api_diary_get():
        d = valid_date(request.args.get("date"))
        entries = rows("SELECT * FROM diary WHERE user_id=? AND date=? ORDER BY id", (g.user["id"], d))
        tot = {k: round(sum((e[k] or 0) for e in entries), 1) for k in NUTS}
        return jsonify({"date": d, "entries": entries, "totals": tot, "goals": goals_on(g.user["id"], d)})

    def add_diary(uid, d, meal, name, serving, servings, cal, pro, carb, fat, food_id=None, fiber=0, sugar=0, sodium=0):
        db().execute(
            "INSERT INTO diary(user_id,date,meal,food_id,name,serving,servings,calories,protein,carbs,fat,fiber,sugar,sodium,created_at) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (uid, d, meal, food_id, name, serving, servings,
             round(cal * servings, 1), round(pro * servings, 1), round(carb * servings, 1), round(fat * servings, 1),
             round((fiber or 0) * servings, 1), round((sugar or 0) * servings, 1), round((sodium or 0) * servings), now()))
        db().commit()

    @app.post("/api/diary")
    @login_required()
    def api_diary_add():
        b = body()
        meal = b.get("meal") if b.get("meal") in MEALS else None
        servings = num(b.get("servings"), 0.05, 50)
        f = one("SELECT * FROM foods WHERE id=? AND (owner_id IS NULL OR owner_id=?)", (b.get("food_id"), g.user["id"]))
        if not (meal and servings and f):
            return err("Pick a food, a meal and how much you ate.")
        add_diary(g.user["id"], valid_date(b.get("date")), meal, f["name"], f["serving"], servings,
                  f["calories"], f["protein"], f["carbs"], f["fat"], f["id"], f["fiber"], f["sugar"], f["sodium"])
        return jsonify({"ok": True})

    @app.put("/api/diary/<int:eid>")
    @login_required()
    def api_diary_edit(eid):
        """Change how much you ate, or move it to another meal. Numbers scale with the servings."""
        e = one("SELECT * FROM diary WHERE id=? AND user_id=?", (eid, g.user["id"]))
        if not e:
            return err("That entry is gone.", 404)
        b = body()
        meal = b.get("meal") if b.get("meal") in MEALS else e["meal"]
        servings = num(b.get("servings"), 0.05, 50) if b.get("servings") is not None else e["servings"]
        if not servings:
            return err("Type how many servings.")
        k = servings / (e["servings"] or 1)
        db().execute("UPDATE diary SET meal=?, servings=?, " + ", ".join("%s=ROUND(COALESCE(%s,0)*?,1)" % (n, n) for n in NUTS) +
                     " WHERE id=?", [meal, servings] + [k] * len(NUTS) + [eid])
        db().commit()
        return jsonify({"entry": one("SELECT * FROM diary WHERE id=?", (eid,))})

    @app.delete("/api/diary/<int:eid>")
    @login_required()
    def api_diary_delete(eid):
        db().execute("DELETE FROM diary WHERE id=? AND user_id=?", (eid, g.user["id"]))
        db().commit()
        return jsonify({"ok": True})

    # =====================================================================
    # Friends and the feed
    # =====================================================================
    def friend_ids(uid):
        return {r["other"] for r in rows(
            "SELECT CASE WHEN requester_id=? THEN addressee_id ELSE requester_id END AS other "
            "FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)", (uid, uid, uid))}

    feed_extras = []      # modules add reactions etc. to feed items

    @app.get("/api/friends")
    @login_required()
    def api_friends():
        uid = g.user["id"]
        friends = rows(
            "SELECT u.id, COALESCE(NULLIF(u.display_name,''), u.username) AS username, u.role FROM users u WHERE u.disabled=0 AND u.id IN ("
            "SELECT CASE WHEN requester_id=? THEN addressee_id ELSE requester_id END FROM friendships "
            "WHERE status='accepted' AND (requester_id=? OR addressee_id=?)) ORDER BY 2 COLLATE NOCASE", (uid, uid, uid))
        incoming = rows("SELECT f.id, u.id AS user_id, COALESCE(NULLIF(u.display_name,''), u.username) AS username, u.role FROM friendships f JOIN users u ON u.id=f.requester_id "
                        "WHERE f.addressee_id=? AND f.status='pending' AND u.disabled=0", (uid,))
        outgoing = rows("SELECT f.id, u.id AS user_id, COALESCE(NULLIF(u.display_name,''), u.username) AS username, u.role FROM friendships f JOIN users u ON u.id=f.addressee_id "
                        "WHERE f.requester_id=? AND f.status='pending' AND u.disabled=0", (uid,))
        return jsonify({"friends": friends, "incoming": incoming, "outgoing": outgoing})

    @app.post("/api/friends/request")
    @login_required()
    def api_friend_request():
        uid = g.user["id"]
        wanted = text(body().get("username"), 30)
        other = one("SELECT * FROM users WHERE username=? AND disabled=0", (wanted,))
        if not other:
            matches = rows("SELECT * FROM users WHERE display_name=? COLLATE NOCASE AND disabled=0", (wanted,))
            other = matches[0] if len(matches) == 1 and wanted else None
        if not other or other["id"] == uid:
            return err("We couldn't find anyone with that name.", 404)
        mine = one("SELECT * FROM friendships WHERE requester_id=? AND addressee_id=?", (uid, other["id"]))
        theirs = one("SELECT * FROM friendships WHERE requester_id=? AND addressee_id=?", (other["id"], uid))
        if mine or (theirs and theirs["status"] == "accepted"):
            return err("You're already connected or waiting for a reply.")
        if theirs:  # they already asked us, so just accept
            db().execute("UPDATE friendships SET status='accepted' WHERE id=?", (theirs["id"],))
        else:
            db().execute("INSERT INTO friendships(requester_id,addressee_id,created_at) VALUES(?,?,?)",
                         (uid, other["id"], now()))
        db().commit()
        return api_friends()

    @app.post("/api/friends/<int:fid>/accept")
    @login_required()
    def api_friend_accept(fid):
        db().execute("UPDATE friendships SET status='accepted' WHERE id=? AND addressee_id=?", (fid, g.user["id"]))
        db().commit()
        return api_friends()

    @app.post("/api/friends/<int:fid>/ignore")
    @login_required()
    def api_friend_ignore(fid):
        db().execute("DELETE FROM friendships WHERE id=? AND (addressee_id=? OR requester_id=?) AND status='pending'",
                     (fid, g.user["id"], g.user["id"]))
        db().commit()
        return api_friends()

    @app.delete("/api/friends/<int:other>")
    @login_required()
    def api_friend_remove(other):
        uid = g.user["id"]
        db().execute("DELETE FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)",
                     (uid, other, other, uid))
        db().commit()
        return api_friends()

    @app.get("/api/leaderboard")
    @login_required()
    def api_leaderboard():
        today = valid_date(request.args.get("today"))
        ids = [g.user["id"]] + sorted(friend_ids(g.user["id"]))
        out = []
        for i in ids:
            u = one("SELECT id, COALESCE(NULLIF(display_name,''), username) AS username, role FROM users WHERE id=? AND disabled=0", (i,))
            if u:
                out.append({"id": u["id"], "username": u["username"], "role": u["role"], "me": i == g.user["id"],
                            "workouts": week_for(i, today)["workouts"], "streak": streak_for(i, today)})
        out.sort(key=lambda r: (-r["workouts"], -r["streak"], r["username"].lower()))
        return jsonify({"leaders": out})

    @app.get("/api/feed")
    @login_required()
    def api_feed():
        uid = g.user["id"]
        ids = [uid] + sorted(friend_ids(uid))
        marks = ",".join("?" * len(ids))
        evs = rows(
            "SELECT e.id, e.type, e.text, e.ref_id, e.created_at, COALESCE(NULLIF(u.display_name,''), u.username) AS username, e.user_id, "
            "(SELECT COUNT(*) FROM reactions c WHERE c.event_id=e.id AND c.emoji='👏') AS cheers, "
            "(SELECT COUNT(*) FROM reactions c WHERE c.event_id=e.id AND c.user_id=? AND c.emoji='👏') AS cheered "
            "FROM events e JOIN users u ON u.id=e.user_id WHERE e.user_id IN (" + marks + ") AND u.disabled=0 "
            "ORDER BY e.created_at DESC LIMIT 25", [uid] + ids)
        for f in feed_extras:
            f(evs, uid)
        return jsonify({"events": evs})

    @app.post("/api/feed/<int:eid>/cheer")
    @login_required()
    def api_feed_cheer(eid):
        uid = g.user["id"]
        ev = one("SELECT * FROM events WHERE id=?", (eid,))
        if not ev or ev["user_id"] == uid or ev["user_id"] not in friend_ids(uid):
            return err("Not found.", 404)
        mine = one("SELECT emoji FROM reactions WHERE event_id=? AND user_id=?", (eid, uid))
        if mine and mine["emoji"] == "👏":
            db().execute("DELETE FROM reactions WHERE event_id=? AND user_id=?", (eid, uid))
        else:
            db().execute("INSERT OR REPLACE INTO reactions(event_id,user_id,emoji,created_at) VALUES(?,?,?,?)",
                         (eid, uid, "👏", now()))
        db().commit()
        return jsonify({"ok": True})

    # =====================================================================
    # Recipes
    # =====================================================================
    def can_see_recipe(r):
        uid = g.user["id"]
        return r["owner_id"] == uid or (r["shared"] and r["owner_id"] in friend_ids(uid))

    def recipe_card(r):
        uid = g.user["id"]
        try:
            r["items"] = json.loads(r.get("items") or "[]")
        except ValueError:
            r["items"] = []
        r["owner"] = (one("SELECT COALESCE(NULLIF(display_name,''), username) AS n FROM users WHERE id=?", (r["owner_id"],)) or {}).get("n", "?")
        r["cheers"] = one("SELECT COUNT(*) AS c FROM recipe_cheers WHERE recipe_id=?", (r["id"],))["c"]
        r["cheered"] = bool(one("SELECT 1 AS x FROM recipe_cheers WHERE recipe_id=? AND user_id=?", (r["id"], uid)))
        r["mine"] = r["owner_id"] == uid
        return r

    @app.get("/api/recipes")
    @login_required()
    def api_recipes():
        uid = g.user["id"]
        ids = [uid] + sorted(friend_ids(uid))
        marks = ",".join("?" * len(ids))
        res = rows("SELECT * FROM recipes WHERE owner_id IN (" + marks + ") AND (owner_id=? OR shared=1) "
                   "ORDER BY created_at DESC LIMIT 100", ids + [uid])
        return jsonify({"recipes": [recipe_card(r) for r in res]})

    @app.get("/api/recipes/<int:rid>")
    @login_required()
    def api_recipe_get(rid):
        r = one("SELECT * FROM recipes WHERE id=?", (rid,))
        if not r or not can_see_recipe(r):
            return err("Recipe not found.", 404)
        tips = rows("SELECT t.id, t.user_id, t.text, t.created_at, COALESCE(NULLIF(u.display_name,''), u.username) AS username FROM recipe_tips t JOIN users u ON u.id=t.user_id "
                    "WHERE t.recipe_id=? ORDER BY t.id", (rid,))
        return jsonify({"recipe": recipe_card(r), "tips": tips})

    def clean_recipe(b):
        title = text(b.get("title"), 90)
        if not title:
            return None, "Please give your recipe a title."
        servings = int(num(b.get("servings"), 1, 50, 1))
        items = []
        for it in (b.get("items") or [])[:60]:
            if not isinstance(it, dict):
                continue
            nm = text(it.get("name"), 90)
            amt = num(it.get("servings"), 0.01, 100, 1)
            if not nm:
                continue
            row = {"name": nm, "serving": text(it.get("serving"), 60) or "1 serving", "servings": amt,
                   "food_id": int(num(it.get("food_id"), 0, 10 ** 12, 0)) or None}
            for n, hi in (("calories", 5000), ("protein", 500), ("carbs", 800), ("fat", 500), ("fiber", 300),
                          ("sugar", 800), ("sodium", 20000)):
                row[n] = num(it.get(n), 0, hi, 0)   # per one serving of the ingredient
            items.append(row)
        prep, cook = int(num(b.get("prep_minutes"), 0, 1440, 0)), int(num(b.get("cook_minutes"), 0, 1440, 0))
        r = {"title": title, "servings": servings, "description": text(b.get("description"), 600),
             "prep_minutes": prep, "cook_minutes": cook,
             "minutes": (prep + cook) or int(num(b.get("minutes"), 0, 1440, 0)),
             "ingredients": text(b.get("ingredients"), 4000), "steps": text(b.get("steps"), 6000),
             "items": json.dumps(items), "shared": 1 if b.get("shared", True) else 0}
        if items:   # nutrition per serving comes from the ingredients
            for n in NUTS:
                r[n] = round(sum(i[n] * i["servings"] for i in items) / servings, 1)
        else:
            for n, hi in (("calories", 5000), ("protein", 500), ("carbs", 800), ("fat", 500), ("fiber", 300),
                          ("sugar", 800), ("sodium", 20000)):
                r[n] = num(b.get(n), 0, hi, 0)
        return r, None

    RECIPE_COLS = ("title", "servings", "minutes", "prep_minutes", "cook_minutes", "description", "ingredients",
                   "steps", "items", "calories", "protein", "carbs", "fat", "fiber", "sugar", "sodium", "shared")

    @app.post("/api/recipes")
    @login_required()
    def api_recipe_create():
        r, problem = clean_recipe(body())
        if problem:
            return err(problem)
        cur = db().execute(
            "INSERT INTO recipes(owner_id," + ",".join(RECIPE_COLS) + ",created_at) VALUES(" + ",".join("?" * (len(RECIPE_COLS) + 2)) + ")",
            [g.user["id"]] + [r[c] for c in RECIPE_COLS] + [now()])
        rid = cur.lastrowid
        if r["shared"]:
            db().execute("INSERT INTO events(user_id,type,text,ref_id,created_at) VALUES(?,?,?,?,?)",
                         (g.user["id"], "recipe", "shared a recipe: " + r["title"], rid, now()))
        db().commit()
        return jsonify({"id": rid})

    @app.put("/api/recipes/<int:rid>")
    @login_required()
    def api_recipe_edit(rid):
        cur = one("SELECT * FROM recipes WHERE id=? AND owner_id=?", (rid, g.user["id"]))
        if not cur:
            return err("Recipe not found.", 404)
        r, problem = clean_recipe(body())
        if problem:
            return err(problem)
        db().execute("UPDATE recipes SET " + ",".join(c + "=?" for c in RECIPE_COLS) + " WHERE id=?",
                     [r[c] for c in RECIPE_COLS] + [rid])
        db().commit()
        return jsonify({"id": rid})

    @app.delete("/api/recipes/<int:rid>")
    @login_required()
    def api_recipe_delete(rid):
        db().execute("DELETE FROM events WHERE type='recipe' AND ref_id=? AND user_id=?", (rid, g.user["id"]))
        if one("SELECT id FROM recipes WHERE id=? AND owner_id=?", (rid, g.user["id"])):
            pth = recipe_photo_path(rid)
            if os.path.exists(pth):
                os.unlink(pth)
        db().execute("DELETE FROM recipes WHERE id=? AND owner_id=?", (rid, g.user["id"]))
        db().commit()
        return jsonify({"ok": True})

    # ---- recipe photos (seen by whoever can see the recipe) ----
    recipe_dir = os.path.join(data_dir, "recipe_photos")

    def recipe_photo_path(rid):
        return os.path.join(recipe_dir, "%d.jpg" % rid)

    @app.post("/api/recipes/<int:rid>/photo")
    @login_required()
    def api_recipe_photo_up(rid):
        from PIL import Image, ImageOps
        r = one("SELECT * FROM recipes WHERE id=? AND owner_id=?", (rid, g.user["id"]))
        if not r:
            return err("Recipe not found.", 404)
        f = request.files.get("photo")
        if not f:
            return err("Choose a photo first.")
        try:
            img = Image.open(f.stream)
            img.verify()
            f.stream.seek(0)
            img = ImageOps.exif_transpose(Image.open(f.stream)).convert("RGB")
        except Exception:
            return err("That file does not look like a photo.")
        os.makedirs(recipe_dir, exist_ok=True)
        img.thumbnail((1400, 1400))
        img.save(recipe_photo_path(rid), "JPEG", quality=84)   # re-saving drops location data
        db().execute("UPDATE recipes SET photo=photo+1 WHERE id=?", (rid,))
        db().commit()
        return jsonify({"ok": True})

    @app.get("/api/recipes/<int:rid>/photo")
    @login_required()
    def api_recipe_photo_get(rid):
        r = one("SELECT * FROM recipes WHERE id=?", (rid,))
        pth = recipe_photo_path(rid)
        if not r or not can_see_recipe(r) or not r["photo"] or not os.path.exists(pth):
            return err("Not found.", 404)
        resp = send_file(pth, mimetype="image/jpeg")
        resp.headers["Cache-Control"] = "private, max-age=604800"
        return resp

    @app.delete("/api/recipes/<int:rid>/photo")
    @login_required()
    def api_recipe_photo_del(rid):
        if one("SELECT id FROM recipes WHERE id=? AND owner_id=?", (rid, g.user["id"])):
            pth = recipe_photo_path(rid)
            if os.path.exists(pth):
                os.unlink(pth)
            db().execute("UPDATE recipes SET photo=0 WHERE id=?", (rid,))
            db().commit()
        return jsonify({"ok": True})

    @app.post("/api/recipes/<int:rid>/cheer")
    @login_required()
    def api_recipe_cheer(rid):
        r = one("SELECT * FROM recipes WHERE id=?", (rid,))
        if not r or not can_see_recipe(r):
            return err("Recipe not found.", 404)
        uid = g.user["id"]
        if one("SELECT 1 AS x FROM recipe_cheers WHERE recipe_id=? AND user_id=?", (rid, uid)):
            db().execute("DELETE FROM recipe_cheers WHERE recipe_id=? AND user_id=?", (rid, uid))
        else:
            db().execute("INSERT INTO recipe_cheers(recipe_id,user_id) VALUES(?,?)", (rid, uid))
        db().commit()
        return jsonify({"ok": True})

    @app.post("/api/recipes/<int:rid>/tips")
    @login_required()
    def api_recipe_tip(rid):
        r = one("SELECT * FROM recipes WHERE id=?", (rid,))
        if not r or not can_see_recipe(r):
            return err("Recipe not found.", 404)
        t = text(body().get("text"), 400)
        if not t:
            return err("Write a quick tip first.")
        db().execute("INSERT INTO recipe_tips(recipe_id,user_id,text,created_at) VALUES(?,?,?,?)",
                     (rid, g.user["id"], t, now()))
        db().commit()
        return jsonify({"ok": True})

    @app.post("/api/recipes/<int:rid>/log")
    @login_required()
    def api_recipe_log(rid):
        r = one("SELECT * FROM recipes WHERE id=?", (rid,))
        if not r or not can_see_recipe(r):
            return err("Recipe not found.", 404)
        b = body()
        meal = b.get("meal") if b.get("meal") in MEALS else None
        servings = num(b.get("servings"), 0.05, 50)
        if not (meal and servings):
            return err("Pick a meal and how much you ate.")
        add_diary(g.user["id"], valid_date(b.get("date")), meal, r["title"], "1 serving", servings,
                  r["calories"], r["protein"], r["carbs"], r["fat"], None, r["fiber"], r["sugar"], r["sodium"])
        return jsonify({"ok": True})

    # =====================================================================
    # Push alerts (rest timer finished)
    # =====================================================================
    @app.get("/api/push/key")
    @login_required()
    def api_push_key():
        return jsonify({"key": vapid["public"]})

    @app.post("/api/push/subscribe")
    @login_required()
    def api_push_subscribe():
        sub = body().get("subscription") or {}
        endpoint = sub.get("endpoint")
        if not endpoint or not str(endpoint).startswith("https://"):
            return err("That doesn't look like a valid subscription.")
        db().execute(
            "INSERT INTO push_subs(user_id,endpoint,sub_json) VALUES(?,?,?) "
            "ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, sub_json=excluded.sub_json",
            (g.user["id"], endpoint, json.dumps(sub)))
        db().commit()
        return jsonify({"ok": True})

    @app.post("/api/push/unsubscribe")
    @login_required()
    def api_push_unsubscribe():
        db().execute("DELETE FROM push_subs WHERE user_id=?", (g.user["id"],))
        db().commit()
        return jsonify({"ok": True})

    @app.post("/api/push/test")
    @login_required()
    def api_push_test():
        db().execute("DELETE FROM alerts WHERE user_id=?", (g.user["id"],))
        db().execute("INSERT INTO alerts(user_id,due_at,title,body,nudges_left) VALUES(?,?,?,?,0)",
                     (g.user["id"], now() + 3, "GymPulse test", "Alerts are working. Nice!"))
        db().commit()
        return jsonify({"ok": True})

    @app.post("/api/timer")
    @login_required()
    def api_timer_set():
        b = body()
        secs = int(num(b.get("seconds"), 3, 7200, 0))
        if not secs:
            return err("Bad time.")
        p = one("SELECT nudge, rest_note FROM profiles WHERE user_id=?", (g.user["id"],))
        db().execute("DELETE FROM alerts WHERE user_id=?", (g.user["id"],))
        db().execute("INSERT INTO alerts(user_id,due_at,title,body,nudges_left) VALUES(?,?,?,?,?)",
                     (g.user["id"], now() + secs + 1, text(b.get("title"), 80) or "Time's up!",
                      text(b.get("body"), 140) or "Your timer is done.", 2 if p and p["nudge"] else 0))
        note = b.get("start_note")
        if p and p["rest_note"] and isinstance(note, dict) and text(note.get("title"), 80):
            # nudges_left = -1 marks a "rest started" note: sent right away, never repeated
            db().execute("INSERT INTO alerts(user_id,due_at,title,body,nudges_left) VALUES(?,?,?,?,-1)",
                         (g.user["id"], now(), text(note.get("title"), 80), text(note.get("body"), 140)))
        db().commit()
        return jsonify({"ok": True})

    @app.delete("/api/timer")
    @login_required()
    def api_timer_cancel():
        if request.args.get("nudges_only") == "1":
            db().execute("DELETE FROM alerts WHERE user_id=? AND due_at<=?", (g.user["id"], now() + 1))
            # keep a rest that is still counting down; drop only already-due repeats
            db().execute("DELETE FROM alerts WHERE user_id=? AND title LIKE 'Still%'", (g.user["id"],))
        else:
            db().execute("DELETE FROM alerts WHERE user_id=?", (g.user["id"],))
        db().commit()
        return jsonify({"ok": True})

    def send_push(sub_json, title, body_text, start=False):
        from pywebpush import webpush
        webpush(subscription_info=json.loads(sub_json),
                data=json.dumps({"title": title, "body": body_text, "start": bool(start)}),
                vapid_private_key=vapid["path"],
                vapid_claims={"sub": os.environ.get("GYMPULSE_VAPID_SUBJECT", "mailto:gympulse@example.com")},
                ttl=120)

    app.send_push = send_push

    def process_alerts():
        conn = connect()
        try:
            due = [dict(r) for r in conn.execute("SELECT * FROM alerts WHERE due_at<=?", (now(),)).fetchall()]
            for a in due:
                conn.execute("DELETE FROM alerts WHERE id=?", (a["id"],))
                conn.commit()
                subs = [dict(r) for r in conn.execute("SELECT * FROM push_subs WHERE user_id=?", (a["user_id"],)).fetchall()]
                for s in subs:
                    try:
                        if a["nudges_left"] == -1:
                            app.send_push(s["sub_json"], a["title"], a["body"], start=True)
                        else:
                            app.send_push(s["sub_json"], a["title"], a["body"])
                    except Exception as exc:
                        code = getattr(getattr(exc, "response", None), "status_code", None)
                        if code in (404, 410):
                            conn.execute("DELETE FROM push_subs WHERE id=?", (s["id"],))
                            conn.commit()
                        else:
                            print("Push failed:", exc)
                if a["nudges_left"] > 0 and subs:
                    conn.execute("INSERT INTO alerts(user_id,due_at,title,body,nudges_left) VALUES(?,?,?,?,?)",
                                 (a["user_id"], now() + 30, "Still resting? Time's up!", a["body"], a["nudges_left"] - 1))
                    conn.commit()
        finally:
            conn.close()

    app.process_alerts = process_alerts

    # =====================================================================
    # Admin (add people, reset passwords, backups)
    # =====================================================================
    @app.get("/api/admin/users")
    @login_required(admin=True)
    def api_admin_users():
        return jsonify({"users": rows(
            "SELECT u.id, u.username, u.display_name, u.role, u.disabled, u.created_at, "
            "(SELECT MAX(s.date) FROM sessions s WHERE s.user_id=u.id AND s.ended_at IS NOT NULL) AS last_workout "
            "FROM users u ORDER BY u.username COLLATE NOCASE")})

    @app.post("/api/admin/users")
    @login_required(admin=True)
    def api_admin_create():
        b = body()
        role = "admin" if b.get("role") == "admin" else "user"
        uid, problem = make_user(text(b.get("username"), 24), b.get("password") or "", role)
        if problem:
            return err(problem)
        return api_admin_users()

    @app.put("/api/admin/users/<int:uid>")
    @login_required(admin=True)
    def api_admin_edit(uid):
        u = one("SELECT * FROM users WHERE id=?", (uid,))
        if not u:
            return err("Not found.", 404)
        b = body()
        admins = one("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND disabled=0")["c"]
        new_role = ("admin" if b.get("role") == "admin" else "user") if "role" in b else u["role"]
        new_disabled = int(bool(b["disabled"])) if "disabled" in b else u["disabled"]
        losing_admin = u["role"] == "admin" and not u["disabled"] and (new_role != "admin" or new_disabled)
        if losing_admin and admins <= 1:
            return err("There must always be at least one active admin.")
        if "password" in b and b["password"]:
            if len(b["password"]) < 8:
                return err("Passwords need at least 8 characters.")
            db().execute("UPDATE users SET pw_hash=? WHERE id=?", (generate_password_hash(b["password"]), uid))
        db().execute("UPDATE users SET role=?, disabled=? WHERE id=?", (new_role, new_disabled, uid))
        db().commit()
        return api_admin_users()

    @app.delete("/api/admin/users/<int:uid>")
    @login_required(admin=True)
    def api_admin_delete(uid):
        """Delete an account and everything in it: workouts, food, weigh-ins, photos, recipes."""
        u = one("SELECT * FROM users WHERE id=?", (uid,))
        if not u:
            return err("Not found.", 404)
        if uid == g.user["id"]:
            return err("You can't delete your own account.")
        if u["role"] == "admin" and not u["disabled"] and \
                one("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND disabled=0")["c"] <= 1:
            return err("There must always be at least one active admin.")
        rids = [r["id"] for r in rows("SELECT id FROM recipes WHERE owner_id=?", (uid,))]
        db().execute("UPDATE invites SET used_by=NULL WHERE used_by=?", (uid,))
        db().execute("UPDATE challenges SET winner_id=NULL WHERE winner_id=?", (uid,))
        db().execute("DELETE FROM users WHERE id=?", (uid,))   # everything else of theirs goes with it
        db().commit()
        # their photo files on disk
        shutil.rmtree(os.path.join(data_dir, "photos", str(uid)), ignore_errors=True)
        if getattr(h, "drop_avatar", None):
            h.drop_avatar(uid)
        for rid in rids:
            pth = os.path.join(data_dir, "recipe_photos", "%d.jpg" % rid)
            if os.path.exists(pth):
                os.unlink(pth)
        return api_admin_users()

    def make_backup(dest):
        src = connect()
        out = sqlite3.connect(dest)
        try:
            src.backup(out)
        finally:
            out.close()
            src.close()

    @app.get("/api/admin/backup")
    @login_required(admin=True)
    def api_admin_backup():
        tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".db")
        tmp.close()
        make_backup(tmp.name)
        name = "gympulse-backup-%s.db" % dt.date.today().strftime("%Y%m%d")
        resp = send_file(tmp.name, as_attachment=True, download_name=name)
        resp.call_on_close(lambda: os.path.exists(tmp.name) and os.unlink(tmp.name))
        return resp

    backup_dir = os.path.join(data_dir, "backups")

    def nightly_backup():
        os.makedirs(backup_dir, exist_ok=True)
        dest = os.path.join(backup_dir, "gympulse-%s.db" % dt.date.today().strftime("%Y%m%d"))
        if not os.path.exists(dest):
            make_backup(dest)
        for old in sorted(os.listdir(backup_dir))[:-7]:
            try:
                os.unlink(os.path.join(backup_dir, old))
            except OSError:
                pass

    app.nightly_backup = nightly_backup

    # ---- background workers ----
    tick = [0]
    periodic = []         # tasks modules want run every ~30 seconds

    def alert_loop():
        while True:
            try:
                process_alerts()
            except Exception as exc:
                print("Alert loop error:", exc)
            tick[0] += 1
            if tick[0] % 30 == 0:
                for fn in periodic:
                    try:
                        fn()
                    except Exception as exc:
                        print("Periodic task error:", exc)
            time.sleep(1)

    def backup_loop():
        while True:
            try:
                nightly_backup()
            except Exception as exc:
                print("Backup error:", exc)
            time.sleep(6 * 3600)

    h = SimpleNamespace(
        db=db, rows=rows, one=one, err=err, body=body, num=num, text=text, valid_date=valid_date,
        login_required=login_required, now=now, make_user=make_user, public_user=public_user,
        too_many=too_many, attempts=attempts, issue_token=issue_token, bearer_token=bearer_token,
        APP_VERSION=APP_VERSION, features=["workouts", "food", "friends", "recipes"],
        data_dir=data_dir, friend_ids=friend_ids, connect=connect, payload_extras=payload_extras,
        after_finish=after_finish, finish_session=finish_session, session_payload=session_payload,
        clean_plan=clean_plan, plan_names=plan_names, clean_exercise=clean_exercise,
        feed_extras=feed_extras, periodic=periodic, streak_for=streak_for, week_for=week_for,
        worked_dates=worked_dates, wipe_plans=wipe_plans, body_stats=body_stats, goals_for=goals_for, goals_on=goals_on, add_diary=add_diary, food_on=food_on)
    app.h = h
    for mod in MODULES:
        mod.register(app, h)

    if os.environ.get("GYMPULSE_NO_THREADS") != "1":
        threading.Thread(target=alert_loop, daemon=True).start()
        threading.Thread(target=backup_loop, daemon=True).start()

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
