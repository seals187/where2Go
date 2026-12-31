import { describe, expect, it } from 'vitest';
import { buildSearchUrl, parseSearchResults, stripTags } from '../src/search';

describe('Ortssuche', () => {
  it('entfernt Tags aus den Labels', () => {
    expect(stripTags('<b>Langnau im Emmental (BE)</b>')).toBe('Langnau im Emmental (BE)');
    expect(stripTags('<i>Ort</i> <b>Lüderenalp</b> (BE)')).toBe('Ort Lüderenalp (BE)');
  });

  it('bösartige Labels werden reiner Text, kein Element, kein Skript', () => {
    const evil = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>Bern';
    const text = stripTags(evil);
    expect(text).toBe('Bern');
    expect(text).not.toContain('<');
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it('wertet Antworten aus und überspringt Unbrauchbares', () => {
    const hits = parseSearchResults({
      results: [
        { attrs: { label: '<b>Langnau im Emmental (BE)</b>', lat: 46.95, lon: 7.8, origin: 'gg25' } },
        { attrs: { label: '<b>Kaputt</b>', lat: 'x', lon: 7.8 } },
        { attrs: { label: '', lat: 46, lon: 7 } },
        { nothing: true },
      ],
    });
    expect(hits).toEqual([{ label: 'Langnau im Emmental (BE)', lat: 46.95, lon: 7.8, zoom: 12 }]);
    expect(parseSearchResults(null)).toEqual([]);
  });

  it('Such-URL ohne API-Schlüssel, Länge begrenzt', () => {
    const u = new URL(buildSearchUrl('Langnau i.E. & mehr' + 'x'.repeat(300)));
    expect(u.host).toBe('api3.geo.admin.ch');
    expect(u.searchParams.get('type')).toBe('locations');
    expect(u.searchParams.get('sr')).toBe('4326');
    expect(u.searchParams.get('searchText')!.length).toBe(100);
  });
});
