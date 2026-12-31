/**
 * Adresse zum Startpunkt (bei Kartenklick, Pin ziehen, «Mein Standort», geöffnetem Link).
 * Über die Identify-Schnittstelle von api3.geo.admin.ch, ohne API-Schlüssel:
 *  1. nächstes Gebäude mit Adresse aus dem Gebäude- und Wohnungsregister (GWR), Umkreis ~25 m
 *  2. sonst Ortschaft mit Postleitzahl (amtliches Ortschaftenverzeichnis)
 *  3. sonst Gemeinde- oder Seegebiet (swissBOUNDARIES3D), z. B. «Thunersee»
 * Antworten werden nur als Text verwendet.
 */
import type { LatLon } from './hash';

export const IDENTIFY_URL = 'https://api3.geo.admin.ch/rest/services/api/MapServer/identify';
const GWR = 'ch.bfs.gebaeude_wohnungs_register';
const PLZ = 'ch.swisstopo-vd.ortschaftenverzeichnis_plz';
const GEMEINDE = 'ch.swisstopo.swissboundaries3d-gemeinde-flaeche.fill';

/** Identify-URL. Ausschnitt ±0.005° auf 1000 px: 1 px ≈ 1 m, Toleranz also in etwa Metern. */
export function buildIdentifyUrl(
  layer: string,
  p: LatLon,
  toleranceM: number,
  extra: Record<string, string> = {},
): string {
  const d = 0.005;
  const params = new URLSearchParams({
    geometryType: 'esriGeometryPoint',
    geometry: `${p.lon},${p.lat}`,
    sr: '4326',
    layers: `all:${layer}`,
    tolerance: String(toleranceM),
    mapExtent: [p.lon - d, p.lat - d, p.lon + d, p.lat + d].join(','),
    imageDisplay: '1000,1000,96',
    returnGeometry: layer === GWR ? 'true' : 'false',
    lang: 'de',
    ...extra,
  });
  return `${IDENTIFY_URL}?${params}`;
}

type Attrs = Record<string, unknown>;
interface IdentifyResult {
  attributes?: Attrs;
  geometry?: { x?: number; y?: number };
}

const results = (body: unknown): IdentifyResult[] =>
  body && typeof body === 'object' && Array.isArray((body as { results?: unknown }).results)
    ? ((body as { results: IdentifyResult[] }).results)
    : [];

const str = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

/** Nächstes Gebäude mit Strasse und Hausnummer → «Bernstrasse 7a, 3550 Langnau im Emmental». */
export function pickBuildingAddress(body: unknown, p: LatLon): string | null {
  let best: { d: number; text: string } | null = null;
  for (const r of results(body)) {
    const a = r.attributes ?? {};
    const street = str(a.strname_deinr);
    if (!street) continue;
    const plz = str(a.plz_plz6).split('/')[0];
    const place = str(a.ggdename);
    const text = [street, [plz, place].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const x = r.geometry?.x;
    const y = r.geometry?.y;
    const d =
      typeof x === 'number' && typeof y === 'number'
        ? ((x - p.lon) * Math.cos((p.lat * Math.PI) / 180)) ** 2 + (y - p.lat) ** 2
        : Number.POSITIVE_INFINITY;
    if (!best || d < best.d) best = { d, text };
  }
  return best?.text ?? null;
}

/** Ortschaft → «bei 3552 Bärau». */
export function pickLocality(body: unknown): string | null {
  const a = results(body)[0]?.attributes;
  if (!a) return null;
  const name = str(a.langtext);
  return name ? `bei ${[str(a.plz), name].filter(Boolean).join(' ')}` : null;
}

/** Gemeinde- oder Seegebiet → «Thunersee» bzw. «Gemeinde Trub». */
export function pickArea(body: unknown): string | null {
  const a = results(body)[0]?.attributes;
  const name = a ? str(a.gemname) : '';
  if (!name) return null;
  return /see/.test(str(a?.objektart_lookup)) || /see$/i.test(name) ? name : `Gemeinde ${name}`;
}

export const formatCoords = (p: LatLon) => `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Bezeichnung des Punktes; Koordinaten, wenn nichts gefunden wird oder der Dienst nicht antwortet. */
export async function describePoint(p: LatLon, signal: AbortSignal): Promise<string> {
  try {
    // Gemeindegrenzen gibt es pro Jahr: den letzten abgeschlossenen Stand nehmen.
    const year = String(new Date().getFullYear() - 1);
    // Alle drei parallel; ein ausgefallener Dienst verhindert die anderen Treffer nicht.
    const [gwr, plz, area] = await Promise.all(
      [
        buildIdentifyUrl(GWR, p, 25, { limit: '10' }),
        buildIdentifyUrl(PLZ, p, 0),
        buildIdentifyUrl(GEMEINDE, p, 0, { timeInstant: year }),
      ].map((u) => getJson(u, signal).catch((e: unknown) => {
        if (signal.aborted) throw e;
        return null;
      })),
    );
    return pickBuildingAddress(gwr, p) ?? pickLocality(plz) ?? pickArea(area) ?? formatCoords(p);
  } catch (e) {
    if (signal.aborted) throw e;
    return formatCoords(p);
  }
}
