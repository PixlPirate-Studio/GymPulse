import io
import os
import sys

os.environ["GYMPULSE_NO_THREADS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from test_app import app, client, setup_admin, add_user, H  # noqa: F401,E402


def jpeg():
    from PIL import Image
    b = io.BytesIO()
    Image.new("RGB", (40, 30), (90, 40, 120)).save(b, "JPEG")
    b.seek(0)
    return b


def test_extra_nutrients_and_edit_entry(app):
    c = client(app); setup_admin(c)
    f = c.post("/api/foods", json={"name": "Oats", "serving": "1/2 cup", "calories": 150, "protein": 5, "carbs": 27,
                                   "fat": 3, "fiber": 4, "sugar": 1, "sodium": 0}, headers=H).get_json()["food"]
    c.post("/api/diary", json={"food_id": f["id"], "meal": "breakfast", "servings": 2, "date": "2026-05-01"}, headers=H)
    d = c.get("/api/diary?date=2026-05-01").get_json()
    assert d["totals"]["fiber"] == 8 and d["totals"]["calories"] == 300
    assert d["goals"]["sodium"] == 2300 and d["goals"]["fiber"] > 0
    eid = d["entries"][0]["id"]
    e = c.put("/api/diary/%d" % eid, json={"servings": 1, "meal": "lunch"}, headers=H).get_json()["entry"]
    assert e["calories"] == 150 and e["fiber"] == 4 and e["meal"] == "lunch"
    other = add_user(c, "pat")
    assert other.put("/api/diary/%d" % eid, json={"servings": 3}, headers=H).status_code == 404


def test_recipe_from_ingredients_and_photo(app):
    c = client(app); setup_admin(c)
    items = [{"name": "Chicken breast", "serving": "4 oz", "servings": 2, "calories": 120, "protein": 26, "fat": 1.5},
             {"name": "Rice", "serving": "1 cup", "servings": 2, "calories": 200, "carbs": 44, "fiber": 1}]
    rid = c.post("/api/recipes", json={"title": "Chicken & rice", "servings": 2, "prep_minutes": 10, "cook_minutes": 20,
                                       "description": "Easy", "items": items, "ingredients": "Salt", "steps": "Cook"}, headers=H).get_json()["id"]
    r = c.get("/api/recipes/%d" % rid).get_json()["recipe"]
    assert r["calories"] == 320 and r["protein"] == 26 and r["minutes"] == 30 and len(r["items"]) == 2
    assert c.get("/api/recipes/%d/photo" % rid).status_code == 404
    up = c.post("/api/recipes/%d/photo" % rid, data={"photo": (jpeg(), "a.jpg")}, headers=H, content_type="multipart/form-data")
    assert up.status_code == 200
    assert c.get("/api/recipes/%d/photo" % rid).status_code == 200
    g = c.post("/api/recipes/%d/grocery" % rid, headers=H).get_json()
    assert {"Chicken breast", "Rice", "Salt"} <= {i["text"] for i in g["items"]}
    c.post("/api/recipes/%d/log" % rid, json={"meal": "dinner", "servings": 1, "date": "2026-05-02"}, headers=H)
    assert c.get("/api/diary?date=2026-05-02").get_json()["totals"]["fiber"] == 1
    stranger = add_user(c, "lee")
    assert stranger.get("/api/recipes/%d/photo" % rid).status_code == 404
    assert stranger.post("/api/recipes/%d/photo" % rid, data={"photo": (jpeg(), "a.jpg")}, headers=H, content_type="multipart/form-data").status_code == 404


def test_progress_photo_details(app):
    c = client(app); setup_admin(c)
    r = c.post("/api/photos", data={"photo": (jpeg(), "p.jpg"), "date": "2026-04-01", "time": "07:30", "weight_lb": "210.5",
                                    "label": "Front", "note": "Week 1"}, headers=H, content_type="multipart/form-data").get_json()
    p = c.get("/api/photos").get_json()["photos"][0]
    assert p["id"] == r["id"] and p["time"] == "07:30" and p["weight_lb"] == 210.5 and p["label"] == "Front" and p["note"] == "Week 1"
    ps = c.put("/api/photos/%d" % p["id"], json={"date": "2026-04-02", "time": "bad", "label": "Nope", "note": "x"}, headers=H).get_json()["photos"]
    assert ps[0]["date"] == "2026-04-02" and ps[0]["time"] == "" and ps[0]["label"] == ""
