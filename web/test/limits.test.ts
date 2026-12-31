import { describe, expect, it } from 'vitest';
import { modeById } from '../src/config';
import { buildIsochroneRequest, clampTime, InvalidRequestError, MAX_REQUEST_BYTES } from '../src/limits';

const walk = modeById('fuss');
const p = { lat: 46.94104, lon: 7.78409 };

describe('Eingabegrenzen', () => {
  it('clampTime', () => {
    expect(clampTime(5)).toBe(5);
    expect(clampTime(7)).toBe(5);
    expect(clampTime(8)).toBe(10);
    expect(clampTime(121)).toBe(120);
    expect(clampTime(-1)).toBe(5);
    expect(clampTime(Number.NaN)).toBe(5);
  });

  it('gültige Anfrage hat genau einen Ort und eine Kontur', () => {
    const r = buildIsochroneRequest(walk, p, 30, false);
    expect(r).toMatchObject({
      locations: [p],
      costing: 'pedestrian',
      contours: [{ time: 30 }],
      polygons: true,
      reverse: false,
    });
    expect(JSON.stringify(r).length).toBeLessThan(MAX_REQUEST_BYTES);
  });

  it('Fangradius 500 m und eingerasteter Startpunkt werden angefordert', () => {
    const r = buildIsochroneRequest(walk, p, 30, false);
    expect(r.locations[0].search_cutoff).toBe(500);
    expect(r.show_locations).toBe(true);
  });

  it('zu Fuss mit Bergwanderwegen bis T3, andere ohne Wanderoptionen', () => {
    expect(buildIsochroneRequest(walk, p, 30, false).costing_options?.pedestrian.max_hiking_difficulty).toBe(3);
    expect(buildIsochroneRequest(modeById('velo'), p, 30, false).costing_options).toBeUndefined();
  });

  it('reverse wird übergeben («Wer erreicht mich?»)', () => {
    expect(buildIsochroneRequest(modeById('auto'), p, 60, true).reverse).toBe(true);
  });

  it.each([0, 4, 7, 125, 600, 30.5, Number.NaN])('Zeit %s wird abgelehnt', (t) => {
    expect(() => buildIsochroneRequest(walk, p, t, false)).toThrow(InvalidRequestError);
  });

  it.each([
    { lat: 91, lon: 7 },
    { lat: 46, lon: 181 },
    { lat: Number.NaN, lon: 7 },
    { lat: 46, lon: Number.POSITIVE_INFINITY },
  ])('Ort %o wird abgelehnt', (q) => {
    expect(() => buildIsochroneRequest(walk, q, 30, false)).toThrow(InvalidRequestError);
  });

  it('Grenzwerte 5 und 120 sind erlaubt', () => {
    expect(() => buildIsochroneRequest(walk, p, 5, false)).not.toThrow();
    expect(() => buildIsochroneRequest(walk, p, 120, false)).not.toThrow();
  });
});
