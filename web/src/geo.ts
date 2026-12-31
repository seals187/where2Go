/** Geometrie-Hilfen: Fläche in km², Punkt im Datengebiet, Fläche am Rand der Daten. */
import type { LatLon } from './hash';

export type Position = [number, number]; // [lon, lat]
export type Ring = Position[];
export type PolygonCoords = Ring[];

export interface PolygonGeometry {
  type: 'Polygon';
  coordinates: PolygonCoords;
}
export interface MultiPolygonGeometry {
  type: 'MultiPolygon';
  coordinates: PolygonCoords[];
}
export type AreaGeometry = PolygonGeometry | MultiPolygonGeometry;

const EARTH_RADIUS_M = 6378137;
const rad = (d: number) => (d * Math.PI) / 180;

/** Fläche eines Rings auf der Kugel in m² (Verfahren nach Chamberlain & Duquette). */
function ringArea(ring: Ring): number {
  const n = ring.length;
  if (n < 3) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const [lon1, lat1] = ring[i];
    const [lon2, lat2] = ring[(i + 1) % n];
    total += rad(lon2 - lon1) * (2 + Math.sin(rad(lat1)) + Math.sin(rad(lat2)));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

function polygonArea(poly: PolygonCoords): number {
  if (poly.length === 0) return 0;
  let a = ringArea(poly[0]);
  for (let i = 1; i < poly.length; i++) a -= ringArea(poly[i]);
  return Math.max(0, a);
}

const polygonsOf = (g: AreaGeometry): PolygonCoords[] =>
  g.type === 'Polygon' ? [g.coordinates] : g.coordinates;

/** Fläche in km². */
export function areaKm2(g: AreaGeometry): number {
  return polygonsOf(g).reduce((sum, p) => sum + polygonArea(p), 0) / 1e6;
}

/** «ca. 11 km²», unter 10 km² mit einer Nachkommastelle. */
export function formatArea(km2: number): string {
  const nf = new Intl.NumberFormat('de-CH', {
    maximumFractionDigits: km2 < 10 ? 1 : 0,
  });
  const value = km2 > 0 && km2 < 0.1 ? '< 0.1' : nf.format(km2);
  return `ca. ${value} km²`;
}

function pointInRing(p: LatLon, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Liegt der Punkt im Gebiet (Löcher berücksichtigt)? */
export function pointInArea(p: LatLon, g: AreaGeometry): boolean {
  return polygonsOf(g).some(
    (poly) => pointInRing(p, poly[0]) && !poly.slice(1).some((hole) => pointInRing(p, hole)),
  );
}

/** Abstand Punkt–Strecke in Metern (lokal flach gerechnet, genügt für einige km). */
function distToSegmentM(p: Position, a: Position, b: Position): number {
  const kx = Math.cos(rad(p[1])) * 111320;
  const ky = 110540;
  const ax = (a[0] - p[0]) * kx;
  const ay = (a[1] - p[1]) * ky;
  const bx = (b[0] - p[0]) * kx;
  const by = (b[1] - p[1]) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(cx, cy);
}

/**
 * Reicht die Fläche bis an den Rand der Kartendaten?
 * Prüft, ob ein Eckpunkt der Fläche näher als toleranceM an der Datengrenze liegt.
 */
export function touchesBoundary(g: AreaGeometry, boundary: AreaGeometry, toleranceM = 1000): boolean {
  const edges: [Position, Position][] = [];
  for (const poly of polygonsOf(boundary)) {
    const ring = poly[0];
    for (let i = 0; i < ring.length - 1; i++) edges.push([ring[i], ring[i + 1]]);
  }
  const tolDeg = toleranceM / 70000; // grober Vorfilter (1° Länge ≥ 70 km in der Schweiz)
  for (const poly of polygonsOf(g)) {
    for (const p of poly[0]) {
      for (const [a, b] of edges) {
        if (
          p[0] < Math.min(a[0], b[0]) - tolDeg ||
          p[0] > Math.max(a[0], b[0]) + tolDeg ||
          p[1] < Math.min(a[1], b[1]) - tolDeg ||
          p[1] > Math.max(a[1], b[1]) + tolDeg
        ) {
          continue;
        }
        if (distToSegmentM(p, a, b) < toleranceM) return true;
      }
    }
  }
  return false;
}

export type LabelDirection = 'south' | 'northeast' | 'east';

/** Rechteck [West, Süd, Ost, Nord] in Grad. */
export type Bounds = [number, number, number, number];

/**
 * Punkt für die Beschriftung einer Fläche: der äusserste Punkt der grössten Teilfläche in der
 * gewünschten Richtung. Mit bounds zählen nur Punkte im sichtbaren Ausschnitt; liegt keiner
 * darin, wird der ganze Rand genommen.
 */
export function labelAnchor(g: AreaGeometry, dir: LabelDirection, bounds?: Bounds): Position | null {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  let outer: Ring | null = null;
  let best = -1;
  for (const poly of polys) {
    const a = poly[0] ? Math.abs(ringArea(poly[0])) : 0;
    if (a > best) {
      best = a;
      outer = poly[0];
    }
  }
  if (!outer || outer.length === 0) return null;
  const k = Math.cos((outer[0][1] * Math.PI) / 180); // Längengrade auf gleiche Länge wie Breite
  const score = ([lon, lat]: Position) =>
    dir === 'south' ? -lat : dir === 'east' ? lon * k : lon * k + lat;
  const inside = ([lon, lat]: Position) =>
    !bounds || (lon >= bounds[0] && lat >= bounds[1] && lon <= bounds[2] && lat <= bounds[3]);
  const pick = (filter: boolean): Position | null => {
    let top: Position | null = null;
    for (const pt of outer!) {
      if (filter && !inside(pt)) continue;
      if (!top || score(pt) > score(top)) top = pt;
    }
    return top;
  };
  return pick(true) ?? pick(false);
}
