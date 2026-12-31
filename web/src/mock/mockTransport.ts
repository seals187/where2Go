/**
 * Nur für Schritt 2 (W2G_MOCK=1): beantwortet Abfragen mit gespeicherten Beispielantworten
 * im Valhalla-Format. Die Fläche (Langnau, 30 min) wird zum Startpunkt verschoben und
 * nach der Reisezeit skaliert. Kein echtes Routing!
 */
import { DEFAULT_START } from '../config';
import type { Transport } from '../isochrone';
import auto from './auto-langnau-30.json';
import bicycle from './bicycle-langnau-30.json';
import pedestrian from './pedestrian-langnau-30.json';

const fixtures: Record<string, typeof auto> = { auto, bicycle, pedestrian };

export const mockTransport: Transport = (req, signal) =>
  new Promise((resolve, reject) => {
    const delay = 250 + Math.random() * 700;
    const timer = setTimeout(() => {
      const fc = structuredClone(fixtures[req.costing]);
      const { lat, lon } = req.locations[0];
      const k = req.contours[0].time / 30;
      for (const f of fc.features) {
        f.geometry.coordinates = f.geometry.coordinates.map((ring) =>
          ring.map(([x, y]) => [
            lon + (x - DEFAULT_START.lon) * k,
            lat + (y - DEFAULT_START.lat) * k,
          ]),
        );
        f.properties.contour = req.contours[0].time;
      }
      resolve({ status: 200, body: fc });
    }, delay);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
