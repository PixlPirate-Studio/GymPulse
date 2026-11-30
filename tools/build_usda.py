#!/usr/bin/env python3
"""
Build GymPulse's built-in food list from the USDA "SR Legacy" database
(about 7,800 everyday foods, public domain). Runs while the Docker image is built.

    python build_usda.py <zip file or URL> <output .json.gz>

Each food gets its most common household serving (like "1 medium" or "1 cup")
as the default, with the other servings kept so you can switch between them.
"""
import csv
import gzip
import io
import json
import re
import sys
import urllib.request
import zipfile

ENERGY, PROTEIN, FAT, CARBS, FIBER, SUGAR, SODIUM = "1008", "1003", "1004", "1005", "1079", "2000", "1093"
ORDER = (ENERGY, PROTEIN, CARBS, FAT, FIBER, SUGAR, SODIUM)


def open_zip(src):
    if src.startswith("http"):
        req = urllib.request.Request(src, headers={"User-Agent": "GymPulse-build"})
        with urllib.request.urlopen(req, timeout=300) as r:
            return zipfile.ZipFile(io.BytesIO(r.read()))
    return zipfile.ZipFile(src)


def member(z, name):
    for n in z.namelist():
        if n.rsplit("/", 1)[-1] == name:
            return io.TextIOWrapper(z.open(n), encoding="utf-8", newline="")
    return None


def portion_label(p):
    amt = p.get("amount") or "1"
    try:
        a = float(amt)
        amt = str(int(a)) if a == int(a) else ("%g" % a)
    except ValueError:
        pass
    words = (p.get("modifier") or p.get("portion_description") or "").strip()
    words = re.sub(r"\s*\([^)]*\)", "", words).strip(" ,")   # "medium (7\" to 8\" long)" -> "medium"
    if not words or words.lower() in ("undetermined", "quantity not specified"):
        return None
    return ("%s %s" % (amt, words))[:50]


def build(src, out):
    z = open_zip(src)
    names = {}
    for row in csv.DictReader(member(z, "food.csv")):
        names[row["fdc_id"]] = row["description"].strip()[:90]
    nut = {}
    for row in csv.DictReader(member(z, "food_nutrient.csv")):
        if row["nutrient_id"] in ORDER:
            try:
                nut.setdefault(row["fdc_id"], {})[row["nutrient_id"]] = float(row["amount"] or 0)
            except ValueError:
                pass
    portions = {}
    pf = member(z, "food_portion.csv")
    if pf:
        for row in csv.DictReader(pf):
            try:
                g = float(row.get("gram_weight") or 0)
            except ValueError:
                g = 0
            lab = portion_label(row)
            if g > 0 and lab:
                portions.setdefault(row["fdc_id"], []).append((int(row.get("seq_num") or 99), lab, g))
    foods = []
    for fid, name in names.items():
        n = nut.get(fid)
        if not n or ENERGY not in n:
            continue
        per100 = [round(n.get(k, 0), 2) for k in ORDER]
        ps = sorted(portions.get(fid, []))[:6]
        # default serving: first household measure, otherwise 100 g
        if ps:
            base_label, base_g = "%s (%s g)" % (ps[0][1], round(ps[0][2])), ps[0][2]
        else:
            base_label, base_g = "100 g", 100.0
        k = base_g / 100.0
        vals = [round(v * k, 1) if i < 6 else round(v * k) for i, v in enumerate(per100)]
        alts = [["%s (%s g)" % (lab, round(g)), round(g / base_g, 4)] for _, lab, g in ps]
        if base_g != 100.0:
            alts.append(["100 g", round(100.0 / base_g, 4)])
        alts.append(["1 oz (28 g)", round(28.35 / base_g, 4)])
        foods.append([name, base_label] + vals + [alts])
    with gzip.open(out, "wt", encoding="utf-8") as fh:
        json.dump({"version": "sr-legacy-2018-04", "foods": foods}, fh, separators=(",", ":"))
    print("Built %d foods into %s" % (len(foods), out))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    build(sys.argv[1], sys.argv[2])
