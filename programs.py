"""
Ready-made beginner workouts. You pick a level and how long you have, and
GymPulse builds a well-rounded full-body workout (legs, chest, back, shoulders,
core) that fits the time. The result is saved as one of your own workouts, so
you can change it like any other.
"""

import guide
from flask import g, jsonify, request

SCHEMA = ""

LEVELS = [
    {"name": "Just starting", "desc": "Your very first weeks. Seated machines only, light weight, lots of rest.", "sets": 3, "rest": 75, "reps": "10-12", "plank": 20},
    {"name": "Getting comfortable", "desc": "You know the basics. A little heavier.", "sets": 3, "rest": 75, "reps": "10-12", "plank": 30},
    {"name": "Ready for more", "desc": "Steady for a few months. Heavier, shorter rests.", "sets": 3, "rest": 60, "reps": "8-12", "plank": 45},
]
LENGTHS = (20, 30, 45, 60)

# Most important first: legs, push, pull, then the rest. Level 0 is seated machines only: no floor work, planks,
# lunges or squats, so a first-ever visit is easy on the body and easy to learn.
SLOTS = {
    0: ["leg-press", "chest-press", "lat-pulldown", "seated-row", "shoulder-press", "leg-curl", "leg-extension", "triceps-pushdown", "calf-raise"],
    1: ["goblet-squat", "db-bench", "db-row", "plank", "rdl", "db-shoulder-press", "lat-pulldown", "lunge", "bicep-curl", "triceps-pushdown"],
    2: ["goblet-squat", "db-bench", "db-row", "plank", "rdl", "db-shoulder-press", "lat-pulldown", "lunge", "pushup", "bicep-curl"],
}
GROUP = {"leg-press": "Legs", "goblet-squat": "Legs", "lunge": "Legs", "rdl": "Legs", "glute-bridge": "Legs",
         "leg-curl": "Legs", "leg-extension": "Legs", "calf-raise": "Legs", "chest-press": "Chest", "db-bench": "Chest", "pushup": "Chest",
         "lat-pulldown": "Back", "seated-row": "Back", "db-row": "Back", "shoulder-press": "Shoulders",
         "db-shoulder-press": "Shoulders", "bicep-curl": "Arms", "triceps-pushdown": "Arms", "plank": "Core", "crunch": "Core"}
ORDER = ["Legs", "Chest", "Back", "Shoulders", "Arms", "Core"]


def row_for(slug):
    for r in guide.G:
        if r[0] == slug:
            return r
    raise KeyError(slug)


def make(level, minutes):
    lv = LEVELS[level]
    warm = 120 if minutes <= 20 else 300
    cool = 60 if minutes <= 20 else (120 if minutes <= 30 else 180)
    budget = minutes * 60
    nsets = min(lv["sets"], 2) if minutes <= 30 else lv["sets"]  # short visits: 2 sets each

    def cost(slug):
        if slug == "plank":
            return lv["plank"] + 45
        return nsets * (40 + lv["rest"]) + 60

    fin = 0 if minutes < 45 else (480 if minutes == 45 else 600)  # easy cardio finisher on longer visits
    used = warm + cool + fin
    picked = []
    for slug in SLOTS[level]:
        c = cost(slug)
        if len(picked) >= 4 and used + c > budget + 90:
            break  # always keep the first four: legs, push, pull, core
        picked.append(slug)
        used += c
    picked.sort(key=lambda s: ORDER.index(GROUP[s]))
    out = []

    def add(slug, **kw):
        r = row_for(slug)
        d = {"slug": slug, "name": r[1], "category": r[2], "kind": r[3], "sets_total": r[4], "reps": r[5], "seconds": r[6], "note": "", "muscles": r[8]}
        d.update(kw)
        out.append(d)

    add("treadmill", kind="timed", sets_total=0, seconds=warm, reps="", note="Easy pace. Just get warm.")
    for slug in picked:
        if slug == "plank":
            add(slug, kind="timed", sets_total=0, seconds=lv["plank"], reps="", note="Hold a straight line. Stop if it hurts.")
        else:
            add(slug, kind="sets", sets_total=nsets, reps=lv["reps"], seconds=lv["rest"])
    if fin:
        add("elliptical", kind="timed", sets_total=0, seconds=fin, reps="", note="Steady and easy. You should be able to talk.")
    add("stretch", kind="timed", sets_total=0, seconds=cool, reps="")
    return out, used, nsets


# Ready-made workouts built from Planet Fitness equipment. (slug, kind, sets, reps, seconds, note); None = guide defaults.
T = lambda slug, sets=None, reps=None, secs=None, note="", kind=None: (slug, kind, sets, reps, secs, note)
TEMPLATES = [
    {"key": "circuit", "name": "30-Minute Circuit", "desc": "Like the Planet Fitness 30-Minute Express Circuit: one set on a machine, then a minute and a half of stepping, all the way around. Great when you're short on time.",
     "items": [T("treadmill", None, None, 300, "Easy pace to warm up."), T("leg-press", 1, "12", 0, "Then go straight to the step."), T("step-up", None, None, 90, "Step up and down at a steady pace.", "timed"),
               T("chest-press", 1, "12", 0), T("step-up", None, None, 90, "", "timed"),
               T("lat-pulldown", 1, "12", 0), T("step-up", None, None, 90, "", "timed"),
               T("leg-curl", 1, "12", 0), T("step-up", None, None, 90, "", "timed"),
               T("shoulder-press", 1, "12", 0), T("step-up", None, None, 90, "", "timed"),
               T("seated-row", 1, "12", 0), T("step-up", None, None, 90, "", "timed"),
               T("leg-extension", 1, "12", 0), T("step-up", None, None, 90, "", "timed"),
               T("ab-crunch-machine", 1, "15", 0), T("stretch", None, None, 180)]},
    {"key": "lower", "name": "Leg Day (Machines)", "desc": "Thighs, glutes and calves, all on machines.",
     "items": [T("bike", None, None, 300, "Easy pace to warm up."), T("leg-press"), T("leg-curl"), T("leg-extension"), T("hip-abductor"),
               T("hip-adductor"), T("glute-kickback"), T("calf-machine"), T("stretch", None, None, 180)]},
    {"key": "upper", "name": "Upper Body (Machines)", "desc": "Chest, back, shoulders and arms on the machines.",
     "items": [T("rowing", None, None, 300, "Easy pace to warm up."), T("chest-press"), T("lat-pulldown"), T("seated-row"), T("shoulder-press"),
               T("pec-fly"), T("rear-delt-fly"), T("bicep-curl-machine"), T("triceps-extension-machine"), T("stretch", None, None, 180)]},
    {"key": "push", "name": "Push Day", "desc": "Chest, shoulders and the back of your arms.",
     "items": [T("elliptical", None, None, 300, "Easy pace to warm up."), T("chest-press"), T("incline-db-press"), T("shoulder-press"), T("cable-crossover"),
               T("lateral-raise-machine"), T("triceps-pushdown"), T("assisted-dip"), T("stretch", None, None, 180)]},
    {"key": "pull", "name": "Pull Day", "desc": "Back, rear shoulders and the front of your arms.",
     "items": [T("rowing", None, None, 300, "Easy pace to warm up."), T("lat-pulldown"), T("assisted-pullup"), T("seated-row"), T("face-pull"),
               T("rear-delt-fly"), T("cable-curl"), T("db-hammer-curl"), T("stretch", None, None, 180)]},
    {"key": "legs", "name": "Leg Day (Free Weights)", "desc": "Squats, lunges and hinges for stronger legs.",
     "items": [T("bike", None, None, 300, "Easy pace to warm up."), T("smith-squat"), T("rdl"), T("lunge"), T("step-up"), T("lying-leg-curl"),
               T("calf-machine"), T("stretch", None, None, 180)]},
    {"key": "core", "name": "Core & Cardio", "desc": "Abs and lower back, then steady cardio.",
     "items": [T("treadmill", None, None, 300, "Easy pace to warm up."), T("ab-crunch-machine"), T("rotary-torso"), T("captains-chair"),
               T("back-extension"), T("dead-bug"), T("side-plank"), T("plank"), T("arc-trainer", None, None, 900, "Steady pace."), T("stretch", None, None, 180)]},
    {"key": "cardio", "name": "Cardio Mix", "desc": "Three machines, about 35 minutes, easy on the joints.",
     "items": [T("treadmill", None, None, 300, "Easy pace to warm up."), T("incline-walk", None, None, 900), T("recumbent-bike", None, None, 600),
               T("stair-climber", None, None, 300), T("stretch", None, None, 180)]},
]


def template_items(t):
    out = []
    for slug, kind, sets, reps, secs, note in t["items"]:
        r = row_for(slug)
        k = kind or r[3]
        out.append({"slug": slug, "name": r[1], "category": r[2], "kind": k,
                    "sets_total": 0 if k == "timed" else (sets if sets is not None else r[4]),
                    "reps": "" if k == "timed" else (reps if reps is not None else r[5]),
                    "seconds": secs if secs is not None else r[6], "note": note, "muscles": r[8]})
    return out


def template_minutes(items):
    return int(round(sum(i["seconds"] if i["kind"] == "timed" else i["sets_total"] * (40 + i["seconds"]) + 45 for i in items) / 60.0))


def groups_of(items):
    seen = {GROUP[i["slug"]] for i in items if i["slug"] in GROUP}
    return [x for x in ORDER if x in seen]


def register(app, h):
    db, rows, one, err, body, num, text = h.db, h.rows, h.one, h.err, h.body, h.num, h.text
    login_required = h.login_required

    def parse(src):
        level = int(num(src.get("level"), 0, len(LEVELS) - 1, 0))
        minutes = int(num(src.get("minutes"), 10, 120, 30))
        minutes = min(LENGTHS, key=lambda m: abs(m - minutes))
        return level, minutes

    def preview(level, minutes):
        items, used, nsets = make(level, minutes)
        lv = LEVELS[level]
        return {"level": level, "level_name": lv["name"], "minutes": minutes, "est_min": int(round(used / 60.0)),
                "count": len(items), "sets": nsets, "rest": lv["rest"], "groups": groups_of(items), "exercises": items}

    @app.get("/api/programs/preview")
    @login_required()
    def api_programs_preview():
        level, minutes = parse(request.args)
        return jsonify(preview(level, minutes))

    @app.post("/api/programs/build")
    @login_required()
    def api_programs_build():
        uid = g.user["id"]
        level, minutes = parse(body())
        pv = preview(level, minutes)
        base = "%s · %d min" % (LEVELS[level]["name"], minutes)
        names = h.plan_names(uid)
        name, n = base, 2
        while name in names:
            name = "%s (%d)" % (base, n)
            n += 1
        db().execute("INSERT INTO plans(user_id,name) VALUES(?,?)", (uid, name))
        for pos, e in enumerate(pv["exercises"]):
            db().execute(
                "INSERT INTO routine(user_id,position,name,category,note,kind,sets_total,seconds,reps,plan) VALUES(?,?,?,?,?,?,?,?,?,?)",
                (uid, pos, e["name"], e["category"], e["note"], e["kind"], e["sets_total"], e["seconds"], e["reps"], name))
        db().commit()
        return jsonify(dict(pv, plan=name, plans=h.plan_names(uid)))

    @app.get("/api/programs/templates")
    @login_required()
    def api_templates():
        out = []
        for t in TEMPLATES:
            items = template_items(t)
            out.append({"key": t["key"], "name": t["name"], "desc": t["desc"], "minutes": template_minutes(items), "exercises": items})
        return jsonify({"templates": out})

    @app.post("/api/programs/template")
    @login_required()
    def api_template_add():
        """Save a ready-made workout as one of your own (you can change it afterwards)."""
        uid = g.user["id"]
        t = next((x for x in TEMPLATES if x["key"] == body().get("key")), None)
        if not t:
            return err("Not found.", 404)
        names = h.plan_names(uid)
        name, n = t["name"], 2
        while name in names:
            name = "%s (%d)" % (t["name"], n)
            n += 1
        db().execute("INSERT INTO plans(user_id,name) VALUES(?,?)", (uid, name))
        for pos, e in enumerate(template_items(t)):
            db().execute(
                "INSERT INTO routine(user_id,position,name,category,note,kind,sets_total,seconds,reps,plan) VALUES(?,?,?,?,?,?,?,?,?,?)",
                (uid, pos, e["name"], e["category"], e["note"], e["kind"], e["sets_total"], e["seconds"], e["reps"], name))
        db().commit()
        return jsonify({"plan": name, "plans": h.plan_names(uid)})

    h.features.append("programs")
