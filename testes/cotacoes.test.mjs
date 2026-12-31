import test from 'node:test';
import assert from 'node:assert/strict';
import { cotarExterior } from '../lib/cotacoes.mjs';

// ALV é a Allianz na Alemanha (EUR) e a Autoliv nos EUA (USD).
const PRECOS = { 'ALV.DE': [300, 350, 'EUR'], ALV: [100, 120, 'USD'], AAPL: [200, 300, 'USD'], 'USDEUR=X': [0.9, 0.8, 'EUR'] };
const buscar = async (url) => {
  const u = new URL(url), p = PRECOS[decodeURIComponent(u.pathname.split('/').pop())];
  if (!p) return { ok: false, status: 404 };
  return { ok: true, json: async () => ({ chart: { result: [{ meta: { currency: p[2], regularMarketPrice: p[1], regularMarketTime: 1 }, indicators: { quote: [{ close: [p[0], null] }] } }] } }) };
};
const cotar = (ticker, ultimoPreco, moeda = 'EUR') => cotarExterior({ ticker, moeda, ultimoPreco, ultimaData: '2025-01-02T10:00:00Z' }, buscar);

test('escolhe a bolsa pelo preço pago e devolve em euro', async () => {
  assert.equal((await cotar('ALV', 298)).preco, 350);
  const aapl = await cotar('AAPL', 181);
  assert.deepEqual([aapl.preco, aapl.moeda], [240, 'EUR']);
});
test('fica sem cotação quando nenhum preço bate', async () => {
  assert.equal(await cotarExterior({ ticker: 'ALV', moeda: 'EUR', ultimoPreco: 40, ultimaData: '2025-02-02' }, buscar), null);
});
test('em dólar usa a cotação direta', async () => { assert.equal((await cotar('AAPL', 1, 'USD')).preco, 300); });
