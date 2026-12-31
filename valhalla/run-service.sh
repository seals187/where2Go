#!/usr/bin/env bash
# Startet Valhalla mit dem aktuell gültigen Kachelset.
set -euo pipefail
CONFIG=/data/current/valhalla.json
if [[ ! -f "$CONFIG" ]]; then
  echo "where2Go: Keine Kartendaten gefunden (${CONFIG})." >&2
  echo "Bitte zuerst einmalig den Datenaufbau starten:" >&2
  echo "  docker compose --profile build run --rm builder" >&2
  sleep 30
  exit 1
fi
# Ohne CONCURRENCY-Angabe nutzt Valhalla alle CPU-Threads.
exec valhalla_service "$CONFIG"
