import test from 'node:test';
import assert from 'node:assert/strict';
import { lerPosicao } from '../lib/b3-position-excel.mjs';
import { montar, proventosB3 } from '../lib/portfolio.mjs';

const ACOES = 'Produto;Instituição;Conta;Código de Negociação;CNPJ da Empresa;Quantidade;Preço de Fechamento;Valor Atualizado';
const FIXA = 'Produto;Instituição;Emissor;Código;Indexador;Vencimento;Quantidade;Valor Atualizado MTM;Valor Atualizado CURVA;Valor Atualizado FECHAMENTO';
const posicao = (...linhas) => lerPosicao(Buffer.from(linhas.join('\n')));
const FIXAS = [FIXA, 'CDB - BANCO S;S;S;C1;DI;14/11/2028;15000;-;17512.61;-', 'CDB - BANCO S;S;S;C2;DI;10/10/2028;5585;-;6615.55;-', 'CRI - RIZA;B;R;C3;-;24/09/2029;-;-;-;467.43', ' ;;;;;;;;Total;Total', ' ;;;;;;;;24595.59;24595.59'];

test('Posição: soma conferida, papel sem quantidade fora e nenhum número de conta', async () => {
  const r = posicao(ACOES, 'BPAC11 - BTG;BTG;999888;BPAC11;1;75;55.16;4137', ' ;;;;;;;Total', ' ;;;;;;;4137', ...FIXAS);
  assert.deepEqual(r.posicoes.map((p) => [p.grupo, p.codigo, p.quantidade, p.valor]), [['Ações', 'BPAC11', 75, 4137], ['Renda Fixa', '', 15000, 17512.61], ['Renda Fixa', '', 5585, 6615.55]]);
  assert.deepEqual(r.semQuantidade, [{ produto: 'CRI - RIZA', valor: 467.43 }]);
  assert.doesNotMatch(JSON.stringify(r), /999888/);
  const cot = { cambio: async () => ({ preco: 5 }), cotarB3: async () => ({ preco: 60 }) };
  const c = await montar({ bitcoin: [], revolut: null, b3: { posicoes: r.posicoes, movimentacoes: [], dataCarga: null, atualizadoEm: '' } }, cot);
  assert.deepEqual(c.posicoes.map((p) => [p.ativo, p.nome, Math.round(p.valorBRL * 100)]), [['CDB - BANCO S', '2 papéis · vence de 10/10/2028 a 14/11/2028', 2412816], ['BPAC11', 'BTG', 450000]]);
});

test('Posição recusada quando a soma não bate, falta o total ou a aba é desconhecida', () => {
  assert.throws(() => posicao(...FIXAS.slice(0, -1), ' ;;;;;;;;999;999'), /não bate/);
  assert.throws(() => posicao(...FIXAS.slice(0, -2)), /não bate/);
  assert.throws(() => posicao('Entrada/Saída;Data;Movimentação', 'Credito;1;2'), /Envie o Excel de Posição/);
  assert.throws(() => posicao('Produto;Instituição;Quantidade;Outra', 'A;B;1;2'), /não conheço/);
});

test('provento é só dinheiro novo', () => {
  const m = (sentido, tipo, produto, valor) => ({ data: '2025-08-18', sentido, tipo, produto, valor });
  const p = proventosB3([m('credito', 'Reembolso', 'TRXF11 - TRX', 50), m('debito', 'PAGAMENTO DE JUROS', 'CDB - CDB422 - BANCO', 602), m('debito', 'Dividendo', 'PETR4 - PETRO', 10),
    m('credito', 'Dividendo - Transferido', 'TAEE11 - TAESA', 289), m('credito', 'AMORTIZACAO PROGRAMADA', 'CRI - 21L - RIZA', 138), m('credito', 'Leilão de Fração', 'FLRY3 - FLEURY', 7)]);
  assert.deepEqual(p.map((x) => [x.ativo, x.valor]), [['TRXF11', 50], ['CDB CDB422', 602], ['PETR4', -10]]);
});
