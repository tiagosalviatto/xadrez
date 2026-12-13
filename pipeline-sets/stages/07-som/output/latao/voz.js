// Voz do set LATÃO (pipeline-sets, estágio 07, run-piloto 2026-12-13, parâmetros DEMO).
// Metal de relojoaria: tilintar curto (land), "clang" abafado (capture), ding-ding subindo (check),
// sino pequeno com eco (mate), tique de relógio (turn, ui), tinido leve (assemble), carrilhão de 2 notas (ready).
// Ordem dos 21 parâmetros ZzFX: shared/vozes-som.md. Entra no manifesto (src/sets/manifest.js, campo voice).
export const VOZ = {
  land:     [1.1, .05, 1760, 0, .005, .12, 0, 1, 0, 0, 0, 0, 0, 0, 3.5, 0, 0, .5, .01, 0, 0],
  capture:  [1.6, .05, 440, 0, .02, .28, 1, 1.5, -2, 0, 0, 0, 0, .15, 5, 0, 0, .55, .02, 0, -2200],
  check:    [1.2, 0, 1320, 0, .08, .2, 0, 1, 0, 0, 330, .08, 0, 0, 4, 0, 0, .6, .01, 0, 0],
  mate:     [1.4, 0, 523, .005, .2, 1, 0, 1, -.2, 0, 0, 0, 0, 0, 2.5, 0, .14, .45, .08, .03, -3000],
  turn:     [.22, 0, 2400, 0, 0, .02, 4, 1, 0, 0, 0, 0, 0, .3, 0, 0, 0, 1, .005, 0, 1800],
  assemble: [.6, .1, 2093, 0, 0, .07, 0, 1, 0, 0, 0, 0, 0, 0, 3, 0, 0, .5, .005],
  ready:    [.8, 0, 1047, .005, .05, .25, 0, 1, 0, 0, 523, .07, 0, 0, 3, 0, 0, .6, .02],
  ui:       [.21, 0, 3000, 0, 0, .015, 4, 1, 0, 0, 0, 0, 0, .2, 0, 0, 0, 1, .004, 0, 2500],
};

// Som-assinatura (kit de UI), fora dos 8: "corda de relógio" (catraca em tremolo que sobe para um tilintar). <= 0,8 s.
export const ASSINATURA = [1, 0, 220, 0, .35, .35, 1, 1, 0, 0, 1540, .3, .06, .1, 4, 0, 0, .5, .02, .5, 0];
