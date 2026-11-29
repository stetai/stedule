/**
 * time-ui.js — the app's date and time pickers, in one place.
 *
 * Every date or time choice in the app goes through this file, so a change
 * here changes all of them. Popover is the base of both pickers: a floating
 * panel opened from an element, placed below it (or above, if there's no
 * room), closed by Escape, an outside tap or tabbing away, and only ever one
 * open at a time. DayPicker is the calendar, with three levels (a month of
 * weeks with week numbers, a year of months, twelve years); its title steps
 * out a level and a pick steps back in. TimeDial is the clock face known from
 * Android: the hand is dragged or tapped to an hour, then to a minute, with
 * an inner ring for 13–00 in 24-hour locales and an AM/PM switch in 12-hour
 * ones. In the minute step the inside of the face is a second zone: a tap or
 * drag there snaps to the nearest quarter hour, while the ring around it
 * keeps single minutes.
 *
 * upgradeDateInput() and upgradeTimeInput() turn an <input type="date"> or
 * <input type="time"> into a field button that opens the matching picker.
 * The original input stays as the hidden holder of the value, so .value,
 * .disabled, 'change' listeners and the code around them keep working
 * unchanged. visibleControlOf() names what to style or focus for an input
 * that may have been upgraded, and timeToMinutes(), formatTime() and
 * getWeekNumber() are the small helpers the app shares with the pickers.
 *
 * Appearance: the "TIME UI" section of style.css (.tui-popover, .day-picker,
 * .dp-*, .time-dial, .td-*, .tui-field*).
 */

import { addDays, isSameDay, isToday, startOfDay, startOfWeek, toDateInputValue } from './calendar.js';

const LOCALE       = 'default';
const WIDTH_PX     = 304;  // popover width on wide screens
const NARROW_PX    = 720;  // below this a popover spans the screen …
const NARROW_MAX   = 420;  // … up to this width
const MARGIN_PX    = 8;    // distance to the screen edges
const GAP_PX       = 6;    // distance to the element a popover opens from
const YEARS_SHOWN  = 12;   // calendar years level: a block of this many years

// Clock face, in the dial's 256 × 256 viewBox (centre 128, 128)
const DIAL_C       = 128;
const DIAL_FACE_R  = 124;  // the face
const RING_OUTER_R = 100;  // hours 12, 1–11 / minutes 00–55
const RING_INNER_R = 64;   // hours 00, 13–23 (24-hour locales)
const QUARTER_R    = 76;   // minute step: inside this radius picks quarter hours
const KNOB_R       = 17;   // the selector circle at the end of the hand

/** Whether the locale writes times with AM / PM (decides the dial's rings). */
const HOUR12 = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric' }).resolvedOptions().hour12 ?? false;

/** The locale's words for AM and PM. */
const DAY_PERIODS = [9, 21].map((h) =>
  new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', hour12: true })
    .formatToParts(new Date(2000, 0, 1, h)).find((p) => p.type === 'dayPeriod')?.value ?? (h < 12 ? 'AM' : 'PM'));

const CHEVRON_LEFT  = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
const CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const CALENDAR_ICON = '<svg class="tui-field-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
const CLOCK_ICON    = '<svg class="tui-field-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';

let openPopover = null; // at most one popover is open
let uid = 0;

/** True while a picker is open (other key handlers should step aside). */
export function isPickerOpen() {
  return !!openPopover;
}

/** Closes whichever picker is open, if any. */
export function closeOpenPicker() {
  openPopover?.close();
}

// --- helpers ------------------------------------------------------------

/** ISO 8601 week number of the week containing `d`. */
export function getWeekNumber(d) {
  d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

/** 'HH:MM' → minutes after midnight (null for '' or garbage). */
export function timeToMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  return m ? +m[1] * 60 + +m[2] : null;
}

const minutesToHHMM = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Minutes after midnight → the locale's short time ("9:30 AM" / "09:30"). */
export function formatTime(min) {
  return new Date(2000, 0, 1, Math.floor(min / 60), min % 60)
    .toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' });
}

/** "45 min", "1 h", "1 h 30 min". */
function formatDuration(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const sameMonth    = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
const firstOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const daysInMonth  = (y, m) => new Date(y, m + 1, 0).getDate();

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

// --- Popover (base) -----------------------------------------------------

class Popover {
  /**
   * @param {object} opts
   * @param {string} opts.className   extra class (appearance)
   * @param {string} [opts.role]      'dialog' | 'listbox'
   * @param {string} [opts.label]     accessible name
   * @param {string} [opts.swallowOutsideClickIn] selector: a tap there that
   *                   closes the popover doesn't also act on what's under it
   */
  constructor({ className, role = 'dialog', label = '', swallowOutsideClickIn = null }) {
    this.el = el('div', `tui-popover ${className}`, { id: `tui-${++uid}`, role, 'aria-label': label });
    document.body.appendChild(this.el);
    this.swallow = swallowOutsideClickIn;
    this.anchor  = null;

    // Tabbing out of the popover closes it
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

  /** Shows the (already rendered) popover at `anchor`. */
  show(anchor) {
    if (openPopover && openPopover !== this) openPopover.close();
    openPopover = this;
    this.anchor = anchor;
    this.position();
    this.el.classList.add('open');
    anchor.setAttribute('aria-expanded', 'true');
    anchor.setAttribute('aria-controls', this.el.id);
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
    if (openPopover === this) openPopover = null;
    if (returnFocus) this.anchor?.focus({ preventScroll: true });
  }

  /** Escape. Subclasses may undo things first. */
  cancel() {
    this.close(true);
  }

  /** Width for an anchor rect (subclasses override). */
  widthFor(_anchorRect, viewportWidth) {
    return viewportWidth < NARROW_PX ? Math.min(viewportWidth - 2 * MARGIN_PX, NARROW_MAX) : WIDTH_PX;
  }

  /** Below the anchor if it fits, else above; never past the screen edges. */
  position() {
    if (!this.anchor) return;
    const a  = this.anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;

    const width = Math.min(this.widthFor(a, vw), vw - 2 * MARGIN_PX);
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

  onOutside(e) {
    if (this.el.contains(e.target) || this.anchor?.contains(e.target)) return;
    this.close();
    if (this.swallow && e.target.closest?.(this.swallow)) {
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 500);
    }
  }

  /** Escape closes the popover only (not a dialog behind it). */
  onEscape(e) {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    this.cancel();
  }
}

// --- DayPicker ------------------------------------------------------------

export class DayPicker extends Popover {
  /**
   * @param {object}   opts
   * @param {(date: Date) => void} opts.onPick  called after the picker closed
   * @param {string}  [opts.label]
   * @param {string}  [opts.swallowOutsideClickIn]  see Popover
   */
  constructor({ onPick, label = 'Choose a date', swallowOutsideClickIn = null }) {
    super({ className: 'day-picker', role: 'dialog', label, swallowOutsideClickIn });
    this.onPick = onPick;

    this.el.innerHTML = `
      <div class="dp-head">
        <button type="button" class="hdr-icon-btn dp-prev">${CHEVRON_LEFT}</button>
        <button type="button" class="dp-title" aria-live="polite"></button>
        <button type="button" class="hdr-icon-btn dp-next">${CHEVRON_RIGHT}</button>
      </div>
      <div class="dp-body"></div>`;

    this.titleEl = this.el.querySelector('.dp-title');
    this.prevEl  = this.el.querySelector('.dp-prev');
    this.nextEl  = this.el.querySelector('.dp-next');
    this.bodyEl  = this.el.querySelector('.dp-body');

    this.prevEl.addEventListener('click', () => this.shift(-1));
    this.nextEl.addEventListener('click', () => this.shift(+1));
    this.titleEl.addEventListener('click', () => this.zoomOut());
    this.bodyEl.addEventListener('click', (e) => this.onCellClick(e));
    this.bodyEl.addEventListener('keydown', (e) => this.onKey(e));
  }

  /**
   * @param {object} opts
   * @param {HTMLElement} opts.anchor
   * @param {Date}   [opts.value]   where the picker starts (default: today)
   * @param {'day'|'week'|'month'} [opts.select]  what a pick means; 'month'
   *                                starts at the months level
   * @param {Date|null} [opts.shown]  marked as the current choice (null: none)
   */
  open({ anchor, value = new Date(), select = 'day', shown = value }) {
    this.select = select;
    this.shown  = shown ? startOfDay(shown) : null;
    this.focus  = startOfDay(value);
    this.view   = firstOfMonth(this.focus);
    this.level  = select === 'month' ? 'months' : 'days';
    this.render();
    this.show(anchor);
    this.focusCell();
  }

  pick(date) {
    this.close(true);
    this.onPick?.(startOfDay(date));
  }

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
   * Enter / Space click the focused cell natively; Escape: Popover.onEscape().
   */
  onKey(e) {
    const f = this.focus;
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
      const unit = this.level === 'months' ? 1 : 12; // months per cell
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
      const page = { PageUp: -1, PageDown: 1 }[e.key];
      const months = step ? step * unit
                   : page ? page * unit * (this.level === 'months' ? 12 : YEARS_SHOWN) : 0;
      if (months) {
        next = new Date(this.view.getFullYear(), this.view.getMonth() + months, 1);
        this.view  = next;
        this.focus = new Date(next.getFullYear(), next.getMonth(),
          Math.min(f.getDate(), daysInMonth(next.getFullYear(), next.getMonth())));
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
    this.titleEl.setAttribute('aria-label',
      canZoomOut ? `${text}, show ${this.level === 'days' ? 'months' : 'years'}` : text);
    this.prevEl.setAttribute('aria-label', prevLabel);
    this.prevEl.title = prevLabel;
    this.nextEl.setAttribute('aria-label', nextLabel);
    this.nextEl.title = nextLabel;
  }

  /** Six weeks (always six: the popover never changes height), week numbers first. */
  renderDays() {
    const grid  = el('div', 'dp-days', { role: 'grid' });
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
      if (this.select === 'week' && this.shown && isSameDay(startOfWeek(this.shown), monday)) {
        row.classList.add('is-shown');
      }

      const n  = getWeekNumber(monday);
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

// --- TimeDial ---------------------------------------------------------------

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Point on the face at `angle` degrees (0 = twelve o'clock, clockwise). */
function polar(angle, r) {
  const a = (angle * Math.PI) / 180;
  return { x: DIAL_C + r * Math.sin(a), y: DIAL_C - r * Math.cos(a) };
}

/**
 * Clock-face time picker, reconstructed from Android's. The readout on top
 * shows the time being set; its hour and minute switch the face between the
 * two steps. Dragging or tapping on the face moves the hand; letting go in
 * the hour step moves on to the minutes. In the minute step the ring picks
 * single minutes and the tinted inside of the face picks the nearest quarter
 * hour. Nothing is stored until OK (or Enter in the minute step); Cancel,
 * Escape and a tap outside leave the field as it was.
 */
export class TimeDial extends Popover {
  /**
   * @param {object} opts
   * @param {(minutes: number) => void} opts.onPick  called with minutes after
   *                                   midnight, after the dial closed
   * @param {string} [opts.label]      accessible name of the popover
   */
  constructor({ onPick, label = 'Choose a time' }) {
    super({ className: 'time-dial', label });
    this.onPick = onPick;

    this.el.innerHTML = `
      <div class="td-head">
        <div class="td-readout">
          <button type="button" class="td-part td-hour" aria-label="Hour"></button>
          <span class="td-colon" aria-hidden="true">:</span>
          <button type="button" class="td-part td-min" aria-label="Minute"></button>
          <div class="td-ampm" role="group" aria-label="${DAY_PERIODS.join(' / ')}">
            <button type="button" class="td-ap" data-pm="0">${DAY_PERIODS[0]}</button>
            <button type="button" class="td-ap" data-pm="1">${DAY_PERIODS[1]}</button>
          </div>
        </div>
        <div class="td-note" aria-live="polite"></div>
      </div>
      <svg class="td-dial" viewBox="0 0 256 256" tabindex="0" role="slider">
        <circle class="td-face" cx="${DIAL_C}" cy="${DIAL_C}" r="${DIAL_FACE_R}"/>
        <g class="td-quarters">
          <circle class="td-quarter-zone" cx="${DIAL_C}" cy="${DIAL_C}" r="${QUARTER_R}"/>
        </g>
        <g class="td-hand-group">
          <line class="td-hand" x1="${DIAL_C}" y1="${DIAL_C}" x2="${DIAL_C}" y2="${DIAL_C - RING_OUTER_R}"/>
          <circle class="td-knob" cx="${DIAL_C}" cy="${DIAL_C - RING_OUTER_R}" r="${KNOB_R}"/>
          <circle class="td-knob-dot" cx="${DIAL_C}" cy="${DIAL_C - RING_OUTER_R}" r="2.5"/>
        </g>
        <circle class="td-center" cx="${DIAL_C}" cy="${DIAL_C}" r="3.5"/>
        <g class="td-labels"></g>
      </svg>
      <div class="td-foot">
        <button type="button" class="btn btn-ghost td-cancel">Cancel</button>
        <button type="button" class="btn btn-primary td-ok">OK</button>
      </div>`;

    const $ = (sel) => this.el.querySelector(sel);
    this.hourEl   = $('.td-hour');
    this.minEl    = $('.td-min');
    this.ampmEl   = $('.td-ampm');
    this.noteEl   = $('.td-note');
    this.dialEl   = $('.td-dial');
    this.handGrp  = $('.td-hand-group');
    this.handEl   = $('.td-hand');
    this.knobEl   = $('.td-knob');
    this.dotEl    = $('.td-knob-dot');
    this.labelsEl = $('.td-labels');
    this.quarters = $('.td-quarters');
    this.ampmEl.hidden = !HOUR12;

    // Small marks inside the face for the quarter-hour zone of the minute step
    for (const [i, text] of ['00', '15', '30', '45'].entries()) {
      const p = polar(i * 90, QUARTER_R - 20);
      const t = svg('text', { x: p.x, y: p.y, class: 'td-quarter-label' });
      t.textContent = text;
      this.quarters.appendChild(t);
    }

    this.hourEl.addEventListener('click', () => this.setStep('hours'));
    this.minEl.addEventListener('click', () => this.setStep('minutes'));
    this.ampmEl.addEventListener('click', (e) => {
      const b = e.target.closest('.td-ap');
      if (b) this.setPm(b.dataset.pm === '1');
    });
    $('.td-cancel').addEventListener('click', () => this.cancel());
    $('.td-ok').addEventListener('click', () => this.confirm());

    this.dialEl.addEventListener('pointerdown', (e) => this.onDialDown(e));
    this.dialEl.addEventListener('pointermove', (e) => this.onDialMove(e));
    this.dialEl.addEventListener('pointerup', (e) => this.onDialUp(e));
    this.dialEl.addEventListener('pointercancel', () => this.endDrag());
    this.dialEl.addEventListener('keydown', (e) => this.onDialKey(e));
  }

  /**
   * @param {object} opts
   * @param {HTMLElement} opts.anchor
   * @param {number} opts.value          minutes after midnight to start from
   * @param {() => (number|null)} [opts.durationFrom]  start time in minutes
   *        if the readout should say how long the event would be, else null
   */
  open({ anchor, value, durationFrom = null }) {
    this.value = value;
    this.durationFrom = durationFrom;
    this.handAngle = null;          // no hand animation on opening
    this.step = 'hours';
    this.renderFace();
    this.update();
    this.show(anchor);
    this.dialEl.focus({ preventScroll: true });
  }

  confirm() {
    this.close(true);
    this.onPick?.(this.value);
  }

  // -- state -------------------------------------------------------

  get hour()   { return Math.floor(this.value / 60); }
  get minute() { return this.value % 60; }
  get pm()     { return this.hour >= 12; }

  setTime(hour, minute) {
    this.value = ((hour % 24) + 24) % 24 * 60 + ((minute % 60) + 60) % 60;
    this.update();
  }

  setPm(pm) {
    if (pm !== this.pm) this.setTime(this.hour + (pm ? 12 : -12), this.minute);
  }

  /** Hour or minute step; the face takes the focus either way, for the arrow keys. */
  setStep(step) {
    if (step !== this.step) {
      this.step = step;
      this.renderFace();
      this.update();
    }
    this.dialEl.focus({ preventScroll: true });
  }

  // -- drawing -----------------------------------------------------

  /** The numbers on the face for the current step (crossfaded in). */
  renderFace() {
    const g = svg('g', { class: 'td-labels td-enter' });
    const add = (value, angle, r, text, inner = false) => {
      const p = polar(angle, r);
      const t = svg('text', { x: p.x, y: p.y, class: inner ? 'td-num td-inner' : 'td-num', 'data-value': value });
      t.textContent = text;
      g.appendChild(t);
    };

    if (this.step === 'hours') {
      for (let i = 0; i < 12; i++) {
        add(i === 0 ? 12 : i, i * 30, RING_OUTER_R, String(i === 0 ? 12 : i));
        if (!HOUR12) add(i === 0 ? 0 : i + 12, i * 30, RING_INNER_R, i === 0 ? '00' : String(i + 12), true);
      }
    } else {
      for (let i = 0; i < 12; i++) add(i * 5, i * 30, RING_OUTER_R, String(i * 5).padStart(2, '0'));
    }
    this.labelsEl.replaceWith(g);
    this.labelsEl = g;
    this.el.dataset.step = this.step;
    this.quarters.style.display = this.step === 'minutes' ? '' : 'none';
  }

  /** Readout, hand, highlighted number, slider values, duration note. */
  update() {
    const h = this.hour, m = this.minute;

    this.hourEl.textContent = HOUR12 ? String(h % 12 || 12) : String(h).padStart(2, '0');
    this.minEl.textContent  = String(m).padStart(2, '0');
    this.hourEl.classList.toggle('is-active', this.step === 'hours');
    this.minEl.classList.toggle('is-active', this.step === 'minutes');
    this.hourEl.setAttribute('aria-pressed', String(this.step === 'hours'));
    this.minEl.setAttribute('aria-pressed', String(this.step === 'minutes'));
    for (const b of this.ampmEl.children) {
      const on = (b.dataset.pm === '1') === this.pm;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    }

    // hand: angle and length (inner ring for 00 and 13–23 in 24-hour locales)
    let angle, r, selected;
    if (this.step === 'hours') {
      const inner = !HOUR12 && (h === 0 || h > 12);
      angle = (h % 12) * 30;
      r = inner ? RING_INNER_R : RING_OUTER_R;
      selected = HOUR12 ? (h % 12 || 12) : h;
    } else {
      angle = m * 6;
      r = RING_OUTER_R;
      selected = m % 5 === 0 ? m : null;
    }
    this.moveHand(angle, r);
    for (const t of this.labelsEl.children) {
      t.classList.toggle('is-selected', selected !== null && +t.dataset.value === selected);
    }
    this.dotEl.style.display = selected === null ? '' : 'none'; // a minute between the numbers

    const d = this.dialEl;
    d.setAttribute('aria-label', this.step === 'hours' ? 'Hour' : 'Minute');
    d.setAttribute('aria-valuemin', '0');
    d.setAttribute('aria-valuemax', this.step === 'hours' ? '23' : '59');
    d.setAttribute('aria-valuenow', String(this.step === 'hours' ? h : m));
    d.setAttribute('aria-valuetext', formatTime(this.value));

    const start = this.durationFrom?.();
    this.noteEl.classList.toggle('is-negative', start != null && this.value < start);
    this.noteEl.textContent = start == null ? ''
      : this.value < start ? 'Before the start' : formatDuration(this.value - start);
  }

  /** Rotates the hand the short way round (animated unless dragging). */
  moveHand(angle, r) {
    if (this.handAngle == null) {
      this.handAngle = angle;
      this.handGrp.classList.add('td-instant');
    } else {
      this.handAngle += ((angle - this.handAngle) % 360 + 540) % 360 - 180;
      this.handGrp.classList.toggle('td-instant', !!this.dragging);
    }
    this.handGrp.style.transform = `rotate(${this.handAngle}deg)`;
    this.handEl.setAttribute('y2', DIAL_C - r + KNOB_R);
    this.knobEl.setAttribute('cy', DIAL_C - r);
    this.dotEl.setAttribute('cy', DIAL_C - r);
  }

  // -- pointer -----------------------------------------------------

  onDialDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this.dialEl.setPointerCapture(e.pointerId);
    this.dragging = true;
    this.dialEl.focus({ preventScroll: true });
    this.applyPoint(e);
  }

  onDialMove(e) {
    if (this.dragging) this.applyPoint(e);
  }

  onDialUp(e) {
    if (!this.dragging) return;
    this.applyPoint(e);
    this.endDrag();
    if (this.step === 'hours') this.setStep('minutes'); // as on Android: hour first, then minutes
  }

  endDrag() {
    this.dragging = false;
    this.handGrp.classList.remove('td-instant');
  }

  /**
   * Pointer position → time. Hours: the nearest of the twelve positions, on
   * the inner or outer ring by distance. Minutes: the ring gives single
   * minutes, the inside of the face the nearest quarter hour.
   */
  applyPoint(e) {
    const rect  = this.dialEl.getBoundingClientRect();
    const scale = 256 / rect.width;
    const x = (e.clientX - rect.left) * scale - DIAL_C;
    const y = (e.clientY - rect.top)  * scale - DIAL_C;
    const r = Math.hypot(x, y);
    const angle = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;

    if (this.step === 'hours') {
      const pos = Math.round(angle / 30) % 12;                 // 0 = twelve o'clock
      if (HOUR12) {
        this.setTime((pos || 12) % 12 + (this.pm ? 12 : 0), this.minute);
      } else {
        const inner = r < (RING_INNER_R + RING_OUTER_R) / 2;
        this.setTime(inner ? (pos === 0 ? 0 : pos + 12) : (pos === 0 ? 12 : pos), this.minute);
      }
    } else {
      const minute = r < QUARTER_R
        ? (Math.round(angle / 90) % 4) * 15                    // inside: quarter hours
        : Math.round(angle / 6) % 60;                          // ring: single minutes
      this.setTime(this.hour, minute);
    }
  }

  // -- keyboard ----------------------------------------------------

  /**
   * ↑ / → one hour or minute later, ↓ / ← earlier; Page Up / Down: three
   * hours or a quarter hour (snapping to quarters); Enter: on to the
   * minutes, then OK.
   */
  onDialKey(e) {
    const h = this.hour, m = this.minute;
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    const page = { PageUp: 1, PageDown: -1 }[e.key];

    if (step || page) {
      e.preventDefault();
      if (this.step === 'hours') this.setTime(h + (step ?? page * 3), m);
      else if (step)             this.setTime(h, m + step);
      else {
        const q = page > 0 ? Math.floor(m / 15) * 15 + 15 : Math.ceil(m / 15) * 15 - 15;
        this.setTime(h, q);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.step === 'hours' ? this.setStep('minutes') : this.confirm();
    }
  }
}

// --- Field upgrades -----------------------------------------------------------

const controls = new Map(); // upgraded input → its visible control
const nativeValue    = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
const nativeDisabled = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'disabled');

/** The element to style or focus for `input` (its visible control, if upgraded). */
export function visibleControlOf(input) {
  return controls.get(input) ?? input;
}

/**
 * Shared part of the field upgrades: puts a field button (text + icon) where
 * `input` was and keeps `input` (hidden) as the holder of the value.
 * Assignments to input.value re-render the button; input.disabled is
 * mirrored onto it. Returns the button, its text element and commit(v),
 * which sets the value as if the user had entered it ('input' + 'change').
 */
function upgradeInput(input, icon) {
  const button = el('button', 'tui-field-btn', { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  button.id = `${input.id}-btn`;
  button.innerHTML = `<span class="tui-field-text"></span>${icon}`;
  const text = button.querySelector('.tui-field-text');

  const field = el('div', 'tui-field');
  input.replaceWith(field);
  input.type = 'hidden';
  field.append(input, button);
  document.querySelector(`label[for="${input.id}"]`)?.setAttribute('for', button.id);
  controls.set(input, button);

  const upgrade = { field, button, text, refresh: () => {} };
  Object.defineProperty(input, 'value', {
    configurable: true,
    get() { return nativeValue.get.call(this); },
    set(v) { nativeValue.set.call(this, v); upgrade.refresh(); },
  });
  Object.defineProperty(input, 'disabled', {
    configurable: true,
    get() { return nativeDisabled.get.call(this); },
    set(v) { nativeDisabled.set.call(this, v); button.disabled = !!v; },
  });
  upgrade.commit = (v) => {
    input.value = v;
    input.dispatchEvent(new Event('input',  { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return upgrade;
}

/**
 * <input type="date"> → a field showing the date that opens a DayPicker.
 * @returns {{ field: HTMLElement, button: HTMLButtonElement, picker: DayPicker }}
 *          field: the element to show/hide in place of the input
 */
export function upgradeDateInput(input, { label = 'Choose a date', placeholder = 'Choose a date' } = {}) {
  const f = upgradeInput(input, CALENDAR_ICON);
  const parse = () => (input.value ? new Date(`${input.value}T00:00:00`) : null);

  f.refresh = () => {
    const d = parse();
    f.text.textContent = d
      ? d.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
      : placeholder;
    f.button.classList.toggle('is-empty', !d);
    f.button.setAttribute('aria-label', `${label}: ${d ? f.text.textContent : 'not set'}`);
  };

  const picker = new DayPicker({ label, onPick: (date) => f.commit(toDateInputValue(date)) });
  f.button.addEventListener('click', () => {
    if (picker.isOpen) { picker.close(true); return; }
    const d = parse();
    picker.open({ anchor: f.button, value: d ?? new Date(), select: 'day', shown: d });
  });

  f.refresh();
  return { field: f.field, button: f.button, picker };
}

/**
 * <input type="time"> → a field showing the time in the locale's format
 * that opens a TimeDial.
 * @param {object} [opts]
 * @param {string} [opts.label]
 * @param {string} [opts.placeholder]
 * @param {() => (number|null)} [opts.durationFrom]  start time in minutes if
 *        the dial should show how long the event would be (an end time on
 *        the start's day), else null
 * @returns {{ field: HTMLElement, button: HTMLButtonElement, dial: TimeDial }}
 */
export function upgradeTimeInput(input, { label = 'Time', placeholder = 'Choose a time', durationFrom = null } = {}) {
  const f = upgradeInput(input, CLOCK_ICON);
  const current = () => timeToMinutes(input.value);

  f.refresh = () => {
    const m = current();
    f.text.textContent = m == null ? placeholder : formatTime(m);
    f.button.classList.toggle('is-empty', m == null);
    f.button.setAttribute('aria-label', `${label}: ${m == null ? 'not set' : f.text.textContent}`);
  };

  const dial = new TimeDial({ label, onPick: (min) => f.commit(minutesToHHMM(min)) });
  f.button.addEventListener('click', () => {
    if (dial.isOpen) { dial.close(true); return; }
    dial.open({ anchor: f.button, value: current() ?? 9 * 60, durationFrom });
  });

  f.refresh();
  return { field: f.field, button: f.button, dial };
}