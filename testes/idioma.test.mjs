import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { lerValor, mudarIdioma, t, traduzir } from '../publico/idioma.js';
import { MENSAGENS, TELA } from '../publico/ingles.js';

const ler = (arquivo) => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');
// Troca cada ${…} por {0}, {1}…, contando as chaves, porque pode haver um modelo dentro do outro.
function modelo(fonte, i) {
  let chave = '', n = 0;
  for (; fonte[i] !== '`'; i++) {
    if (fonte[i] !== '$' || fonte[i + 1] !== '{') { chave += fonte[i]; continue; }
    let fundo = 0;
    for (i++; ; i++) { if (fonte[i] === '{') fundo++; if (fonte[i] === '}' && !--fundo) break; }
    chave += `{${n++}}`;
  }
  return chave;
}
const modelos = (fonte, antes) => [...fonte.matchAll(antes)].map((m) => modelo(fonte, m.index + m[0].length));
const faltam = (chaves, dicionario) => [...new Set(chaves)].filter((k) => !Object.hasOwn(dicionario, k));

test('todo texto fixo da página tem tradução', () => {
  const pagina = ler('publico/index.html'), corpo = pagina.slice(pagina.indexOf('<body')).replace(/<div class="idioma".*?<\/div>/s, ''), marcado = /<(\w+)[^>]* data-t[^>]*>(.*?)<\/\1>/gs;
  const chaves = [pagina.match(/<title>(.*?)</)[1], ...[...corpo.matchAll(marcado)].map((m) => m[2]), ...[...corpo.matchAll(/ (?:aria-label|title|placeholder)="([^"]+)"/g)].map((m) => m[1])];
  assert.ok(chaves.length > 80);
  assert.deepEqual(faltam(chaves, TELA), []);
  const soltos = corpo.replace(marcado, '').replace(/<[^>]+>/g, '\n').split('\n').map((s) => s.trim()).filter((s) => /\p{L}{2}/u.test(s));
  assert.deepEqual([...new Set(soltos)], ['US$', 'Bitcoin', 'Revolut', '__VERSAO__', 'GitHub']);
});
test('todo texto montado pela página tem tradução', () => {
  const fonte = ler('publico/app.js');
  const chaves = [...[...fonte.matchAll(/\bt\('([^']+)'\)/g)].map((m) => m[1]), ...modelos(fonte, /\bt`/g), ...fonte.match(/const ORDEM = \[(.*?)\]/)[1].match(/[^',[\]]{2,}/g), 'Tesouro Direto'];
  assert.ok(chaves.length > 100);
  assert.deepEqual(faltam(chaves, TELA), []);
});
test('todo erro dos cálculos tem tradução', () => {
  const internos = ['grande', 'sem preço', 'selo', 'HTTP {0}'], chaves = [];
  for (const arquivo of readdirSync(new URL('../lib/', import.meta.url))) {
    const fonte = ler(`lib/${arquivo}`);
    chaves.push(...[...fonte.matchAll(/new (?:Error|ErroDeEntrada)\([^'`)]*'([^']+)'(?: : '([^']+)')?/g)].flatMap((m) => [m[1], m[2]]).filter((k) => k && k !== 'PasswordException'), ...modelos(fonte, /new (?:Error|ErroDeEntrada)\(`/g), ...modelos(fonte, /avisos\.add\(`/g));
  }
  assert.ok(chaves.length > 35);
  assert.deepEqual(faltam(chaves, MENSAGENS).filter((k) => !internos.includes(k)), []);
});
test('as traduções usam os mesmos valores do original', () => {
  const valores = (s) => (s.match(/\{\d+\}/g) ?? []).sort().join();
  for (const [pt, en] of [...Object.entries(TELA), ...Object.entries(MENSAGENS)]) assert.equal(valores(en), valores(pt), pt);
});
test('traduz avisos prontos, inclusive um dentro do outro, e mantém nomes próprios', () => {
  mudarIdioma('en');
  try {
    assert.equal(traduzir('Conta: Não consegui consultar a rede Bitcoin (o servidor respondeu 403). Mostrando o último saldo lido, de 31/12/2026, 19:14.'), 'Conta: Could not reach the Bitcoin network (the server answered 403). Showing the last balance read, from 31/12/2026, 19:14.');
    assert.equal(traduzir('Conta: Não consegui consultar a rede Bitcoin (tempo esgotado). Essa conta está fora do total por enquanto.'), 'Conta: Could not reach the Bitcoin network (timed out). This account is left out of the total for now.');
    assert.equal(traduzir('13 papéis · vence de 10/10/2028 a 14/11/2028'), '13 holdings · due from 10/10/2028 to 14/11/2028');
    assert.equal(traduzir('A soma de Renda Fixa não bate com o total escrito no Excel, então não importei nada.'), 'The sum of Fixed income does not match the total written in the Excel file, so nothing was imported.');
    assert.equal(traduzir('PETROLEO BRASILEIRO S.A.'), 'PETROLEO BRASILEIRO S.A.');
    assert.equal(t`Extrato de ${'31/12/2026'}`, 'Statement from 31/12/2026');
  } finally { mudarIdioma('pt'); }
  assert.equal(t`Extrato de ${'31/12/2026'}`, 'Extrato de 31/12/2026');
  assert.equal(traduzir('vence em 10/10/2028'), 'vence em 10/10/2028');
});
test('lê valores digitados do jeito brasileiro e do jeito inglês', () => {
  for (const [s, n] of [['450000', 450000], ['450.000', 450000], ['450.000,50', 450000.5], ['450000.50', 450000.5], ['1.234.567', 1234567], ['', null]]) assert.equal(lerValor(s), n, s);
  mudarIdioma('en');
  try { for (const [s, n] of [['450000', 450000], ['450,000', 450000], ['450,000.50', 450000.5], ['1,234,567', 1234567], ['450.000', 450000], ['450.000,50', 450000.5], ['450,5', 450.5], ['', null]]) assert.equal(lerValor(s), n, s); } finally { mudarIdioma('pt'); }
});
