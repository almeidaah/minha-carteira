// Leitor mínimo de CSV e Excel (.xlsx).
import { inflateSync } from 'fflate';

const utf8 = new TextDecoder();
export const comeca = (bytes, texto) => utf8.decode(bytes.subarray(0, texto.length)) === texto;

export function lerPlanilha(buffer) {
  if (comeca(buffer, 'PK')) return lerXlsx(buffer);
  if (comeca(buffer, '%PDF')) throw new Error('Esse arquivo é um PDF. Exporte o extrato em Excel ou CSV.');
  return lerCsv(new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, ''));
}

export function lerCsv(texto) {
  const cabecalho = texto.slice(0, texto.search(/[\r\n]|$/));
  const sep = [',', ';', '\t'].sort((a, b) => cabecalho.split(b).length - cabecalho.split(a).length)[0];
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo.replace(/\r$/, '')); linhas.push(linha); linha = []; campo = ''; }
    else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some((c) => c.trim()));
}

function abrirZip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = (i) => v.getUint16(i, true), u32 = (i) => v.getUint32(i, true);
  let fim = b.length - 22;
  while (fim >= 0 && u32(fim) !== 0x06054b50) fim--;
  if (fim < 0) throw new Error('O arquivo Excel está corrompido.');
  const arquivos = new Map();
  let p = u32(fim + 16);
  for (let i = 0, n = u16(fim + 10); i < n; i++) {
    const metodo = u16(p + 10), tamanho = u32(p + 20);
    const nNome = u16(p + 28), nExtra = u16(p + 30), nCom = u16(p + 32);
    const local = u32(p + 42);
    arquivos.set(utf8.decode(b.subarray(p + 46, p + 46 + nNome)), () => {
      const ini = local + 30 + u16(local + 26) + u16(local + 28);
      const dados = b.subarray(ini, ini + tamanho);
      return utf8.decode(metodo === 0 ? dados : inflateSync(dados));
    });
    p += 46 + nNome + nExtra + nCom;
  }
  return arquivos;
}

const desescapar = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const textos = (xml) => [...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => desescapar(m[1])).join('');

function lerXlsx(b) {
  const zip = abrirZip(b);
  const planilhas = [...zip.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((a, c) => a.localeCompare(c, 'en', { numeric: true }));
  if (!planilhas.length) throw new Error('Não encontrei nenhuma planilha no arquivo.');
  const comuns = zip.has('xl/sharedStrings.xml')
    ? [...zip.get('xl/sharedStrings.xml')().matchAll(/<(?:\w+:)?si(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => textos(m[1] ?? '')) : [];
  const linhas = [];
  for (const nome of planilhas) {
    for (const [, corpo = ''] of zip.get(nome)().matchAll(/<(?:\w+:)?row(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const linha = [];
      for (const [, attrs, conteudo = ''] of corpo.matchAll(/<(?:\w+:)?c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = attrs.match(/\sr="([A-Z]+)\d+"/)?.[1];
        const col = ref ? [...ref].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : linha.length;
        const tipo = attrs.match(/\st="(\w+)"/)?.[1];
        const v = conteudo.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
        linha[col] = tipo === 'inlineStr' ? textos(conteudo) : v === undefined ? '' : tipo === 's' ? comuns[Number(v)] ?? '' : desescapar(v);
      }
      const cheia = Array.from(linha, (c) => c ?? '');
      if (cheia.some((c) => c.trim())) linhas.push(cheia);
    }
  }
  return linhas;
}

export function numero(valor) {
  let s = String(valor ?? '').trim();
  if (/^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s)) return Number(s);
  const negativo = /^\(.*\)$|[-−]/.test(s);
  s = s.replace(/[^\d.,]/g, '');
  if (!s) return null;
  const v = s.lastIndexOf(','), p = s.lastIndexOf('.');
  if (v >= 0 && p >= 0) s = v > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (v >= 0) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (s.split('.').length > 2) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? (negativo ? -n : n) : null;
}
