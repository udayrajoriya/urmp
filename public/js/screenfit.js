// Screen-fit: lets you shrink/pan the video within the fullscreen frame so it
// stops spilling off a physical screen when the display device (projector /
// Android TV) has no digital zoom of its own. Settings persist per-browser.
const ScreenFit = (() => {
  const STORAGE_KEY = 'mediaPlayer.screenFit.v1';
  const SCALE_MIN = 0.5;
  const SCALE_MAX = 1.5;
  const SCALE_STEP = 0.02;
  const PAN_STEP = 1; // percent of video's own box per press
  const PAN_LIMIT = 40; // percent

  const videoEl = document.getElementById('video');
  const panelEl = document.getElementById('fit-panel');
  const readoutEl = document.getElementById('fit-readout');

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { scale: 1, x: 0, y: 0 };
      const parsed = JSON.parse(raw);
      return {
        scale: clamp(Number(parsed.scale) || 1, SCALE_MIN, SCALE_MAX),
        x: clamp(Number(parsed.x) || 0, -PAN_LIMIT, PAN_LIMIT),
        y: clamp(Number(parsed.y) || 0, -PAN_LIMIT, PAN_LIMIT),
      };
    } catch {
      return { scale: 1, x: 0, y: 0 };
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function apply() {
    videoEl.style.transform = `translate(${state.x}%, ${state.y}%) scale(${state.scale})`;
    if (readoutEl) readoutEl.textContent = `${Math.round(state.scale * 100)}%`;
  }

  function zoom(delta) {
    state.scale = clamp(+(state.scale + delta).toFixed(3), SCALE_MIN, SCALE_MAX);
    apply();
    saveState();
  }

  function pan(dx, dy) {
    state.x = clamp(+(state.x + dx).toFixed(2), -PAN_LIMIT, PAN_LIMIT);
    state.y = clamp(+(state.y + dy).toFixed(2), -PAN_LIMIT, PAN_LIMIT);
    apply();
    saveState();
  }

  function reset() {
    state = { scale: 1, x: 0, y: 0 };
    apply();
    saveState();
  }

  function open() {
    panelEl.hidden = false;
    document.getElementById('fit-zoom-out').focus();
  }

  function close() {
    panelEl.hidden = true;
  }

  function isOpen() {
    return !panelEl.hidden;
  }

  function wireButtons() {
    document.getElementById('fit-zoom-out').addEventListener('click', () => zoom(-SCALE_STEP));
    document.getElementById('fit-zoom-in').addEventListener('click', () => zoom(SCALE_STEP));
    document.getElementById('fit-up').addEventListener('click', () => pan(0, -PAN_STEP));
    document.getElementById('fit-down').addEventListener('click', () => pan(0, PAN_STEP));
    document.getElementById('fit-left').addEventListener('click', () => pan(-PAN_STEP, 0));
    document.getElementById('fit-right').addEventListener('click', () => pan(PAN_STEP, 0));
    document.getElementById('fit-reset').addEventListener('click', reset);
    document.getElementById('fit-done').addEventListener('click', close);

    // Desktop convenience: arrow keys / +- work while the panel has focus.
    panelEl.addEventListener('keydown', (e) => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'BUTTON') return; // let button focus + Enter behave natively
      switch (e.key) {
        case 'ArrowUp': pan(0, -PAN_STEP); e.preventDefault(); break;
        case 'ArrowDown': pan(0, PAN_STEP); e.preventDefault(); break;
        case 'ArrowLeft': pan(-PAN_STEP, 0); e.preventDefault(); break;
        case 'ArrowRight': pan(PAN_STEP, 0); e.preventDefault(); break;
        case '+': case '=': zoom(SCALE_STEP); e.preventDefault(); break;
        case '-': zoom(-SCALE_STEP); e.preventDefault(); break;
      }
    });
  }

  function init() {
    apply();
    wireButtons();
  }

  return { init, open, close, isOpen, zoom, pan, reset, SCALE_STEP, PAN_STEP };
})();
