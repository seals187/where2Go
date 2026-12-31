/** Eingabegrenzen für Abfragen an /api/isochrone (gelten zusätzlich auch im Server). */
import {
  DENOISE,
  GENERALIZE_M,
  MAX_HIKING_DIFFICULTY,
  SEARCH_CUTOFF_M,
  TIME_MAX_DEFAULT,
  TIME_MAX_LIMIT,
  TIME_MIN,
  TIME_STEP,
  type Mode,
} from './config';
import type { LatLon } from './hash';

/** Grösste erlaubte Anfrage in Bytes. Muss zum Caddy-Limit passen (2 KB). */
export const MAX_REQUEST_BYTES = 2048;

let timeMax = TIME_MAX_DEFAULT;

/** Aktuelle Obergrenze der Reisezeit (Minuten). */
export const getTimeMax = (): number => timeMax;

/**
 * Obergrenze aus der Server-Einstellung übernehmen: auf Viertelstunden abgerundet, 15..480.
 * Ungültige Werte ergeben die Vorgabe (240).
 */
export function setTimeMax(value: unknown): number {
  const n = typeof value === 'number' ? value : Number.NaN;
  timeMax = Number.isFinite(n)
    ? Math.min(TIME_MAX_LIMIT, Math.max(TIME_MIN, Math.floor(n / TIME_STEP) * TIME_STEP))
    : TIME_MAX_DEFAULT;
  return timeMax;
}

/** Auf Viertelstunden runden und auf 15..Obergrenze begrenzen. */
export function clampTime(minutes: number): number {
  if (!Number.isFinite(minutes)) return TIME_MIN;
  const snapped = Math.round(minutes / TIME_STEP) * TIME_STEP;
  return Math.min(timeMax, Math.max(TIME_MIN, snapped));
}

export interface IsochroneRequest {
  locations: [{ lat: number; lon: number; search_cutoff: number }];
  costing: Mode['costing'];
  costing_options?: { pedestrian: { max_hiking_difficulty: number } };
  contours: [{ time: number }];
  polygons: true;
  denoise: number;
  generalize: number;
  reverse: boolean;
  /** Liefert den eingerasteten Startpunkt mit; leer = kein Weg in der Nähe. */
  show_locations: true;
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
    minutes > timeMax ||
    minutes % TIME_STEP !== 0
  ) {
    throw new InvalidRequestError('Ungültige Reisezeit');
  }
  const req: IsochroneRequest = {
    locations: [{ lat: start.lat, lon: start.lon, search_cutoff: SEARCH_CUTOFF_M }],
    costing: mode.costing,
    ...(mode.costing === 'pedestrian'
      ? { costing_options: { pedestrian: { max_hiking_difficulty: MAX_HIKING_DIFFICULTY } } }
      : {}),
    contours: [{ time: minutes }],
    polygons: true,
    denoise: DENOISE,
    generalize: GENERALIZE_M,
    reverse,
    show_locations: true,
  };
  if (new TextEncoder().encode(JSON.stringify(req)).length > MAX_REQUEST_BYTES) {
    throw new InvalidRequestError('Anfrage zu gross');
  }
  return req;
}
