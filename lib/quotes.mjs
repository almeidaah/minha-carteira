// Cotações de fontes públicas, sem chave. Guarda em memória para não repetir pedidos.
import { rede } from './network.mjs';

const VALIDADE = 2 * 60_000, VALIDADE_FALHA = 10_000, REFORCOS = [0, 1200, 3500];
const cache = new Map();
export const esperar = (ms, sinal) => new Promise((ok, erro) => {
  const t = setTimeout(ok, ms);
  sinal.addEventListener('abort', () => { clearTimeout(t); erro(sinal.reason); }, { once: true });
});

// Às vezes uma conexão trava por mais de 10 segundos. Se a resposta demora, abre outra e usa a que chegar primeiro.
async function json(url, buscar) {
  const fim = new AbortController();
  try {
    const r = await Promise.any(REFORCOS.map(async (ms) => {
      if (ms) await esperar(ms, fim.signal);
      const r = await buscar(url, { signal: AbortSignal.any([fim.signal, AbortSignal.timeout(8_000)]) });
      return r.ok ? { dados: await r.json() } : { status: r.status };
    }));
    if (r.status) throw new Error(`HTTP ${r.status}`);
    return r.dados;
  } finally { fim.abort(); }
}

async function comCache(chave, fn) {
  const c = cache.get(chave);
  if (c && Date.now() - c.em < (c.falhou ? VALIDADE_FALHA : VALIDADE)) return c.valor;
  try {
    const valor = await fn();
    cache.set(chave, { em: Date.now(), valor, bom: valor });
    return valor;
  } catch {
    // Falhou: usa a última cotação boa, marcada como antiga, ou nenhuma.
    const valor = c?.bom ? { ...c.bom, antiga: true } : null;
    cache.set(chave, { em: Date.now(), valor, bom: c?.bom, falhou: true });
    return valor;
  }
}

async function lerYahoo(simbolo, buscar) {
  const j = await json(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbolo)}?range=1d&interval=1d`, buscar);
  const m = j.chart?.result?.[0]?.meta;
  if (!(m?.regularMarketPrice > 0)) throw new Error('sem preço');
  const centavos = m.currency === 'GBp';
  return { preco: centavos ? m.regularMarketPrice / 100 : m.regularMarketPrice, moeda: centavos ? 'GBP' : m.currency, em: new Date(m.regularMarketTime * 1000).toISOString() };
}
const yahoo = (simbolo, buscar) => comCache(`y:${simbolo}`, () => lerYahoo(simbolo, buscar));

export const cotarB3 = (ticker, buscar = rede) => yahoo(`${ticker}.SA`, buscar);

// Preço de fechamento no dia (ou no pregão anterior), para conferir se o código é do ativo certo.
async function fechamento(simbolo, data, buscar) {
  const t = Math.floor(new Date(`${data.slice(0, 10)}T23:59:59Z`).getTime() / 1000);
  const j = await json(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbolo)}?period1=${t - 8 * 86400}&period2=${t}&interval=1d`, buscar);
  const r = j.chart?.result?.[0], preco = r?.indicators?.quote?.[0]?.close?.filter((v) => v > 0).at(-1);
  if (!preco) throw new Error('sem preço');
  return { preco: r.meta.currency === 'GBp' ? preco / 100 : preco, moeda: r.meta.currency === 'GBp' ? 'GBP' : r.meta.currency };
}

const SUFIXOS = { EUR: ['.DE', '.AS', '.PA', '.MI', '.MC', ''], GBP: ['.L', ''] };
const TOLERANCIA = 0.12, simbolos = new Map();

// Em euro, o mesmo código pode ser de empresas diferentes em cada bolsa. Escolhe a bolsa cujo
// preço no dia da última operação bate com o preço pago; se nenhuma bate, fica sem cotação.
async function descobrirSimbolo({ ticker, moeda, ultimoPreco, ultimaData }, buscar) {
  const chave = `${ticker}|${moeda}|${ultimaData}`, c = simbolos.get(chave);
  if (c && (c.simbolo || Date.now() - c.em < 10 * 60_000)) return c.simbolo;
  const base = ticker.replace('.', '-');
  const opcoes = await Promise.all((SUFIXOS[moeda] ?? ['']).map(async (s) => {
    try {
      const f = await fechamento(base + s, ultimaData, buscar);
      const fx = f.moeda === moeda ? 1 : (await fechamento(`${f.moeda}${moeda}=X`, ultimaData, buscar)).preco;
      return { simbolo: base + s, erro: Math.abs((f.preco * fx) / ultimoPreco - 1) };
    } catch { return null; }
  }));
  const melhor = opcoes.filter((o) => o && o.erro <= TOLERANCIA).sort((a, b) => a.erro - b.erro)[0];
  simbolos.set(chave, { em: Date.now(), simbolo: melhor?.simbolo ?? null });
  return melhor?.simbolo ?? null;
}

// Devolve a cotação já na moeda do extrato.
export async function cotarExterior(p, buscar = rede) {
  const simbolo = p.moeda === 'USD' ? p.ticker.replace('.', '-') : await descobrirSimbolo(p, buscar);
  const c = simbolo && await yahoo(simbolo, buscar);
  if (!c || c.moeda === p.moeda) return c || null;
  const fx = await yahoo(`${c.moeda}${p.moeda}=X`, buscar);
  return fx && p.moeda !== 'USD' ? { ...c, preco: c.preco * fx.preco, moeda: p.moeda } : null;
}

// Três fontes em fila: a próxima só entra quando a anterior falha ou demora. Vale a primeira resposta boa.
const FONTES_BTC = [
  async (buscar) => Number((await json('https://api.coinbase.com/v2/prices/BTC-USD/spot', buscar)).data?.amount),
  async (buscar) => Number((await json('https://mempool.space/api/v1/prices', buscar)).USD),
  async (buscar) => (await lerYahoo('BTC-USD', buscar)).preco,
];
export async function precoBitcoin(buscar = rede, demora = 2000) {
  const fim = new AbortController();
  let falhou = null;
  const tentativas = FONTES_BTC.map((fonte, i) => {
    const vez = falhou ? Promise.race([falhou, esperar(demora * i, fim.signal)]) : Promise.resolve();
    const tentativa = vez.then(async () => {
      const preco = await fonte(buscar);
      if (!(preco > 0)) throw new Error('sem preço');
      return { preco, moeda: 'USD', em: new Date().toISOString() };
    });
    falhou = new Promise((avisar) => { tentativa.catch(avisar); });
    return tentativa;
  });
  try { return await Promise.any(tentativas); } finally { fim.abort(); }
}
export const cotarBitcoin = (buscar = rede) => comCache('btc', () => precoBitcoin(buscar));

// Quanto vale 1 unidade de "de" na moeda "para".
export async function par(de, para, buscar = rede) {
  if (de === para) return { preco: 1, moeda: para };
  return (await yahoo(`${de}${para}=X`, buscar)) ?? comCache(`fx:${de}${para}`, async () => {
    const j = await json(`https://economia.awesomeapi.com.br/json/last/${de}-${para}`, buscar);
    const preco = Number(j[`${de}${para}`]?.bid);
    if (!(preco > 0)) throw new Error('sem preço');
    return { preco, moeda: para, em: new Date().toISOString() };
  });
}
export const cambio = (moeda, buscar = rede) => par(moeda, 'BRL', buscar);

export async function emLotes(itens, fn, tamanho = 6) {
  const saida = [];
  for (let i = 0; i < itens.length; i += tamanho) saida.push(...await Promise.all(itens.slice(i, i + tamanho).map(fn)));
  return saida;
}
