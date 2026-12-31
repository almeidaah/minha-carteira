import test from 'node:test';
import assert from 'node:assert/strict';
import { validarBem } from '../lib/bens.mjs';
import { montar } from '../lib/carteira.mjs';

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
