import test from 'node:test';
import assert from 'node:assert/strict';
import { validarBem } from '../lib/assets.mjs';
import { montar } from '../lib/portfolio.mjs';

test('imóvel soma em real e veículo é convertido de euro', async () => {
  const bens = [validarBem({ tipo: 'imovel', nome: ' Casa ', valor: 500000 }), validarBem({ tipo: 'veiculo', nome: 'Carro', valor: 20000 })];
  const r = await montar({ bitcoin: [], b3: null, revolut: null, bens }, { cambio: async (m) => ({ preco: { USD: 5, EUR: 6 }[m] }) });
  assert.equal(r.total, 500000 + 20000 * 6);
  assert.deepEqual(r.posicoes.map((p) => [p.ativo, p.classe, p.moeda]), [['Casa', 'Imóveis', 'BRL'], ['Carro', 'Veículos', 'EUR']]);
});
test('sem câmbio, o veículo fica fora do total com aviso', async () => {
  const r = await montar({ bitcoin: [], b3: null, revolut: null, bens: [validarBem({ tipo: 'veiculo', nome: 'Carro', valor: 1 })] }, { cambio: async () => null });
  assert.equal(r.total, 0);
  assert.match(r.avisos[0], /fora do total: Carro/);
});
test('recusa dados inválidos', () => {
  for (const b of [{}, { tipo: 'constructor', nome: 'x', valor: 1 }, { tipo: 'imovel', nome: ' ', valor: 1 }, { tipo: 'imovel', nome: 'x', valor: 0 }, { tipo: 'imovel', nome: 'x', valor: null }]) assert.throws(() => validarBem(b));
});

test('reserva em real, euro e dólar entra no total pela cotação do dia', async () => {
  const reserva = (moeda, valor) => validarBem({ tipo: 'reserva', nome: `Caixa ${moeda}`, moeda, valor });
  const bens = [reserva('BRL', 1000), reserva('EUR', 100), reserva('USD', 10)];
  const com = (USD, EUR) => montar({ bitcoin: [], b3: null, revolut: null, bens }, { cambio: async (m) => ({ preco: { USD, EUR }[m] }) });
  const r = await com(5, 6);
  assert.equal(r.total, 1000 + 600 + 50);
  assert.deepEqual(r.posicoes.map((p) => [p.classe, p.moeda, p.valorBRL]), [['Reservas', 'BRL', 1000], ['Reservas', 'EUR', 600], ['Reservas', 'USD', 50]]);
  assert.equal((await com(6, 7)).total, 1000 + 700 + 60);
});
test('sem câmbio, só a reserva em moeda estrangeira fica fora do total', async () => {
  const bens = [validarBem({ tipo: 'reserva', nome: 'A', moeda: 'BRL', valor: 7 }), validarBem({ tipo: 'reserva', nome: 'B', moeda: 'USD', valor: 7 })];
  const r = await montar({ bitcoin: [], b3: null, revolut: null, bens }, { cambio: async () => null });
  assert.equal(r.total, 7);
  assert.match(r.avisos[0], /fora do total: B\./);
});
test('reserva pede uma das três moedas e um nome', () => {
  for (const moeda of [undefined, 'GBP', 'constructor']) assert.throws(() => validarBem({ tipo: 'reserva', nome: 'x', valor: 1, moeda }), /real, euro ou dólar/);
  assert.throws(() => validarBem({ tipo: 'reserva', nome: ' ', valor: 1, moeda: 'EUR' }), /nome à reserva/);
  assert.equal('moeda' in validarBem({ tipo: 'imovel', nome: 'x', valor: 1, moeda: 'USD' }), false);
});
