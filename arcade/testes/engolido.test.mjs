// node arcade/testes/engolido.test.mjs : code swallowed by a comment at the end of a long line. It happened twice in the lines we join by hand:
// everything after "//" is dead, the page still loads and no other test notices. Flags a comment whose text goes on as code.
import { readdirSync, readFileSync } from 'node:fs';
const raiz = new URL('../src/', import.meta.url), L = readdirSync(raiz, { recursive: true }).map(String).filter(f => f.endsWith('.js')); let ruins = 0;
const CODIGO = /[\w\])]\s*(?:[-+*\/|&?]{0,2}=(?!=|>))\s*[^;]{1,300};|\b(?:if|for|while)\s*\([^)]*\)\s*[\w{]|\b(?:const|let)\s+[\w{[]|\breturn\b[^.]*;/;
for (const f of L) readFileSync(new URL(f.replaceAll('\\', '/'), raiz), 'utf8').split('\n').forEach((t, i) => {
  const c = t.match(/(?:^|[;{}\s])\/\/ (.*)$/); if (!c || !t.slice(0, c.index).trim()) return; // whole-line comments may quote code
  if (CODIGO.test(c[1])) { ruins++; console.log(` FALHA ${f}:${i + 1}: ${c[1].slice(0, 160)}`); }
});
console.log(ruins ? ruins + ' FALHAS' : `TUDO OK (${L.length} arquivos)`); process.exit(ruins ? 1 : 0);
