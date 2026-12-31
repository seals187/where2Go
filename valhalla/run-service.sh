#!/usr/bin/env bash
# Startet Valhalla mit dem aktuell gültigen Kachelset.
set -euo pipefail
CONFIG=/data/current/valhalla.json
# Beim ersten Start baut der Container «builder» die Daten im Hintergrund: so lange warten.
if [[ ! -f "$CONFIG" ]]; then
  echo "where2Go: Noch keine Kartendaten. Warte auf den Datenaufbau (docker compose logs -f builder) …" >&2
  waited=0
  until [[ -f "$CONFIG" ]]; do
    sleep 15
    waited=$((waited + 15))
    (( waited % 300 == 0 )) && echo "where2Go: warte seit $((waited / 60)) Min. auf die Kartendaten …" >&2
  done
  echo "where2Go: Kartendaten sind da, Valhalla startet." >&2
fi
# Anzahl Worker: jeder behält nach grossen Abfragen einige hundert MB RAM.
# 4 reicht für die drei Verkehrsmittel parallel; weitere Abfragen warten kurz (keine Ablehnung).
THREADS="${W2G_VALHALLA_THREADS:-4}"
[[ "$THREADS" =~ ^[1-9][0-9]*$ ]] || { echo "where2Go: W2G_VALHALLA_THREADS muss eine Zahl sein" >&2; exit 1; }

# Obergrenze der Reisezeit aus der .env (Vorgabe 240, höchstens 480 Minuten).
MAX_MINUTES="${W2G_MAX_MINUTES:-240}"
if ! [[ "$MAX_MINUTES" =~ ^[1-9][0-9]*$ ]] || (( MAX_MINUTES < 15 || MAX_MINUTES > 480 )); then
  echo "where2Go: W2G_MAX_MINUTES muss eine Zahl von 15 bis 480 sein (ist: $MAX_MINUTES)" >&2
  exit 1
fi
# Laufzeit-Konfiguration ableiten; die Datei im Volume bleibt unverändert.
RUNTIME=/tmp/valhalla.json
python3 - "$CONFIG" "$RUNTIME" "$MAX_MINUTES" <<'PY'
import json, sys
src, dst, minutes = sys.argv[1], sys.argv[2], int(sys.argv[3])
c = json.load(open(src))
c["service_limits"]["isochrone"]["max_time_contour"] = minutes
json.dump(c, open(dst, "w"))
PY
exec valhalla_service "$RUNTIME" "$THREADS"
