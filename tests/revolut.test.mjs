import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPosicoes, juntar, lerExtrato } from '../lib/revolut.mjs';
import { numero } from '../lib/spreadsheet.mjs';

const CAB = 'Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate\n';
const ler = (corpo) => lerExtrato(Buffer.from(CAB + corpo));

test('números em formato americano, brasileiro e com moeda', () => {
  assert.deepEqual(['USD 1,234.56', 'US$1.234,56', '-$5', '0,5', '1,000', 'EUR 12.5', '', '1.5E-3', '1.234.567'].map(numero),
    [1234.56, 1234.56, -5, 0.5, 1000, 12.5, null, 0.0015, 1234567]);
});

test('compra, venda e preço médio', () => {
  const { eventos } = ler(`2025-01-02T10:00:00.000Z,AAPL,BUY - MARKET,2,USD 100,USD 200,USD,1
2025-02-02T10:00:00.000Z,AAPL,BUY - LIMIT,2,USD 200,"USD 400",USD,1
2025-03-02T10:00:00.000Z,AAPL,SELL - MARKET,1,USD 300,USD 300,USD,1
2025-03-03T10:00:00.000Z,AAPL,DIVIDEND,,,USD 1.5,USD,1
2025-03-03T10:00:00.000Z,,CASH TOP-UP,,,USD 1000,USD,1`);
  const { posicoes, avisos } = calcularPosicoes(eventos);
  assert.equal(posicoes[0].quantidade, 3);
  assert.equal(posicoes[0].custo / 3, 150);
  assert.deepEqual(avisos, []);
  assert.deepEqual(eventos.map((e) => e.tipo), ['compra', 'compra', 'venda', 'dividendo', 'caixa']);
});

test('reimportar não duplica, mas repetições no mesmo arquivo ficam', () => {
  const l = '2025-01-02T10:00:00.000Z,VOO,BUY - MARKET,1,USD 500,USD 500,USD,1\n';
  const a = juntar([], ler(l + l).eventos);
  assert.equal(a.adicionados, 2);
  assert.equal(juntar(a.eventos, ler(l + l + l.replace('01-02', '04-02')).eventos).adicionados, 1);
});

test('avisa quando falta histórico e recusa arquivo errado', () => {
  const { eventos } = ler('2025-01-02T10:00:00.000Z,TSLA,SELL - MARKET,1,USD 300,USD 300,USD,1');
  assert.match(calcularPosicoes(eventos).avisos[0], /histórico completo/);
  assert.throws(() => lerExtrato(Buffer.from('Income from Sells\nDate acquired,Date sold,Symbol')), /Não reconheci/);
  assert.throws(() => lerExtrato(Buffer.from('%PDF-1.7')), /PDF/);
});
