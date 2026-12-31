#!/usr/bin/env bash
# where2Go – Datenaufbau (läuft im Container «builder»).
#
# 1. OSM-Daten der Schweiz laden (nur wenn neuer)        -> /data/src
# 2. Autofähren und Autoverlad entfernen (osmium)
# 3. Höhendaten für das ganze Gebiet laden und prüfen    -> /data/elevation
# 4. Valhalla-Kacheln mit Höhe/Steigung bauen            -> /data/builds/<zeit>
# 5. Prüfen (Höhe, Steigung bergauf/bergab, Isochrone)
# 6. Erst nach Erfolg umschalten: /data/current -> neuer Build
#
# Schlägt ein Schritt fehl, bleibt /data/current unverändert und die alte Version läuft weiter.
#
# Aufruf: w2g-build-data [--if-missing | --always]
#   --if-missing  nur bauen, wenn noch keine Daten aktiv sind (automatisch bei «docker compose up»)
#   --always      immer neu bauen (Standard; Datenupdate)
set -Eeuo pipefail

MODE=always
case "${1:-}" in
  --if-missing) MODE=if-missing ;;
  ""|--always) ;;
  *) echo "Unbekannte Option: $1 (erlaubt: --if-missing, --always)" >&2; exit 2 ;;
esac

DATA=${W2G_DATA_DIR:-/data}
OSM_URL=${W2G_OSM_URL:-https://planet.osm.ch/switzerland-padded.osm.pbf}
POLY_URL=${W2G_POLY_URL:-https://planet.osm.ch/switzerland-padded.poly}
KEEP_BUILDS=${W2G_KEEP_BUILDS:-2}
# Threads beim Kachelbau (weniger Threads = weniger RAM). Standard: alle CPU-Threads.
BUILD_THREADS=${W2G_BUILD_THREADS:-$(nproc)}
# osmium: Warteschlangen klein halten. Ohne Grenze wachsen sie beim Lesen der ganzen
# Schweiz auf mehrere GB an (in einem 4-GB-Container abgebrochen); so reichen < 2 GB.
export OSMIUM_POOL_THREADS=$(( BUILD_THREADS < 4 ? BUILD_THREADS : 4 ))
export OSMIUM_MAX_INPUT_QUEUE_SIZE=4 OSMIUM_MAX_OSMDATA_QUEUE_SIZE=4 OSMIUM_MAX_OUTPUT_QUEUE_SIZE=4
SRC="$DATA/src"
ELEV="$DATA/elevation"
STAMP=$(date -u +%Y%m%d-%H%M%S)
BUILD="$DATA/builds/$STAMP"
PBF="$SRC/switzerland-padded.osm.pbf"
POLY="$SRC/switzerland-padded.poly"

# Prüfstrecke für die Steigung: Langnau i. E. (ca. 670 m) <-> Lüderenalp (ca. 1140 m)
LOW_LAT=46.93885 LOW_LON=7.78499
HIGH_LAT=47.00232 HIGH_LON=7.82624

log() { echo "[$(date +%H:%M:%S)] $*"; }
fail() { echo; echo "FEHLER: $*" >&2; exit 1; }

if [[ $MODE == if-missing ]]; then
  if [[ -f "$DATA/current/valhalla.json" ]]; then
    log "Kartendaten vorhanden ($(readlink "$DATA/current")), kein Aufbau nötig."
    exit 0
  fi
  log "Erster Start: noch keine Kartendaten. Datenaufbau beginnt (ca. 10–20 Minuten) …"
fi

SUCCESS=0
on_exit() {
  local code=$?
  if [[ $SUCCESS != 1 ]]; then
    echo >&2
    echo "Datenaufbau abgebrochen (Code $code). Die bisherigen Daten bleiben aktiv." >&2
    [[ -d "$BUILD" ]] && rm -rf "$BUILD"
  fi
}
trap on_exit EXIT

mkdir -p "$SRC" "$ELEV" "$DATA/builds"
exec 9>"$DATA/.build.lock"
flock -n 9 || fail "Es läuft bereits ein Datenaufbau."

# --- 1. Download (nur wenn auf dem Server neuer) ---------------------------------
download() { # url ziel
  local url=$1 dest=$2 part="$2.part"
  rm -f "$part"
  local z=()
  [[ -s "$dest" ]] && z=(-z "$dest")
  curl -fsSL --retry 3 --retry-delay 10 "${z[@]}" -R -o "$part" "$url"
  if [[ -s "$part" ]]; then mv -f "$part" "$dest"; log "  neu geladen: $(du -h "$dest" | cut -f1)  $(basename "$dest")"
  else rm -f "$part"; log "  unverändert: $(basename "$dest")"; fi
}
log "1/6 OSM-Daten laden"
download "$POLY_URL" "$POLY"
download "$OSM_URL" "$PBF"
osmium fileinfo --no-progress "$PBF" >/dev/null || { rm -f "$PBF"; fail "OSM-Datei ist beschädigt."; }
OSM_TS=$(osmium fileinfo --no-progress -g header.option.osmosis_replication_timestamp "$PBF" || true)
log "  Stand der OSM-Daten: ${OSM_TS:-unbekannt}"

mkdir -p "$BUILD"
python3 /usr/local/lib/w2g/poly2geojson.py "$POLY" > "$BUILD/boundary.json"
BBOX=$(python3 -c 'import json,sys; print(",".join(str(v) for v in json.load(open(sys.argv[1]))["bbox"]))' "$BUILD/boundary.json")
log "  Gebiet (bbox): $BBOX"

# --- 2. Autofähren und Autoverlad entfernen -------------------------------------
log "2/6 Fähren (route=ferry) und Autoverlad (route=shuttle_train) entfernen"
# Erst die IDs der Wege/Relationen suchen, dann genau diese entfernen.
# (tags-filter -i würde Fährwege über andere Relationen, z. B. Wanderrouten, wieder einschliessen.)
osmium tags-filter --no-progress -R "$PBF" \
  w/route=ferry,shuttle_train r/route=ferry,shuttle_train -f opl -o - \
  | cut -d" " -f1 > "$BUILD/remove-ids.txt"
log "  $(grep -c "^w" "$BUILD/remove-ids.txt") Wege und $(grep -c "^r" "$BUILD/remove-ids.txt") Relationen werden entfernt"
osmium removeid --no-progress --overwrite -i "$BUILD/remove-ids.txt" "$PBF" -o "$BUILD/ch.osm.pbf"
rm -f "$BUILD/remove-ids.txt"
REMAINING=$(osmium tags-filter --no-progress "$BUILD/ch.osm.pbf" w/route=ferry,shuttle_train -f opl -o - | grep -c '^w' || true)
[[ "$REMAINING" == "0" ]] || fail "Nach dem Filtern sind noch $REMAINING Fähr-/Verladewege vorhanden."
log "  ok, keine Fähr- oder Verladewege mehr"

# --- 3. Höhendaten ---------------------------------------------------------------
log "3/6 Höhendaten für das ganze Gebiet"
mapfile -t TILES < <(python3 - "$BBOX" <<'PY'
import math, sys
x0, y0, x1, y1 = map(float, sys.argv[1].split(","))
for lat in range(math.floor(y0), math.floor(y1) + 1):
    for lon in range(math.floor(x0), math.floor(x1) + 1):
        ns, ew = ("N" if lat >= 0 else "S"), ("E" if lon >= 0 else "W")
        print(f"{ns}{abs(lat):02d}/{ns}{abs(lat):02d}{ew}{abs(lon):03d}.hgt.gz")
PY
)
# Beschädigte Kacheln (z. B. abgebrochener Download) entfernen, damit sie neu geladen werden
for t in "${TILES[@]}"; do
  [[ -f "$ELEV/$t" ]] && ! gzip -t "$ELEV/$t" 2>/dev/null && { log "  beschädigt, lade neu: $t"; rm -f "$ELEV/$t"; }
done
valhalla_build_elevation -b "$BBOX" -o "$ELEV" -p 4 || true
MISSING=()
for t in "${TILES[@]}"; do
  if [[ ! -s "$ELEV/$t" ]] || ! gzip -t "$ELEV/$t" 2>/dev/null; then MISSING+=("$t"); fi
done
if (( ${#MISSING[@]} )); then
  fail "Höhendaten fehlen oder sind beschädigt: ${MISSING[*]}
Ohne Höhendaten wird nicht gebaut (es wird nie flach gerechnet). Bitte Internetverbindung prüfen und erneut starten."
fi
log "  ok, ${#TILES[@]} Kacheln vorhanden ($(du -sh "$ELEV" | cut -f1))"

# --- 4. Valhalla-Kacheln bauen ---------------------------------------------------
log "4/6 Valhalla-Kacheln bauen (dauert, $BUILD_THREADS Threads)"
make_config() { # verzeichnis
  valhalla_build_config \
    --mjolnir-tile-dir "$1/tiles" \
    --mjolnir-tile-extract "$1/valhalla_tiles.tar" \
    --mjolnir-admin "$1/admins.sqlite" \
    --mjolnir-timezone "$1/timezones.sqlite" \
    --additional-data-elevation "$ELEV/" \
    --service-limits-isochrone-max-contours 1 \
    --service-limits-isochrone-max-time-contour 480 \
    --service-limits-isochrone-max-locations 1 \
    --mjolnir-concurrency "$BUILD_THREADS" \
    --logging-color False
}
make_config "$BUILD" > "$BUILD/valhalla.build.json"
valhalla_build_admins -c "$BUILD/valhalla.build.json" "$BUILD/ch.osm.pbf" > "$BUILD/admins.log" 2>&1 \
  || { tail -n 20 "$BUILD/admins.log"; fail "valhalla_build_admins ist fehlgeschlagen."; }
[[ -s "$BUILD/admins.sqlite" ]] || fail "admins.sqlite wurde nicht erstellt."
valhalla_build_tiles -c "$BUILD/valhalla.build.json" "$BUILD/ch.osm.pbf" > "$BUILD/tiles.log" 2>&1 \
  || { tail -n 30 "$BUILD/tiles.log"; fail "valhalla_build_tiles ist fehlgeschlagen."; }
[[ -d "$BUILD/tiles" ]] || fail "Valhalla hat keine Kacheln erzeugt."
valhalla_build_extract -c "$BUILD/valhalla.build.json" --overwrite >/dev/null 2>&1 \
  || fail "Kachel-Archiv konnte nicht erstellt werden."
[[ -s "$BUILD/valhalla_tiles.tar" ]] || fail "Kachel-Archiv ist leer."
rm -rf "$BUILD/tiles" "$BUILD/ch.osm.pbf"
log "  ok, Archiv $(du -h "$BUILD/valhalla_tiles.tar" | cut -f1)"

# --- 5. Prüfen -------------------------------------------------------------------
log "5/6 Prüfen"
query() { # aktion json  -> Antwort-JSON (letzte Zeile)
  valhalla_service "$BUILD/valhalla.build.json" "$1" "$2" 2>/dev/null | tail -n 1
}
jget() { python3 -c "import json,sys; d=json.loads(sys.stdin.read()); print(eval(sys.argv[1]))" "$1"; }

H=$(query height "{\"shape\":[{\"lat\":$LOW_LAT,\"lon\":$LOW_LON}]}" | jget 'd["height"][0]')
[[ "$H" != "None" ]] && python3 -c "import sys; sys.exit(0 if 500 < float('$H') < 900 else 1)" \
  || fail "Höhenabfrage für Langnau liefert «$H» statt ca. 670 m."
log "  Höhe Langnau: $H m"

route_time() { # costing von_lat von_lon nach_lat nach_lon
  local opts=""
  # gleiches Profil wie die App: zu Fuss mit Bergwanderwegen bis T3
  [ "$1" = pedestrian ] && opts=",\"costing_options\":{\"pedestrian\":{\"max_hiking_difficulty\":3}}"
  query route "{\"locations\":[{\"lat\":$2,\"lon\":$3},{\"lat\":$4,\"lon\":$5}],\"costing\":\"$1\"$opts}" \
    | jget 'round(d["trip"]["summary"]["time"])'
}
for c in pedestrian bicycle; do
  UP=$(route_time "$c" "$LOW_LAT" "$LOW_LON" "$HIGH_LAT" "$HIGH_LON")
  DOWN=$(route_time "$c" "$HIGH_LAT" "$HIGH_LON" "$LOW_LAT" "$LOW_LON")
  log "  $c: bergauf ${UP}s, bergab ${DOWN}s"
  python3 -c "import sys; sys.exit(0 if $UP > 1.2 * $DOWN else 1)" \
    || fail "Steigung wirkt nicht ($c bergauf ${UP}s, bergab ${DOWN}s). Kacheln wurden ohne Höhendaten gebaut?"
done

N=$(query isochrone "{\"locations\":[{\"lat\":$LOW_LAT,\"lon\":$LOW_LON}],\"costing\":\"pedestrian\",\"contours\":[{\"time\":15}],\"polygons\":true}" \
  | jget 'len(d["features"])')
[[ "$N" -ge 1 ]] || fail "Isochrone liefert keine Fläche."
log "  Isochrone ok"

# --- 6. Umschalten ---------------------------------------------------------------
log "6/6 Umschalten auf den neuen Datenstand"
# Betriebs-Konfiguration zeigt auf /data/current (wird nach dem Umschalten gültig)
make_config "$DATA/current" > "$BUILD/valhalla.json"
python3 - "$BUILD" "$OSM_TS" "$STAMP" <<'PY'
import json, sys
build, osm_ts, stamp = sys.argv[1:4]
b = json.load(open(f"{build}/boundary.json"))
info = {"updated": stamp, "osm_timestamp": osm_ts or None, "bbox": b["bbox"], "boundary": b["boundary"]}
json.dump(info, open(f"{build}/data-info.json", "w"), separators=(",", ":"))
PY
rm -f "$BUILD/boundary.json" "$BUILD/tiles.log" "$BUILD/admins.log"
chmod -R a+rX "$BUILD"
ln -sfn "builds/$STAMP" "$DATA/current.new"
mv -T "$DATA/current.new" "$DATA/current"

# Alte Builds aufräumen (die neuesten $KEEP_BUILDS bleiben)
mapfile -t OLD < <(ls -1d "$DATA"/builds/*/ | sort -r | tail -n +$((KEEP_BUILDS + 1)))
for d in "${OLD[@]}"; do rm -rf "$d"; done

SUCCESS=1
log "Fertig. Aktiv: builds/$STAMP"
log "Platz: Quelle $(du -sh "$SRC" | cut -f1), Höhe $(du -sh "$ELEV" | cut -f1), Kacheln $(du -sh "$BUILD" | cut -f1), total $(du -sh "$DATA" | cut -f1)"
echo
if [[ $MODE == if-missing ]]; then
  echo "Erster Start: Valhalla wartet bereits auf die Daten und startet jetzt von selbst."
else
  echo "Neuer Stand bereit. scripts/update-data.sh startet Valhalla selbst neu;"
  echo "bei Aufruf von Hand:  docker compose restart valhalla"
fi
