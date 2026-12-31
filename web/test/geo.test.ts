import { describe, expect, it } from 'vitest';
import { areaKm2, formatArea, labelAnchor, pointInArea, touchesBoundary, type AreaGeometry } from '../src/geo';
import { LruCache } from '../src/isochrone';

/** Quadrat von ca. 1 km × 1 km bei Langnau */
const dLat = 1 / 110.574;
const dLon = 1 / (111.32 * Math.cos((46.94 * Math.PI) / 180));
const square = (lon: number, lat: number, k = 1): AreaGeometry => ({
  type: 'Polygon',
  coordinates: [[[lon, lat], [lon + k * dLon, lat], [lon + k * dLon, lat + k * dLat], [lon, lat + k * dLat], [lon, lat]]],
});

describe('Fläche und Datengrenze', () => {
  it('1 km² Quadrat ≈ 1 km²', () => {
    expect(areaKm2(square(7.78, 46.94))).toBeCloseTo(1, 1);
  });

  it('Löcher werden abgezogen, MultiPolygon summiert', () => {
    const outer = square(7.78, 46.94, 2) as { coordinates: number[][][] };
    const hole = square(7.78 + 0.5 * dLon, 46.94 + 0.5 * dLat) as { coordinates: number[][][] };
    const withHole = { type: 'Polygon', coordinates: [outer.coordinates[0], hole.coordinates[0]] } as AreaGeometry;
    expect(areaKm2(withHole)).toBeCloseTo(3, 1);
    const multi = { type: 'MultiPolygon', coordinates: [outer.coordinates, hole.coordinates] } as AreaGeometry;
    expect(areaKm2(multi)).toBeCloseTo(5, 1);
  });

  it('formatArea mit «ca.» und Schweizer Zahlen', () => {
    expect(formatArea(11.4)).toBe('ca. 11 km²');
    expect(formatArea(3.27)).toBe('ca. 3.3 km²');
    expect(formatArea(0.05)).toBe('ca. < 0.1 km²');
    expect(formatArea(1234)).toMatch(/^ca\. 1.234 km²$/);
  });

  const boundary: AreaGeometry = {
    type: 'Polygon',
    coordinates: [[[5.8, 45.7], [10.6, 45.7], [10.6, 47.9], [5.8, 47.9], [5.8, 45.7]]],
  };

  it('Punkt in / ausserhalb der Daten', () => {
    expect(pointInArea({ lat: 46.94, lon: 7.78 }, boundary)).toBe(true);
    expect(pointInArea({ lat: 48.5, lon: 7.78 }, boundary)).toBe(false);
  });

  it('Fläche am Rand der Daten wird erkannt', () => {
    expect(touchesBoundary(square(7.78, 46.94), boundary)).toBe(false);
    expect(touchesBoundary(square(10.59, 46.5), boundary)).toBe(true);
  });

  it('LRU-Zwischenspeicher verdrängt den ältesten Eintrag', () => {
    const c = new LruCache<number>(2);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    expect(c.size).toBe(2);
  });
});

describe('Beschriftung der Flächen', () => {
  // Quadrat 7..8 / 46..47 und eine kleine Insel weiter östlich
  const square: [number, number][] = [[7, 46], [8, 46], [8, 47], [7, 47], [7, 46]];
  const island: [number, number][] = [[9, 46], [9.01, 46], [9.01, 46.01], [9, 46]];
  const g = { type: 'MultiPolygon' as const, coordinates: [[island], [square]] };

  it('Richtung an der grössten Teilfläche', () => {
    expect(labelAnchor(g, 'south')?.[1]).toBe(46);
    expect(labelAnchor(g, 'east')?.[0]).toBe(8);
    expect(labelAnchor(g, 'northeast')).toEqual([8, 47]);
  });

  it('nur Punkte im sichtbaren Ausschnitt, sonst der ganze Rand', () => {
    expect(labelAnchor(g, 'east', [6.5, 45.5, 7.5, 47.5])?.[0]).toBe(7);
    expect(labelAnchor(g, 'east', [0, 0, 1, 1])?.[0]).toBe(8);
  });
});
