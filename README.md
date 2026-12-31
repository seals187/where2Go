# where2Go

Wie weit komme ich in 30 Minuten zu Fuss, mit dem Velo oder mit dem Auto? where2Go zeigt die
erreichbaren Flächen für einen Startpunkt in der Schweiz als echte Isochronen über das Wege- und
Strassennetz, nicht als Kreise. Steigungen sind beim Gehen und Velofahren eingerechnet.

![where2Go: erreichbare Flächen ab Langnau i. E. in 30 Minuten](docs/screenshot.png)

<img src="docs/screenshot-mobile.png" alt="where2Go auf dem Handy (390 px)" width="260" align="right">

- Startpunkt per Ortssuche, Klick in die Karte, Ziehen des Pins oder «Mein Standort»;
  die Adresse des Punktes erscheint im Suchfeld
- Reisezeit in Schritten à 15 Minuten bis 240 Minuten (per `.env` bis 480), Schnellwahl
  15 / 30 / 45 / 60 / 90 / 120 / 240 (/ 480), Striche am Regler für jede Viertelstunde
- Farbige Beschriftung «Zu Fuss», «Velo», «Auto» direkt an den Flächen
- Zu Fuss, Velo und Auto gleichzeitig, einzeln ein- und ausblendbar
- «Wie weit komme ich?» oder umgekehrt «Wer erreicht mich?»
- Fläche pro Verkehrsmittel in km² (ca.)
- Teilbarer Link: der ganze Zustand steht in der Adresse (`#p=46.94104,7.78409&t=30&m=fva&r=0`)
- Kein Login, keine Datenbank, kein Tracking. Für den privaten Gebrauch (bis ca. 10 Personen)

Nicht enthalten: öffentlicher Verkehr, Stau, mehrere Sprachen.

<br clear="right">

## Schnellstart mit Docker

Voraussetzung ist nur Docker (mit Compose). Die Images kommen fertig gebaut von GitHub
(`ghcr.io/seals187/where2go-web`, `ghcr.io/seals187/where2go-valhalla`), nur für **amd64**.

```sh
git clone https://github.com/seals187/where2Go.git
cd where2Go
cp .env.example .env

# Images von GitHub laden (immer die neuste Version, «latest») und starten
docker compose pull
docker compose up -d
```

Danach läuft where2Go unter **http://localhost:8080**. Beim ersten Öffnen zeigt die Karte das
Emmental (Langnau i. E.).

**Beim ersten Start baut where2Go die Kartendaten automatisch**: Der Container `builder` lädt
die Kartendaten der ganzen Schweiz und die Höhendaten und baut die Routing-Kacheln. Das dauert je
nach Rechner 10–20 Minuten (siehe [Messwerte](#gemessener-bedarf)); Fortschritt mit
`docker compose logs -f builder`. Die Seite zeigt so lange «Die Kartendaten werden gerade
aufgebaut», Valhalla wartet und startet danach von selbst, die Flächen erscheinen ohne Neuladen.

Die Daten liegen im Docker-Volume `where2go-data` und überstehen Neustarts, Updates und
Neubauten der Container. Bei jedem weiteren Start sieht `builder`, dass Daten da sind, und
beendet sich sofort. Wird der erste Aufbau unterbrochen (z. B. Neustart des Rechners), startet ihn
der nächste `docker compose up -d` neu (bereits geladene Dateien werden nicht nochmals geladen).

### Einstellungen (`.env`)

| Variable | Vorgabe | Bedeutung |
|---|---|---|
| `W2G_BIND` | `0.0.0.0` | Adresse, auf der der Port geöffnet wird (z. B. `127.0.0.1`, wenn nur ein Proxy auf dem gleichen Host zugreift) |
| `W2G_PORT` | `8080` | Port auf dem Host |
| `W2G_MAX_MINUTES` | `240` | Obergrenze der Reisezeit (15–480 Minuten). Regler und Valhalla übernehmen sie beim Start |
| `W2G_VALHALLA_THREADS` | `4` | Gleichzeitige Berechnungen. Mehr Worker = mehr RAM, Abfragen werden aber nie abgelehnt, sondern warten kurz |
| `W2G_BUILD_THREADS` | alle CPUs | Threads beim Datenaufbau. Weniger Threads = weniger RAM, dafür länger |
| `W2G_OSM_URL`, `W2G_POLY_URL` | planet.osm.ch | Quelle der Kartendaten und der Datengrenze |
| `W2G_VERSION` | `latest` | Version der Images von GitHub. Leer = immer die neuste; für eine feste Version z. B. `0.0.3` |

Die gleiche `docker-compose.yml` läuft lokal und im LXC; Unterschiede gehören nur in die `.env`.

## Aufbau

```
Browser ──► Caddy (web, Port 8080)
             ├─ statische Seite (Vite-Build: TypeScript + MapLibre GL JS)
             ├─ /data-info.json  (Datenstand und Datengrenze aus dem Volume)
             └─ POST /api/isochrone ──► Valhalla (nur im Docker-Netz, kein Port nach aussen)

Browser ──► vectortiles.geo.admin.ch   (Kartengrundlage swisstopo Light Base Map)
Browser ──► api3.geo.admin.ch          (Ortssuche, Adresse zum Startpunkt)
```

- **Caddy** liefert die gebaute Seite aus und leitet nur `POST /api/isochrone` an Valhalla
  weiter: höchstens 2 KB pro Anfrage, Query-String, Cookies und Referer werden entfernt.
  Kein Zugriffslog, im Betrieb läuft kein Node.js.
- **Valhalla** prüft zusätzlich selbst: höchstens `W2G_MAX_MINUTES` Minuten, eine Kontur, ein Startpunkt.
  Startpunkte werden nirgends protokolliert.
- Das Frontend fragt die drei Verkehrsmittel parallel ab, zeigt jede Fläche, sobald sie da ist,
  bricht veraltete Abfragen ab und merkt sich Ergebnisse im Browser. Abgefragt wird erst beim
  Loslassen des Reglers.

## Höhendaten und Steigungen

Beim Datenaufbau lädt der Builder die Höhenkacheln (1°-Kacheln im SRTM-Format) für das ganze
Datengebiet und baut sie in die Routing-Kacheln ein. Valhalla rechnet damit beim Gehen und beim
Velofahren bergauf langsamer und bergab schneller.

- Fehlt eine Höhenkachel oder ist sie beschädigt, **bricht der Aufbau mit einer klaren Meldung ab**.
  Es wird nie stillschweigend flach gerechnet; die bisherigen Daten bleiben aktiv.
- Am Ende jedes Aufbaus prüft der Builder die Höhe von Langnau und die Fahrzeit bergauf gegen
  bergab. Wirkt die Steigung nicht, wird nicht umgeschaltet.
- Zu Fuss zählen alle weiss-rot-weissen Bergwanderwege (bis SAC-Skala T3), Alpinwege nicht.

Steigungstest jederzeit von Hand (gleiche steile Strecke bergauf und bergab):

```sh
./scripts/slope-test.sh
# oder, z. B. unter Windows:
docker compose exec valhalla python3 /usr/local/lib/w2g/slope_test.py
```

Gemessen mit den Daten vom 31.12.2026:

```
Langnau i. E. Bahnhof (674 m)  <->  Lüderenalp (1133 m), Höhendifferenz 459 m
                 bergauf        bergab  Faktor  Distanz auf/ab
  Zu Fuss     172:19 min    132:16 min   1.30x  10.3/10.6 km  OK
  Velo         58:48 min     38:00 min   1.55x  11.9/11.3 km  OK

Burgdorf Bahnhof (535 m)  <->  Lueg, Landgasthof (838 m), Höhendifferenz 303 m
  Zu Fuss     123:02 min     97:53 min   1.26x  7.8/8.0 km   OK
  Velo         42:07 min     26:19 min   1.60x  9.4/8.2 km   OK
```

## Daten aktualisieren

```sh
./scripts/update-data.sh
```

Das Skript lädt die Kartendaten nur, wenn es auf planet.osm.ch eine neuere Version gibt, und baut
die Routing-Kacheln in einen neuen Ordner. **Erst wenn alles geklappt hat** (inkl. Steigungstest),
zeigt der Link `current` auf den neuen Stand und Valhalla wird neu gestartet. Schlägt etwas fehl,
läuft der alte Stand unverändert weiter. Die zwei neusten Stände bleiben erhalten.

Fähren, Autoverlad (Furka, Lötschberg, Vereina) und Schiffe werden vor dem Bau entfernt
(`route=ferry`, `route=shuttle_train`).

Wöchentlich per cron (Sonntag 04:00):

```cron
0 4 * * 0  cd /opt/where2Go && ./scripts/update-data.sh >> /var/log/where2go-update.log 2>&1
```

Unter Windows (ohne bash):
`docker compose run --rm builder --always` und danach `docker compose restart valhalla`.

## Installation im Proxmox-LXC

1. **Container anlegen**: Vorlage Debian 13, *unprivileged*, mindestens 2 Kerne, 4 GB RAM
   (für den Datenaufbau mit `W2G_BUILD_THREADS=2`; mit 8 GB RAM geht er ohne Einschränkung),
   20 GB Disk.
2. **Docker im LXC erlauben**: Unter *Optionen → Features* `nesting` und `keyctl` einschalten,
   oder auf dem Proxmox-Host:

   ```sh
   pct set <CTID> --features nesting=1,keyctl=1
   pct reboot <CTID>
   ```

3. **Docker installieren** (im LXC, nach der offiziellen Anleitung für Debian):

   ```sh
   apt update && apt install -y ca-certificates curl git
   install -m 0755 -d /etc/apt/keyrings
   curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
   echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
     > /etc/apt/sources.list.d/docker.list
   apt update && apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   ```

4. **where2Go installieren**:

   ```sh
   git clone https://github.com/seals187/where2Go.git /opt/where2Go
   cd /opt/where2Go
   cp .env.example .env        # bei 4 GB RAM: W2G_BUILD_THREADS=2 setzen
   docker compose pull
   docker compose up -d          # baut beim ersten Mal die Kartendaten (10–20 Min.)
   docker compose logs -f builder   # Fortschritt ansehen (Ctrl+C beendet nur die Anzeige)
   ```

   Die Container starten nach einem Neustart des LXC von selbst (`restart: unless-stopped`).

5. **where2Go aktualisieren** (neue Programmversion):

   ```sh
   cd /opt/where2Go
   git pull                              # neue Skripte und docker-compose.yml
   docker compose pull                   # neuste Images von GitHub («latest»)
   docker compose up -d
   ```

   Wer eine feste Version will (z. B. zum Zurückgehen), setzt `W2G_VERSION` in der `.env`. Die Kartendaten bleiben
   dabei im Volume. Zum Aktualisieren der Daten siehe oben.

## Gemessener Bedarf

Gemessen auf einem amd64-Rechner mit 8 CPU-Threads, Daten der ganzen Schweiz (Stand 31.12.2026):

| | Wert |
|---|---|
| Datenaufbau mit 8 Threads | ca. 7 Min., höchstens **6.2 GB RAM** |
| Datenaufbau mit 2 Threads | ca. 6½ Min. Kachelbau (plus Download). Ohne Grenze belegt er bis 5.4 GB, **läuft aber mit einer harten Grenze von 4 GB durch** (gemessen mit `docker run --memory 4g`) |
| Download | Kartendaten ca. 780 MB, Höhendaten 18 Kacheln / 219 MB |
| Volume `where2go-data` | 1.8 GB mit einem Stand, 2.5 GB mit zwei Ständen |
| Images | Valhalla 967 MB, Web (Caddy + Seite) 94 MB |
| RAM im Betrieb: Web | ca. 15 MB |
| RAM im Betrieb: Valhalla (4 Worker) | ca. 100 MB nach dem Start, 1.4 GB nach 180 grossen Abfragen (bleibt dort) |
| RAM im Betrieb: Valhalla (8 Worker) | 2.5–2.6 GB nach derselben Last |
| Antwortzeit (ab Langnau) | zu Fuss und Velo bis 120 Min. unter 1 s; Auto 60 Min. ca. 2 s, 120 Min. 7–9 s |
| Antwortzeit 240 / 480 Min. | zu Fuss 0.4 / 0.8 s, Velo 1.5 / 10 s, Auto 11 / 9 s (bei 480 Min. reicht die Auto-Fläche bereits an den Datenrand) |

Plan für die Disk: 2× Volume plus Images, also mindestens 10 GB frei, besser 20 GB.

## Zugriff von aussen: HTTPS mit Pangolin

where2Go selbst spricht nur HTTP auf Port 8080. HTTPS übernimmt ein Reverse-Proxy davor, hier
[Pangolin](https://github.com/fosrl/pangolin). Für «Mein Standort» braucht der Browser HTTPS
(ausser auf `localhost`).

1. In Pangolin eine **Site** für das Heimnetz anlegen (Newt) und eine **HTTP-Resource**,
   z. B. `where2go.example.ch` → Ziel `http://<IP des LXC>:8080`. Pangolin holt das Zertifikat.
2. Bei **Cloudflare** einen A-Record `where2go.example.ch` auf die öffentliche IP des
   Pangolin-Servers setzen.
3. Im **Pi-hole** unter *Local DNS* `where2go.example.ch` auf die IP des Pangolin-Servers im
   Heimnetz zeigen lassen. So nutzen Geräte zu Hause den gleichen Namen mit gültigem Zertifikat,
   ohne den Umweg übers Internet.
4. Zugriff in Pangolin einschränken (z. B. Regeln nach IP oder Login von Pangolin).
   where2Go selbst begrenzt nur die Grösse der Anfragen und drosselt Valhalla nicht.

Caddy vertraut `X-Forwarded-*` nur von privaten Adressen (Proxy im Heimnetz) und gibt diese
Header nicht an Valhalla weiter.

### Alternativ: Tailscale oder WireGuard

- **Tailscale**: Tailscale im LXC installieren und where2Go mit HTTPS im eigenen Tailnet anbieten:

  ```sh
  tailscale serve --bg --https=443 http://localhost:8080
  ```

  Danach unter `https://<lxc-name>.<tailnet>.ts.net` erreichbar, nur für Geräte im Tailnet.
- **WireGuard**: Mit einem WireGuard-Zugang ins Heimnetz ist where2Go von unterwegs wie zu Hause
  erreichbar (über den Pi-hole-Namen mit HTTPS oder `http://<IP des LXC>:8080`).

In beiden Fällen bleibt Port 8080 im Router geschlossen.

## Entwicklung und Tests

```sh
# Typprüfung und Unit-Tests (Node läuft nur im Container)
docker build --target test ./web

# Images lokal bauen (gleiche Namen wie in docker-compose.yml, Version «dev»)
docker build -t ghcr.io/seals187/where2go-web:dev ./web
docker build -t ghcr.io/seals187/where2go-valhalla:dev ./valhalla
W2G_VERSION=dev docker compose up -d --pull never

# Frontend ohne Valhalla mit gespeicherten Beispielantworten
docker build --build-arg W2G_MOCK=1 -t ghcr.io/seals187/where2go-web:dev ./web
```

Die Tests decken u. a. den Link (Lesen, Schreiben, ungültige Werte), die Eingabegrenzen
(Zeit, Koordinaten, Grösse der Anfrage) und die Fehlerfälle ab (Startpunkt im See,
ausserhalb der Daten, kein Ergebnis, Valhalla nicht erreichbar). Teile davon laufen mit
echten gespeicherten Antworten von Valhalla und geo.admin.ch.

GitHub Actions führt bei jedem Push die Tests aus, baut beide Images (amd64), prüft Compose-Datei,
Caddyfile und Shell-Skripte und macht einen Rauchtest des Webservers.

**Neue Version veröffentlichen**: Version in `web/package.json` und `web/package-lock.json`
erhöhen, Abschnitt in `CHANGELOG.md` ergänzen, committen und einen Tag pushen (`git tag -a v0.0.3 -m "where2Go 0.0.3" && git push origin v0.0.3`).
Der Release-Workflow prüft, dass alles übereinstimmt, baut die Images, lädt sie nach ghcr.io
(als Versionsnummer und als `latest`) und legt das Release an.

## Datenschutz

- Der Server schreibt keine Zugriffslogs und keine Startpunkte in Logs.
- Der Browser lädt die Kartengrundlage direkt bei swisstopo (`vectortiles.geo.admin.ch`) und
  schickt Suchtexte sowie den gewählten Startpunkt (für die Adresse) an `api3.geo.admin.ch`.
  Andere Dienste werden nicht angefragt. Es wird kein Referer mitgeschickt.

## Quellen und Lizenzen

**Programm**: where2Go steht unter der [MIT-Lizenz](LICENSE).

**Kartendaten und Dienste**

- **Routing-Daten**: © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende,
  [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Schweiz-Auszug von
  [planet.osm.ch](https://planet.osm.ch/) (Swiss OpenStreetMap Association).
  Die berechneten Flächen sind aus OSM-Daten abgeleitet.
- **Kartengrundlage**: swisstopo Light Base Map (Vektor), © [swisstopo](https://www.swisstopo.admin.ch/),
  enthält Daten © OpenStreetMap-Mitwirkende. Nutzung nach den
  [Nutzungsbedingungen für kostenlose Geodaten und Geodienste](https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste)
  und den [Nutzungsbedingungen der API](https://api3.geo.admin.ch/api/terms_of_use.html).
- **Ortssuche und Adresse zum Startpunkt**: [api3.geo.admin.ch](https://api3.geo.admin.ch/)
  (SearchServer, MapServer identify) mit Daten von swisstopo (Ortschaftenverzeichnis PLZ,
  swissBOUNDARIES3D, swissNAMES3D) und dem Bundesamt für Statistik (Gebäude- und Wohnungsregister GWR).
- **Höhendaten**: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) auf AWS
  (Tilezen/Mapzen), Format «Skadi». Für die Schweiz stammen die Höhen aus SRTM (NASA/USGS) und
  weiteren Quellen; die vollständige Liste mit den Pflicht-Hinweisen steht in der
  [Tilezen-Attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), u. a.:
  *EU-DEM: Produced using Copernicus data and information funded by the European Union – EU-DEM layers.*
  Die Höhendaten werden beim Datenaufbau geladen und liegen nicht im Repository.

Im Kartenfenster sind «© swisstopo» und «© OpenStreetMap» immer sichtbar.

**Software (in den Images)**

- [Valhalla](https://github.com/valhalla/valhalla) 3.9.3 – MIT
- [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) 6 – BSD-3-Clause
- [Caddy](https://github.com/caddyserver/caddy) 2.11 – Apache 2.0
- [Osmium Tool](https://osmcode.org/osmium-tool/) – GPL-3.0 (nur im Builder verwendet, nicht verändert)
- Build-Werkzeuge (nicht im Betrieb): Vite, TypeScript, Vitest

Karten- und Höhendaten, die `.env` und interne Adressen gehören nicht ins Repository.
