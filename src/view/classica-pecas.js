// classica-pecas.js — the flat pieces of the Clássica view (ES module, no
// three.js, no DOM).
//
// Drawn for this game. They follow the visual language of the flat online
// sets (white / charcoal, one thick outline, a soft shade on the right, a
// wide shared base) but every path here is our own: chess.com's "Neo"
// artwork is theirs and is neither copied nor downloaded.
//
//   pieceUrl('w', 'n')  -> 'url("data:image/svg+xml,...")' for background-image
//
// How a piece is built (viewBox 0 0 100 100): ONE path made of overlapping
// clockwise shapes. paint-order: stroke paints the whole outline first and the
// fill over it, so the shapes read as a single silhouette. The shade is the
// same path moved up-left in the light colour, clipped by the silhouette.

const COLORS = {
  w: { fill: '#f9f9f9', shade: '#d3d2cf', line: '#3b3936' },
  b: { fill: '#5b5855', shade: '#454340', line: '#262422' },
};

const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0z`;
const bar = (x, y, w, h, r = 3) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

// d = silhouette; det = inner lines (drawn in the outline colour).
const SHAPES = {
  p: {
    d: circle(50, 39, 12) + bar(38, 50, 24, 6) + 'M43 54H57C58 66 63 71 70 80H30C37 71 42 66 43 54z' + bar(27, 79, 46, 10),
    det: '',
  },
  r: {
    d: 'M27 16H38V24H45V16H55V24H62V16H73V34L66 41H34L27 34z' + 'M35 39H65L69 72H31z' + bar(27, 70, 46, 9) + bar(22, 79, 56, 10),
    det: 'M35 41.5H65M32.500 69.500H67.500',
  },
  b: {
    d: circle(50, 14, 5.5) + 'M50 18C63 27 70 39 68 49C67 56 62 60 58 63H42C38 60 33 56 32 49C30 39 37 27 50 18z' +
      bar(35, 60, 30, 7) + 'M43 65H57C58 72 63 76 71 81H29C37 76 42 72 43 65z' + bar(23, 79, 54, 10),
    det: 'M58 30L49 43',
  },
  n: {
    d: 'M29 81C29 66 44 61 46 47C40 52 34 53 31 58C28 62 22 61 19 57C16 53 17 50 20 46C25 39 26 33 31 27C33 24 35 22 37 20L36 10C41 11 45 14 47 17C66 18 78 35 77 58C76 68 74 74 73 81z' + bar(23, 79, 54, 10),
    det: 'M54 25C64 32 69 44 68 60M22.500 53.500L25 52',
    eye: [37, 32, 2.8],
  },
  q: {
    d: circle(18, 29, 5) + circle(34, 19, 5) + circle(50, 15, 5.5) + circle(66, 19, 5) + circle(82, 29, 5) +
      'M18 30L33 50L34 21L45 46L50 17L55 46L66 21L67 50L82 30L71 68H29z' + bar(28, 64, 44, 7) + 'M32 70H68L73 81H27z' + bar(22, 79, 56, 10),
    det: 'M31.500 62.500Q50 57 68.500 62.500',
  },
  k: {
    d: bar(46, 7, 8, 26, 1.5) + bar(39, 13, 22, 8, 1.5) +
      'M50 35C57 24 82 25 82 43C82 53 73 58 70 68H30C27 58 18 53 18 43C18 25 43 24 50 35z' +
      'M50 26C56 30 57 36 55 44H45C43 36 44 30 50 26z' + bar(28, 64, 44, 7) + 'M32 70H68L73 81H27z' + bar(22, 79, 56, 10),
    det: 'M50 58V43M50 58C46 45 41 36 33 36C24 36 25 47 34 58M50 58C54 45 59 36 67 36C76 36 75 47 66 58',
  },
};

const cache = new Map();

export function pieceSvg(color, type) {
  const c = COLORS[color] || COLORS.w;
  const s = SHAPES[type] || SHAPES.p;
  const eye = s.eye ? `<circle cx="${s.eye[0]}" cy="${s.eye[1]}" r="${s.eye[2]}" fill="${c.line}"/>` : '';
  const det = s.det ? `<path d="${s.det}" fill="none" stroke="${c.line}" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200"><defs><clipPath id="c"><path d="${s.d}"/></clipPath></defs>` +
    `<path d="${s.d}" fill="${c.shade}" stroke="${c.line}" stroke-width="6.400" stroke-linejoin="round" paint-order="stroke"/>` +
    `<g clip-path="url(#c)"><path d="${s.d}" fill="${c.fill}" transform="translate(-4.500 -1.500)"/></g>${det}${eye}</svg>`;
}

export function pieceUrl(color, type) {
  const k = color + type;
  let u = cache.get(k);
  if (!u) { u = `url("data:image/svg+xml,${encodeURIComponent(pieceSvg(color, type))}")`; cache.set(k, u); }
  return u;
}
