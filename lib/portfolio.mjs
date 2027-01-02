// Junta as três fontes em uma visão única.
import { calcularPosicoes } from './revolut.mjs';
import { calcularMedio, horaDe, juntarContas } from './bitcoin-average.mjs';
import { moedaDoBem, TIPOS } from './assets.mjs';
import * as padrao from './quotes.mjs';

const limpar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function classeB3(grupo, categoria = '') {
  const t = `${limpar(grupo)} ${limpar(categoria)}`;
  if (/emprestimo/.test(t)) return 'Outros';
  if (/tesouro/.test(t)) return 'Tesouro Direto';
  if (/\betf/.test(t)) return 'ETFs B3';
  if (/fundo|\bfii/.test(t)) return 'FIIs e fundos';
  if (/\bac(ao|oes)\b|\bbdr/.test(t)) return 'Ações B3';
  if (/renda fixa|\bcdb|\blci|\blca|\bcri\b|\bcra\b|debenture|\blc\b|\blf\b/.test(t)) return 'Renda fixa';
  return 'Outros';
}

const tickerDe = (produto) => produto.split(' - ')[0].trim();
const ehTicker = (c) => /^[A-Z][A-Z0-9]{3}\d{1,2}$/.test(c);
// Só dinheiro novo. Ficam de fora a amortização (devolução do capital), as frações vendidas e os lançamentos
// "Transferido", que saem de uma corretora e entram na outra. Reembolso é o provento de ação que estava emprestada.
const PROVENTO = /^(dividendo|juros|rendimento|pagamento de (juros|rendimento|premio)|reembolso)(?!.*transferido)/;
// A B3 já registrou juro recebido como débito; nos demais tipos, débito é estorno.
const SEMPRE_ENTRA = /^pagamento de /;
const ativoDe = (produto) => (/^(CDB|LC[IA]?|LF|CR[IA]|DEB) - /.test(produto) ? produto.split(' - ').slice(0, 2).join(' ') : tickerDe(produto));

export const proventosB3 = (movs) => movs.filter((m) => m.valor && PROVENTO.test(limpar(m.tipo))).map((m) => ({
  data: m.data, ativo: ativoDe(m.produto), tipo: m.tipo, valor: m.sentido === 'debito' && !SEMPRE_ENTRA.test(limpar(m.tipo)) ? -m.valor : m.valor, moeda: 'BRL', fonte: 'B3',
}));

// Preço médio só é devolvido quando as compras e vendas explicam exatamente a quantidade atual.
export function precosMediosB3(movs, quantidades) {
  const a = new Map();
  const ordem = [...movs].sort((x, y) => x.data.localeCompare(y.data) || (x.sentido === 'debito') - (y.sentido === 'debito'));
  for (const m of ordem) {
    const t = tickerDe(m.produto), tipo = limpar(m.tipo);
    const s = a.get(t) ?? { q: 0, custo: 0, ok: true };
    if (/^transferencia - liquidacao|^compra|^venda/.test(tipo)) {
      const compra = m.sentido === 'credito';
      if (compra) {
        if (m.valor === null && m.preco === null) s.ok = false;
        s.q += m.quantidade; s.custo += m.valor ?? m.quantidade * m.preco;
      } else {
        const medio = s.q > 0 ? s.custo / s.q : 0;
        s.q -= m.quantidade; s.custo = s.q * medio;
      }
    } else if (/^desdobro/.test(tipo) && m.sentido === 'credito') s.q += m.quantidade;
    else if (/^(bonificacao|grupamento|incorporacao|cisao|fusao)/.test(tipo)) s.ok = false;
    a.set(t, s);
  }
  const saida = new Map();
  for (const [t, q] of quantidades) {
    const s = a.get(t);
    if (s?.ok && q > 0 && Math.abs(s.q - q) < 1e-6) saida.set(t, s.custo / s.q);
  }
  return saida;
}

export async function montar({ bitcoin, revolut, b3, precosBtc = {}, bens = [] }, cot = padrao) {
  const posicoes = [], proventos = [], movimentacoes = [], avisos = [];
  const fontes = { bitcoin: [], b3: null, revolut: null };
  const cambios = { BRL: 1 };
  const paraReal = async (moeda) => (cambios[moeda] ??= (await cot.cambio(moeda))?.preco ?? null);
  await Promise.all(['USD', 'EUR'].map(paraReal));
  let usdEur = null;

  const precoBtc = bitcoin.length ? await cot.cotarBitcoin() : null;
  const medioBtc = calcularMedio(bitcoin, precosBtc, precoBtc?.preco);
  const entreContas = new Set(juntarContas(bitcoin).filter((t) => t.contas > 1).map((t) => t.id));
  for (const c of bitcoin) {
    fontes.bitcoin.push({ id: c.id, rotulo: c.rotulo, mascara: c.mascara, saldo: c.dados?.saldo ?? null, consultadoEm: c.dados?.consultadoEm, erro: c.erro });
    if (c.erro) avisos.push(`${c.rotulo}: ${c.erro} ${c.dados ? `Mostrando o último saldo lido, de ${new Date(c.dados.consultadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.` : 'Essa conta está fora do total por enquanto.'}`);
    if (!c.dados) continue;
    if (!c.dados.transacoes.length) avisos.push(`${c.rotulo}: a chave é válida, mas não há nenhuma transação nela. Confira se copiou a da conta certa.`);
    if (c.dados.saldo) posicoes.push({ fonte: 'Bitcoin', classe: 'Bitcoin', ativo: 'BTC', nome: c.rotulo, quantidade: c.dados.saldo, precoMedio: null, preco: precoBtc?.preco ?? null, moeda: 'USD', valorBRL: precoBtc && cambios.USD ? c.dados.saldo * precoBtc.preco * cambios.USD : null });
    for (const t of c.dados.transacoes) {
      const interna = entreContas.has(t.id), preco = !interna && t.btc > 0 && t.data ? precosBtc[horaDe(t.data)] ?? null : null;
      movimentacoes.push({ data: t.data ?? new Date().toISOString(), fonte: 'Bitcoin', ativo: 'BTC', tipo: `${interna ? 'Entre suas contas' : t.btc < 0 ? 'Enviado' : 'Recebido'}${t.confirmada ? '' : ' (aguardando confirmação)'}`, quantidade: t.btc, preco, valor: preco && preco * t.btc, moeda: 'USD' });
    }
  }

  if (revolut) {
    // O PDF traz a posição pronta, então vale mais do que recalcular pelas operações.
    const r = revolut.retrato;
    const { posicoes: ps, avisos: av } = r
      ? { posicoes: r.posicoes.map((p) => ({ ...p, custo: null, ultimoPreco: p.preco, ultimaData: r.data })), avisos: [] }
      : calcularPosicoes(revolut.eventos);
    avisos.push(...av);
    fontes.revolut = { atualizadoEm: revolut.atualizadoEm, ultimaOperacao: revolut.eventos.at(-1)?.data, eventos: revolut.eventos.length, dataExtrato: r?.data };
    // A Revolut é mostrada em euro: converte pelo par direto e só depois passa para real.
    usdEur = (await cot.par('USD', 'EUR'))?.preco ?? null;
    await padrao.emLotes(ps, async (p) => {
      const c = await cot.cotarExterior(p);
      const valida = c && c.moeda === p.moeda;
      const preco = valida ? c.preco : p.ultimoPreco, fx = p.moeda === 'USD' ? usdEur : (await cot.par(p.moeda, 'EUR'))?.preco ?? null, medio = p.custo === null ? null : p.custo / p.quantidade;
      posicoes.push({ fonte: 'Revolut', classe: 'Ações Revolut', ativo: p.ticker, nome: p.nome ?? '', precoExtrato: r ? p.preco : null, quantidade: p.quantidade, precoMedio: medio, preco, moeda: p.moeda, precoEUR: fx && preco ? preco * fx : null, valorEUR: fx && preco ? p.quantidade * preco * fx : null, valorBRL: fx && preco && cambios.EUR ? p.quantidade * preco * fx * cambios.EUR : null, resultado: medio && valida ? preco / medio - 1 : null, semCotacao: !valida });
    });
    const NOMES = { compra: 'Compra', venda: 'Venda', dividendo: 'Dividendo', imposto: 'Imposto sobre dividendo', desdobramento: 'Desdobramento' };
    for (const e of revolut.eventos) {
      movimentacoes.push({ data: e.data, fonte: 'Revolut', ativo: e.ticker || '—', tipo: NOMES[e.tipo] ?? e.tipoOriginal, quantidade: e.quantidade, valor: e.total, moeda: e.moeda });
      if (e.tipo === 'dividendo' || e.tipo === 'imposto') proventos.push({ data: e.data.slice(0, 10), ativo: e.ticker, tipo: NOMES[e.tipo], valor: e.tipo === 'imposto' ? -Math.abs(e.total) : e.total, moeda: e.moeda, fonte: 'Revolut' });
    }
  }

  if (b3) {
    fontes.b3 = { atualizadoEm: b3.atualizadoEm, posicaoEm: b3.posicaoEm ?? null, posicoes: b3.posicoes.length, dataCarga: b3.dataCarga, movimentacoes: b3.movimentacoes.length, primeira: b3.movimentacoes[0]?.data ?? null };
    const grupos = new Map();
    for (const p of b3.posicoes) {
      // Vários CDBs do mesmo banco viram uma linha só, com a soma.
      const ativo = p.codigo || p.produto, classe = classeB3(p.grupo, p.categoria), fixa = classe === 'Renda fixa', k = `${classe}|${ativo}|${fixa ? '' : p.vencimento}`;
      const g = grupos.get(k) ?? { classe, ativo, nome: p.produto === ativo ? '' : p.produto.replace(`${ativo} - `, ''), quantidade: 0, valor: 0, semValor: false, preco: fixa ? null : p.preco, vencimentos: [] };
      if (fixa && p.vencimento) g.vencimentos.push(p.vencimento);
      g.quantidade += p.quantidade;
      const v = p.valor ?? (p.preco === null ? null : p.preco * p.quantidade);
      if (v === null) g.semValor = true; else g.valor += v;
      grupos.set(k, g);
    }
    const lista = [...grupos.values()], br = (d) => d.split('-').reverse().join('/');
    for (const g of lista) if (g.vencimentos.length) {
      const v = g.vencimentos.sort(), n = v.length;
      g.nome = `${n > 1 ? `${n} papéis · ` : ''}vence ${v[0] === v[n - 1] ? `em ${br(v[0])}` : `de ${br(v[0])} a ${br(v[n - 1])}`}`;
    }
    const qtds = new Map();
    for (const g of lista) qtds.set(g.ativo, (qtds.get(g.ativo) ?? 0) + g.quantidade);
    const medios = precosMediosB3(b3.movimentacoes, qtds);
    await padrao.emLotes(lista, async (g) => {
      const bolsa = ['Ações B3', 'ETFs B3', 'FIIs e fundos'].includes(g.classe) && ehTicker(g.ativo);
      const c = bolsa ? await cot.cotarB3(g.ativo) : null;
      const preco = c?.preco ?? g.preco ?? null, medio = medios.get(g.ativo) ?? null;
      const valorBRL = c ? c.preco * g.quantidade : g.semValor ? null : g.valor;
      posicoes.push({ fonte: 'B3', classe: g.classe, ativo: g.ativo, nome: g.nome, quantidade: g.quantidade, precoMedio: medio, preco, moeda: 'BRL', valorBRL, resultado: medio && preco && bolsa ? preco / medio - 1 : null, semCotacao: bolsa && !c });
    });
    proventos.push(...proventosB3(b3.movimentacoes));
    for (const m of b3.movimentacoes) movimentacoes.push({ data: m.data, fonte: 'B3', ativo: tickerDe(m.produto) || '—', tipo: m.tipo, quantidade: m.sentido === 'debito' ? -m.quantidade : m.quantidade, valor: m.valor, moeda: 'BRL' });
  }

  for (const b of bens) {
    const { classe } = TIPOS[b.tipo], moeda = moedaDoBem(b), fx = await paraReal(moeda);
    posicoes.push({ fonte: classe, classe, ativo: b.nome, nome: `valor informado em ${b.informadoEm.slice(0, 10).split('-').reverse().join('/')}`, quantidade: 1, precoMedio: null, preco: null, moeda, valorBRL: fx ? b.valor * fx : null });
  }

  const semValor = posicoes.filter((p) => p.valorBRL === null).map((p) => p.ativo);
  if (semValor.length) avisos.push(`Sem valor em reais agora, fora do total: ${[...new Set(semValor)].join(', ')}.`);
  const antigas = posicoes.filter((p) => p.semCotacao && p.valorBRL !== null).map((p) => p.ativo);
  if (antigas.length) avisos.push(`Sem cotação atual, usando o último preço conhecido: ${antigas.join(', ')}.`);
  posicoes.sort((a, b) => (b.valorBRL ?? -1) - (a.valorBRL ?? -1));
  const recente = (a, b) => b.data.localeCompare(a.data);
  return { geradoEm: new Date().toISOString(), dolar: cambios.USD, euro: cambios.EUR, usdEur, medioBtc, total: posicoes.reduce((t, p) => t + (p.valorBRL ?? 0), 0), posicoes, proventos: proventos.sort(recente), movimentacoes: movimentacoes.sort(recente), avisos, fontes, bens };
}
