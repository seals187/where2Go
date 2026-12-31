import { describe, expect, it } from 'vitest';
import { DEFAULT_START, DEFAULT_TIME } from '../src/config';
import { defaultState, parseHash, serializeHash } from '../src/hash';

describe('Link im URL-Hash', () => {
  it('Standard ohne Hash: Emmental, 30 min, alles sichtbar', () => {
    const s = parseHash('');
    expect(s.start).toEqual(DEFAULT_START);
    expect(s.minutes).toBe(DEFAULT_TIME);
    expect(s.visible).toEqual({ fuss: true, velo: true, auto: true });
    expect(s.reverse).toBe(false);
  });

  it('Hin und zurück ergibt denselben Zustand', () => {
    const s = defaultState();
    s.start = { lat: 46.02071, lon: 7.74912 };
    s.minutes = 60;
    s.visible = { fuss: false, velo: true, auto: true };
    s.reverse = true;
    const h = serializeHash(s);
    expect(h).toBe('#p=46.02071,7.74912&t=60&m=va&r=1');
    expect(parseHash(h)).toEqual(s);
  });

  it('rundet Koordinaten auf 5 Stellen', () => {
    expect(parseHash('#p=46.123456789,7.987654321').start).toEqual({ lat: 46.12346, lon: 7.98765 });
  });

  it('Zeit wird auf Viertelstunden und 15..Obergrenze (Vorgabe 240) begrenzt', () => {
    expect(parseHash('#t=33').minutes).toBe(30);
    expect(parseHash('#t=40').minutes).toBe(45);
    expect(parseHash('#t=0').minutes).toBe(15);
    expect(parseHash('#t=999').minutes).toBe(240);
    expect(parseHash('#t=-5').minutes).toBe(DEFAULT_TIME);
    expect(parseHash('#t=abc').minutes).toBe(DEFAULT_TIME);
  });

  it('Startpunkt weit ausserhalb der Schweiz wird ignoriert', () => {
    expect(parseHash('#p=52.52,13.40').start).toEqual(DEFAULT_START);
    expect(parseHash('#p=NaN,7').start).toEqual(DEFAULT_START);
    expect(parseHash('#p=46.9').start).toEqual(DEFAULT_START);
  });

  it('keine Verkehrsmittel sichtbar wird als "-" gespeichert', () => {
    const s = defaultState();
    s.visible = { fuss: false, velo: false, auto: false };
    expect(serializeHash(s)).toContain('&m=-&');
    expect(parseHash(serializeHash(s)).visible).toEqual(s.visible);
  });

  it('ungültige Teile fallen einzeln zurück, gültige bleiben', () => {
    const s = parseHash('#p=46.5,8.0&t=15&m=xyz&r=7');
    expect(s.start).toEqual({ lat: 46.5, lon: 8 });
    expect(s.minutes).toBe(15);
    expect(s.visible).toEqual({ fuss: true, velo: true, auto: true });
    expect(s.reverse).toBe(false);
  });

  it('überlange Hashes werden ignoriert', () => {
    expect(parseHash('#p=46.5,8.0&x=' + 'a'.repeat(500))).toEqual(defaultState());
  });
});
