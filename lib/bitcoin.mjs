// Lê saldo e transações pela chave pública da conta, no mesmo tipo de servidor que o Trezor Suite usa.
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { rede } from './rede.mjs';

const SERVIDORES = ['https://btc1.trezor.io', 'https://btc2.trezor.io', 'https://btc3.trezor.io'];
const ALFABETO = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const VERSOES = { '0488b21e': 'xpub', '049d7cb2': 'ypub', '04b24746': 'zpub' };

export class ErroDeEntrada extends Error {}

function base58check(texto) {
  let n = 0n;
  for (const c of texto) {
    const i = ALFABETO.indexOf(c);
    if (i < 0) return null;
    n = n * 58n + BigInt(i);
  }
  const hex = n.toString(16).padStart(164, '0');
  if (hex.length !== 164) return null;
  const bytes = hexToBytes(hex), corpo = bytes.subarray(0, 78);
  return bytesToHex(sha256(sha256(corpo)).subarray(0, 4)) === hex.slice(156) ? corpo : null;
}

export function validarChave(entrada) {
  const bruto = String(entrada ?? '').trim();
  if (bruto.split(/\s+/).length >= 11 || /[xyzt]prv/i.test(bruto)) {
    throw new ErroDeEntrada('Isso parece uma chave privada ou frase de recuperação. Nunca digite isso em lugar nenhum: o portal só precisa da chave pública (xpub, ypub ou zpub).');
  }
  const chave = bruto.replace(/\s+/g, '');
  const interno = chave.match(/[xyz]pub[1-9A-HJ-NP-Za-km-z]+/)?.[0];
  if (!interno) throw new ErroDeEntrada('Não reconheci a chave. Ela começa com xpub, ypub ou zpub.');
  if (chave !== interno && !/^(pkh|wpkh|tr|sh\(wpkh)\([0-9A-Za-z[\]\/'<>;*]+\)\)?(#[0-9a-z]{8})?$/.test(chave)) {
    throw new ErroDeEntrada('Há caracteres sobrando em volta da chave. Copie só a chave pública.');
  }
  const corpo = base58check(interno);
  if (!corpo || !VERSOES[bytesToHex(corpo.subarray(0, 4))]) {
    throw new ErroDeEntrada('A chave está incompleta ou com algum caractere trocado. Copie de novo no Trezor Suite.');
  }
  return chave;
}

export const mascarar = (chave) => {
  const k = chave.match(/[xyz]pub\w+/)[0];
  return `${k.slice(0, 8)}…${k.slice(-4)}`;
};

export const novaConta = (chave, rotulo) => ({ id: crypto.randomUUID(), chave, rotulo: String(rotulo || '').trim().slice(0, 40) || 'Bitcoin' });

async function pedir(caminho, buscar, pausa = 1500) {
  let ultimo;
  for (const [i, servidor] of [...SERVIDORES, ...SERVIDORES].entries()) {
    // Segunda volta só depois de uma pausa: o servidor é público e às vezes recusa por excesso de pedidos.
    if (i === SERVIDORES.length) await new Promise((r) => setTimeout(r, pausa));
    try {
      const r = await buscar(servidor + caminho, { signal: AbortSignal.timeout(22_000) });
      if (r.ok) return await r.json();
      ultimo = new Error(`o servidor respondeu ${r.status}`);
    } catch (e) { ultimo = e; }
  }
  // Não inclui a URL, para a chave nunca aparecer em mensagem ou log.
  throw new Error(`Não consegui consultar a rede Bitcoin (${ultimo.name === 'TimeoutError' ? 'tempo esgotado' : ultimo.message}).`);
}

const soma = (lista = []) => lista.filter((x) => x.isOwn).reduce((t, x) => t + BigInt(x.value ?? 0), 0n);

export async function consultarConta(chave, buscar = rede, pausa) {
  const transacoes = [];
  let pagina = 1, total = 1, resumo;
  do {
    resumo = await pedir(`/api/v2/xpub/${encodeURIComponent(chave)}?details=txs&tokens=used&pageSize=200&page=${pagina}`, buscar, pausa);
    total = resumo.totalPages ?? 1;
    for (const t of resumo.transactions ?? []) {
      const liquido = soma(t.vout) - soma(t.vin);
      transacoes.push({
        id: t.txid,
        data: t.blockTime ? new Date(t.blockTime * 1000).toISOString() : null,
        confirmada: (t.confirmations ?? 0) > 0,
        btc: Number(liquido) / 1e8,
      });
    }
  } while (++pagina <= total);
  return {
    saldo: Number(BigInt(resumo.balance ?? 0) + BigInt(resumo.unconfirmedBalance ?? 0)) / 1e8,
    transacoes,
    consultadoEm: new Date().toISOString(),
  };
}
