import test from 'node:test';
import assert from 'node:assert/strict';
import { criarPortal } from '../lib/portal.mjs';
import { diaLocal, guardarFoto, resumir, tirarFoto } from '../lib/evolucao.mjs';

const carteira = (extra = {}) => ({ total: 30, dolar: 5, euro: 6, avisos: [], fontes: { bitcoin: [] }, posicoes: [
  { classe: 'Imóveis', ativo: '=Casa', nome: '', quantidade: 1, preco: null, moeda: 'BRL', valorBRL: 20 }, { classe: 'Bitcoin', ativo: 'BTC', nome: 'T', quantidade: 0.1, preco: 20, moeda: 'USD', valorBRL: 10 }], ...extra });

test('grava total e classes; no mesmo dia substitui; fica em ordem de data', () => {
  const fotos = [];
  assert.equal(guardarFoto(fotos, tirarFoto(carteira(), new Date(2027, 1, 1, 23, 30))), false);
  guardarFoto(fotos, tirarFoto(carteira(), new Date(2027, 0, 1, 0, 10)));
  assert.equal(guardarFoto(fotos, tirarFoto(carteira({ total: 99 }), new Date(2027, 1, 1, 8))), true);
  assert.deepEqual(resumir(fotos).map((f) => [f.data, f.total, f.classes.Bitcoin]), [['2027-01-01', 30, 10], ['2027-02-01', 99, 10]]);
});
test('não grava total incompleto nem carteira vazia', () => {
  assert.throws(() => tirarFoto(carteira({ fontes: { bitcoin: [{ rotulo: 'Conta A', saldo: null }] } })), /Conta A/);
  assert.throws(() => tirarFoto(carteira({ posicoes: [{ ativo: 'VICI', valorBRL: null }] })), /VICI/);
  assert.throws(() => tirarFoto(carteira({ posicoes: [] })), /nada na carteira/);
});
test('pelo portal: grava, lista e apaga', async () => {
  const portal = criarPortal();
  await assert.rejects(portal('POST', 'evolucao'), /nada na carteira/);
  await portal('POST', 'bens', JSON.stringify({ tipo: 'imovel', nome: 'Casa', valor: 1000 }));
  assert.deepEqual(await portal('POST', 'evolucao'), { data: diaLocal(), substituiu: false });
  assert.equal((await portal('POST', 'evolucao')).substituiu, true);
  const { fotos } = await portal('GET', 'evolucao');
  assert.deepEqual(fotos.map((f) => [f.total, f.classes]), [[1000, { 'Imóveis': 1000 }]]);
  await portal('DELETE', `evolucao?data=${diaLocal()}`);
  assert.deepEqual((await portal('GET', 'evolucao')).fotos, []);
});
