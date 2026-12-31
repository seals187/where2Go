/** Eingabegrenzen für Abfragen an /api/isochrone (gelten zusätzlich auch im Server). */
import { DENOISE, GENERALIZE_M, TIME_MAX, TIME_MIN, TIME_STEP, type Mode } from './config';
import type { LatLon } from './hash';

/** Grösste erlaubte Anfrage in Bytes. Muss zum Caddy-Limit passen (2 KB). */
export const MAX_REQUEST_BYTES = 2048;

/** Auf 5er-Schritte runden und auf 5..120 begrenzen. */
export function clampTime(minutes: number): number {
  if (!Number.isFinite(minutes)) return TIME_MIN;
  const snapped = Math.round(minutes / TIME_STEP) * TIME_STEP;
  return Math.min(TIME_MAX, Math.max(TIME_MIN, snapped));
}

export interface IsochroneRequest {
  locations: [{ lat: number; lon: number }];
  costing: Mode['costing'];
  contours: [{ time: number }];
  polygons: true;
  denoise: number;
  generalize: number;
  reverse: boolean;
}

export class InvalidRequestError extends Error {}

/** Baut die Anfrage und prüft alle Grenzen. Wirft InvalidRequestError bei ungültigen Werten. */
export function buildIsochroneRequest(
  mode: Mode,
  start: LatLon,
  minutes: number,
  reverse: boolean,
): IsochroneRequest {
  if (!Number.isFinite(start.lat) || Math.abs(start.lat) > 90) {
    throw new InvalidRequestError('Ungültige Breite');
  }
  if (!Number.isFinite(start.lon) || Math.abs(start.lon) > 180) {
    throw new InvalidRequestError('Ungültige Länge');
  }
  if (
    !Number.isInteger(minutes) ||
    minutes < TIME_MIN ||
    minutes > TIME_MAX ||
    minutes % TIME_STEP !== 0
  ) {
    throw new InvalidRequestError('Ungültige Reisezeit');
  }
  const req: IsochroneRequest = {
    locations: [{ lat: start.lat, lon: start.lon }],
    costing: mode.costing,
    contours: [{ time: minutes }],
    polygons: true,
    denoise: DENOISE,
    generalize: GENERALIZE_M,
    reverse,
  };
  if (new TextEncoder().encode(JSON.stringify(req)).length > MAX_REQUEST_BYTES) {
    throw new InvalidRequestError('Anfrage zu gross');
  }
  return req;
}
