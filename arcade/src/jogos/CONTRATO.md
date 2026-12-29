# Game module contract (`src/jogos/<g>.js`)

`export async function criar(ctx)` returns the game object. The shell (`src/partida.js`) already does: instruction card, 3-2-1, clock, live score pills, banner, result card, scoreboard. A game never draws those. Working example: `trombada.js`.

## ctx
- `THREE`, `arena`, `eu` (my id), `joga` (false = spectator), `jogadores` [{i id, n name, w mascot, k index}], `q` (2 to 4), `duracao` ms, `hz`.
- `semente(salt)` -> random function, identical on every phone. Anything random that everybody must see comes from here.
- `fase()` ms since the start on the shared room clock (negative during instructions). It is the same moment on every phone (+-50 ms). Use it, never Date.now().
- `enviar(d)` event message; `enviarFluxo(d, canal, perSecond)` throttled stream, skipped when unchanged. JSON, small.
- `toque({inicio, move, fim})` with `{x, y, dx, dy, dist, ms, id, d}` (`d` = free storage for that touch). Only fires during play.
- `som(cue, {v, de, b})` cues in `assets/audio/audioAnimationMap.json`; `vibra(ms|[...])`; `faixa(text, sub, yellow, ms)` big banner; `hud` DOM layer over the stage (classes in `tema.css`); `esc()` for names.
- `placar()` call when any score changed. `acabar()` ends the match early (call it on every phone from the same facts).
- `anfitriao()`, `online(id)`: the host can change at any moment.

## Returned object
- `quadro(dt, fase, t)` every frame, also before the start (fase < 0: show the scene, block input).
- `receber(from, d, delayMs)` messages of the others. Must survive loss, repetition, late arrival, garbage.
- `pontos(id)` integer, bigger is better; every phone must reach the same value. `texto(id)` optional label ("12 cm").
- `aoAcabar()` optional: last full state goes out here (0.35 s before the host closes the score).
- `festa(ids)` optional celebration of the winners, 4 s. `fim()` remove everything you added, dispose, stop timers.
- `resumo()` / `restaurar(x, ageMs)`: full state for a page that reloaded mid match.
- `robo(fase, h)` called ~8x per second: the computer opponent of the training mode (`src/treino.js`) and the player of the tests. `h` 0..1 = how well. Plays reasonably through the same functions a finger uses.

## Stage: `const palco = arena.palcoDeJogo()`
Empty group over the sky with light, shadow and clouds. `palco.grupo.add(...)`; `palco.camera({ pontos: [Vector3...], el, az, faixa: [0.14, 0.94] })` frames those points inside that band of the screen (top is the score, 0 to 0.13); `palco.mascote(w, size)` a mascot with springs (set x y z vx vy vz ry; `aperta()` squash, `estica()`, `empurra()`, `stun`, `stop`, `chao`, `tam`, `bracoE/bracoD`, `pai(object)` to mount it on something); `palco.chaoEm(x, y, height)` screen to floor; `palco.acerta(x, y, objects)`; `palco.naTela(x, y, z)`; `await palco.preparar()` at the end of criar (compiles shaders without a freeze); `palco.fechar()` in fim() (disposes the group).
Shapes in `src/kit.js`: `puff` (inflated box), `tube`, `netMesh` + `ell`/`cap`/`blend` (one continuous body), `soft` (vinyl; `pat` = pattern drawn in GLSL over `vO`), `gloss`, `PAL`, `WHO` (player colours). `netMesh` is slow: under 80 ms per game in total, or bake it (see `testes/assar.mjs`).

## Network rules
Delay 60 to 250 ms with spikes, 1% loss. Budget: up to 8 messages/s per player on average. Each phone rules over its own player; never let delay decide who wins. Contested things are settled by the earliest room time (see `marca` in trombada), or by the host.

## Acceptance
Whole match with 2, 3 and 4 players, each number designed (size of the field, distances, density, turn order), not just supported. `node arcade/testes/jogo.mjs <g> <n> <outdir> 20000 [loss]` ends in TUDO OK and the photos look finished. 60 fps in the harness (quadroP95 under 20 ms with 2 pages). No glued primitives, no flat grey, no explanatory text on screen. Touch targets at least 48 px; thumb must not hide the action. Colour is never the only sign of a player: the ears identify them.
