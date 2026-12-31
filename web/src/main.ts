/** where2Go: verbindet Bedienfeld, Karte, Link und Abfragen. */
import './styles.css';
import { CONFIG_URL, DATA_INFO_URL, MODES, TIME_MIN, TIME_STEP, type ModeId } from './config';
import { globalMessage, IsochroneError, modeMessage, type ErrorKind } from './errors';
import { pointInArea, touchesBoundary, type AreaGeometry } from './geo';
import { parseHash, serializeHash, type AppState, type LatLon } from './hash';
import { httpTransport, IsochroneClient, type Transport } from './isochrone';
import { clampTime, getTimeMax, setTimeMax } from './limits';
import { MapView, MSG_NO_WEBGL, showMapError } from './map';
import { describePoint, formatCoords } from './reverse';
import { ModeRows } from './panel';
import { initSearchBox } from './searchbox';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Datenstand vom Server. «missing»: noch keine Kartendaten (Datenaufbau beim ersten Start). */
interface DataInfo {
  missing: boolean;
  boundary: AreaGeometry | null;
}

async function loadDataInfo(): Promise<DataInfo> {
  try {
    const res = await fetch(DATA_INFO_URL, { cache: 'no-cache' });
    if (res.status === 404) return { missing: true, boundary: null };
    if (!res.ok) return { missing: false, boundary: null };
    const info = (await res.json()) as { boundary?: AreaGeometry };
    const b = info.boundary;
    const ok = b && (b.type === 'Polygon' || b.type === 'MultiPolygon');
    return { missing: false, boundary: ok ? b : null };
  } catch {
    return { missing: false, boundary: null };
  }
}

/** Einstellungen des Servers (aus der .env), zurzeit nur die Obergrenze der Reisezeit. */
async function loadConfig(): Promise<void> {
  try {
    const res = await fetch(CONFIG_URL, { cache: 'no-cache' });
    setTimeMax(res.ok ? ((await res.json()) as { maxMinutes?: unknown }).maxMinutes : undefined);
  } catch {
    setTimeMax(undefined);
  }
}

async function main(): Promise<void> {
  await loadConfig();
  let transport: Transport = httpTransport;
  if (import.meta.env.VITE_MOCK === '1') {
    transport = (await import('./mock/mockTransport')).mockTransport;
    $('mock-note').hidden = false;
  }
  const client = new IsochroneClient(transport);
  let dataInfo = loadDataInfo();
  let dataPoll: number | undefined;
  let retry: number | undefined;
  let updateSummary = () => {};

  let state: AppState = parseHash(location.hash);
  let ctrl: AbortController | undefined;
  type Outcome = { kind: 'ok'; edge: boolean } | { kind: 'error'; err: ErrorKind } | { kind: 'loading' };
  const outcomes = new Map<ModeId, Outcome>();

  // --- Elemente ---
  const time = $<HTMLInputElement>('time');
  const timeOut = $<HTMLOutputElement>('time-out');
  const status = $('status');
  const quick = [...document.querySelectorAll<HTMLButtonElement>('.quick button')];
  // Regler und Schnellwahl an die Obergrenze anpassen
  time.max = String(getTimeMax());
  $('time-max').textContent = `${getTimeMax()} min`;
  for (const b of quick) b.hidden = Number(b.dataset.min) > getTimeMax();
  // Striche am Regler für jede Viertelstunde
  const ticks = $('time-ticks');
  for (let m = TIME_MIN; m <= getTimeMax(); m += TIME_STEP) {
    const o = document.createElement('option');
    o.value = String(m);
    ticks.append(o);
  }
  const dirOut = $<HTMLInputElement>('dir-out');
  const dirIn = $<HTMLInputElement>('dir-in');

  let view: MapView;
  try {
    view = new MapView($('map'), state.start, (p) => setStart(p));
  } catch (e) {
    // MapLibre wirft hier, wenn der Browser kein WebGL hat.
    showMapError($('map'), MSG_NO_WEBGL);
    console.error(e);
    return;
  }
  const rows = new ModeRows($<HTMLUListElement>('modes'), (id, visible) => {
    state.visible[id] = visible;
    view.setVisible(id, visible);
    update();
  });

  const showStatus = (text: string, tone: 'info' | 'error' = 'info') => {
    status.textContent = text;
    status.dataset.tone = tone;
    status.hidden = text === '';
  };

  /** Gesamtmeldung: gleicher Fehler bei allen sichtbaren → eine klare Meldung; sonst Randhinweis. */
  const refreshStatus = () => {
    const visible = MODES.filter((m) => state.visible[m.id]);
    const outs = visible.map((m) => outcomes.get(m.id));
    const errors = outs.filter((o): o is { kind: 'error'; err: ErrorKind } => o?.kind === 'error');
    if (visible.length && errors.length === visible.length && errors.every((e) => e.err === errors[0].err)) {
      rows.hideMessages(true);
      showStatus(globalMessage(errors[0].err), 'error');
      // Dienst gerade nicht erreichbar (z. B. Valhalla startet): in 20 s von selbst nochmals
      if (errors[0].err === 'service-down' && retry === undefined) {
        retry = window.setTimeout(() => {
          retry = undefined;
          void update();
        }, 20_000);
      }
      return;
    }
    rows.hideMessages(false);
    const edge = visible.filter((m) => {
      const o = outcomes.get(m.id);
      return o?.kind === 'ok' && o.edge;
    });
    if (edge.length) {
      const names = edge.map((m) => m.label).join(', ');
      showStatus(
        `Hinweis: Die Fläche (${names}) reicht bis an den Rand der Kartendaten. Dahinter wird nicht weitergerechnet.`,
      );
      return;
    }
    showStatus('');
  };

  const syncControls = () => {
    time.value = String(state.minutes);
    timeOut.textContent = `${state.minutes} min`;
    time.setAttribute('aria-valuetext', `${state.minutes} Minuten`);
    for (const b of quick) b.setAttribute('aria-pressed', String(Number(b.dataset.min) === state.minutes));
    dirOut.checked = !state.reverse;
    dirIn.checked = state.reverse;
    for (const m of MODES) {
      rows.setChecked(m.id, state.visible[m.id]);
      view.setVisible(m.id, state.visible[m.id]);
    }
  };

  const writeHash = () => {
    const h = serializeHash(state);
    if (location.hash !== h) history.replaceState(null, '', h);
  };

  /** Neue Abfrage: veraltete abbrechen, sichtbare Verkehrsmittel parallel laden. */
  const update = async () => {
    writeHash();
    updateSummary();
    ctrl?.abort();
    const c = (ctrl = new AbortController());
    const { start, minutes, reverse } = state;
    const info = await dataInfo;
    const boundary = info.boundary;
    await view.ready;
    if (c.signal.aborted) return;

    // Noch keine Kartendaten: Hinweis zeigen und alle 30 s nachsehen, dann von selbst weiter.
    if (info.missing) {
      for (const mode of MODES) {
        view.setArea(mode.id, null);
        if (!state.visible[mode.id]) {
          outcomes.delete(mode.id);
          rows.set(mode.id, { kind: 'hidden' });
        } else {
          outcomes.set(mode.id, { kind: 'error', err: 'no-data' });
          rows.set(mode.id, { kind: 'error', message: modeMessage('no-data', mode) });
        }
      }
      refreshStatus();
      if (dataPoll === undefined) {
        dataPoll = window.setTimeout(() => {
          dataPoll = undefined;
          dataInfo = loadDataInfo();
          void update();
        }, 30_000);
      }
      return;
    }

    for (const mode of MODES) {
      if (!state.visible[mode.id]) {
        outcomes.delete(mode.id);
        rows.set(mode.id, { kind: 'hidden' });
        continue;
      }
      if (boundary && !pointInArea(start, boundary)) {
        outcomes.set(mode.id, { kind: 'error', err: 'outside-data' });
        view.setArea(mode.id, null);
        rows.set(mode.id, { kind: 'error', message: modeMessage('outside-data', mode) });
        continue;
      }
      outcomes.set(mode.id, { kind: 'loading' });
      rows.set(mode.id, { kind: 'loading' });
      client
        .get(mode, start, minutes, reverse, c.signal)
        .then((res) => {
          if (c.signal.aborted) return;
          const edge = boundary ? touchesBoundary(res.geometry, boundary) : false;
          outcomes.set(mode.id, { kind: 'ok', edge });
          view.setArea(mode.id, res.geometry);
          rows.set(mode.id, { kind: 'ok', km2: res.areaKm2 });
          refreshStatus();
        })
        .catch((e: unknown) => {
          if (c.signal.aborted || (e as Error)?.name === 'AbortError') return;
          const kind: ErrorKind = e instanceof IsochroneError ? e.kind : 'unknown';
          outcomes.set(mode.id, { kind: 'error', err: kind });
          view.setArea(mode.id, null);
          rows.set(mode.id, { kind: 'error', message: modeMessage(kind, mode) });
          refreshStatus();
        });
    }
    refreshStatus();
  };

  // Adresse des Startpunkts im Suchfeld anzeigen (ausser er kommt aus der Suche selbst).
  const searchInput = $<HTMLInputElement>('search');
  let addrCtrl: AbortController | undefined;
  // Beim Hineinklicken die angezeigte Adresse markieren, damit man direkt neu suchen kann.
  searchInput.addEventListener('focus', () => searchInput.select());
  const showAddress = (p: LatLon) => {
    addrCtrl?.abort();
    const c = (addrCtrl = new AbortController());
    searchInput.value = formatCoords(p);
    describePoint(p, c.signal)
      .then((text) => {
        if (!c.signal.aborted && document.activeElement !== searchInput) {
          searchInput.value = text;
          searchInput.title = text;
          updateSummary();
        }
      })
      .catch(() => {});
  };

  /** label: Text aus der Ortssuche; ohne label wird die Adresse nachgeschlagen. */
  const setStart = (p: LatLon, zoom?: number, label?: string) => {
    state.start = { lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5 };
    view.setStart(state.start, zoom);
    if (label === undefined) showAddress(state.start);
    else {
      addrCtrl?.abort();
      searchInput.title = label;
    }
    void update();
  };

  const setMinutes = (m: number) => {
    state.minutes = clampTime(m);
    syncControls();
    void update();
  };

  // --- Bedienung ---
  time.addEventListener('input', () => {
    timeOut.textContent = `${time.value} min`;
    time.setAttribute('aria-valuetext', `${time.value} Minuten`);
  });
  // Abfrage erst beim Loslassen des Reglers (bzw. nach Tastendruck).
  time.addEventListener('change', () => setMinutes(Number(time.value)));
  for (const b of quick) b.addEventListener('click', () => setMinutes(Number(b.dataset.min)));

  for (const r of [dirOut, dirIn]) {
    r.addEventListener('change', () => {
      state.reverse = dirIn.checked;
      void update();
    });
  }

  initSearchBox($<HTMLInputElement>('search'), $<HTMLUListElement>('search-list'), (hit) =>
    setStart({ lat: hit.lat, lon: hit.lon }, hit.zoom, hit.label),
  );

  $('locate').addEventListener('click', () => {
    if (!('geolocation' in navigator)) {
      showStatus('Dieser Browser kann den Standort nicht bestimmen.', 'error');
      return;
    }
    showStatus('Standort wird bestimmt …');
    navigator.geolocation.getCurrentPosition(
      (pos) => setStart({ lat: pos.coords.latitude, lon: pos.coords.longitude }, 13),
      (err) =>
        showStatus(
          err.code === err.PERMISSION_DENIED
            ? 'Standort nicht freigegeben. Bitte im Browser erlauben (funktioniert nur über HTTPS).'
            : 'Standort konnte nicht bestimmt werden.',
          'error',
        ),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });

  // Version klein neben dem Titel
  const versionEl = $('app-version');
  versionEl.textContent = `v${__APP_VERSION__}`;
  versionEl.title = `where2Go Version ${__APP_VERSION__}`;

  // --- Handy: Bedienfeld einklappen, damit die Karte fast den ganzen Bildschirm hat ---
  const panel = $('panel');
  const panelToggle = $<HTMLButtonElement>('panel-toggle');
  const panelSummary = $<HTMLButtonElement>('panel-summary');
  const COLLAPSE_KEY = 'w2g-panel-collapsed';
  const setCollapsed = (collapsed: boolean) => {
    panel.classList.toggle('collapsed', collapsed);
    panelToggle.setAttribute('aria-expanded', String(!collapsed));
    panelToggle.querySelector('.sr-only')!.textContent = collapsed
      ? 'Bedienfeld ausklappen'
      : 'Bedienfeld einklappen';
    panelSummary.hidden = !collapsed;
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      // ohne Speicher (z. B. privater Modus) gilt es nur bis zum Neuladen
    }
    // Kartenbereich hat eine neue Grösse
    requestAnimationFrame(() => view.resize());
  };
  panelToggle.addEventListener('click', () => setCollapsed(!panel.classList.contains('collapsed')));
  panelSummary.addEventListener('click', () => setCollapsed(false));
  updateSummary = () => {
    const where = searchInput.value.trim();
    panelSummary.textContent =
      `${state.minutes} min ${state.reverse ? 'bis' : 'ab'} ${where || 'Startpunkt'} · antippen zum Ändern`;
  };
  try {
    if (localStorage.getItem(COLLAPSE_KEY) === '1') setCollapsed(true);
  } catch {
    // egal
  }

  const shareStatus = $('share-status');
  $('share').addEventListener('click', async () => {
    writeHash();
    try {
      await navigator.clipboard.writeText(location.href);
      shareStatus.textContent = 'Link kopiert';
      $('share').textContent = 'Link kopiert ✓';
    } catch {
      shareStatus.textContent = 'Kopieren nicht möglich – bitte Link aus der Adresszeile kopieren';
      $('share').textContent = 'Adresszeile kopieren';
    }
    window.setTimeout(() => ($('share').textContent = 'Link kopieren'), 2500);
  });

  // Link geändert (z. B. eingefügt oder Zurück-Taste)
  window.addEventListener('hashchange', () => {
    if (location.hash === serializeHash(state)) return;
    state = parseHash(location.hash);
    syncControls();
    view.setStart(state.start, 11);
    showAddress(state.start);
    void update();
  });

  showAddress(state.start);
  syncControls();
  void update();
}

void main();
