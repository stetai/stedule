/**
 * time-ui.js — the app's date and time pickers, in one place.
 *
 * Every date or time choice in the app goes through this file, so a change
 * here changes all of them. Popover is the base of both pickers: a floating
 * panel opened from an element, placed below it (or above, if there's no
 * room), closed by Escape, an outside tap or tabbing away, and only ever one
 * open at a time. DayPicker is the calendar, with three levels (a month of
 * weeks with week numbers, a year of months, twelve years); its title steps
 * out a level and a pick steps back in. Its days are one endless list of
 * weeks: a month change scrolls it (animated), a swipe drags it and settles
 * on the nearest month, and the wheel steps a month per notch. TimeDial is the clock face known from
 * Android: the hand is dragged or tapped to an hour, then to a minute, with
 * an inner ring for 13–00 in 24-hour locales and an AM/PM switch in 12-hour
 * ones. In the minute step the inside of the face is a second zone: a tap or
 * drag there snaps to the nearest quarter hour, while the ring around it
 * keeps single minutes. Times can also be typed on the keyboard, digit by
 * digit like in a browser's time field, also straight into a closed field.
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
const TYPE_RESET_MS = 1200; // typed digits: a pause this long starts a new number

/** Whether the locale writes times with AM / PM (decides the dial's rings). */
const HOUR12 = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric' }).resolvedOptions().hour12 ?? false;

/** The locale's words for AM and PM. */
const DAY_PERIODS = [9, 21].map((h) =>
  new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', hour12: true })
    .formatToParts(new Date(2000, 0, 1, h)).find((p) => p.type === 'dayPeriod')?.value ?? (h < 12 ? 'AM' : 'PM'));

//const CHEVRON_LEFT  = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
//const CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
//const CLOCK_ICON    = '<svg class="tui-field-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
//const CALENDAR_ICON = '<svg class="tui-field-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
const CHEVRON_LEFT  = '<span class="icon icon-leftangle" role="img" aria-hidden="true"></span>';
const CHEVRON_RIGHT = '<span class="icon icon-rightangle" role="img" aria-hidden="true"></span>';
const CALENDAR_ICON = '<span class="icon icon-calendar" role="img" aria-hidden="true"></span>';
const CLOCK_ICON    = '<span class="icon icon-clock" role="img" aria-hidden="true"></span>';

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

// Days level. At rest it is a plain grid of the month's six weeks. While a
// month change, swipe or wheel step moves it, the six rows are swapped for a
// strip of weeks moved with a transform (no native scrolling, so no
// scrollbar); when it settles, the plain grid of the new month takes over
// again. So the calendar looks exactly like a static grid whenever it isn't
// moving (no composited layer, no edge fade on its text).
// Weeks are counted from a fixed week (`EPOCH`), which makes a position in
// the strip a plain number: `pos` is the index of the week at the top of the
// window, fractional while it moves.
const DP_ROW_PX        = 34;                     // a week row (= .dp-day height in style.css)
const DP_GAP_PX        = 2;                      // gap between rows (= .dp-weeks-track gap)
const DP_PITCH         = DP_ROW_PX + DP_GAP_PX;
const DP_ROWS          = 6;                      // weeks in view
const DP_BUILT_BEFORE  = 10;                     // weeks kept built above …
const DP_BUILT_AFTER   = 20;                     // … and below the top of the view
const DP_EDGE_WEEKS    = 4;                      // rebuild when the view gets this close to an end
const DP_DRAG_PX       = 6;                      // movement before a press becomes a swipe
const DP_FLING_MS      = 140;                    // how far a flick carries (velocity × this)
const WHEEL_NOTCH_PX   = 40;                     // wheel / trackpad travel per month step
const WHEEL_REPEAT_MS  = 90;                     // trackpads: at most one step per this
const SWIPE_STEP_PX    = 40;                     // months / years grids: swipe distance for a step

const EPOCH    = startOfWeek(new Date(1970, 0, 7));
const utcDay   = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
const weekIdx  = (d) => Math.round((utcDay(startOfWeek(d)) - utcDay(EPOCH)) / (7 * 86400000));
const rowStart = (i) => addDays(EPOCH, 7 * i);
const monthPos = (month) => weekIdx(firstOfMonth(month));          // the week holding the 1st
/** The month a list position reads as: the one the third row is in. */
const monthAt  = (pos) => firstOfMonth(addDays(rowStart(Math.round(pos) + 2), 3));
const easeOut  = (t) => 1 - Math.pow(1 - t, 3);
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');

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
    // Anywhere on the calendar the wheel steps a month (year, twelve years)
    this.el.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });

    this.wheelAcc = 0;
    this.wheelAt  = 0;
    this.stepAt   = 0;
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
    this.slide  = 0;
    this.render();
    this.show(anchor);
    this.focusCell();
  }

  close(returnFocus = false) {
    this.stopTween();
    super.close(returnFocus);
  }

  pick(date) {
    this.close(true);
    this.onPick?.(startOfDay(date));
  }

  /** Previous / next month (scrolls), year or block of years (slides). */
  shift(dir) {
    const y = this.view.getFullYear(), m = this.view.getMonth();
    if (this.level === 'days') {
      this.scrollToMonth(new Date(y, m + dir, 1));
      return;
    }
    this.view  = this.level === 'months' ? new Date(y + dir, m, 1) : new Date(y + dir * YEARS_SHOWN, m, 1);
    this.slide = dir;
    this.render();
  }

  /** The title: days → months → years. */
  zoomOut() {
    if (this.level === 'days') this.level = 'months';
    else if (this.level === 'months') this.level = 'years';
    else return;
    this.slide = 0;
    this.render();
    this.focusCell();
  }

  onCellClick(e) {
    if (this.suppressClick) return; // the end of a swipe, not a pick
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
    this.slide = 0;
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
      if (!next) return;
      e.preventDefault();
      this.focus = startOfDay(next);
      if (!sameMonth(this.focus, this.view)) {
        this.scrollToMonth(firstOfMonth(this.focus), true); // into the new month
      } else if (this.moving) {
        this.dayButton(this.focus)?.focus({ preventScroll: true }); // the grid follows when it settles
      } else {
        this.updateRoving();
        this.focusCell();
      }
      return;
    }

    const unit = this.level === 'months' ? 1 : 12; // months per cell
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
    const page = { PageUp: -1, PageDown: 1 }[e.key];
    const months = step ? step * unit
                 : page ? page * unit * (this.level === 'months' ? 12 : YEARS_SHOWN) : 0;
    if (!months) return;
    e.preventDefault();
    const before = this.view;
    next = new Date(before.getFullYear(), before.getMonth() + months, 1);
    this.view  = next;
    this.focus = new Date(next.getFullYear(), next.getMonth(),
      Math.min(f.getDate(), daysInMonth(next.getFullYear(), next.getMonth())));
    // slide only when the grid's page changes (another year / block of years)
    const page0 = this.level === 'months' ? before.getFullYear() : Math.floor(before.getFullYear() / YEARS_SHOWN);
    const page1 = this.level === 'months' ? next.getFullYear()   : Math.floor(next.getFullYear() / YEARS_SHOWN);
    this.slide = Math.sign(page1 - page0);
    this.render();
    this.focusCell();
  }

  /**
   * One month (year, twelve years) per wheel notch while the pointer is on
   * the calendar. A trackpad sends many small deltas: they add up to steps,
   * at most one per WHEEL_REPEAT_MS.
   */
  onWheel(e) {
    if (!this.isOpen || !e.deltaY) return;
    e.preventDefault(); // the page or dialog behind doesn't scroll
    const px  = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const now = performance.now();

    if (Math.abs(px) >= WHEEL_NOTCH_PX) {          // a mouse wheel notch
      this.wheelAcc = 0;
      this.shift(Math.sign(px));
      return;
    }
    if (now - this.wheelAt > 200) this.wheelAcc = 0; // a new gesture
    this.wheelAt = now;
    this.wheelAcc += px;
    if (Math.abs(this.wheelAcc) >= WHEEL_NOTCH_PX && now - this.stepAt >= WHEEL_REPEAT_MS) {
      this.stepAt = now;
      this.shift(Math.sign(this.wheelAcc));
      this.wheelAcc = 0;
    }
  }

  focusCell() {
    (this.bodyEl.querySelector('button[tabindex="0"]') ?? this.titleEl).focus({ preventScroll: true });
  }

  render() {
    const today = new Date();
    this.el.dataset.level  = this.level;
    this.el.dataset.select = this.select;
    this.stopTween();

    if (this.level === 'days') {
      this.bodyEl.replaceChildren(this.renderDays()); // sets the head itself, live while scrolling
    } else if (this.level === 'months') {
      const y = this.view.getFullYear();
      this.setHead(String(y), y === today.getFullYear(), 'Previous year', 'Next year', true);
      this.bodyEl.replaceChildren(this.withSlide(this.renderMonths()));
    } else {
      const start = Math.floor(this.view.getFullYear() / YEARS_SHOWN) * YEARS_SHOWN;
      this.setHead(`${start} – ${start + YEARS_SHOWN - 1}`, false,
        `Previous ${YEARS_SHOWN} years`, `Next ${YEARS_SHOWN} years`, false);
      this.bodyEl.replaceChildren(this.withSlide(this.renderYears(start)));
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

  // -- days level ----------------------------------------------------

  /** Weekday names and the six weeks of this.view. */
  renderDays() {
    const grid = el('div', 'dp-days', { role: 'grid' });

    const head = el('div', 'dp-row dp-weekdays', { role: 'row' });
    head.appendChild(el('span'));
    for (let d = 0; d < 7; d++) {
      const name = el('span');
      name.textContent = addDays(EPOCH, d).toLocaleDateString(LOCALE, { weekday: 'narrow' });
      head.appendChild(name);
    }

    this.weeksEl = el('div', 'dp-weeks');
    this.weeksEl.addEventListener('pointerdown',   (e) => this.onDragStart(e));
    this.weeksEl.addEventListener('pointermove',   (e) => this.onDragMove(e));
    this.weeksEl.addEventListener('pointerup',     (e) => this.onDragEnd(e));
    this.weeksEl.addEventListener('pointercancel', (e) => this.onDragEnd(e));
    // Only the transform moves the weeks. An overflow: hidden box can still be
    // scrolled by script (focus, find in page …), which would put the strip
    // out of line with this.pos: undo that at once.
    this.weeksEl.addEventListener('scroll', () => { this.weeksEl.scrollTop = 0; });
    grid.append(head, this.weeksEl);

    this.moving = false;
    this.showMonth();
    return grid;
  }

  /** At rest: the six weeks of this.view as a plain grid. */
  showMonth() {
    const start = startOfWeek(this.view);
    // keep the roving focus on a day that's on screen
    if (this.focus < start || this.focus >= addDays(start, 42)) this.focus = new Date(this.view);

    const rows = [];
    for (let w = 0; w < DP_ROWS; w++) rows.push(this.weekRow(addDays(start, 7 * w), this.view));
    this.weeksEl.replaceChildren(...rows);
    this.weeksEl.classList.remove('is-moving');
    this.trackEl  = null;
    this.moving   = false;
    this.restMonth = this.view;
    this.setHead(this.view.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }),
      sameMonth(this.view, new Date()), 'Previous month', 'Next month', true);
  }

  /**
   * One week. `month` (at rest): days outside it are dimmed and the focused
   * day takes the tab stop. Without it (the moving strip) the dimming
   * follows the month passing by (syncMonth).
   */
  weekRow(monday, month = null) {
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
      b.dataset.date  = toDateInputValue(day);
      b.dataset.month = `${day.getFullYear()}-${day.getMonth()}`;
      if (month && isSameDay(day, this.focus)) b.tabIndex = 0;
      if (month && !sameMonth(day, month)) b.classList.add('out');
      if (isToday(day)) b.classList.add('today');
      if (this.select === 'day' && this.shown && isSameDay(day, this.shown)) b.classList.add('is-shown');
      row.appendChild(b);
    }
    return row;
  }

  dayButton(date) {
    return this.weeksEl.querySelector(`.dp-day[data-date="${toDateInputValue(date)}"]`);
  }

  /** At rest: moves the tab stop to this.focus. */
  updateRoving() {
    const key = toDateInputValue(this.focus);
    for (const b of this.weeksEl.querySelectorAll('button')) {
      b.tabIndex = b.classList.contains('dp-day') && b.dataset.date === key ? 0 : -1;
    }
  }

  /** Swaps the resting grid for the strip, at the same spot on screen. */
  startMoving() {
    if (this.moving) return;
    const hadFocus = this.weeksEl.contains(document.activeElement);
    this.moving  = true;
    this.trackEl = el('div', 'dp-weeks-track');
    this.weeksEl.replaceChildren(this.trackEl);
    this.weeksEl.classList.add('is-moving');
    this.pos = monthPos(this.restMonth);
    this.buildWeeks(this.pos - DP_BUILT_BEFORE);
    this.applyPos();
    if (hadFocus) this.dayButton(this.focus)?.focus({ preventScroll: true });
  }

  /** Settled: the plain grid of this.view again. */
  stopMoving() {
    const hadFocus = this.weeksEl.contains(document.activeElement);
    this.showMonth();
    if (hadFocus) this.focusCell();
  }

  /** (Re)builds the strip from week index `start` on. */
  buildWeeks(start) {
    this.builtFrom = start;
    const rows = [];
    for (let i = start; i < start + DP_BUILT_BEFORE + DP_BUILT_AFTER; i++) rows.push(this.weekRow(rowStart(i)));
    this.trackEl.replaceChildren(...rows);
    this.activeMonth = null; // new rows: their dimming is set by syncMonth()
  }

  /** Moves the strip to this.pos, keeping enough weeks built around it. */
  applyPos() {
    const top = this.pos - this.builtFrom, bottom = this.builtFrom + DP_BUILT_BEFORE + DP_BUILT_AFTER - (this.pos + DP_ROWS);
    if (top < DP_EDGE_WEEKS || bottom < DP_EDGE_WEEKS) {
      const hadFocus = this.trackEl.contains(document.activeElement);
      this.buildWeeks(Math.round(this.pos) - DP_BUILT_BEFORE);
      if (hadFocus) this.dayButton(this.focus)?.focus({ preventScroll: true });
    }
    this.trackEl.style.transform = `translateY(${-(this.pos - this.builtFrom) * DP_PITCH}px)`;
    this.syncMonth();
  }

  /** While moving: title and dimming follow the month passing by. */
  syncMonth() {
    const m = monthAt(this.pos);
    if (this.activeMonth && sameMonth(m, this.activeMonth)) return;
    this.activeMonth = m;
    const key = `${m.getFullYear()}-${m.getMonth()}`;
    for (const b of this.trackEl.querySelectorAll('.dp-day')) b.classList.toggle('out', b.dataset.month !== key);
    this.setHead(m.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }),
      sameMonth(m, new Date()), 'Previous month', 'Next month', true);
  }

  /** Scrolls to `month` (from wherever it is, also mid-scroll), then rests there. */
  scrollToMonth(month, focusAfter = false) {
    this.view = firstOfMonth(month);
    this.startMoving();
    this.tweenTo(monthPos(this.view), () => {
      this.stopMoving();
      if (focusAfter) this.focusCell();
    });
  }

  tweenTo(target, done) {
    this.stopTween();
    const from = this.pos, dist = target - from;
    if (!dist || REDUCED_MOTION.matches) {
      this.pos = target;
      this.applyPos();
      done?.();
      return;
    }
    const ms = Math.min(480, 200 + 28 * Math.abs(dist)); // longer trips take a little longer
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      this.pos = from + dist * easeOut(t);
      this.applyPos();
      if (t < 1) this.tween = requestAnimationFrame(step);
      else { this.tween = null; done?.(); }
    };
    this.tween = requestAnimationFrame(step);
  }

  stopTween() {
    if (this.tween) cancelAnimationFrame(this.tween);
    this.tween = null;
  }

  // -- swiping through the weeks ---------------------------------------

  onDragStart(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.drag = { id: e.pointerId, y0: e.clientY, pos0: this.pos, moving: false, samples: [[e.timeStamp, e.clientY]] };
  }

  onDragMove(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const dy = e.clientY - d.y0;
    if (!d.moving) {
      if (Math.abs(dy) < DP_DRAG_PX) return;
      d.moving = true;
      this.stopTween();
      this.startMoving();
      d.y0 = e.clientY; d.pos0 = this.pos;       // no jump by the threshold
      this.weeksEl.setPointerCapture(e.pointerId);
      this.weeksEl.classList.add('is-dragging');
    }
    this.pos = d.pos0 - (e.clientY - d.y0) / DP_PITCH; // the weeks follow the finger
    this.applyPos();
    d.samples.push([e.timeStamp, e.clientY]);
    if (d.samples.length > 6) d.samples.shift();
  }

  /** Lets go: carried on by the flick's speed, settles on the nearest month. */
  onDragEnd(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (!d.moving) return; // a tap: the click picks the day
    this.weeksEl.classList.remove('is-dragging');
    this.suppressClick = true;
    setTimeout(() => { this.suppressClick = false; }, 0);

    const [t0, y0] = d.samples[0], [t1, y1] = d.samples[d.samples.length - 1];
    const velocity = t1 > t0 && e.type !== 'pointercancel' ? (y1 - y0) / (t1 - t0) : 0; // px / ms
    const aim = this.pos - (velocity * DP_FLING_MS) / DP_PITCH;

    const m = monthAt(aim);
    const candidates = [-1, 0, 1].map((k) => new Date(m.getFullYear(), m.getMonth() + k, 1));
    const target = candidates.reduce((a, b) => (Math.abs(monthPos(b) - aim) < Math.abs(monthPos(a) - aim) ? b : a));
    this.scrollToMonth(target);
  }

  // -- months / years levels ---------------------------------------------

  /** Slides a new page of months / years in from the direction of travel; swipeable. */
  withSlide(grid) {
    if (this.slide) grid.classList.add(this.slide > 0 ? 'dp-slide-next' : 'dp-slide-prev');
    this.slide = 0;
    let start = null;
    grid.addEventListener('pointerdown', (e) => { start = { id: e.pointerId, y: e.clientY }; });
    grid.addEventListener('pointerup', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const dy = e.clientY - start.y;
      start = null;
      if (Math.abs(dy) < SWIPE_STEP_PX) return;
      this.suppressClick = true;
      setTimeout(() => { this.suppressClick = false; }, 0);
      this.shift(dy < 0 ? 1 : -1); // swipe up: later, as in the days list
    });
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
 *
 * Keyboard entry (typeKey): digits fill the hour, and as soon as the hour
 * can't take another digit the dial moves on to the minutes ("9", "14";
 * in 12-hour locales "1" waits for 10–12). Then digits fill the minutes.
 * ':' or '.' moves on to the minutes, Backspace undoes the digits typed in
 * the current step (or goes back to the hour), A / P set AM / PM, and Enter
 * stores the time. A digit that can't continue the hour ("2" then "7")
 * starts the minutes instead.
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
        <button type="button" class="btn btn-ghost td-cancel">
          <span class="icon icon-cancel" role="img" aria-label="Cancel"></span>
        </button>
        <button type="button" class="btn btn-primary td-ok">
          <span class="icon icon-confirm" role="img" aria-label="Save"></span>
        </button>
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
    // Typing works wherever the focus is in the dial (face, readout, buttons)
    this.el.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.typeKey(e.key)) e.preventDefault();
    });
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
    this.typing = null;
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
      this.typing = null;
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
    // digits typed so far show as typed, with a caret line under them
    const typed = this.typing?.buf ? this.typing : null;
    if (typed) (typed.step === 'hours' ? this.hourEl : this.minEl).textContent = typed.buf;
    this.hourEl.classList.toggle('is-typing', typed?.step === 'hours');
    this.minEl.classList.toggle('is-typing', typed?.step === 'minutes');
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
    this.typing = null;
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
      this.typing = null;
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

  // -- keyboard entry ----------------------------------------------

  /**
   * Handles one key of keyboard entry; returns whether it was used.
   * See the TimeDial class comment for the rules.
   */
  typeKey(key) {
    const now = performance.now();
    if (this.typing && (now - this.typing.at > TYPE_RESET_MS || this.typing.step !== this.step)) {
      this.typing = null; // a pause, or the step changed: the next digit starts afresh
    }

    if (/^\d$/.test(key)) {
      this.typeDigit(+key);
      return true;
    }
    if (key === ':' || key === '.') {
      this.typing = null;
      if (this.step === 'hours') this.setStep('minutes');
      else this.update();
      return true;
    }
    if (key === 'Backspace') {
      if (this.typing) {
        this.value  = this.typing.before; // undo what was typed in this step
        this.typing = null;
        this.update();
      } else if (this.step === 'minutes') {
        this.setStep('hours');
      }
      return true;
    }
    if (HOUR12) {
      const k = key.toLowerCase();
      if (k === 'a' || k === DAY_PERIODS[0][0].toLowerCase()) { this.setPm(false); return true; }
      if (k === 'p' || k === DAY_PERIODS[1][0].toLowerCase()) { this.setPm(true);  return true; }
    }
    return false;
  }

  typeDigit(d) {
    const t = this.typing ?? (this.typing = { step: this.step, buf: '', before: this.value });
    t.at = performance.now();
    const buf = t.buf + d;
    const n   = +buf;

    if (this.step === 'hours') {
      const max = HOUR12 ? 12 : 23;
      const setHour = (v) => this.setTime(HOUR12 ? (v % 12) + (this.pm ? 12 : 0) : v, this.minute);
      if (buf.length === 1) {
        t.buf = buf;
        if (!(HOUR12 && d === 0)) setHour(d); else this.update(); // 12-hour "0" waits for 1–9
        if (d * 10 > max) this.setStep('minutes');               // no second digit possible
        return;
      }
      if (n <= max && !(HOUR12 && n === 0)) {
        setHour(n);
        this.setStep('minutes');
        return;
      }
      // "27", "13" (12-hour): the first digit was the hour, this one starts the minutes
      this.setStep('minutes');
      this.typeDigit(d);
      return;
    }

    // minutes
    if (buf.length === 1) {
      t.buf = buf;
      this.setTime(this.hour, d);
      if (d >= 6) this.typing = null; // "7" can only mean :07
      this.update();
      return;
    }
    this.typing = null;               // two digits: complete (the first was 0–5)
    this.setTime(this.hour, n);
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
  const openDial = () => dial.open({ anchor: f.button, value: current() ?? 9 * 60, durationFrom });
  f.button.addEventListener('click', () => {
    if (dial.isOpen) dial.close(true);
    else openDial();
  });
  // Typing a digit on the field opens the dial and enters the time right away
  f.button.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !/^\d$/.test(e.key) || f.button.disabled) return;
    e.preventDefault();
    if (!dial.isOpen) openDial();
    dial.typeKey(e.key);
  });
  f.button.title = 'Type a time or pick it on the dial';

  f.refresh();
  return { field: f.field, button: f.button, dial };
}