// tilt.js — gyroscope parallax for the 3D spike (ES module, no three.js).
//
// Turns deviceorientation (beta/gamma) into a small camera orbit (yaw/pitch,
// in degrees) around the board centre. The caller owns the camera; this
// module only reports angles through onChange(yawDeg, pitchDeg).
//
// Rules (docs/plano.md, docs/pesquisa.md "Receita do parallax"):
// - enable() MUST be called synchronously inside a click handler: on iOS
//   (and newer Chrome Android) requestPermission() needs transient user
//   activation, so nothing async may run before the call.
// - Call requestPermission() whenever it exists; never sniff the platform.
// - Neutral pose = first valid reading after enabling (or after recalibrate()).
// - Low-pass filter per event (alpha ~0.12), 0.3 deg dead zone between
//   emitted values (keeps the on-demand renderer asleep when the phone is
//   still).
// - "Board resting on a table" feel (Tiago's test, 2026-12-12): raising the
//   phone so its top comes toward the face (phone more upright) must LOWER the
//   camera (board seen flatter, e.g. 50 -> 38 deg), as if the board stayed put
//   on the table. The first version did the opposite. Signs and gains are
//   tunable at runtime (setTuning) so the feel can be dialled in on the phone.
// - Frozen while a finger is on the screen, so a tap never changes square.
// - prefers-reduced-motion: off by default (it is off until the button anyway)
//   and the status text warns about it.

const ALPHA = 0.12;          // low-pass factor per sensor event
const DEAD_ZONE_DEG = 0.3;   // min change in orbit before waking the renderer
// Defaults. pitch: device forward/back tilt -> camera elevation change;
// yaw: device left/right tilt -> camera orbit around the board.
// sign -1 on pitch = phone more upright -> lower camera (board "on the table").
export const TILT_DEFAULTS = Object.freeze({
  pitchGain: 0.8, pitchSign: -1, maxPitch: 20,   // Tiago's pick: ALTURA MESA, FORCA 0,8
  yawGain: 0.4, yawSign: -1, maxYaw: 8,          // Tiago's pick: LADOS MESA
});
const NO_SENSOR_MS = 2000;   // no valid event in this window => "sem sensor"

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createTilt({ onChange, onStatus } = {}) {
  const reducedMotion = typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasApi = typeof DeviceOrientationEvent !== 'undefined';
  const hasPermissionApi = hasApi && typeof DeviceOrientationEvent.requestPermission === 'function';

  let status = 'desligado';
  let permission = hasPermissionApi ? 'não pedida' : 'sem requestPermission';
  let listening = false;
  let frozen = false;
  let neutral = null;            // {x, y} in device degrees
  let filt = null;               // low-passed {x, y}
  let emitted = { yaw: 0, pitch: 0 };
  let eventCount = 0;
  let validCount = 0;
  let noSensorTimer = 0;
  let tuning = { ...TILT_DEFAULTS };

  function setStatus(s) {
    status = s;
    if (onStatus) onStatus(getState());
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

  function onOrientation(e) {
    eventCount++;
    if (e.beta == null || e.gamma == null) return;   // desktop Chrome sends one null event
    validCount++;
    if (document.hidden) return;
    if (status === 'sem sensor' || status === 'aguardando sensor') setStatus('ativo');
    const raw = readAxes(e);
    if (neutral === null) {
      neutral = { x: raw.x, y: raw.y };
      filt = { x: raw.x, y: raw.y };
    }
    if (frozen) return;   // keep filter state; resume smoothly after release
    filt.x += (raw.x - filt.x) * ALPHA;
    filt.y += (raw.y - filt.y) * ALPHA;
    const tu = tuning;
    const yaw = clamp((filt.x - neutral.x) * tu.yawGain * tu.yawSign, -tu.maxYaw, tu.maxYaw);
    const pitch = clamp((filt.y - neutral.y) * tu.pitchGain * tu.pitchSign, -tu.maxPitch, tu.maxPitch);
    if (Math.abs(yaw - emitted.yaw) < DEAD_ZONE_DEG && Math.abs(pitch - emitted.pitch) < DEAD_ZONE_DEG) return;
    emitted = { yaw, pitch };
    if (onChange) onChange(yaw, pitch);
  }

  function start() {
    if (listening) return;
    listening = true;
    neutral = null;
    filt = null;
    validCount = 0;
    window.addEventListener('deviceorientation', onOrientation);
    setStatus('aguardando sensor');
    clearTimeout(noSensorTimer);
    noSensorTimer = setTimeout(() => {
      if (listening && validCount === 0) setStatus('sem sensor');
    }, NO_SENSOR_MS);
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
    if (listening) window.removeEventListener('deviceorientation', onOrientation);
    listening = false;
    clearTimeout(noSensorTimer);
    emitted = { yaw: 0, pitch: 0 };
    if (onChange) onChange(0, 0);
    setStatus('desligado');
  }

  // New neutral = next valid reading; camera goes back to centre now.
  function recalibrate() {
    neutral = null;
    filt = null;
    emitted = { yaw: 0, pitch: 0 };
    if (onChange) onChange(0, 0);
  }

  function setFrozen(v) {
    frozen = !!v;
  }

  function getState() {
    return {
      status, permission, hasApi, hasPermissionApi, reducedMotion,
      listening, frozen, eventCount, validCount,
      yaw: emitted.yaw, pitch: emitted.pitch,
    };
  }

  // Change gains/signs live (spike buttons). Re-emits from the current filter.
  function setTuning(partial) {
    tuning = { ...tuning, ...partial };
    if (filt && neutral) {
      const yaw = clamp((filt.x - neutral.x) * tuning.yawGain * tuning.yawSign, -tuning.maxYaw, tuning.maxYaw);
      const pitch = clamp((filt.y - neutral.y) * tuning.pitchGain * tuning.pitchSign, -tuning.maxPitch, tuning.maxPitch);
      emitted = { yaw, pitch };
      if (onChange) onChange(yaw, pitch);
    }
  }

  function getTuning() { return { ...tuning }; }

  return { enable, disable, recalibrate, setFrozen, getState, setTuning, getTuning };
}
