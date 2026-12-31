# Änderungen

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
