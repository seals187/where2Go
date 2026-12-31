/**
 * Nur für die Entwicklung ohne Valhalla (W2G_MOCK=1): beantwortet Abfragen mit gespeicherten
 * echten Valhalla-Antworten (Langnau i. E., 30 min). Die Fläche wird zum Startpunkt verschoben
 * und nach der Reisezeit skaliert. Kein echtes Routing!
 */
import { DEFAULT_START } from '../config';
import type { Transport } from '../isochrone';
import auto from './auto-langnau-30.json';
import bicycle from './bicycle-langnau-30.json';
import pedestrian from './pedestrian-langnau-30.json';

type Pos = [number, number];
interface Feature {
  geometry: { type: string; coordinates: unknown };
  properties: Record<string, unknown>;
}
const fixtures: Record<string, { features: unknown[] }> = { auto, bicycle, pedestrian };

export const mockTransport: Transport = (req, signal) =>
  new Promise((resolve, reject) => {
    const delay = 250 + Math.random() * 700;
    const timer = setTimeout(() => {
      const { lat, lon } = req.locations[0];
      const k = req.contours[0].time / 30;
      const move = ([x, y]: Pos): Pos => [
        lon + (x - DEFAULT_START.lon) * k,
        lat + (y - DEFAULT_START.lat) * k,
      ];
      const features = (structuredClone(fixtures[req.costing].features) as Feature[])
        .filter((f) => f.geometry.type === 'Polygon')
        .map((f) => ({
          ...f,
          geometry: {
            type: 'Polygon',
            coordinates: (f.geometry.coordinates as Pos[][]).map((ring) => ring.map(move)),
          },
          properties: { ...f.properties, contour: req.contours[0].time },
        }));
      resolve({ status: 200, body: { type: 'FeatureCollection', features } });
    }, delay);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
