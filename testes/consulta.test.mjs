import test from 'node:test';
import assert from 'node:assert/strict';
import { consultar } from '../lib/consulta.mjs';

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/PETR4.SA?range=1d&interval=1d';
const TREZOR = `https://btc1.trezor.io/api/v2/xpub/${encodeURIComponent(`tr(xpub${'A'.repeat(107)}/<0;1>/*)`)}?details=txs&tokens=used&pageSize=200&page=1`;
const pedir = (url, cabecalhos = {}, buscar = async () => new Response('{"ok":1}')) => consultar(new Request('https://site.exemplo/api/consulta', {
  method: 'POST', body: JSON.stringify({ url }), headers: { origin: 'https://site.exemplo', host: 'site.exemplo', 'x-carteira': '1', ...cabecalhos } }), buscar);

test('repassa só as perguntas do portal, sem guardar a resposta', async () => {
  for (const url of [YAHOO, YAHOO.replace('PETR4.SA', 'USDBRL%3DX'), TREZOR]) {
    const vistas = [], r = await pedir(url, {}, async (u, o) => { vistas.push([u, Object.keys(o.headers)]); return new Response('{"ok":1}'); });
    assert.deepEqual([r.status, await r.json(), r.headers.get('cache-control')], [200, { ok: 1 }, 'no-store']);
    assert.deepEqual(vistas, [[url, ['accept', 'user-agent']]]);
  }
});
test('recusa outros endereços e outros sites', async () => {
  const nunca = async () => { throw new Error('não devia consultar'); };
  for (const url of ['http://localhost/', 'https://exemplo.com/', `${YAHOO}#x`, YAHOO.replace('PETR4.SA', '..%2F..'), YAHOO.replace('yahoo.com', 'yahoo.com.mau.com'), TREZOR.replace('/xpub/', '/address/'), 5, undefined]) assert.equal((await pedir(url, {}, nunca)).status, 400, String(url));
  assert.equal((await pedir(YAHOO, { origin: 'https://outro.exemplo' }, nunca)).status, 403);
  assert.equal((await pedir(YAHOO, { 'x-carteira': '' }, nunca)).status, 403);
  assert.equal((await pedir(YAHOO, {}, nunca)).status, 502 );
});
