"""Steigungstest: gleiche steile Strecke bergauf und bergab, zu Fuss und mit dem Velo.

Aufruf (Valhalla muss laufen):
    docker compose exec valhalla python3 /usr/local/lib/w2g/slope_test.py
Exit-Code 0 = bestanden (bergauf mindestens 20 % länger als bergab).
"""
import json
import sys
import urllib.request

URL = "http://localhost:8002"
ROUTES = [
    ("Langnau i. E. Bahnhof", (46.93885, 7.78499), "Lüderenalp", (47.00232, 7.82624)),
    ("Burgdorf Bahnhof", (47.06054, 7.62155), "Lueg, Landgasthof", (47.07302, 7.69929)),
]
COSTINGS = [("pedestrian", "Zu Fuss"), ("bicycle", "Velo")]
MIN_RATIO = 1.2


def post(action, body):
    req = urllib.request.Request(
        f"{URL}/{action}", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.load(res)


def height(p):
    return post("height", {"shape": [{"lat": p[0], "lon": p[1]}]})["height"][0]


def route(costing, a, b):
    body = {"locations": [{"lat": a[0], "lon": a[1]}, {"lat": b[0], "lon": b[1]}],
            "costing": costing, "units": "kilometers"}
    if costing == "pedestrian":  # gleiches Profil wie die App (Bergwanderwege bis T3)
        body["costing_options"] = {"pedestrian": {"max_hiking_difficulty": 3}}
    s = post("route", body)["trip"]["summary"]
    return s["time"], s["length"]


def mmss(sec):
    return f"{int(sec // 60)}:{int(sec % 60):02d} min"


ok = True
for low_name, low, high_name, high in ROUTES:
    h1, h2 = height(low), height(high)
    print(f"\n{low_name} ({h1:.0f} m)  <->  {high_name} ({h2:.0f} m), Höhendifferenz {h2 - h1:.0f} m")
    print(f"  {'':8} {'bergauf':>13} {'bergab':>13} {'Faktor':>7}  Distanz auf/ab")
    for costing, label in COSTINGS:
        t_up, d_up = route(costing, low, high)
        t_down, d_down = route(costing, high, low)
        ratio = t_up / t_down
        passed = ratio >= MIN_RATIO
        ok &= passed
        print(f"  {label:8} {mmss(t_up):>13} {mmss(t_down):>13} {ratio:>6.2f}x  {d_up:.1f}/{d_down:.1f} km"
              f"  {'OK' if passed else 'FEHLER'}")

print("\nSteigungstest", "BESTANDEN" if ok else "NICHT BESTANDEN")
sys.exit(0 if ok else 1)
