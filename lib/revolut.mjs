// Lê o extrato de ações ("Account statement") exportado do app da Revolut.
import { lerPlanilha, numero } from './spreadsheet.mjs';

const limpar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const COLUNAS = {
  data: ['date', 'data', 'data e hora'],
  ticker: ['ticker', 'symbol', 'simbolo', 'ativo', 'codigo'],
  tipo: ['type', 'tipo'],
  quantidade: ['quantity', 'quantidade'],
  preco: ['price per share', 'preco por acao', 'preco por unidade'],
  total: ['total amount', 'valor total', 'montante total', 'total'],
  moeda: ['currency', 'moeda'],
};

function dataIso(v) {
  const s = String(v).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Math.round((Number(s) - 25569) * 86400_000)).toISOString();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[ ,T]+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}T${br[4] ?? '00'}:${br[5] ?? '00'}:${br[6] ?? '00'}.000Z`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function classificar(tipo) {
  const t = limpar(tipo);
  if (/^(buy|compra)/.test(t)) return 'compra';
  if (/^(sell|venda)/.test(t)) return 'venda';
  if (/split|desdobramento|grupamento/.test(t)) return 'desdobramento';
  if (/(dividend|dividendo).*(tax|imposto)|(tax|imposto).*dividend/.test(t)) return 'imposto';
  if (/^dividend/.test(t)) return 'dividendo';
  if (/top-?up|withdrawal|fee|refund|deposito|retirada|saque|taxa|reembolso/.test(t)) return 'caixa';
  if (/^transfer/.test(t)) return 'transferencia';
  return 'outro';
}

export function lerExtrato(buffer) {
  const linhas = lerPlanilha(buffer);
  let indices, inicio = -1;
  for (let i = 0; i < Math.min(linhas.length, 30) && inicio < 0; i++) {
    const nomes = linhas[i].map(limpar);
    const achados = Object.fromEntries(Object.entries(COLUNAS).map(([k, op]) => [k, nomes.findIndex((n) => op.includes(n))]));
    if (['data', 'ticker', 'tipo', 'quantidade', 'total'].every((k) => achados[k] >= 0)) { indices = achados; inicio = i + 1; }
  }
  if (inicio < 0) {
    throw new Error('Não reconheci as colunas desse arquivo. Exporte o "Account statement" (extrato da conta) de ações em Excel ou CSV, não o de lucros e perdas.');
  }
  const eventos = [], ignoradas = [];
  linhas.slice(inicio).forEach((l, i) => {
    const pegar = (k) => (indices[k] >= 0 ? l[indices[k]] ?? '' : '');
    const data = dataIso(pegar('data')), tipoOriginal = String(pegar('tipo')).trim();
    const tipo = classificar(tipoOriginal), ticker = String(pegar('ticker')).trim().toUpperCase();
    const quantidade = numero(pegar('quantidade')), total = numero(pegar('total'));
    const negocio = tipo === 'compra' || tipo === 'venda';
    if (!data || !tipoOriginal || (negocio && !(ticker && quantidade && total !== null))) { ignoradas.push(inicio + i + 1); return; }
    const moeda = (String(pegar('moeda')).trim() || String(pegar('total')).match(/[A-Z]{3}/)?.[0] || 'USD').toUpperCase();
    eventos.push({ data, ticker, tipo, tipoOriginal, quantidade, preco: numero(pegar('preco')), total, moeda });
  });
  if (!eventos.length) throw new Error('O arquivo não tem nenhuma operação que eu consiga ler.');
  return { eventos, ignoradas };
}

const assinatura = (e) => [e.data, e.ticker, e.tipoOriginal.toUpperCase(), e.quantidade, e.total, e.moeda].join('|');

// Junta um extrato novo ao que já existe. Linhas iguais em arquivos diferentes contam uma vez;
// linhas repetidas dentro do mesmo arquivo são operações distintas e ficam.
export function juntar(existentes, novos) {
  const contar = (lista) => lista.reduce((m, e) => m.set(assinatura(e), (m.get(assinatura(e)) ?? 0) + 1), new Map());
  const tem = contar(existentes), vistos = new Map(), saida = [...existentes];
  let adicionados = 0;
  for (const e of novos) {
    const k = assinatura(e), n = (vistos.get(k) ?? 0) + 1;
    vistos.set(k, n);
    if (n > (tem.get(k) ?? 0)) { saida.push(e); adicionados++; }
  }
  return { eventos: saida.sort((a, b) => a.data.localeCompare(b.data)), adicionados };
}

export function calcularPosicoes(eventos) {
  const ativos = new Map(), avisos = new Set();
  for (const e of eventos) {
    if (!e.ticker) continue;
    if (e.tipo === 'outro') { avisos.add(`${e.ticker}: o evento "${e.tipoOriginal}" não foi considerado no cálculo.`); continue; }
    if (!['compra', 'venda', 'desdobramento'].includes(e.tipo)) continue;
    const a = ativos.get(e.ticker) ?? { ticker: e.ticker, moeda: e.moeda, quantidade: 0, custo: 0, ultimoPreco: null, ultimaData: null, incompleto: false };
    ativos.set(e.ticker, a);
    const q = e.tipo === 'desdobramento' ? e.quantidade ?? 0 : Math.abs(e.quantidade);
    if (e.tipo === 'compra') { a.quantidade += q; a.custo += Math.abs(e.total); }
    else if (e.tipo === 'venda') {
      if (q > a.quantidade + 1e-6) a.incompleto = true;
      const medio = a.quantidade > 0 ? a.custo / a.quantidade : 0;
      a.quantidade = Math.max(0, a.quantidade - q);
      a.custo = a.quantidade * medio;
    } else {
      // No extrato, a quantidade do desdobramento é a diferença de ações, com custo zero.
      a.quantidade += q;
      avisos.add(`${e.ticker}: houve desdobramento. Confira a quantidade com o app da Revolut.`);
    }
    if (a.quantidade < 1e-8) { a.quantidade = 0; a.custo = 0; }
    if (e.tipo !== 'desdobramento') { a.ultimoPreco = Math.abs(e.preco ?? e.total / q); a.ultimaData = e.data; }
  }
  for (const a of ativos.values()) if (a.incompleto) avisos.add(`${a.ticker}: há vendas sem a compra correspondente. O extrato parece não ter o histórico completo.`);
  return { posicoes: [...ativos.values()].filter((a) => a.quantidade > 0), avisos: [...avisos] };
}
