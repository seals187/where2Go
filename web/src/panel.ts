/** Zeilen der Verkehrsmittel im Bedienfeld: Ein/Aus, Fläche in km², Balken, Meldung. */
import { MODES, type Mode, type ModeId } from './config';
import { formatArea } from './geo';

/** Feste Symbole (keine Daten von aussen). */
const ICONS: Record<ModeId, string> = {
  fuss: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="4" r="2"/><path d="m9 21 2.5-7L14 16v5M7 12l3-4.5 3.5 1 2.5 3.5M11.5 14 13.5 8.5"/></svg>',
  velo: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 9 9h6l3.5 7.5M9 9l3 7.5L15 9M8 6h3"/></svg>',
  auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16V12l2-5h12l2 5v4zM4 12h16"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/></svg>',
};

interface Row {
  li: HTMLLIElement;
  check: HTMLInputElement;
  area: HTMLSpanElement;
  fill: HTMLDivElement;
  msg: HTMLDivElement;
}

export type RowState =
  | { kind: 'hidden' }
  | { kind: 'loading' }
  | { kind: 'ok'; km2: number }
  | { kind: 'error'; message: string };

export class ModeRows {
  private rows = new Map<ModeId, Row>();
  private states = new Map<ModeId, RowState>();

  constructor(private ul: HTMLUListElement, onToggle: (id: ModeId, visible: boolean) => void) {
    for (const mode of MODES) {
      const row = this.createRow(mode);
      row.check.addEventListener('change', () => onToggle(mode.id, row.check.checked));
      ul.append(row.li);
      this.rows.set(mode.id, row);
    }
  }

  private createRow(mode: Mode): Row {
    const li = document.createElement('li');
    li.className = 'mode';
    li.style.setProperty('--c', mode.color);

    const label = document.createElement('label');
    label.className = 'mode-toggle';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = true;
    const icon = document.createElement('span');
    icon.className = 'mode-icon';
    icon.innerHTML = ICONS[mode.id];
    const name = document.createElement('span');
    name.className = 'mode-name';
    name.textContent = mode.label;
    label.append(check, icon, name);

    const area = document.createElement('span');
    area.className = 'mode-area';

    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    bar.append(fill);

    const msg = document.createElement('div');
    msg.className = 'mode-msg small';

    li.append(label, area, bar, msg);
    return { li, check, area, fill, msg };
  }

  setChecked(id: ModeId, visible: boolean): void {
    this.rows.get(id)!.check.checked = visible;
  }

  /** Zeilenmeldungen ausblenden, wenn dieselbe Meldung schon als Gesamtmeldung erscheint. */
  hideMessages(hide: boolean): void {
    this.ul.classList.toggle('msgs-hidden', hide);
  }

  set(id: ModeId, state: RowState): void {
    this.states.set(id, state);
    this.render();
  }

  private render(): void {
    const max = Math.max(
      0,
      ...[...this.states.values()].map((s) => (s.kind === 'ok' ? s.km2 : 0)),
    );
    for (const [id, row] of this.rows) {
      const s = this.states.get(id) ?? { kind: 'hidden' };
      row.li.dataset.state = s.kind;
      row.msg.textContent = s.kind === 'error' ? s.message : '';
      row.area.textContent =
        s.kind === 'ok' ? formatArea(s.km2) : s.kind === 'loading' ? 'lädt …' : '–';
      const pct = s.kind === 'ok' && max > 0 ? Math.max(2, (s.km2 / max) * 100) : 0;
      row.fill.style.width = `${pct}%`;
    }
  }
}
