#!/usr/bin/env bash
# Steigungstest gegen den laufenden Valhalla-Container.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose exec -T valhalla python3 /usr/local/lib/w2g/slope_test.py
