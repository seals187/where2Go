/** Karte: swisstopo Light Base Map, Startpin und Flächen der drei Verkehrsmittel. */
import {
  AttributionControl,
  Map as MlMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl';
// MapLibre 6 lädt den Worker als eigene Datei: von Vite mit ausliefern lassen.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { FeatureCollection, Geometry } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import { DEFAULT_ZOOM, MODES_DRAW_ORDER, STYLE_URL, modeById, type ModeId } from './config';
import { labelAnchor, type AreaGeometry, type Bounds, type LabelDirection } from './geo';
import type { LatLon } from './hash';

setWorkerUrl(workerUrl);

/** Gut sichtbare Meldung anstelle einer leeren Karte. */
export function showMapError(container: HTMLElement, text: string): void {
  let box = container.querySelector<HTMLElement>('.map-error');
  if (!box) {
    box = document.createElement('div');
    box.className = 'map-error';
    box.setAttribute('role', 'alert');
    container.append(box);
  }
  box.textContent = text;
}

export const MSG_NO_WEBGL =
  'Die Karte kann nicht angezeigt werden: Der Browser stellt kein WebGL2 bereit. ' +
  'Bitte Hardwarebeschleunigung bzw. WebGL2 in den Browser-Einstellungen einschalten oder einen anderen Browser verwenden.';
const MSG_NO_STYLE =
  'Die Kartengrundlage von swisstopo lässt sich nicht laden. Besteht eine Internetverbindung? ' +
  'Ein Werbe- oder Inhaltsblocker kann vectortiles.geo.admin.ch ebenfalls sperren.';

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Wo die Beschriftung an der Fläche steht (wie im Entwurf): Fuss unter dem Pin, Velo nordöstlich, Auto östlich. */
const LABEL_DIR: Record<ModeId, LabelDirection> = { fuss: 'south', velo: 'northeast', auto: 'east' };

export class MapView {
  readonly map: MlMap;
  private marker: Marker;
  private labels = new Map<ModeId, { marker: Marker; geometry: AreaGeometry | null; visible: boolean }>();
  readonly ready: Promise<void>;

  constructor(container: HTMLElement, start: LatLon, onPick: (p: LatLon) => void) {
    this.map = new MlMap({
      container,
      style: STYLE_URL,
      center: [start.lon, start.lat],
      zoom: DEFAULT_ZOOM,
      minZoom: 6,
      maxZoom: 18,
      maxBounds: [
        [3.5, 44.8],
        [13.0, 49.0],
      ],
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    this.map.touchZoomRotate.disableRotation();
    // Fehler vor dem ersten Laden (Stil nicht erreichbar) sichtbar machen statt leerer Fläche.
    this.map.on('error', (e) => {
      if (!this.map.loaded() && !this.map.isStyleLoaded()) showMapError(container, MSG_NO_STYLE);
      console.error('Karte:', e.error?.message ?? e);
    });
    this.map.addControl(
      new AttributionControl({
        compact: false,
        customAttribution: [
          '<a href="https://www.swisstopo.admin.ch/" target="_blank" rel="noopener">© swisstopo</a>',
          '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>',
        ],
      }),
      'bottom-right',
    );
    this.map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    this.marker = new Marker({ color: '#1f2328', draggable: true })
      .setLngLat([start.lon, start.lat])
      .addTo(this.map);
    this.marker.getElement().setAttribute('aria-label', 'Startpunkt (ziehen zum Verschieben)');
    this.marker.on('dragend', () => {
      const ll = this.marker.getLngLat();
      onPick({ lat: ll.lat, lon: ll.lng });
    });
    this.map.on('click', (e) => onPick({ lat: e.lngLat.lat, lon: e.lngLat.lng }));

    // Beschriftungen der Flächen: farbige Schilder, nicht anklickbar (Klicks gehen an die Karte).
    for (const id of MODES_DRAW_ORDER) {
      const mode = modeById(id);
      const el = document.createElement('div');
      el.className = `area-label area-label-${id}`;
      el.style.setProperty('--c', mode.color);
      el.textContent = mode.label;
      el.setAttribute('aria-hidden', 'true');
      const marker = new Marker({ element: el, anchor: id === 'fuss' ? 'top' : 'center', offset: id === 'fuss' ? [0, 6] : [0, 0] });
      this.labels.set(id, { marker, geometry: null, visible: true });
    }
    this.map.on('moveend', () => this.placeLabels());
    this.map.on('resize', () => this.placeLabels());

    this.ready = new Promise((resolve) => {
      this.map.on('load', () => {
        this.addIsochroneLayers();
        resolve();
      });
    });
  }

  /**
   * Flächen unter Seen und Ortsnamen einfügen: direkt vor der Wasserfläche des Stils.
   * Fehlt diese Ebene, vor der ersten Beschriftung.
   */
  private addIsochroneLayers(): void {
    const layers = this.map.getStyle().layers ?? [];
    const beforeId =
      layers.find((l) => l.id === 'water')?.id ?? layers.find((l) => l.type === 'symbol')?.id;
    for (const id of MODES_DRAW_ORDER) {
      const color = modeById(id).color;
      this.map.addSource(`iso-${id}`, { type: 'geojson', data: EMPTY });
      this.map.addLayer(
        {
          id: `iso-${id}-fill`,
          type: 'fill',
          source: `iso-${id}`,
          paint: { 'fill-color': color, 'fill-opacity': id === 'auto' ? 0.28 : 0.38 },
        },
        beforeId,
      );
      this.map.addLayer(
        {
          id: `iso-${id}-line`,
          type: 'line',
          source: `iso-${id}`,
          paint: { 'line-color': color, 'line-width': 2, 'line-opacity': 0.9 },
        },
        beforeId,
      );
    }
  }

  setStart(p: LatLon, zoom?: number): void {
    this.marker.setLngLat([p.lon, p.lat]);
    if (zoom !== undefined) {
      this.map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(this.map.getZoom(), zoom) });
    }
  }

  /** Sichtbarer Kartenausschnitt ohne Rand und ohne das Bedienfeld links (Desktop). */
  private visibleBounds(): Bounds {
    const c = this.map.getContainer();
    const w = c.clientWidth;
    const h = c.clientHeight;
    const left = w > 700 ? 380 : 50;
    const sw = this.map.unproject([Math.min(left, w / 2), h - 40]);
    const ne = this.map.unproject([w - 60, 40]);
    return [sw.lng, sw.lat, ne.lng, ne.lat];
  }

  private placeLabels(): void {
    for (const id of this.labels.keys()) this.placeLabel(id);
  }

  /** Nach einer Grössenänderung des Kartenbereichs (z. B. Bedienfeld ein-/ausgeklappt). */
  resize(): void {
    this.map.resize();
  }

  private placeLabel(id: ModeId): void {
    const l = this.labels.get(id)!;
    const pos = l.geometry && l.visible ? labelAnchor(l.geometry, LABEL_DIR[id], this.visibleBounds()) : null;
    if (pos) l.marker.setLngLat(pos).addTo(this.map);
    else l.marker.remove();
  }

  setArea(id: ModeId, geometry: AreaGeometry | null): void {
    const src = this.map.getSource(`iso-${id}`) as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(
      geometry ? { type: 'Feature', properties: {}, geometry: geometry as Geometry } : EMPTY,
    );
    this.labels.get(id)!.geometry = geometry;
    this.placeLabel(id);
  }

  setVisible(id: ModeId, visible: boolean): void {
    this.labels.get(id)!.visible = visible;
    this.placeLabel(id);
    for (const suffix of ['fill', 'line']) {
      const layer = `iso-${id}-${suffix}`;
      if (this.map.getLayer(layer)) {
        this.map.setLayoutProperty(layer, 'visibility', visible ? 'visible' : 'none');
      }
    }
  }
}
