import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { lerExtrato } from '../lib/revolut.mjs';

function zip(arquivos) {
  const locais = [], central = []; let pos = 0;
  for (const [nome, texto] of Object.entries(arquivos)) {
    const n = Buffer.from(nome), bruto = Buffer.from(texto), d = deflateRawSync(bruto);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(8, 8); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(bruto.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(bruto.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    locais.push(l, n, d); central.push(c, n); pos += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(central), f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50); f.writeUInt16LE(central.length / 2, 8); f.writeUInt16LE(central.length / 2, 10); f.writeUInt32LE(cd.length, 12); f.writeUInt32LE(pos, 16);
  return Buffer.concat([...locais, cd, f]);
}

test('lê extrato em Excel, com linhas e células vazias', () => {
  const nomes = ['Date', 'Ticker', 'Type', 'Quantity', 'Price per share', 'Total Amount', 'Currency', 'FX Rate', 'AAPL', 'BUY - MARKET'];
  const cab = nomes.slice(0, 8).map((_, i) => `<c r="${String.fromCharCode(65 + i)}1" t="s"><v>${i}</v></c>`).join('');
  const r = lerExtrato(zip({
    'xl/sharedStrings.xml': `<sst>${nomes.map((n) => `<si><t>${n}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1">${cab}</row><row r="2"/><row r="3"><c r="A3" s="1"><v>45658.5</v></c><c r="B3" t="s"><v>8</v></c><c r="C3" t="s"><v>9</v></c><c r="D3"><v>1.5</v></c><c r="E3" s="2"/><c r="F3" t="inlineStr"><is><t>USD 300</t></is></c><c r="G3" t="inlineStr"><is><t>USD</t></is></c></row></sheetData></worksheet>`,
  }));
  assert.deepEqual(r.eventos[0], { data: '2025-01-01T12:00:00.000Z', ticker: 'AAPL', tipo: 'compra', tipoOriginal: 'BUY - MARKET', quantidade: 1.5, preco: null, total: 300, moeda: 'USD' });
});
