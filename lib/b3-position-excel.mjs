// Lê o Excel de Posição da Área do Investidor da B3: uma aba por tipo de produto, cada uma com o seu cabeçalho e o seu total.
import { lerPlanilha, numero } from './spreadsheet.mjs';

const limpar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const data = (s) => { const m = String(s ?? '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

const ehCabecalho = (l) => l[0] === 'produto' && l.includes('instituicao') && l.includes('quantidade');

function tipoDaAba(c) {
  if (c.includes('emissor') && c.includes('indexador')) return 'Renda Fixa';
  if (c.includes('valor aplicado')) return 'Tesouro Direto';
  if (c.includes('cnpj do fundo')) return c.includes('administrador') ? 'Fundo de Investimento' : 'ETF';
  if (c.includes('cnpj da empresa')) return 'Ações';
  throw new Error('O Excel de Posição tem uma aba que eu ainda não conheço, então não importei nada, para o total não sair errado.');
}

export function lerPosicao(buffer) {
  const linhas = lerPlanilha(buffer);
  if (!ehCabecalho((linhas[0] ?? []).map(limpar))) throw new Error('Não reconheci esse arquivo. Envie o Excel de Posição, baixado em Extratos na Área do Investidor da B3.');
  const posicoes = [], semQuantidade = [];
  let aba = null;
  // A soma das linhas precisa bater com o total que a própria B3 escreveu na aba.
  const fechar = () => {
    if (aba && (aba.total === null || Math.abs(aba.soma - aba.total) > 0.05)) throw new Error(`A soma de ${aba.grupo} não bate com o total escrito no Excel, então não importei nada.`);
  };
  for (const l of linhas) {
    const c = l.map(limpar);
    if (ehCabecalho(c)) { fechar(); aba = { c, grupo: tipoDaAba(c), soma: 0, total: null }; continue; }
    const campo = (nome) => { const i = aba.c.indexOf(nome); return i < 0 ? '' : String(l[i] ?? '').trim(); };
    const produto = campo('produto');
    if (!produto) { const n = l.map(numero).findLast((v) => v !== null); if (n !== undefined) aba.total = n; continue; }
    const quantidade = numero(campo('quantidade')) ?? 0;
    // Na renda fixa, a B3 preenche só uma destas colunas, conforme o papel.
    const valor = ['valor atualizado', 'valor atualizado curva', 'valor atualizado mtm', 'valor atualizado fechamento'].map((n) => numero(campo(n))).find((v) => v !== null) ?? null;
    if (valor === null) throw new Error(`${produto} está sem valor no Excel, então não importei nada.`);
    aba.soma += valor;
    // Papel já pago pode continuar na lista por uns dias, sem quantidade.
    if (!quantidade) { semQuantidade.push({ produto, valor }); continue; }
    posicoes.push({ grupo: aba.grupo, categoria: '', codigo: campo('codigo de negociacao'), produto, instituicao: campo('instituicao'), quantidade, preco: numero(campo('preco de fechamento')), valor, vencimento: data(campo('vencimento')) });
  }
  fechar();
  if (!posicoes.length) throw new Error('Esse Excel de Posição está vazio. Confira a data escolhida no site da B3.');
  return { posicoes, semQuantidade };
}
