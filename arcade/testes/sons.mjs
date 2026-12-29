// node arcade/testes/sons.mjs <folder with node_modules/plinkfx>   Renders the sound bank from the plinkfx catalogue (CC0) and writes soundManifest.json.
// plinkfx: npm i plinkfx --ignore-scripts (0.3.0 was used). Every take is measured; the manifest volume brings all cues to the same loudness.
import { execFile } from 'node:child_process'; import { promisify } from 'node:util'; import { writeFileSync, mkdirSync, readdirSync, unlinkSync, statSync } from 'node:fs'; import { join } from 'node:path';
const cli = join(process.argv[2] || '.', 'node_modules/plinkfx/dist/cli.js'), dir = 'arcade/assets/audio/', roda = async (...a) => (await promisify(execFile)(process.execPath, [cli, ...a])).stdout; mkdirSync(dir + 'sfx', { recursive: true });
const ALVO = -17; // LUFS (max momentary) every cue is brought to before its own volume
const C = { // cue: [catalogue sound, takes, volume, [pitch min, max], cooldown ms]
  jump_boing: ['jump-cartoon', 4, 0.8, [0.95, 1.08], 60], dive_whoosh: ['whoosh', 4, 0.6, [1, 1.1], 150], land_squish: ['stomp', 4, 0.7, [0.9, 1.15], 80], footstep_bean: ['step-carpet', 4, 0.25, [0.88, 1.12], 70],
  bumper_bounce: ['spring', 4, 1, [0.95, 1.25], 100], bean_bump: ['bonk', 4, 0.7, [0.85, 1.2], 120], stumble_wobble: ['slime-blob', 4, 0.8, [0.95, 1.06], 500], recover_pop: ['pop', 4, 0.6, [1, 1.12], 150], grab_squeak: ['chirp', 4, 0.5, [0.95, 1.1], 120],
  collect_chime: ['coin', 1, 0.6, [1, 1], 30], eliminated_honk: ['lose', 1, 0.75, [1, 1], 1000], qualified_fanfare: ['victory', 1, 0.9, [1, 1], 1000], ui_pop: ['tap', 4, 0.5, [0.96, 1.06], 40],
  count_tick: ['countdown', 1, 0.6, [1, 1], 200], count_go: ['countdown-go', 1, 0.8, [1, 1], 500], throw_toss: ['toss', 4, 0.7, [0.96, 1.08], 150], turbo_boost: ['boost', 2, 0.7, [0.97, 1.05], 300],
  hammer_squeak: ['punch', 4, 0.85, [0.97, 1.1], 40], munch: ['eat', 4, 0.7, [0.94, 1.1], 50], bead_burst: ['firework', 3, 0.85, [0.95, 1.06], 200], tire_squeal: ['tire-screech', 3, 0.45, [0.95, 1.08], 160], bow_twang: ['bow-twang', 4, 0.85, [0.95, 1.08], 60], suction_thwop: ['arrow-hit', 4, 0.9, [0.93, 1.08], 40],
  ball_clack: ['click-hard', 4, 0.8, [0.95, 1.08], 25], pocket_gulp: ['pop-down', 4, 0.8, [0.96, 1.05], 100], paint_splat: ['squish', 4, 0.8, [0.94, 1.08], 80], motor: ['engine-idle', 1, 0.3, [1, 1], 0],
};
const man = { version: 2, source: 'plinkfx 0.3.0 catalogue, CC0-1.0, rendered by arcade/testes/sons.mjs', format: 'wav 44.1 kHz 16-bit; volume already includes the loudness match', sounds: {} }, feitos = new Set();
for (const [nome, [som, tomadas, volume, pitch, cooldownMs]] of Object.entries(C)) {
  const L = await Promise.all(Array.from({ length: tomadas }, async (_, k) => { const f = `sfx/${nome}${tomadas > 1 ? '_0' + (k + 1) : ''}.wav`; await roda('render', som, '-o', dir + f, '--variant', String(k), '--rate', '44100'); const t = await roda('measure', dir + f), n = (r) => Number(t.match(r)[1]); feitos.add(f.slice(4)); return { f, db: n(/loudness\s+(-?[\d.]+) LUFS/), s: n(/duration\s+([\d.]+)/), pico: n(/true peak\s+(-?[\d.]+)/) }; }));
  const db = L.reduce((a, l) => a + l.db, 0) / tomadas, ganho = 10 ** (Math.min(9, ALVO - db) / 20), v = +(volume * ganho).toFixed(3);
  man.sounds[nome] = { source: som, files: L.map(l => l.f), volume: v, pitch, cooldownMs, durationMs: Math.round(Math.max(...L.map(l => l.s)) * 1000), ...(nome === 'motor' ? { loop: true } : {}) }; console.log(nome.padEnd(18), som.padEnd(14), db.toFixed(1), 'LUFS -> volume', v, 'pico', Math.max(...L.map(l => l.pico)));
}
for (const f of readdirSync(dir + 'sfx')) if (f.endsWith('.wav') && !feitos.has(f)) unlinkSync(dir + 'sfx/' + f); // takes of the previous bank
writeFileSync(dir + 'soundManifest.json', JSON.stringify(man, null, 2) + '\n'); console.log(feitos.size, 'arquivos', Math.round([...feitos].reduce((a, f) => a + statSync(dir + 'sfx/' + f).size, 0) / 1024), 'KB');
