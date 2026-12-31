# Änderungen

## 0.0.7 – 31.12.2026

- Version klein neben dem Titel im Bedienfeld (z. B. «v0.0.7»), auch eingeklappt sichtbar

## 0.0.6 – 31.12.2026

- Handy: Bedienfeld lässt sich ganz einklappen (Pfeil oben rechts), die Karte bekommt fast den
  ganzen Bildschirm. Eingeklappt bleibt eine Kurzinfo sichtbar (z. B. «30 min ab Langnau»),
  antippen klappt wieder auf. Der Zustand bleibt nach dem Neuladen erhalten; Meldungen
  (z. B. «Startpunkt im See») bleiben auch eingeklappt sichtbar

## 0.0.5 – 31.12.2026

- Hinweis am Ende des Datenaufbaus passt zur Situation: beim ersten Start startet Valhalla
  von selbst (kein «docker compose restart valhalla» nötig); nur beim Aufbau von Hand
  wird der Neustart erwähnt

## 0.0.4 – 31.12.2026

- Kartendaten werden beim ersten `docker compose up -d` automatisch aufgebaut
  (Container `builder` im Hintergrund; sind Daten da, beendet er sich sofort)
- Valhalla wartet auf die Daten und startet danach von selbst
- Die Seite zeigt «Die Kartendaten werden gerade aufgebaut» und lädt die Flächen danach
  ohne Neuladen; ist Valhalla kurz nicht erreichbar, neuer Versuch nach 20 Sekunden
- Datenupdate: `docker compose run --rm builder --always` (bzw. `scripts/update-data.sh`)

## 0.0.3 – 31.12.2026

- `docker-compose.yml` nimmt immer die neusten Images (`latest`);
  eine feste Version geht weiterhin mit `W2G_VERSION` in der `.env`
- Release-Workflow veröffentlicht jede Version zusätzlich als `latest`

## 0.0.2 – 31.12.2026

- Fertige Images auf GitHub: `ghcr.io/seals187/where2go-web` und
  `ghcr.io/seals187/where2go-valhalla` (amd64), gebaut vom Release-Workflow
- `docker-compose.yml` ohne `build`: zieht die Images in fester Version (`W2G_VERSION`)
- `W2G_MOCK` entfällt in der `.env`; Beispieldaten nur noch beim lokalen Bauen

## 0.0.1 – 31.12.2026

Erste Version.

- Erreichbare Flächen zu Fuss, mit dem Velo und mit dem Auto als echte Isochronen
  (Valhalla 3.9.3) für die ganze Schweiz, Startansicht Emmental
- Steigungen beim Gehen und Velofahren eingerechnet (Höhendaten Terrain Tiles);
  der Datenaufbau bricht ohne Höhendaten ab und prüft bergauf gegen bergab
- Zu Fuss inkl. Bergwanderwege bis T3; Fähren und Autoverlad entfernt
- Startpunkt per Ortssuche, Kartenklick, Pin ziehen oder «Mein Standort»;
  die Adresse erscheint im Suchfeld
- Reisezeit in Viertelstunden bis 240 Minuten, per `.env` bis 480 Minuten;
  Schnellwahl 15, 30, 45, 60, 90, 120, 240
- «Wie weit komme ich?» und «Wer erreicht mich?», Fläche in km²,
  farbige Beschriftung an den Flächen, teilbarer Link
- Verständliche Meldungen: Startpunkt im See oder ausserhalb der Daten,
  kein Ergebnis, Routing-Dienst nicht erreichbar, Fläche am Datenrand,
  Karte ohne WebGL2
- Docker Compose (lokal und im LXC gleich), Datenaufbau im Container,
  Aktualisierung mit Umschalten erst nach Erfolg
- Caddy liefert die Seite und leitet nur `POST /api/isochrone` an Valhalla weiter;
  keine Startpunkte in Logs
