#!/usr/bin/env bash
# where2Go – Kartendaten aktualisieren.
# Lädt neue OSM-/Höhendaten, baut die Kacheln neu und schaltet erst nach Erfolg um.
# Schlägt etwas fehl, läuft die bisherige Version unverändert weiter.
#
# Beispiel Cron (jeden Montag 03:30):
#   30 3 * * 1  /opt/where2go/scripts/update-data.sh >> /var/log/where2go-update.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== where2Go Datenupdate $(date -Iseconds) =="
docker compose build valhalla

if ! docker compose --profile build run --rm builder; then
  echo "Update fehlgeschlagen. Die bisherigen Daten bleiben aktiv." >&2
  exit 1
fi

echo "Valhalla mit neuem Datenstand starten …"
docker compose up -d valhalla
docker compose restart valhalla

for _ in $(seq 1 60); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q valhalla)" 2>/dev/null || echo unknown)
  if [[ "$status" == "healthy" ]]; then
    echo "Fertig: Valhalla läuft mit dem neuen Datenstand."
    exit 0
  fi
  sleep 5
done
echo "Valhalla ist nach dem Neustart nicht gesund. Bitte prüfen: docker compose logs valhalla" >&2
exit 1
