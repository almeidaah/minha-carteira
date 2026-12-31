import test from 'node:test';
import assert from 'node:assert/strict';
import { cotarB3 } from '../lib/cotacoes.mjs';

const resposta = (preco) => ({ ok: true, json: async () => ({ chart: { result: [{ meta: { regularMarketPrice: preco, currency: 'BRL', regularMarketTime: 1 } }] } }) });

test('se a primeira conexão trava, a segunda responde e a travada é cancelada', async () => {
  let n = 0, cancelada = false;
  const buscar = (_, { signal }) => (++n > 1 ? Promise.resolve(resposta(10)) : new Promise((_ok, erro) => signal.addEventListener('abort', () => { cancelada = true; erro(signal.reason); })));
  const t = Date.now(), r = await cotarB3('LENT3', buscar);
  assert.deepEqual([r.preco, n, cancelada], [10, 2, true]);
  assert.ok(Date.now() - t < 3000);
});
test('resposta de erro não é repetida', async () => {
  let n = 0;
  assert.equal(await cotarB3('ERRO3', async () => { n++; return { ok: false, status: 404 }; }), null);
  assert.equal(n, 1);
});
