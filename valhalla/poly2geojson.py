"""Wandelt eine Osmosis-.poly-Datei in ein GeoJSON-MultiPolygon um (für data-info.json)."""
import json
import sys


def parse_poly(text):
    lines = [l.strip() for l in text.splitlines()]
    polys, i = [], 1  # Zeile 0 = Name
    while i < len(lines):
        name = lines[i]
        i += 1
        if name in ("END", ""):
            continue
        ring = []
        while lines[i] != "END":
            lon, lat = map(float, lines[i].split()[:2])
            ring.append([round(lon, 5), round(lat, 5)])
            i += 1
        i += 1
        if ring and ring[0] != ring[-1]:
            ring.append(ring[0])
        if name.startswith("!"):
            if polys:
                polys[-1].append(ring)  # Loch im vorherigen Polygon
        else:
            polys.append([ring])
    return {"type": "MultiPolygon", "coordinates": polys}


if __name__ == "__main__":
    geom = parse_poly(open(sys.argv[1], encoding="utf-8").read())
    xs = [p[0] for poly in geom["coordinates"] for p in poly[0]]
    ys = [p[1] for poly in geom["coordinates"] for p in poly[0]]
    print(json.dumps({"boundary": geom, "bbox": [min(xs), min(ys), max(xs), max(ys)]}))
