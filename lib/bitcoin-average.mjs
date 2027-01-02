// Preço médio do Bitcoin: usa o preço em dólar na hora em que cada valor chegou à carteira.
import { emLotes } from './quotes.mjs';
import { rede } from './network.mjs';

const HORA = 3600_000;
export const horaDe = (iso) => new Date(Math.floor(Date.parse(iso) / HORA) * HORA).toISOString().slice(0, 13);

// Junta as contas por transação: o que sai de uma e entra na outra não é compra nem venda.
export function juntarContas(contas) {
  const txs = new Map();
  for (const c of contas) for (const t of c.dados?.transacoes ?? []) {
    const x = txs.get(t.id) ?? { id: t.id, data: t.data, satoshis: 0, contas: 0 };
    x.satoshis += Math.round(t.btc * 1e8); x.contas++;
    txs.set(t.id, x);
  }
  // Sem data = ainda não confirmada: fica por último.
  return [...txs.values()].sort((a, b) => (a.data ?? '9').localeCompare(b.data ?? '9') || b.satoshis - a.satoshis);
}

async function buscarPreco(hora, buscar) {
  const inicio = Date.parse(`${hora}:00:00Z`), opcoes = { signal: AbortSignal.timeout(10_000) };
  try {
    const r = await buscar(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600&start=${new Date(inicio).toISOString()}&end=${new Date(inicio + HORA).toISOString()}`, opcoes);
    const vela = r.ok && (await r.json()).find((v) => v[0] * 1000 === inicio);
    if (vela?.[4] > 0) return vela[4];
  } catch { /* tenta a outra fonte */ }
  try {
    const dia = Date.parse(`${hora.slice(0, 10)}T00:00:00Z`) / 1000;
    const r = await buscar(`https://query1.finance.yahoo.com/v8/finance/chart/BTC-USD?period1=${dia}&period2=${dia + 86399}&interval=1d`, { signal: AbortSignal.timeout(10_000) });
    const p = r.ok && (await r.json()).chart?.result?.[0]?.indicators?.quote?.[0]?.close?.[0];
    return p > 0 ? p : null;
  } catch { return null; }
}

// Preço de hora já encerrada não muda, então só busca o que ainda não está guardado.
export async function precosQueFaltam(contas, guardados, buscar = rede, agora = Date.now()) {
  const atual = horaDe(new Date(agora).toISOString());
  const horas = [...new Set(juntarContas(contas).filter((t) => t.data && t.satoshis > 0).map((t) => horaDe(t.data)))].filter((h) => h < atual && !guardados[h]);
  const novos = {};
  await emLotes(horas, async (h) => { const p = await buscarPreco(h, buscar); if (p) novos[h] = p; }, 4);
  return novos;
}

export function calcularMedio(contas, precos, precoAtual) {
  if (!contas.length || contas.some((c) => !c.dados)) return null;
  let satoshis = 0, custo = 0;
  for (const t of juntarContas(contas)) {
    if (t.satoshis > 0) {
      const p = (t.data && precos[horaDe(t.data)]) ?? (!t.data || Date.now() - Date.parse(t.data) < 2 * HORA ? precoAtual : null);
      if (!p) return null;
      custo += (t.satoshis / 1e8) * p;
    } else if (satoshis > 0) custo *= Math.max(0, satoshis + t.satoshis) / satoshis;
    satoshis += t.satoshis;
  }
  // Se as transações não explicam o saldo, é melhor não mostrar do que mostrar errado.
  const saldo = contas.reduce((s, c) => s + Math.round(c.dados.saldo * 1e8), 0);
  return satoshis > 0 && satoshis === saldo ? custo / (satoshis / 1e8) : null;
}
