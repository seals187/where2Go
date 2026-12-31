/** Verständliche Meldungen für alle Fehlerfälle. */
import type { Mode } from './config';

export type ErrorKind =
  | 'outside-data' // Startpunkt ausserhalb der Kartendaten
  | 'no-road' // kein Weg in der Nähe (z. B. im See)
  | 'no-result' // Valhalla liefert keine Fläche
  | 'service-down' // Valhalla/Server nicht erreichbar
  | 'no-data' // Kartendaten fehlen noch (Datenaufbau beim ersten Start läuft)
  | 'invalid' // Eingabe ausserhalb der Grenzen
  | 'unknown';

export class IsochroneError extends Error {
  constructor(
    public kind: ErrorKind,
    detail = '',
  ) {
    super(detail || kind);
  }
}

/** Valhalla-Fehlercode 171 «No suitable edges near location»: kein Weg in der Nähe (z. B. im See). */
const NO_ROAD_CODES = new Set([171]);

/** Ordnet eine HTTP-Antwort (Status + JSON-Körper) einer Fehlerart zu. */
export function classifyResponse(status: number, body: unknown): ErrorKind {
  if (status === 502 || status === 503 || status === 504) return 'service-down';
  if (status === 413 || status === 405) return 'invalid';
  const code =
    body && typeof body === 'object' && 'error_code' in body
      ? Number((body as { error_code: unknown }).error_code)
      : NaN;
  if (NO_ROAD_CODES.has(code)) return 'no-road';
  if (status >= 500) return 'service-down';
  if (status === 400 && Number.isFinite(code)) return 'invalid';
  return 'unknown';
}

/** Meldung für ein einzelnes Verkehrsmittel (in der Zeile im Bedienfeld). */
export function modeMessage(kind: ErrorKind, mode: Mode): string {
  switch (kind) {
    case 'no-road':
      return `${mode.label}: Kein passender Weg im Umkreis von 500 m.`;
    case 'no-result':
      return `${mode.label}: Kein Ergebnis für diesen Startpunkt.`;
    case 'service-down':
      return `${mode.label}: Routing-Dienst nicht erreichbar.`;
    case 'no-data':
      return `${mode.label}: Kartendaten werden noch aufgebaut.`;
    case 'invalid':
      return `${mode.label}: Ungültige Anfrage.`;
    case 'outside-data':
      return `${mode.label}: Startpunkt ausserhalb der Kartendaten.`;
    default:
      return `${mode.label}: Unbekannter Fehler.`;
  }
}

/** Gesamtmeldung, wenn alle sichtbaren Verkehrsmittel denselben Fehler haben. */
export function globalMessage(kind: ErrorKind): string {
  switch (kind) {
    case 'outside-data':
      return 'Der Startpunkt liegt ausserhalb der Kartendaten. Bitte einen Punkt in der Schweiz wählen.';
    case 'no-road':
      return 'Im Umkreis von 500 m gibt es keinen passenden Weg – liegt der Startpunkt im See oder im unwegsamen Gelände? Bitte einen anderen Punkt wählen.';
    case 'service-down':
      return 'Der Routing-Dienst ist gerade nicht erreichbar (startet er noch?). Neuer Versuch in 20 Sekunden …';
    case 'no-data':
      return 'Die Kartendaten werden gerade aufgebaut (beim ersten Start ca. 10–20 Minuten). Die Flächen erscheinen danach von selbst.';
    case 'no-result':
      return 'Für diesen Startpunkt gibt es kein Ergebnis.';
    case 'invalid':
      return 'Die Anfrage ist ungültig (Zeit oder Startpunkt ausserhalb der Grenzen).';
    default:
      return 'Unbekannter Fehler bei der Abfrage.';
  }
}
