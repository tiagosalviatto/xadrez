// martelada-roteiro.js: who pops up where and when. Pure: the same random function gives the same show on every phone.
// Item: { h hole 0..11 (row*3+col), t ring starts to wobble, s rises, a ducks, k kind, j manner: 0 plain, 1 dances, 2 peeks first }
export const SOBE = 130, DESCE = 150, FOLGA = 70, PORTA = 460; // ms: rise, duck, grace after ducking, rest of a hole
export const frenesi = (dur) => dur - Math.min(10000, dur * 0.3);
const mix = (a, b, k) => a + (b - a) * k;
export function roteiro(R, dur) {
  const L = [], livre = new Array(12).fill(-1e9), fr = frenesi(dur), int = (n) => Math.floor(R() * n); let ultimo = -1;
  const furo = (t) => { const o = []; for (let h = 0; h < 12; h++) if (livre[h] <= t && h !== ultimo) o.push(h); const x = R(); return o.length ? o[Math.floor(x * o.length)] : -1; };
  const poe = (s, k, tempo, h = furo(s - 420), j = 0) => {
    const fica = tempo * mix(0.86, 0.68, Math.min(1, s / fr)); // stays up: about 1.1 s in the first wave, 0.7 s at the end
    const ant = mix(400, 300, Math.min(1, s / fr)), t = s - ant - (j === 2 ? 420 : 0); if (h < 0 || livre[h] > t || s + fica > dur - 250) return false;
    L.push({ h, t, s, a: s + fica, k, j }); livre[h] = s + fica + PORTA; ultimo = h; return true;
  };
  const jeito = () => { const x = R(); return x < 0.3 ? 1 : x < 0.48 ? 2 : 0; };
  const ONDAS = {
    solta(t, k) { const n = 5 + Math.round(k * 3), g = mix(560, 330, k); for (let i = 0; i < n; i++) poe(t + i * g, 'toupeira', mix(1300, 950, k), undefined, jeito()); return n * g; },
    fila(t, k) { const col = int(3), inv = int(2), g = mix(280, 200, k); for (let i = 0; i < 4; i++) poe(t + i * g, 'toupeira', mix(1450, 1150, k), (inv ? 3 - i : i) * 3 + col); return 4 * g + 350; },
    pares(t, k) { const g = mix(900, 620, k); for (let i = 0; i < 3; i++) { const r = int(4), a = int(2); poe(t + i * g, 'toupeira', mix(1250, 980, k), r * 3 + a); poe(t + i * g, i === 1 ? 'bomba' : 'toupeira', mix(1250, 980, k), ((r + 1 + int(3)) % 4) * 3 + 2); } return 3 * g; },
    bombas(t, k) { const g = mix(460, 310, k), n = 7; for (let i = 0; i < n; i++) poe(t + i * g, i === 1 || i === 4 ? 'bomba' : 'toupeira', mix(1300, 1000, k), undefined, i % 2 ? 0 : jeito()); return n * g; },
    ouro(t, k) { for (let i = 0; i < 2; i++) { poe(t + i * 1050, 'ouro', mix(820, 680, k)); poe(t + 420 + i * 1050, 'toupeira', mix(1200, 950, k)); } return 2100; },
    capacetes(t, k) { const g = mix(680, 440, k); for (let i = 0; i < 4; i++) poe(t + i * g, i % 2 ? 'toupeira' : 'capacete', mix(i % 2 ? 1200 : 1750, i % 2 ? 950 : 1400, k), undefined, 0); return 4 * g; },
  };
  const ordem = ['solta', 'fila', 'bombas', 'ouro', 'capacetes', 'pares']; let t = 900;
  for (let i = 0; t < fr - 1500; i++) { const k = Math.min(1, t / fr); t += ONDAS[ordem[i % ordem.length]](t, k) + mix(380, 160, k); }
  // Last seconds: no waves, a flood. Bombs stay a minority so a brave thumb is rewarded.
  for (t = fr + 700; t < dur - 900; t += 320) { const x = R(); poe(t, x < 0.15 ? 'bomba' : x < 0.29 ? 'ouro' : x < 0.36 ? 'capacete' : 'toupeira', x < 0.15 ? 1000 : x < 0.29 ? 860 : x < 0.36 ? 1700 : 930); }
  return L.sort((a, b) => a.t - b.t);
}
export const VALE = { toupeira: 1, capacete: 2, ouro: 3, bomba: -3 };
