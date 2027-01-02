import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularMedio, precosQueFaltam } from '../lib/bitcoin-average.mjs';

const t = (id, dia, btc) => ({ id, data: `2025-01-${dia}T10:20:00.000Z`, btc });
const conta = (saldo, ...transacoes) => ({ dados: { saldo, transacoes } });
const PRECOS = { '2025-01-01T10': 100, '2025-01-02T10': 200, '2025-01-04T10': 999 };

test('junta as contas, e a saída não muda a média', () => {
  assert.equal(calcularMedio([conta(0.5, t('a', '01', 1), t('c', '03', -0.5)), conta(1, t('b', '02', 1))], PRECOS), 150);
});
test('transferência entre contas não conta como compra', () => {
  const m = calcularMedio([conta(0.4, t('a', '01', 1), t('x', '04', -0.6)), conta(0.59, t('x', '04', 0.59))], PRECOS);
  assert.ok(Math.abs(m - 100) < 1e-9);
});
test('não mostra média quando falta preço, conta ou o saldo não bate', () => {
  assert.equal(calcularMedio([conta(1, t('a', '09', 1))], PRECOS), null);
  assert.equal(calcularMedio([conta(1, t('a', '01', 1)), { erro: 'x' }], PRECOS), null);
  assert.equal(calcularMedio([conta(2, t('a', '01', 1))], PRECOS), null);
});
test('busca só o que falta e usa a segunda fonte se a primeira falhar', async () => {
  const urls = [];
  const buscar = async (u) => { urls.push(u); return u.includes('coinbase') ? { ok: false } : { ok: true, json: async () => ({ chart: { result: [{ indicators: { quote: [{ close: [321] }] } }] } }) }; };
  assert.deepEqual(await precosQueFaltam([conta(2, t('a', '01', 1), t('z', '09', 1), t('s', '10', -1))], PRECOS, buscar), { '2025-01-09T10': 321 });
  assert.equal(urls.length, 2);
});
