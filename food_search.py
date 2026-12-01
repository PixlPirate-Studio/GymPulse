"""
Food search like the big apps: a built-in list of everyday foods (USDA, works
offline), plus live searches of Open Food Facts, USDA FoodData Central
(2 million+ branded grocery foods) and FatSecret (restaurants and brands).

Open Food Facts needs no setup. USDA works out of the box with a shared demo key
(about 10 searches an hour); a free personal key raises that to 1,000 an hour.
FatSecret needs a free developer account. Keys are set by an admin in Settings
or with the environment variables GYMPULSE_USDA_KEY, FATSECRET_ID, FATSECRET_SECRET.
"""

import base64
import gzip
import json
import os
import re
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from flask import g, jsonify, request

SCHEMA = """
CREATE TABLE IF NOT EXISTS app_settings(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);
"""
MIGRATIONS = (("foods", "ext_id", "TEXT"), ("foods", "portions", "TEXT DEFAULT ''"), ("foods", "package_g", "REAL"), ("foods", "package_servings", "REAL"),
              ("foods", "verified", "INTEGER DEFAULT 0"), ("foods", "verified_by", "INTEGER"), ("foods", "verified_at", "INTEGER"))
NUTS = ("calories", "protein", "carbs", "fat", "fiber", "sugar", "sodium")
HERE = os.path.dirname(os.path.abspath(__file__))
UA = "GymPulse (self-hosted fitness tracker)"
USDA_FILE_CANDIDATES = (os.environ.get("GYMPULSE_USDA_FILE", ""), os.path.join(HERE, "data", "usda_sr.json.gz"))


def _get(url, headers=None, data=None, timeout=7):
    h = {"User-Agent": UA, "Accept": "application/json"}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def _n(v, hi=100000):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return 0.0
    return max(0.0, min(hi, v))


# ---------------------------------------------------------------- sizes
def weight_g(t):
    """Grams in text like "12 oz (340 g)", "340g", "1 lb", "16 OZ/453.6 G", "1.5 kg". 0 when there is no weight."""
    t = (t or "").lower()
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:g|gr|grams?)\b", t)
    if m:
        return float(m.group(1))
    m = re.search(r"(\d+(?:\.\d+)?)\s*kg\b", t)
    if m:
        return float(m.group(1)) * 1000
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:lb|lbs|pounds?)\b", t)
    if m:
        return float(m.group(1)) * 453.592
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:oz|ounces?)\b", t)
    if m and not re.search(r"fl\.?\s*oz", t):
        return float(m.group(1)) * 28.3495
    return 0.0


def with_grams(label, grams):
    """'1 cup' + 85 -> '1 cup (85 g)' so the app can offer ounces, pounds and whole packages."""
    label = (label or "").strip()
    if grams and not weight_g(label):
        return ("%s (%g g)" % (label or "1 serving", round(grams))).strip()[:60]
    return label[:60]


# ---------------------------------------------------------------- Open Food Facts
def off_package(p):
    q = _n(p.get("product_quantity"), 50000)
    if q and (p.get("product_quantity_unit") or "g").lower() in ("g", "ml"):
        return q
    return weight_g(p.get("quantity")) or None


def off_parse(p):
    n = p.get("nutriments") or {}
    kcal = n.get("energy-kcal_100g")
    if kcal is None and n.get("energy_100g") is not None:
        kcal = _n(n.get("energy_100g")) / 4.184
    name = (p.get("product_name_en") or p.get("product_name") or "").strip()
    if kcal is None or not name:
        return None
    grams = _n(p.get("serving_quantity"), 5000)
    k = grams / 100.0 if grams else 1.0
    serving = with_grams(p.get("serving_size"), grams) if grams else "100 g"
    f = {"name": name[:90], "brand": (p.get("brands") or "").split(",")[0].strip()[:60], "serving": serving or "100 g",
         "calories": round(_n(kcal) * k, 1), "protein": round(_n(n.get("proteins_100g")) * k, 1),
         "carbs": round(_n(n.get("carbohydrates_100g")) * k, 1), "fat": round(_n(n.get("fat_100g")) * k, 1),
         "fiber": round(_n(n.get("fiber_100g")) * k, 1), "sugar": round(_n(n.get("sugars_100g")) * k, 1),
         "sodium": round(_n(n.get("sodium_100g")) * 1000 * k), "portions": [], "package_g": off_package(p)}
    if grams:
        f["portions"] = [["100 g", round(100.0 / grams, 4)]]
    return f


OFF_FIELDS = "code,product_name,product_name_en,brands,nutriments,serving_size,serving_quantity,product_quantity,product_quantity_unit,quantity"


def off_rows(products):
    out = []
    for p in products:
        f = off_parse(p)
        if f and p.get("code"):
            f.update(key="off:" + str(p["code"]), source="off", barcode=str(p["code"]))
            out.append(f)
    return out


def off_search(q, cfg):
    """Open Food Facts' old search is busy and limited to about 10 searches a minute,
    so when it says no we ask their newer search server instead."""
    try:
        return off_search_v1(q)
    except Exception:
        data = _get("https://search.openfoodfacts.org/search?" + urllib.parse.urlencode(
            {"q": q, "page_size": 20, "langs": "en", "fields": OFF_FIELDS}), timeout=8)
        return off_rows(data.get("hits") or data.get("products") or [])


def off_search_v1(q):
    url = ("https://world.openfoodfacts.org/cgi/search.pl?" + urllib.parse.urlencode({
        "search_terms": q, "search_simple": 1, "action": "process", "json": 1, "page_size": 20, "sort_by": "unique_scans_n",
        "fields": OFF_FIELDS,
        "tagtype_0": "countries", "tag_contains_0": "contains", "tag_0": "united-states"}))
    return off_rows(_get(url, timeout=6).get("products", []))


# ---------------------------------------------------------------- USDA FoodData Central
FDC_IDS = {"calories": (1008, 208), "protein": (1003, 203), "carbs": (1005, 205), "fat": (1004, 204),
           "fiber": (1079, 291), "sugar": (2000, 269), "sodium": (1093, 307)}


def fdc_parse(f):
    vals = {}
    for x in f.get("foodNutrients", []):
        nid = x.get("nutrientId") or x.get("nutrient", {}).get("id")
        num = str(x.get("nutrientNumber") or x.get("nutrient", {}).get("number") or "")
        for k, (i, nn) in FDC_IDS.items():
            if nid == i or num == str(nn):
                if k == "calories" and (x.get("unitName") or "").upper() == "KJ":
                    continue
                vals[k] = _n(x.get("value", x.get("amount")))
    if "calories" not in vals:
        return None
    dt = f.get("dataType", "")
    portions, base_label, base_g = [], "100 g", 100.0
    if dt == "Branded" and f.get("servingSize") and (f.get("servingSizeUnit") or "").lower() in ("g", "ml", "grm", "mlt"):
        base_g = _n(f["servingSize"], 5000) or 100.0
        hh = (f.get("householdServingFullText") or "").strip()
        unit = "ml" if (f.get("servingSizeUnit") or "").lower() in ("ml", "mlt") else "g"
        base_label = ("%s (%g %s)" % (hh, base_g, unit) if hh else "%g %s" % (base_g, unit))[:60]
        portions = [["100 " + unit, round(100.0 / base_g, 4)]]
    elif f.get("foodMeasures"):
        ms = [m for m in f["foodMeasures"] if _n(m.get("gramWeight")) > 0 and m.get("disseminationText") and
              "quantity not specified" not in m.get("disseminationText", "").lower()]
        if ms:
            base_g = _n(ms[0]["gramWeight"])
            base_label = ("%s (%g g)" % (ms[0]["disseminationText"], round(base_g)))[:60]
            portions = [["%s (%g g)" % (m["disseminationText"][:40], round(_n(m["gramWeight"]))), round(_n(m["gramWeight"]) / base_g, 4)]
                        for m in ms[:6]]
            portions.append(["100 g", round(100.0 / base_g, 4)])
    k = base_g / 100.0
    name = (f.get("description") or "").strip()
    brand = (f.get("brandName") or f.get("brandOwner") or "").strip()
    if name.isupper():
        name = name.title()
    out = {"name": name[:90], "brand": brand.title()[:60] if brand.isupper() else brand[:60], "serving": base_label,
           "portions": portions, "package_g": weight_g(f.get("packageWeight")) or None}
    for key in NUTS:
        out[key] = round(vals.get(key, 0) * k, 1) if key != "sodium" else round(vals.get(key, 0) * k)
    return out


def fdc_search(q, cfg):
    key = cfg.get("usda_key") or "DEMO_KEY"
    body = json.dumps({"query": q, "pageSize": 25,
                       "dataType": ["Branded", "Survey (FNDDS)", "Foundation"]}).encode("utf-8")
    data = _get("https://api.nal.usda.gov/fdc/v1/foods/search?api_key=" + urllib.parse.quote(key),
                headers={"Content-Type": "application/json"}, data=body, timeout=8)
    out = []
    for f in data.get("foods", []):
        p = fdc_parse(f)
        if p and f.get("fdcId"):
            p.update(key="fdc:%s" % f["fdcId"], source="fdc", barcode=str(f.get("gtinUpc") or "") or None)
            out.append(p)
    return out


# ---------------------------------------------------------------- FatSecret
_FS = {"token": None, "exp": 0, "id": None}
_FS_LOCK = threading.Lock()


def fs_token(cfg):
    with _FS_LOCK:
        if _FS["token"] and _FS["exp"] > time.time() + 60 and _FS["id"] == cfg.get("fatsecret_id"):
            return _FS["token"]
        auth = base64.b64encode(("%s:%s" % (cfg["fatsecret_id"], cfg["fatsecret_secret"])).encode()).decode()
        data = _get("https://oauth.fatsecret.com/connect/token", headers={
            "Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"},
            data=b"grant_type=client_credentials&scope=basic", timeout=8)
        _FS.update(token=data["access_token"], exp=time.time() + int(data.get("expires_in", 3600)), id=cfg.get("fatsecret_id"))
        return _FS["token"]


class FatSecretError(Exception):
    pass


def fs_check(data):
    e = data.get("error") if isinstance(data, dict) else None
    if e:
        msg = e.get("message", "") if isinstance(e, dict) else str(e)
        code = str(e.get("code", "")) if isinstance(e, dict) else ""
        if code == "21" or "ip address" in msg.lower():
            ip = re.search(r"(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:]{6,})", msg, re.I)
            raise FatSecretError("needs your server's address allowed" + (": " + ip.group(1) if ip else ""))
        if code in ("2", "3", "4", "5", "6", "7", "8", "9", "13", "14"):
            raise FatSecretError("key not accepted")
        raise FatSecretError(msg[:80] or "error " + code)
    return data


DESC_RE = re.compile(r"Per (.+?) - Calories: ([\d.]+)kcal \| Fat: ([\d.]+)g \| Carbs: ([\d.]+)g \| Protein: ([\d.]+)g", re.I)


def fs_search(q, cfg):
    if not (cfg.get("fatsecret_id") and cfg.get("fatsecret_secret")):
        return []
    tok = fs_token(cfg)
    data = _get("https://platform.fatsecret.com/rest/foods/search/v1?" + urllib.parse.urlencode(
        {"search_expression": q, "format": "json", "max_results": 25}), headers={"Authorization": "Bearer " + tok})
    fs_check(data)
    if not isinstance(data, dict) or "foods" not in data:
        raise FatSecretError("unexpected reply: " + json.dumps(data)[:80])
    items = (data.get("foods") or {}).get("food") or []
    if isinstance(items, dict):
        items = [items]
    out = []
    for f in items:
        d = f.get("food_description") or ""
        m = DESC_RE.search(d)
        if m:
            serving, cal, fat, carbs, pro = m.groups()
        else:     # same numbers, looser match in case the wording shifts
            got = {k: re.search(k + r"\s*:\s*([\d.]+)", d, re.I) for k in ("Calories", "Fat", "Carbs", "Protein")}
            sv = re.search(r"Per\s+(.+?)\s+-", d)
            if not got["Calories"]:
                continue
            serving = sv.group(1) if sv else "1 serving"
            cal, fat, carbs, pro = [(got[k].group(1) if got[k] else 0) for k in ("Calories", "Fat", "Carbs", "Protein")]
        out.append({"key": "fs:%s" % f["food_id"], "source": "fs", "name": f.get("food_name", "")[:90],
                    "brand": (f.get("brand_name") or "")[:60], "serving": serving[:60],
                    "calories": _n(cal), "fat": _n(fat), "carbs": _n(carbs), "protein": _n(pro),
                    "fiber": 0, "sugar": 0, "sodium": 0, "portions": [], "barcode": None})
    return out


def fs_detail(fid, cfg):
    """Full nutrients and every serving size for one FatSecret food."""
    tok = fs_token(cfg)
    data = _get("https://platform.fatsecret.com/rest/food/v4?" + urllib.parse.urlencode(
        {"food_id": fid, "format": "json"}), headers={"Authorization": "Bearer " + tok})
    fs_check(data)
    food = data.get("food") or {}
    sv = (food.get("servings") or {}).get("serving") or []
    if isinstance(sv, dict):
        sv = [sv]
    if not sv:
        return None
    base = next((s for s in sv if str(s.get("is_default")) == "1"), sv[0])

    def cal(s):
        return _n(s.get("calories")) or 0.0001

    def lab(s, n=60):
        g = _n(s.get("metric_serving_amount")) if (s.get("metric_serving_unit") or "g").lower() == "g" else 0
        return with_grams(s.get("serving_description") or "1 serving", g)[:n]
    out = {"name": food.get("food_name", "")[:90], "brand": (food.get("brand_name") or "")[:60],
           "serving": lab(base),
           "calories": _n(base.get("calories")), "protein": _n(base.get("protein")), "carbs": _n(base.get("carbohydrate")),
           "fat": _n(base.get("fat")), "fiber": _n(base.get("fiber")), "sugar": _n(base.get("sugar")),
           "sodium": round(_n(base.get("sodium"))),
           "portions": [[lab(s, 50), round(cal(s) / cal(base), 4)]
                        for s in sv[:8] if s is not base and s.get("serving_description")]}
    return out


def register(app, h):
    db, rows, one, err, body, text = h.db, h.rows, h.one, h.err, h.body, h.text
    login_required, now = h.login_required, h.now

    # ---------- settings ----------
    def settings():
        s = {r["key"]: r["value"] for r in rows("SELECT key, value FROM app_settings")}
        for k, env in (("usda_key", "GYMPULSE_USDA_KEY"), ("fatsecret_id", "FATSECRET_ID"), ("fatsecret_secret", "FATSECRET_SECRET")):
            if not s.get(k) and os.environ.get(env):
                s[k] = os.environ[env]
        return s

    app.online_providers = {"off": off_search, "fdc": fdc_search, "fs": fs_search}
    app.online_detail = {"fs": fs_detail}
    cache, recent = {}, {}
    app.online_recent = recent

    # ---------- built-in everyday foods ----------
    def load_builtin():
        path = next((p for p in USDA_FILE_CANDIDATES if p and os.path.exists(p)), None)
        if not path:
            return 0
        try:
            with gzip.open(path, "rt", encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError):
            return 0
        conn = h.connect()
        try:
            conn.execute("CREATE INDEX IF NOT EXISTS idx_foods_ext ON foods(ext_id)")
            have = conn.execute("SELECT value FROM app_settings WHERE key='builtin_foods'").fetchone()
            if have and have[0] == data.get("version"):
                return 0
            conn.execute("DELETE FROM foods WHERE source='usda' AND owner_id IS NULL")
            conn.executemany(
                "INSERT INTO foods(owner_id,name,brand,serving,calories,protein,carbs,fat,fiber,sugar,sodium,source,portions) "
                "VALUES(NULL,?,'',?,?,?,?,?,?,?,?,'usda',?)",
                [(f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], f[8], json.dumps(f[9])) for f in data["foods"]])
            conn.execute("INSERT OR REPLACE INTO app_settings(key,value) VALUES('builtin_foods',?)", (data.get("version", ""),))
            conn.commit()
            return len(data["foods"])
        finally:
            conn.close()

    app.load_builtin_foods = load_builtin
    if not os.environ.get("GYMPULSE_NO_BUILTIN_FOODS"):
        try:
            load_builtin()
        except Exception as e:     # never stop the app from starting
            app.logger.warning("Built-in foods not loaded: %s", e)

    # ---------- live search ----------
    pool = ThreadPoolExecutor(max_workers=6)

    @app.get("/api/foods/online")
    @login_required()
    def api_foods_online():
        """Search the internet food databases at once. Results can be added with /api/foods/online/save."""
        q = text(request.args.get("q"), 60)
        if len(q) < 2:
            return jsonify({"foods": [], "sources": {}})
        cfg = settings()
        qk = q.lower().strip()
        hit = recent.get(qk)
        if hit and hit[0] > time.time() - 900:
            return jsonify(hit[1])
        futs = {name: pool.submit(fn, q, cfg) for name, fn in app.online_providers.items()}
        found, status = [], {}
        for name, fut in futs.items():
            try:
                res = fut.result(timeout=9)
                status[name] = "ok" if res or name != "fs" or cfg.get("fatsecret_id") else "off"
                found.append(res)
            except Exception as e:
                status[name] = "error"
                app.logger.info("Food search %s failed: %s", name, e)
                found.append([])
        # interleave so every source shows near the top; drop near-duplicates by name+brand
        seen, merged = set(), []
        for i in range(max([len(x) for x in found] + [0])):
            for lst in (found[2] if len(found) > 2 else [], found[1] if len(found) > 1 else [], found[0]):
                if i < len(lst):
                    f = lst[i]
                    sig = (f["name"].lower(), (f.get("brand") or "").lower())
                    if sig in seen:
                        continue
                    seen.add(sig)
                    cache[f["key"]] = (time.time(), f)
                    merged.append(f)
        if len(cache) > 3000:
            for k, _ in sorted(cache.items(), key=lambda kv: kv[1][0])[:1500]:
                cache.pop(k, None)
        res = {"foods": merged[:50], "sources": status,
               "demo_key": not cfg.get("usda_key"), "fatsecret": bool(cfg.get("fatsecret_id"))}
        if "error" not in status.values():
            recent[qk] = (time.time(), res)
            if len(recent) > 300:
                for k, _ in sorted(recent.items(), key=lambda kv: kv[1][0])[:150]:
                    recent.pop(k, None)
        return jsonify(res)

    @app.post("/api/foods/online/save")
    @login_required()
    def api_foods_online_save():
        """Keep an internet result in the shared food list so it can be logged (and found again offline)."""
        key = text(body().get("key"), 80)
        hit = cache.get(key)
        if not hit:
            return err("That result expired. Search again.", 404)
        f = dict(hit[1])
        old = one("SELECT * FROM foods WHERE ext_id=?", (key,))
        if old:
            if f.get("package_g") and not old.get("package_g") and not old.get("package_servings"):
                db().execute("UPDATE foods SET package_g=?, serving=? WHERE id=?", (f["package_g"], f["serving"], old["id"]))
                db().commit()
                old = one("SELECT * FROM foods WHERE id=?", (old["id"],))
            return jsonify({"food": old})
        src = key.split(":", 1)[0]
        if src in app.online_detail:
            try:
                more = app.online_detail[src](key.split(":", 1)[1], settings())
                if more:
                    f.update(more)
            except Exception as e:
                app.logger.info("Food detail %s failed: %s", key, e)
        cur = db().execute(
            "INSERT INTO foods(owner_id,name,brand,serving,calories,protein,carbs,fat,fiber,sugar,sodium,source,barcode,ext_id,portions,package_g) "
            "VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (f["name"], f.get("brand", ""), f["serving"], f["calories"], f["protein"], f["carbs"], f["fat"],
             f.get("fiber", 0), f.get("sugar", 0), f.get("sodium", 0), f["source"], f.get("barcode"), key,
             json.dumps(f.get("portions") or []), f.get("package_g")))
        db().commit()
        return jsonify({"food": one("SELECT * FROM foods WHERE id=?", (cur.lastrowid,))})

    # ---------- admin: keys ----------
    @app.get("/api/admin/food-sources")
    @login_required(admin=True)
    def api_food_sources():
        s = settings()
        return jsonify({"usda_key": bool(s.get("usda_key")), "fatsecret": bool(s.get("fatsecret_id") and s.get("fatsecret_secret")),
                        "builtin": one("SELECT COUNT(*) AS n FROM foods WHERE source='usda'")["n"]})

    @app.put("/api/admin/food-sources")
    @login_required(admin=True)
    def api_food_sources_set():
        b = body()
        for k in ("usda_key", "fatsecret_id", "fatsecret_secret"):
            if k in b:
                v = text(b.get(k), 200).strip()
                db().execute("INSERT OR REPLACE INTO app_settings(key,value) VALUES(?,?)", (k, v))
        db().commit()
        _FS.update(token=None, exp=0)
        recent.clear()
        return api_food_sources()

    @app.post("/api/admin/food-sources/test")
    @login_required(admin=True)
    def api_food_sources_test():
        """Try one search on each source and report what worked."""
        cfg, out = settings(), {}
        for name, fn in app.online_providers.items():
            if name == "fs" and not cfg.get("fatsecret_id"):
                out[name] = "not set up"
                continue
            try:
                out[name] = "%d results" % len(fn("apple", cfg))
            except FatSecretError as e:
                out[name] = "error: " + str(e)
            except Exception as e:
                msg = str(e)
                out[name] = "error: " + ("busy right now (normal for Open Food Facts), try again in a minute"
                                         if "503" in msg or "timed out" in msg else
                                         "key not accepted" if "403" in msg or "401" in msg or "invalid_client" in msg
                                         else "too many searches, try later" if "429" in msg else msg[:80])
        return jsonify(out)

    @app.put("/api/foods/<int:fid>")
    @login_required()
    def api_food_fix(fid):
        """Correct a food's numbers from the package. Shared foods are fixed for everyone on this server."""
        f = one("SELECT * FROM foods WHERE id=?", (fid,))
        if not f or (f["owner_id"] is not None and f["owner_id"] != g.user["id"]):
            return err("Not found.", 404)
        b, num = body(), h.num
        name, cal = text(b.get("name"), 90), num(b.get("calories"), 0, 5000, None)
        if not name or cal is None:
            return err("Please enter a name and the calories.")
        vals = (name, text(b.get("serving"), 60) or "1 serving", cal, num(b.get("protein"), 0, 500, 0),
                num(b.get("carbs"), 0, 800, 0), num(b.get("fat"), 0, 500, 0), num(b.get("fiber"), 0, 300, 0),
                num(b.get("sugar"), 0, 800, 0), num(b.get("sodium"), 0, 20000, 0),
                num(b.get("package_servings"), 0.1, 500, None))
        ok = bool(b.get("verified"))    # true when the numbers came from a photo of the package label
        db().execute("UPDATE foods SET name=?, serving=?, calories=?, protein=?, carbs=?, fat=?, fiber=?, sugar=?, sodium=?, "
                     "package_servings=?, package_g=NULL, portions='', verified=?, verified_by=?, verified_at=? WHERE id=?",
                     vals + (1 if ok else 0, g.user["id"] if ok else None, h.now() if ok else None, fid))
        db().commit()
        return jsonify({"food": one("SELECT * FROM foods WHERE id=?", (fid,))})

    @app.put("/api/foods/<int:fid>/package")
    @login_required()
    def api_food_package(fid):
        """Remember how many servings are in one package, so "whole package" is one tap next time."""
        f = one("SELECT * FROM foods WHERE id=?", (fid,))
        if not f or (f["owner_id"] is not None and f["owner_id"] != g.user["id"]):
            return err("Not found.", 404)
        n = h.num(body().get("servings"), 0.1, 500, None)
        if not n:
            return err("Type how many servings are in the package.")
        db().execute("UPDATE foods SET package_servings=? WHERE id=?", (round(n, 2), fid))
        db().commit()
        return jsonify({"food": one("SELECT * FROM foods WHERE id=?", (fid,))})

    @app.post("/api/foods/label-scan")
    @login_required()
    def api_label_scan():
        """Read the numbers from a photo of a Nutrition Facts label. Nothing is saved; the app fills a form to check."""
        f = request.files.get("photo")
        if not f:
            return err("Choose a photo of the label.")
        try:
            got = read_label_image(f.read())
        except RuntimeError:
            return err("Label reading isn't installed on this server yet. Update GymPulse, then try again.", 503)
        except Exception:
            return err("Could not open that photo. Try another one.")
        if "calories" not in got and len(got) < 2:
            return err("Couldn't read a Nutrition Facts label in that photo. Get the whole panel in, flat and sharp, and try again.", 422)
        return jsonify({"label": got})

    h.features.extend(["online_food_search", "builtin_foods", "label_scan"])


# ---------------------------------------------------------------- reading a nutrition label photo
LABEL_NUM = r"[:\s]*([0-9OoIl|]+(?:[.,][0-9]+)?)\s*"


def _num(s):
    s = s.replace("O", "0").replace("o", "0").replace("I", "1").replace("l", "1").replace("|", "1").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def _grams(txt, label, unit="g", hi=300):
    """Find '<label> 12g'. OCR often reads 'g' as '9', so '129' with no unit becomes 12."""
    m = re.search("(?:" + label + ")" + LABEL_NUM + r"(mg|m9|g|9)?(?![0-9%])", txt, re.I)
    if not m:
        return None
    raw, u = m.group(1), (m.group(2) or "").lower()
    if u == "9" or (not u and unit == "g" and len(raw) > 1 and raw.endswith("9") and "." not in raw):
        raw = raw if u == "9" else raw[:-1]      # the trailing 9 was really the letter g
    v = _num(raw)
    return v if v is not None and v <= (hi if unit == "g" else 20000) else None


def parse_label(txt):
    """Pull the numbers off a US-style Nutrition Facts panel. Anything not found is left out."""
    t = re.sub(r"[ \t]+", " ", txt)
    out = {}
    m = re.search(r"(?:about\s*)?([0-9.]+)\s*servings?\s*per\s*(?:container|package|bag|box)", t, re.I)
    if m and _num(m.group(1)) and _num(m.group(1)) <= 500:
        out["servings_per"] = _num(m.group(1))
    m = re.search(r"serving size\s*:?\s*([^\n]{1,50})", t, re.I)
    if m:
        out["serving"] = m.group(1).strip(" .:")
    m = re.search(r"calories(?!\s*from)[^0-9\n]{0,25}\n?\s*[^0-9\n]{0,10}([0-9OoIl]{1,4})\b", t, re.I)
    if m and _num(m.group(1)) is not None and _num(m.group(1)) <= 3000:
        out["calories"] = _num(m.group(1))
    for key, lab, unit in (("fat", r"total\s*fat", "g"), ("carbs", r"(?:total\s*)?carbo?hydrates?\.?|total\s*carb\.?", "g"),
                           ("protein", r"protein", "g"), ("fiber", r"(?:dietary\s*)?fib(?:er|re)", "g"),
                           ("sugar", r"(?<!added )(?<!added)(?:total\s*)?sugars?", "g"), ("sodium", r"sodium", "mg")):
        v = _grams(t, lab, unit)
        if v is not None:
            out[key] = v
    return out


def read_label_image(raw):
    import subprocess
    import tempfile
    from PIL import Image, ImageOps, ImageFilter
    base = ImageOps.exif_transpose(Image.open(__import__("io").BytesIO(raw))).convert("L")
    if base.width > 2400:
        base = base.resize((2400, int(base.height * 2400 / base.width)))
    big = base if base.width >= 1400 else base.resize((1600, int(base.height * 1600 / base.width)))
    variants = (base, ImageOps.autocontrast(big, cutoff=1).filter(ImageFilter.SHARPEN))
    best = {}
    with tempfile.TemporaryDirectory() as tmpd:
        for i, img in enumerate(variants):
            path = os.path.join(tmpd, "%d.png" % i)
            img.save(path)
            for psm in ("6", "4"):
                try:
                    txt = subprocess.run(["tesseract", path, "stdout", "--psm", psm, "-l", "eng"],
                                         capture_output=True, text=True, timeout=40).stdout
                except (OSError, subprocess.TimeoutExpired):
                    raise RuntimeError("no-ocr")
                got = parse_label(txt)
                if len(got) > len(best):
                    best = got
                if len(best) >= 9:
                    return best
    return best
