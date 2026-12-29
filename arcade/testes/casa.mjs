// node --use-system-ca arcade/testes/casa.mjs   A friend at home finds my room through the real Supabase.
import { criarRede, sorteio } from '../src/rede.js'; import { criarCasa } from '../src/casa.js'; globalThis.document ??= { hidden: false, addEventListener() {}, removeEventListener() {} };
const eu = sorteio(8), amigo = sorteio(8), t0 = Date.now(), fim = (c, t) => { console.log(c ? '  ok  ' : ' FALHA ', t); process.exit(c ? 0 : 1); };
criarCasa({ eu, pagina: 'a', abrir: criarRede, sala: () => ({ c: 'TESTEA' }), achou() {} }).emSala();
criarCasa({ eu: amigo, pagina: 'b', abrir: criarRede, sala: () => null, achou: (c, a) => fim(c === 'TESTEA' && a.i === eu, `achou a sala em ${Date.now() - t0} ms`) }).procurar([{ i: eu, n: 'Bia', w: 'bolota' }]); setTimeout(() => fim(false, 'não achou em 20 s'), 20000);
