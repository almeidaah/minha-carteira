// Idioma da tela. O português é o texto original; o inglês vem de english.js. Os dados e o .money não mudam com o idioma.
import { MENSAGENS, TELA } from './english.js';

let idioma = 'pt';
export const idiomaAtual = () => idioma;
export const local = () => (idioma === 'en' ? 'en-GB' : 'pt-BR');
export function mudarIdioma(novo) { idioma = novo === 'en' ? 'en' : 'pt'; }

const preencher = (texto, valores) => texto.replace(/\{(\d+)\}/g, (_, i) => valores[i]);
export const chaveDe = (partes) => (typeof partes === 'string' ? partes : partes.reduce((a, p, i) => `${a}{${i - 1}}${p}`));

// t('Salvar') ou t`Extrato de ${data}`
export function t(partes, ...valores) {
  const chave = chaveDe(partes);
  return preencher(idioma === 'en' ? TELA[chave] ?? chave : chave, valores);
}

// As mensagens dos cálculos já chegam prontas em português: reconhece o modelo e traduz também o que vai dentro dele.
const MODELOS = Object.entries(MENSAGENS).filter(([k]) => k.includes('{')).map(([k, en]) => [new RegExp(`^${k.split(/\{\d+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`, 's'), en]);
export function traduzir(texto) {
  if (idioma !== 'en') return texto;
  if (Object.hasOwn(MENSAGENS, texto)) return MENSAGENS[texto];
  for (const [modelo, en] of MODELOS) {
    const m = texto.match(modelo);
    if (m) return preencher(en, m.slice(1).map(traduzir));
  }
  return texto;
}

// Aceita 450000, 450.000, 450.000,50 e 450000.50; em inglês, também 450,000 e 450,000.50.
export function lerValor(texto) {
  const s = texto.replace(/[^\d.,]/g, '');
  let n;
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) n = s.replace(/\./g, '');
  else if (idioma === 'en' && (/^\d{1,3}(,\d{3})+$/.test(s) || s.lastIndexOf('.') > s.indexOf(','))) n = s.replace(/,/g, '');
  else n = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return s && Number.isFinite(Number(n)) ? Number(n) : null;
}
