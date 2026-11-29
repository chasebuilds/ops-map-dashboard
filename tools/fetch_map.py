"""Fetch Pikeville, KY roads, water and buildings from OpenStreetMap (Overpass API)
and write a compact, pre-projected map file for the demo. Data (c) OpenStreetMap
contributors, ODbL. Run once; the output is committed so the page needs no network."""
import json
import math
import sys
import urllib.parse
import urllib.request

BBOX = (37.462, -82.545, 37.495, -82.500)  # south, west, north, east
W = 1600
QUERY = f"""
[out:json][timeout:60];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service)$"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["waterway"="river"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["natural"="water"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["building"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
);
out geom;
"""
UA = "ChaseBuilds-ops-map-dashboard/0.1 (+https://github.com/chasebuilds/ops-map-dashboard)"


def project(lat, lon):
    s, w, n, e = BBOX
    kx = math.cos(math.radians((s + n) / 2))
    h = W * (n - s) / ((e - w) * kx)
    return round((lon - w) / (e - w) * W, 1), round((n - lat) / (n - s) * h, 1), h


def main(out):
    req = urllib.request.Request(
        "https://overpass-api.de/api/interpreter",
        data=urllib.parse.urlencode({"data": QUERY}).encode(),
        headers={"User-Agent": UA},
    )
    els = json.load(urllib.request.urlopen(req, timeout=90))["elements"]
    layers = {"major": [], "minor": [], "service": [], "river": [], "water": [], "building": []}
    height = 0
    for el in els:
        pts = []
        for g in el.get("geometry", []):
            x, y, height = project(g["lat"], g["lon"])
            pts += [x, y]
        if len(pts) < 4:
            continue
        t = el.get("tags", {})
        hw = t.get("highway")
        if hw in ("motorway", "trunk", "primary", "secondary"):
            layers["major"].append(pts)
        elif hw in ("tertiary", "residential", "unclassified"):
            layers["minor"].append(pts)
        elif hw == "service":
            layers["service"].append(pts)
        elif t.get("waterway") == "river":
            layers["river"].append(pts)
        elif t.get("natural") == "water":
            layers["water"].append(pts)
        elif "building" in t:
            layers["building"].append(pts)
    doc = {
        "width": W,
        "height": round(height),
        "bbox": BBOX,
        "attribution": "Map data (c) OpenStreetMap contributors, ODbL",
        "layers": layers,
    }
    with open(out, "w") as f:
        json.dump(doc, f, separators=(",", ":"))
    print({k: len(v) for k, v in layers.items()}, round(height))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data/map.json")
