"""baixa-gravacoes.mjs <mp3 dir>, then decodifica.mjs <mp3 dir> <f32 dir>, then: python arcade/testes/gravacoes.py <f32 dir>
Cuts the Freesound recordings (all CC0), matches loudness and writes assets/audio/sfx, soundManifest.json and CREDITOS.md.
"""
import json, os, sys, wave
import numpy as np
from scipy.signal import butter, lfilter, sosfiltfilt

SR, DIR, DST, ALVO = 44100, sys.argv[1], 'arcade/assets/audio/', -17.0
# cue: (freesound id, author, what it is, [(start, end, fade out)], high pass Hz, volume, pitch, cooldown ms)
C = {
    'jump_boing': (540790, 'magnuswaker', 'arpa de boca', [(.018, .62, .25)], 70, .8, [.92, 1.12], 60),
    'dive_whoosh': (60013, 'qubodup', 'bambu no ar', [(.012, .27, .08)], 150, .6, [.95, 1.12], 150),
    'land_squish': (344669, 'daymonjlong', 'soco no travesseiro', [(.122, .42, .12)], 50, .75, [.88, 1.18], 80),
    'footstep_bean': (702399, 'IENBA', 'apagador na mesa', 'passos', 80, .25, [.88, 1.12], 70),
    'bumper_bounce': (518645, 'C-V', 'arpa de boca', [(.176, .95, .3)], 60, .95, [.95, 1.25], 100),
    'bean_bump': (878410, 'debbicar', 'tapa num balão', [(.002, .30, .14)], 60, .7, [.85, 1.2], 120),
    'stumble_wobble': (497093, 'v0idation', 'apito de êmbolo', [(.0, 1.12, .12)], 120, .6, [.95, 1.08], 500),
    'recover_pop': (202230, 'deraj', 'estalo com os lábios', [(.192, .40, .1)], 80, .7, [1, 1.12], 150),
    'grab_squeak': (235535, 'simosco', 'balão esfregado', [(.285, .50, .03), (.505, .84, .05)], 350, .5, [.95, 1.1], 120),
    'collect_chime': (11088, 'angstrom', 'glockenspiel', [(.0, 1.0, .6)], 200, .6, [1, 1], 30),
    'eliminated_honk': (175409, 'kirbydx', 'trombone', [(1.17, 4.4, .5)], 60, .7, [1, 1], 1000),
    'qualified_fanfare': (321937, 'pel2na', 'dois kazoos', [(.15, 2.6, .1)], 100, .8, [1, 1], 1000),
    'ui_pop': (537061, 'ImAFoley', 'estalo com a boca', [(.010, .06, .012)], 100, .5, [.95, 1.08], 40),
    'count_tick': (218460, 'thomasjaunism', 'bloco de madeira', [(.0, .2, .1)], 100, .6, [1, 1], 200),
    'count_go': (468441, 'Breviceps', 'buzina de bicicleta', [(.60, .88, .05)], 150, .75, [1, 1], 500),
    'throw_toss': (427823, 'Kinoton', 'bambu no ar', [(.155, .44, .12)], 120, .7, [.92, 1.1], 150),
    'turbo_boost': (753138, 'wavecal22', 'ar comprimido', [(.17, .72, .2)], 120, .6, [.95, 1.08], 300),
    'hammer_squeak': (468443, 'Breviceps', 'brinquedo de apertar', [(.008, .43, .04)], 200, .75, [.92, 1.12], 40),
    'munch': (106392, 'j1987', 'mordida na cenoura', [(.028, .30, .1)], 100, .75, [.9, 1.12], 50),
    'bead_burst': (503668, 'RavenWolfProds', 'bolas de gude', [(.504, .92, .2)], 80, .8, [.95, 1.08], 200),
    'tire_squeal': (536769, 'egomassive', 'freada no asfalto', [(.33, .78, .12), (.62, 1.06, .12)], 200, .4, [.95, 1.08], 160),
    'bow_twang': (394179, 'saturdaysoundguy', 'arco longo', [(.098, .20, .04)], 80, .9, [.92, 1.08], 60),
    'suction_thwop': (386885, 'michorvath', 'ventosa no vidro', [(.208, .37, .06)], 80, .9, [.9, 1.12], 40),
    'ball_clack': (539854, 'Za-Games', 'bolas de bilhar', [(.0, .16, .08)], 120, .75, [.95, 1.08], 25),
    'pocket_gulp': (441857, 'Yarmonics', 'bola na caçapa', [(.0, .64, .12)], 60, .85, [.95, 1.05], 100),
    'paint_splat': (515620, 'mrickey13', 'papel molhado', [(.0, .32, .12)], 70, .8, [.9, 1.12], 80),
    'motor': (178666, 'Hanbaal', 'kart de 6,5 HP', 'motor', 50, .3, [1, 1], 0),
}

def ler(i): return np.fromfile(f'{DIR}/{i}.f32', '<f4').astype(float)
def passa_alta(x, hz): return sosfiltfilt(butter(2, hz, 'highpass', fs=SR, output='sos'), np.pad(x, 2000))[2000:-2000]

def lufs(x):  # BS.1770 K-weighting, loudest 400 ms
    w = 2 * np.pi * 1681.97 / SR; A = 10 ** (4.0 / 40); al = np.sin(w) / (2 * .7072); c = np.cos(w); r = 2 * np.sqrt(A) * al
    b = [A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)]; a = [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    y = lfilter(*butter(2, 38, 'highpass', fs=SR), lfilter(b, a, np.pad(x, (0, SR // 2)))) ** 2; n = int(.4 * SR); s = np.concatenate([[0], np.cumsum(y)])
    return -.691 + 10 * np.log10((s[n:] - s[:-n]).max() / n + 1e-12)

def cheio(y):  # short clicks are all peak: round the peak off until they are loud enough, instead of a volume that would clip
    d, z = 0, y
    while lufs(z * .84) < ALVO - 1.5 and d < 4: d += .25; z = np.tanh(y * d) / np.tanh(d)
    return z * .84

def corta(x, a, b, fo):
    y = x[int(a * SR):int(b * SR)].copy(); e = int(.0015 * SR); s = int(fo * SR); y[:e] *= np.linspace(0, 1, e); y[-s:] *= np.cos(np.linspace(0, np.pi / 2, s)) ** 2; return y

def passos(x):  # the four steps closest to the median level, so no foot is louder
    h = np.sqrt(np.convolve(x ** 2, np.ones(441) / 441, 'same')); on = []; i = 0
    while i < len(h):
        if h[i] > .12 * h.max(): on.append(max(0, i - 250)); i += int(.3 * SR)
        i += 1
    p = [corta(x, o / SR, o / SR + .13, .06) for o in on if o + .13 * SR < len(x)]; n = [np.sqrt((q ** 2).mean()) for q in p]; m = np.median(n); return [p[k] / n[k] * m for k in sorted(sorted(range(len(p)), key=lambda k: abs(np.log(n[k] / m)))[:4])]

def motor(x):  # a stretch that ends as it begins: best match of the wave and of the level, then a crossfade
    f = int(.15 * SR); melhor = (-9,)
    for s in np.arange(6, 28, .5):
        a = x[int(s * SR):int(s * SR) + f]; r = x[int((s + 1.7) * SR):int((s + 2.7) * SR) + f]; q = np.correlate(r, a, 'valid'); e = np.convolve(r ** 2, np.ones(f), 'valid'); c = q / np.sqrt(e * (a ** 2).sum()); k = int(c.argmax()); L = int(1.7 * SR) + k
        t = x[int(s * SR):int(s * SR) + L]; n = [np.sqrt((v ** 2).mean()) for v in np.array_split(t, 10)]; nota = c[k] - 2 * np.std(n) / np.mean(n)
        if nota > melhor[0]: melhor = (nota, s, L, c[k])
    _, s, L, c = melhor; i = int(s * SR); y = x[i:i + L].copy(); u = np.linspace(0, 1, f); y[:f] = y[:f] * u + x[i + L:i + L + f] * (1 - u); print(f'  motor: laço de {L / SR:.2f} s a partir de {s:.1f} s, semelhança {c:.2f}'); return [y]

if __name__ == '__main__':
    man, cred, feitos, tot = {}, [], set(), 0; os.makedirs(DST + 'sfx', exist_ok=True)
    for nome, (i, autor, que, cortes, hp, vol, tom, espera) in C.items():
        x = passa_alta(ler(i), hp); L = motor(x) if cortes == 'motor' else passos(x) if cortes == 'passos' else [corta(x, *c) for c in cortes]; files, db = [], []
        L = [cheio(y / np.abs(y).max()) for y in L]
        for k, y in enumerate(L):
            f = f'sfx/{nome}{f"_0{k + 1}" if len(L) > 1 else ""}.wav'; files.append(f); feitos.add(f[4:]); db.append(lufs(np.tile(y, 2) if nome == 'motor' else y))
            with wave.open(DST + f, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).round().astype('<i2').tobytes())
            tot += len(y) * 2
        g = 10 ** (min(10, ALVO - np.mean(db)) / 20); url = f'https://freesound.org/people/{autor}/sounds/{i}/'
        man[nome] = {'source': url, 'files': files, 'volume': round(float(vol * g), 3), 'pitch': tom, 'cooldownMs': espera, 'durationMs': round(max(map(len, L)) / SR * 1000), **({'loop': True} if nome == 'motor' else {})}
        cred.append(f'| `{nome}` | {que} | [{autor}]({url}) |'); print(f'{nome:18}{len(L)} x {len(L[0]) / SR:.2f} s  {np.mean(db):6.1f} LUFS  volume {man[nome]["volume"]}')
    for f in os.listdir(DST + 'sfx'):
        if f.endswith('.wav') and f not in feitos: os.remove(DST + 'sfx/' + f)  # takes of the previous bank (kept in git history)
    json.dump({'version': 3, 'source': 'Recordings from Freesound, all CC0-1.0 (see CREDITOS.md), cut by arcade/testes/gravacoes.py', 'format': 'wav 44.1 kHz mono 16-bit; volume already includes the loudness match', 'sounds': man}, open(DST + 'soundManifest.json', 'w', encoding='utf8', newline='\n'), indent=2, ensure_ascii=False)
    open(DST + 'CREDITOS.md', 'w', encoding='utf8', newline='\n').write('# Sons\n\nGravações do Freesound, todas em [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (conferido em 29/12/2026). O crédito não é obrigatório.\n\n| Som | O que é | Autor |\n|---|---|---|\n' + '\n'.join(cred) + '\n'); print(len(feitos), 'arquivos', tot // 1024, 'KB')
