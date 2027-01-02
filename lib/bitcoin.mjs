// Lê saldo e transações de uma conta. A chave pública fica aqui: só os endereços, um a um, são consultados.
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { emLotes, esperar } from './quotes.mjs';
import { ramosDe } from './addresses.mjs';
import { rede } from './network.mjs';

// Exploradores públicos com a mesma forma de consulta. O segundo só entra quando o primeiro recusa ou demora.
const SERVIDORES = ['https://mempool.space/api', 'https://blockstream.info/api'];
const PAUSAS = [1500, 4000, 10_000, 20_000], DEMORA = 2000, SEM_USO = 20, POR_PAGINA = 25;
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

// Pergunta ao primeiro servidor e, se ele recusar ou demorar, também ao segundo. Vale a primeira resposta boa.
async function perguntar(caminho, buscar) {
  const fim = new AbortController();
  let recusou;
  const falha = new Promise((r) => { recusou = r; });
  const um = async (servidor) => {
    const r = await buscar(servidor + caminho, { signal: AbortSignal.any([fim.signal, AbortSignal.timeout(10_000)]) });
    if (!r.ok) throw new Error(`o servidor respondeu ${r.status}`);
    return r.json();
  };
  try {
    return await Promise.any([
      um(SERVIDORES[0]).catch((e) => { recusou(); throw e; }),
      Promise.race([falha, esperar(DEMORA, fim.signal)]).then(() => um(SERVIDORES[1])),
    ]);
  } catch (e) { throw e.errors[0]; } finally { fim.abort(); }
}

async function pedir(caminho, buscar, pausas) {
  for (let volta = 0; ; volta++) {
    try { return await perguntar(caminho, buscar); } catch (e) {
      // Os servidores são públicos e limitam a quantidade de pedidos: espera um pouco e tenta de novo.
      if (volta < pausas.length) { await new Promise((r) => setTimeout(r, pausas[volta])); continue; }
      // Não inclui a URL, para nenhum endereço aparecer em mensagem ou log.
      throw new Error(`Não consegui consultar a rede Bitcoin (${e.name === 'TimeoutError' ? 'tempo esgotado' : e.message}).`);
    }
  }
}

// Percorre um ramo até achar 20 endereços seguidos sem uso, como fazem as carteiras.
async function percorrer(enderecoDe, pedirJson) {
  const vistos = [];
  let semUso = 0;
  while (semUso < SEM_USO) {
    const novos = Array.from({ length: SEM_USO - semUso }, (_, i) => enderecoDe(vistos.length + i));
    for (const r of await emLotes(novos, (e) => pedirJson(`/address/${e}`), 4)) {
      const usos = r.chain_stats.tx_count + r.mempool_stats.tx_count;
      vistos.push({ endereco: r.address, usos, marca: `${r.chain_stats.tx_count}|${r.mempool_stats.tx_count}`, confirmadas: r.chain_stats.tx_count,
        saldo: [r.chain_stats, r.mempool_stats].reduce((t, s) => t + s.funded_txo_sum - s.spent_txo_sum, 0) });
      semUso = usos ? 0 : semUso + 1;
    }
  }
  return vistos;
}

// Transações já lidas de um endereço só são pedidas de novo quando a quantidade muda.
const lidas = new Map();
async function transacoesDe({ endereco, marca, confirmadas }, pedirJson) {
  const guardada = lidas.get(endereco);
  if (guardada?.marca === marca) return guardada.txs;
  const txs = await pedirJson(`/address/${endereco}/txs`);
  let pagina = txs.filter((t) => t.status.confirmed), n = pagina.length;
  while (n < confirmadas && pagina.length >= POR_PAGINA) {
    pagina = await pedirJson(`/address/${endereco}/txs/chain/${pagina.at(-1).txid}`);
    txs.push(...pagina); n += pagina.length;
  }
  lidas.set(endereco, { marca, txs });
  return txs;
}

export async function consultarConta(chave, buscar = rede, pausas = PAUSAS) {
  const pedirJson = (caminho) => pedir(caminho, buscar, pausas), enderecos = [];
  for (const ramo of ramosDe(chave)) enderecos.push(...await percorrer(ramo, pedirJson));
  const meus = new Set(enderecos.map((e) => e.endereco)), txs = new Map();
  for (const lista of await emLotes(enderecos.filter((e) => e.usos), (e) => transacoesDe(e, pedirJson), 4)) for (const t of lista) txs.set(t.txid, t);
  const soma = (saidas) => saidas.reduce((t, s) => t + (meus.has(s?.scriptpubkey_address) ? s.value : 0), 0);
  return {
    saldo: enderecos.reduce((t, e) => t + e.saldo, 0) / 1e8,
    transacoes: [...txs.values()].map((t) => ({
      id: t.txid,
      data: t.status.block_time ? new Date(t.status.block_time * 1000).toISOString() : null,
      confirmada: t.status.confirmed,
      btc: (soma(t.vout) - soma(t.vin.map((v) => v.prevout))) / 1e8,
    })),
    consultadoEm: new Date().toISOString(),
  };
}
