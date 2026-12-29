// audio.js: plays a cue with the rules of assets/audio/audioAnimationMap.json and the files of soundManifest.json.
// Phones only allow sound after a touch: desbloquear() runs inside the first one. Cues before that are dropped.
export function criarAudio({ eu, ligado = true }) {
  const base = new URL('../assets/audio/', import.meta.url), buf = new Map(), ultimo = {}, tomada = {}, vozes = new Set(), contagem = {}; let ctx = null, saida = null, man = null, mapa = null, combo = 0, comboEm = -1e9;
  const dados = Promise.all(['soundManifest.json', 'audioAnimationMap.json'].map(f => fetch(new URL(f, base)).then(r => r.json()))).then(async ([m, a]) => { man = m.sounds; mapa = a; await Promise.all(Object.values(man).flatMap(s => s.files).map(async f => { try { buf.set(f, await (await fetch(new URL(f, base))).arrayBuffer()); } catch { /* that take stays silent */ } })); });
  async function desbloquear() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC({ latencyHint: 'interactive' }); const c = ctx.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 5; saida = ctx.createGain(); saida.gain.value = ligado ? 0.9 : 0; saida.connect(c); c.connect(ctx.destination); ctx.resume().catch(() => {});
    await dados; for (const [f, b] of buf) if (b instanceof ArrayBuffer) try { buf.set(f, await ctx.decodeAudioData(b)); } catch { buf.delete(f); }
  }
  const lerp = ([a, b], k) => a + (b - a) * k;
  // Toy engine: som('motor', { v: 0..1, forca: 0..1 }) on every frame; it fades out by itself when the calls stop.
  let mot = null; function motor({ v = 0, forca = 1 }) {
    if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime;
    if (!mot) { const a = ctx.createOscillator(), b = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain(); a.type = 'sawtooth'; b.type = 'square'; l.type = 'sine'; f.type = 'lowpass'; f.Q.value = 3; g.gain.value = 0; lg.gain.value = 0; l.connect(lg); lg.connect(g.gain); a.connect(f); b.connect(f); f.connect(g); g.connect(saida); a.start(); b.start(); l.start(); mot = { a, b, l, lg, f, g, em: 0, ver: setInterval(() => { if (performance.now() - mot.em > 180) { const m = mot; mot = null; clearInterval(m.ver); m.g.gain.setTargetAtTime(0, ctx.currentTime, 0.06); m.lg.gain.setTargetAtTime(0, ctx.currentTime, 0.06); setTimeout(() => { m.a.stop(); m.b.stop(); m.l.stop(); m.g.disconnect(); }, 500); } }, 120) }; }
    mot.em = performance.now(); const hz = 46 + 118 * Math.max(0, Math.min(1.2, v)), k = 0.06; mot.a.frequency.setTargetAtTime(hz, t, k); mot.b.frequency.setTargetAtTime(hz * 1.505, t, k); mot.l.frequency.setTargetAtTime(9 + 22 * v, t, k); mot.f.frequency.setTargetAtTime(260 + 1100 * v * (0.5 + 0.5 * forca), t, k); const q = 0.035 + 0.05 * v * (0.6 + 0.4 * forca); mot.g.gain.setTargetAtTime(q, t, k); mot.lg.gain.setTargetAtTime(q * 0.35, t, k);
  }
  function tocar(nome, d = {}) {
    if (nome === 'motor') return motor(d);
    if (!ctx || !man || ctx.state !== 'running' || !man[nome]) return false; const s = man[nome], m = mapa.cues[nome] || {}, meu = !d.b || d.b.id === eu, n = performance.now(), quem = nome + (d.b ? d.b.id : '');
    if ((m.ownOnly && !meu) || (m.minInput != null && d.v < m.minInput) || n - (ultimo[quem] ?? -1e9) < s.cooldownMs) return false; ultimo[quem] = n;
    const k = m.input ? Math.min(1, Math.max(0, ((d.v ?? m.to) - m.from) / (m.to - m.from))) : 1; let i = Math.floor(Math.random() * s.files.length); if (m.noRepeat && s.files.length > 1 && i === tomada[nome]) i = (i + 1) % s.files.length; tomada[nome] = i;
    const b = buf.get(s.files[i]); if (!(b instanceof AudioBuffer)) return false; let p = m.pitch ? (m.pitchMode === 'scaled' ? lerp(m.pitch, k) : lerp(m.pitch, Math.random())) : 1; if (d.release && m.releasePitch) p *= m.releasePitch; if (d.tom) p *= d.tom;
    const mim = d.de == null ? meu : d.de === eu; if (m.pitchMode === 'combo' && mim) { combo = n - comboEm < m.comboWindowMs ? combo + 1 : 0; comboEm = n; p = 2 ** (m.comboSemitones[Math.min(combo, m.comboSemitones.length - 1)] / 12); }
    if (m.interrupts) for (const v of vozes) if (m.interrupts.includes(v.nome) && v.quem === (d.b ? d.b.id : '')) v.f.stop(); if (vozes.size >= mapa.maxVoices) { const v = vozes.values().next().value; v.f.stop(); vozes.delete(v); }
    const f = ctx.createBufferSource(), g = ctx.createGain(); f.buffer = b; f.playbackRate.value = p; g.gain.value = s.volume * (m.volume ? lerp(m.volume, k) : 1) * (mim ? 1 : mapa.othersVolume); f.connect(g); g.connect(saida); const v = { nome, quem: d.b ? d.b.id : '', f }; vozes.add(v); f.onended = () => vozes.delete(v); f.start(); contagem[nome] = (contagem[nome] || 0) + 1; return true;
  }
  for (const e of ['touchend', 'click', 'keydown']) document.addEventListener(e, desbloquear, true);
  document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend().catch(() => {}) : ctx.resume().catch(() => {}); });
  return { tocar, desbloquear, contagem, ligar(v) { ligado = v; if (saida) saida.gain.value = v ? 0.9 : 0; }, get pronto() { return !!man && [...buf.values()].filter(b => b instanceof AudioBuffer).length; } };
}
