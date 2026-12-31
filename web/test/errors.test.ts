import { describe, expect, it } from 'vitest';
import { modeById } from '../src/config';
import { classifyResponse, globalMessage, IsochroneError, modeMessage } from '../src/errors';
import { IsochroneClient, parseIsochroneBody, startNotSnapped, type Transport } from '../src/isochrone';
import fixture from '../src/mock/pedestrian-langnau-30.json';
import lake from './fixtures/valhalla-thunersee-pedestrian-30.json';

const walk = modeById('fuss');
const p = { lat: 46.94104, lon: 7.78409 };
const signal = () => new AbortController().signal;

const respond = (status: number, body: unknown): Transport => async () => ({ status, body });

async function kindOf(t: Transport): Promise<string> {
  try {
    await new IsochroneClient(t).get(walk, p, 30, false, signal());
    return 'ok';
  } catch (e) {
    return e instanceof IsochroneError ? e.kind : 'other';
  }
}

describe('Fehlerfälle', () => {
  it('Startpunkt im See / kein Weg (Valhalla 171)', async () => {
    const body = { error_code: 171, error: 'No suitable edges near location', status_code: 400 };
    expect(classifyResponse(400, body)).toBe('no-road');
    expect(await kindOf(respond(400, body))).toBe('no-road');
  });

  it('Startpunkt im See: echte Valhalla-Antwort mit leerem «snapped» = kein Weg', async () => {
    expect(startNotSnapped(lake)).toBe(true);
    expect(startNotSnapped(fixture)).toBe(false);
    expect(startNotSnapped({ features: [] })).toBe(false);
    expect(await kindOf(respond(200, lake))).toBe('no-road');
  });

  it('Punkt- und MultiPoint-Features zählen nicht zur Fläche', () => {
    const g = parseIsochroneBody(fixture);
    expect(g?.type).toBe('MultiPolygon');
    expect(g?.coordinates.length).toBe(1);
  });

  it('Valhalla läuft nicht (502/503/504 vom Proxy)', async () => {
    for (const s of [502, 503, 504]) expect(await kindOf(respond(s, null))).toBe('service-down');
  });

  it('Netzwerkfehler wird zu «nicht erreichbar»', async () => {
    const t: Transport = async () => {
      throw new IsochroneError('service-down');
    };
    expect(await kindOf(t)).toBe('service-down');
  });

  it('Anfrage zu gross (413) oder falsche Methode (405)', async () => {
    expect(await kindOf(respond(413, null))).toBe('invalid');
    expect(await kindOf(respond(405, null))).toBe('invalid');
  });

  it('leere Antwort = kein Ergebnis', async () => {
    expect(await kindOf(respond(200, { type: 'FeatureCollection', features: [] }))).toBe('no-result');
    expect(await kindOf(respond(200, { features: [{ geometry: { type: 'LineString', coordinates: [] } }] }))).toBe('no-result');
    expect(await kindOf(respond(200, 'kaputt'))).toBe('no-result');
  });

  it('gültige Antwort liefert Fläche, zweite Abfrage aus dem Zwischenspeicher', async () => {
    let calls = 0;
    const t: Transport = async () => {
      calls++;
      return { status: 200, body: fixture };
    };
    const c = new IsochroneClient(t);
    const r1 = await c.get(walk, p, 30, false, signal());
    const r2 = await c.get(walk, p, 30, false, signal());
    expect(r1.areaKm2).toBeGreaterThan(5);
    expect(r2).toBe(r1);
    expect(calls).toBe(1);
    await c.get(walk, p, 30, true, signal());
    expect(calls).toBe(2);
  });

  it('ungültige Zeit erreicht den Server nie', async () => {
    let calls = 0;
    const c = new IsochroneClient(async () => {
      calls++;
      return { status: 200, body: fixture };
    });
    await expect(c.get(walk, p, 999, false, signal())).rejects.toMatchObject({ kind: 'invalid' });
    expect(calls).toBe(0);
  });

  it('Meldungen sind verständlich und auf Deutsch (ss statt ß)', () => {
    for (const k of ['outside-data', 'no-road', 'no-result', 'service-down', 'no-data', 'invalid', 'unknown'] as const) {
      expect(globalMessage(k)).not.toMatch(/ß/);
      expect(modeMessage(k, walk)).toMatch(/^Zu Fuss: /);
    }
    expect(globalMessage('no-road')).toMatch(/See/);
    expect(globalMessage('outside-data')).toMatch(/ausserhalb/);
    expect(globalMessage('no-data')).toMatch(/aufgebaut/);
  });
});
