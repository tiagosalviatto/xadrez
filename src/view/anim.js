// anim.js — tiny tween engine for the 3D view (ES module, no three.js).
//
// Two kinds of motion:
// - free tweens (tween()): independent, e.g. lifting the selected piece.
// - jobs (enqueue()): a move / check / mate / assembly animation is a
//   TIMELINE of tracks, played one job at a time (FIFO). A track is
//   {at, dur, fn}: fn(p) gets progress 0..1 from `at` ms after the job starts,
//   and fn(1) must leave the final state (idempotent). That makes skip trivial
//   and exact: apply fn(1) to every remaining track in time order.
//
// F3 additions:
// - event tracks {at, event: true, skipPrio, fn(p, skipped)}: fired ONCE when
//   the job reaches `at` (sound / vibration / particles in sync with the
//   picture). On skip they are NOT replayed one by one (a burst of 5 sounds
//   is noise): only the pending event with the highest skipPrio > 0 fires,
//   with skipped = true.
// - speed: every job's at/dur is multiplied by it when the job starts
//   (1 = normal, 0.5 = "rápida"). Free tweens are not scaled.
// - per-job promise (enqueue resolves when THAT job ends), FIFO queue, skip,
//   cancel: unchanged from F1.
//
// Driven by the view's on-demand loop: step(now) returns true while anything
// still needs frames. Nothing here touches the network or game logic.

export const ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  // Damped spring around 0: 1 at t=0, decays to exactly 0 at t=1 with
  // `bounces` half-oscillations (multiply by an amplitude, add to the rest).
  spring: (t, bounces = 2.5, decay = 5) => (t >= 1 ? 0 : Math.exp(-decay * t) * Math.cos(bounces * Math.PI * t)),
};

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createAnimator(requestRender) {
  const tweens = new Set();     // {t0, ms, fn, easing, resolve}
  const queue = [];             // pending jobs {build, resolve}
  let current = null;           // running job {tracks, t0, onEnd, resolve}
  let lastStep = 0;             // the previous step()'s clock (stall absorption)
  let frameEma = 16;            // usual interval between two steps (ms)
  let lastAbsorbed = 0;         // stall ms the last ended job waited out (diagnostics)
  const IDLE_MS = 10000;        // a longer gap = the loop was idle (render on demand), not a hitch
  const STALL_BUDGET_MS = 3000; // most a job's clock is pushed by stalls
  let speed = 1;
  const planned = [];           // planned length (ms, after speed) of the last jobs started

  // ---------------------------------------------------------------- free tweens

  // fn(easedProgress). Returns a handle {cancel(), finish(), promise}.
  function tween(ms, fn, easing = ease.outQuad) {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    const tw = { t0: -1, ms: Math.max(1, ms), fn, easing, resolve };
    tweens.add(tw);
    requestRender();
    return {
      promise,
      cancel() { if (tweens.delete(tw)) tw.resolve(false); },
      finish() { if (tweens.delete(tw)) { tw.fn(1); tw.resolve(true); } },
    };
  }

  // ---------------------------------------------------------------- jobs

  // build() runs when the job STARTS (so it can read the scene state of that
  // moment) and returns {tracks: [{at, dur, fn}], onEnd?}. Resolves true when
  // played or skipped, false when cancelled.
  function enqueue(build) {
    return new Promise((resolve) => {
      queue.push({ build, resolve });
      if (!current) requestRender();
    });
  }

  function startJob(job, now) {
    let plan;
    try {
      plan = job.build() || { tracks: [] };
    } catch (err) {
      console.error('[view3d] animação falhou ao montar:', err);
      job.resolve(false);
      return null;
    }
    const tracks = (plan.tracks || []).slice().sort((a, b) => a.at - b.at);
    for (const t of tracks) {
      t.done = false;
      if (speed !== 1) { t.at *= speed; t.dur = (t.dur || 0) * speed; }
    }
    let end = 0;
    for (const t of tracks) end = Math.max(end, t.at + (t.dur || 0));
    planned.push(Math.round(end));
    if (planned.length > 32) planned.shift();
    return { tracks, t0: now, onEnd: plan.onEnd, resolve: job.resolve };
  }

  function endJob(job) {
    lastAbsorbed = Math.round(job.absorbed || 0);
    try { if (job.onEnd) job.onEnd(); } catch (err) { console.error('[view3d] onEnd:', err); }
    job.resolve(true);
  }

  // Applies the final state of every remaining track, in time order; of the
  // pending events only the most important one fires (skipped = true).
  function finishJob(job) {
    let best = null;
    for (const t of job.tracks) {
      if (t.done) continue;
      t.done = true;
      if (t.event) {
        if ((t.skipPrio || 0) > 0 && (!best || t.skipPrio > best.skipPrio)) best = t;
        continue;
      }
      try { t.fn(1); } catch (err) { console.error('[view3d] track:', err); }
    }
    if (best) { try { best.fn(1, true); } catch (err) { console.error('[view3d] evento:', err); } }
    endJob(job);
  }

  function stepJob(job, now) {
    const el = now - job.t0;
    let pending = 0;
    for (const t of job.tracks) {
      if (t.done) continue;
      if (el < t.at) { pending++; continue; }
      let p = t.dur > 0 ? clamp01((el - t.at) / t.dur) : 1;
      try { t.fn(p, false); } catch (err) { console.error('[view3d] track:', err); p = 1; }
      if (p >= 1) t.done = true;
      else pending++;
    }
    return pending > 0;
  }

  // ---------------------------------------------------------------- loop

  // Returns true while frames are still needed.
  // maxGap (F5c): a frame that comes after a HITCH (gap > maxGap and > 4x
  // the usual frame interval: a shader compile, a GC, a busy phone) means
  // the main thread was stuck, not that time passed for the user: the
  // running job's clock is pushed forward by the excess (at most
  // STALL_BUDGET_MS per job), so the animation resumes where it froze instead
  // of landing in one frame. A steadily slow frame rate is NOT a hitch (the
  // usual interval follows it) and plays in wall time as before. 0 / no
  // argument = wall clock (the debug clock of the benches).
  function step(now, maxGap) {
    const gap = lastStep > 0 ? now - lastStep : 0;
    lastStep = now;
    if (gap > 0 && gap < IDLE_MS) {
      const hitch = maxGap > 0 && gap > maxGap && gap > 4 * frameEma;
      if (hitch && current && current.t0 < now - gap) {
        const absorb = Math.min(gap - frameEma, STALL_BUDGET_MS - (current.absorbed || 0));
        if (absorb > 0) { current.t0 += absorb; current.absorbed = (current.absorbed || 0) + absorb; }
      }
      // every gap teaches the usual interval (clipped: one freeze must not
      // make the next ones look normal), so a slow but steady frame rate
      // stops counting as hitches after a frame or two
      frameEma += (Math.min(gap, 1000) - frameEma) * 0.25;
    }
    for (const tw of tweens) {
      if (tw.t0 < 0) tw.t0 = now;
      const t = clamp01((now - tw.t0) / tw.ms);
      tw.fn(tw.easing(t));
      if (t >= 1) {
        tweens.delete(tw);
        tw.resolve(true);
      }
    }
    // Several jobs may finish in the same frame (e.g. after a long stall).
    for (let guard = 0; guard < 64; guard++) {
      if (!current) {
        const next = queue.shift();
        if (!next) break;
        current = startJob(next, now);
        if (!current) continue;
      }
      if (stepJob(current, now)) break;
      const done = current;
      current = null;
      endJob(done);
    }
    return tweens.size > 0 || !!current || queue.length > 0;
  }

  // Ends the running job and every queued one instantly, final state exact.
  function skip() {
    if (current) { const j = current; current = null; finishJob(j); }
    while (queue.length) {
      const job = queue.shift();
      const j = startJob(job, 0);
      if (j) finishJob(j);
    }
    for (const tw of Array.from(tweens)) { tweens.delete(tw); tw.fn(1); tw.resolve(true); }
    requestRender();
  }

  // Drops everything WITHOUT applying final states (the caller rebuilds the
  // scene). Pending promises resolve false.
  function cancel() {
    if (current) { current.resolve(false); current = null; }
    while (queue.length) queue.shift().resolve(false);
    for (const tw of Array.from(tweens)) { tweens.delete(tw); tw.resolve(false); }
  }

  const busy = () => !!current || queue.length > 0;

  function setSpeed(k) {
    const v = Number(k);
    speed = isFinite(v) && v > 0 ? Math.min(3, Math.max(0.1, v)) : 1;
    return speed;
  }

  return { tween, enqueue, step, skip, cancel, busy, setSpeed, get speed() { return speed; }, planned: () => planned.slice(), absorbed: () => lastAbsorbed };
}
