// manifest.js — THE list of piece sets (F5). One entry per set; everything the
// game knows about a set that is not geometry lives here.
//
// Read by:
//   src/sets/registry.js  ns.sets.list (lobby carousel order = order here),
//                         ns.sets.manifest / ns.sets.info(id), load(), and the
//                         SetObj's id / name / motion;
//   src/audio.js          the set's voice (zzfx parameters);
//   src/view/motion.js    through SetObj.motion (profile + particles);
//   dev/asset-test.js     the list of sets to check, and each set's budget.
//
// Written so it works BOTH as a classic <script> and as an ES module (no
// import / export): it publishes window.Xadrez.setManifest once. The registry
// imports it for that side effect. index.html may also load it as a classic
// script before src/audio.js, so the voices exist before the 3D modules are
// ready (UI sounds in the first second); loading it twice is harmless (the
// second run keeps the first object).
//
// Entry fields (pure data: no functions, no three.js):
//   id        slug sent over the network (src/room.js isSetId: up to 16 chars
//             [a-z0-9_-], starting with a letter). Never rename a published id.
//   name      name shown in the lobby, in CAPITALS.
//   kind      'procedural' (built by code, ready at once, nothing downloaded) or
//             'glb' (downloaded on the first load(), with real progress).
//   factory   procedural: key of registry.js PROCEDURAL (a function of THREE).
//             glb: always the generic factory (classico.js createGlbSet).
//   file      glb: path from the repo root; bytes = its size (progress when the
//             server hides Content-Length).
//   base      optional, glb only (route D, "acabamento"): id of another glb
//             set whose file is reused (downloaded once); this entry's fields
//             override the base's. Use with `material`.
//   material  optional, glb only: per colour {color, roughness, metalness,
//             emissive} applied on a CLONE of the file's material (the base set
//             keeps its own). Counts as a new shader family only if it adds or
//             removes a map; these scalars never do.
//   knightTurn  optional, radians (default π/3, both current sets).
//   motion    animation profile: 'peso' | 'elastico', or an object
//             {base: 'peso', tune: {...}, move: {...}, ...} (see the header of
//             src/view/motion.js for the keys and the allowed ranges).
//   particles optional: particle kind per event {move, capture, captureGround,
//             mate, assemble}; any kind of src/view/fx.js KINDS (or one declared
//             in fxKinds). Merged into the motion profile. The values below are
//             the profiles' own defaults, written out so the set's look is
//             readable in one place.
//   fxKinds   optional: new particle kinds {name: {n, life, size, up, out, grav,
//             drag, alpha, shape, grow, colors}} (fx.js KINDS format).
//   voice     the 8 sounds (land capture check mate turn assemble ready ui), each
//             a ZzFX parameter vector (order in src/audio.js). A missing name
//             falls back to the first set's sound.
//   credits   {title, author, source, license, url, files, modified}, or
//             {own: true} for work made for this game. Same facts as CREDITS.md
//             and creditos.html (those pages are still written by hand).
//   dev       optional, true = hidden from the lobby carousel unless the page
//             has ?dev (src/ui.js); still in ns.sets.list, so the benches check
//             it and a peer that picked it is shown with its pieces.
//   ui        kit de UI folder (pipeline-sets/shared/kit-ui.md), e.g.
//             'assets/<id>/ui/', or null while the set has none. The game does
//             not read the kit yet.
//   budget    optional exceptions to pipeline-sets/_config/orcamento-tecnico.md,
//             each with the written reason, e.g. {pawnTriangles: 'motivo'}.
//             dev/asset-test.js reports "teto" items without a reason here.

(function () {
  const ns = (window.Xadrez = window.Xadrez || {});
  if (ns.setManifest) return;

  const SETS = [
    {
      id: 'classico',
      name: 'CLÁSSICO',
      kind: 'glb',
      factory: 'glb',
      file: 'assets/classico/pecas-v1.glb',
      bytes: 941120,
      motion: 'peso',
      particles: { move: 'dust', capture: 'glint', captureGround: 'dust', mate: 'dust', assemble: 'dust' },
      // Wood on felt: short low knocks, low-passed (no ring), a dark toll for mate.
      voice: {
        land:     [1.6, .05, 150, 0, .005, .07, 1, 1.8, -6, 0, 0, 0, 0, .3, 0, 0, 0, .6, .015, 0, -1400],
        capture:  [1.8, .05, 120, 0, .03, .14, 1, 2, -10, 0, 0, 0, .07, .4, 0, 0, 0, .55, .02, 0, -1200],
        check:    [1.5, 0, 220, 0, .12, .1, 1, 1.5, 0, 0, 0, 0, .11, .2, 0, 0, 0, .7, .01, 0, -1800],
        mate:     [1.4, 0, 82, .01, .35, .9, 0, 1, -.5, 0, 0, 0, 0, 0, 0, 0, .12, .5, .1, 0, -600],
        turn:     [.45, 0, 600, 0, 0, .04, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, .01, 0, -2500],
        assemble: [.7, 0, 196, .01, .12, .35, 1, 1, 0, 0, 98, .08, .1, 0, 0, 0, .05, .7, .04],
        ready:    [.7, 0, 392, .005, .05, .25, 0, 1, 0, 0, 196, .07, 0, 0, 0, 0, 0, .6, .03],
        ui:       [.4, 0, 300, 0, 0, .025, 1, 1, 0, 0, 0, 0, 0, .5, 0, 0, 0, 1, .005, 0, -2000],
      },
      credits: {
        title: 'Chess Set',
        author: 'Riley Queen, Poly Haven',
        source: 'https://polyhaven.com/a/chess_set',
        license: 'CC0 1.0',
        url: 'https://polyhaven.com/license',
        files: 'assets/classico/CREDITS.txt',
        modified: 'peças separadas, pivô na base, escala normalizada, texturas reamostradas (tools/prep-classico.mjs)',
      },
      ui: null,
      budget: {
        pawnTriangles: 'Clássico de origem (F3): peão com 1.640 triângulos, entre a meta e o teto; não refeito.',
        triangles32: 'Clássico de origem (F3): 74.712 triângulos nas 32 peças, entre a meta e o teto.',
        glbBytes: 'Clássico de origem (F3): 941.120 B, acima da meta de 600 KB e abaixo do bloqueio de 1.200 KB.',
        otherTriangles: 'Clássico de origem (F3): rei com 4.172 triângulos, entre a meta (3.000) e o teto (4.500).',
        textures: 'Clássico de origem (F3): 6 JPEG de 512 px (cor, normal e ARM por cor), no teto.',
        captureMs: 'peso (F3): lance longo com captura (dama atravessando o tabuleiro) chega a 810 ms; a captura curta mede 740.',
        kingQueen: 'Clássico de origem (F3): rei 1,35 e dama 1,29 casa (1,047 × dama), abaixo da regra de 1,05 que foi escrita depois.',
      },
    },
    {
      id: 'brinquedo',
      name: 'BRINQUEDO',
      kind: 'procedural',
      factory: 'brinquedo',
      motion: 'elastico',
      particles: { move: 'pop', capture: 'confetti', mate: 'confetti', assemble: null },
      // Plastic toy: high, bouncy ("boing" = sliding pitch with a wobble), the
      // capture is an airy "puf", the mate a cartoon "wah-wah".
      voice: {
        land:     [1, .05, 420, 0, .03, .14, 0, 1, 18, 0, 0, 0, 0, 0, 12, 0, 0, .7, .02],
        capture:  [1.2, .2, 900, 0, .02, .18, 4, 1, -20, 0, 0, 0, 0, 1, 0, 0, 0, .6, .03, 0, 600],
        check:    [1, 0, 520, 0, .1, .1, 0, 1, 20, 0, 0, 0, .09, 0, 10, 0, 0, .7, .02],
        mate:     [1, 0, 700, .02, .45, .5, 1, 1, -12, 0, 0, 0, .16, 0, 0, 0, 0, .6, .1, .35, -2500],
        turn:     [.5, 0, 900, 0, 0, .05, 0, 1, 40, 0, 0, 0, 0, 0, 0, 0, 0, 1, .01],
        assemble: [.8, 0, 523, 0, .1, .3, 0, 1, 0, 0, 262, .06, .08, 0, 0, 0, 0, .7, .03],
        ready:    [.7, 0, 784, 0, .04, .2, 0, 1, 0, 0, 392, .06, 0, 0, 0, 0, 0, .6, .02],
        ui:       [.4, 0, 1200, 0, 0, .02, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, .005],
      },
      credits: { own: true, title: 'Brinquedo', author: 'feito para este jogo (primitivas do three.js)', license: 'o mesmo do jogo' },
      ui: null,
      budget: {
        pawnTriangles: 'Brinquedo de origem (F3): peão com 1.788 triângulos (torno de 24 segmentos), entre a meta e o teto.',
        triangles32: 'Brinquedo de origem (F3): 70.704 triângulos nas 32 peças, entre a meta e o teto.',
      },
    },
    {
      // Pilot of pipeline-sets (run "latao", 2026-12-13, DEMO parameters; see
      // pipeline-sets/stages/*/output/latao/). Dev only: the lobby shows it with ?dev.
      id: 'latao',
      name: 'LATÃO',
      dev: true,
      kind: 'procedural',
      factory: 'latao',
      // "peso-metalico": peso with a drier landing (stiffer spring, almost no
      // squash), a fine fast ring of the top after it, a short quick check
      // tremor and a slightly bigger rebound of the mated king. Parameters only.
      motion: {
        base: 'peso',
        id: 'peso-metalico',
        tune: { duracao: 0.92 },
        move: {
          settleMs: 130, spring: [1.5, 7], squash: 0.02, bulge: 0.01, captureAmp: 1.3,
          wobbleDeg: 1.4, wobbleDecay: 3.5, wobbleFreq: 14,
          fx: { kind: 'glint', y: 0.08, n: 4, nCapture: 8 },
        },
        capture: { impact: { kind: 'glint', y: 0.35, n: 10 } },
        check: { ms: 460, swayDeg: 2.6, swayCycles: 6 },
        mate: { bounceDeg: 7, fx: { kind: 'glint', y: 0.1, n: 16, reach: 0.6 } },
        assemble: { squash: 0.03, bulge: 0.015, fx: { kind: 'glint', y: 0.05, n: 2 } },
      },
      particles: { move: 'glint', capture: 'glint', captureGround: null, mate: 'glint', assemble: 'glint' },
      // Watchmaker's brass: a short tinkle, a muffled clang, a rising ding-ding,
      // a small bell with an echo, clock ticks for the turn and the UI.
      voice: {
        land:     [1.1, .05, 1760, 0, .005, .12, 0, 1, 0, 0, 0, 0, 0, 0, 3.5, 0, 0, .5, .01, 0, 0],
        capture:  [1.6, .05, 440, 0, .02, .28, 1, 1.5, -2, 0, 0, 0, 0, .15, 5, 0, 0, .55, .02, 0, -2200],
        check:    [1.2, 0, 1320, 0, .08, .2, 0, 1, 0, 0, 330, .08, 0, 0, 4, 0, 0, .6, .01, 0, 0],
        mate:     [1.4, 0, 523, .005, .2, 1, 0, 1, -.2, 0, 0, 0, 0, 0, 2.5, 0, .14, .45, .08, .03, -3000],
        turn:     [.22, 0, 2400, 0, 0, .02, 4, 1, 0, 0, 0, 0, 0, .3, 0, 0, 0, 1, .005, 0, 1800],
        assemble: [.6, .1, 2093, 0, 0, .07, 0, 1, 0, 0, 0, 0, 0, 0, 3, 0, 0, .5, .005],
        ready:    [.8, 0, 1047, .005, .05, .25, 0, 1, 0, 0, 523, .07, 0, 0, 3, 0, 0, .6, .02],
        ui:       [.21, 0, 3000, 0, 0, .015, 4, 1, 0, 0, 0, 0, 0, .2, 0, 0, 0, 1, .004, 0, 2500],
      },
      credits: { own: true, title: 'Latão', author: 'feito para este jogo (primitivas do three.js)', license: 'o mesmo do jogo' },
      ui: null,   // kit de UI in pipeline-sets/stages/08-validacao/output/latao/kit/ (not copied to assets/ yet)
    },
  ];

  const freeze = (o) => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      for (const k of Object.keys(o)) freeze(o[k]);
    }
    return o;
  };
  ns.setManifest = freeze(SETS);
})();
