// Lê o "Account Statement" em PDF da Revolut e devolve só a posição atual.
import { getDocument, GlobalWorkerOptions, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { numero } from './spreadsheet.mjs';

if (typeof document !== 'undefined') GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';
const MESES = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
const LINHA = /^(\S+)\s+(.*?)\s*\b([A-Z]{2}[A-Z0-9]{9}\d)\s+([\d.,]+)\s+(\S+)\s+(\S+)\s+[\d.,]+%$/;

async function linhasDoPdf(buffer) {
  const tarefa = getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: VerbosityLevel.ERRORS });
  try {
    const pdf = await tarefa.promise, saida = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      const linhas = [];
      for (const i of items) {
        if (!i.str?.trim()) continue;
        const [x, y] = [i.transform[4], i.transform[5]];
        let l = linhas.find((k) => Math.abs(k.y - y) < 2.5);
        if (!l) linhas.push(l = { y, itens: [] });
        // O negrito do extrato é o mesmo texto desenhado mais de uma vez no mesmo lugar.
        if (!l.itens.some((k) => k.str === i.str && Math.abs(k.x - x) < 1.5)) l.itens.push({ x, str: i.str });
      }
      linhas.sort((a, b) => b.y - a.y);
      saida.push(...linhas.map((l) => l.itens.sort((a, b) => a.x - b.x).map((k) => k.str.trim()).join(' ').replace(/\s+/g, ' ')));
    }
    return saida;
  } catch (e) {
    throw new Error(e.name === 'PasswordException' ? 'Esse PDF está protegido por senha.' : 'Não consegui abrir esse PDF.');
  } finally { await tarefa.destroy(); }
}

const data = (d, m, a) => `${a}-${MESES[m.slice(0, 3).toLowerCase()]}-${d.padStart(2, '0')}`;

export function lerPosicoes(linhas) {
  const periodo = linhas.join('\n').match(/Period\s+\d{1,2} \w{3,} \d{4}\s*-\s*(\d{1,2}) (\w{3,}) (\d{4})/);
  if (!periodo || !linhas.some((l) => /Portfolio breakdown/.test(l))) {
    throw new Error('Não reconheci esse PDF. Exporte da Revolut o "Account Statement" de ações, em inglês.');
  }
  const posicoes = [], caixa = [];
  let moeda = null, soma = 0, quantas = 0;
  for (const l of linhas) {
    const titulo = l.match(/^([A-Z]{3}) Portfolio breakdown$/);
    if (titulo) { moeda = titulo[1]; soma = 0; quantas = 0; continue; }
    if (!moeda) continue;
    const total = l.match(/^Positions Value\s+(\S+)/i);
    if (total) {
      // Confere com o total impresso: se alguma linha não foi lida, não salva nada.
      const impresso = numero(total[1]);
      if (impresso === null || Math.abs(soma - impresso) > 0.01 * (quantas + 1)) {
        throw new Error(`A soma das posições em ${moeda} não bate com o total do extrato. Nada foi salvo.`);
      }
      continue;
    }
    const dinheiro = l.match(/^Cash value\s+(\S+)/i);
    if (dinheiro) { caixa.push({ moeda, valor: numero(dinheiro[1]) }); moeda = null; continue; }
    const m = l.match(LINHA);
    if (!m) continue;
    const p = { ticker: m[1], nome: m[2], isin: m[3], quantidade: numero(m[4]), preco: numero(m[5]), valor: numero(m[6]), moeda };
    if (!(p.quantidade > 0) || p.preco === null || p.valor === null) throw new Error(`Não consegui ler os números de ${p.ticker}. Nada foi salvo.`);
    posicoes.push(p); soma += p.valor; quantas++;
  }
  if (moeda) throw new Error('O extrato parece incompleto: faltou o total das posições. Nada foi salvo.');
  return { data: data(periodo[1], periodo[2], periodo[3]), posicoes, caixa };
}

export const lerExtratoPdf = async (buffer) => lerPosicoes(await linhasDoPdf(buffer));
