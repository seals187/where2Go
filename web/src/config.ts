/** Feste Werte der App: Verkehrsmittel, Farben, Grenzen und Startansicht. */

export type ModeId = 'fuss' | 'velo' | 'auto';

export interface Mode {
  id: ModeId;
  /** Kürzel im URL-Hash */
  key: string;
  label: string;
  /** Valhalla-Costing */
  costing: 'pedestrian' | 'bicycle' | 'auto';
  color: string;
}

/** Reihenfolge = Zeichenfolge auf der Karte: Auto unten, dann Velo, zu Fuss oben. */
export const MODES_DRAW_ORDER: readonly ModeId[] = ['auto', 'velo', 'fuss'];

/** Reihenfolge im Bedienfeld. */
export const MODES: readonly Mode[] = [
  { id: 'fuss', key: 'f', label: 'Zu Fuss', costing: 'pedestrian', color: '#0B5C55' },
  { id: 'velo', key: 'v', label: 'Velo', costing: 'bicycle', color: '#6A2BBD' },
  { id: 'auto', key: 'a', label: 'Auto', costing: 'auto', color: '#D9640B' },
];

export const modeById = (id: ModeId): Mode => MODES.find((m) => m.id === id)!;

export const TIME_MIN = 15;
/** Obergrenze der Reisezeit: Vorgabe 240, per .env (W2G_MAX_MINUTES) bis höchstens 480. */
export const TIME_MAX_DEFAULT = 240;
export const TIME_MAX_LIMIT = 480;
export const CONFIG_URL = '/config.json';
/** Regler in Viertelstunden: 15, 30, 45, 60 … */
export const TIME_STEP = 15;
/** Schnellwahl; Werte über der Obergrenze werden ausgeblendet. */
export const TIME_QUICK = [15, 30, 45, 60, 90, 120, 240, 480] as const;

/** Grober Rahmen, in dem ein Startpunkt überhaupt angenommen wird (Schweiz mit Rand). */
export const ACCEPT_BOUNDS = { minLat: 45.5, maxLat: 48.1, minLon: 5.7, maxLon: 10.8 };

/** Startansicht: Emmental, Startpunkt Langnau i. E. */
export const DEFAULT_START = { lat: 46.94104, lon: 7.78409 };
export const DEFAULT_TIME = 30;
export const DEFAULT_ZOOM = 10;

export const STYLE_URL =
  'https://vectortiles.geo.admin.ch/styles/ch.swisstopo.lightbasemap.vt/style.json';
export const SEARCH_URL = 'https://api3.geo.admin.ch/rest/services/api/SearchServer';
export const ISOCHRONE_URL = '/api/isochrone';
export const DATA_INFO_URL = '/data-info.json';

/** Vereinfachung der Flächen durch Valhalla (Meter, Douglas-Peucker). */
export const GENERALIZE_M = 50;
/** Kleine Inseln entfernen (0..1, Valhalla «denoise»). */
export const DENOISE = 0.2;
/**
 * Fangradius (Meter): So weit darf der Startpunkt vom nächsten Weg entfernt sein.
 * Ohne Grenze rastet Valhalla bis zu ~35 km weit ein – ein Punkt mitten im See
 * bekäme dann die Fläche vom Ufer.
 */
export const SEARCH_CUTOFF_M = 500;
/**
 * Zu Fuss: Wege bis SAC-Skala T3 zählen (alle weiss-rot-weissen Bergwanderwege).
 * Valhalla nimmt sonst nur T1 (gelbe Wanderwege); Alpinwege (weiss-blau-weiss) bleiben aussen vor.
 */
export const MAX_HIKING_DIFFICULTY = 3;
