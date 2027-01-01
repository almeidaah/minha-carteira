import test from 'node:test';
import assert from 'node:assert/strict';
import { precoBitcoin } from '../lib/cotacoes.mjs';
import { montar } from '../lib/carteira.mjs';

const BOAS = {
  'api.coinbase.com': { data: { amount: '100' } },
  'mempool.space': { USD: 200 },
  'query1.finance.yahoo.com': { chart: { result: [{ meta: { currency: 'USD', regularMarketPrice: 300, regularMarketTime: 1 } }] } },
};
// "ruins" diz o que acontece em cada site: um status de erro, um corpo estranho ou "trava".
function rede(ruins = {}) {
  const vistos = [];
  const buscar = async (url, { signal }) => {
    const host = new URL(url).host, ruim = ruins[host];
    if (!vistos.includes(host)) vistos.push(host);
    if (ruim === 'trava') return new Promise((_, erro) => signal.addEventListener('abort', () => erro(signal.reason)));
    if (ruim === 'rede') throw new TypeError('Failed to fetch');
    if (typeof ruim === 'number') return { ok: false, status: ruim };
    return { ok: true, json: async () => ruim ?? BOAS[host] };
  };
  return { buscar, vistos };
}

test('com a primeira fonte boa, as outras nem são consultadas', async () => {
  const { buscar, vistos } = rede();
  assert.equal((await precoBitcoin(buscar)).preco, 100);
  assert.deepEqual(vistos, ['api.coinbase.com']);
});
test('se a primeira recusa, a segunda responde na hora', async () => {
  for (const ruim of [429, 503, {}, { data: { amount: 'x' } }]) {
    const t = Date.now();
    assert.equal((await precoBitcoin(rede({ 'api.coinbase.com': ruim }).buscar)).preco, 200);
    assert.ok(Date.now() - t < 1000);
  }
});
test('se a primeira trava, a segunda entra depois da espera', async () => {
  assert.equal((await precoBitcoin(rede({ 'api.coinbase.com': 'trava' }).buscar, 50)).preco, 200);
});
test('se as duas primeiras falham, a terceira responde', async () => {
  assert.equal((await precoBitcoin(rede({ 'api.coinbase.com': 'trava', 'mempool.space': 500 }).buscar, 50)).preco, 300);
  assert.equal((await precoBitcoin(rede({ 'api.coinbase.com': 'rede', 'mempool.space': 'trava' }).buscar, 50)).preco, 300);
});
test('se todas recusam, avisa em vez de inventar um preço', async () => {
  await assert.rejects(precoBitcoin(rede({ 'api.coinbase.com': 429, 'mempool.space': 429, 'query1.finance.yahoo.com': 502 }).buscar));
});
test('o aviso cita o Bitcoin uma vez só, mesmo com duas contas', async () => {
  const conta = (id) => ({ id, rotulo: id, mascara: '', dados: { saldo: 1, consultadoEm: '2027-01-01T00:00:00Z', transacoes: [{ id, btc: 1, data: null }] } });
  const r = await montar({ bitcoin: [conta('a'), conta('b')], b3: null, revolut: null }, { cambio: async () => ({ preco: 5 }), cotarBitcoin: async () => null });
  assert.ok(r.avisos.includes('Sem valor em reais agora, fora do total: BTC.'));
});
