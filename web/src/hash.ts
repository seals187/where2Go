/**
 * Teilbarer Link: Startpunkt, Zeit und Einstellungen im URL-Hash.
 * Format: #p=46.94104,7.78409&t=30&m=fva&r=0
 *   p = Breite,Länge (5 Nachkommastellen ≈ 1 m)
 *   t = Minuten (15..Obergrenze, Vorgabe 240, Schritte à 15)
 *   m = sichtbare Verkehrsmittel (f = zu Fuss, v = Velo, a = Auto)
 *   r = 1 → «Wer erreicht mich?»
 */
import { ACCEPT_BOUNDS, DEFAULT_START, DEFAULT_TIME, MODES, type ModeId } from './config';
import { clampTime } from './limits';

export interface LatLon {
  lat: number;
  lon: number;
}

export interface AppState {
  start: LatLon;
  minutes: number;
  visible: Record<ModeId, boolean>;
  reverse: boolean;
}

export const defaultState = (): AppState => ({
  start: { ...DEFAULT_START },
  minutes: DEFAULT_TIME,
  visible: { fuss: true, velo: true, auto: true },
  reverse: false,
});

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

export function isAcceptedPoint(p: LatLon): boolean {
  return (
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lon) &&
    p.lat >= ACCEPT_BOUNDS.minLat &&
    p.lat <= ACCEPT_BOUNDS.maxLat &&
    p.lon >= ACCEPT_BOUNDS.minLon &&
    p.lon <= ACCEPT_BOUNDS.maxLon
  );
}

export function serializeHash(s: AppState): string {
  const modes = MODES.filter((m) => s.visible[m.id])
    .map((m) => m.key)
    .join('');
  return (
    `#p=${round5(s.start.lat)},${round5(s.start.lon)}` +
    `&t=${s.minutes}&m=${modes || '-'}&r=${s.reverse ? 1 : 0}`
  );
}

/** Liest den Hash. Ungültige oder fehlende Teile fallen einzeln auf den Standard zurück. */
export function parseHash(hash: string): AppState {
  const s = defaultState();
  const raw = hash.replace(/^#/, '');
  if (raw.length === 0 || raw.length > 200) return s;
  const params = new URLSearchParams(raw);

  const p = params.get('p');
  if (p && /^-?\d{1,3}(\.\d+)?,-?\d{1,3}(\.\d+)?$/.test(p)) {
    const [lat, lon] = p.split(',').map(Number);
    const point = { lat: round5(lat), lon: round5(lon) };
    if (isAcceptedPoint(point)) s.start = point;
  }

  const t = params.get('t');
  if (t && /^\d{1,4}$/.test(t)) s.minutes = clampTime(Number(t));

  const m = params.get('m');
  if (m !== null && /^([fva]{1,3}|-)$/.test(m)) {
    for (const mode of MODES) s.visible[mode.id] = m.includes(mode.key);
  }

  s.reverse = params.get('r') === '1';
  return s;
}
