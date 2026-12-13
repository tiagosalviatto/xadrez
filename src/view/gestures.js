// gestures.js — pointers on the board canvas (ES module, no three.js). F1b.
//
// ONE finger = pieces only (tap-tap). TWO fingers = the camera, Google Maps
// style, every component at the same time once it passes its dead zone:
//   pinch                 -> zoom toward the point between the fingers
//   twist                 -> azimuth (turn the board)
//   drag up/down          -> elevation (tilt)
//   drag sideways         -> azimuth (orbit)
//   double tap, 2 fingers -> reset to the current preset
// Rules (Tiago, F1b):
// - The 2nd finger CANCELS the 1st finger's tap: it never becomes a move.
// - After a 2-finger gesture, 1-finger taps are ignored for IGNORE_MS
//   (the finger that leaves last), and any finger that was down during the
//   gesture never taps.
// - Dead zones per component (no tilting by accident while pinching).
// PC (bench): SHIFT + drag = 2-finger drag (tilt / orbit); mouse wheel = zoom
// at the cursor. A plain click is a tap.
//
// Callbacks (all optional):
//   onTap(clientX, clientY, pointerType)
//   onGestureStart()
//   onGesture({dAz, dElev, zoom, cx, cy})   increments; zoom = factor; c = client px
//   onGestureEnd()
//   onDoubleTap2()
//   onWheel(factor, clientX, clientY)

export const GESTURE = Object.freeze({
  TAP_SLOP_PX: 14,        // a pointer that moved more than this is not a tap
  IGNORE_MS: 250,         // taps ignored after a 2-finger gesture
  DEAD_PX: 6,             // centroid drag dead zone (each axis)
  DEAD_DEG: 3,            // twist dead zone
  DEAD_SCALE: 0.04,       // pinch dead zone (4%)
  AZ_PER_PX: 0.35,        // sideways drag: degrees of azimuth per px
  ELEV_PER_PX: 0.25,      // vertical drag: degrees of elevation per px
  DOUBLE_MS: 400,         // two 2-finger taps within this = double tap
  TAP2_MS: 300,           // a 2-finger contact shorter than this, with no component active, is a 2-finger tap
  WHEEL_K: 0.0015,        // zoom factor per wheel delta unit: exp(-deltaY * K)
});

const R2D = 180 / Math.PI;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export function createGestures(canvas, cb = {}) {
  const pointers = new Map();     // id -> {x, y, x0, y0, t0, type, tap, consumed}
  let gesture = null;             // 2-finger (or SHIFT-drag) state
  let ignoreUntil = 0;
  let lastTap2 = 0;
  let rafId = 0;                  // pending batched 2-finger update
  const listeners = [];
  const call = (name, ...args) => {
    const fn = cb[name];
    if (typeof fn !== 'function') return;
    try { fn(...args); } catch (err) { console.error('[view3d] gesto ' + name + ':', err); }
  };

  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    listeners.push([target, type, fn, opts]);
  }

  const now = () => performance.now();

  // ---------------------------------------------------------------- 2 fingers

  function twoPointers() {
    const list = Array.from(pointers.values()).filter((p) => !p.mouse);
    return list.length >= 2 ? [list[0], list[1]] : null;
  }

  function measure(a, b) {
    return {
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      dist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      ang: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }

  function startTwo() {
    const pair = twoPointers();
    if (!pair) return;
    for (const p of pointers.values()) { p.tap = false; p.consumed = true; }
    const m = measure(pair[0], pair[1]);
    gesture = {
      kind: 'two', ids: [pair[0].id, pair[1].id], t0: now(),
      start: m, last: m,
      on: { x: false, y: false, rot: false, scale: false },
      any: false,
    };
    call('onGestureStart');
  }

  function moveTwo() {
    const a = pointers.get(gesture.ids[0]), b = pointers.get(gesture.ids[1]);
    if (!a || !b) return;
    const m = measure(a, b);
    const s = gesture.start, l = gesture.last, on = gesture.on;
    // Unlock each component once it passes its dead zone; from then on it
    // follows the increments (no jump by the dead zone itself).
    if (!on.x && Math.abs(m.cx - s.cx) > GESTURE.DEAD_PX) { on.x = true; l.cx = m.cx; }
    if (!on.y && Math.abs(m.cy - s.cy) > GESTURE.DEAD_PX) { on.y = true; l.cy = m.cy; }
    if (!on.rot && Math.abs(angleDiff(m.ang, s.ang)) * R2D > GESTURE.DEAD_DEG) { on.rot = true; l.ang = m.ang; }
    if (!on.scale && Math.abs(m.dist / s.dist - 1) > GESTURE.DEAD_SCALE) { on.scale = true; l.dist = m.dist; }
    const inc = {
      // Fingers twisting clockwise turn the board clockwise; dragging the
      // near side to the right turns it counter-clockwise (a turntable).
      dAz: (on.rot ? angleDiff(m.ang, l.ang) * R2D : 0) - (on.x ? (m.cx - l.cx) * GESTURE.AZ_PER_PX : 0),
      // Dragging up tilts toward the horizon (lower elevation), like Maps.
      dElev: on.y ? (m.cy - l.cy) * GESTURE.ELEV_PER_PX : 0,
      zoom: on.scale ? m.dist / l.dist : 1,
      cx: m.cx, cy: m.cy,
    };
    gesture.last = {
      cx: on.x ? m.cx : l.cx, cy: on.y ? m.cy : l.cy,
      ang: on.rot ? m.ang : l.ang, dist: on.scale ? m.dist : l.dist,
    };
    if (on.x || on.y || on.rot || on.scale) gesture.any = true;
    if (inc.dAz || inc.dElev || inc.zoom !== 1) call('onGesture', inc);
  }

  // Browsers dispatch one pointermove PER FINGER: between the two events the
  // pair is half old, half new, and a fast drag looks like a pinch (the
  // distance jumps). So the 2-finger update runs once per frame, after both
  // fingers of that frame have moved.
  function scheduleTwo() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (gesture && gesture.kind === 'two') moveTwo();
    });
  }
  function flushTwo() {
    if (!rafId) return;
    cancelAnimationFrame(rafId);
    rafId = 0;
    if (gesture && gesture.kind === 'two') moveTwo();
  }

  function endGesture() {
    if (!gesture) return;
    if (gesture.kind === 'two') flushTwo();
    const g = gesture;
    gesture = null;
    ignoreUntil = now() + GESTURE.IGNORE_MS;
    if (g.kind === 'two' && !g.any && now() - g.t0 < GESTURE.TAP2_MS) {
      const t = now();
      if (t - lastTap2 < GESTURE.DOUBLE_MS) { lastTap2 = 0; call('onGestureEnd'); call('onDoubleTap2'); return; }
      lastTap2 = t;
    }
    call('onGestureEnd');
  }

  // ---------------------------------------------------------------- mouse SHIFT-drag

  function moveMouseDrag(p) {
    const dx = p.x - gesture.lx, dy = p.y - gesture.ly;
    gesture.lx = p.x; gesture.ly = p.y;
    if (dx || dy) {
      gesture.any = true;
      call('onGesture', { dAz: -dx * GESTURE.AZ_PER_PX, dElev: dy * GESTURE.ELEV_PER_PX, zoom: 1, cx: p.x, cy: p.y });
    }
  }

  // ---------------------------------------------------------------- events

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = {
      id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: now(),
      mouse: e.pointerType === 'mouse', tap: true, consumed: !!gesture,
    };
    if (p.consumed) p.tap = false;
    pointers.set(e.pointerId, p);
    if (p.mouse) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not capturable: fine */ }
      if (e.shiftKey && !gesture) {
        p.tap = false;
        gesture = { kind: 'mouse', id: e.pointerId, lx: e.clientX, ly: e.clientY, any: false, t0: now() };
        call('onGestureStart');
      }
      return;
    }
    if (!gesture && twoPointers()) startTwo();
  }

  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (p.tap && Math.hypot(p.x - p.x0, p.y - p.y0) > GESTURE.TAP_SLOP_PX) p.tap = false;
    if (!gesture) return;
    if (gesture.kind === 'two' && gesture.ids.includes(p.id)) scheduleTwo();
    else if (gesture.kind === 'mouse' && gesture.id === p.id) moveMouseDrag(p);
  }

  function onUp(e, cancelled) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (gesture) {
      const mine = gesture.kind === 'two' ? gesture.ids.includes(p.id) : gesture.id === p.id;
      if (mine) endGesture();   // flushes the last positions while both fingers are known
      pointers.delete(e.pointerId);
      return;
    }
    pointers.delete(e.pointerId);
    // A finger that was part of a 2-finger gesture lifting LAST restarts the
    // ignore window: the 250 ms count from the last finger up, not from the
    // moment the gesture ended (first finger up).
    if (p.consumed && !p.mouse) ignoreUntil = Math.max(ignoreUntil, now() + GESTURE.IGNORE_MS);
    if (cancelled || !p.tap || p.consumed) return;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > GESTURE.TAP_SLOP_PX) return;
    if (now() < ignoreUntil) return;
    call('onTap', p.x, p.y, e.pointerType);
  }

  function onWheel(e) {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16;        // lines
    else if (e.deltaMode === 2) dy *= 400;  // pages
    dy = Math.max(-300, Math.min(300, dy));
    call('onWheel', Math.exp(-dy * GESTURE.WHEEL_K), e.clientX, e.clientY);
  }

  // Safari: keep its own pinch-zoom and scroll off the board (touch-action
  // none should do it; these are belt and braces for older iOS).
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };

  on(canvas, 'pointerdown', onDown);
  on(canvas, 'pointermove', onMove);
  on(canvas, 'pointerup', (e) => onUp(e, false));
  on(canvas, 'pointercancel', (e) => onUp(e, true));
  on(canvas, 'lostpointercapture', (e) => { if (pointers.has(e.pointerId) && pointers.get(e.pointerId).mouse) onUp(e, true); });
  on(canvas, 'wheel', onWheel, { passive: false });
  on(canvas, 'touchmove', stop, { passive: false });
  on(canvas, 'gesturestart', stop, { passive: false });
  on(canvas, 'gesturechange', stop, { passive: false });
  on(canvas, 'contextmenu', stop);

  // Hidden tab / lost pointerup: forget everything (a gesture never sticks).
  function reset() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    const had = !!gesture;
    pointers.clear();
    gesture = null;
    if (had) { ignoreUntil = now() + GESTURE.IGNORE_MS; call('onGestureEnd'); }
  }

  function dispose() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
    listeners.length = 0;
    pointers.clear();
    gesture = null;
  }

  return {
    reset, dispose,
    isGesturing: () => !!gesture,
    pointerCount: () => pointers.size,
  };
}
