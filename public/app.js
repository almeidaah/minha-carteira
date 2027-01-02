import { moedaDoBem } from '../lib/assets.mjs';
import { criarPortal } from '../lib/portal.mjs';
import { idiomaAtual, lerValor, local, mudarIdioma, t, traduzir } from './language.js';

const $ = (id) => document.getElementById(id);
// Uma cor fixa por classe. Na pizza, Tesouro entra em renda fixa, para não criar mais cores; "Outros" é cinza.
const ORDEM = ['Ações Revolut', 'Bitcoin', 'Ações B3', 'FIIs e fundos', 'ETFs B3', 'Renda fixa', 'Imóveis', 'Veículos', 'Reservas', 'Outros'];
const grupo = (classe) => (classe === 'Tesouro Direto' ? 'Renda fixa' : ORDEM.includes(classe) ? classe : 'Outros');
// Todo valor da carteira sai entre duas marcas invisíveis. Ao ir para a tela, vira um <span class="valor">, que o olho desfoca.
const MARCA = '\u2063';
const valor = (texto) => `${MARCA}${texto}${MARCA}`;
const partes = (texto) => String(texto).split(MARCA).map((s, i) => (i % 2 ? el('span', { class: 'valor' }, s) : s)).filter((s) => s !== '');
const falado = (texto) => texto.split(MARCA).map((s, i) => (i % 2 && oculto ? t('valor oculto') : s)).join('');
const escrever = (id, texto) => $(id).replaceChildren(...partes(texto));
let carteira = null, fotos = null, oculto = localStorage.getItem('ocultar') === '1', moedaTotal = localStorage.getItem('moeda') ?? 'BRL';

function el(nome, attrs = {}, ...filhos) {
  const svg = ['svg', 'path', 'line', 'text', 'circle'].includes(nome);
  const e = svg ? document.createElementNS('http://www.w3.org/2000/svg', nome) : document.createElement(nome);
  for (const [k, v] of Object.entries(attrs)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  e.append(...filhos.filter((f) => f !== null && f !== undefined).flatMap((f) => (typeof f === 'string' && f.includes(MARCA) ? partes(f) : [f])));
  return e;
}
// Casinha para imóveis, carrinho para veículos e carteira para reservas.
const DESENHOS = {
  'Imóveis': 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10.5 19v-5h3v5',
  'Veículos': 'M3 16v-3.5l2.5-1L7.5 7h8l3 4.5 2.5 1V16h-2M9 16h6M5 16H3M5.5 11.5h13M5 16a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 16a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  'Reservas': 'M17 8V5H6.5a2.5 2.5 0 0 0 0 5M4 7.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.5A1.5 1.5 0 0 0 18.5 8H6M16 13.5h.01',
};
const icone = (classe) => (DESENHOS[classe] ? el('svg', { class: 'icone', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, el('path', { d: DESENHOS[classe] })) : null);
// Câmbio e porcentagens continuam visíveis; o resto fica desfocado quando os valores estão ocultos.
const cotacao = (v) => v.toLocaleString(local(), { style: 'currency', currency: 'BRL' });
const dinheiro = (v, moeda = 'BRL') => (v === null || v === undefined ? '—' : valor(v.toLocaleString(local(), { style: 'currency', currency: moeda })));
const qtd = (v) => (v === null || v === undefined ? '—' : valor(v.toLocaleString(local(), { maximumFractionDigits: 8 })));
const pct = (v) => v.toLocaleString(local(), { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Nos cartões e na tabela, Revolut e veículos aparecem em euro e Bitcoin em dólar; a soma e a pizza são em reais. Cada reserva aparece na própria moeda.
const moedaDa = (fonte) => ({ Revolut: ['EUR', carteira.euro], Bitcoin: ['USD', carteira.dolar], 'Veículos': ['EUR', carteira.euro], EUR: ['EUR', carteira.euro], USD: ['USD', carteira.dolar] })[fonte] ?? ['BRL', 1];
const origem = (p) => (p.fonte === 'Reservas' ? p.moeda : p.fonte);
const convertido = (v, fonte) => v !== null && moedaDa(fonte)[0] !== 'BRL' && moedaDa(fonte)[1] > 0;
const exibir = (v, fonte) => (convertido(v, fonte) ? dinheiro(v / moedaDa(fonte)[1], moedaDa(fonte)[0]) : dinheiro(v));
// Em reais, com o valor na moeda original entre parênteses.
const original = (v, fonte) => (convertido(v, fonte) ? `(${exibir(v, fonte)})` : null);
// Reservas podem misturar moedas: soma cada uma em separado. Com real no meio, diz "inclui".
function originalDasReservas(posicoes) {
  const somas = { BRL: 0, EUR: 0, USD: 0 };
  for (const p of posicoes) if (p.fonte === 'Reservas' && p.valorBRL) somas[p.moeda] += p.valorBRL;
  const lista = ['EUR', 'USD'].filter((m) => somas[m]).map((m) => exibir(somas[m], m)).join(' + ');
  return !lista ? null : `(${somas.BRL ? t`inclui ${lista}` : lista})`;
}
const dia = (s) => { const [a, m, d] = s.slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
const hora = (s) => new Date(s).toLocaleString(local(), { dateStyle: 'short', timeStyle: 'short' });

const portal = criarPortal();
const api = async (caminho, { method = 'GET', body } = {}) => portal(method, caminho, body instanceof Blob ? new Uint8Array(await body.arrayBuffer()) : body);
const papeis = (n) => (n === 1 ? t`${n} papel` : t`${n} papéis`);
function avisar(texto) { escrever('mensagem', texto); $('mensagem').hidden = !texto; }

function comDica(e, texto) {
  const d = $('dica');
  const mostrar = (x, y) => {
    d.replaceChildren(...partes(texto)); d.hidden = false;
    d.style.left = `${Math.max(8, Math.min(x + 12, innerWidth - d.offsetWidth - 8))}px`; d.style.top = `${Math.max(8, y - 40)}px`;
  };
  e.setAttribute('tabindex', '0'); e.setAttribute('role', 'img'); e.setAttribute('aria-label', falado(texto));
  e.addEventListener('pointermove', (ev) => mostrar(ev.clientX, ev.clientY));
  e.addEventListener('focus', () => { const r = e.getBoundingClientRect(); mostrar(r.left + r.width / 2, r.top); });
  for (const t of ['pointerleave', 'blur']) e.addEventListener(t, () => { d.hidden = true; });
  return e;
}

// Coluna com "ordem" vira botão: o primeiro clique usa o sentido natural, o segundo inverte.
let ordem = { coluna: 'parte', inverso: false };
try { ordem = { ...ordem, ...JSON.parse(localStorage.getItem('ordem')) }; } catch { /* preferência inválida: usa o padrão */ }
function cabecalho(c) {
  if (!c.ordem) return el('th', { scope: 'col', class: c.n ? 'n' : '' }, c.titulo);
  const ativa = ordem.coluna === c.ordem, desce = Boolean(c.n) !== (ativa && ordem.inverso);
  return el('th', { scope: 'col', class: c.n ? 'n' : '', 'aria-sort': ativa ? (desce ? 'descending' : 'ascending') : 'none' },
    el('button', { class: 'ordenar', type: 'button', id: `ordem-${c.ordem}`, onclick: () => {
      ordem = { coluna: c.ordem, inverso: ativa && !ordem.inverso };
      localStorage.setItem('ordem', JSON.stringify(ordem));
      desenharPosicoes(carteira);
      $(`ordem-${c.ordem}`).focus();
    } }, c.titulo, el('span', { class: 'seta', 'aria-hidden': 'true' }, ativa ? (desce ? '↓' : '↑') : '↕')));
}
const porValor = (a, b) => (b.valorBRL ?? -1) - (a.valorBRL ?? -1), porAtivo = (a, b) => a.ativo.localeCompare(b.ativo, local());
const ORDENS = { ativo: porAtivo, classe: (a, b) => t(a.classe).localeCompare(t(b.classe), local()), valor: porValor, parte: porValor };
function ordenar(posicoes) {
  const f = ORDENS[ordem.coluna] ?? porValor;
  // Empates (por exemplo, a mesma classe) ficam sempre do maior para o menor valor.
  return [...posicoes].sort((a, b) => (ordem.inverso ? -f(a, b) : f(a, b)) || porValor(a, b));
}

function tabela(colunas, linhas, estiloDa = () => '') {
  return el('table', {},
    el('thead', {}, el('tr', {}, ...colunas.map(cabecalho))),
    el('tbody', {}, ...linhas.map((l) => el('tr', { class: estiloDa(l) }, ...colunas.map((c) => el('td', { class: c.n ? 'n' : '' }, ...[c.valor(l)].flat()))))));
}

// Categorias desligadas na lista ao lado da pizza: saem da pizza, das porcentagens e da tabela. O total do topo, a Evolução e o .money não mudam.
const desligadas = new Set();
function alternar(classe, foco) {
  if (!classe) desligadas.clear(); else if (!desligadas.delete(classe)) desligadas.add(classe);
  desenharPosicoes(carteira);
  $(foco)?.focus();
}
function somarGrupos(posicoes) {
  const somas = new Map();
  for (const p of posicoes) if (p.valorBRL > 0) somas.set(grupo(p.classe), (somas.get(grupo(p.classe)) ?? 0) + p.valorBRL);
  return somas;
}

function desenharPizza(posicoes, somas) {
  const todas = ORDEM.filter((c) => somas.has(c)).map((c) => ({ classe: c, fonte: c === 'Ações Revolut' ? 'Revolut' : c, cor: ORDEM.indexOf(c) + 1, valor: somas.get(c) }));
  for (const f of todas) f.nota = f.classe === 'Reservas' ? originalDasReservas(posicoes) : original(f.valor, f.fonte);
  const dicaDe = (f) => `${t(f.classe)}: ${[dinheiro(f.valor), f.nota].filter(Boolean).join(' ')} · ${pct(f.valor / total)}`;
  const ligada = (f) => !desligadas.has(f.classe), fatias = todas.filter(ligada), somar = (lista) => lista.reduce((t, f) => t + f.valor, 0);
  const total = somar(fatias), filtrando = fatias.length < todas.length;
  $('pizza').hidden = !todas.length;
  if (!todas.length) return;
  const svg = el('svg', { viewBox: '-110 -110 220 220', role: 'group', 'aria-label': t('Divisão do patrimônio por classe') });
  const ponto = (a, r) => `${(r * Math.sin(a)).toFixed(3)} ${(-r * Math.cos(a)).toFixed(3)}`;
  if (!fatias.length) svg.append(el('circle', { class: 'sem-fatia', r: 103 }));
  if (fatias.length === 1) svg.append(comDica(el('circle', { class: `fatia f${fatias[0].cor}`, r: 104 }), dicaDe(fatias[0])));
  let a = 0;
  for (const f of fatias.length > 1 ? fatias : []) {
    const passo = Math.min((f.valor / total) * 2 * Math.PI, 2 * Math.PI - 1e-4), b = a + passo, g = passo > Math.PI ? 1 : 0;
    svg.append(comDica(el('path', { class: `fatia f${f.cor}`, d: `M0 0L${ponto(a, 104)}A104 104 0 ${g} 1 ${ponto(b, 104)}Z` }), dicaDe(f)));
    a = b;
  }
  const legenda = tabela([
    { titulo: t('Classe'), valor: (f) => (todas.length === 1 ? [el('span', { class: `k f${f.cor}` }), t(f.classe)] : el('button', { class: 'categoria', type: 'button', id: `categoria-${f.cor}`, 'aria-pressed': ligada(f), title: ligada(f) ? t('Tirar do gráfico e da lista') : t('Voltar ao gráfico e à lista'), onclick: () => alternar(f.classe, `categoria-${f.cor}`) }, el('span', { class: `k f${f.cor}` }), el('span', { class: 'nome' }, t(f.classe)))) },
    { titulo: t('Valor'), n: 1, valor: (f) => [dinheiro(f.valor), f.nota ? el('small', {}, f.nota) : null].filter(Boolean) },
    { titulo: t('Parte'), n: 1, valor: (f) => (ligada(f) ? pct(f.valor / total) : '—') },
  ], [...todas].sort((x, y) => y.valor - x.valor), (f) => (ligada(f) ? '' : 'desligada'));
  const estado = filtrando ? [t`Mostrando ${dinheiro(total)} de ${dinheiro(somar(todas))}.`, ' ', el('button', { class: 'link', type: 'button', onclick: () => alternar(null, `categoria-${todas[0].cor}`) }, t('Mostrar tudo'))] : [t('Clique em uma categoria para tirar ou voltar.')];
  $('pizza').replaceChildren(svg, el('div', { class: 'legenda' }, legenda, todas.length > 1 ? el('p', { class: 'suave' }, ...estado) : null));
}

// Preço na moeda da fonte; embaixo, o preço original e o do extrato, quando houver.
function precoHoje(p) {
  if (p.preco === null) return '—';
  const troca = p.precoEUR && p.moeda !== 'EUR';
  const notas = [troca ? dinheiro(p.preco, p.moeda) : null, p.precoExtrato ? t`no extrato: ${dinheiro(p.precoExtrato, p.moeda)}` : null].filter(Boolean).join(' · ');
  return [troca ? dinheiro(p.precoEUR, 'EUR') : dinheiro(p.preco, p.moeda), notas ? el('small', {}, notas) : null].filter(Boolean);
}

const vazio = (texto) => el('p', { class: 'vazio' }, texto);

// Vencimentos e datas de imóveis, veículos e reservas são texto do portal; o resto é nome próprio e não muda.
const nomeDe = (p) => (['B3', 'Imóveis', 'Veículos', 'Reservas'].includes(p.fonte) ? traduzir(p.nome) : p.nome);
function desenharPosicoes(c) {
  // Só filtra a categoria que está na lista ao lado da pizza, para sempre dar para ligar de novo.
  const somas = somarGrupos(c.posicoes), some = (p) => desligadas.has(grupo(p.classe)) && somas.has(grupo(p.classe));
  const posicoes = c.posicoes.filter((p) => !some(p)), filtrando = posicoes.length < c.posicoes.length;
  const base = filtrando ? posicoes.reduce((t, p) => t + (p.valorBRL ?? 0), 0) : c.total;
  desenharPizza(c.posicoes, somas);
  $('tabela-posicao').replaceChildren(filtrando && !posicoes.length ? vazio(t('Todas as categorias estão desligadas.')) : posicoes.length ? tabela([
    { titulo: t('Ativo'), ordem: 'ativo', valor: (p) => [icone(p.classe), p.ativo, p.nome ? el('small', { title: nomeDe(p) }, nomeDe(p)) : null].filter(Boolean) },
    { titulo: t('Classe'), ordem: 'classe', valor: (p) => t(p.classe) },
    { titulo: t('Preço hoje'), n: 1, valor: precoHoje },
    { titulo: t('Valor hoje'), n: 1, ordem: 'valor', valor: (p) => (convertido(p.valorBRL, origem(p)) ? [exibir(p.valorBRL, origem(p)), el('small', {}, dinheiro(p.valorBRL))] : dinheiro(p.valorBRL)) },
    { titulo: filtrando ? t('% do que aparece') : t('% do patrimônio'), n: 1, ordem: 'parte', valor: (p) => (p.valorBRL === null || !base ? '—' : pct(p.valorBRL / base)) },
  ], ordenar(posicoes)) : vazio(t('Ainda não há posições. Abra o seu arquivo .money ou comece por um dos botões acima.')));
}

// Escolhe marcas redondas que cercam os valores, sem obrigar o eixo a começar em zero.
function escala(valores) {
  // Valor que nunca mudou (um imóvel, por exemplo): abre uma folga para a linha ficar no meio.
  const igual = Math.max(...valores) === Math.min(...valores) ? 0.05 : 0;
  const menor = Math.min(...valores) * (1 - igual), maior = Math.max(...valores) * (1 + igual) || 1, faixa = maior - menor, p10 = 10 ** Math.floor(Math.log10(faixa / 3));
  const passo = [1, 2, 5, 10].map((m) => m * p10).find((p) => faixa / p <= 4) ?? 10 * p10;
  return { de: Math.floor(menor / passo) * passo, ate: Math.ceil(maior / passo) * passo, passo };
}

function linha(pontos, cor, nome) {
  const L = 960, A = 280, esq = 72, dir = 32, base = A - 28, topo = 16;
  const { de, ate, passo } = escala(pontos.map((p) => p.valor));
  const em = (p) => Date.parse(p.data), t0 = em(pontos[0]), t1 = em(pontos.at(-1));
  const x = (p) => esq + 16 + ((em(p) - t0) / (t1 - t0)) * (L - esq - 16 - dir), y = (v) => base - ((v - de) / (ate - de)) * (base - topo);
  const svg = el('svg', { class: `s${cor}`, viewBox: `0 0 ${L} ${A}`, role: 'group', 'aria-label': t`Evolução: ${nome}` });
  for (let i = 0; i <= Math.round((ate - de) / passo); i++) {
    const v = de + i * passo;
    svg.append(el('line', { class: i ? 'grade' : 'eixo', x1: esq, x2: L, y1: y(v), y2: y(v) }), el('text', { class: 'valor', x: esq - 8, y: y(v) + 4, 'text-anchor': 'end' }, v.toLocaleString(local(), { notation: 'compact', maximumFractionDigits: 3 })));
  }
  svg.append(el('path', { class: 'linha', d: `M${pontos.map((p) => `${x(p).toFixed(1)} ${y(p.valor).toFixed(1)}`).join('L')}` }));
  // Datas da mais recente para a mais antiga, pulando as que ficariam encostadas.
  let livre = Infinity;
  for (const p of [...pontos].reverse()) if (x(p) <= livre) { svg.append(el('text', { x: x(p), y: A - 6, 'text-anchor': 'middle' }, dia(p.data))); livre = x(p) - 84; }
  for (const p of pontos) svg.append(el('circle', { class: 'ponto', cx: x(p), cy: y(p.valor), r: 5 }));
  for (const p of pontos) svg.append(comDica(el('circle', { class: 'alvo', cx: x(p), cy: y(p.valor), r: 14 }), `${dia(p.data)}: ${dinheiro(p.valor)}${p.antes ? ` (${sinal(p.valor - p.antes)}${pct(p.valor / p.antes - 1)})` : ''}`));
  return svg;
}
const sinal = (v) => (v > 0 ? '+' : '');

function desenharEvolucao() {
  if (!fotos) return;
  const agora = new Date(), mes = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`, hoje = `${mes}-${String(agora.getDate()).padStart(2, '0')}`;
  const ultima = fotos.at(-1);
  $('gravar').textContent = ultima?.data === hoje ? t('Gravar hoje de novo') : t('Gravar hoje');
  $('evo-estado').textContent = !ultima ? '' : ultima.data.startsWith(mes) ? t`Última gravação: ${dia(ultima.data)}.` : t`Última gravação: ${dia(ultima.data)}. Este mês ainda não foi gravado.`;
  $('evo-filtro').hidden = !ultima;
  if (!ultima) {
    for (const id of ['evo-total', 'evo-resumo', 'evo-grafico']) $(id).replaceChildren();
    $('tabela-evolucao').replaceChildren(vazio(t('Nenhuma gravação ainda. Clique em "Gravar hoje" uma vez por mês para acompanhar o patrimônio.')));
    return;
  }
  const porGrupo = fotos.map((f) => { const g = {}; for (const [c, v] of Object.entries(f.classes)) g[grupo(c)] = (g[grupo(c)] ?? 0) + v; return g; });
  const classes = ORDEM.filter((c) => porGrupo.some((g) => c in g)), escolhida = $('evo-classe').value;
  $('evo-classe').replaceChildren(el('option', { value: '' }, t('Patrimônio total')), ...classes.map((c) => el('option', { value: c }, t(c))));
  $('evo-classe').value = classes.includes(escolhida) ? escolhida : '';
  const classe = $('evo-classe').value;
  const pontos = fotos.map((f, i) => ({ ...f, valor: classe ? porGrupo[i][classe] : f.total, novas: i && !classe ? Object.keys(porGrupo[i]).filter((c) => !(c in porGrupo[i - 1])) : [], sairam: i && !classe ? Object.keys(porGrupo[i - 1]).filter((c) => !(c in porGrupo[i])) : [] })).filter((p) => p.valor !== undefined);
  pontos.forEach((p, i) => { p.antes = pontos[i - 1]?.valor; });
  const primeiro = pontos[0], fim = pontos.at(-1), dif = fim.valor - primeiro.valor;
  escrever('evo-total', dinheiro(fim.valor));
  escrever('evo-resumo', pontos.length > 1 ? t`${sinal(dif) + dinheiro(dif)} (${sinal(dif) + pct(dif / primeiro.valor)}) desde ${dia(primeiro.data)}. A diferença inclui aportes, retiradas e câmbio, não só ganhos.` : t('O gráfico aparece a partir da segunda gravação, em outro dia.'));
  $('evo-grafico').replaceChildren(...(pontos.length > 1 ? [linha(pontos, classe ? ORDEM.indexOf(classe) + 1 : 0, t(classe || 'Patrimônio total'))] : []));
  $('tabela-evolucao').replaceChildren(tabela([
    { titulo: t('Data'), valor: (p) => [dia(p.data), p.novas.length ? el('small', {}, t`entrou no total: ${p.novas.map((c) => t(c)).join(', ')}`) : null, p.sairam.length ? el('small', {}, t`saiu do total: ${p.sairam.map((c) => t(c)).join(', ')}`) : null, p.avisos?.length ? el('small', { title: p.avisos.map(traduzir).join(' ') }, t('gravado com aviso')) : null].filter(Boolean) },
    { titulo: t('Valor'), n: 1, valor: (p) => dinheiro(p.valor) },
    { titulo: t('Diferença'), n: 1, valor: (p) => { const d = p.valor - p.antes; return p.antes ? el('span', { class: d < 0 ? 'ruim' : d > 0 ? 'bom' : '' }, `${sinal(d)}${dinheiro(d)} (${sinal(d)}${pct(d / p.antes)})`) : '—'; } },
    { titulo: t('Dólar'), n: 1, valor: (p) => (p.dolar ? cotacao(p.dolar) : '—') }, { titulo: t('Euro'), n: 1, valor: (p) => (p.euro ? cotacao(p.euro) : '—') },
    { titulo: '', n: 1, valor: (p) => el('button', { class: 'link', type: 'button', 'aria-label': t`Apagar gravação de ${dia(p.data)}`, onclick: () => apagarFoto(p) }, t('Apagar')) },
  ], [...pontos].reverse()));
}
async function carregarEvolucao() {
  try { fotos = (await api('evolucao')).fotos; desenharEvolucao(); } catch (e) { avisar(traduzir(e.message)); }
}
async function apagarFoto(p) {
  if (!confirm(t`Apagar a gravação de ${dia(p.data)}? Não dá para desfazer.`)) return;
  try { await api(`evolucao?data=${p.data}`, { method: 'DELETE' }); await carregarEvolucao(); } catch (e) { avisar(traduzir(e.message)); }
}

// O botão do topo muda só o total grande. Sem a cotação da moeda escolhida, ele volta para real até ela chegar.
function desenharTotal() {
  const emUso = convertido(carteira.total, moedaTotal) ? moedaTotal : 'BRL';
  escrever('total', exibir(carteira.total, emUso));
  for (const b of document.querySelectorAll('[data-moeda]')) {
    b.setAttribute('aria-pressed', b.dataset.moeda === emUso);
    b.disabled = b.dataset.moeda !== 'BRL' && !convertido(carteira.total, b.dataset.moeda);
  }
}
function desenhar() {
  const c = carteira, f = c.fontes;
  $('apresentacao').hidden = !c.arquivo.vazia;
  desenharTotal();
  $('subtotal').textContent = `${c.dolar ? t`Dólar a ${cotacao(c.dolar)} · ` : ''}${c.euro ? t`Euro a ${cotacao(c.euro)} · ` : ''}${c.usdEur ? `US$ 1 = € ${c.usdEur.toLocaleString(local(), { minimumFractionDigits: 4, maximumFractionDigits: 4 })} · ` : ''}${t`Atualizado às ${new Date(c.geradoEm).toLocaleTimeString(local(), { timeStyle: 'short' })}`}`;
  desenharArquivo();
  const btc = c.posicoes.filter((p) => p.fonte === 'Bitcoin'), saldoBtc = btc.reduce((t, p) => t + (p.valorBRL ?? 0), 0);
  const botao = (id, texto, cheio) => { $(id).textContent = texto; $(id).classList.toggle('simples', cheio); };
  $('info-bitcoin').replaceChildren(...(f.bitcoin.length ? [
    el('strong', { class: 'saldo' }, exibir(saldoBtc, 'Bitcoin')),
    el('div', {}, `${qtd(btc.reduce((t, p) => t + p.quantidade, 0))} BTC`),
    el('div', { title: t('Média das contas juntas, pelo preço do Bitcoin na hora em que cada valor chegou à carteira.') }, `${t('Preço médio:')} `, el('b', { class: 'medio-btc' }, c.medioBtc ? dinheiro(c.medioBtc, 'USD') : t('indisponível agora'))),
    el('div', { class: 'nomes' }, ...f.bitcoin.map((b) => el('span', {}, b.rotulo)))] : [t('Nenhuma chave informada.')]));
  botao('abrir-xpub', f.bitcoin.length ? t('Outra chave') : t('Informar xpub'), f.bitcoin.length > 0);
  const b3 = c.posicoes.filter((p) => p.fonte === 'B3');
  $('info-b3').replaceChildren(...(f.b3 ? [
    f.b3.posicoes ? el('strong', { class: 'saldo' }, dinheiro(b3.reduce((t, p) => t + (p.valorBRL ?? 0), 0))) : null,
    el('div', {}, f.b3.posicoes ? t`Posição enviada em ${dia(f.b3.posicaoEm ?? f.b3.atualizadoEm)}` : t('Falta enviar o Excel de Posição.')),
    f.b3.posicoes ? el('div', {}, papeis(f.b3.posicoes)) : null].filter(Boolean) : [t('Envie o Excel de Posição, baixado no site da B3.')]));
  botao('abrir-b3', f.b3 ? t('Novo Excel') : t('Enviar Excel'), Boolean(f.b3));
  const acoes = c.posicoes.filter((p) => p.fonte === 'Revolut');
  $('info-revolut').replaceChildren(...(f.revolut ? [
    el('strong', { class: 'saldo' }, dinheiro(acoes.reduce((t, p) => t + (p.valorEUR ?? 0), 0), 'EUR')),
    el('div', {}, `${acoes.length} ${acoes.length === 1 ? t('ação') : t('ações')}`),
    el('div', {}, f.revolut.dataExtrato ? t`Extrato de ${dia(f.revolut.dataExtrato)}` : t`Última operação em ${dia(f.revolut.ultimaOperacao)}`)] : [t('Envie o "Account Statement" de ações em PDF.')]));
  botao('abrir-revolut', f.revolut ? t('Novo extrato') : t('Enviar extrato'), Boolean(f.revolut));
  const bens = c.posicoes.filter((p) => ['Imóveis', 'Veículos'].includes(p.fonte));
  const { proprios, reservas } = separar(c.bens);
  $('info-bens').replaceChildren(...(proprios.length ? [
    el('strong', { class: 'saldo' }, dinheiro(bens.reduce((t, p) => t + (p.valorBRL ?? 0), 0))),
    el('div', { class: 'nomes' }, ...proprios.map((b) => el('span', {}, icone(CLASSE_BEM[b.tipo]), b.nome)))] : [t('Imóveis em real e veículos em euro, com o valor que você informar.')]));
  botao('abrir-bem', proprios.length ? t('Novo bem') : t('Adicionar bem'), proprios.length > 0);
  const nota = originalDasReservas(c.posicoes);
  $('info-reservas').replaceChildren(...(reservas.length ? [
    el('strong', { class: 'saldo' }, dinheiro(c.posicoes.filter((p) => p.fonte === 'Reservas').reduce((t, p) => t + (p.valorBRL ?? 0), 0))),
    nota ? el('div', {}, nota) : null,
    el('div', { class: 'nomes' }, ...reservas.map((b) => el('span', {}, b.nome)))].filter(Boolean) : [t('Dinheiro guardado em real, euro ou dólar, com a cotação do dia.')]));
  botao('abrir-reserva', reservas.length ? t('Nova reserva') : t('Adicionar reserva'), reservas.length > 0);
  desenharGerir();
  $('avisos').hidden = !c.avisos.length;
  $('avisos').replaceChildren(...c.avisos.map((a) => el('li', {}, traduzir(a))));
  desenharPosicoes(c); desenharEvolucao();
}

async function carregar() {
  $('atualizar').disabled = true;
  try { carteira = await api('carteira'); desenhar(); } catch (e) { avisar(traduzir(e.message)); } finally { $('atualizar').disabled = false; }
}
const separar = (bens) => ({ proprios: bens.filter((b) => b.tipo !== 'reserva'), reservas: bens.filter((b) => b.tipo === 'reserva') });
const itemDoBem = (b) => ({ nome: b.nome, icone: CLASSE_BEM[b.tipo], detalhe: `${dinheiro(b.valor, moedaDoBem(b))} · ${t`informado em ${dia(b.informadoEm)}`}`,
  acoes: [[t('Editar'), () => abrirBem(b)], [t('Remover'), () => excluir(t`Remover ${b.nome} do portal?`, `bens?id=${encodeURIComponent(b.id)}`)]] });
// "Gerenciar": lista de cada fonte, com editar e remover fora do cartão.
let gerindo = null;
const GERIR = {
  bitcoin: (c) => ({ titulo: t('Contas de Bitcoin'), itens: c.fontes.bitcoin.map((b) => ({ nome: b.rotulo, detalhe: `${b.saldo === null ? t('sem resposta') : `${qtd(b.saldo)} BTC`} · ${b.mascara}`,
    acoes: [[t('Remover'), () => excluir(t`Remover ${b.rotulo} do portal? Seus bitcoins não são afetados.`, `bitcoin?id=${encodeURIComponent(b.id)}`)]] })) }),
  revolut: (c) => ({ titulo: t('Extrato da Revolut'), itens: c.fontes.revolut ? [{ nome: c.fontes.revolut.dataExtrato ? t`Extrato de ${dia(c.fontes.revolut.dataExtrato)}` : t('Operações importadas'), detalhe: t`Enviado em ${hora(c.fontes.revolut.atualizadoEm)}`,
    acoes: [[t('Remover'), () => excluir(t('Apagar do portal tudo o que veio dos extratos da Revolut?'), 'revolut')]] }] : [] }),
  b3: (c) => ({ titulo: t('Dados da B3'), itens: c.fontes.b3 ? [{ nome: t('Posição da B3'), detalhe: `${papeis(c.fontes.b3.posicoes)} · ${t`enviada em ${hora(c.fontes.b3.atualizadoEm)}`}`,
    acoes: [[t('Remover'), () => excluir(t('Apagar do portal tudo o que veio da B3?'), 'b3')]] }] : [] }),
  bens: (c) => ({ titulo: t('Imóveis e veículos'), itens: separar(c.bens).proprios.map(itemDoBem) }),
  reservas: (c) => ({ titulo: t('Reservas'), itens: separar(c.bens).reservas.map(itemDoBem) }),
};
function desenharGerir() {
  for (const k of Object.keys(GERIR)) $(`gerir-${k}`).hidden = !GERIR[k](carteira).itens.length;
  if (!gerindo) return;
  const { titulo, itens } = GERIR[gerindo](carteira), foco = document.activeElement?.getAttribute('aria-label');
  if (!itens.length) return $('dlg-gerir').close();
  $('gerir-titulo').textContent = titulo;
  $('gerir-lista').replaceChildren(...itens.map((i) => el('li', {}, el('div', {}, i.icone ? icone(i.icone) : null, i.nome, el('small', {}, i.detalhe)),
    el('div', { class: 'acoes' }, ...i.acoes.map(([acao, fn]) => el('button', { class: 'link', type: 'button', 'aria-label': `${acao} ${i.nome}`, onclick: fn }, acao))))));
  // A página se atualiza sozinha: devolve o foco ao mesmo botão.
  if (foco) [...$('gerir-lista').querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === foco)?.focus();
}
async function excluir(pergunta, caminho) {
  if (!confirm(pergunta)) return;
  try { await api(caminho, { method: 'DELETE' }); await carregar(); } catch (e) { $('dlg-gerir').close(); avisar(traduzir(e.message)); }
}
const CLASSE_BEM = { imovel: 'Imóveis', veiculo: 'Veículos', reserva: 'Reservas' };
const bemNoFormulario = () => ({ id: bemEditado?.id, tipo: reservando ? 'reserva' : $('bem-tipo').value, moeda: reservando ? $('bem-moeda').value : undefined, nome: $('bem-nome').value, valor: lerValor($('bem-valor').value) });
let bemEditado = null, reservando = false;
function previaBem() {
  const b = bemNoFormulario(), moeda = moedaDoBem(b), v = b.valor;
  if (reservando) return previaReserva(moeda, v);
  const veiculo = moeda === 'EUR';
  $('bem-rotulo-nome').textContent = veiculo ? t('Modelo') : t('Nome do imóvel');
  $('bem-nome').placeholder = veiculo ? t('Ex.: Golf 2021') : t('Ex.: Apartamento');
  $('bem-rotulo').textContent = veiculo ? t('Valor em €') : t('Valor aproximado de mercado em R$');
  $('bem-valor').placeholder = veiculo ? t('Ex.: 18.000') : t('Ex.: 450.000');
  $('bem-previa').textContent = v ? t`Será salvo como ${v.toLocaleString(local(), { style: 'currency', currency: moeda })}.` : t('O valor não se atualiza sozinho. Edite quando mudar.');
}
function previaReserva(moeda, v) {
  const fx = moeda === 'BRL' ? null : moedaDa(moeda)[1];
  $('bem-rotulo-nome').textContent = t('Nome da reserva'); $('bem-nome').placeholder = t('Ex.: Reserva de emergência');
  $('bem-rotulo').textContent = moeda === 'BRL' ? t('Valor em R$') : moeda === 'EUR' ? t('Valor em €') : t('Valor em US$'); $('bem-valor').placeholder = t('Ex.: 10.000');
  $('bem-previa').textContent = !v ? t('A quantia só muda quando você editar. Em euro e dólar, o valor em reais segue a cotação do dia.')
    : `${t`Será salvo como ${v.toLocaleString(local(), { style: 'currency', currency: moeda })}.`}${fx ? ` ${t`Pela cotação de agora: ${cotacao(v * fx)}.`}` : ''}`;
}
function abrirBem(b = null, reserva = b?.tipo === 'reserva') {
  bemEditado = b; reservando = reserva;
  $('form-bem').reset();
  $('bem-campo-tipo').hidden = reserva; $('bem-campo-moeda').hidden = !reserva;
  $('dlg-bem-titulo').textContent = reserva ? (b ? t('Editar reserva') : t('Adicionar reserva')) : b ? t('Editar bem') : t('Adicionar bem');
  $('salvar-bem').textContent = reserva ? t('Salvar reserva') : t('Salvar bem');
  if (b) { $(reserva ? 'bem-moeda' : 'bem-tipo').value = reserva ? b.moeda : b.tipo; $('bem-nome').value = b.nome; $('bem-valor').value = b.valor.toLocaleString(local()); }
  $('erro-bem').hidden = true; previaBem(); $('dlg-bem').showModal();
}
// Arquivo .money: o único lugar onde os dados ficam guardados. A senha fica só na memória desta página.
let senhaMoney = null, enviarMoney = null, limpando = false;
function desenharArquivo() {
  const a = carteira.arquivo;
  $('arquivo-estado').textContent = a.vazia ? t('Abra o seu arquivo .money ou comece a cadastrar.')
    : a.pendente ? t`Há alterações por salvar${a.salvoEm ? t` desde ${hora(a.salvoEm)}` : ''}. Salve o .money antes de fechar ou recarregar a página.` : t`Tudo salvo no .money de ${hora(a.salvoEm)}.`;
  $('arquivo-estado').classList.toggle('pendente', a.pendente);
  $('salvar-money').disabled = $('limpar').disabled = a.vazia;
}
function pedirSenha({ titulo, texto, botao, repetir, enviar }) {
  $('form-money').reset(); $('erro-money').hidden = true;
  $('dlg-money-titulo').textContent = titulo; $('money-texto').textContent = texto; $('ok-money').textContent = botao;
  $('money-repete').hidden = !repetir; $('money-senha2').required = repetir;
  $('money-senha').autocomplete = repetir ? 'new-password' : 'current-password'; $('money-senha').minLength = repetir ? 4 : 0;
  enviarMoney = async (senha) => {
    if (repetir && senha !== $('money-senha2').value) throw new Error(t('As duas senhas estão diferentes.'));
    await enviar(senha);
  };
  $('dlg-money').showModal();
}
async function gravarMoney(senha) {
  const r = await api('money/salvar', { method: 'POST', body: JSON.stringify({ senha }) });
  const url = URL.createObjectURL(new Blob([r.texto], { type: 'application/octet-stream' }));
  el('a', { href: url, download: 'carteira.money' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  senhaMoney = senha;
  await carregar();
  avisar(t('Arquivo carteira.money enviado para o navegador. Confira se ele foi salvo antes de fechar a página.'));
}
async function salvarMoney() {
  avisar('');
  if (senhaMoney) { try { await gravarMoney(senhaMoney); } catch (e) { avisar(t`Não salvei. ${traduzir(e.message)}`); } return; }
  pedirSenha({ titulo: t('Salvar arquivo .money'), botao: t('Salvar arquivo'), repetir: true, enviar: gravarMoney,
    texto: t('Esta será a senha do arquivo, com 4 dígitos ou mais. Guarde-a bem: sem ela não dá para abrir, e não existe recuperação.') });
}
function lerMoney(arquivo) {
  pedirSenha({ titulo: t`Abrir ${arquivo.name}`, botao: t('Abrir arquivo'), repetir: false,
    texto: carteira?.arquivo.pendente ? t('Atenção: há alterações no portal que você ainda não salvou. Elas serão perdidas ao abrir este arquivo.') : t('Digite a senha do arquivo.'),
    enviar: async (senha) => {
      const r = await api('money/abrir', { method: 'POST', body: JSON.stringify({ senha, arquivo: await arquivo.text() }) });
      senhaMoney = senha;
      await Promise.all([carregar(), carregarEvolucao()]);
      avisar(t`${arquivo.name} aberto, com o que foi salvo em ${hora(r.salvoEm)}.`);
    } });
}

function mostrarOlho() {
  const texto = oculto ? t('Mostrar valores') : t('Ocultar valores');
  document.body.classList.toggle('oculto', oculto);
  $('olho').setAttribute('aria-pressed', oculto); $('olho').setAttribute('aria-label', texto); $('olho').title = texto;
}
$('olho').onclick = () => { oculto = !oculto; localStorage.setItem('ocultar', oculto ? '1' : '0'); mostrarOlho(); if (carteira) desenhar(); };
mostrarOlho();
for (const b of document.querySelectorAll('[data-moeda]')) b.onclick = () => { moedaTotal = b.dataset.moeda; localStorage.setItem('moeda', moedaTotal); if (carteira) desenharTotal(); };
$('atualizar').onclick = () => { avisar(''); carregar(); };
for (const k of Object.keys(GERIR)) $(`gerir-${k}`).onclick = () => { gerindo = k; desenharGerir(); $('dlg-gerir').showModal(); };
$('dlg-gerir').addEventListener('close', () => { gerindo = null; });
$('fechar-gerir').onclick = () => $('dlg-gerir').close();
$('abrir-xpub').onclick = () => { $('erro-xpub').hidden = true; $('dlg-xpub').showModal(); };
$('fechar-xpub').onclick = () => $('dlg-xpub').close();
$('dlg-xpub').addEventListener('close', () => $('form-xpub').reset());
$('form-xpub').onsubmit = async (ev) => {
  ev.preventDefault();
  $('salvar-xpub').disabled = true; $('erro-xpub').hidden = true;
  try {
    await api('bitcoin', { method: 'POST', body: JSON.stringify({ chave: $('chave').value, rotulo: $('rotulo').value }) });
    $('dlg-xpub').close(); avisar(t('Chave salva. Consultando o saldo…')); await carregar(); avisar('');
  } catch (e) { $('erro-xpub').textContent = traduzir(e.message); $('erro-xpub').hidden = false; } finally { $('salvar-xpub').disabled = false; }
};
$('salvar-money').onclick = salvarMoney;
// Tudo vive na memória da aba, então recarregar é a forma mais segura de não deixar nada para trás.
$('limpar').onclick = () => {
  if (!confirm(carteira?.arquivo.pendente ? t('Há alterações que você ainda não salvou, e elas serão perdidas. Limpar mesmo assim?') : t('Tirar todos os dados da tela? O arquivo .money no seu computador não muda.'))) return;
  limpando = true; location.reload();
};
$('abrir-money').onclick = () => { avisar(''); $('arquivo-money').click(); };
$('arquivo-money').onchange = () => { const [a] = $('arquivo-money').files; if (a) lerMoney(a); $('arquivo-money').value = ''; };
$('fechar-money').onclick = () => $('dlg-money').close();
$('dlg-money').addEventListener('close', () => $('form-money').reset());
$('form-money').onsubmit = async (ev) => {
  ev.preventDefault();
  $('ok-money').disabled = true; $('erro-money').hidden = true;
  try { await enviarMoney($('money-senha').value); $('dlg-money').close(); }
  catch (e) { $('erro-money').textContent = traduzir(e.message); $('erro-money').hidden = false; } finally { $('ok-money').disabled = false; }
};
$('abrir-bem').onclick = () => abrirBem();
$('abrir-reserva').onclick = () => abrirBem(null, true);
$('fechar-bem').onclick = () => $('dlg-bem').close();
$('bem-tipo').onchange = $('bem-moeda').onchange = $('bem-valor').oninput = previaBem;
$('form-bem').onsubmit = async (ev) => {
  ev.preventDefault();
  $('salvar-bem').disabled = true; $('erro-bem').hidden = true;
  try {
    await api('bens', { method: 'POST', body: JSON.stringify(bemNoFormulario()) });
    $('dlg-bem').close(); await carregar();
  } catch (e) { $('erro-bem').textContent = traduzir(e.message); $('erro-bem').hidden = false; } finally { $('salvar-bem').disabled = false; }
};
$('abrir-revolut').onclick = () => $('arquivo').click();
$('arquivo').onchange = async () => {
  const [arquivo] = $('arquivo').files;
  if (!arquivo) return;
  avisar(t('Lendo o extrato…'));
  try {
    const r = await api('revolut', { method: 'POST', body: arquivo });
    await carregar();
    avisar(r.posicoes !== undefined ? t`Extrato de ${dia(r.data)} lido: ${r.posicoes === 1 ? t`${1} posição` : t`${r.posicoes} posições`}, com a soma conferida.` : t`Extrato lido: ${r.adicionados} linhas novas, ${r.repetidos} já existiam.${r.ignoradas.length ? t` Não consegui ler as linhas ${r.ignoradas.slice(0, 10).join(', ')} do arquivo.` : ''}`);
  } catch (e) { avisar(traduzir(e.message)); } finally { $('arquivo').value = ''; }
};
$('abrir-b3').onclick = () => $('arquivo-b3').click();
$('arquivo-b3').onchange = async () => {
  const [arquivo] = $('arquivo-b3').files;
  if (!arquivo) return;
  avisar(t('Lendo o Excel da B3…'));
  try {
    const r = await api('b3', { method: 'POST', body: arquivo });
    await carregar();
    avisar(t`Posição lida: ${papeis(r.papeis)}, com a soma conferida.${r.fora.map((p) => t` ${p.produto} ficou fora, porque está sem quantidade no Excel (${dinheiro(p.valor)}).`).join('')} Salve o .money para guardar.`);
  } catch (e) { avisar(traduzir(e.message)); } finally { $('arquivo-b3').value = ''; }
};
// Rosácea fina, como o traçado de segurança das cédulas. É só decoração.
function tracado() {
  const svg = el('svg', { class: 'tracado', viewBox: '-100 -100 200 200', 'aria-hidden': 'true' });
  for (const [raio, onda, petalas, voltas] of [[78, 18, 12, 10], [44, 12, 8, 8]]) for (let i = 0; i < voltas; i++) {
    const pontos = Array.from({ length: 361 }, (_, g) => {
      const t = (g * Math.PI) / 180, r = raio + onda * Math.cos(petalas * t + (i * 2 * Math.PI) / voltas);
      return `${(r * Math.cos(t)).toFixed(2)} ${(r * Math.sin(t)).toFixed(2)}`;
    });
    svg.append(el('path', { d: `M${pontos.join('L')}Z` }));
  }
  document.querySelector('header').prepend(svg);
}
tracado();

// Textos fixos da página: guarda o original em português e troca no lugar, sem recarregar, para não perder os dados.
const ATRIBUTOS = ['aria-label', 'title', 'placeholder'];
const FIXOS = [...document.querySelectorAll('[data-t]')].map((e) => [e, e.innerHTML]);
const FIXOS_ATR = ATRIBUTOS.flatMap((a) => [...document.querySelectorAll(`main [${a}], dialog [${a}]`)].filter((e) => !e.closest('.idioma')).map((e) => [e, a, e.getAttribute(a)]));
const TITULO = document.title;
// Abre o programa de e-mail de quem clicou; o portal não envia nada. O endereço é montado aqui para robôs de spam não o acharem pronto na página.
function prepararContato() {
  const email = ['almeidascvn', 'gmail.com'].join('@'), assunto = t`Problema no Meu Patrimônio ${$('versao').textContent}`;
  const corpo = [t('O que aconteceu:'), '', '', t('O que eu estava fazendo:'), '', '', t('Não envie o arquivo .money, a senha nem a chave do Bitcoin.')].join('\r\n');
  $('reportar').href = `mailto:${email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  $('reportar').title = t`Escrever para ${email}`;
}
function aplicarIdioma(novo) {
  mudarIdioma(novo);
  document.documentElement.lang = idiomaAtual() === 'en' ? 'en' : 'pt-BR'; document.title = t(TITULO);
  for (const [e, texto] of FIXOS) e.innerHTML = t(texto);
  for (const [e, a, texto] of FIXOS_ATR) e.setAttribute(a, t(texto));
  for (const b of document.querySelectorAll('[data-idioma]')) b.setAttribute('aria-pressed', b.dataset.idioma === idiomaAtual());
  mostrarOlho(); prepararContato(); avisar('');
  if (carteira) desenhar();
}
for (const b of document.querySelectorAll('[data-idioma]')) b.onclick = () => { localStorage.setItem('idioma', b.dataset.idioma); aplicarIdioma(b.dataset.idioma); };
prepararContato();
if (localStorage.getItem('idioma') === 'en') aplicarIdioma('en');
const abas = [...document.querySelectorAll('[role=tab]')];
for (const [i, t] of abas.entries()) {
  t.onclick = () => abas.forEach((x) => { const ativa = x === t; x.setAttribute('aria-selected', ativa); x.tabIndex = ativa ? 0 : -1; $(x.getAttribute('aria-controls')).hidden = !ativa; });
  t.onkeydown = (ev) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (d) { const n = abas[(i + d + abas.length) % abas.length]; n.click(); n.focus(); } };
}
$('evo-classe').onchange = desenharEvolucao;
$('gravar').onclick = async () => {
  $('gravar').disabled = true; avisar(t('Gravando…'));
  try {
    const r = await api('evolucao', { method: 'POST' });
    await Promise.all([carregarEvolucao(), carregar()]);
    avisar(t`Patrimônio de ${dia(r.data)} gravado${r.substituiu ? t(', no lugar da gravação anterior de hoje') : ''}.`);
  } catch (e) { avisar(traduzir(e.message)); } finally { $('gravar').disabled = false; }
};
for (const b of document.querySelectorAll('[data-ajuda]')) b.onclick = () => $(`ajuda-${b.dataset.ajuda}`).showModal();
for (const b of document.querySelectorAll('.fechar-ajuda')) b.onclick = () => b.closest('dialog').close();
// Os dados estão só nesta aba: o navegador pergunta antes de sair se houver algo por salvar.
addEventListener('beforeunload', (ev) => { if (carteira?.arquivo.pendente && !limpando) ev.preventDefault(); });
carregar(); carregarEvolucao();
setInterval(() => { if (!document.hidden && !$('atualizar').disabled) carregar(); }, 60_000);
