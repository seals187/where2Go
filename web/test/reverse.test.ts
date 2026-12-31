import { describe, expect, it } from 'vitest';
import {
  buildIdentifyUrl,
  formatCoords,
  pickArea,
  pickBuildingAddress,
  pickLocality,
} from '../src/reverse';
// Echte Antworten von api3.geo.admin.ch
import gemeindeBaerau from './fixtures/gemeinde-baerau.json';
import gemeindeThunersee from './fixtures/gemeinde-thunersee.json';
import gwr from './fixtures/gwr-langnau.json';
import plz from './fixtures/plz-baerau.json';

const langnau = { lat: 46.94104, lon: 7.78409 };

describe('Adresse zum Startpunkt', () => {
  it('nächstes Gebäude mit Adresse, PLZ und Ort', () => {
    expect(pickBuildingAddress(gwr, langnau)).toMatch(/^[^,]+ \d+[a-z]?, 3550 Langnau im Emmental$/);
  });

  it('nimmt das nächstgelegene Gebäude', () => {
    const body = {
      results: [
        { attributes: { strname_deinr: 'Weit 1', plz_plz6: '3550/355000', ggdename: 'A' }, geometry: { x: 7.79, y: 46.95 } },
        { attributes: { strname_deinr: 'Nah 2', plz_plz6: '3550/355000', ggdename: 'A' }, geometry: { x: 7.7841, y: 46.9411 } },
        { attributes: { strname_deinr: '', ggdename: 'ohne Adresse' }, geometry: { x: 7.78409, y: 46.94104 } },
      ],
    };
    expect(pickBuildingAddress(body, langnau)).toBe('Nah 2, 3550 A');
  });

  it('Ortschaft mit PLZ, wenn kein Gebäude in der Nähe ist', () => {
    expect(pickBuildingAddress({ results: [] }, langnau)).toBeNull();
    expect(pickLocality(plz)).toBe('bei 3552 Bärau');
  });

  it('See und Gemeinde', () => {
    expect(pickArea(gemeindeThunersee)).toBe('Thunersee');
    expect(pickArea(gemeindeBaerau)).toBe('Gemeinde Langnau im Emmental');
    expect(pickArea({ results: [] })).toBeNull();
  });

  it('kaputte Antworten führen zu keinem Treffer', () => {
    for (const b of [null, 'x', {}, { results: 'x' }, { results: [{}] }]) {
      expect(pickBuildingAddress(b, langnau)).toBeNull();
      expect(pickLocality(b)).toBeNull();
      expect(pickArea(b)).toBeNull();
    }
  });

  it('URL: Punkt, Ebene und Toleranz', () => {
    const u = new URL(buildIdentifyUrl('ch.bfs.gebaeude_wohnungs_register', langnau, 25));
    expect(u.hostname).toBe('api3.geo.admin.ch');
    expect(u.searchParams.get('geometry')).toBe('7.78409,46.94104');
    expect(u.searchParams.get('layers')).toBe('all:ch.bfs.gebaeude_wohnungs_register');
    expect(u.searchParams.get('tolerance')).toBe('25');
    expect(formatCoords(langnau)).toBe('46.94104, 7.78409');
  });
});
