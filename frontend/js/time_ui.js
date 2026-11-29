/**
 * time_ui.js — the app's one calendar picker.
 *
 * Every date choice in the app goes through this file, so a change here
 * changes all of them:
 *
 *   DayPicker           calendar view + pop-up, three levels:
 *                         days   (a month of weeks, with week numbers)
 *                         months (a year of months)
 *                         years  (twelve years at a time)
 *                       The title steps out a level (days → months → years),
 *                       a pick in a coarser level steps back in.
 *   upgradeDateInput()  turns an <input type="date"> into a field that opens
 *                       a DayPicker. The input stays as the (hidden) holder
 *                       of the value: .value, 'change' listeners and the
 *                       code around it keep working unchanged.
 *   visibleControlOf()  what to style or focus for an input that may have
 *                       been upgraded (e.g. for error feedback)
 *   getWeekNumber()     ISO 8601 week number (also the week view's bubble)
 *
 * Appearance: .day-picker / .dp-* / .date-field* in style.css.
 */

import { addDays, isSameDay, isToday, startOfDay, startOfWeek, toDateInputValue } from './calendar.js';

const LOCALE      = 'default';
const WIDTH_PX    = 304;  // pop-up width on wide screens
const NARROW_PX   = 720;  // below this the pop-up spans the screen …
const NARROW_MAX  = 420;  // … up to this width
const MARGIN_PX   = 8;    // distance to the screen edges
const GAP_PX      = 6;    // distance to the element it opens from
const YEARS_SHOWN = 12;   // years level: a block of this many years

const CHEVRON_LEFT  = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
const CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

let openPicker = null; // at most one picker is open
let uid = 0;

/** True while any DayPicker is open (other key handlers should step aside). */
export function isDayPickerOpen() {
  return !!openPicker;
}

/** Closes whichever DayPicker is open, if any. */
export function closeOpenDayPicker() {
  openPicker?.close();
}

/** ISO 8601 week number of the week containing `d`. */
export function getWeekNumber(d) {
  d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

const sameMonth = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
const firstOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function cellButton(className, text, label) {
  const b = el('button', className, { type: 'button', 'aria-label': label });
  b.textContent = text;
  b.tabIndex = -1;
  return b;
}

export class DayPicker {
  /**
   * @param {object}   opts
   * @param {(date: Date) => void} opts.onPick  called after the picker closed
   * @param {string}  [opts.label]              accessible name of the pop-up
   * @param {string}  [opts.swallowOutsideClickIn] selector: a tap there that
   *                    closes the picker doesn't also act on what's under it
   */
  constructor({ onPick, label = 'Choose a date', swallowOutsideClickIn = null }) {
    this.onPick  = onPick;
    this.swallow = swallowOutsideClickIn;
    this.anchor  = null;

    this.el = el('div', 'day-picker', { id: `day-picker-${++uid}`, role: 'dialog', 'aria-label': label });
    this.el.innerHTML = `
      <div class="dp-head">
        <button type="button" class="hdr-icon-btn dp-prev">${CHEVRON_LEFT}</button>
        <button type="button" class="dp-title" aria-live="polite"></button>
        <button type="button" class="hdr-icon-btn dp-next">${CHEVRON_RIGHT}</button>
      </div>
      <div class="dp-body"></div>`;
    document.body.appendChild(this.el);

    this.titleEl = this.el.querySelector('.dp-title');
    this.prevEl  = this.el.querySelector('.dp-prev');
    this.nextEl  = this.el.querySelector('.dp-next');
    this.bodyEl  = this.el.querySelector('.dp-body');

    this.prevEl.addEventListener('click', () => this.shift(-1));
    this.nextEl.addEventListener('click', () => this.shift(+1));
    this.titleEl.addEventListener('click', () => this.zoomOut());
    this.bodyEl.addEventListener('click', (e) => this.onCellClick(e));
    this.bodyEl.addEventListener('keydown', (e) => this.onKey(e));

    // Tabbing out of the pop-up closes it
    this.el.addEventListener('focusout', (e) => {
      const to = e.relatedTarget;
      if (to && !this.el.contains(to) && !this.anchor?.contains(to)) this.close();
    });

    this.onOutside  = this.onOutside.bind(this);
    this.onEscape   = this.onEscape.bind(this);
    this.reposition = () => this.position();
  }

  get isOpen() {
    return this.el.classList.contains('open');
  }

  /**
   * @param {object} opts
   * @param {HTMLElement} opts.anchor  opens below (or above) this element
   * @param {Date}   [opts.value]      where the picker starts (default: today)
   * @param {'day'|'week'|'month'} [opts.select]  what a pick means; 'month'
   *                                   starts at the months level
   * @param {Date|null} [opts.shown]   marked as the current choice (null: none)
   */
  open({ anchor, value = new Date(), select = 'day', shown = value }) {
    openPicker?.close();
    openPicker = this;

    this.anchor = anchor;
    this.select = select;
    this.shown  = shown ? startOfDay(shown) : null;
    this.focus  = startOfDay(value);
    this.view   = firstOfMonth(this.focus);
    this.level  = select === 'month' ? 'months' : 'days';

    this.render();
    this.position();
    this.el.classList.add('open');
    anchor.setAttribute('aria-expanded', 'true');
    anchor.setAttribute('aria-controls', this.el.id);
    this.focusCell();

    document.addEventListener('pointerdown', this.onOutside, true);
    document.addEventListener('keydown', this.onEscape, true);
    window.addEventListener('resize', this.reposition);
    window.addEventListener('scroll', this.reposition, true); // e.g. a scrolling dialog body
  }

  close(returnFocus = false) {
    if (!this.isOpen) return;
    this.el.classList.remove('open');
    this.anchor?.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', this.onOutside, true);
    document.removeEventListener('keydown', this.onEscape, true);
    window.removeEventListener('resize', this.reposition);
    window.removeEventListener('scroll', this.reposition, true);
    if (openPicker === this) openPicker = null;
    if (returnFocus) this.anchor?.focus({ preventScroll: true });
  }

  pick(date) {
    this.close(true);
    this.onPick?.(startOfDay(date));
  }

  // -- placement ---------------------------------------------------

  /** Below the anchor if it fits, else above; never past the screen edges. */
  position() {
    if (!this.anchor) return;
    const a  = this.anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;

    const width = vw < NARROW_PX ? Math.min(vw - 2 * MARGIN_PX, NARROW_MAX) : WIDTH_PX;
    this.el.style.width = `${width}px`;
    const height = this.el.offsetHeight;

    const left  = Math.min(Math.max(a.left, MARGIN_PX), vw - width - MARGIN_PX);
    const below = a.bottom + GAP_PX;
    const above = a.top - GAP_PX - height;
    const top   = below + height <= vh - MARGIN_PX || above < MARGIN_PX ? below : above;

    this.el.style.left = `${left}px`;
    this.el.style.top  = `${top}px`;
    this.el.classList.toggle('above', top === above);
  }

  // -- closing -----------------------------------------------------

  onOutside(e) {
    if (this.el.contains(e.target) || this.anchor?.contains(e.target)) return;
    this.close();
    if (this.swallow && e.target.closest?.(this.swallow)) {
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 500);
    }
  }

  /** Escape closes the picker only (not a dialog behind it). */
  onEscape(e) {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    this.close(true);
  }

  // -- navigation --------------------------------------------------

  /** Previous / next month, year or block of years, depending on the level. */
  shift(dir) {
    const y = this.view.getFullYear(), m = this.view.getMonth();
    if (this.level === 'days')   this.view = new Date(y, m + dir, 1);
    if (this.level === 'months') this.view = new Date(y + dir, m, 1);
    if (this.level === 'years')  this.view = new Date(y + dir * YEARS_SHOWN, m, 1);
    this.render();
  }

  /** The title: days → months → years. */
  zoomOut() {
    if (this.level === 'days') this.level = 'months';
    else if (this.level === 'months') this.level = 'years';
    else return;
    this.render();
    this.focusCell();
  }

  onCellClick(e) {
    const cell = e.target.closest('button[data-date]');
    if (!cell) return;
    const date = new Date(`${cell.dataset.date}T00:00:00`);

    if (this.level === 'days') return this.pick(date);

    if (this.level === 'months') {
      if (this.select === 'month') return this.pick(date);
      // into that month, on the same day of the month where possible
      const d = Math.min(this.focus.getDate(), daysInMonth(date.getFullYear(), date.getMonth()));
      this.focus = new Date(date.getFullYear(), date.getMonth(), d);
      this.view  = firstOfMonth(this.focus);
      this.level = 'days';
    } else {
      this.view  = new Date(date.getFullYear(), this.view.getMonth(), 1);
      this.level = 'months';
    }
    this.render();
    this.focusCell();
  }

  /**
   * days:   arrows ±1 day / ±1 week, Page Up/Down ±1 month, Home/End week start/end
   * months: arrows ±1 / ±3 months,   Page Up/Down ±1 year
   * years:  arrows ±1 / ±3 years,    Page Up/Down ±12 years
   * Enter / Space click the focused cell natively; Escape: onEscape().
   */
  onKey(e) {
    const f = this.focus, y = this.view.getFullYear();
    let next = null;

    if (this.level === 'days') {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (step) next = addDays(f, step);
      else if (e.key === 'PageUp' || e.key === 'PageDown') {
        const m = f.getMonth() + (e.key === 'PageDown' ? 1 : -1);
        next = new Date(f.getFullYear(), m, Math.min(f.getDate(), daysInMonth(f.getFullYear(), m)));
      }
      else if (e.key === 'Home') next = startOfWeek(f);
      else if (e.key === 'End')  next = addDays(startOfWeek(f), 6);
      if (next) { this.focus = startOfDay(next); this.view = firstOfMonth(this.focus); }
    } else {
      const unit = this.level === 'months' ? 1 : 12;            // months per step
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
      const page = { PageUp: -1, PageDown: 1 }[e.key];
      const months = step ? step * unit : page ? page * unit * (this.level === 'months' ? 12 : YEARS_SHOWN) : 0;
      if (months) {
        next = new Date(this.view.getFullYear(), this.view.getMonth() + months, 1);
        this.view = next;
        this.focus = new Date(next.getFullYear(), next.getMonth(), Math.min(f.getDate(), daysInMonth(next.getFullYear(), next.getMonth())));
      }
    }
    if (!next) return;
    e.preventDefault();
    this.render();
    this.focusCell();
  }

  focusCell() {
    (this.bodyEl.querySelector('button[tabindex="0"]') ?? this.titleEl).focus({ preventScroll: true });
  }

  // -- rendering ---------------------------------------------------

  render() {
    const today = new Date();
    this.el.dataset.level  = this.level;
    this.el.dataset.select = this.select;

    if (this.level === 'days') {
      this.setHead(this.view.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }),
        sameMonth(this.view, today), 'Previous month', 'Next month', true);
      this.bodyEl.replaceChildren(this.renderDays());
    } else if (this.level === 'months') {
      const y = this.view.getFullYear();
      this.setHead(String(y), y === today.getFullYear(), 'Previous year', 'Next year', true);
      this.bodyEl.replaceChildren(this.renderMonths());
    } else {
      const start = Math.floor(this.view.getFullYear() / YEARS_SHOWN) * YEARS_SHOWN;
      this.setHead(`${start} – ${start + YEARS_SHOWN - 1}`, false,
        `Previous ${YEARS_SHOWN} years`, `Next ${YEARS_SHOWN} years`, false);
      this.bodyEl.replaceChildren(this.renderYears(start));
    }
    if (this.isOpen) this.position(); // the height can differ between levels
  }

  setHead(text, isCurrent, prevLabel, nextLabel, canZoomOut) {
    this.titleEl.textContent = text;
    this.titleEl.classList.toggle('is-current', isCurrent); // today's month / year: coral
    this.titleEl.disabled = !canZoomOut;
    this.titleEl.setAttribute('aria-label', canZoomOut ? `${text}, show ${this.level === 'days' ? 'months' : 'years'}` : text);
    this.prevEl.setAttribute('aria-label', prevLabel);
    this.prevEl.title = prevLabel;
    this.nextEl.setAttribute('aria-label', nextLabel);
    this.nextEl.title = nextLabel;
  }

  /** Six weeks (always six: the pop-up never changes height), week numbers first. */
  renderDays() {
    const grid = el('div', 'dp-days', { role: 'grid' });
    const start = startOfWeek(this.view);
    // keep the roving focus on a day that's on screen
    if (this.focus < start || this.focus >= addDays(start, 42)) this.focus = new Date(this.view);

    const head = el('div', 'dp-row dp-weekdays', { role: 'row' });
    head.appendChild(el('span'));
    for (let d = 0; d < 7; d++) {
      const name = el('span');
      name.textContent = addDays(start, d).toLocaleDateString(LOCALE, { weekday: 'narrow' });
      head.appendChild(name);
    }
    grid.appendChild(head);

    for (let w = 0; w < 6; w++) {
      const monday = addDays(start, 7 * w);
      const row = el('div', 'dp-row', { role: 'row' });
      if (this.select === 'week' && this.shown && isSameDay(startOfWeek(this.shown), monday)) row.classList.add('is-shown');

      const n = getWeekNumber(monday);
      const wk = cellButton('dp-wk', n, `Week ${n}`);
      wk.dataset.date = toDateInputValue(monday);
      row.appendChild(wk);

      for (let d = 0; d < 7; d++) {
        const day = addDays(monday, d);
        const b = cellButton('dp-day', day.getDate(),
          day.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
        b.setAttribute('role', 'gridcell');
        b.dataset.date = toDateInputValue(day);
        if (isSameDay(day, this.focus)) b.tabIndex = 0;
        if (day.getMonth() !== this.view.getMonth()) b.classList.add('out');
        if (isToday(day)) b.classList.add('today');
        if (this.select === 'day' && this.shown && isSameDay(day, this.shown)) b.classList.add('is-shown');
        row.appendChild(b);
      }
      grid.appendChild(row);
    }
    return grid;
  }

  renderMonths() {
    const grid = el('div', 'dp-cells', { role: 'grid' });
    const y = this.view.getFullYear(), today = new Date();
    for (let m = 0; m < 12; m++) {
      const d = new Date(y, m, 1);
      const b = cellButton('dp-cell', d.toLocaleDateString(LOCALE, { month: 'short' }),
        d.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }));
      b.dataset.date = toDateInputValue(d);
      if (m === this.view.getMonth()) b.tabIndex = 0;
      if (sameMonth(d, today)) b.classList.add('today');
      if (this.shown && sameMonth(d, this.shown)) b.classList.add('is-shown');
      grid.appendChild(b);
    }
    return grid;
  }

  renderYears(start) {
    const grid = el('div', 'dp-cells', { role: 'grid' });
    const thisYear = new Date().getFullYear();
    for (let y = start; y < start + YEARS_SHOWN; y++) {
      const b = cellButton('dp-cell', y, String(y));
      b.dataset.date = toDateInputValue(new Date(y, 0, 1));
      if (y === this.view.getFullYear()) b.tabIndex = 0;
      if (y === thisYear) b.classList.add('today');
      if (this.shown && y === this.shown.getFullYear()) b.classList.add('is-shown');
      grid.appendChild(b);
    }
    return grid;
  }
}

// --- Date fields ------------------------------------------------------

const controls = new Map(); // upgraded input → its visible button
const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

/** The element to style or focus for `input` (its button, if upgraded). */
export function visibleControlOf(input) {
  return controls.get(input) ?? input;
}

/**
 * Turns an <input type="date"> into a field that shows the date and opens a
 * DayPicker. The input keeps its id and its 'YYYY-MM-DD' value, but becomes
 * hidden: code that reads or writes .value or listens for 'input' / 'change'
 * works as before, and the button follows every value change.
 *
 * @returns {{ field: HTMLElement, button: HTMLButtonElement, picker: DayPicker }}
 *          field: the element to show/hide in place of the input
 */
export function upgradeDateInput(input, { label = 'Choose a date', placeholder = 'Choose a date' } = {}) {
  const field  = el('div', 'date-field');
  const button = el('button', 'date-field-btn', { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  button.id = `${input.id}-btn`;
  button.innerHTML = `<span class="date-field-text"></span>
    <svg class="date-field-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>`;
  const text = button.querySelector('.date-field-text');

  input.replaceWith(field);
  input.type = 'hidden';
  field.append(input, button);
  document.querySelector(`label[for="${input.id}"]`)?.setAttribute('for', button.id);
  controls.set(input, button);

  const parse = () => (input.value ? new Date(`${input.value}T00:00:00`) : null);
  const refresh = () => {
    const d = parse();
    text.textContent = d
      ? d.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
      : placeholder;
    button.classList.toggle('is-empty', !d);
    button.setAttribute('aria-label', `${label}: ${d ? text.textContent : 'not set'}`);
  };

  // Follow every assignment to .value, wherever it comes from
  Object.defineProperty(input, 'value', {
    configurable: true,
    get() { return nativeValue.get.call(this); },
    set(v) { nativeValue.set.call(this, v); refresh(); },
  });

  const picker = new DayPicker({
    label,
    onPick: (date) => {
      input.value = toDateInputValue(date);
      input.dispatchEvent(new Event('input',  { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    },
  });

  button.addEventListener('click', () => {
    if (picker.isOpen) { picker.close(true); return; }
    const d = parse();
    picker.open({ anchor: button, value: d ?? new Date(), select: 'day', shown: d });
  });

  refresh();
  return { field, button, picker };
}