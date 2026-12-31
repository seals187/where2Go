import { afterEach, describe, expect, it } from 'vitest';
import { modeById } from '../src/config';
import {
  buildIsochroneRequest,
  clampTime,
  getTimeMax,
  InvalidRequestError,
  MAX_REQUEST_BYTES,
  setTimeMax,
} from '../src/limits';

const walk = modeById('fuss');
const p = { lat: 46.94104, lon: 7.78409 };

describe('Eingabegrenzen', () => {
  afterEach(() => setTimeMax(undefined));

  it('clampTime', () => {
    expect(clampTime(5)).toBe(15);
    expect(clampTime(15)).toBe(15);
    expect(clampTime(22)).toBe(15);
    expect(clampTime(23)).toBe(30);
    expect(clampTime(45)).toBe(45);
    expect(clampTime(121)).toBe(120);
    expect(clampTime(999)).toBe(240);
    expect(clampTime(-1)).toBe(15);
    expect(clampTime(Number.NaN)).toBe(15);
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

  it.each([0, 5, 10, 25, 255, 600, 30.5, Number.NaN])('Zeit %s wird abgelehnt', (t) => {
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

  it('Grenzwerte 15 und 240 (Vorgabe) sind erlaubt', () => {
    expect(() => buildIsochroneRequest(walk, p, 15, false)).not.toThrow();
    expect(() => buildIsochroneRequest(walk, p, 240, false)).not.toThrow();
  });

  it('Obergrenze aus der .env: Vorgabe 240, höchstens 480, ungültig = 240', () => {
    expect(getTimeMax()).toBe(240);
    expect(setTimeMax(480)).toBe(480);
    expect(() => buildIsochroneRequest(walk, p, 480, false)).not.toThrow();
    expect(clampTime(999)).toBe(480);
    expect(setTimeMax(1000)).toBe(480);
    expect(setTimeMax(120)).toBe(120);
    expect(() => buildIsochroneRequest(walk, p, 135, false)).toThrow(InvalidRequestError);
    expect(setTimeMax(0)).toBe(15);
    expect(setTimeMax(250)).toBe(240); // abgerundet, nie über dem Server-Limit
    expect(setTimeMax('480')).toBe(240); // nur Zahlen gelten
    expect(setTimeMax(undefined)).toBe(240);
    expect(setTimeMax(Number.NaN)).toBe(240);
  });
});
