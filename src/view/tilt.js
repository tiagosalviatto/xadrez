// tilt.js — gyroscope parallax for the 3D view (ES module, no three.js).
// Copied from spikes/3d/tilt.js (validated on the Poco X8 Pro and iPhone 16)
// with the final F0 defaults, plus setPaused() for view3d.setVisible().
//
// Turns deviceorientation (beta/gamma) into a small camera orbit (yaw/pitch,
// in degrees) around the board centre. The caller owns the camera; this
// module only reports angles through onChange(yawDeg, pitchDeg).
//
// Rules (docs/plano.md, docs/RESULTADOS-F0.md):
// - enable() MUST be called synchronously inside a click handler: on iOS
//   (and newer Chrome Android) requestPermission() needs transient user
//   activation, so nothing async may run before the call.
// - Call requestPermission() whenever it exists; never sniff the platform.
// - Neutral pose = first valid reading after enabling (or after recalibrate()).
// - Low-pass filter per event (alpha 0.12), 0.3 deg dead zone between emitted
//   values (keeps the on-demand renderer asleep when the phone is still).
// - "Board resting on the table": raising the phone (top toward the face)
//   LOWERS the camera (pitchSign -1), gain 0.8, max 20 deg; sideways tilt
//   orbits the board (yawSign -1), gain 0.4, max 8 deg.
// - Frozen while a finger is on the screen, so a tap never changes square.
// - Paused (listener removed, permission kept) while the view is invisible.
// - Reduced motion (F4b): while it is in force (the system's
//   prefers-reduced-motion, live, or the app's MOVIMENTO REDUZIDO through
//   setReduced(), which view3d.setReducedMotion feeds) the parallax is OFF:
//   listener removed, camera back to neutral, nothing rendered. The user's
//   choice (listening) and the permission are kept, so it comes back by
//   itself, with a fresh neutral pose, when reduced motion ends.
//   getState().blocked = 'reduced' (null otherwise) says why.

const ALPHA = 0.12;          // low-pass factor per sensor event
const DEAD_ZONE_DEG = 0.3;   // min change in orbit before waking the renderer
export const TILT_DEFAULTS = Object.freeze({
  pitchGain: 0.8, pitchSign: -1, maxPitch: 20,
  yawGain: 0.4, yawSign: -1, maxYaw: 8,
});
const NO_SENSOR_MS = 2000;   // no valid event in this window => "sem sensor"

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createTilt({ onChange, onStatus } = {}) {
  const reducedMq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedExt = null;       // setReduced(): true / false wins, null = follow reducedMq
  let blocked = null;          // 'reduced' while the parallax is held off
  const hasApi = typeof DeviceOrientationEvent !== 'undefined';
  const hasPermissionApi = hasApi && typeof DeviceOrientationEvent.requestPermission === 'function';

  let status = 'desligado';
  let permission = hasPermissionApi ? 'não pedida' : 'sem requestPermission';
  let listening = false;       // the user turned the effect on (and permission is ok)
  let attached = false;        // the deviceorientation listener is installed
  let paused = false;
  let frozen = false;
  let neutral = null;          // {x, y} in device degrees
  let filt = null;             // low-passed {x, y}
  let emitted = { yaw: 0, pitch: 0 };
  let eventCount = 0;
  let validCount = 0;
  let noSensorTimer = 0;
  let tuning = { ...TILT_DEFAULTS };

  function setStatus(s) {
    status = s;
    if (onStatus) onStatus(getState());
  }

  function reducedNow() {
    return reducedExt !== null ? reducedExt : !!(reducedMq && reducedMq.matches);
  }

  // Camera back to neutral, once (no frame if it already is).
  function toNeutral() {
    if (emitted.yaw === 0 && emitted.pitch === 0) return;
    emitted = { yaw: 0, pitch: 0 };
    if (onChange) onChange(0, 0);
  }

  // Screen-relative axes: x = left/right tilt, y = forward/back tilt.
  function readAxes(e) {
    const angle = (screen.orientation && typeof screen.orientation.angle === 'number')
      ? screen.orientation.angle
      : (typeof window.orientation === 'number' ? window.orientation : 0);
    const b = e.beta, g = e.gamma;
    switch ((angle + 360) % 360) {
      case 90: return { x: b, y: -g };
      case 270: return { x: -b, y: g };
      case 180: return { x: -g, y: -b };
      default: return { x: g, y: b };
    }
  }

  function compute() {
    const tu = tuning;
    return {
      yaw: clamp((filt.x - neutral.x) * tu.yawGain * tu.yawSign, -tu.maxYaw, tu.maxYaw),
      pitch: clamp((filt.y - neutral.y) * tu.pitchGain * tu.pitchSign, -tu.maxPitch, tu.maxPitch),
    };
  }

  function onOrientation(e) {
    eventCount++;
    if (e.beta == null || e.gamma == null) return;   // desktop Chrome sends one null event
    validCount++;
    if (document.hidden || paused || blocked) return;
    if (status === 'sem sensor' || status === 'aguardando sensor') setStatus('ativo');
    const raw = readAxes(e);
    if (neutral === null) {
      neutral = { x: raw.x, y: raw.y };
      filt = { x: raw.x, y: raw.y };
    }
    if (frozen) return;   // keep filter state; resume smoothly after release
    filt.x += (raw.x - filt.x) * ALPHA;
    filt.y += (raw.y - filt.y) * ALPHA;
    const { yaw, pitch } = compute();
    if (Math.abs(yaw - emitted.yaw) < DEAD_ZONE_DEG && Math.abs(pitch - emitted.pitch) < DEAD_ZONE_DEG) return;
    emitted = { yaw, pitch };
    if (onChange) onChange(yaw, pitch);
  }

  function attach() {
    if (attached || blocked) return;
    attached = true;
    window.addEventListener('deviceorientation', onOrientation);
  }

  function detach() {
    if (!attached) return;
    attached = false;
    window.removeEventListener('deviceorientation', onOrientation);
  }

  function start() {
    if (listening) return;
    listening = true;
    resume();
  }

  // Listening again from scratch: fresh neutral pose, "sem sensor" watch.
  function resume() {
    neutral = null;
    filt = null;
    validCount = 0;
    clearTimeout(noSensorTimer);
    if (blocked) { setStatus('movimento reduzido'); return; }
    if (!paused) attach();
    setStatus('aguardando sensor');
    noSensorTimer = setTimeout(() => {
      if (listening && validCount === 0 && !paused && !blocked) setStatus('sem sensor');
    }, NO_SENSOR_MS);
  }

  // Applies the effective reduced-motion state (called on every change).
  function applyReduced() {
    const want = reducedNow() ? 'reduced' : null;
    if (want === blocked) return;
    blocked = want;
    if (blocked) {
      detach();
      clearTimeout(noSensorTimer);
      toNeutral();
      if (listening) setStatus('movimento reduzido');
      else if (onStatus) onStatus(getState());
    } else if (listening) {
      resume();
    } else if (onStatus) {
      onStatus(getState());
    }
  }

  // true / false = the app's decision (view3d passes its effective
  // reduced-motion state); null = follow the system setting, live.
  function setReduced(v) {
    reducedExt = v === null || v === undefined ? null : !!v;
    applyReduced();
    return blocked;
  }

  if (reducedMq) {
    const onMq = () => { if (reducedExt === null) applyReduced(); };
    if (typeof reducedMq.addEventListener === 'function') reducedMq.addEventListener('change', onMq);
    else if (typeof reducedMq.addListener === 'function') reducedMq.addListener(onMq);
  }

  // Must run synchronously inside a click handler (see header).
  function enable() {
    if (!hasApi) { setStatus('sem API'); return; }
    if (listening) return;
    if (status === 'pedindo permissão') return;   // a second tap while the prompt is open
    if (hasPermissionApi) {
      let p;
      try {
        p = DeviceOrientationEvent.requestPermission();   // no await before this line
      } catch (err) {
        permission = 'erro: ' + (err && err.name || err);
        setStatus('erro na permissão');
        return;
      }
      permission = 'pedindo…';
      setStatus('pedindo permissão');
      Promise.resolve(p).then((res) => {
        permission = String(res);
        if (res === 'granted') start();
        else setStatus('negado');
      }, (err) => {
        permission = 'erro: ' + (err && (err.name || err.message) || err);
        setStatus('erro na permissão');
      });
    } else {
      start();
    }
  }

  function disable() {
    detach();
    listening = false;
    clearTimeout(noSensorTimer);
    emitted = { yaw: 0, pitch: 0 };
    if (onChange) onChange(0, 0);
    if (status !== 'desligado') setStatus('desligado');
  }

  // New neutral = next valid reading; camera goes back to centre now.
  function recalibrate() {
    neutral = null;
    filt = null;
    if (blocked) { toNeutral(); return; }
    emitted = { yaw: 0, pitch: 0 };
    if (onChange) onChange(0, 0);
  }

  function setFrozen(v) {
    frozen = !!v;
  }

  // Invisible view: stop listening without losing the permission (adding the
  // listener again later needs no user gesture). The neutral pose is kept.
  function setPaused(v) {
    paused = !!v;
    if (paused) detach();
    else if (listening && !blocked) attach();
  }

  function getState() {
    return {
      status, permission, listening, hasApi, hasPermissionApi,
      reducedMotion: !!blocked,   // reduced motion in force (system or app)
      blocked,                    // 'reduced' = parallax held off by reduced motion; null = not blocked
      active: listening && attached && !paused && !blocked,
      paused, frozen, eventCount, validCount,
      yaw: emitted.yaw, pitch: emitted.pitch,
    };
  }

  // Change gains/signs live. Re-emits from the current filter.
  function setTuning(partial) {
    tuning = { ...tuning, ...partial };
    if (filt && neutral && !blocked) {
      emitted = compute();
      if (onChange) onChange(emitted.yaw, emitted.pitch);
    }
  }

  function getTuning() { return { ...tuning }; }

  applyReduced();   // the system setting at creation (no camera change: nothing emitted yet)

  return { enable, disable, recalibrate, setFrozen, setPaused, setReduced, getState, setTuning, getTuning };
}
