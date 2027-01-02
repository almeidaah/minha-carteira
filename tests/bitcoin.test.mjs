import test from 'node:test';
import assert from 'node:assert/strict';
import { consultarConta } from '../lib/bitcoin.mjs';
import { ramosDe } from '../lib/addresses.mjs';

// Exemplos públicos das especificações BIP84 e BIP86.
const ZPUB = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const XPUB = 'xpub6BgBgsespWvERF3LHQu6CnqdvfEvtMcQjYrcRzx53QJjSxarj2afYWcLteoGVky7D3UKDP9QyrLprQ3VCECoY49yfdDEHGCtMMj92pReUsQ';
const primeiros = (chave) => { const [r, t] = ramosDe(chave); return [r(0), r(1), t(0)]; };

test('endereços iguais aos das especificações', () => {
  const bip84 = ['bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g', 'bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el'];
  assert.deepEqual(primeiros(ZPUB), bip84);
  const bip86 = ['bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr', 'bc1p4qhjn9zdvkux4e44uhx8tc55attvtyu358kutcqkudyccelu0was9fqzwh', 'bc1p3qkhfews2uk44qtvauqyr2ttdsw7svhkl9nkm9s9c3x4ax5h60wqwruhk7'];
  assert.deepEqual(primeiros(`tr([73c5da0a/86'/0'/0']${XPUB}/<0;1>/*)#abcdefgh`), bip86);
  assert.throws(() => ramosDe(`tr(${XPUB}/5'/*)`), /não suportado/);
});

const [receber, troco] = ramosDe(ZPUB);
const saida = (endereco, value) => ({ scriptpubkey_address: endereco, value });
const tx = (txid, vin, vout, block_time) => ({ txid, vin: vin.map((prevout) => ({ prevout })), vout, status: { confirmed: !!block_time, block_time } });
// 27 recebimentos no endereço 0 (duas páginas), uma saída com troco e um recebimento ainda não confirmado no endereço 19.
const TXS = [...Array.from({ length: 27 }, (_, i) => tx(`r${i}`, [saida('alguem', 5000)], [saida(receber(0), 1000)], 1_700_000_000 + i)),
  tx('s', [saida(receber(0), 1000)], [saida('outro', 600), saida(troco(0), 300)], 1_700_001_000), tx('p', [saida('alguem', 900)], [saida(receber(19), 700)])];
function explorador(url) {
  const [, endereco, txs, , ultima] = new URL(url).pathname.match(/\/address\/(\w+)(\/txs)?(\/chain\/(\w+))?$/);
  const lista = TXS.filter((t) => [...t.vin.map((v) => v.prevout), ...t.vout].some((s) => s.scriptpubkey_address === endereco)), certas = lista.filter((t) => t.status.confirmed).reverse();
  if (txs) return ultima ? certas.slice(certas.findIndex((t) => t.txid === ultima) + 1).slice(0, 25) : [...lista.filter((t) => !t.status.confirmed), ...certas.slice(0, 25)];
  const resumo = (l) => ({ tx_count: l.length, funded_txo_sum: l.flatMap((t) => t.vout).filter((s) => s.scriptpubkey_address === endereco).reduce((a, s) => a + s.value, 0),
    spent_txo_sum: l.flatMap((t) => t.vin).filter((v) => v.prevout.scriptpubkey_address === endereco).reduce((a, v) => a + v.prevout.value, 0) });
  return { address: endereco, chain_stats: resumo(certas), mempool_stats: resumo(lista.filter((t) => !t.status.confirmed)) };
}
test('soma recebimentos, saídas e troco, e nunca envia a chave', async () => {
  const urls = [], r = await consultarConta(ZPUB, async (url) => { urls.push(url); return { ok: true, json: async () => explorador(url) }; }, []);
  const sat = Object.fromEntries(r.transacoes.map((t) => [t.id, Math.round(t.btc * 1e8)]));
  assert.deepEqual([Math.round(r.saldo * 1e8), r.transacoes.length, sat.r0, sat.r26, sat.s, sat.p], [27000, 29, 1000, 1000, -700, 700]);
  assert.equal(r.transacoes.find((t) => t.id === 'p').data, null);
  assert.ok(urls.some((u) => u.includes(receber(39))), 'continua 20 endereços depois do último usado');
  assert.doesNotMatch(urls.join(), /[xyz]pub/);
});
test('quando um servidor recusa, usa o outro; se todos recusam, explica sem mostrar endereço', async () => {
  const vazio = (url) => ({ ok: true, json: async () => ({ address: url.split('/').at(-1), chain_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 }, mempool_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 } }) });
  assert.equal((await consultarConta(ZPUB, async (u) => (u.includes('mempool.space') ? { ok: false, status: 429 } : vazio(u)), [])).saldo, 0);
  let n = 0;
  assert.equal((await consultarConta(ZPUB, async (u) => (++n < 9 ? { ok: false, status: 429 } : vazio(u)), [1, 1])).saldo, 0);
  await assert.rejects(consultarConta(ZPUB, async () => ({ ok: false, status: 429 }), [1]), (e) => /respondeu 429/.test(e.message) && !/bc1|pub/.test(e.message));
});
test('se o primeiro servidor trava, o segundo responde sem esperar o fim do prazo', async () => {
  const t0 = Date.now();
  const vazio = (url) => ({ ok: true, json: async () => ({ address: url.split('/').at(-1), chain_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 }, mempool_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 } }) });
  let travou = false;
  const r = await consultarConta(ZPUB, (u, { signal }) => {
    if (travou || u.includes('blockstream')) return Promise.resolve(vazio(u));
    travou = true;
    return new Promise((_, erro) => signal.addEventListener('abort', () => erro(signal.reason)));
  }, []);
  assert.equal(r.saldo, 0);
  assert.ok(Date.now() - t0 < 5000);
});
