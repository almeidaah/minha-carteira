import test from 'node:test';
import assert from 'node:assert/strict';
import { lerExtratoPdf, lerPosicoes } from '../lib/revolut-pdf.mjs';
import { montar } from '../lib/portfolio.mjs';

const extrato = (total = 'US$2,500.50') => ['Period 01 Nov 2026 - 30 Nov 2026', `Positions Value US$1 ${total}`, 'USD Portfolio breakdown', 'Symbol Company ISIN Quantity Price Value % of Portfolio',
  'AAPL Apple US0378331005 10.5 US$200 US$2,100 84%', 'BRK.B Berkshire Hathaway (Class B) US0846707026 1 US$400.50 US$400.50 16%', `Positions Value ${total} 100%`, 'Cash value -US$0.06 0%', 'USD Transactions',
  '01 Nov 2026 17:34:01 GMT NVO Trade - Market 40 US$41 Sell US$1,640 US$0 US$0', 'EUR Portfolio breakdown', 'Positions Value €0 0%', 'Cash value €0.30 100%'];

test('lê só as posições, em cada moeda, e o caixa', () => {
  const r = lerPosicoes(extrato());
  assert.equal(r.data, '2026-11-30');
  assert.deepEqual(r.posicoes.map((p) => [p.ticker, p.nome, p.quantidade, p.preco, p.valor]), [['AAPL', 'Apple', 10.5, 200, 2100], ['BRK.B', 'Berkshire Hathaway (Class B)', 1, 400.5, 400.5]]);
  assert.deepEqual(r.caixa, [{ moeda: 'USD', valor: -0.06 }, { moeda: 'EUR', valor: 0.3 }]);
});
test('não salva quando a soma não bate, falta o total ou o PDF é outro', async () => {
  assert.throws(() => lerPosicoes(extrato('US$9,999')), /não bate/);
  assert.throws(() => lerPosicoes(extrato().slice(0, 6)), /incompleto/);
  assert.throws(() => lerPosicoes(['Profit and loss']), /Não reconheci/);
  await assert.rejects(lerExtratoPdf(Buffer.from('%PDF-1.7 lixo')), /Não consegui abrir/);
});
test('usa o preço de hoje, não o do extrato', async () => {
  const cot = { par: async () => ({ preco: 0.9 }), cambio: async (m) => ({ preco: { USD: 5, EUR: 6 }[m] }), cotarExterior: async () => ({ preco: 300, moeda: 'USD' }) };
  const retrato = { data: '2026-11-30', caixa: [], posicoes: [{ ticker: 'AAPL', nome: 'Apple', quantidade: 2, preco: 200, valor: 400, moeda: 'USD' }] };
  const r = await montar({ bitcoin: [], b3: null, revolut: { eventos: [], retrato, atualizadoEm: '' } }, cot);
  assert.equal(r.posicoes[0].valorEUR, 540); // pelo par USD/EUR, não por real
  assert.equal(r.total, 540 * 6);
  assert.equal(r.posicoes[0].precoExtrato, 200);
});
