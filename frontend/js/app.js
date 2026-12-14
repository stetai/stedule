/**
 * app.js — UI Controller
 */
 
// -- imports -------------------------------------------------
 
const v = new URL(import.meta.url).search;
 
const _isTauri = !!window.__TAURI__?.core;
 
import {
  getLocalSetting,
  getSetting,
  loadSyncedSettings,
  saveLocalSetting,
  saveSyncedSettings,
  setPersistentSetting,
  setSetting
} from './settings.js';
 
import {
  getFileName,
  getFilePath,
  getFolderName,
  getReviewLocation,
  hasFileOpen,
  hasReviewFile,
  isFirefox,
  lastBackupFailed,
  listIcsInFolder,
  openFile,
  openFileByPath,
  openFolder,
  openReviewFile,
  openSettingsFile,
  pickIcsInFolder,
  readReview,
  restoreFileFromHandle,
  restoreFolder,
  restoreReviewFile,
  setBackupStartHook,
  takeBackupReport,
  writeFile,
  writeReview
} from './storage.js';
 
import {
  AVERAGE_WINDOW_DAYS,
  AXES,
  AXIS_KEYS,
  SCORE_MAX,
  SCORE_MIN,
  averageScores,
  dateKey,
  deleteReview,
  displayHex,
  firstReviewDate,
  getReview,
  getVisibleAxes,
  hasReview,
  isAxisVisible,
  isGrayscale,
  isReviewDataLoaded,
  loadReviews,
  reviewColor,
  reviewCount,
  serializeReviews,
  setGrayscale,
  setReview,
  setVisibleAxes
} from './review.js';
 
import {
  addDays,
  addTime,
  combineDateAndTime,
  createEvent,
  dayDiff,
  endOfDay,
  eventsOnDay,
  getAdjWeekday,
  isSameDay,
  isToday,
  parseICS,
  parseRRule,
  refreshNotifs,
  serializeICS,
  startOfDay,
  startOfWeek,
  toDateInputValue, toTimeInputValue
} from './calendar.js';
 
import {
  DayPicker,
  closeOpenPicker,
  getWeekNumber,
  isPickerOpen,
  timeToMinutes,
  upgradeDateInput,
  upgradeTimeInput,
  visibleControlOf
} from './time-ui.js';
 
// ============================================================
// APPLICATION STATE
// ============================================================
 
let _settingChanged=false;        // Track whether settings have been changed since opening them
 
let events         = [];          // All parsed event objects
let _icsLoaded      = false;      // An .ics was read and parsed
let currentDate    = new Date();  // The date the calendar is currently showing
let currentView    = 'week';      // 'month' | 'week' | 'day' (week/day = future work)
let editingId      = null;        // ID of the event currently in the modal, or null
 
let editingOriginalDate = null;   // (YYYY-MM-DD) which occurrence of a recurring event to edit
 
// event draft
let draftEvent     = null;        // Event that is being worked on in quickadd
let draftOutlineEl = null;        // Outline of quickadd
let moving         = false;       // Currently moving event draft?
let startTop       = 0;
let weekScrollEl   = null;
let startScrollTop = 0;
let weekTrackEl    = null;   // the currently-mounted .week-track element
let trackBusy      = false;  // true while a slide/settle animation is in flight
let weekDrag       = null;   // pending/active swipe gesture, mirrors chipDrag's shape
let draftColumn    = null;        // Column of event draft
let resizing       = false;       // Currently resizing event draft?
let startY         = 0;           //|Default values for quickadd outline
let startHeight    = 0;           //|
 
// dragging an existing (already-saved) event chip
let chipDrag = null;
let suppressNextClick = false; // swallow the ghost click after a non-moving long-press
let suppressClickTimer = null;  // fail-safe so the flag can never outlive the gesture
 
const LONG_PRESS_MS       = 500;  // touch: hold time before a drag starts
const DRAG_MOVE_PX        = 6;    // mouse: movement before pointerdown counts as a drag
const LONG_PRESS_PX       = 10;   // touch: movement that cancels a pending long-press (=scroll)
const DIM_SPEED_PX_PER_MS = 1.3;  // ripple speed for the dim/un-dim wave
const DIM_TRANSITION_MS   = 220;  // must match .week-event.dim-transition in style.css
const DRAG_NAV_REPEAT_MS  = 800;  // holding a dragged event over a week arrow pages again this often
const DRAG_HINT_EDGE_PX   = 6;    // this close to the days' left/right edge counts as leaving the grid
const AUTOSCROLL_ZONE_PX       = 72;   // band at the pane's top/bottom edge where a drag scrolls
const AUTOSCROLL_MAX_PX_PER_MS = 0.8;  // speed at the very edge (and beyond it)
let dimNewWeekChips = false;           // weeks built now start dimmed (an event is being dragged)
const DRAG_LIFT_CLEARANCE_PX = 48;     // touch: the dragged event's top edge ends up this far above the finger
const DRAG_LIFT_MS           = 220;    // the view's shift up when a touch drag starts
 
//future dynamic access
let _weekDayNum    = 7;
let _firstWeekday  = 0; //0 = "Mon", 1 = "Tue", etc
let _seqcDayNum    = 1;
 
// UI 
let _savedScrollTop= null;
 
// Categories
const DEFAULT_EVENT_COLOR = '#A80808';
 
const CATEGORIES = {
  '':          { label: 'No category', color: null,         dismissed: false },
  important:   { label: 'Important',   color: '#f2d9d9',  dismissed: false },
  routine:     { label: 'Routine',     color: '#a64b4b',  dismissed: false },
  chores:      { label: 'Chores',      color: '#a63232',  dismissed: false },
  university:  { label: 'University',  color: '#a6226a',  dismissed: false },
  uni_related: { label: 'Uni-related', color: '#a64b80',  dismissed: false },
  dorm_council:{ label: 'Dorm Council',color: '#8542a6',  dismissed: false },
  social:      { label: 'Social',      color: '#5e3aa6',  dismissed: false },
  hobby:       { label: 'Hobby',       color: '#3a4ca6',  dismissed: false },
  career:      { label: 'Career',      color: '#176399',  dismissed: false },
  dismissed:   { label: 'Dismissed',   color: null,         dismissed: true  },
};
 
// ============================================================
// DOM REFERENCES
// ============================================================
 
const $ = id => document.getElementById(id); // tiny shorthand
 
const elGrid       = $('calendar-grid');
const elPeriod     = $('current-period');
const elPeriodBtn  = $('period-btn');   // the title; opens the jump-to-date picker
let headerPicker   = null;              // the jump-to-date DayPicker (made in init; time-ui.js)
let repeatUntilField = null;            // upgraded #repeat-until (its wrapper is shown/hidden)
const elStatus     = $('status-bar');
const elOverlay    = $('modal-overlay');
const elModal      = $('event-modal');
const elModalTitle = $('modal-title');
const elTitle      = $('event-title');
const elWeekdays   = $('weekday-headers');
const elStartDate  = $('event-start-date');
const elStartTime  = $('event-start-time');
const elEndDate    = $('event-end-date');
const elEndTime    = $('event-end-time');
const elAllDay     = $('event-allday');
const elCategory   = $('event-category');
const elRepeat     = $('event-repeat');
const elDesc       = $('event-description');
const elColor      = $('event-color');
const elDeleteBtn  = $('modal-delete');
 
const elSettingsOverlay  = $('settings-overlay');
const elSettingsClose    = $('settings-modal-close');
const elSettingsPathText = $('setting-settings-path');
 
const elRepeatIntervalGroup = $('repeat-interval-group');
const elRepeatEndGroup = $('repeat-end-group');
const elRepeatInterval = $('repeat-interval');
const elRepeatEndType  = $('repeat-end-type');
const elRepeatCount    = $('repeat-count');
const elRepeatUntil    = $('repeat-until');
const elRepeatWeekdays = $('repeat-weekdays');
 
const elQuickBar   = $('quick-add-bar');
const elQuickTitle = $('quick-add-title');
const elQuickTime  = $('quick-add-time');
const elQuickOpen  = $('quick-add-open');
const elQuickSave  = $('quick-add-save');
 
const elDragDropZone   = $('drag-drop-zone');
const elDragCancelZone = $('drag-cancel-zone');
 
const elScopeOverlay = $('scope-overlay');
const elScopeDesc    = $('scope-description');
 
const elReviewOverlay = $('review-overlay');
const elReviewTitle   = $('review-modal-title');
const elReviewSliders = $('review-sliders');
const elReviewSwatch  = $('review-preview-swatch');
const elReviewHint    = $('review-preview-hint');
const elReviewDelete  = $('review-delete');
 
const elErrorOverlay   = $('error-overlay');
const elErrorMessage   = $('error-message');
const elConfirmOverlay = $('confirm-overlay');
const elConfirmMessage = $('confirm-message');
 
// ============================================================
// INITIALIZATION
// ============================================================
 
if (window.__TAURI__) {
    const { invoke } = window.__TAURI__.core;
    invoke('request_battery_optimisation_exemption').catch(console.error);
}
 
document.addEventListener('DOMContentLoaded', init);
 
async function init() {
  setBackupStartHook(() => setStatus('Creating backup…', 'saving'));
 
  $('btn-open').addEventListener('click', handleOpenFile);
  $('btn-settings').addEventListener('click', openSettingsModal);
  $('btn-prev').addEventListener('click', () => navigate(-1));
  $('btn-next').addEventListener('click', () => navigate(+1));
  $('btn-today').addEventListener('click', goToToday);
 
  // Jump to date (the period title) — the same DayPicker as the date fields
  headerPicker = new DayPicker({
    label: 'Jump to date',
    swallowOutsideClickIn: '.calendar-container', // dismissing on the calendar doesn't start a quick-add
    onPick: jumpToDate,
  });
  elPeriodBtn.addEventListener('click', () => {
    headerPicker.isOpen ? headerPicker.close(true) : openDateJump();
  });
 
  // Date and time fields of the event dialog (time-ui.js)
  upgradeDateInput(elStartDate, { label: 'Start date' });
  upgradeDateInput(elEndDate,   { label: 'End date' });
  repeatUntilField = upgradeDateInput(elRepeatUntil, { label: 'Repeat until', placeholder: 'Choose an end date' });
  upgradeTimeInput(elStartTime, { label: 'Start time' });
  upgradeTimeInput(elEndTime, {
    label: 'End time',
    // on the start's day the end dial shows how long the event would be
    durationFrom: () => (elStartDate.value === elEndDate.value ? timeToMinutes(elStartTime.value) : null),
  });
 
  $('view-switcher').addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-view');
    if (!btn) return; // clicked the container, not a button
    switchView(btn.dataset.view);
  });
 
  // Settings
  $('settings-cancel').addEventListener('click', confirmCloseSettings);
  elSettingsClose.addEventListener('click', confirmCloseSettings);
 
  $('settings-save').addEventListener('click', handleSaveSettings);
 
  $('setting-settings-add').addEventListener('click', async () => {
    await handleOpenSettings();
  });
 
  $('setting-files-add').addEventListener('click', async () => {
    await handleOpenFile();
  });
 
  $('setting-folder-add').addEventListener('click', handleChooseFolder);
  $('setting-review-add').addEventListener('click', handleOpenReviewFile);
 
  $('setting-review-prompt').addEventListener('change', (e) => {
    setSetting('review', { ...(getSetting('review') ?? {}), promptOnLaunch: e.target.checked });
    saveLocalSetting('reviewPromptOnLaunch', e.target.checked);
    _settingChanged = true;
  });
 
  // Review modal
  buildReviewSliders();
  $('review-cancel').addEventListener('click', closeReviewModal);
  $('review-close').addEventListener('click',  closeReviewModal);
  $('review-save').addEventListener('click',   handleReviewSave);
  $('review-delete').addEventListener('click', handleReviewDelete);
 
  elReviewOverlay.addEventListener('click', (e) => {
    if (e.target === elReviewOverlay) closeReviewModal();
    e.stopPropagation();
  });
 
  // Add Event
  document.addEventListener('click', (e) => {
    if (e.target.closest('.week-day-col')) return;
    if (e.target.closest('.quick-add-bar')) return;
    if (e.target.closest('.week-event-outline')) return;
 
    closeQuickAdd();
  });
 
  $('quick-add-open').addEventListener('click', (e) => {
    if (e.target.closest('.week-event-resize')) return;
    e.stopPropagation();
    if (!draftEvent) return;
    openNewEventModal(draftEvent.start, draftEvent.title, draftEvent.end);
  });
  
  $('quick-add-save').addEventListener('click', handleQuickSave);
 
  elQuickTitle.addEventListener('input', () => {
    if (!draftEvent) return;
    draftEvent.title = elQuickTitle.value;
  });
 
  elQuickTitle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleQuickSave();
    }
  });
 
  // move quick add along with keyboard
  if (window.visualViewport) {
    const updateQuickBarOffset = () => {
 
      const vv = window.visualViewport;
      const offset = window.innerHeight - (vv.height + vv.offsetTop);
 
      updateModalKeyboardLayout(offset);
 
      if (elSettingsOverlay.classList.contains('open')) return;
      if (elOverlay.classList.contains('open')) return;
 
      const safePx = Math.min(offset, window.innerHeight * 0.5);
      elQuickBar.style.bottom = `${safePx}px`;
 
      // Only matters while the bar is open; this also fires on plain window
      // resizes, which must not cap the pane.
      fitWeekScrollToBottomBar();
    };
 
    window.visualViewport.addEventListener('resize', updateQuickBarOffset);
    window.visualViewport.addEventListener('scroll', updateQuickBarOffset);
 
    updateQuickBarOffset();
  }

  // Centre the quick-add draft once the on-screen keyboard is open
  (window.visualViewport ?? window).addEventListener('resize', onViewportChangeForDraft);
  _keyboardWasOpen = isKeyboardOpen();
  // Scrolling or touching the calendar meanwhile: the user takes over
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest?.('.calendar-container')) cancelDraftCentering();
  }, true);
  document.addEventListener('wheel', (e) => {
    if (e.target.closest?.('.calendar-container')) cancelDraftCentering();
  }, { capture: true, passive: true });
 
  // Modal buttons
  $('modal-cancel').addEventListener('click', closeModal);
  $('modal-close').addEventListener('click',  closeModal);
  $('modal-save').addEventListener('click',   handleModalSave);
  $('modal-delete').addEventListener('click', handleModalDelete);
 
  // Scope dialog buttons
  $('scope-cancel').addEventListener('click', closeScopeDialog);
  $('scope-this').addEventListener('click',   () => commitRecurrenceSave('this'));
  $('scope-all').addEventListener('click',    () => commitRecurrenceSave('all'));
 
  // Error/confirm dialog buttons
  $('error-ok').addEventListener('click', closeError);
  $('confirm-cancel').addEventListener('click', () => resolveConfirm(false));
  $('confirm-ok').addEventListener('click',     () => resolveConfirm(true));
 
  // Close modal when clicking the dark overlay (outside the modal box)
  elOverlay.addEventListener('click', (e) => {
    if (e.target === elOverlay) closeModal(); 
    // only if the overlay itself was clicked
    e.stopPropagation();
  });
 
  elOverlay.addEventListener('scroll', (e) => {
    e.stopPropagation();
  })
 
  // Keyboard: Escape closes the modal.
  document.addEventListener('keydown', (e) => {
    // An open date picker has its own keys (arrows move the focused day;
    // it handles Escape itself)
    if (isPickerOpen()) return;
 
    if (e.key === 'Escape') {
      closeModal();
      if (elReviewOverlay.classList.contains('open')) closeReviewModal();
    }
 
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (currentView !== 'week') return;
 
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return; // typing, date pickers
    if (elOverlay.classList.contains('open') || elSettingsOverlay.classList.contains('open')) return;
    if (elReviewOverlay.classList.contains('open')) return;
 
    e.preventDefault();
    navigate(e.key === 'ArrowRight' ? +1 : -1);
  });
 
  elTitle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleModalSave();
    }
  });
 
  elStartDate.addEventListener('change', shiftEndWithStart);
  elStartTime.addEventListener('change', shiftEndWithStart);
 
  // reset remembered duration on manual change
  elEndTime.addEventListener('change', () => {
    _modalDuration = null; 
  });
  elEndDate.addEventListener('change', () => {
    _modalDuration = null;
  });
 
  // all-day
  elAllDay.addEventListener('change', onAllDayToggle);
 
  // categories
  populateCategoryOptions();
  elCategory.addEventListener('change', updateCategoryUI);
 
  // recurrence
  elRepeat.addEventListener('change', updateRepeatUI);
  elRepeatEndType.addEventListener('change', updateRepeatUI);
 
  //reload all notificatins on app open
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && events.length > 0) {
      refreshNotifs(events);
    }
  });
 
  syncViewSwitcher(); // the thumb starts on the view the app opens with
  renderCalendar();
  renderWeekdayHeader(_firstWeekday);
  if (_isTauri) {
    const settingsPath = await getLocalSetting('settingsPath');
    if (settingsPath) {
      try {
        await loadSyncedSettings(settingsPath);
      } catch {
        setStatus('Saved file unavailable. Please re-open manually.', 'error');
      }
    }
 
    const icsPath = getSetting('icsPath') ?? await getLocalSetting('icsPath');
    if (icsPath) {
      try {
        const raw = await openFileByPath(icsPath);
        events = parseICS(raw);
        _icsLoaded = true;
        renderCalendar();
        setStatus(`Loaded ${getFileName()}: ${events.length} event(s)`, 'saved');
      } catch {
        setStatus('Calendar file unavailable. Please re-open manually.', 'error');
      }
    }
  } else {
    // Browser: the .ics handle lives in IndexedDB. queryPermission() is silent,
    // so a still-granted handle reopens with no interaction at all.
    try {
      const raw = await restoreFileFromHandle(false);
      if (raw) {
        events = parseICS(raw);
        _icsLoaded = true;
        renderCalendar();
        setStatus(`Loaded ${getFileName()}: ${events.length} event(s)`, 'saved');
      } else if (getFileName()) {
        setStatus(`${getFileName()} needs permission — press Open to continue.`);
      }
    } catch (err) {
      console.warn('Could not restore calendar handle:', err);
    }
  }
 
  await restoreReviewDisplay();
  await restoreReviewStorage();
  await loadReviewData();
  if (_icsLoaded) await maybePromptYesterday();
  else await openSettingsModal();
 
  if (_statusIdle) showIdleStatus();   // nothing to report: show which file is open
 
  updateNowIndicator();
  setInterval(updateNowIndicator, 5 * 1000);
  setInterval(refreshTimeSensitiveUI, 5 * 1000);
}
 
// ------------------------------------------------------------
// Settings
// ------------------------------------------------------------
 
async function handleOpenSettings() {
  try {
    let settingsPath;
 
    if (_isTauri) {
      settingsPath = await openSettingsFile();
      if(!settingsPath) return;
    } else {
      setStatus('Settings file sync is only available in the app.', 'error');
      return;
    }
 
    await loadSyncedSettings(settingsPath);          
    await saveLocalSetting('settingsPath', settingsPath); // persist path locally
 
    _updateSettingsPathDisplay(settingsPath);
    setStatus("Loaded settings", 'saved');
 
  } catch (err) {
    if (err.name === 'AbortError') return;
    setStatus(`Error opening settings: ${err?.message ?? String(err)}`, 'error');
  }
}
 
async function openSettingsModal() {
  _settingChanged = false;
 
  // load current settings
  // settings
  const settingsPath = _isTauri ? await getLocalSetting('settingsPath') : null;
  _updateSettingsPathDisplay(settingsPath);
 
  // files
  _updatePathDisplay($('setting-folder-path'), getFolderName());
  _updatePathDisplay($('setting-review-path'),
    hasReviewFile() ? getReviewLocation() : 'Not set — reviews stay in memory only.');
 
  $('setting-review-prompt').checked =
    (getSetting('review')?.promptOnLaunch ?? await getLocalSetting('reviewPromptOnLaunch')) !== false;
 
  // categories
 
  // theme
  const theme = getSetting('theme');
  const radio = document.querySelector(`input[name="theme"][value="${theme}"]`);
  if (radio) radio.checked = true;
 
  // notifications
  
  elSettingsOverlay.classList.add('open');
  elSettingsOverlay.setAttribute('aria-hidden', 'false');
}
 
async function confirmCloseSettings() {
  if (_settingChanged) {
    if (!await showConfirm("You have made changes to your settings. Do you really want to exit without saving them?")) return;
  }
 
  closeSettings();
}
 
/**
 * Settings "Save". On success the dialog closes; on failure it stays open, so
 * the choices are not lost and the user can retry.
 */
async function handleSaveSettings() {
  const btn = $('settings-save');
  if (btn.disabled) return;           // a backup can make the save take a while
  const selectedTheme = document.querySelector('input[name="theme"]:checked')?.value;
 
  if (!_isTauri) {
    // Browser: settings are in-memory only (no sync file)
    if (selectedTheme) setSetting('theme', selectedTheme);
    closeSettings();
    setStatus('Settings saved (in-memory only).', 'saved');
    return;
  }
 
  btn.disabled = true;
  try {
    const settingsPath = await getLocalSetting('settingsPath');
    if (!settingsPath) {
      showError('No settings file loaded. Open a settings .json file here first.');
      return;                         // nothing was saved, so claim nothing
    }
 
    if (selectedTheme) setSetting('theme', selectedTheme);
    await saveSyncedSettings(settingsPath);
    closeSettings();
    setSaveStatus('Settings saved.');
  } catch (err) {
    console.error('Settings save failed:', err);
    const message = `Could not save settings: ${err?.message ?? String(err)}`;
    setSaveStatus(message, 'error');
    showError(message);               // the status bar is dimmed behind the open dialog
  } finally {
    btn.disabled = false;
  }
}
 
async function closeSettings() {
  if (document.activeElement && elSettingsOverlay.contains(document.activeElement)) {
    document.activeElement.blur();
  }
  
  elSettingsOverlay.classList.remove('open');
  elSettingsOverlay.setAttribute('aria-hidden', 'true');
 
  elQuickBar.style.bottom = '0px';

  if (_icsLoaded) maybePromptYesterday();
}
 
// ------------------------------------------------------------
// FILE HANDLING
// ------------------------------------------------------------
 
async function handleOpenFile() {
  try {
    const raw = await openFile(); //set _fileHandle internally
    events = parseICS(raw);
    _icsLoaded = true;
    renderCalendar();
 
    if (_isTauri) {
      const path = getFilePath();
      if (path) {
        await saveLocalSetting('icsPath', path);
 
        const settingsPath = await getLocalSetting('settingsPath');
        setSetting('icsPath', path);
        if (settingsPath) await saveSyncedSettings(settingsPath);
      }
    }
 
    const saveNote = !isFirefox()  ? '' : ' · Firefox: saves will download a new file';
    setSaveStatus(`Loaded ${getFileName()}: ${events.length} event(s)${saveNote}`);
 
    refreshNotifs(events);

    // From the header's Open button; from Settings, closeSettings() checks instead
    if (!elSettingsOverlay.classList.contains('open')) maybePromptYesterday();
 
  } catch (err) {
    // don't show error if it comes from user input
    if (err.name === 'AbortError') return;
    setStatus(`Error opening file: ${err?.message ?? String(err)}`, 'error');
  }
}
 
async function save() {
  if (!hasFileOpen()) return;
 
  setStatus('Saving…', 'saving');
  try {
    await writeFile(serializeICS(events));
    setSaveStatus(`Saved: ${getFileName()}`);
  } catch (err) {
    console.error('Save failed:', err);
    setSaveStatus(`Save failed: ${err?.message ?? String(err)}`, 'error');
  }
}
 
// ------------------------------------------------------------
// NAVIGATION
// ------------------------------------------------------------
 
function goToToday() {
  const today = new Date();

  if (currentView === 'review') {
    currentDate = today;
    scrollReviewToBottom();   // "today" in the review grid = the newest row
    return;
  }

  if (currentView === 'week') {
    // One slide, however far away. currentDate is set once the slide has
    // landed: it must not change while the weeks are moving.
    if (slideToWeekOf(today, () => { currentDate = new Date(); })) return;
    if (weekScrollEl) _savedScrollTop = weekScrollEl.scrollTop;   // a slide is already running: re-render
  }

  currentDate = today;
  renderCalendar();
}
 
function switchView(view) {
  currentView = view;
  headerPicker?.close();
  syncViewSwitcher();
 
  // The review grid shows every week at once, so paging is meaningless there.
  const paging = view !== 'review';
  $('btn-prev').style.display = paging ? '' : 'none';
  $('btn-next').style.display = paging ? '' : 'none';
 
  if (_statusIdle) showIdleStatus();
 
  renderCalendar();
}
 
/**
 * Marks the current view in the header's view switcher: the active button
 * and the position of the thumb (style.css: .seg-views::before).
 * Called at startup too, so the thumb never depends on markup: an inline
 * style="--seg-index: …" in index.html is dropped by a Content Security
 * Policy without 'unsafe-inline' for styles (typical in Tauri), which left
 * the thumb on the first segment (Month). Custom properties set from
 * JavaScript are not affected by that policy.
 */
function syncViewSwitcher() {
  const viewBtns = [...document.querySelectorAll('.btn-view')];
  viewBtns.forEach(btn => {
    const on = btn.dataset.view === currentView;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  const switcher = $('view-switcher');
  switcher.style.setProperty('--seg-count', viewBtns.length);
  switcher.style.setProperty('--seg-index', Math.max(0, viewBtns.findIndex(b => b.dataset.view === currentView)));

  // First placement: jump there; from the next frame on, view changes slide.
  if (!switcher.classList.contains('is-ready')) {
    requestAnimationFrame(() => switcher.classList.add('is-ready'));
  }
}

// ------------------------------------------------------------
// RENDERING
// ------------------------------------------------------------
 
function renderCalendar() {
  // Height of the all-day band as it is on screen right now (null unless a
  // week view is mounted), so a re-render can FLIP from it instead of snapping.
  const prevAllDayHeight = displayedAllDayHeight();
 
  // Clear previous render
  elGrid.innerHTML = '';
 
  // headers for week/days
  const weekdayHeaders = document.getElementById('weekday-headers');
  weekdayHeaders.style.display = currentView === 'month' ? '' : 'none';
 
  elGrid.className = `calendar-grid view-${currentView}`;
 
  // Coming from another view, the now indicator just appears, no fade.
  if (currentView !== 'week') _nowOpacity = null;
 
  updatePeriodLabel();
 
  if (currentView === 'month') {
    renderMonthView();
  } else if (currentView === 'week') {
    mountWeekSwipe(prevAllDayHeight); // replaces renderWeekView();
  } else if (currentView === 'day') {
    renderDayView();
  } else if (currentView === 'review') {
    renderReviewView();
  }
}
 
function renderWeekdayHeader(startDay = 0) { //0 = Mon, 1 = Tue, ... //todo: make flexible
  let days;
  if (startDay === 0) {
    days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  } else {
    days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  }
 
  elWeekdays.innerHTML = '';
 
  for (const d of days) {
    const el = document.createElement('div');
    el.className = 'weekday-label';
    el.textContent = d;
    elWeekdays.appendChild(el);
  }
}
 
// --- Month view ---
 
function renderMonthView() {
  const year  = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0=Jan … 11=Dec
 
  const firstDay = new Date(year, month, 1);
  const lastDay  = new Date(year, month + 1, 0);
 
  // Fill leading empty cells so day 1 falls on the correct column
  const weekday = getAdjWeekday(firstDay);
 
  for (let i = 0; i < weekday; i++) {
    const empty = document.createElement('div');
    empty.className = 'day-cell empty';
    elGrid.appendChild(empty);
  }
 
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const date      = new Date(year, month, d);
    const dayEvents = eventsOnDay(events, date);
    const displayEv = dayEvents.filter(ev => ev.categories === 'important' || ev.allDay)
    elGrid.appendChild(createDayCell(date, displayEv));
  }
}
 
// --- Week view ---
 
const HOUR_H = 32; // pixels per hour. Must match --hour-h in style.css
const CHIP_PADDING = 2;
const OVERLAY_HEADER_PX  = 30;          // (~title + time line)
const OVERLAY_INSET_PCT  = 10;          // % of the host's width left visible behind guest
const ONE_HOUR_MS        = 60 * 60 * 1000;
 
/*
 * Layout of the week view
 *
 *   .week-view (frame, built once per render)
 *     .week-header-row  [gutter: .bubble > week numbers]  [.week-strip > .week-track > 3 × .week-header-days]
 *     .week-allday-row  [gutter]                          [.week-strip > .week-track > 3 × .allday-days]
 *     .week-scroll > .week-body
 *                       [.week-time-gutter]               [.week-strip > .week-track > 3 × .week-days]
 *
 * The gutter column never moves; only the strips slide. Slot i of every
 * track is the same week (previous, current, next) and each slot is exactly
 * one strip wide, so Sunday runs straight into the next Monday, and one
 * transform (setTrackShift) moves all tracks in step, the week number in
 * the bubble included. A single scroller holds the hours of all three
 * weeks, so neighbours can never show different hours than the gutter.
 */
 
let weekStrips = null; // { frame, alldayRow, gutter, header, allday, body, num } of the mounted week view
 
/** The tracks holding a pane's three slots, keyed like buildWeekPane()'s result. */
function paneTracks() {
  return [['header', weekStrips.header], ['allday', weekStrips.allday], ['days', weekStrips.body]];
}
 
/** Every track that slides, the week-number track included. */
function allTracks() {
  return [weekStrips.header, weekStrips.allday, weekStrips.body, weekStrips.num];
}
 
/**
 * Shifts every track by `shift` weeks: 0 shows the current week, +1 the
 * next one, -1 the previous one; fractions are a drag in progress.
 * Percentages of each track's own width, so the narrow week-number track
 * moves exactly one bubble per week while the strips move one week.
 */
function setTrackShift(shift) {
  const t = `translateX(${(-1 - shift) * 100 / 3}%)`;
  for (const track of allTracks()) track.style.transform = t;
}
 
/** 'dragging' (1:1, no transition), 'settling' (animated) or null (at rest). */
function setTrackMode(mode) {
  for (const track of allTracks()) {
    track.classList.toggle('dragging', mode === 'dragging');
    track.classList.toggle('settling', mode === 'settling');
  }
}
 
/** Week numbers of the previous, current and next week, in the bubble's track. */
function updateWeekNumbers() {
  [...weekStrips.num.children].forEach((el, i) => {
    el.textContent = getWeekNumber(startOfWeek(addDays(currentDate, 7 * (i - 1))));
  });
}
 
function buildTimeGutter() {
  const gutter = document.createElement('div');
  gutter.className = 'week-time-gutter';
  for (let h = 0; h < 24; h++) {
    const label = document.createElement('div');
    label.className = 'week-hour-label';
    label.textContent = h === 0 ? '' : h;
    gutter.appendChild(label);
  }
  return gutter;
}
 
/**
 * Builds one week as three slots, one per track: its date headers, its
 * all-day lanes and its day columns. None of them has a gutter.
 * @returns {{header: HTMLElement, allday: HTMLElement, days: HTMLElement}}
 */
function buildWeekPane(baseDate) {
  elGrid.classList.remove('view-day');
  elGrid.classList.add('view-week');
 
  const monday = startOfWeek(baseDate);
 
  // -- Date headers ---
  const header = document.createElement('div');
  header.className = 'week-header-days';
 
  for (let i = 0; i < _weekDayNum; i++) {
    const day = new Date(monday);
    day.setDate(day.getDate() + i);
 
    const hdr = document.createElement('div');
    hdr.className = 'week-day-header' + (isToday(day) ? ' today' : '');
    hdr.dataset.date = toDateInputValue(day);
    hdr.addEventListener('click', (e) => {
      e.stopPropagation();
      openNewEventModal(day, '', day, true);
    });
 
    const name = document.createElement('span');
    name.className = 'wdh-name';
    //display weekday names in local format
    name.textContent = day.toLocaleDateString('default', { weekday: 'short'});
 
    const num = document.createElement('span');
    num.className = 'wdh-num';
    num.textContent = day.getDate();
 
    hdr.appendChild(name);
    hdr.appendChild(num);
    header.appendChild(hdr);
  }
 
  // -- All-day lanes ---
  const allday = renderAllDayDays(monday, _weekDayNum); // sets dataset.naturalHeight
 
  // -- Day columns ---
 
  const daysWrap = document.createElement('div');
  daysWrap.className = 'week-days';
  const chipsToCheck = [];
 
  for (let i = 0; i < 7; i++) {
    const day = new Date(monday);
    day.setDate(day.getDate() + i);
    const dayEvents = eventsOnDay(events, day);
 
    const col = document.createElement('div');
    col.className = 'week-day-col' + (isToday(day) ? ' today' : '');
    col.dataset.date = toDateInputValue(day); // lets refreshTimeSensitiveUI() re-check "today" later
 
    // -- Hour grid lines (Purely visual) --------------------------------
    for (let h = 0; h < 24; h++) {
      const row = document.createElement('div');
      row.className = 'week-hour-row';
      // Half-hour tick: a lighter line at the midpoint of each hour cell
      const half = document.createElement('div');
      half.className = 'week-half-tick';
      row.appendChild(half);
      col.appendChild(row);
    }
    
    // -- Positioned events ----------------------------------------------
    // For each event, calculate top and height in pixels from the
    // fractional hour values of start/end time.
    const laidOut = layoutDayEvents(dayEvents);
 
    for (const item of laidOut) {
      const ev = item.event;
      
      // create event chip
      if (ev.allDay) continue; // all-day events in the band above
 
      let startH = 0;
      if (isSameDay(ev.start, day)) {
        startH = ev.start.getHours() + ev.start.getMinutes() / 60; 
      }
 
      const endDate  = ev.end ?? new Date(ev.start.getTime() + 2 * 60 * 60 * 1000); // if unspecified: 2h after start
 
      let endH = 24;
      if (isSameDay(endDate, day)) {
        endH = endDate.getHours() + endDate.getMinutes() / 60;
      }
      if (isSameDay(endDate, addDays(day, 1)) && endDate.getHours() === 0 && endDate.getMinutes() === 0) {
        endH = 23.99;
      } 
 
      // multi-day?
      const continuesFromPrev = !isSameDay(ev.start, day) && ev.start < day;
      const continuesToNext = endH === 24;
 
      // Clamp to a minimum visual height so short events are still clickable
      const duration = Math.max(endH - startH, 0.25);
 
      const left = item.leftPct;
      const width = item.widthPct;
 
      // Chip styling
      const chip = document.createElement('div');
      chip.className = 'week-event';
 
      if (item.z > 1) chip.classList.add('week-event-overlay');
 
      if (continuesFromPrev) chip.classList.add('continues-from-prev');
      if (continuesToNext)   chip.classList.add('continues-to-next');
 
      chip.style.top        = `${startH * HOUR_H}px`;
      chip.style.height     = `${duration * HOUR_H - 1}px`; //1.5px gap at the bottom
      chip.style.left       = `calc(${left}% + 1px)`;
      chip.style.width      = `calc(${width}% - ${CHIP_PADDING}px)`;
      chip.style.zIndex     = item.z;
 
      chip.dataset.flipKey = ev.masterId ? `${ev.masterId}::${ev.originalDate}` : `id::${ev.id}`;
 
      // The segment being dragged exists once, in the hand. A week rebuilt
      // during the drag (paged away and back) must not draw it again in its
      // original place.
      if (chipDrag?.active && chip.dataset.flipKey === chipDrag.chip.dataset.flipKey
          && col.dataset.date === chipDrag.origDate) continue;
 
      const chipStyle = getEventColorStyle(ev);
 
      // Stash what applyChipTiming() needs so refreshTimeSensitiveUI() can
      // re-evaluate "is this event over now?" later without redoing layout.
      chip.dataset.endTime  = endDate.getTime();
      chip.dataset.dismissed = chipStyle.dismissed ? '1' : '0';
      chip.dataset.baseColor = chipStyle.baseColor;
 
      applyChipTiming(chip, endDate.getTime(), chipStyle.dismissed, chipStyle.baseColor);
 
      // Show title + time if there is enough vertical space
      const titleEl = document.createElement('span');
      titleEl.className = 'week-event-title';
      titleEl.style.color = chipStyle.textColor;
      titleEl.textContent = ev.title;
 
      const timeEl = document.createElement('span');
      timeEl.className = 'week-event-time';
      timeEl.style.color = chipStyle.textColor;
      if(duration * HOUR_H > 32 && !continuesFromPrev /*&& there are no collisions*/){
        timeEl.textContent = `${formatTime(ev.start)}`;//- ${formatTime(endDate)}`;
      }
 
      chipsToCheck.push({titleEl, timeEl, widthPct: width});
 
      chip.appendChild(titleEl);
      chip.appendChild(timeEl);
 
      chip.addEventListener('click', (e) => {
        // A long-press that turned into a drag can still end in a native "click"
        if (suppressNextClick) { suppressNextClick = false; return; }
        e.stopPropagation();
        openEditEventModal(ev);
      });
 
      chip.addEventListener('pointerdown', (e) => onChipPointerDown(e, chip, ev));
 
      // A week built while an event is being dragged (paged in, or built in
      // idle time) joins the dimmed state; the drop's un-dim ripple reaches
      // these chips like any other.
      if (dimNewWeekChips) chip.classList.add('dim-transition', 'dimmed');
 
      col.appendChild(chip);
    }
 
    // ── Click-to-add ─────────────────────────────────────────────
    // When the user clicks an empty area, compute which hour/minute
    // was clicked from the pointer's offset into the column.
    col.addEventListener('click', (e) => {
      // Ignore clicks that landed on an event chip
      if (e.target.closest('.week-event')) return;
      // Ignore during resizing
      if (e.target.closest('.week-event-outline')) return;
 
      // The column starts at the top of the hours, so its rect already
      // accounts for how far the shared scroller is scrolled.
      const yInContent = e.clientY - col.getBoundingClientRect().top;
 
      // Snap to the nearest 15 minutes
      const totalMins   = Math.round((yInContent / HOUR_H) * 60 / 15) * 15;
      const clickedDate = new Date(day);
      clickedDate.setHours(Math.floor(totalMins / 60), totalMins % 60, 0, 0);
 
      if (resizing && clickedDate.getTime() < draftEvent.start.getTime()) 
        // An event is being resized and we stop above the event
        // The minimum size should be used.
        return;
 
      startQuickAdd(col, clickedDate);
    });
 
    daysWrap.appendChild(col)
  }
 
  return { header, allday, days: daysWrap };
}
 
function navigate(direction) {
  if (currentView === 'week') {
    slideToWeek(direction);
    return;
  }
 
  if (weekScrollEl) _savedScrollTop = weekScrollEl.scrollTop;
 
  if (currentView === 'month') {
    currentDate.setMonth(currentDate.getMonth() + direction);
  } else if (currentView === 'day') {
    currentDate.setDate(currentDate.getDate() + _seqcDayNum * direction);
  }
  renderCalendar();
}
 
/**
 * Slides the week view in the specified direction.
 * @param {number} direction - The direction to slide (1 for next, -1 for previous).
 * @param {Function} [onDone] - runs once the new week is in place
 * @returns {boolean} whether a slide started
 */
function slideToWeek(direction, onDone, weeks = direction) {
  if (trackBusy || !weekStrips?.frame.isConnected) return false;
  trackBusy = true;
  ensureNeighbourPanes(); // the incoming week may still be a placeholder
  holdAllDayHeights();    // one band height across all weeks while sliding
  settleTrack(direction, onDone, weeks);
  return true;
}
 
/**
 * Slides to the week containing `date`, however far away: for more than one
 * week the target week is built into the incoming slot first, so it is
 * still a single one-week slide on screen.
 * @returns {boolean} whether a slide started (true without one if already there)
 */
function slideToWeekOf(date, onDone) {
  const weeks = Math.round(dayDiff(startOfWeek(currentDate), startOfWeek(date)) / 7);
  if (weeks === 0) { onDone?.(); return true; }
  if (trackBusy || !weekStrips?.frame.isConnected) return false;
 
  const dir = Math.sign(weeks);
  if (Math.abs(weeks) > 1) {
    const idx  = dir > 0 ? 2 : 0;
    const pane = buildWeekPane(date);
    for (const [key, track] of paneTracks()) track.children[idx].replaceWith(pane[key]);
    // the bubble's incoming number, so it shows the right week while sliding
    const num = weekStrips.num.children[idx];
    if (num) num.textContent = getWeekNumber(startOfWeek(date));

    // If the incoming week holds today, its now line must exist (and have been
    // styled once) before the slide starts, or it has nothing to fade in from.
    updateNowIndicator();
    for (const el of nowIndicatorEls()) getComputedStyle(el).opacity;
  }
  return slideToWeek(dir, onDone, weeks);
}
 
// --- swipe to navigate ------------------------------
 
const SWIPE_LOCK_PX        = 8;    // movement before we decide horizontal vs. vertical
const SWIPE_COMMIT_RATIO   = 0.22; // fraction of the strip width that commits a page change
const SWIPE_COMMIT_VELOCITY = 0.5; // px/ms — a fast flick commits even if short
 
function bindWeekSwipeGestures(frame) {
  frame.addEventListener('pointerdown', onWeekSwipeStart);
}
 
function onWeekSwipeStart(e) {
  if (trackBusy) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  // The draft outline and resize handle keep their own gestures; events don't.
  if (e.target.closest('.week-event-outline, .week-event-resize')) return;
  if (chipDrag?.active || moving || resizing) return;
 
  weekDrag = {
    pointerId: e.pointerId,
    startX: e.clientX, startY: e.clientY,
    lastX: e.clientX, lastT: performance.now(),
    velocity: 0,
    width: 0,     // strip width, measured when the swipe locks
    locked: null, // null = undecided, 'x' = swiping, 'y' = handed back to native scroll
  };
 
  document.addEventListener('pointermove', onWeekSwipeMove);
  document.addEventListener('pointerup', onWeekSwipeEnd);
  document.addEventListener('pointercancel', onWeekSwipeCancel);
}
 
function onWeekSwipeMove(e) {
  if (!weekDrag || e.pointerId !== weekDrag.pointerId) return;
 
  const dx = e.clientX - weekDrag.startX;
  const dy = e.clientY - weekDrag.startY;
 
  if (weekDrag.locked === null) {
    if (chipDrag?.active) { teardownWeekSwipe(); return; }   // the chip is being dragged: not a swipe
    if (Math.abs(dx) < SWIPE_LOCK_PX && Math.abs(dy) < SWIPE_LOCK_PX) return;
    weekDrag.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (weekDrag.locked === 'y') { teardownWeekSwipe(); return; } // it's a vertical scroll
 
    if (chipDrag && !chipDrag.active) cancelPendingChipDrag();  // a swipe, not a long-press
 
    // All strips are equally wide; the body's stands for all of them.
    weekDrag.width = weekStrips.body.parentNode.getBoundingClientRect().width;
 
    trackBusy = true;
    ensureNeighbourPanes(); // neighbours become visible while dragging
    holdAllDayHeights();
    setTrackMode('dragging');
    document.addEventListener('touchmove', blockSwipeTouchScroll, { passive: false });
  }
 
  const now = performance.now();
  const dt  = now - weekDrag.lastT;
  if (dt > 0) weekDrag.velocity = (e.clientX - weekDrag.lastX) / dt;
  weekDrag.lastX = e.clientX;
  weekDrag.lastT = now;
 
  e.preventDefault();
  if (weekDrag.width <= 0) return;
  const shift = -dx / weekDrag.width; // 1:1 with the finger: one strip width = one week
  setTrackShift(shift);
  setNowOpacity(nowVisibility(shift));
}
 
function onWeekSwipeEnd(e) {
  if (!weekDrag || e.pointerId !== weekDrag.pointerId) return;
 
  const { velocity, locked, startX, width } = weekDrag;
 
  const dx = e.clientX - startX;
 
  teardownWeekSwipe();
  if (locked !== 'x') return; // vertical scroll
 
  swallowNextClick(); // real drag happened; the browser's ghost click must not open a new event
 
  const committed = width > 0 &&
    (Math.abs(dx) > width * SWIPE_COMMIT_RATIO || Math.abs(velocity) > SWIPE_COMMIT_VELOCITY);
 
  committed ? settleTrack(dx < 0 ? +1 : -1) : cancelSwipe();
}
 
function onWeekSwipeCancel(e) {
  if (!weekDrag || e.pointerId !== weekDrag.pointerId) return;
  const wasSwiping = weekDrag.locked === 'x';
  teardownWeekSwipe();
  if (wasSwiping) cancelSwipe();
}
 
function teardownWeekSwipe() {
  document.removeEventListener('pointermove', onWeekSwipeMove);
  document.removeEventListener('pointerup', onWeekSwipeEnd);
  document.removeEventListener('pointercancel', onWeekSwipeCancel);
  document.removeEventListener('touchmove', blockSwipeTouchScroll);
  weekDrag = null;
}
 
function swallowNextClick() {
  const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
  document.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 400);
}
 
/**
 * @param {string|null} fromAllDayHeight - all-day band height that was on
 *   screen before this mount (e.g. "Today", or a re-render after an edit).
 *   When given, the band starts at it and FLIPs to the new week's height.
 */
function mountWeekSwipe(fromAllDayHeight = null) {
  cancelNeighbourBuild();
  if (weekDrag) teardownWeekSwipe();
  trackBusy = false; // a slide interrupted by a re-render never gets its transitionend
 
  // Only the visible week is built now. The neighbours start as empty
  // placeholders and are built once the band's FLIP is over (or right away
  // if a slide starts first), so their cost never lands inside the animation.
  const current = buildWeekPane(currentDate);
  const prev    = pendingWeekPane(addDays(currentDate, -7));
  const next    = pendingWeekPane(addDays(currentDate, +7));
 
  const makeStrip = (key) => {
    const track = document.createElement('div');
    track.className = 'week-track';
    track.append(prev[key], current[key], next[key]);
    const strip = document.createElement('div');
    strip.className = 'week-strip';
    strip.appendChild(track);
    return { strip, track };
  };
 
  const gutterCell = () => {
    const el = document.createElement('div');
    el.className = 'week-gutter-spacer';
    return el;
  };
 
  // -- Header row: week-number bubble + date headers ---
  const headerRow = document.createElement('div');
  headerRow.className = 'week-header-row';
 
  const numTrack = document.createElement('div');
  numTrack.className = 'week-track week-num-track';
  for (let i = 0; i < 3; i++) {
    const n = document.createElement('span');
    n.className = 'wdh-name week-num';
    numTrack.appendChild(n);
  }
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.appendChild(numTrack);
  const headerGutter = gutterCell();
  headerGutter.appendChild(bubble);
 
  const header = makeStrip('header');
  headerRow.append(headerGutter, header.strip);
 
  // -- All-day band: one row for all three weeks ---
  const alldayRow = document.createElement('div');
  alldayRow.className = 'week-allday-row';
  const allday = makeStrip('allday');
  alldayRow.append(gutterCell(), allday.strip);
  alldayRow.dataset.naturalHeight = current.allday.dataset.naturalHeight;
  alldayRow.style.height = fromAllDayHeight || alldayRow.dataset.naturalHeight;
 
  // -- Scrollable body: stationary hours + sliding day columns ---
  const scroll = document.createElement('div');
  scroll.className = 'week-scroll';
  const body = document.createElement('div');
  body.className = 'week-body';
  const gutter = buildTimeGutter();
  const days = makeStrip('days');
  body.append(gutter, days.strip);
  scroll.appendChild(body);
 
  const frame = document.createElement('div');
  frame.className = 'week-view';
  frame.append(headerRow, alldayRow, scroll);
  elGrid.appendChild(frame);
 
  weekStrips = {
    frame, alldayRow, gutter,
    header: header.track, allday: allday.track, body: days.track, num: numTrack,
  };
  weekTrackEl  = days.track; // leads: its transitionend ends a slide
  weekScrollEl = scroll;
  updateWeekNumbers();
 
  if (_savedScrollTop !== null) {
    weekScrollEl.scrollTop = _savedScrollTop;
    _savedScrollTop = null;
  }
  updateNowIndicator();
 
  const flipped = fromAllDayHeight
    ? flipAllDayHeight(alldayRow, fromAllDayHeight)
    : Promise.resolve();
  scheduleNeighbourBuild(flipped);
 
  fitWeekScrollToBottomBar(); // a re-render while quick-adding keeps the bar's edge
 
  bindWeekSwipeGestures(frame);
}
 
/**
 * Animates every track to `shift` and calls onDone when it gets there.
 * If the tracks already are there, no transitionend would ever come, so
 * onDone runs right away instead of leaving trackBusy stuck.
 */
function animateTracksTo(shift, onDone) {
  const before = weekTrackEl.style.transform;
  setTrackMode('settling');
  setTrackShift(shift);
  if (weekTrackEl.style.transform === before) { onDone(); return; }
 
  weekTrackEl.addEventListener('transitionend', function onEnd(e) {
    // transitionend bubbles: ignore chip FLIPs etc. inside the track
    if (e.target !== weekTrackEl || e.propertyName !== 'transform') return;
    weekTrackEl.removeEventListener('transitionend', onEnd);
    onDone();
  });
}
 
function settleTrack(direction, onDone, weeks = direction) {
  setNowOpacity(nowVisibility(weeks), true); // fades in step with the slide
  animateTracksTo(direction, () => {
    finishWeekChange(direction, weeks);
    onDone?.();
  });
}
 
function cancelSwipe() {
  setNowOpacity(nowVisibility(0), true);
  animateTracksTo(0, () => {
    setTrackMode(null);
    releaseAllDayHold(); // same week again: back to its own band height
    trackBusy = false;
  });
}
 
function finishWeekChange(direction, weeks = direction) {
  const incomingIdx = direction > 0 ? 2 : 0; // slid fully into view
  const droppedIdx  = direction > 0 ? 0 : 2; // two weeks away now
  const incomingAllday = weekStrips.allday.children[incomingIdx];
  // The band was held at the on-screen height when the slide started
  // (holdAllDayHeights); that's where its FLIP begins.
  const fromHeight = displayedAllDayHeight(weekStrips.alldayRow);
 
  currentDate = addDays(currentDate, 7 * weeks);
  updatePeriodLabel();
 
  // Swap only the week that fell off for a cheap placeholder. Slots that
  // stay are not detached: re-inserting them would throw away their layout
  // and layers and force a full style/layout/raster of all three weeks in
  // exactly the frames the FLIP is starting.
  const placeholder = pendingWeekPane(addDays(currentDate, direction > 0 ? 7 : -7));
  for (const [key, track] of paneTracks()) {
    track.children[droppedIdx].remove();
    direction > 0 ? track.appendChild(placeholder[key]) : track.prepend(placeholder[key]);
  }
  // After a jump (slideToWeekOf) the week we left isn't adjacent any more:
  // it becomes a placeholder too.
  if (Math.abs(weeks) > 1) {
    const behindIdx = direction > 0 ? 0 : 2;
    const behind = pendingWeekPane(addDays(currentDate, direction > 0 ? -7 : 7));
    for (const [key, track] of paneTracks()) track.children[behindIdx].replaceWith(behind[key]);
  }
 
  // Snap back to centered, instantly — the visible week doesn't move.
  // Without .settling the tracks have no transition. The week numbers are
  // relabelled in the same frame, so the bubble doesn't change either.
  setTrackMode(null);
  setTrackShift(0);
  updateWeekNumbers();
 
  const row = weekStrips.alldayRow;
  row.scrollTop = 0; // the incoming week's lanes start at the top
  row.dataset.naturalHeight =
    incomingAllday.dataset.naturalHeight ?? `${allDayBandHeight(0)}px`;
 
  updateNowIndicator();
 
  scheduleNeighbourBuild(flipAllDayHeight(row, fromHeight));
 
  trackBusy = false;
}
 
// --- Lazy neighbour panes -----------------------------------
 
let _neighbourBuild = null; // pending scheduleNeighbourBuild() job
 
/** Empty stand-ins for the three slots of a week that hasn't been built yet. */
function pendingWeekPane(date) {
  const make = () => {
    const el = document.createElement('div');
    el.className = 'week-pane-pending';
    el._weekDate = date;
    return el;
  };
  return { header: make(), allday: make(), days: make() };
}
 
/**
 * Builds every placeholder week in the tracks now. Called before anything
 * can show a neighbour (slide/swipe start) and by the deferred job.
 */
function ensureNeighbourPanes() {
  cancelNeighbourBuild();
  if (!weekStrips) return;
 
  let built = false;
  for (let i = 0; i < 3; i++) {
    const slot = weekStrips.body.children[i];
    if (!slot?.classList.contains('week-pane-pending')) continue;
    const pane = buildWeekPane(slot._weekDate);
    for (const [key, track] of paneTracks()) track.children[i].replaceWith(pane[key]);
    built = true;
  }
 
  if (built) updateNowIndicator(); // today may be in a week that was just built
}
 
/** Builds the placeholders once `after` settles and the browser is idle. */
function scheduleNeighbourBuild(after) {
  cancelNeighbourBuild();
  const job = { track: weekTrackEl, idle: null, timer: null };
  _neighbourBuild = job;
 
  after.then(() => {
    if (_neighbourBuild !== job) return;
    const run = () => {
      if (_neighbourBuild !== job || job.track !== weekTrackEl || !job.track?.isConnected) return;
      ensureNeighbourPanes();
    };
    if ('requestIdleCallback' in window) job.idle = requestIdleCallback(run, { timeout: 500 });
    else job.timer = setTimeout(run, 50); // WebKit (Safari / Tauri on macOS) has no requestIdleCallback
  });
}
 
function cancelNeighbourBuild() {
  const job = _neighbourBuild;
  if (!job) return;
  if (job.idle !== null) cancelIdleCallback(job.idle);
  if (job.timer !== null) clearTimeout(job.timer);
  _neighbourBuild = null;
}
 
function freezeAllDayHeight(row, heightPx) {
  cancelAllDayFlip(row); // a running FLIP must not overwrite the held value
  row.style.height = heightPx;
}
 
/**
 * Height of an all-day band as it is on screen (mid-FLIP values included).
 * Without an argument: the band of the mounted week view, or null if no
 * week view is on screen.
 */
function displayedAllDayHeight(row = null) {
  if (!row) {
    if (!weekStrips?.frame.isConnected) return null;
    row = weekStrips.alldayRow;
  }
  return row.style.height || getComputedStyle(row).height;
}
 
/**
 * Holds the band at the height currently on screen for the whole slide or
 * drag. A FLIP still running stops where it is.
 */
function holdAllDayHeights() {
  const row = weekStrips?.alldayRow;
  if (row) freezeAllDayHeight(row, displayedAllDayHeight(row));
}
 
/** After a cancelled swipe: the band FLIPs back to the current week's height. */
function releaseAllDayHold() {
  const row = weekStrips.alldayRow;
  flipAllDayHeight(row, displayedAllDayHeight(row));
}
 
// --- All-day band (week view) ---
 
const ALLDAY_LANE_H    = 16; // px, lane height (fed to style.css as --allday-lane-h)
const ALLDAY_LANE_GAP  = 2;  // px, gap between lanes (--allday-gap)
const ALLDAY_PAD_Y     = 2;  // px, space above and below the lanes (--allday-pad)
const ALLDAY_BORDER    = 1;  // px, must match .week-allday-row border-bottom in style.css
const ALLDAY_MAX_LANES = 3;  // lanes shown before the band starts scrolling
 
/**
 * Border-box height of an all-day band showing `lanes` lanes (0 = empty week).
 * The band's height is always set explicitly (never max-height), so a band
 * can be held *taller* than its own content during a navigation.
 */
function allDayBandHeight(lanes) {
  const n = Math.min(lanes, ALLDAY_MAX_LANES);
  const lanesPx = n > 0 ? n * ALLDAY_LANE_H + (n - 1) * ALLDAY_LANE_GAP : 0;
  return lanesPx + 2 * ALLDAY_PAD_Y + ALLDAY_BORDER;
}
 
/**
 * Builds the all-day lanes of one week (its slot in the all-day track).
 * An event running past either edge of the week is clipped there and gets
 * square corners on that side (.clip-start / .clip-end), so consecutive weeks
 * read as one continuous chip.
 *
 * @param {Date} weekStart - first day of the week (Monday)
 * @param {number} dayCount
 * @returns {HTMLElement} the .allday-days grid, with dataset.naturalHeight
 */
function renderAllDayDays(weekStart, dayCount = 7) {
  const wrap = document.createElement('div');
  wrap.className = 'allday-days';
  wrap.style.setProperty('--allday-cols', dayCount);
  wrap.style.setProperty('--allday-lane-h', `${ALLDAY_LANE_H}px`);
  wrap.style.setProperty('--allday-gap',    `${ALLDAY_LANE_GAP}px`);
  wrap.style.setProperty('--allday-pad',    `${ALLDAY_PAD_Y}px`);
 
  const weekEnd = endOfDay(addDays(weekStart, dayCount - 1));
 
  // -- Collect one segment per event ---
  // Key on the same identity used for flip animations 
 
  const seen = new Set();
  const segments = [];
 
  for (let i = 0; i < dayCount; i++) {
    const day = addDays(weekStart, i);
 
    for (const ev of eventsOnDay(events, day)) {
      if (!ev.allDay) continue;
 
      const key = ev.masterId ? `${ev.masterId}::${ev.originalDate}` : `id::${ev.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
 
      const evEnd = ev.end ?? ev.start;
 
      segments.push({
        ev,
        key,
        startIdx:  Math.max(0, dayDiff(weekStart, ev.start)),
        endIdx:    Math.min(dayCount - 1, dayDiff(weekStart, evEnd)),
        clipStart: startOfDay(ev.start) < weekStart,
        clipEnd:   evEnd > weekEnd,
        length:    dayDiff(ev.start, evEnd)
      });
    }
  }
 
  // -- Lane packing --------------------
  // Longest first
 
  segments.sort((a, b) => b.length - a.length || a.startIdx - b.startIdx);
 
  const lanes = [];
 
  for (const seg of segments) {
    let lane = 0;
 
    while (lanes[lane]?.some(o => o.startIdx <= seg.endIdx && o.endIdx >= seg.startIdx)) {
      lane++;
    }
 
    (lanes[lane] ??= []).push(seg);
    seg.lane = lane;
  }
 
  // The band height this week needs; the shared band takes it over when the
  // week is shown, FLIPping from whatever it held (flipAllDayHeight).
  wrap.dataset.naturalHeight = `${allDayBandHeight(lanes.length)}px`;
 
  // -- Chips ---------------------------
 
  for (const seg of segments) {
    const ev = seg.ev;
 
    const chip = document.createElement('div');
    chip.className = 'allday-chip';
 
    if (seg.clipStart) chip.classList.add('clip-start');
    if (seg.clipEnd)   chip.classList.add('clip-end');
 
    chip.style.gridColumn = `${seg.startIdx + 1} / span ${seg.endIdx - seg.startIdx + 1}`;
    chip.style.gridRow    = seg.lane + 1;
 
    // Same category styling as the time-grid chips
    const chipStyle = getEventColorStyle(ev);
    const endMs     = (ev.end ?? ev.start).getTime();
 
    chip.dataset.flipKey   = seg.key;
    chip.dataset.endTime   = endMs;
    chip.dataset.dismissed = chipStyle.dismissed ? '1' : '0';
    chip.dataset.baseColor = chipStyle.baseColor;
 
    applyChipTiming(chip, endMs, chipStyle.dismissed, chipStyle.baseColor);
 
    chip.style.color = chipStyle.textColor;
    chip.textContent = ev.title; // title only
    chip.title       = ev.title; // tooltip for ellipsised titles
 
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditEventModal(ev);
    });
 
    // No pointerdown yet (it does not work)
    // TODO: make it work
 
    wrap.appendChild(chip);
  }
 
  // -- Click empty space to add an all-day event --
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('.allday-chip')) return;
 
    const rect = wrap.getBoundingClientRect();
    const idx  = Math.floor((e.clientX - rect.left) / (rect.width / dayCount));
    const day  = addDays(weekStart, Math.max(0, Math.min(dayCount - 1, idx)));
 
    openNewEventModal(day, '', day, true);
  });
 
  return wrap;
}
 
/* Determine week number of the current week*/
 
// ############################################################
// REVIEW VIEW
// ############################################################
 
// Always show at least this many weeks, so a first-time user sees a grid
// rather than a single lonely row.
const REVIEW_MIN_WEEKS = 8;
 
const REVIEW_THUMB_PX     = 18;      // must match --review-thumb in style.css
const REVIEW_MAJOR_TICKS  = [2, 5, 8];
const REVIEW_DEFAULT      = 5;       // neutral starting position for a new day
 
let _reviewScrollEl = null;
let _reviewCells    = new Map();     // 'YYYY-MM-DD' -> cell element
let _reviewDate     = null;          // day currently in the modal
let _reviewPromptDay = null;         // set when the modal was opened by the launch prompt
let _reviewFileRead = false;        // true if a review.json has been read.

// ------------------------------------------------------------
// Grid
// ------------------------------------------------------------
 
function renderReviewView() {
  elGrid.className = 'calendar-grid view-review';
  elGrid.innerHTML = '';
  _reviewCells = new Map();
 
  const keepScroll = _reviewScrollEl?.scrollTop ?? null;
  const wasAtBottom = _reviewScrollEl
    ? _reviewScrollEl.scrollTop + _reviewScrollEl.clientHeight >= _reviewScrollEl.scrollHeight - 4
    : true;
 
  const pane = document.createElement('div');
  pane.className = 'review-pane';
 
  // Column headers, outside the scroll area so they stay put.
  const head = document.createElement('div');
  head.className = 'review-head';
  head.appendChild(document.createElement('div')); // week-number gutter
  for (const name of reviewWeekdayNames()) {
    const el = document.createElement('div');
    el.className = 'review-head-label';
    el.textContent = name;
    head.appendChild(el);
  }
  pane.appendChild(head);
 
  const scroll = document.createElement('div');
  scroll.className = 'review-scroll';
 
  const grid = document.createElement('div');
  grid.className = 'review-grid';
 
  const today    = startOfDay(new Date());
  const lastWeek = startOfWeek(today);
  const first    = firstReviewDate();
  const minWeek  = addDays(lastWeek, -7 * (REVIEW_MIN_WEEKS - 1));
 
  let weekStart = first ? startOfWeek(first) : minWeek;
  if (weekStart > minWeek) weekStart = minWeek;
 
  let prevMonth = null;
  for (let w = new Date(weekStart); w <= lastWeek; w = addDays(w, 7)) {
    // A week "starts a month" when its Monday is in a different month than the
    // previous row's. Cheaper than a dedicated month column and keeps the grid
    // spacing uniform, as specified.
    const monthStart = prevMonth !== null && w.getMonth() !== prevMonth;
    prevMonth = w.getMonth();
 
    const label = document.createElement('div');
    label.className = 'review-week-label' + (monthStart ? ' month-start' : '');
    label.textContent = String(getWeekNumber(w));
    // Shown in front of the week number on wide screens only (style.css).
    if (monthStart) label.dataset.month = w.toLocaleDateString('default', { month: 'short' });
    label.title = `Week ${getWeekNumber(w)} · ${w.toLocaleDateString('default', { month: 'long', year: 'numeric' })}`;
    grid.appendChild(label);
 
    for (let i = 0; i < 7; i++) {
      grid.appendChild(createReviewCell(addDays(w, i), today, monthStart));
    }
  }
 
  // One empty row below the newest week so the current row never sits flush
  // against the bottom edge of the scroll pane.
  const gutterSpacer = document.createElement('div');
  gutterSpacer.setAttribute('aria-hidden', 'true');
  grid.appendChild(gutterSpacer);
  for (let i = 0; i < 7; i++) {
    const s = document.createElement('div');
    s.className = 'review-cell spacer';
    s.setAttribute('aria-hidden', 'true');
    grid.appendChild(s);
  }
 
  scroll.appendChild(grid);
  pane.appendChild(scroll);
  pane.appendChild(buildReviewSummary());
  elGrid.appendChild(pane);
 
  _reviewScrollEl = scroll;
 
  // Default to the bottom (current week visible). requestAnimationFrame lets
  // layout settle first, otherwise scrollHeight is still 0.
  requestAnimationFrame(() => {
    if (wasAtBottom || keepScroll === null) scroll.scrollTop = scroll.scrollHeight;
    else scroll.scrollTop = keepScroll;
  });
}
 
function reviewWeekdayNames() {
  // startOfWeek() is Monday-based, so the columns are too.
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
}
 
function createReviewCell(date, today, monthStart) {
  const cell = document.createElement('div');
  cell.className = 'review-cell' + (monthStart ? ' month-start' : '');
 
  if (date > today) {
    cell.classList.add('future');
    return cell;
  }
 
  const key = dateKey(date);
  _reviewCells.set(key, cell);
 
  if (isSameDay(date, today)) cell.classList.add('today');
 
  cell.tabIndex = 0;
  cell.setAttribute('role', 'button');
  cell.addEventListener('click', () => openReviewModal(date));
  cell.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openReviewModal(date);
    }
  });
 
  paintReviewCell(key, date);
  return cell;
}
 
/** Repaints one cell in place, so saving does not re-render (and re-scroll). */
function paintReviewCell(key, date = null) {
  const cell = _reviewCells.get(key);
  if (!cell) return;
 
  const entry = getReview(key);
  const day   = date ?? new Date(`${key}T00:00:00`);
 
  cell.classList.toggle('filled', !!entry);
  cell.style.background = entry ? reviewColor(entry) : '';
 
  cell.title = entry
    ? `${formatDate(day)}\n` +
      AXES.map(a => `${a.label} ${entry[a.key]}`).join(' · ')
    : `${formatDate(day)}\nNo review yet`;
  cell.setAttribute('aria-label', cell.title.replace(/\n/g, ', '));
}
 
// Feather-style icons (24×24, stroke 2) to match the existing inline SVGs.
const SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const ICON_EYE = `<svg ${SVG_ATTRS}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const ICON_EYE_OFF = `<svg ${SVG_ATTRS}><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
const ICON_GRAYSCALE = `<svg ${SVG_ATTRS}><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/></svg>`;
 
let _reviewSummaryEl = null;   // currently mounted summary bar, for in-place updates
 
/**
 * Footer under the grid: the 14-day average per axis, each with an eye toggle
 * that hides/shows that axis in the grid, plus a separate greyscale toggle.
 */
function buildReviewSummary() {
  const bar = document.createElement('div');
  bar.className = 'review-summary';
 
  // One pass over the window instead of one per axis.
  const avg = averageScores(AVERAGE_WINDOW_DAYS, new Date());
 
  const caption = document.createElement('div');
  caption.className = 'review-summary-caption';
  caption.textContent = `${AVERAGE_WINDOW_DAYS}-day average`
    + (hasReviewFile() ? '' : ' · not saved to a file yet');
  bar.appendChild(caption);
 
  const row = document.createElement('div');
  row.className = 'review-avgs';
 
  for (const axis of AXES) {
    const item = document.createElement('div');
    item.className    = 'review-avg';
    item.dataset.axis = axis.key;
 
    const label = document.createElement('span');
    label.className = 'review-avg-label';
    const dot = document.createElement('span');
    dot.className = 'review-axis-dot';
    // Set on the item, not the dot, so the greyscale rule in style.css can
    // override it on the dot itself (an inline style would always win).
    item.style.setProperty('--dot', axis.color);
    label.append(dot, document.createTextNode(axis.label));
 
    const line = document.createElement('span');
    line.className = 'review-avg-line';
 
    // Averages are null when none of the window's days has a review
    // (e.g. a new, empty file); null has no .toFixed().
    const value = document.createElement('strong');
    value.className   = 'review-avg-value';
    value.textContent = avg[axis.key] === null ? 'N/A' : avg[axis.key].toFixed(2);
 
    // aria-pressed = "visible in the grid". The label stays constant and the
    // pressed state carries the toggle, which is how screen readers expect a
    // toggle button to behave.
    const eye = document.createElement('button');
    eye.type      = 'button';
    eye.className = 'btn btn-icon review-toggle review-eye';
    eye.dataset.axis = axis.key;
    eye.setAttribute('aria-label', `Show ${axis.label.toLowerCase()} in the grid`);
    eye.addEventListener('click', () => toggleAxisVisibility(axis.key, eye));
 
    line.append(value, eye);
    item.append(label, line);
    row.appendChild(item);
  }
 
  // Greyscale: visually separated, because it is a mode, not an axis.
  const mode = document.createElement('div');
  mode.className = 'review-avg review-avg-mode';
 
  const modeLabel = document.createElement('span');
  modeLabel.className   = 'review-avg-label';
  modeLabel.textContent = 'Grey';
 
  const grey = document.createElement('button');
  grey.type      = 'button';
  grey.className = 'btn btn-icon review-toggle review-gray-toggle';
  grey.innerHTML = ICON_GRAYSCALE;
  grey.setAttribute('aria-label', 'Greyscale: lightness shows the sum of the visible scores');
  grey.title = 'Greyscale';
  grey.addEventListener('click', () => toggleGrayscale(grey));
 
  mode.append(modeLabel, grey);
  row.appendChild(mode);
 
  bar.appendChild(row);
 
  _reviewSummaryEl = bar;
  syncReviewToggles();
  return bar;
}
 
/** Brings the toggle buttons in the summary bar in line with review.js state. */
function syncReviewToggles() {
  const bar = _reviewSummaryEl;
  if (!bar) return;
 
  const lastVisible = getVisibleAxes().length === 1;
 
  for (const eye of bar.querySelectorAll('.review-eye')) {
    const key     = eye.dataset.axis;
    const visible = isAxisVisible(key);
    const locked  = visible && lastVisible;   // can't hide the only visible axis
 
    eye.innerHTML = visible ? ICON_EYE : ICON_EYE_OFF;
    eye.setAttribute('aria-pressed', String(visible));
    eye.setAttribute('aria-disabled', String(locked));
    eye.title = locked
      ? 'At least one criterion stays visible'
      : (visible ? 'Hide in grid' : 'Show in grid');
 
    eye.closest('.review-avg')?.classList.toggle('is-hidden', !visible);
  }
 
  const grey = bar.querySelector('.review-gray-toggle');
  grey?.setAttribute('aria-pressed', String(isGrayscale()));
  bar.classList.toggle('is-grayscale', isGrayscale());
}
 
/** @param {HTMLElement} [originEl] — the pressed button; the ripple starts there */
async function toggleAxisVisibility(key, originEl = null) {
  const visible = getVisibleAxes();
  const next = visible.includes(key)
    ? visible.filter(k => k !== key)
    : [...visible, key];
 
  if (!next.length) return;   // last visible axis: the button is shown as locked
 
  setVisibleAxes(next);
  applyReviewDisplayChange(originEl);
  await saveLocalSetting('reviewVisibleAxes', getVisibleAxes());
}
 
async function toggleGrayscale(originEl = null) {
  setGrayscale(!isGrayscale());
  applyReviewDisplayChange(originEl);
  await saveLocalSetting('reviewGrayscale', isGrayscale());
}
 
/**
 * Repaints in place after a display-filter change: no re-render, so the
 * scroll position and keyboard focus on the toggle survive. With an origin
 * element the new colours spread out from it as a ripple.
 */
function applyReviewDisplayChange(originEl = null) {
  rippleRepaintReview(originEl);
  syncReviewToggles();
  if (elReviewOverlay.classList.contains('open')) updateReviewPreview();
}
 
let _reviewRippleFrame = null;   // rAF id of the running colour wave, if any
 
const REVIEW_RIPPLE_SPEED = DIM_SPEED_PX_PER_MS * 3;   // px per ms
 
/**
 * Repaints every review cell, each one delayed by its distance from the
 * centre of `originEl`. Same wave as the chip dimming in the week view
 * (same delay formula, rippleDelayAt), but faster.
 *
 * The stagger is driven from JS, one requestAnimationFrame loop that paints
 * each cell when the wave front reaches it. Each cell then fades with a
 * plain, *undelayed* CSS transition. An earlier version put the stagger in
 * CSS (a per-cell transition-delay via --ripple-delay) and removed it with a
 * timer afterwards. Where Chromium runs background-color transitions on the
 * compositor, that removal re-sent the just-finished animations and the
 * cells showed their old colour for one frame.
 *
 * Cells scrolled out of view switch at once: their distance would give them
 * delays of several seconds, and scrolling up mid-wave would show old colours.
 *
 * A new toggle mid-wave cancels the old loop. Cells the old wave had not yet
 * reached are simply painted by the new one; paintReviewCell() always uses
 * the current filters, so nothing is painted twice in a stale colour.
 */
function rippleRepaintReview(originEl) {
  cancelAnimationFrame(_reviewRippleFrame);
  _reviewRippleFrame = null;
 
  const o = originEl?.getBoundingClientRect();
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 
  if (!o || !_reviewScrollEl || reduceMotion) {
    for (const key of _reviewCells.keys()) paintReviewCell(key);
    return;
  }
 
  const ox   = o.left + o.width / 2;
  const oy   = o.top  + o.height / 2;
  const view = _reviewScrollEl.getBoundingClientRect();
 
  // Read all geometry first, then write: interleaving getBoundingClientRect()
  // with style writes would force a style recalculation per cell.
  const wave = [];
  const now  = [];
  for (const [key, cell] of _reviewCells) {
    const r = cell.getBoundingClientRect();
    if (r.bottom > view.top && r.top < view.bottom) {
      wave.push({ key, delay: rippleDelayAt(r, ox, oy, REVIEW_RIPPLE_SPEED) });
    } else {
      now.push(key);
    }
  }

  for (const key of now) paintReviewCell(key);

  wave.sort((a, b) => a.delay - b.delay);
  let next = 0;
  let t0   = null;

  const step = (time) => {
    if (t0 === null) t0 = time;
    const elapsed = time - t0;
    while (next < wave.length && wave[next].delay <= elapsed) {
      paintReviewCell(wave[next++].key);
    }
    _reviewRippleFrame = next < wave.length ? requestAnimationFrame(step) : null;
  };
  _reviewRippleFrame = requestAnimationFrame(step);
}

/**
 * Display filters are a per-device view preference, so they live in the
 * local store (survives force-restart) rather than in the synced settings.
 */
async function restoreReviewDisplay() {
  try {
    const axes = await getLocalSetting('reviewVisibleAxes');
    if (Array.isArray(axes)) setVisibleAxes(axes);
  } catch {
    // Empty or unknown keys: setVisibleAxes threw, keep all axes visible.
  }
  setGrayscale((await getLocalSetting('reviewGrayscale')) === true);
}

function scrollReviewToBottom() {
  if (!_reviewScrollEl) return;
  _reviewScrollEl.scrollTo({ top: _reviewScrollEl.scrollHeight, behavior: 'smooth' });
}

// ------------------------------------------------------------
// Review modal
// ------------------------------------------------------------

/**
 * Builds the three slider rows from AXES so the axis list lives in exactly
 * one place (review.js). Called once, during init().
 */
function buildReviewSliders() {
  elReviewSliders.innerHTML = '';

  for (const axis of AXES) {
    const group = document.createElement('div');
    group.className = 'review-slider-group';
    group.style.setProperty('--axis-color', axis.color);
    group.style.setProperty('--review-thumb', `${REVIEW_THUMB_PX}px`);

    const label = document.createElement('label');
    label.setAttribute('for', `review-${axis.key}`);
    const dot = document.createElement('span');
    dot.className = 'review-axis-dot';
    dot.style.background = axis.color;
    label.append(dot, document.createTextNode(axis.label));

    const input = document.createElement('input');
    input.type      = 'range';
    input.className = 'review-range';
    input.id        = `review-${axis.key}`;
    input.min       = SCORE_MIN;
    input.max       = SCORE_MAX;
    input.step      = 1;
    input.value     = REVIEW_DEFAULT;
    input.dataset.axis = axis.key;
    input.setAttribute('aria-label', axis.label);
    input.addEventListener('input', updateReviewPreview);

    // Tick marks only — no numbers. The row is inset by half a thumb so the
    // first and last tick line up with the thumb at its extremes.
    const ticks = document.createElement('div');
    ticks.className = 'review-ticks';
    for (let i = SCORE_MIN; i <= SCORE_MAX; i++) {
      const t = document.createElement('span');
      t.className = 'review-tick' + (REVIEW_MAJOR_TICKS.includes(i) ? ' major' : '');
      ticks.appendChild(t);
    }

    group.append(label, input, ticks);
    elReviewSliders.appendChild(group);
  }
}

function readReviewSliders() {
  const out = {};
  for (const axis of AXES) out[axis.key] = Number($(`review-${axis.key}`).value);
  return out;
}

function updateReviewPreview() {
  // All three axes always count here: the eye toggles are a way of *viewing*
  // the grid and must not hide part of what is being entered. Greyscale still
  // applies, so the swatch matches the grid's current mode.
  const hex = displayHex(readReviewSliders(), { visible: AXIS_KEYS });
  elReviewSwatch.style.background = hex;
  elReviewHint.textContent = hex.toUpperCase();
}

/**
 * @param {Date} date
 * @param {{prompt?: boolean}} opts — prompt:true marks this as the launch
 *        nudge, so cancelling it silences the nudge for that day.
 */
function openReviewModal(date, { prompt = false } = {}) {
  _reviewDate      = startOfDay(date);
  _reviewPromptDay = prompt ? dateKey(_reviewDate) : null;

  const entry = getReview(dateKey(_reviewDate));

  elReviewTitle.textContent = `Review for ${_reviewDate.toLocaleDateString()}`;

  for (const axis of AXES) {
    $(`review-${axis.key}`).value = entry ? entry[axis.key] : REVIEW_DEFAULT;
  }

  elReviewDelete.style.display = entry ? '' : 'none';
  updateReviewPreview();

  elReviewOverlay.classList.add('open');
  elReviewOverlay.setAttribute('aria-hidden', 'false');
}

async function closeReviewModal() {
  if (document.activeElement && elReviewOverlay.contains(document.activeElement)) {
    document.activeElement.blur(); // prevent aria-hidden warning in Chrome
  }

  elReviewOverlay.classList.remove('open');
  elReviewOverlay.setAttribute('aria-hidden', 'true');

  if (_reviewPromptDay) {
    // The launch nudge was dismissed — don't ask again for that day.
    await saveLocalSetting('reviewPromptSkippedFor', _reviewPromptDay);
    _reviewPromptDay = null;
  }

  _reviewDate = null;
}

async function handleReviewSave() {
  if (!_reviewDate) return;

  const key = dateKey(_reviewDate);
  setReview(key, readReviewSliders());
  _reviewPromptDay = null;          // answering counts as handled

  await closeReviewModal();
  paintReviewCell(key);
  if (currentView === 'review') renderCalendar(); // refresh the streak label
  await persistReviews();
}

async function handleReviewDelete() {
  if (!_reviewDate) return;

  const key = dateKey(_reviewDate);
  if (!await showConfirm(`Delete the review for ${_reviewDate.toLocaleDateString()}?`)) return;

  deleteReview(key);
  _reviewPromptDay = null;

  await closeReviewModal();
  paintReviewCell(key);
  if (currentView === 'review') renderCalendar();
  await persistReviews();
}

// ------------------------------------------------------------
// Review persistence
// ------------------------------------------------------------

/** Re-attaches the data folder (or the standalone review.json) on launch. */
async function restoreReviewStorage() {
  try {
    const savedFolder = getSetting('dataFolder') ?? await getLocalSetting('dataFolder');
    const state = await restoreFolder(savedFolder, false);

    if (state === 'needs-permission') {
      setStatus('Data folder needs permission — reconnect it in Settings.');
      return;
    }
    if (state === 'ready') return;

    // Device-specific location: local settings only (see handleOpenReviewFile).
    const savedReview = await getLocalSetting('reviewPath');
    await restoreReviewFile(savedReview, false);
  } catch (err) {
    console.warn('Could not restore review storage:', err);
  }
}

async function loadReviewData() {
  _reviewFileRead = false;
  try {
    const raw = await readReview();
    loadReviews(raw);
    _reviewFileRead = raw !== null;   // null: no file, or it could not be read
  } catch (err) {
    loadReviews(null);
    setStatus(`review.json could not be read: ${err?.message ?? err}`, 'error');
  }
  if (currentView === 'review') renderCalendar();
}

async function persistReviews() {
  if (!hasReviewFile()) {
    setStatus('Review kept in memory only — choose a data folder in Settings.', 'error');
    return;
  }

  try {
    await writeReview(serializeReviews());
    setSaveStatus('Review saved.');
  } catch (err) {
    console.error('Review save failed:', err);
    setSaveStatus(`Could not save review: ${err?.message ?? String(err)}`, 'error');
  }
}

/**
 * The launch nudge. Stays quiet when there is nothing to write to, when
 * yesterday is already reviewed, or when the user dismissed it for that day.
 */
async function maybePromptYesterday() {
  if (!_reviewFileRead || !hasReviewFile() || !isReviewDataLoaded()) return;

  const enabled = getSetting('review')?.promptOnLaunch
    ?? await getLocalSetting('reviewPromptOnLaunch');
  if (enabled === false) return;

  const yesterday = addDays(startOfDay(new Date()), -1);
  const key = dateKey(yesterday);

  if (hasReview(key)) return;
  if (await getLocalSetting('reviewPromptSkippedFor') === key) return;

  if (currentView !== 'review') switchView('review');

  openReviewModal(yesterday, { prompt: true });
}

// ------------------------------------------------------------
// Review storage pickers (Settings)
// ------------------------------------------------------------

async function handleChooseFolder() {
  try {
    const id = await openFolder();
    if (!id) return;

    await setPersistentSetting('dataFolder', id);

    const settingsPath = _isTauri ? await getLocalSetting('settingsPath') : null;
    if (settingsPath) await saveSyncedSettings(settingsPath);

    _updatePathDisplay($('setting-folder-path'), getFolderName());

    // Adopt the calendar from the same folder when it is unambiguous, so the
    // user only has to answer one picker.
    if (!hasFileOpen()) {
      const names = await listIcsInFolder();
      if (names.length === 1) {
        const picked = await pickIcsInFolder(names[0]);
        if (picked) {
          events = parseICS(picked.text);
          _icsLoaded = true;
          renderCalendar();
          refreshNotifs(events);
        }
      }
    }

    await loadReviewData();
    _updatePathDisplay($('setting-review-path'), getReviewLocation());
    setSaveStatus(`Data folder: ${getFolderName()}`);

  } catch (err) {
    if (err.name === 'AbortError') return;
    setStatus(`Could not open folder: ${err?.message ?? String(err)}`, 'error');
  }
}

async function handleOpenReviewFile() {
  try {
    const id = await openReviewFile();
    if (!id) return;

    // A path/URI only exists on this device, so it must not go into the synced
    // settings file (setPersistentSetting would write it there too).
    await saveLocalSetting('reviewPath', id);

    await loadReviewData();
    _updatePathDisplay($('setting-review-path'), getReviewLocation());
    setStatus(`Review data: ${getReviewLocation()}`, 'saved');

  } catch (err) {
    if (err.name === 'AbortError') return;
    setStatus(`Could not open review file: ${err?.message ?? String(err)}`, 'error');
  }
}

// ============================================================
// DAY CELL FACTORY
// ============================================================

function createDayCell(date, dayEvents = []) {
  const cell = document.createElement('div');
  cell.className = 'day-cell';
  if (isToday(date))   cell.classList.add('today');

  // Day number label
  const label       = document.createElement('span');
  label.className   = 'day-number';
  label.textContent = date.getDate();
  label.addEventListener('click', (e) => {
    e.stopPropagation();
    openNewEventModal(date, '', date, true);
  });
  cell.appendChild(label);

  // Event chips
  for (const ev of dayEvents) {
    const chip = createEventChip(ev);
    const chipStyle = getEventColorStyle(ev);

    const endTime = new Date(ev.end);
    endTime.setHours(23,59,59,999);

    applyChipTiming(chip, endTime.getTime(), chipStyle.dismissed, chipStyle.baseColor);

    cell.appendChild(chip);
  }

  // Click to open "new event" modal for this day
  cell.addEventListener('click', () => openNewEventModal(date, '', date, true));

  return cell;
}

function createEventChip(ev) {
  const chip             = document.createElement('div');
  chip.className         = 'event-chip';
  chip.textContent       = ev.title;

  if (ev.allDay) chip.classList.add('allday');

  const chipStyle        = getEventColorStyle(ev);
  chip.style.background  = chipStyle.baseColor;
  chip.style.color       = chipStyle.textColor;

  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    openEditEventModal(ev);
  });

  return chip;
}

// --------------------------------------------------------
// quick add
// --------------------------------------------------------

function startQuickAdd(col, startDate) {

  const durationHours = 1.5;

  if (draftOutlineEl) {
    draftOutlineEl.remove();
  }

  const startH = startDate.getHours() + startDate.getMinutes() / 60;

  const outline = document.createElement('div');
  outline.className = 'week-event-outline';

  outline.addEventListener('pointerdown', (e) => {
    // Ignore the resize handle
    if (e.target.closest('.week-event-resize')) return;

    e.stopPropagation();
    e.preventDefault();

    moving = true;
    startY = e.clientY;
    startTop = outline.offsetTop;
    
    startScrollTop = weekScrollEl.scrollTop;

    document.addEventListener('pointermove', onDraftMove);
    document.addEventListener('pointerup', stopMove);
  });

  outline.style.top = `${startH * HOUR_H}px`;
  outline.style.height = `${durationHours * HOUR_H}px`;

  // handle logic
  const handle = document.createElement('div');
  handle.className = 'week-event-resize';

  handle.addEventListener('pointerdown', (e) => {

    e.stopPropagation();
    e.preventDefault();

    resizing = true;
    startY = e.clientY;
    startHeight = outline.offsetHeight;
    
    startScrollTop = weekScrollEl.scrollTop;

    document.addEventListener('pointermove', onResize);
    document.addEventListener('pointerup', stopResize);
  });

  outline.appendChild(handle);

  col.appendChild(outline);

  draftOutlineEl = outline;
  draftColumn = col;

  const title = elQuickTitle.value.trim();

  const end = new Date(startDate.getTime() + durationHours * 3600000);

  draftEvent = {
    title: title, 
    start: startDate,
    end
  };

  updateQuickBar();

  elQuickBar.classList.add('open');
  fitWeekScrollToBottomBar();

  elQuickTitle.value = '';
  elQuickTitle.focus({ preventScroll: true });

  // The focus opens the on-screen keyboard: centre the draft above it once
  // it's open (or right away if it already is).
  requestDraftCentering();
}

function onDraftMove(e) {
  if (!moving) return;

  document.body.style.overflow = "hidden";

  const el = document.elementFromPoint(e.clientX, e.clientY);
  const newCol = el?.closest('.week-day-col');

  if (newCol && newCol !== draftColumn) {

    draftColumn = newCol;
    newCol.appendChild(draftOutlineEl);

    // update date
    const monday = startOfWeek(currentDate);
    const index = [...newCol.parentNode.children].indexOf(newCol);

    const newDate = new Date(monday);
    newDate.setDate(monday.getDate() + index);

    const hours = draftEvent.start.getHours();
    const minutes = draftEvent.start.getMinutes();

    newDate.setHours(hours, minutes, 0, 0);

    const duration = draftEvent.end - draftEvent.start;

    draftEvent.start = newDate;
    draftEvent.end = new Date(newDate.getTime() + duration);

    updateQuickBar();
  }

  const scrollDelta = weekScrollEl.scrollTop - startScrollTop;
  const dy = e.clientY - startY + scrollDelta;

  let newTop = startTop + dy;

  const snap = HOUR_H / 4; // 15 minutes
  newTop = Math.round(newTop / snap) * snap;

  const maxTop = 24 * HOUR_H - draftOutlineEl.offsetHeight;
  newTop = Math.max(0, Math.min(newTop, maxTop));

  draftOutlineEl.style.top = `${newTop}px`;

  const startHours = newTop / HOUR_H;

  const start = new Date(draftEvent.start);
  start.setHours(Math.floor(startHours), (startHours % 1) * 60, 0, 0);

  const duration = draftEvent.end - draftEvent.start;

  draftEvent.start = start;
  draftEvent.end = new Date(start.getTime() + duration);

  autoScrollDuringDrag(e);

  updateQuickBar();
}

function stopMove() {

  moving = false;

  document.body.style.overflow = "";

  document.removeEventListener('pointermove', onDraftMove);
  document.removeEventListener('pointerup', stopMove);
}

function autoScrollDuringDrag(e, boundaryEl = elQuickBar) {

  if (!weekScrollEl) return;

  const rect = weekScrollEl.getBoundingClientRect();
  const boundaryRect = boundaryEl.getBoundingClientRect();

  const edge = 60;        // trigger zone

  // Whole scrollable height, including the end gap (.week-scroll::after);
  // the hours alone would pull a pane scrolled to the very bottom back up.
  const maxScroll = Math.max(0, weekScrollEl.scrollHeight - weekScrollEl.clientHeight);

  const distTop = rect.top + edge - e.clientY;
  const distBot = e.clientY - (boundaryRect.top - edge);

  if (distTop > 0) {
    weekScrollEl.scrollTop =
      Math.max(0, weekScrollEl.scrollTop - distTop * 0.1);
  }

  if (distBot > 0) {
    weekScrollEl.scrollTop =
      Math.min(maxScroll, weekScrollEl.scrollTop + distBot * 0.1);
  }

  if (weekScrollEl) _savedScrollTop = weekScrollEl.scrollTop;
}

function onResize(e) {
  if (!resizing) return;

  document.body.style.overflow = "hidden";

  const scrollDelta = weekScrollEl.scrollTop - startScrollTop;
  const dy = e.clientY - startY + scrollDelta;
  let newHeight = startHeight + dy;

  const snap = HOUR_H / 4; // 15 minutes
  newHeight = Math.round(newHeight / snap) * snap;

  const maxHeight = 24 * HOUR_H - draftOutlineEl.offsetHeight;

  const minHeight = snap;
  newHeight = Math.max(newHeight, Math.min(minHeight, maxHeight));

  draftOutlineEl.style.height = `${newHeight}px`;

  const durationHours = newHeight / HOUR_H;
  draftEvent.end = new Date(
    draftEvent.start.getTime() + durationHours * 3600000
  );

  autoScrollDuringDrag(e);

  updateQuickBar();
}

function stopResize() {

  resizing = false;

  document.body.style.overflow = "";

  document.removeEventListener('pointermove', onResize);
  document.removeEventListener('pointerup', stopResize);
}

// --------------------------------------------------------
// dragging an existing event chip
// --------------------------------------------------------
//
// Mouse and touch both start here on pointerdown, then branch:
//   mouse       -> onChipPointerMovePending promotes to a drag once the
//                  pointer has moved DRAG_MOVE_PX (so a plain click still
//                  works normally)
//   touch / pen -> a LONG_PRESS_MS timer promotes to a drag; moving more
//                  than LONG_PRESS_PX before it fires cancels the timer
//                  instead, so the page can still be scrolled normally

/**
 * Arms the guard in the chip's click listener. Self-expiring.
 */
function armClickSuppression() {
  suppressNextClick = true;
  clearTimeout(suppressClickTimer);
  suppressClickTimer = setTimeout(() => { suppressNextClick = false; }, 400);
}

function onChipPointerDown(e, chip, ev) {
  if (e.target.closest('.week-event-resize')) return; // no resize handle on chips (yet)
  if (chipDrag) return;                                // a drag is already in progress
  if (e.pointerType === 'mouse' && e.button !== 0) return; // left button only

  // Scrolling during an active drag is blocked by blockTouchScroll()

  chipDrag = {
    chip, ev,
    pointerId: e.pointerId,
    pointerType: e.pointerType,
    startX: e.clientX,
    startY: e.clientY,
    longPressTimer: null,
    active: false,
    col: chip.parentNode,
  };

  if (e.pointerType !== 'mouse') {
    chipDrag.longPressTimer = setTimeout(() => {
      if (!chipDrag || chipDrag.chip !== chip) return;
      tryBeginChipDrag(e);
    }, LONG_PRESS_MS);
  }

  document.addEventListener('pointermove', onChipPointerMovePending);
  document.addEventListener('pointerup', onChipPointerUpPending);
  document.addEventListener('pointercancel', onChipPointerCancelPending); // pointer is captured by another element
}

function onChipPointerMovePending(e) {
  if (!chipDrag || chipDrag.active) return;
  if (e.pointerId !== chipDrag.pointerId) return;

  const dist = Math.hypot(e.clientX - chipDrag.startX, e.clientY - chipDrag.startY);

  if (chipDrag.pointerType === 'mouse') {
    if (dist > DRAG_MOVE_PX) tryBeginChipDrag(e);
  } else if (dist > LONG_PRESS_PX) { // scrolling
    cancelPendingChipDrag();
  }
}

function onChipPointerUpPending(e) {
  if (!chipDrag || chipDrag.active) return;
  if (e.pointerId !== chipDrag.pointerId) return;
  cancelPendingChipDrag(); // click if released before a drag started
}

function onChipPointerCancelPending(e) {
  if (!chipDrag || chipDrag.active) return;
  if (e.pointerId !== chipDrag.pointerId) return;
  cancelPendingChipDrag();
}

function cancelPendingChipDrag() {
  if (!chipDrag) return;
  clearTimeout(chipDrag.longPressTimer);
  removePendingChipListeners();
  chipDrag = null;
}

function removePendingChipListeners() {
  document.removeEventListener('pointermove', onChipPointerMovePending);
  document.removeEventListener('pointerup', onChipPointerUpPending);
  document.removeEventListener('pointercancel', onChipPointerCancelPending);
}

function removeActiveChipListeners() {
  document.removeEventListener('pointermove', onChipDragMove);
  document.removeEventListener('pointerup', onChipDragEnd);
  document.removeEventListener('pointercancel', onChipDragEnd);
  document.removeEventListener('touchmove', blockTouchScroll);
}

function blockTouchScroll(e) {
  if (e.cancelable) e.preventDefault();
}

function blockSwipeTouchScroll(e) {
  if (e.cancelable) e.preventDefault();
}

/**
 * make sure a throw can never leave chipDrag behind.
 */
function tryBeginChipDrag(e) {
  try {
    beginChipDrag(e);
  } catch (err) {
    console.error('Could not start dragging this event:', err);
    abortChipDrag();
  }
}

function abortChipDrag() {
  removePendingChipListeners();
  removeActiveChipListeners();

  document.body.style.overflow = '';
  stopDragNav();
  if (chipDrag) {
    cancelAnimationFrame(chipDrag.autoRaf);
    clearTimeout(chipDrag.glideTimer);
  }
  endDragLift();
  dimNewWeekChips = false;
  closeDragBar();

  if (chipDrag) {
    clearTimeout(chipDrag.longPressTimer);
    chipDrag.chip.classList.remove('dragging', 'will-cancel', 'returning');
    chipDrag = null;
  }

  cleanupDimClasses();
  renderCalendar(); // discard whatever half-applied inline geometry is left
}

function beginChipDrag(e) {
  removePendingChipListeners();
  clearTimeout(chipDrag.longPressTimer);

  const { chip, ev } = chipDrag;

  closeQuickAdd(); // a draft and a chip-drag shouldn't be open at once

  const evEnd = ev.end ?? new Date(ev.start.getTime() + 1.5 * ONE_HOUR_MS);

  chipDrag.active         = true;
  chipDrag.origTop        = chip.style.top;
  chipDrag.origLeft       = chip.style.left;
  chipDrag.origWidth      = chip.style.width;
  chipDrag.origHeight     = chip.style.height;
  chipDrag.origCol        = chip.parentNode;
  chipDrag.startTop       = chip.offsetTop;
  chipDrag.startScrollTop = weekScrollEl.scrollTop;
  chipDrag.origStart      = ev.start;
  chipDrag.origEnd        = evEnd;
  chipDrag.durationMs     = evEnd - ev.start;
  chipDrag.newStart       = ev.start;
  chipDrag.newEnd         = evEnd;
  chipDrag.origDate       = chip.parentNode.dataset.date;   // the grabbed segment's day, to find its column again
  chipDrag.origWeekDate   = new Date(`${chipDrag.origDate}T00:00:00`);
  chipDrag.origTimeText   = chip.querySelector('.week-event-time')?.textContent ?? '';

  // which day of the span
  const grabbedDate = chipDrag.col.dataset.date
    ? new Date(`${chipDrag.col.dataset.date}T00:00:00`)
    : new Date(ev.start);
  chipDrag.grabDayOffset = dayDiff(startOfDay(ev.start), startOfDay(grabbedDate));

  try { chip.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }

  // Widen the chip to the full column width for the duration of the drag.
  chip.style.left  = '0px';
  chip.style.right = '0px';
  chip.style.width = 'auto';

  // An event that runs past midnight was rendered clipped at the day boundary;
  // show its real length while it is being dragged. (Hours, not milliseconds -
  // and style.height needs a unit or the assignment is silently dropped.)
  const durationH = chipDrag.durationMs / ONE_HOUR_MS;
  const clampedH  = Math.min(Math.max(durationH, 0.25), 24);
  chip.style.height = `${clampedH * HOUR_H - 1}px`;

  chipDrag.dragHeight = chip.style.height;

  chip.classList.add('dragging');

  dimNewWeekChips = true;
  const chipRect = chip.getBoundingClientRect();
  rippleDim(chipRect.left + chipRect.width / 2, chipRect.top + chipRect.height / 2, true, chip);

  matchDragBarSize();
  elDragDropZone.classList.add('open');
  fitWeekScrollToBottomBar(); // the pane ends at the bar, so auto-scroll starts at the visible edge

  chipDrag.lastX = e.clientX;
  chipDrag.lastY = e.clientY;
  chipDrag.lift  = 0;
  startChipAutoScroll();

  // Touch only: the finger covers the event, so the view moves up until the
  // event's top edge (its title) is above the fingertip. A mouse pointer
  // hides nothing, so the desktop browser doesn't get this.
  if (chipDrag.pointerType === 'touch') {
    const fingerOverTop = e.clientY - chip.getBoundingClientRect().top;
    startDragLift(DRAG_LIFT_CLEARANCE_PX - fingerOverTop);
  }

  document.addEventListener('pointermove', onChipDragMove);
  document.addEventListener('pointerup', onChipDragEnd);
  document.addEventListener('pointercancel', onChipDragEnd);
  document.addEventListener('touchmove', blockTouchScroll, { passive: false });
}

function onChipDragMove(e) {
  if (!chipDrag?.active) return;
  if (e.pointerId !== chipDrag.pointerId) return;

  document.body.style.overflow = 'hidden'; // TODO: Is this where we can display event length exceeding 24h? 

  chipDrag.lastX = e.clientX;
  chipDrag.lastY = e.clientY;
  updateChipDrag();
}

/**
 * Applies the last pointer position to the drag: bar feedback (cancel,
 * paging), the cancel preview, and otherwise the chip following the pointer.
 * Also called by auto-scroll and after a slide, without a pointer event.
 */
function updateChipDrag() {
  const { chip } = chipDrag;
  const x = chipDrag.lastX, y = chipDrag.lastY;

  const el   = document.elementFromPoint(x, y);
  const zone = el?.closest('.drag-zone');          // a button of the bottom bar
  chipDrag.overButton = !!zone;

  const overCancel = !!zone?.classList.contains('drag-zone-cancel');
  elDragCancelZone.classList.toggle('armed', overCancel);
  chip.classList.toggle('will-cancel', overCancel);

  if (!chipDrag.lifted) setCancelPreview(overCancel); // mid-slide the chip waits for landDraggedChip()
  if (!chipDrag.pendingEnd) updateDragNav(zone?.dataset.dir ? Number(zone.dataset.dir) : 0);
  updateDragNavHint(zone ? 0 : sideOutsideGrid(x));

  if (chipDrag.lifted || chipDrag.previewing || chipDrag.gliding) return;

  followPointer(x, y);
}

/**
 * Chip under the pointer: the column below its x (also while the pointer is
 * over the bottom bar), and its time from the vertical movement, kept inside
 * the visible part of the day so it never hides behind the bar or the
 * header; auto-scroll moves the day at those edges.
 */
function followPointer(x, y) {
  const { chip } = chipDrag;

  const col = dayColumnAtX(x);
  if (col && col !== chipDrag.col) {
    chipDrag.col = col;
    col.appendChild(chip);
  }

  if (chipDrag.grabDayOffset === 0) {
    const snap = HOUR_H / 4; // 15 minutes
    // The lift (touch) scrolled the view without the finger moving: it moves
    // the chip up with the view instead of keeping it under the finger.
    const scrollDelta = weekScrollEl.scrollTop - chipDrag.startScrollTop - chipDrag.lift;
    let top = chipDrag.startTop + (y - chipDrag.startY) + scrollDelta;

    const visTop    = weekScrollEl.scrollTop;
    const visBottom = visTop + weekScrollEl.clientHeight - Math.min(chip.offsetHeight, HOUR_H);
    top = Math.min(Math.max(top, visTop), Math.max(visTop, visBottom));
    top = Math.round(top / snap) * snap;
    top = Math.max(0, Math.min(top, 23.75 * HOUR_H));
    chip.style.top = `${top}px`;
  } else {
    // Grabbed a continuation segment: no real time to derive from pixels.
    chip.style.top = '0px';
  }

  updateChipDragTimes();
}

/** The current week's day column at screen x (edge columns beyond the ends). */
function dayColumnAtX(x) {
  const cols = weekStrips?.body.children[1]?.querySelectorAll('.week-day-col');
  if (!cols?.length) return null;
  for (const col of cols) {
    const r = col.getBoundingClientRect();
    if (x < r.right) return col;
  }
  return cols[cols.length - 1];
}

/**
 * Derives the dragged event's new start/end from the chip's column and its
 * vertical position, and updates the time shown on the chip.
 */
function updateChipDragTimes() {
  const { chip } = chipDrag;

  const colDate = chipDrag.col.dataset.date;
  let newDate;
  if (colDate) {
    newDate = new Date(`${colDate}T00:00:00`);
  } else {
    const monday   = startOfWeek(currentDate);
    const colIndex = [...chipDrag.col.parentNode.children].indexOf(chipDrag.col);
    newDate = new Date(monday);
    newDate.setDate(monday.getDate() + colIndex);
  }

  // multi-day event's first day tracks pointer
  newDate.setDate(newDate.getDate() - chipDrag.grabDayOffset);

  if (chipDrag.grabDayOffset === 0) {
    const startHours = parseFloat(chip.style.top) / HOUR_H;
    newDate.setHours(Math.floor(startHours), Math.round((startHours % 1) * 60), 0, 0);
  } else {
    newDate.setHours(chipDrag.origStart.getHours(), chipDrag.origStart.getMinutes(), 0, 0);
  }

  chipDrag.newStart = newDate;
  chipDrag.newEnd   = new Date(newDate.getTime() + chipDrag.durationMs);

  const timeEl = chip.querySelector('.week-event-time');
  if (timeEl) timeEl.textContent = formatTime(chipDrag.newStart);
}

// --- Auto-scroll while dragging an event ---------------------
//
// Runs every frame for the whole drag, so it keeps scrolling while the
// pointer rests in the edge band (pointer events only come on movement).
// Starts gently as soon as the pointer enters the band and speeds up towards
// the edge; below the pane (the bar's gaps) it runs at full speed. Over the
// bar's buttons it pauses: those are actions, not "further down".

function startChipAutoScroll() {
  let prev = null, carry = 0;
  const tick = (now) => {
    if (!chipDrag?.active) return;
    const dt = prev === null ? 0 : Math.min(now - prev, 50);
    prev = now;

    const v = chipAutoScrollVelocity();
    if (v && dt) {
      const before = weekScrollEl.scrollTop;
      const want   = before + v * dt + carry;
      weekScrollEl.scrollTop = want;
      const after  = weekScrollEl.scrollTop;
      carry = Math.max(-1, Math.min(1, want - after)); // sub-pixel steps add up instead of rounding away
      if (after !== before) updateChipDrag();
    } else {
      carry = 0;
    }
    chipDrag.autoRaf = requestAnimationFrame(tick);
  };
  chipDrag.autoRaf = requestAnimationFrame(tick);
}

/** px/ms, positive = down, from where the pointer is relative to the pane. */
function chipAutoScrollVelocity() {
  if (chipDrag.lifted || chipDrag.lifting || chipDrag.previewing || chipDrag.overButton) return 0;
  const r = weekScrollEl.getBoundingClientRect();
  const y = chipDrag.lastY;
  const down = (y - (r.bottom - AUTOSCROLL_ZONE_PX)) / AUTOSCROLL_ZONE_PX;
  const up   = ((r.top + AUTOSCROLL_ZONE_PX) - y) / AUTOSCROLL_ZONE_PX;
  const depth = Math.max(down, up);
  if (depth <= 0) return 0;
  const speed = AUTOSCROLL_MAX_PX_PER_MS * (0.15 + 0.85 * Math.min(1, depth) ** 2);
  return down > 0 ? speed : -speed;
}

// --- Lift (touch) ----------------------------------------------
//
// On touch the finger hides the event it drags. At drag start the whole
// view scrolls up (animated, so it reads as deliberate) until the event's
// top edge is DRAG_LIFT_CLEARANCE_PX above the finger; from then on the
// event keeps that distance. A temporary spacer at the end of the day
// (--drag-lift-pad on .week-scroll::after) makes room when the view is
// already scrolled to the end, so the shift is always the full amount.

function startDragLift(delta) {
  if (delta <= 0) return; // the title is already above the finger
  const d = chipDrag, scroll = weekScrollEl;
  scroll.style.setProperty('--drag-lift-pad', `${delta}px`);
  const base = scroll.scrollTop;
  const t0 = performance.now();
  d.lifting = true;

  const step = (now) => {
    if (chipDrag !== d || !d.active) return;
    const p = Math.min(1, (now - t0) / DRAG_LIFT_MS);
    scroll.scrollTop = base + delta * allDayFlipEase(p);
    d.lift = scroll.scrollTop - base; // what actually scrolled (whole pixels)
    if (p < 1) requestAnimationFrame(step);
    else d.lifting = false;
  };
  requestAnimationFrame(step);
}

/**
 * Removes the lift's spacer. If the view is scrolled into it, it first
 * glides back to the real end of the day, so nothing jumps.
 */
function endDragLift() {
  const scroll = weekScrollEl;
  const pad = parseFloat(scroll?.style.getPropertyValue('--drag-lift-pad')) || 0;
  if (!pad) return;

  const maxScroll = scroll.scrollHeight - pad - scroll.clientHeight;
  const from = scroll.scrollTop;
  if (from <= maxScroll) {
    scroll.style.removeProperty('--drag-lift-pad');
    return;
  }

  const t0 = performance.now();
  const step = (now) => {
    if (!scroll.isConnected) return;
    const p = Math.min(1, (now - t0) / DRAG_LIFT_MS);
    scroll.scrollTop = from + (maxScroll - from) * allDayFlipEase(p);
    if (p < 1) requestAnimationFrame(step);
    else scroll.style.removeProperty('--drag-lift-pad');
  };
  requestAnimationFrame(step);
}

// --- Cancel preview -------------------------------------------
//
// While the pointer is on "Cancel", the chip glides to where cancelling puts
// it: its original place, showing its original time. If its week isn't on
// screen, it glides to the edge of the visible week on the side where its
// week lies and tucks half out of view: "it goes back that way". Leaving
// "Cancel" glides it back under the pointer.

function setCancelPreview(on) {
  if (on === !!chipDrag.previewing) return;
  chipDrag.previewing = on;

  const { chip } = chipDrag;
  const timeEl = chip.querySelector('.week-event-time');

  if (on) {
    if (timeEl) timeEl.textContent = chipDrag.origTimeText;
    const t = cancelPreviewTarget();
    glideChip(t.col, t.style);
  } else {
    if (timeEl) timeEl.textContent = formatTime(chipDrag.newStart);
    const col = chipDrag.col;
    glideChip(col, { top: chipDrag.followTop, left: '0px', width: `${col.clientWidth}px`, height: chipDrag.dragHeight });
  }
}

/**
 * The original day's column, wherever it is in the tracks now (null if that
 * week isn't built). Looked up by date: after paging two weeks away and back
 * the original week is a rebuilt copy, and the column the chip came from is
 * gone.
 */
function originalColumn(drag, visibleOnly = false) {
  const scope = visibleOnly ? weekStrips?.body.children[1] : weekStrips?.body;
  return scope?.querySelector(`.week-day-col[data-date="${drag.origDate}"]`) ?? null;
}

/**
 * Screen rect of the dragged event's original slot, measured with an
 * invisible stand-in that has the chip's original geometry (its left/width
 * are calc() expressions relative to the column).
 */
function originalRect(drag) {
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute; visibility:hidden; pointer-events:none;
    top:${drag.origTop}; left:${drag.origLeft}; width:${drag.origWidth}; height:${drag.origHeight};`;
  drag.origCol.appendChild(probe);
  const r = probe.getBoundingClientRect();
  probe.remove();
  return r;
}

function cancelPreviewTarget() {
  const d = chipDrag;
  d.followTop = d.chip.style.top; // where to glide back to

  const orig = originalColumn(d, true);
  if (orig) {
    return { col: orig, style: { top: d.origTop, left: d.origLeft, width: d.origWidth, height: d.origHeight } };
  }
  const cols   = weekStrips.body.children[1].querySelectorAll('.week-day-col');
  const before = d.origWeekDate < startOfWeek(currentDate);
  const col    = before ? cols[0] : cols[cols.length - 1];
  return { col, style: { top: d.origTop, left: before ? '-55%' : '55%', width: `${col.clientWidth}px`, height: d.origHeight } };
}

/**
 * Animates the chip from where it is on screen into `col` with `style`
 * (FLIP over top/left/width/height, the .returning transition).
 */
function glideChip(col, style) {
  const { chip } = chipDrag;
  clearTimeout(chipDrag.glideTimer);

  const before = chip.getBoundingClientRect();
  if (chip.parentNode !== col) col.appendChild(chip);
  const parent = col.getBoundingClientRect();

  chip.classList.remove('returning');
  chip.style.transition = 'none';
  Object.assign(chip.style, {
    top: `${before.top - parent.top}px`, left: `${before.left - parent.left}px`,
    right: 'auto', width: `${before.width}px`, height: `${before.height}px`,
  });
  void chip.offsetHeight; // commit the start geometry
  chip.style.transition = '';
  chip.classList.add('returning');
  Object.assign(chip.style, style);

  chipDrag.gliding = true;
  chipDrag.glideTimer = setTimeout(() => {
    if (!chipDrag) return;
    chip.classList.remove('returning');
    chipDrag.gliding = false;
    if (!chipDrag.previewing) {
      Object.assign(chip.style, { left: '0px', right: '0px', width: 'auto' });
      updateChipDrag(); // catch up with the pointer
      if (chipDrag.navDir) dragNavigate(chipDrag.navDir); // moved onto an arrow meanwhile: page now
    }
  }, 270); // > the 260ms .returning transition
}

// --- Paging weeks while dragging an event -------------------
//
// Holding the dragged event over an arrow of the bottom bar pages the week
// view at once and again every DRAG_NAV_REPEAT_MS. During each slide the chip
// is lifted out of the sliding days into .week-body (which doesn't slide), so
// it stays under the finger, and lands in the same weekday of the new week.

/**
 * -1 / +1 when x is past the left / right edge of the days (or within
 * DRAG_HINT_EDGE_PX of it, so a finger at the very edge of a phone counts),
 * else 0.
 */
function sideOutsideGrid(x) {
  const r = weekStrips?.body.parentElement.getBoundingClientRect(); // the strip
  if (!r) return 0;
  if (x < r.left  + DRAG_HINT_EDGE_PX) return -1;
  if (x > r.right - DRAG_HINT_EDGE_PX) return 1;
  return 0;
}

/**
 * Dragging an event out of the grid to a side looks for paging at the
 * screen edge; the arrow on that side of the bar nudges outward and a label
 * says to hold the event there. side: -1, +1 or 0 (none).
 */
function updateDragNavHint(side) {
  elDragDropZone.querySelectorAll('.drag-zone-nav').forEach(z =>
    z.classList.toggle('hint', Number(z.dataset.dir) === side));
}

/** Starts, keeps or stops paging; dir is -1, +1 or 0 (not over an arrow). */
function updateDragNav(dir) {
  if (dir === (chipDrag.navDir ?? 0)) return;
  stopDragNav();
  chipDrag.navDir = dir;
  elDragDropZone.querySelectorAll('.drag-zone-nav').forEach(z =>
    z.classList.toggle('armed', Number(z.dataset.dir) === dir));
  if (!dir) return;
  dragNavigate(dir);
  chipDrag.navTimer = setInterval(() => dragNavigate(dir), DRAG_NAV_REPEAT_MS);
}

function stopDragNav() {
  elDragDropZone.querySelectorAll('.drag-zone-nav.armed').forEach(z => z.classList.remove('armed'));
  if (!chipDrag) return;
  clearInterval(chipDrag.navTimer);
  chipDrag.navTimer = null;
  chipDrag.navDir = 0;
}

function dragNavigate(dir) {
  if (!chipDrag?.active || chipDrag.lifted || chipDrag.gliding || chipDrag.previewing || trackBusy) return;
  liftDraggedChip();
  if (!slideToWeek(dir, landDraggedChip)) landDraggedChip();
}

/** Moves the chip from its day column into .week-body, same spot on screen. */
function liftDraggedChip() {
  const { chip, col } = chipDrag;
  const body = weekScrollEl.querySelector('.week-body');
  const bodyRect = body.getBoundingClientRect();
  const colRect  = col.getBoundingClientRect();

  chipDrag.colIndex = [...col.parentNode.children].indexOf(col);
  chipDrag.liftDy   = colRect.top - bodyRect.top; // 0 unless the columns are offset

  chip.style.top   = `${parseFloat(chip.style.top) + chipDrag.liftDy}px`;
  chip.style.left  = `${colRect.left - bodyRect.left}px`;
  chip.style.right = 'auto';
  chip.style.width = `${colRect.width}px`;
  body.appendChild(chip);
  chipDrag.lifted = true;
}

/** Puts the lifted chip into the same weekday column of the week now shown. */
function landDraggedChip() {
  if (!chipDrag?.lifted) return;
  const { chip } = chipDrag;
  const cols = weekStrips.body.children[1].querySelectorAll('.week-day-col');
  const col  = cols[Math.min(chipDrag.colIndex, cols.length - 1)];

  col.appendChild(chip);
  chip.style.top   = `${parseFloat(chip.style.top) - chipDrag.liftDy}px`;
  chip.style.left  = '0px';
  chip.style.right = '0px';
  chip.style.width = 'auto';
  chipDrag.col    = col;
  chipDrag.lifted = false;

  updateChipDragTimes(); // same weekday and time, new week

  if (chipDrag.pendingEnd) {
    // Let go mid-slide: finish the drop now that the chip has landed.
    onChipDragEnd(chipDrag.pendingEnd);
    return;
  }
  updateChipDrag(); // the pointer may have moved during the slide
}

/**
 * Sizes the drag-drop bar's buttons like the quick-add bar's row of controls
 * (text field and buttons), without its time line: with the bar's own
 * padding that makes it as tall as the quick-add bar minus the time.
 */
function matchDragBarSize() {
  const row = $('quick-add-group');
  elDragDropZone.style.setProperty('--drag-ctrl-h', `${row.offsetHeight}px`);
}

function closeDragBar() {
  updateDragNavHint(0);
  elDragDropZone.classList.remove('open');
  elDragCancelZone.classList.remove('armed');
  fitWeekScrollToBottomBar(); // the pane gets its natural height back
}

/** Starts the un-dim ripple at (x, y); weeks built from now on are undimmed. */
function undimAfterDrag(x, y, exceptChip = null) {
  dimNewWeekChips = false;
  return rippleDim(x, y, false, exceptChip);
}

function onChipDragEnd(e) {
  if (!chipDrag?.active) return;
  if (e.pointerId !== chipDrag.pointerId) return;

  document.body.style.overflow = '';
  removeActiveChipListeners();

  // Let go while the weeks are still sliding: finish once the chip has
  // landed in the new week (landDraggedChip calls back in here).
  if (chipDrag.lifted) {
    chipDrag.pendingEnd = { type: e.type, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY };
    stopDragNav();
    return;
  }

  stopDragNav();
  cancelAnimationFrame(chipDrag.autoRaf);
  clearTimeout(chipDrag.glideTimer);
  endDragLift();

  const drag = chipDrag;
  const { chip, ev, newStart, newEnd, origStart, origEnd } = drag;
  chipDrag = null;

  try { chip.releasePointerCapture(e.pointerId); } catch { /* already released */ }

  const cancelled = e.type === 'pointercancel' || drag.previewing || chip.classList.contains('will-cancel');

  closeDragBar();

  // Every drag ends in a native click on the chip, cancelled or not, so the
  // guard has to be armed on both paths - otherwise cancelling a drag opens
  // the edit modal for the event you just decided not to move.
  armClickSuppression();

  if (cancelled) {
    finishCancelledDrag(drag, e);
    return;
  }

  // Un-dim everyone else, radiating outward from wherever this was let go.
  const waitMs = undimAfterDrag(e.clientX, e.clientY, chip);

  chip.classList.remove('dragging', 'will-cancel', 'returning');

  const unchanged = newStart.getTime() === origStart.getTime()
                 && newEnd.getTime()   === origEnd.getTime();

  // Finish un-dim ripple before rerendering
  setTimeout(() => {
    cleanupDimClasses();
    // The re-render builds a new scroll pane; keep the day where it is
    // instead of jumping back to midnight.
    if (weekScrollEl) _savedScrollTop = weekScrollEl.scrollTop;
    if (unchanged) {
      // Don't save but rerender to ensure the chip is back in original position
      renderCalendar();
    } else {
      commitDraggedEvent(ev, newStart, newEnd);
    }
  }, waitMs);
}

/**
 * Cancelled drop: the event goes back where it was. If its week is on
 * screen, the chip glides there. Otherwise the chip is put back silently
 * and the view slides back to its week; the un-dim ripple then starts at the
 * restored event, so you see where it went.
 */
function finishCancelledDrag(drag, e) {
  const { chip } = drag;
  const timeEl = chip.querySelector('.week-event-time');
  if (timeEl) timeEl.textContent = drag.origTimeText;

  const visibleOrig = originalColumn(drag, true);
  if (visibleOrig) {
    drag.origCol = visibleOrig; // may be a rebuilt copy of the original column
    // Ripple from where the event is going back to, not from where it was
    // let go (measured before the glide, which is still under way).
    const home = originalRect(drag);
    returnChipToOrigin(drag);
    const waitMs = undimAfterDrag(home.left + home.width / 2, home.top + home.height / 2, chip);
    setTimeout(cleanupDimClasses, waitMs);
    return;
  }

  chip.classList.remove('dragging', 'will-cancel', 'returning');
  chip.style.transition = '';
  const origCol = originalColumn(drag); // built but off screen (a neighbour week)?
  if (origCol) {
    origCol.appendChild(chip);
    Object.assign(chip.style, { top: drag.origTop, left: drag.origLeft, right: '', width: drag.origWidth, height: drag.origHeight });
  } else {
    chip.remove(); // its week was dropped from the tracks; slideToWeekOf rebuilds it
  }

  const rippleFromEvent = () => {
    const key  = chip.dataset.flipKey;
    const back = chip.isConnected ? chip
      : weekStrips?.body.children[1]?.querySelector(`.week-event[data-flip-key="${CSS.escape(key)}"]`);
    const r = back?.getBoundingClientRect();
    const waitMs = r
      ? undimAfterDrag(r.left + r.width / 2, r.top + r.height / 2)
      : undimAfterDrag(e.clientX, e.clientY);
    setTimeout(cleanupDimClasses, waitMs);
  };
  if (!slideToWeekOf(drag.origWeekDate, rippleFromEvent)) rippleFromEvent();
}

/**
 * Persists a dragged event's new start/end. 
 * Recurring occurrences get a sparse per-occurrence exception.
 */
function commitDraggedEvent(draggedEv, newStart, newEnd) {
  const idx = events.findIndex(e => e.id === (draggedEv.masterId ?? draggedEv.id));
  if (idx === -1) return;

  events[idx] = draggedEv.masterId
    ? {
        ...events[idx],
        exceptions: {
          ...events[idx].exceptions,
          [draggedEv.originalDate]: {
            ...events[idx].exceptions?.[draggedEv.originalDate],
            start: newStart,
            end: newEnd,
          },
        },
      }
    : { ...events[idx], start: newStart, end: newEnd };

  flipRerender(renderCalendar);
  save();
  refreshNotifs(events);
}

/**
 * Fades every .week-event chip except `exceptChip` in (dimming = false) or
 * out (dimming = true), with each chip's transition-delay set proportional
 * to its distance from (originX, originY) to create ripple effect.
 * Returns how many ms until the slowest chip finishes
 */
function rippleDim(originX, originY, dimming, exceptChip = null) {
  const chips = [...document.querySelectorAll('.week-event')].filter(c => c !== exceptChip);

  // Chips of the off-screen neighbour weeks change at once and don't count
  // towards the wait: they'd only hold up the drop for an invisible wave.
  const strip = weekStrips?.body.parentElement.getBoundingClientRect();
  const offScreen = r => strip && (r.right <= strip.left || r.left >= strip.right);

  let maxDelay = 0;

  for (const chip of chips) {
    const r = chip.getBoundingClientRect();
    const delay = offScreen(r) ? 0 : rippleDelayAt(r, originX, originY, DIM_SPEED_PX_PER_MS);
    maxDelay = Math.max(maxDelay, delay);

    chip.classList.add('dim-transition');
    chip.style.transitionDelay = `${delay}ms`;
  }

  // Wait a frame so every chip's transition-delay is registered before the
  // opacity class below is applied
  requestAnimationFrame(() => {
    for (const chip of chips) chip.classList.toggle('dimmed', dimming);
  });

  return maxDelay + DIM_TRANSITION_MS;
}

/**
 * Ripple delay in ms for an element whose bounding rect is `r`: distance from
 * (originX, originY) to the rect's centre, divided by the wave speed.
 * Shared by the chip dimming above and the review grid's colour ripple.
 */
function rippleDelayAt(r, originX, originY, speed) {
  const dx = (r.left + r.width  / 2) - originX;
  const dy = (r.top  + r.height / 2) - originY;
  return Math.hypot(dx, dy) / speed;
}

function cleanupDimClasses() {
  document.querySelectorAll('.week-event.dim-transition').forEach(chip => {
    chip.classList.remove('dim-transition', 'dimmed');
    chip.style.transitionDelay = '';
  });
}

function updateQuickBar() {
  if (!draftEvent) return;

  elQuickTime.textContent =
    //em-dash for correct formating of start/end time
    `${formatDate(draftEvent.start)}: ${formatTime(draftEvent.start)} – ${formatTime(draftEvent.end)}`;
}

function closeQuickAdd() {
  draftEvent = null;
  cancelDraftCentering();

  if (draftOutlineEl) {
    draftOutlineEl.remove();
    draftOutlineEl = null;
  }

  elQuickTitle.value = '';
  elQuickBar.style.bottom = '0px';
  elQuickBar.classList.remove('open');
  fitWeekScrollToBottomBar(); // closed: back to the natural height
}

/**
 * While a bottom bar is open (quick-add, or the drag-drop bar while an event
 * is dragged), ends the week's scroll pane at the bar's top edge so the
 * hours behind it stay reachable and auto-scroll starts at the visible edge.
 * Otherwise the pane keeps its natural height (no inset at all).
 *
 * Called whenever a bar opens, moves (keyboard, window resize) or closes,
 * and when a new scroll pane is mounted. The bars are only translated away
 * when closed, so their layout height is always there: measuring without
 * checking .open is what used to cap the pane on every window resize.
 */
function fitWeekScrollToBottomBar() {
  if (!weekScrollEl) return;

  const bar = elQuickBar.classList.contains('open')     ? elQuickBar
            : elDragDropZone.classList.contains('open') ? elDragDropZone
            : null;
  if (!bar) {
    weekScrollEl.style.marginBottom = '';
    return;
  }

  // Layout values, not the rect: the bar may still be sliding in.
  const bottomOffset = parseFloat(bar.style.bottom) || 0;
  const barTop       = window.innerHeight - bottomOffset - bar.offsetHeight;

  // Pull the pane's bottom up from the bottom of the week frame, rather than
  // capping its height from its top: the top moves (the all-day band flips
  // after paging to another week), the frame's bottom doesn't.
  const frameBottom = weekScrollEl.parentElement.getBoundingClientRect().bottom;
  const paneTop     = weekScrollEl.getBoundingClientRect().top;
  const inset       = Math.min(frameBottom - barTop, frameBottom - paneTop - 50); // keep a usable pane on tiny screens
  weekScrollEl.style.marginBottom = `${Math.max(0, inset)}px`;
}

// --- Centring the quick-add draft above the keyboard ---------
//
// Once the on-screen keyboard has opened for a quick-add, the week scrolls
// so the draft sits in the middle of what's left of the view: between the
// bottom of the date header and the top of the quick-add bar. It scrolls
// only as far as the day allows, so a draft near midnight or near the end
// of the day stays off-centre, and the draft is never pushed behind the
// all-day band. Reopening the keyboard (tapping the title field again)
// centres it again; touching or scrolling the calendar in between leaves
// the view to the user.

const DRAFT_CENTER_SETTLE_MS = 150;  // viewport unchanged this long: the keyboard is in place
const DRAFT_CENTER_WAIT_MS   = 1500; // a quick-add waits this long for the keyboard to open
const DRAFT_CENTER_MS        = 300;  // duration of the centring scroll

const _coarsePointerMQ = window.matchMedia('(pointer: coarse)'); // devices with an on-screen keyboard
let _fullViewportW = 0, _fullViewportH = 0; // viewport size without a keyboard
let _keyboardWasOpen     = false;
let _draftCenterUntil    = 0;     // a pending request expires at this time (0: none)
let _viewportSettleTimer = null;
let _draftCenterRaf      = null;

/**
 * Whether an on-screen keyboard takes up part of the screen. Works whether
 * the keyboard shrinks only the visual viewport (Chrome on Android) or the
 * whole page (Android WebView, Tauri): either way the visual viewport gets
 * shorter than it is without the keyboard.
 */
function isKeyboardOpen() {
  if (!_coarsePointerMQ.matches) return false;
  const w = window.innerWidth;
  const h = window.visualViewport?.height ?? window.innerHeight;
  if (w !== _fullViewportW) { _fullViewportW = w; _fullViewportH = h; } // rotated: new baseline
  _fullViewportH = Math.max(_fullViewportH, h);
  return _fullViewportH - h > KEYBOARD_THRESHOLD;
}

/** Viewport resizes come in bursts while the keyboard animates: act once they stop. */
function onViewportChangeForDraft() {
  clearTimeout(_viewportSettleTimer);
  _viewportSettleTimer = setTimeout(onViewportSettled, DRAFT_CENTER_SETTLE_MS);
}

function onViewportSettled() {
  _viewportSettleTimer = null;
  const open       = isKeyboardOpen();
  const justOpened = open && !_keyboardWasOpen;
  _keyboardWasOpen = open;

  if (!open || !draftEvent || !elQuickBar.classList.contains('open')) return;
  if (elOverlay.classList.contains('open') || elSettingsOverlay.classList.contains('open')) return;

  const pending = _draftCenterUntil > performance.now();
  if (!pending && !justOpened) return;
  _draftCenterUntil = 0;
  centerDraft();
}

/** Centres the draft as soon as the keyboard is open (it may already be). */
function requestDraftCentering() {
  _draftCenterUntil = performance.now() + DRAFT_CENTER_WAIT_MS;
  onViewportChangeForDraft(); // no resize follows if the keyboard is already open
}

function cancelDraftCentering() {
  _draftCenterUntil = 0;
  if (_draftCenterRaf) cancelAnimationFrame(_draftCenterRaf);
  _draftCenterRaf = null;
}

function centerDraft() {
  if (!draftOutlineEl?.isConnected || !weekScrollEl || !weekStrips) return;
  fitWeekScrollToBottomBar(); // the pane ends at the bar where it is now

  const scroll = weekScrollEl;
  const headerBottom = weekStrips.frame.querySelector('.week-header-row').getBoundingClientRect().bottom;
  // Same layout values as fitWeekScrollToBottomBar (the bar may still be sliding in)
  const barTop = window.innerHeight - (parseFloat(elQuickBar.style.bottom) || 0) - elQuickBar.offsetHeight;
  const pane   = scroll.getBoundingClientRect();
  const draft  = draftOutlineEl.getBoundingClientRect();

  // How far to scroll so the draft's middle meets the middle of the view
  let delta = (draft.top + draft.height / 2) - (headerBottom + barTop) / 2;

  // … while it stays entirely in the visible part of the hours (below the
  // all-day band, above the bar)
  const visTop = pane.top, visBottom = Math.min(pane.bottom, barTop);
  if (draft.height <= visBottom - visTop) {
    delta = Math.min(Math.max(delta, draft.bottom - visBottom), draft.top - visTop);
  } else {
    delta = draft.top - visTop; // taller than the view: its start is what matters
  }

  // … and as far as the day can scroll
  const maxScroll = scroll.scrollHeight - scroll.clientHeight;
  const target = Math.min(Math.max(scroll.scrollTop + delta, 0), maxScroll);
  animateWeekScrollTo(target);
}

function animateWeekScrollTo(target) {
  cancelDraftCentering();
  const scroll = weekScrollEl;
  const from = scroll.scrollTop, dist = target - from;
  if (Math.abs(dist) < 1 || prefersReducedMotion()) {
    scroll.scrollTop = target;
    return;
  }
  const t0 = performance.now();
  const step = (now) => {
    if (scroll !== weekScrollEl) { _draftCenterRaf = null; return; } // re-rendered meanwhile
    const p = Math.min(1, (now - t0) / DRAFT_CENTER_MS);
    scroll.scrollTop = from + dist * allDayFlipEase(p);
    _draftCenterRaf = p < 1 ? requestAnimationFrame(step) : null;
  };
  _draftCenterRaf = requestAnimationFrame(step);
}

function handleQuickSave() {

  if (!draftEvent) return;

  const title = elQuickTitle.value.trim();

  if (!title) {
    elQuickTitle.focus();
    return;
  }

  const newEvent = createEvent({
    title,
    start: draftEvent.start,
    end: draftEvent.end,
    description: '',
    color: '#A80808',
    rrule: null,
    allDay: false // quick add is driven by the time grid
                  // TODO: make it depend on whether the user clicked the all-day band or a timed slot
  });

  events.push(newEvent);

  closeQuickAdd();
  renderCalendar();
  save();
  refreshNotifs(events);
}

// ============================================================
// MODAL
// ============================================================

const DEFAULT_TIMED_START = '09:00';
const DEFAULT_TIMED_END   = '10:30';

function openNewEventModal(date, title='', end=null, openAllDay=false) {
  editingId = null;
  elModalTitle.textContent = 'New Event';
  elDeleteBtn.style.display = 'none';

  // Pre-fill with the clicked date and a sensible default time
  elTitle.value      = title;
  elStartDate.value  = toDateInputValue(date);
  elStartTime.value  = toTimeInputValue(date); 
  const defaultEnd   = addTime(date,1.5);
  elEndTime.value    = toTimeInputValue(end ?? defaultEnd);
  elEndDate.value    = toDateInputValue(end ?? defaultEnd);
  elCategory.value   = '';
  elDesc.value       = '';
  elColor.value      = DEFAULT_EVENT_COLOR;
  elColor.disabled   = false;
  elRepeat.value     = '';
  elRepeatInterval.value = 1;
  elRepeatEndType.value = '';
  elRepeatCount.value = '';
  elRepeatUntil.value = '';

  document
    .querySelectorAll("#repeat-weekdays input")
    .forEach(cb => cb.checked = false);

  elAllDay.checked = !!openAllDay; // true if clicked on all-day band

  if (openAllDay) {
    // The dimmed time fields preview what unticking would give back
    elStartTime.value = DEFAULT_TIMED_START;
    elEndTime.value   = DEFAULT_TIMED_END;
  }

  updateRepeatUI();
  updateCategoryUI();
  updateAllDayUI();

  openModal();

  closeQuickAdd();

  // Focus the title field so the user can start typing immediately.
  elTitle.focus();

  rememberDuration(); // remember duration for editing
}

/**
 * Builds the <option> elements for the category dropdown from the
 * CATEGORIES config object. Called on init. If a future
 * Settings panel lets users edit categories, call this again after
 * any change to CATEGORIES.
 */
function populateCategoryOptions() {
  elCategory.innerHTML = '';
  for (const [key, cat] of Object.entries(CATEGORIES)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = cat.label;
    elCategory.appendChild(opt);
  }
}

/**
 * Syncs the colour picker with the currently selected category.
 * Categories with a defined colour force the colour field to that
 * value and lock it, so the two can't drift out of sync; "No
 * category" hands control back to the user.
 */
function updateCategoryUI() {
  const cat = CATEGORIES[elCategory.value];
 
  if (cat && cat.color) {
    elColor.value = cat.color;
    elColor.disabled = true;
  } else {
    elColor.disabled = false;
  }
}

// -- all-day ------------------------------------------------

/**
 * Called when the user ticks/unticks "All day".
 */
function onAllDayToggle() {
  if (elAllDay.checked) {
    if (!elStartTime.value) elStartTime.value = DEFAULT_TIMED_START;
    if (!elEndTime.value)   elEndTime.value   = DEFAULT_TIMED_END;
  }

  updateAllDayUI();
  rememberDuration();
}

/**
 * Reflects the all-day state in the time inputs: disabled and dimmed while
 * all-day is on, editable otherwise. Values are left untouched either way.
 */
function updateAllDayUI() {
  const on = elAllDay.checked;

  elStartTime.disabled = on;
  elEndTime.disabled   = on;

  document
    .querySelectorAll('.time-field')
    .forEach(el => el.classList.toggle('is-disabled', on));
}

function updateRepeatUI() {
  const freq = elRepeat.value;

  // hide everything by default
  elRepeatIntervalGroup.style.display = 'none';
  elRepeatEndGroup.style.display = 'none';
  elRepeatWeekdays.style.display = 'none';
  elRepeatCount.style.display = 'none';
  repeatUntilField.field.style.display = 'none';

  if (!freq) return;

  if (freq) {
    elRepeatIntervalGroup.style.display = 'block';
    elRepeatEndGroup.style.display = 'block';
  }

  if (freq === "WEEKLY") {
    elRepeatWeekdays.style.display = 'flex';

    const weekday = ["SU","MO","TU","WE","TH","FR","SA"][new Date(elStartDate.value).getDay()]; // order is deliberate

    const cb = document.querySelector(`#repeat-weekdays input[value="${weekday}"]`);
    if (cb && !document.querySelector("#repeat-weekdays input:checked")) {
      cb.checked = true;
    }
  }

  const endType = elRepeatEndType.value;

  if (endType === "COUNT") elRepeatCount.style.display = 'block';

  if (endType === "UNTIL") repeatUntilField.field.style.display = 'block';
}

function openEditEventModal(ev) {
  editingId = ev.masterId ?? ev.id; // master's ID for recurring events
  editingOriginalDate = ev.originalDate ?? null; // null for non-recurring

  elModalTitle.textContent = 'Edit Event';
  elDeleteBtn.style.display = '';

  elTitle.value     = ev.title;
  elStartDate.value = toDateInputValue(ev.start);
  elStartTime.value = toTimeInputValue(ev.start);
  const end  = ev.end ?? ev.start;
  elEndDate.value   = toDateInputValue(end);
  elEndTime.value   = toTimeInputValue(end);
  elCategory.value  = ev.categories ?? '';
  elDesc.value      = ev.description ?? '';
  elColor.value     = ev.color ?? DEFAULT_EVENT_COLOR;

  elAllDay.checked  = !!ev.allDay;

  // remembered times or defaults for all-day events
  if (ev.allDay) {
    elStartTime.value = ev.timedStart ?? DEFAULT_TIMED_START;
    elEndTime.value   = ev.timedEnd   ?? DEFAULT_TIMED_END;
  }

  updateCategoryUI(); //re-locks the colour field if category controls it
  updateAllDayUI();

  // Start from a clean recurrence form, like openNewEventModal()
  elRepeatInterval.value = 1;
  elRepeatEndType.value  = '';
  elRepeatCount.value    = '';
  elRepeatUntil.value    = '';
  document.querySelectorAll('#repeat-weekdays input').forEach(cb => cb.checked = false);

  if (ev.rrule) {
    const recur = parseRRule(ev.rrule);

    elRepeat.value = recur.freq ?? '';
    elRepeatInterval.value = recur.interval ?? 1;

    if (recur.count) {
      elRepeatEndType.value = "COUNT";
      elRepeatCount.value = recur.count;
    } else if (recur.until) {
      elRepeatEndType.value = "UNTIL";
      elRepeatUntil.value = recur.until.toJSDate().toISOString().slice(0,10);
    } else {
      elRepeatEndType.value = "";
    }

    if (recur.parts.BYDAY) {
      const days = recur.parts.BYDAY;

      document
        .querySelectorAll("#repeat-weekdays input")
        .forEach(cb => {
          cb.checked = days.includes(cb.value);
        });
    }

  } else {
    elRepeat.value = '';
  }

  updateRepeatUI();
  openModal();
  closeQuickAdd();

  rememberDuration(); // remember duration for editing
}

const KEYBOARD_THRESHOLD = 100; 

function updateModalKeyboardLayout(keyboardOffset) {
  if (!elOverlay.classList.contains('open')) {
    elOverlay.classList.remove('keyboard-open');
    //elModal.style.removeProperty('--modal-kb-height');
    elOverlay.style.removeProperty('top');
    elOverlay.style.removeProperty('height');
    return;
  }

  const vv = window.visualViewport;

  elOverlay.style.top    = `${vv.offsetTop}px`;
  elOverlay.style.height = `${vv.height}px`;

  if (keyboardOffset <= KEYBOARD_THRESHOLD) {
    elOverlay.classList.remove('keyboard-open');
    return;
  }

  elOverlay.classList.add('keyboard-open');
} 

function openModal() {
  elOverlay.classList.add('open');
  elOverlay.setAttribute('aria-hidden', 'false');
}

function closeModal() {
  closeOpenPicker(); // a date/time picker opened from the dialog goes with it

  if (document.activeElement && elOverlay.contains(document.activeElement)) { // prevent aria-hidden warning in Chrome
    document.activeElement.blur();
  }
  
  elOverlay.classList.remove('open');
  elOverlay.classList.remove('keyboard-open');
  elModal.style.removeProperty('--modal-kb-height');
  elOverlay.style.removeProperty('top');
  elOverlay.style.removeProperty('height');
  elOverlay.setAttribute('aria-hidden', 'true');
  editingId = null;
  editingOriginalDate = null;
}

function handleModalSave() {
  const title = elTitle.value.trim();

  if (!title) {
    formError(elTitle);
    return;
  }

  const allDay = elAllDay.checked;

  // All-day events span whole days internally: midnight to 23:59:59.999 of the
  // last day. serializeICS() converts that to the exclusive DTEND the spec
  // wants. 
  const start = allDay
    ? startOfDay(new Date(elStartDate.value + 'T00:00:00'))
    : combineDateAndTime(elStartDate.value, elStartTime.value);

  const end = allDay
    ? endOfDay(new Date(elEndDate.value + 'T00:00:00'))
    : combineDateAndTime(elEndDate.value, elEndTime.value);

  const timedStart = allDay ? (elStartTime.value || DEFAULT_TIMED_START) : null;
  const timedEnd   = allDay ? (elEndTime.value   || DEFAULT_TIMED_END)   : null;

  if (end < start) {
    if (elStartDate.value === elEndDate.value) {
      formError(elEndTime);
      return;
    } else {
      formError(elEndDate);
      return;
    }
  }

  const categories = elCategory.value || null;

  const repeat = elRepeat.value || null;
  let rrule = null;

  if (repeat) {
    const parts = [];
    parts.push(`FREQ=${repeat}`);

    const interval = elRepeatInterval.value;
    if (interval && interval > 1) {
      parts.push(`INTERVAL=${interval}`);
    }

    if (repeat === "WEEKLY") {
      const days = [...document.querySelectorAll("#repeat-weekdays input:checked")]
        .map(el => el.value);
      if (days.length) {
        parts.push(`BYDAY=${days.join(",")}`);
      }
    }

    const endType = elRepeatEndType.value;

    if (endType === "COUNT") {
      const count = elRepeatCount.value;
      parts.push(`COUNT=${count}`);
    }

    if (endType === "UNTIL") {
      const until = elRepeatUntil.value;
      if (until) {
        parts.push(`UNTIL=${until.replace(/-/g,'')}T235959`);
      }
    }

    rrule = parts.join(";");
  }

  if (editingId && editingOriginalDate){
    _pendingSave = { title, start, end, description: elDesc.value, color: elColor.value, rrule, categories, allDay, timedStart, timedEnd };
    elScopeDesc.textContent = 
      'This is a recurring event. Do you want to apply the changes to just this occurrence, or all occurrences?';
    $('scope-this').textContent = 'This event';
    $('scope-all').textContent = 'All events';
    openScopeDialog();
    return; // wait for scope choice before saving
  }

  // Non-recurring
  _commitRecurrenceSaveNow({title, start, end, description: elDesc.value, color: elColor.value, rrule, categories, allDay, timedStart, timedEnd}, 'all');
}

async function handleModalDelete() {
  if (!editingId) return;

  if (editingOriginalDate) {
    _pendingSave = null; // no changes to save, just delete
    elScopeDesc.textContent = 
      'This is a recurring event. Do you want to delete just this occurrence, or all occurrences?';
    $('scope-this').textContent = 'This event';
    $('scope-all').textContent = 'All events';
    openScopeDialog();
    return;
  }

  if (!await showConfirm(
    `Delete ${elTitle.value}?\n(${elStartDate.value}, ${elStartTime.value} — ${elEndDate.value === elStartDate.value ? '' : elEndDate.value + ', '}${elEndTime.value})`
  )) return;

  events = events.filter(ev => ev.id !== editingId);

  closeModal();
  renderCalendar();
  save();
  refreshNotifs(events);
}

// ============================================================
// SCOPE DIALOG HELPERS
// ============================================================
 
// Temporary holding area for the field values collected by handleModalSave() before the user has confirmed scope. Null when the action is a delete.
let _pendingSave = null;
 
function openScopeDialog() {
  elScopeOverlay.classList.add('open');
  elScopeOverlay.setAttribute('aria-hidden', 'false');
}
 
function closeScopeDialog() {
  elScopeOverlay.classList.remove('open');
  elScopeOverlay.setAttribute('aria-hidden', 'true');
}
 
/**
 * Called when the user picks a scope in the scope dialog.
 * @param {'this'|'all'} scope
 */
async function commitRecurrenceSave(scope) {
  closeScopeDialog();
 
  // --- delete ---
  if (_pendingSave === null) {
    if (scope === 'this') {
      // Mark this single occurrence as deleted in the master's exceptions map.
      const idx = events.findIndex(ev => ev.id === editingId);
      if (idx !== -1) {
        events[idx] = {
          ...events[idx],
          exceptions: {
            ...events[idx].exceptions,
            [editingOriginalDate]: { deleted: true }
          }
        };
      }
    } else {
      // Delete the entire series (master + all occurrences)
      if (!await showConfirm(`Delete all events in the series ${elTitle.value}?`)) return;
      events = events.filter(ev => ev.id !== editingId);
    }

    _pendingSave = null;
 
    closeModal();
    renderCalendar();
    save();
    refreshNotifs(events);
    return;
  }
 
  // --- save ---
  if (scope === 'this'){
    const idx = events.findIndex(ev => ev.id === editingId);
    if (idx !== -1) {
      // Write a sparse exception with the new values for this occurrence
      const master = events[idx];
      const exception = { ..._pendingSave };

      const originalOccurrenceStart = new Date(editingOriginalDate + 'T00:00:00');
      originalOccurrenceStart.setHours(master.start.getHours(), master.start.getMinutes(), 0, 0);

      if (Math.abs(exception.start - originalOccurrenceStart) > 365 * 24 * 3600 * 1000) {
        showError("Occurrences can't be moved more than a year away from the original date. You attempted to move it from " + formatDate(originalOccurrenceStart) + " to " + formatDate(exception.start) + ".");
        return;
      }
    }  
  }

  _commitRecurrenceSaveNow(_pendingSave, scope);
}
 
/**
 * Applies a validated set of field values to the events array.
 * @param {object} fields  - { title, start, end, description, color, rrule }
 * @param {'this'|'all'} scope
 */
function _commitRecurrenceSaveNow(fields, scope) {
  const { title, start, end, description, color, rrule, categories, allDay, timedStart, timedEnd } = fields;
 
  if (editingId) {
    const idx = events.findIndex(ev => ev.id === editingId);
 
    if (idx !== -1) {
      if (scope === 'this' && editingOriginalDate) {
        // Write a sparse exception
        // JSON serialization in X-EXCEPTIONS.
        const master = events[idx];
        const exception = {};
 
        if (title       !== master.title)       exception.title       = title;
        if (description !== master.description) exception.description = description;
        if (color       !== master.color)       exception.color       = color;
        if (categories  !==  (master.categories ?? null)) exception.categories = categories;
        if (allDay      !== !!master.allDay)    exception.allDay      = allDay;
 
        // Compare times by value, not reference
        const masterOccStart = (() => {
          const d = new Date(new Date(editingOriginalDate + 'T00:00:00'));
          d.setHours(master.start.getHours(), master.start.getMinutes(), 0, 0);
          return d;
        })();
        const masterDuration = (master.end ?? master.start) - master.start;
        const masterOccEnd   = new Date(masterOccStart.getTime() + masterDuration);
 
        if (start.getTime() !== masterOccStart.getTime()) exception.start = start;
        if (exception.start || end.getTime() !== masterOccEnd.getTime()) exception.end = end;
 
        events[idx] = {
          ...master,
          exceptions: {
            ...master.exceptions,
            [editingOriginalDate]: exception
          }
        };
      } else {
        // Update the master. 
        // Existing per-occurrence exceptions are preserved.
        events[idx] = { ...events[idx], title, start, end, description, color, categories, rrule, allDay, timedStart, timedEnd};
      }
    }
  } else {
    // Brand new event
    events.push(createEvent({ title, start, end, description, color, categories, rrule, allDay, timedStart, timedEnd }));
  }
 
  closeModal();
  renderCalendar();
  save();
  refreshNotifs(events);
}

// ============================================================
// STATUS BAR
// ============================================================

let _statusTimer = null;
let _statusIdle  = true;   // true while the bar only shows the idle "File: …" line

const BACKUP_FAILED_NOTE = 'Backup failed. Create one manually.';

function setStatus(message, type = '') {
  // Always cancel a pending auto-clear, or an earlier 'saved' timer could wipe
  // a newer message (e.g. 'Creating backup…') while it is still relevant.
  clearTimeout(_statusTimer);
  elStatus.textContent  = message;
  elStatus.title        = message;   // full text on hover when the bar truncates
  elStatus.className    = `status-bar ${type}`;

  _statusIdle = false;

  // Auto-clear 'saved' messages after 3s. 'warning' and 'error' stay put.
  if (type === 'saved') {
    _statusTimer = setTimeout(showIdleStatus, 3000);
  }
}

/**
 * The resting text of the status bar names the file the current view works
 * on: review.json in the review view, the .ics everywhere else.
 */
function idleStatusText() {
  if (currentView === 'review') {
    const name = hasReviewFile()
      ? getReviewLocation()?.split(/\/|%2F/).pop()
      : null;
    return name ? `File: ${name}` : 'No review file open.';
  }
  return hasFileOpen() ? `File: ${getFileName()}` : 'No file open.';
}

function showIdleStatus() {
  clearTimeout(_statusTimer);
  elStatus.textContent = idleStatusText();
  elStatus.className   = 'status-bar';
  elStatus.title       = '';
  _statusIdle = true;
}

/**
 * setStatus() for a message that follows a save. Appends what the backup
 * that ran before the save did, as separate segments:
 *   failure  -> "Backup failed (…). Create one manually."   ('warning')
 *   success  -> "Backups created (n)." / "Backups up to date."
 *   skipped  -> "Not backed up: name (reason), … Older backups kept."  ('warning')
 * 'warning' does not auto-clear, so a problem is not missed. An 'error'
 * from the save itself stays an 'error'.
 */
function setSaveStatus(message, type = 'saved') {
  const report = takeBackupReport();
  const notes  = [];
  let   level  = type;
  const warn   = () => { if (level === 'saved') level = 'warning'; };

  if (lastBackupFailed()) {
    const names = report?.failed ?? [];
    notes.push(names.length
      ? `Backup failed (${names.join(', ')}). Create one manually.`
      : BACKUP_FAILED_NOTE);
    warn();
  } else if (report) {
    const n = report.created.length;
    if (n) notes.push(`Backups created (${n} file${n === 1 ? '' : 's'}).`);
    else if (report.unchanged.length) notes.push('Backups up to date.');
  }

  if (report?.skipped.length) {
    const list = report.skipped.map(s => `${s.name} (${s.reason})`).join(', ');
    notes.push(`Not backed up: ${list}. Older backup${report.skipped.length === 1 ? '' : 's'} kept.`);
    warn();
  }

  setStatus([message, ...notes].join(' • '), level);
}

// ============================================================
// ERROR / CONFIRM DIALOGS
// ============================================================

function showError(message) {
  elErrorMessage.textContent = message;
  elErrorOverlay.classList.add('open');
  elErrorOverlay.setAttribute('aria-hidden', 'false');
  $('error-ok').focus();
}

function closeError() {
  elErrorOverlay.classList.remove('open');
  elErrorOverlay.setAttribute('aria-hidden', 'true');
}

// confirm dialog - returns Promise
let _resolveConfirm = null;

function showConfirm(message) {
  elConfirmMessage.textContent = message;
  elConfirmOverlay.classList.add('open');
  elConfirmOverlay.setAttribute('aria-hidden', 'false');
  $('confirm-ok').focus();
  return new Promise(resolve => { _resolveConfirm = resolve; });
}

function resolveConfirm(result) {
  elConfirmOverlay.classList.remove('open');
  elConfirmOverlay.setAttribute('aria-hidden', 'true');
  if (_resolveConfirm) {
    _resolveConfirm(result);
    _resolveConfirm = null;
  }
}

// ------------------------------------------------------------
// UTILITY
// ------------------------------------------------------------

// settings

function _updateSettingsPathDisplay(path) {
  _updatePathDisplay(elSettingsPathText, path);
}

/** Shows `text` in a .settings-path <p>, or hides it when text is falsy. */
function _updatePathDisplay(el, text) {
  if (!el) return;
  if (!text) {
    el.style.display = 'none';
    el.textContent   = '';
  } else {
    el.textContent   = text;
    el.style.display = '';
  }
}

// keep event duration when changing start time in the modal --

let _modalDuration  = null;
let _modalStartDate = null; // YYYY-MM-DD, used for whole-day shifts

function rememberDuration() {
  const start = combineDateAndTime(elStartDate.value, elStartTime.value);
  const end = combineDateAndTime(elEndDate.value, elEndTime.value);

  if (start && end) {
    _modalDuration = end - start;
  }

  _modalStartDate = elStartDate.value;
}

function shiftEndWithStart() {
  // All-day events must be shifted in whole days. Account for DST change.
  if (elAllDay.checked) {
    if (!elStartDate.value || !elEndDate.value) return;

    const oldStart = new Date(_modalStartDate + 'T00:00:00');
    const newStart = new Date(elStartDate.value + 'T00:00:00');
    const oldEnd   = new Date(elEndDate.value + 'T00:00:00');

    const span = dayDiff(oldStart, oldEnd);
    if (span >= 0) elEndDate.value = toDateInputValue(addDays(newStart, span));

    _modalStartDate = elStartDate.value;
    return;
  }

  if (!_modalDuration) return;

  const start = combineDateAndTime(elStartDate.value, elStartTime.value);
  if (!start) return;

  const newEnd = new Date(start.getTime() + _modalDuration);

  elEndDate.value = toDateInputValue(newEnd);
  elEndTime.value = toTimeInputValue(newEnd);
}

// formating --------------------------------------------------

/**
 * Formats a Date as a short time string, e.g. "9:30 AM".
 * Used inside week-view event chips.
 */
function formatTime(date) {
  if (!date) return '';
  return date.toLocaleTimeString('default', { hour: 'numeric', minute: '2-digit' });
}

function formatDate(date) {
  if (!date) return '';
  return date.toLocaleDateString('default', {
      weekday: 'short', year: 'numeric', month: 'long', day: 'numeric',
    }
  );
}

// UI utilities -----------------------------------------------

const offWhite = '#f2ece8'
const offBlack = '#1a1a1a'

function hexToRGBA(hex, alpha) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Multiplies two RGB colours together.
 * @param {hex} c1 
 * @param {*} c2 
 */
function multiplyHex(c1, c2) {
  if (typeof c2 === 'number' && c2 >= 0 && c2 <= 1) {
    const r = Math.round(parseInt(c1.slice(1,3),16) * c2);
    const g = Math.round(parseInt(c1.slice(3,5),16) * c2);
    const b = Math.round(parseInt(c1.slice(5,7),16) * c2);
    return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
  } else if (typeof c2 === 'string' && c2.startsWith('#')) {
    const r = Math.round(parseInt(c1.slice(1,3),16) * parseInt(c2.slice(1,3),16) / 255);
    const g = Math.round(parseInt(c1.slice(3,5),16) * parseInt(c2.slice(3,5),16) / 255);
    const b = Math.round(parseInt(c1.slice(5,7),16) * parseInt(c2.slice(5,7),16) / 255);
    return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
  } else {
    throw new Error('Invalid argument for multiplyHex');
  }
}

/**
 * Picks black or white text so it stays readable on top of an
 * arbitrary hex background colour 
 *
 * Uses the WCAG 2.1 relative luminance formula and picks whichever
 * of black/white gives the higher contrast ratio against `hex`.
 * Source: https://www.w3.org/TR/WCAG21/relative-luminance.html
 *
 * @param {string} hex - background colour
 * @returns {string} hex '#f2ece8' or '#1a1a1a'
 */
function getContrastTextColor(hex) {
  if (!hex) return offWhite;
 
  const toLinear = (channelHex) => {
    const c = parseInt(channelHex, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
 
  const r = toLinear(hex.slice(1, 3));
  const g = toLinear(hex.slice(3, 5));
  const b = toLinear(hex.slice(5, 7));
 
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
 
  // Contrast ratio formula: (L1 + 0.05) / (L2 + 0.05), lighter over darker.
  const contrastWithWhite = (1.0 + 0.05) / (luminance + 0.05);
  const contrastWithBlack = (luminance + 0.05) / (0.0 + 0.05);
 
  return contrastWithWhite >= contrastWithBlack ? offWhite : offBlack;
}


/**
 * Paints an event chip's background (and border, for "Dismissed")
 * and returns the text colour that should be used on top of it.
 * Shared by both the month-view chip and the week-view chip so the
 * two views can't drift out of sync.
 *
 * @param {HTMLElement} el - the chip element to style
 * @param {object} ev      - the event (needs .color, .category)
 * @returns {dict} color (hex)     - chip's background colour
 *                 textColor (hex) - text colour for this chip's title/time
 *                 dismissed (bool)- whether or not event is dismissed
 */
function getEventColorStyle(ev) {
  let color = ev.color || DEFAULT_EVENT_COLOR;
 
  if (ev.categories && CATEGORIES[ev.categories]) {
    const cat = CATEGORIES[ev.categories];
    if (cat.color) {color = cat.color;}
  }

  const dismissed = ev.categories === 'dismissed';

  const appBg = getComputedStyle(document.body).getPropertyValue('--color-bg').trim();

  const contrastBase = dismissed ? appBg : color;

  const textColor = getContrastTextColor(contrastBase);

  return {
    baseColor: color, 
    textColor,
    dismissed
  };

  /*if (ev.categories && !CATEGORIES[ev.categories]) {
    color = '#000'; // category error
  }*/
}

/**
 * Sets an event chip's background/border based on whether its end time
 * has passed. Shared by chip creation (renderWeekView) and the periodic
 * refreshTimeSensitiveUI() sweep, so the two can't drift out of sync.
 */
function applyChipTiming(chip, endTime, dismissed, baseColor) {
  const isPast = endTime < Date.now();

  let border = baseColor;
  let background = baseColor;

  if (isPast) {    
    background = multiplyHex(baseColor, 0.6);
    border = multiplyHex(baseColor, 0.6);

  } 

  if (dismissed) { 
    background = hexToRGBA(background, 0.4);
  } else {
    border = null;
  }

  chip.style.background = background;
  chip.style.border = border ? `2px solid ${border}` : '';

  // An all-day chip cut off at a week edge continues in the neighbouring
  // week: no border on that side, so both halves read as one chip across
  // the Sunday-Monday seam while navigating.
  if (border) {
    if (chip.classList.contains('clip-start')) chip.style.borderLeftWidth  = '0';
    if (chip.classList.contains('clip-end'))   chip.style.borderRightWidth = '0';
  }
}

// event tiling upon collision

function packColumns(events, endOf = (e) => (e.end ?? e.start)) {

  const sorted = [...events]
    .filter(ev => !ev.allDay)
    .sort((a,b) =>
      a.start - b.start || (endOf(b) - b.start) - (endOf(a) - a.start)
    );

  const columns = [];
  const positioned = [];

  for (const ev of sorted) {

    let colIndex = 0;

    while(true) {

      if(!columns[colIndex]) {
        columns[colIndex] = [];
      }

      const col = columns[colIndex];
      const last = col[col.length-1];

      if (!last || endOf(last) <= ev.start) {
        col.push(ev);
        positioned.push({event: ev, col: colIndex});
        break;
      }

      colIndex++;
    }

  }

  const colCount = columns.length;

  const items = positioned.map(r => ({
    event: r.event,
    col: r.col,
    span: spanForInterval(r.col, colCount, columns, r.event),
    cols: colCount,
  }));

  return { items, columns, colCount };
}

// Picks the *tightest* (latest-starting) valid host if several contain it.
function findOverlayHost(ev, candidates, headerClearanceHours) {
  let best = null, bestStart = 0, bestEnd = 24 * ONE_HOUR_MS;
  for (const host of candidates) {

    if (host === ev) continue;
    const hostStart = host.start.getTime();
    const hostEnd    = (host.end ?? host.start).getTime();
    const evEnd      = ev.end ?? ev.start;

    const startsInside = hostStart <= ev.start && ev.start < hostEnd;
    const clearsHeader = (ev.start - hostStart) >= headerClearanceHours * ONE_HOUR_MS;
    const hostIsLonger = (hostEnd - hostStart) > (evEnd - ev.start);

    if (!startsInside) continue;
    if (!clearsHeader) continue;
    if (hostStart > bestStart || (hostStart === bestStart && hostEnd < bestEnd)) {
      best = host; bestStart = hostStart; bestEnd = hostEnd;
    }

    /*if (clearsHeader && ev.start < hostEnd){//contained && clearsHeader && hostIsLonger) {
      if (!best || host.start > best.start) best = host;
    }*/
  }
  return best;
}

function layoutDayEvents(events) {
  const timed = events.filter(ev => !ev.allDay);
  const headerClearanceHours = OVERLAY_HEADER_PX / HOUR_H;

  const hostMap = new Map(); // guest -> host
  for (const ev of timed) {
    const host = findOverlayHost(ev, timed, headerClearanceHours);
    if (host) hostMap.set(ev, host);
  }

  const guestsByHost = new Map();
  for (const [guest, host] of hostMap) {
    if (!guestsByHost.has(host)) guestsByHost.set(host, []);
    guestsByHost.get(host).push(guest);
  }

  // A host's slot effectively lasts until the end of its latest (transitive) guest.
  const _effEndCache = new Map();
  function effectiveEndOf(ev) {
    if (_effEndCache.has(ev)) return _effEndCache.get(ev);
    let end = ev.end ?? ev.start;
    for (const g of (guestsByHost.get(ev) || [])) {
      const ge = effectiveEndOf(g);
      if (ge > end) end = ge;
    }
    _effEndCache.set(ev, end);
    return end;
  }

  const baseEvents = timed.filter(ev => !hostMap.has(ev));
  const { items: baseLayout, columns: baseColumns, colCount: baseColCount } = packColumns(baseEvents, effectiveEndOf);
  const baseEventSet = new Set(baseEvents);

  const boxByEvent = new Map();
  const results = [];

  for (const item of baseLayout) {
    const baseWidth = 100 / item.cols;
    const box = {
      leftPct: baseWidth * item.col,
      widthPct: baseWidth * item.span,
      col: item.col,
      z: 1,
    };
    boxByEvent.set(item.event, box);
    results.push({ event: item.event, leftPct: box.leftPct, widthPct: box.widthPct, z: box.z });
  }

  // Kahn's-algorithm-style worklist
  let pending = new Set(guestsByHost.keys());
  while (pending.size > 0) {
    let progressed = false;

    for (const host of pending) {
      if (!boxByEvent.has(host)) continue;

      const hostBox = boxByEvent.get(host);
      const guests  = guestsByHost.get(host);

      let availableWidthPct = hostBox.widthPct; // fallback: chained hosts keep old behavior

      if (baseEventSet.has(host)) {
        const groupStart = new Date(Math.min(...guests.map(g => g.start)));
        const groupEnd   = new Date(Math.max(...guests.map(g => (g.end ?? g.start))));
        const guestSpan  = spanForInterval(hostBox.col, baseColCount, baseColumns,
                                            { start: groupStart, end: groupEnd });
        availableWidthPct = (100 / baseColCount) * guestSpan;
      }

      const insetLeft  = hostBox.leftPct + hostBox.widthPct * (OVERLAY_INSET_PCT / 100);
      const insetWidth = availableWidthPct - hostBox.widthPct * (OVERLAY_INSET_PCT / 100);

      const guestLayout = packColumns(guests, effectiveEndOf).items;
      for (const g of guestLayout) {
        const gBaseWidth = insetWidth / g.cols;
        const box = {
          leftPct: insetLeft + gBaseWidth * g.col,
          widthPct: gBaseWidth * g.span,
          col: 0,
          z: hostBox.z + 1,
        };
        boxByEvent.set(g.event, box);
        results.push({ event: g.event, leftPct: box.leftPct, widthPct: box.widthPct, z: box.z });
      }

      pending.delete(host);
      progressed = true;
    }

    if (!progressed) break; // defensive: shouldn't happen (see note below), avoids an infinite loop
  }

  return results;
}

// number of columns that an interval can occupy to the right
function spanForInterval(colIndex, colCount, columns, interval, ignore=null) {
  let span = 1;
  for (let i = colIndex + 1; i < colCount; i++) {
    const conflict = columns[i].some(e =>
      (!ignore || !ignore.has(e)) &&
      !((e.end ?? e.start) <= interval.start ||
      e.start >= (interval.end ?? interval.start))
    );
    if (conflict) break;
    span++;
  }
  return span;
}

function weekRangeLabel(date) {
  const monday = startOfWeek(date);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);

  const fmt = { month: 'short', day: 'numeric' };
  return `${monday.toLocaleDateString('default', fmt)} - ${sunday.toLocaleDateString('default', fmt)}, ${sunday.getFullYear()}`;
}

// --- Header period title ------------------------------------
//
// Every view gets the same two-part title: a main part and a quieter
// secondary part on the same line ("January" + "2027", "Review" + "12 days").
// The full, unambiguous text goes to the tooltip and to screen readers.

function periodParts(view, date) {
  const loc = 'default';
  const monthLong  = d => d.toLocaleDateString(loc, { month: 'long' });
  const monthShort = d => d.toLocaleDateString(loc, { month: 'short' });

  if (view === 'month') {
    const full = date.toLocaleDateString(loc, { month: 'long', year: 'numeric' });
    return { main: monthLong(date), sub: String(date.getFullYear()), full };
  }

  if (view === 'week') {
    const monday = startOfWeek(date);
    const sunday = addDays(monday, 6);
    const sameMonth = monday.getMonth() === sunday.getMonth();
    const y1 = monday.getFullYear(), y2 = sunday.getFullYear();
    return {
      main: sameMonth ? monthLong(monday) : `${monthShort(monday)} – ${monthShort(sunday)}`,
      sub:  y1 === y2 ? String(y2) : `${y1} – ${String(y2).slice(-2)}`,
      full: weekRangeLabel(date),
    };
  }

  if (view === 'day') {
    const main = date.toLocaleDateString(loc, { weekday: 'long', month: 'long', day: 'numeric' });
    return { main, sub: String(date.getFullYear()), full: `${main}, ${date.getFullYear()}` };
  }

  // review
  const count = reviewCount();
  const sub = count > 0 ? `${count} day${count === 1 ? '' : 's'}` : '';
  return { main: 'Review', sub, full: count > 0 ? `Review, ${sub} recorded` : 'Review' };
}

/** Writes the header title for the current view and date. */
function updatePeriodLabel() {
  const { main, sub, full } = periodParts(currentView, currentDate);

  const mainEl = document.createElement('span');
  mainEl.className = 'period-main';
  mainEl.textContent = main;
  const parts = [mainEl];
  if (sub) {
    const subEl = document.createElement('span');
    subEl.className = 'period-sub';
    subEl.textContent = sub;
    parts.push(subEl);
  }
  elPeriod.replaceChildren(...parts);
  elPeriod.setAttribute('aria-label', full);

  // The title opens the jump-to-date picker, except in review (no paging)
  const canJump = currentView !== 'review';
  elPeriodBtn.disabled = !canJump;
  elPeriodBtn.title = canJump ? `${full} · Jump to a date` : full;
}

// --- Jump to date -------------------------------------------
//
// The period title opens the app's DayPicker (time-ui.js). In week view a
// pick means a week and jumps there with the usual one-week slide, however
// far away it is; month view starts at the months level, day view at days.

function openDateJump() {
  if (currentView === 'review') return;
  const select = currentView === 'week' ? 'week' : currentView === 'month' ? 'month' : 'day';
  headerPicker.open({ anchor: elPeriodBtn, value: currentDate, select, shown: currentDate });
}

function jumpToDate(date) {
  if (currentView === 'week') {
    if (slideToWeekOf(date)) return;  // one slide, however far
  }
  if (weekScrollEl) _savedScrollTop = weekScrollEl.scrollTop;
  currentDate = new Date(date);
  renderCalendar();
}

function formError(element) {
    element = visibleControlOf(element); // an upgraded date input shows its error on its button
    element.focus();
    element.style.borderColor = 'var(--color-danger)';
    element.style.color = 'var(--color-danger)';
    setTimeout(() => { element.style.borderColor = ''; }, 2000);
    setTimeout(() => { element.style.color = ''; }, 2000);
}

// --- Now indicator ------------------------------------------
//
// The line sits in today's column and slides with its week; the dot sits in
// the stationary gutter. Both share one opacity: how much of today's week is
// on screen. A drag sets it every frame, a slide fades it alongside the
// tracks (same duration and curve as .week-track.settling), so the
// indicator fades out when you leave the current week and in when you return.

let _nowOpacity = null; // what the indicator shows right now; null = nothing shown yet

/** Today's week relative to the current one, in weeks (0 = this week). */
function todayWeekOffset() {
  return dayDiff(startOfWeek(currentDate), startOfWeek(new Date())) / 7;
}

/** Share of today's week on screen when the tracks are shifted by `shift` weeks. */
function nowVisibility(shift = 0) {
  return Math.max(0, Math.min(1, 1 - Math.abs(shift - todayWeekOffset())));
}

function nowIndicatorEls() {
  return weekStrips?.frame.querySelectorAll('.week-now-indicator, .week-now-indicator-dot') ?? [];
}

/** animate: fade over the slide's duration instead of jumping (drags jump). */
function setNowOpacity(value, animate = false) {
  _nowOpacity = value;
  const fade = animate && !prefersReducedMotion();
  for (const el of nowIndicatorEls()) {
    el.classList.toggle('now-fading', fade);
    el.style.opacity = value;
  }
}

function updateNowIndicator() {
  // Only relevant in week
  if (currentView !== 'week' || !weekStrips?.frame.isConnected) return;

  const now = new Date();
  const topPx = (now.getHours() + now.getMinutes() / 60) * HOUR_H;
  const created = [];

  // Dot: always present in the stationary gutter; opacity decides if it shows.
  let dot = weekStrips.gutter.querySelector('.week-now-indicator-dot');
  if (!dot) {
    dot = document.createElement('div');
    dot.className = 'week-now-indicator-dot';
    weekStrips.gutter.appendChild(dot);
    created.push(dot);
  }
  dot.style.top = `${topPx}px`;

  // Line: in today's column, in whichever of the three weeks has it.
  const todayCol = weekStrips.body.querySelector('.week-day-col.today');
  let line = weekStrips.body.querySelector('.week-now-indicator');
  if (!todayCol) {
    line?.remove(); // today isn't in any built week
  } else {
    if (!line) {
      line = document.createElement('div');
      line.className = 'week-now-indicator';
      created.push(line);
    }
    if (line.parentNode !== todayCol) todayCol.appendChild(line); // e.g. after midnight
    line.style.top = `${topPx}px`;
  }

  // New elements join at the opacity the indicator has now.
  for (const el of created) el.style.opacity = _nowOpacity ?? 0;

  // While a slide or drag runs, the gesture owns the opacity.
  if (trackBusy) return;

  const target = nowVisibility(0);
  if (_nowOpacity === null) {
    setNowOpacity(target); // first week view: just show it
  } else if (target !== _nowOpacity) {
    // e.g. "Today" from another week, or midnight into a new week: fade.
    // Resolve the starting opacity of fresh elements first, or there is
    // nothing to transition from.
    for (const el of created) getComputedStyle(el).opacity;
    setNowOpacity(target, true);
  }
}

/**
 * Animates a cancelled drag's chip back to its pre-drag position, size and column.
 */
function returnChipToOrigin(drag) {
  const { chip, origCol, origTop, origLeft, origWidth, origHeight } = drag;

  const beforeRect = chip.getBoundingClientRect();

  if (chip.parentNode !== origCol) origCol.appendChild(chip);

  const parentRect = origCol.getBoundingClientRect();

  chip.style.transition = 'none';
  chip.style.top    = `${beforeRect.top  - parentRect.top}px`;
  chip.style.left   = `${beforeRect.left - parentRect.left}px`;
  chip.style.right  = '';
  chip.style.width  = `${beforeRect.width}px`;
  chip.style.height = `${beforeRect.height}px`;

  void chip.offsetHeight; // force layout: commit change before animation.

  chip.classList.add('returning');
  chip.style.transition = '';

  requestAnimationFrame(() => {
    chip.style.top    = origTop;
    chip.style.left   = origLeft;
    chip.style.width  = origWidth;
    chip.style.height = origHeight;
  });

  let cleanedUp = false;
  const finish = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearTimeout(fallback);
    chip.removeEventListener('transitionend', done);
    chip.classList.remove('returning', 'dragging', 'will-cancel');
  };

  function done(ev) {
    if (ev.propertyName !== 'top') return; // four properties animate together; fire once
    finish();
  }

  const fallback = setTimeout(finish, 400); // > the 260ms .returning transition

  chip.addEventListener('transitionend', done);
}

/**
 * smoothly animates every .week-event chip whose position or size changed
 */
function flipRerender(applyChanges) {
  const before = new Map();
  document.querySelectorAll('.week-event[data-flip-key]').forEach(chip => {
    const key = chip.dataset.flipKey;
    if (!before.has(key)) before.set(key, []);
    before.get(key).push(chip.getBoundingClientRect());
  });
 
  applyChanges();

  const segmentSeen = new Map();
 
  document.querySelectorAll('.week-event[data-flip-key]').forEach(chip => {
    const key = chip.dataset.flipKey;
    const segment = segmentSeen.get(key) ?? 0;
    segmentSeen.set(key, segment + 1);

    const oldRect = before.get(key)?.[segment];
    if (!oldRect) return; // a genuinely new chip - nothing to animate from
 
    const newRect = chip.getBoundingClientRect();
    const dx = oldRect.left - newRect.left;
    const dy = oldRect.top  - newRect.top;
    const sx = oldRect.width  / newRect.width;
    const sy = oldRect.height / newRect.height;
 
    const unchanged = Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5
                    && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01;
    if (unchanged) return;
 
    chip.style.transformOrigin = 'top left';
    chip.style.transition = 'none';
    chip.style.transform  = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
 
    void chip.offsetHeight; // force layout: commit the instant "invert" above...
 
    chip.classList.add('flip-transition'); // ...before letting this transition it away.
    chip.style.transition = '';
    requestAnimationFrame(() => { chip.style.transform = ''; });
 
    chip.addEventListener('transitionend', function done(e) {
      if (e.propertyName !== 'transform') return;
      chip.removeEventListener('transitionend', done);
      chip.classList.remove('flip-transition');
      chip.style.transformOrigin = '';
    });
  });
}

const ALLDAY_FLIP_MS       = 260;       // ms
const ALLDAY_FLIP_MAX_STEP = 1000 / 30; // ms of animation time one frame may advance
const allDayFlipEase       = cubicBezier(.2, .8, .2, 1); // same curve as the week slide

const _reducedMotionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
const prefersReducedMotion = () => _reducedMotionMQ.matches;

/** CSS-style cubic-bezier(x1, y1, x2, y2) timing function. */
function cubicBezier(x1, y1, x2, y2) {
  const coord = (t, p1, p2) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
  return x => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 20; i++) {  // x(t) is monotonic: bisect for t
      t = (lo + hi) / 2;
      coord(t, x1, x2) < x ? (lo = t) : (hi = t);
    }
    return coord(t, y1, y2);
  };
}
 
/**
 * Animates the all-day band of `row` from `fromHeightPx` to its own height.
 *
 * The hours below keep their distance to the header: every frame, the time
 * grid scrolls by exactly as much as the band changed. When the band shrinks
 * by more than the grid is scrolled, the browser clamps scrollTop at 0 and
 * the band pulls the grid up with it for the rest of the way. If the user
 * scrolls during the FLIP, their scrolling is kept.
 *
 * Each frame changes one height and one scroll offset, the weeks inside the
 * tracks are layout-contained, and the grid's content doesn't move on
 * screen, so frames stay cheap. A slow frame advances the animation by at most
 * ALLDAY_FLIP_MAX_STEP, so a hiccup delays the FLIP instead of skipping it.
 *
 * @returns {Promise<void>} settles when the FLIP ends or is cancelled
 */
function flipAllDayHeight(row, fromHeightPx) {
  cancelAllDayFlip(row);
  const scroll = row.nextElementSibling; // .week-scroll
  const from   = parseFloat(fromHeightPx);
  const to     = parseFloat(row.dataset.naturalHeight);
 
  let base = scroll.scrollTop; // scroll position belonging to band height `from`
  let last = base;             // scrollTop as last read back after our write
  const apply = (h) => {
    const cur = scroll.scrollTop;
    if (cur !== last) base += cur - last; // user scrolled in between: keep it
    row.style.height = `${h}px`;
    scroll.scrollTop = base + (h - from);  // < 0 clamps to 0: the band pulls the grid up
    last = scroll.scrollTop;
  };
 
  if (from === to) {
    row.style.height = row.dataset.naturalHeight;
    return Promise.resolve();
  }
  if (prefersReducedMotion()) {
    apply(to);
    return Promise.resolve();
  }
 
  row.style.height = `${from}px`;
 
  return new Promise(resolve => {
    const flip = { raf: 0, resolve };
    row._alldayFlip = flip;
 
    let elapsed = 0, prev = null;
    const step = (now) => {
      elapsed += prev === null ? 0 : Math.min(now - prev, ALLDAY_FLIP_MAX_STEP);
      prev = now;
      const p = Math.min(1, elapsed / ALLDAY_FLIP_MS);
      // Whole device pixels: scrollTop snaps to them, so a fractional band
      // height would make the hours wobble by half a pixel against the header.
      const dpr = window.devicePixelRatio || 1;
      apply(Math.round((from + (to - from) * allDayFlipEase(p)) * dpr) / dpr);
      if (p < 1) flip.raf = requestAnimationFrame(step);
      else cancelAllDayFlip(row); // done; settles the promise
    };
    flip.raf = requestAnimationFrame(step);
  });
}
 
/** Stops a running all-day FLIP; the band keeps its current height. */
function cancelAllDayFlip(row) {
  const flip = row._alldayFlip;
  if (!flip) return;
  row._alldayFlip = null;
  cancelAnimationFrame(flip.raf);
  flip.resolve();
}
 
/**
 * periodic sweep to refresh styling
 */
function refreshTimeSensitiveUI() {
  if (currentView !== 'week' && currentView !== 'day') return;
 
  const todayKey = toDateInputValue(new Date());
 
  document
    .querySelectorAll('.week-day-col[data-date], .week-day-header[data-date]')
    .forEach(el => el.classList.toggle('today', el.dataset.date === todayKey));
 
  document.querySelectorAll('.week-event[data-end-time], .allday-chip[data-end-time]').forEach(chip => {
    applyChipTiming(
      chip,
      Number(chip.dataset.endTime),
      chip.dataset.dismissed === '1',
      chip.dataset.baseColor
    );
  });
 
  updateNowIndicator(); // now finds the freshly-retagged '.today' column
}