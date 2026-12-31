/**
 * Ortssuche über den SearchServer von api3.geo.admin.ch (ohne API-Schlüssel).
 * Die Antworten enthalten HTML-Tags (<b>, <i>) – sie werden nur als Text verwendet.
 */
import { SEARCH_URL } from './config';

export interface SearchHit {
  label: string;
  lat: number;
  lon: number;
  zoom: number;
}

/** Entfernt alle Tags und liefert reinen Text. DOMParser führt keine Skripte aus und lädt nichts. */
export function stripTags(html: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  doc.body.querySelectorAll('script, style').forEach((el) => el.remove());
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function buildSearchUrl(text: string): string {
  const params = new URLSearchParams({
    searchText: text.slice(0, 100),
    type: 'locations',
    sr: '4326',
    limit: '8',
  });
  return `${SEARCH_URL}?${params}`;
}

export function parseSearchResults(body: unknown): SearchHit[] {
  const results =
    body && typeof body === 'object' && Array.isArray((body as { results?: unknown }).results)
      ? ((body as { results: { attrs?: Record<string, unknown> }[] }).results)
      : [];
  const hits: SearchHit[] = [];
  for (const r of results) {
    const a = r.attrs;
    if (!a) continue;
    const lat = Number(a.lat);
    const lon = Number(a.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const label = stripTags(String(a.label ?? ''));
    if (!label) continue;
    const origin = String(a.origin ?? '');
    const zoom = origin === 'address' ? 16 : origin === 'gazetteer' ? 14 : 12;
    hits.push({ label, lat, lon, zoom });
  }
  return hits;
}

export async function searchPlaces(text: string, signal: AbortSignal): Promise<SearchHit[]> {
  const res = await fetch(buildSearchUrl(text), { signal });
  if (!res.ok) throw new Error(`Suche: HTTP ${res.status}`);
  return parseSearchResults(await res.json());
}
