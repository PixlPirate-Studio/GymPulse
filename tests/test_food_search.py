import gzip
import json
import os
import sys

os.environ["GYMPULSE_NO_THREADS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from test_app import app, client, setup_admin, add_user, H  # noqa: F401,E402
import food_search  # noqa: E402


def fake(source, name, cal, brand=""):
    return {"key": "%s:%s" % (source, name.replace(" ", "")), "source": source, "name": name, "brand": brand,
            "serving": "1 serving (50 g)", "calories": cal, "protein": 5, "carbs": 10, "fat": 2, "fiber": 1,
            "sugar": 3, "sodium": 100, "portions": [["100 g", 2.0]], "barcode": None}


def test_online_search_merges_sources_and_saves(app):
    c = client(app); setup_admin(c)
    calls = []

    def off(q, cfg):
        calls.append(("off", q)); return [fake("off", "Greek Yogurt", 90, "Chobani")]

    def fdc(q, cfg):
        return [fake("fdc", "Greek Yogurt", 95, "Chobani"), fake("fdc", "Plain Yogurt", 60)]

    def broken(q, cfg):
        raise RuntimeError("down")
    app.online_providers = {"off": off, "fdc": fdc, "fs": broken}
    r = c.get("/api/foods/online?q=yogurt").get_json()
    names = [(f["source"], f["name"]) for f in r["foods"]]
    assert ("fdc", "Plain Yogurt") in names and len(names) == 2        # same name+brand shown once
    assert r["sources"]["fs"] == "error" and r["sources"]["off"] == "ok" and r["demo_key"]

    key = next(f["key"] for f in r["foods"] if f["name"] == "Plain Yogurt")
    food = c.post("/api/foods/online/save", json={"key": key}, headers=H).get_json()["food"]
    assert food["calories"] == 60 and food["owner_id"] is None and json.loads(food["portions"]) == [["100 g", 2.0]]
    again = c.post("/api/foods/online/save", json={"key": key}, headers=H).get_json()["food"]
    assert again["id"] == food["id"]                                      # no duplicates
    assert c.post("/api/foods/online/save", json={"key": "off:nope"}, headers=H).status_code == 404
    # saved results show up in the normal search for everyone
    pat = add_user(c, "pat")
    assert any(f["id"] == food["id"] for f in pat.get("/api/foods/search?q=plain yogurt").get_json()["foods"])
    assert pat.get("/api/foods/online?q=a").get_json()["foods"] == []


def test_fatsecret_detail_used_on_save(app):
    c = client(app); setup_admin(c)
    app.online_providers = {"fs": lambda q, cfg: [fake("fs", "Big Burger", 500, "Burger Place")]}
    app.online_detail = {"fs": lambda fid, cfg: {"serving": "1 burger", "calories": 563, "fiber": 3,
                                                 "portions": [["1 small burger", 0.6]]}}
    key = c.get("/api/foods/online?q=burger").get_json()["foods"][0]["key"]
    food = c.post("/api/foods/online/save", json={"key": key}, headers=H).get_json()["food"]
    assert food["calories"] == 563 and food["serving"] == "1 burger" and food["fiber"] == 3


def test_admin_keys(app):
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    assert pat.get("/api/admin/food-sources").status_code == 403
    r = c.put("/api/admin/food-sources", json={"usda_key": "abc", "fatsecret_id": "id1", "fatsecret_secret": "s"}, headers=H).get_json()
    assert r["usda_key"] and r["fatsecret"]
    seen = {}
    app.online_providers = {"fdc": lambda q, cfg: seen.update(cfg) or []}
    c.get("/api/foods/online?q=apple")
    assert seen["usda_key"] == "abc"
    app.online_providers = {"fdc": lambda q, cfg: [1, 2], "fs": lambda q, cfg: (_ for _ in ()).throw(RuntimeError("HTTP Error 401"))}
    t = c.post("/api/admin/food-sources/test", json={}, headers=H).get_json()
    assert t["fdc"] == "2 results" and "key not accepted" in t["fs"]


def test_builtin_foods_import(app, tmp_path, monkeypatch):
    c = client(app); setup_admin(c)
    path = tmp_path / "usda.json.gz"
    with gzip.open(path, "wt") as fh:
        json.dump({"version": "t1", "foods": [["Bananas, raw", "1 medium (118 g)", 105, 1.3, 27, 0.4, 3.1, 14.4, 1,
                                               [["100 g", 0.8475]]]]}, fh)
    monkeypatch.setattr(food_search, "USDA_FILE_CANDIDATES", (str(path),))
    assert app.load_builtin_foods() == 1
    assert app.load_builtin_foods() == 0                                  # same version is skipped
    f = c.get("/api/foods/search?q=banana").get_json()["foods"][0]
    assert f["source"] == "usda" and f["serving"] == "1 medium (118 g)" and f["calories"] == 105


def test_parsers():
    p = food_search.off_parse({"product_name": "Bar", "brands": "Acme,Other", "serving_size": "40 g", "serving_quantity": 40,
                               "nutriments": {"energy-kcal_100g": 400, "proteins_100g": 20, "sodium_100g": 0.5}})
    assert p["calories"] == 160 and p["protein"] == 8 and p["sodium"] == 200 and p["brand"] == "Acme"
    f = food_search.fdc_parse({"description": "CHEERIOS", "dataType": "Branded", "brandOwner": "GENERAL MILLS",
                               "servingSize": 28, "servingSizeUnit": "g", "householdServingFullText": "1 cup",
                               "foodNutrients": [{"nutrientId": 1008, "value": 357, "unitName": "KCAL"},
                                                 {"nutrientId": 1003, "value": 12.5}]})
    assert f["name"] == "Cheerios" and f["brand"] == "General Mills" and f["serving"] == "1 cup (28 g)"
    assert f["calories"] == 100 and f["protein"] == 3.5
    m = food_search.DESC_RE.search("Per 1 burger - Calories: 563kcal | Fat: 33.00g | Carbs: 44.00g | Protein: 26.00g")
    assert m.group(1) == "1 burger" and m.group(2) == "563"


def test_label_parser_and_scan(app):
    import io
    import shutil
    import pytest
    got = food_search.parse_label("Nutrition Facts\nServing size 1 bar (40g)\nCalories\n190\nTotal Fat 79 9%\nSodium 95mg\n"
                                  "Total Carbohydrate 24g\nDietary Fiber 3g\nTotal Sugars 129\nIncludes 10g Added Sugars\nProtein 10g")
    assert got == {"serving": "1 bar (40g)", "calories": 190, "fat": 7, "sodium": 95, "carbs": 24, "fiber": 3, "sugar": 12, "protein": 10}
    c = client(app); setup_admin(c)
    assert c.post("/api/foods/label-scan", data={}, headers=H).status_code == 400
    if not shutil.which("tesseract"):
        pytest.skip("tesseract not installed")
    from PIL import Image, ImageDraw, ImageFont
    try:
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", 30)
    except OSError:
        pytest.skip("no font")
    img = Image.new("RGB", (700, 520), "white")
    d = ImageDraw.Draw(img)
    for i, line in enumerate(["Nutrition Facts", "Serving size 1 cup (240mL)", "Calories 120", "Total Fat 5g",
                              "Sodium 125mg", "Total Carbohydrate 12g", "Total Sugars 12g", "Protein 8g"]):
        d.text((20, 20 + i * 60), line, font=font, fill="black")
    buf = io.BytesIO(); img.save(buf, "JPEG")
    r = c.post("/api/foods/label-scan", data={"photo": (io.BytesIO(buf.getvalue()), "l.jpg")}, headers=H,
               content_type="multipart/form-data").get_json()["label"]
    assert r["calories"] == 120 and r["fat"] == 5 and r["protein"] == 8 and r["sodium"] == 125
    blank = io.BytesIO(); Image.new("RGB", (300, 300), "white").save(blank, "JPEG")
    assert c.post("/api/foods/label-scan", data={"photo": (io.BytesIO(blank.getvalue()), "b.jpg")}, headers=H,
                  content_type="multipart/form-data").status_code == 422


def test_fatsecret_errors_are_explained(monkeypatch):
    monkeypatch.setattr(food_search, "fs_token", lambda cfg: "tok")
    monkeypatch.setattr(food_search, "_get", lambda *a, **k: {"error": {"code": 21, "message": "Invalid IP address detected: '203.0.113.9'"}})
    import pytest
    with pytest.raises(food_search.FatSecretError, match="203.0.113.9"):
        food_search.fs_search("apple", {"fatsecret_id": "a", "fatsecret_secret": "b"})
    monkeypatch.setattr(food_search, "_get", lambda *a, **k: {"foods": {"food": {"food_id": "1", "food_name": "Apple",
                        "food_description": "Per 100g - Calories: 52kcal | Fat: 0.17g | Carbs: 13.81g | Protein: 0.26g"}}})
    r = food_search.fs_search("apple", {"fatsecret_id": "a", "fatsecret_secret": "b"})
    assert r[0]["serving"] == "100g" and r[0]["calories"] == 52


def test_off_falls_back_to_new_search(monkeypatch):
    def fake_get(url, **k):
        if "cgi/search.pl" in url:
            raise OSError("HTTP Error 503: Service Temporarily Unavailable")
        return {"hits": [{"code": "1", "product_name": "Apple Chips", "nutriments": {"energy-kcal_100g": 500}}]}
    monkeypatch.setattr(food_search, "_get", fake_get)
    assert food_search.off_search("apple", {})[0]["name"] == "Apple Chips"


def test_package_size_kept(app):
    c = client(app); setup_admin(c)
    f = food_search.off_parse({"product_name": "Riced Cauliflower", "serving_size": "1 cup", "serving_quantity": 85,
                               "quantity": "12 oz (340 g)", "nutriments": {"energy-kcal_100g": 25}})
    assert f["serving"] == "1 cup (85 g)" and f["package_g"] == 340
    f.update(key="off:1", source="off", barcode="1")
    app.online_providers = {"off": lambda q, cfg: [f]}
    k = c.get("/api/foods/online?q=riced").get_json()["foods"][0]["key"]
    food = c.post("/api/foods/online/save", json={"key": k}, headers=H).get_json()["food"]
    assert food["package_g"] == 340
    assert food_search.weight_g("16 OZ/453.6 G") == 453.6 and food_search.weight_g("8 fl oz") == 0


def test_servings_per_package(app):
    c = client(app); setup_admin(c)
    f = c.post("/api/foods", json={"name": "Riced cauliflower", "serving": "3/4 cup (76 g)", "calories": 15,
                                   "package_servings": 4.5}, headers=H).get_json()["food"]
    assert f["package_servings"] == 4.5
    r = c.put("/api/foods/%d/package" % f["id"], json={"servings": 5}, headers=H).get_json()["food"]
    assert r["package_servings"] == 5
    pat = add_user(c, "pat")
    assert pat.put("/api/foods/%d/package" % f["id"], json={"servings": 2}, headers=H).status_code == 404   # someone else's food
    assert c.put("/api/foods/%d/package" % f["id"], json={"servings": 0}, headers=H).status_code == 400


def test_fix_food(app):
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    app.online_providers = {"off": lambda q, cfg: [dict(fake("off", "Sweet Potatoes", 50), package_g=340)]}
    k = c.get("/api/foods/online?q=sweet").get_json()["foods"][0]["key"]
    food = c.post("/api/foods/online/save", json={"key": k}, headers=H).get_json()["food"]
    r = pat.put("/api/foods/%d" % food["id"], json={"name": "Sweet Potatoes", "serving": "1 cup (85 g)", "calories": 90,
                                                   "package_servings": 3}, headers=H).get_json()["food"]
    assert r["calories"] == 90 and r["package_servings"] == 3 and r["package_g"] is None
    # searching again gives everyone the fixed copy
    again = c.post("/api/foods/online/save", json={"key": k}, headers=H).get_json()["food"]
    assert again["calories"] == 90 and again["package_g"] is None and again["serving"] == "1 cup (85 g)"
    mine = pat.post("/api/foods", json={"name": "Mine", "calories": 10}, headers=H).get_json()["food"]
    assert c.put("/api/foods/%d" % mine["id"], json={"name": "x", "calories": 1}, headers=H).status_code == 404


def test_verified_foods(app):
    c = client(app); setup_admin(c)
    pat = add_user(c, "pat")
    c.post("/api/foods", json={"name": "Sweet potatoes plain", "calories": 80}, headers=H)
    v = pat.post("/api/foods", json={"name": "Sweet potatoes steamable", "calories": 90, "verified": True,
                                     "package_servings": 3}, headers=H).get_json()["food"]
    assert v["verified"] == 1 and v["owner_id"] is None                    # shared with everyone
    names = [f["name"] for f in c.get("/api/foods/search?q=sweet").get_json()["foods"]]
    assert names[0] == "Sweet potatoes steamable"                          # verified foods come first
    assert [f["id"] for f in c.get("/api/foods/search?scope=verified&q=").get_json()["foods"]] == [v["id"]]
    assert any(f["id"] == v["id"] for f in pat.get("/api/foods/search?scope=mine&q=").get_json()["foods"])
    # fixing by hand (no photo) clears the check
    r = c.put("/api/foods/%d" % v["id"], json={"name": "Sweet potatoes steamable", "calories": 95}, headers=H).get_json()["food"]
    assert r["verified"] == 0
    r = c.put("/api/foods/%d" % v["id"], json={"name": "Sweet potatoes steamable", "calories": 90, "verified": True}, headers=H).get_json()["food"]
    assert r["verified"] == 1
    assert pat.delete("/api/foods/%d" % v["id"], headers=H).status_code == 404   # admin re-verified it, so pat can't delete now
