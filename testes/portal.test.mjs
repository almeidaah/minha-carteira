import test from 'node:test';
import assert from 'node:assert/strict';
import { criarPortal } from '../lib/portal.mjs';
import { consultarConta } from '../lib/bitcoin.mjs';
import { horaDe } from '../lib/bitcoin-medio.mjs';

const ZPUB = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs'; // exemplo público da especificação BIP84

test('abre sempre em branco', async () => {
  const c = await criarPortal()('GET', 'carteira');
  assert.deepEqual([c.arquivo, c.posicoes, c.bens], [{ salvoEm: null, pendente: false, vazia: true }, [], []]);
});
test('se a rede falhar, mostra o último saldo que veio no arquivo', async () => {
  const dados = { saldo: 0.5, transacoes: [{ id: 'a', data: '2024-01-01T00:00:00.000Z', confirmada: true, btc: 0.5 }], consultadoEm: '2026-01-01T10:00:00.000Z' };
  const ler = async (consultar, ultimoBtc) => {
    const portal = criarPortal({ inicial: { carteira: { bitcoin: [{ id: 'x', chave: ZPUB, rotulo: 'T' }], ultimoBtc, precosBtc: { [horaDe(dados.transacoes[0].data)]: 42000 } } }, consultar });
    await portal('GET', 'carteira');
    return portal('GET', 'carteira'); // a segunda leitura já vê o resultado da atualização por trás
  };
  const bom = await ler(async () => dados), ruim = await ler(async () => { throw new Error('fora do ar.'); }, { x: dados });
  assert.equal(bom.fontes.bitcoin[0].saldo, 0.5);
  assert.equal(ruim.fontes.bitcoin[0].saldo, 0.5);
  assert.deepEqual([bom.medioBtc, ruim.medioBtc], [42000, 42000]);
  assert.match(ruim.avisos[0], /último saldo lido/);
});
test('com saldo guardado, não espera a rede', async () => {
  const carteira = { bitcoin: [{ id: 'x', chave: ZPUB, rotulo: 'T' }], ultimoBtc: { x: { saldo: 0.3, transacoes: [], consultadoEm: '2026-01-01T10:00:00.000Z' } } };
  let chamadas = 0;
  const portal = criarPortal({ inicial: { carteira }, consultar: () => { chamadas++; return new Promise(() => {}); } });
  for (let i = 0; i < 2; i++) assert.equal((await portal('GET', 'carteira')).fontes.bitcoin[0].saldo, 0.3);
  assert.equal(chamadas, 1);
});
test('tenta de novo quando os servidores recusam', async () => {
  let n = 0;
  const r = await consultarConta('k', async () => (++n < 5 ? { ok: false, status: 503 } : { ok: true, json: async () => ({ balance: '100000000', totalPages: 1, transactions: [] }) }), 1);
  assert.deepEqual([r.saldo, n], [1, 5]);
});
