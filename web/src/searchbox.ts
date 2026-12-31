/** Suchfeld als zugängliche Combobox (Pfeiltasten, Enter, Escape). Texte nur per textContent. */
import { searchPlaces, type SearchHit } from './search';

export function initSearchBox(
  input: HTMLInputElement,
  list: HTMLUListElement,
  onSelect: (hit: SearchHit) => void,
): void {
  let hits: SearchHit[] = [];
  let active = -1;
  let timer: number | undefined;
  let ctrl: AbortController | undefined;

  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };

  const render = (message?: string) => {
    list.replaceChildren();
    if (message) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = message;
      list.append(li);
    }
    hits.forEach((hit, i) => {
      const li = document.createElement('li');
      li.id = `search-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      li.textContent = hit.label;
      li.addEventListener('mousedown', (e) => e.preventDefault());
      li.addEventListener('click', () => choose(i));
      list.append(li);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (active >= 0) input.setAttribute('aria-activedescendant', `search-opt-${active}`);
    else input.removeAttribute('aria-activedescendant');
  };

  const choose = (i: number) => {
    const hit = hits[i];
    if (!hit) return;
    input.value = hit.label;
    close();
    onSelect(hit);
  };

  const run = async (text: string) => {
    ctrl?.abort();
    ctrl = new AbortController();
    try {
      hits = await searchPlaces(text, ctrl.signal);
      active = -1;
      render(hits.length ? undefined : 'Keine Treffer');
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      hits = [];
      render('Ortssuche zurzeit nicht verfügbar');
    }
  };

  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    const text = input.value.trim();
    if (text.length < 2) {
      ctrl?.abort();
      hits = [];
      close();
      return;
    }
    timer = window.setTimeout(() => void run(text), 250);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!hits.length) return;
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      active = (active + d + hits.length) % hits.length;
      render();
      document.getElementById(`search-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      if (!list.hidden && hits.length) {
        e.preventDefault();
        choose(active >= 0 ? active : 0);
      }
    } else if (e.key === 'Escape') {
      close();
    }
  });

  input.addEventListener('blur', () => window.setTimeout(close, 150));
}
