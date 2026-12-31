/** Abfrage der Isochronen: Grenzen prüfen, Zwischenspeicher, Abbruch, Fehlerzuordnung. */
import { ISOCHRONE_URL, type Mode } from './config';
import { classifyResponse, IsochroneError } from './errors';
import { areaKm2, type AreaGeometry, type PolygonCoords } from './geo';
import type { LatLon } from './hash';
import { buildIsochroneRequest, InvalidRequestError, type IsochroneRequest } from './limits';

export interface IsoResult {
  geometry: AreaGeometry;
  areaKm2: number;
}

export interface TransportResponse {
  status: number;
  body: unknown;
}
/** Schickt die Anfrage ab. Austauschbar für Tests und Beispielantworten. */
export type Transport = (req: IsochroneRequest, signal: AbortSignal) => Promise<TransportResponse>;

export const httpTransport: Transport = async (req, signal) => {
  let res: Response;
  try {
    res = await fetch(ISOCHRONE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
      signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new IsochroneError('service-down', String(e));
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    body = null;
  }
  return { status: res.status, body };
};

/** Kleiner LRU-Zwischenspeicher im Speicher des Browsers. */
export class LruCache<V> {
  private map = new Map<string, V>();
  constructor(private max: number) {}
  get(key: string): V | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, v: V): void {
    this.map.delete(key);
    this.map.set(key, v);
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
  get size(): number {
    return this.map.size;
  }
}

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** Sammelt alle Polygone der Antwort zu einem MultiPolygon und rundet die Koordinaten. */
export function parseIsochroneBody(body: unknown): AreaGeometry | null {
  const features =
    body && typeof body === 'object' && Array.isArray((body as { features?: unknown }).features)
      ? ((body as { features: unknown[] }).features as { geometry?: { type?: string; coordinates?: unknown } }[])
      : [];
  const polys: PolygonCoords[] = [];
  for (const f of features) {
    const g = f?.geometry;
    if (!g || !Array.isArray(g.coordinates)) continue;
    const list =
      g.type === 'Polygon'
        ? [g.coordinates as PolygonCoords]
        : g.type === 'MultiPolygon'
          ? (g.coordinates as PolygonCoords[])
          : [];
    for (const poly of list) {
      polys.push(poly.map((ring) => ring.map(([lon, lat]) => [round5(lon), round5(lat)])));
    }
  }
  const nonEmpty = polys.filter((p) => p.length > 0 && p[0].length >= 4);
  return nonEmpty.length ? { type: 'MultiPolygon', coordinates: nonEmpty } : null;
}

/**
 * Valhalla meldet bei einem Startpunkt ohne Weg im Fangradius (z. B. im See) keinen Fehler,
 * sondern ein winziges Ersatz-Polygon. Erkennbar ist das am leeren «snapped»-MultiPoint,
 * den Valhalla mit show_locations mitliefert. Fehlt das Feature ganz, gilt der Punkt als gefunden.
 */
export function startNotSnapped(body: unknown): boolean {
  const features =
    body && typeof body === 'object' && Array.isArray((body as { features?: unknown }).features)
      ? ((body as { features: unknown[] }).features as {
          properties?: { type?: unknown };
          geometry?: { type?: string; coordinates?: unknown };
        }[])
      : [];
  const snapped = features.find(
    (f) => f?.properties?.type === 'snapped' && f.geometry?.type === 'MultiPoint',
  );
  return !!snapped && Array.isArray(snapped.geometry?.coordinates) && snapped.geometry.coordinates.length === 0;
}

export const cacheKey = (mode: Mode, start: LatLon, minutes: number, reverse: boolean) =>
  `${mode.costing}|${round5(start.lat)}|${round5(start.lon)}|${minutes}|${reverse ? 1 : 0}`;

export class IsochroneClient {
  private cache = new LruCache<IsoResult>(60);
  constructor(private transport: Transport) {}

  /** Wirft IsochroneError (verständlicher Fehler) oder AbortError (veraltete Abfrage). */
  async get(
    mode: Mode,
    start: LatLon,
    minutes: number,
    reverse: boolean,
    signal: AbortSignal,
  ): Promise<IsoResult> {
    const key = cacheKey(mode, start, minutes, reverse);
    const hit = this.cache.get(key);
    if (hit) return hit;

    let req: IsochroneRequest;
    try {
      req = buildIsochroneRequest(mode, start, minutes, reverse);
    } catch (e) {
      if (e instanceof InvalidRequestError) throw new IsochroneError('invalid', e.message);
      throw e;
    }

    const { status, body } = await this.transport(req, signal);
    if (status !== 200) throw new IsochroneError(classifyResponse(status, body), `HTTP ${status}`);
    if (startNotSnapped(body)) throw new IsochroneError('no-road');
    const geometry = parseIsochroneBody(body);
    if (!geometry) throw new IsochroneError('no-result');
    const result = { geometry, areaKm2: areaKm2(geometry) };
    this.cache.set(key, result);
    return result;
  }
}
