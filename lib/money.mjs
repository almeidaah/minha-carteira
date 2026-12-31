// Arquivo .money: toda a carteira e a evolução em um só arquivo, cifrado com a senha (scrypt + AES-256-GCM).
// Roda inteiro no navegador: nem o arquivo nem a senha saem do computador.
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { ErroDeEntrada, validarChave } from './bitcoin.mjs';

const VERSAO = 1, SENHA_MINIMA = 4, SELO = 16;
const bytes = (texto) => new TextEncoder().encode(texto);
const deBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function paraBase64(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
async function chaveDe(senha, sal, uso) {
  const chave = await scryptAsync(bytes(senha.normalize('NFC')), sal, { N: 2 ** 17, r: 8, p: 1, dkLen: 32 });
  return crypto.subtle.importKey('raw', chave, 'AES-GCM', false, [uso]);
}
// O cabeçalho fica legível, mas faz parte da conferência: se alguém mudar a data, o arquivo não abre.
const cifra = (iv, salvoEm) => ({ name: 'AES-GCM', iv, additionalData: bytes(`money|${VERSAO}|${salvoEm}`), tagLength: SELO * 8 });

export async function fechar(conteudo, senha, salvoEm = new Date().toISOString()) {
  if (typeof senha !== 'string' || senha.length < SENHA_MINIMA) throw new ErroDeEntrada(`Use uma senha de pelo menos ${SENHA_MINIMA} dígitos ou letras.`);
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const tudo = new Uint8Array(await crypto.subtle.encrypt(cifra(iv, salvoEm), await chaveDe(senha, sal, 'encrypt'), bytes(JSON.stringify(conteudo))));
  return JSON.stringify({ formato: 'money', versao: VERSAO, salvoEm, sal: paraBase64(sal), iv: paraBase64(iv), selo: paraBase64(tudo.subarray(-SELO)), dados: paraBase64(tudo.subarray(0, -SELO)) });
}

export async function abrir(texto, senha) {
  let a;
  try { a = JSON.parse(texto); } catch { /* cai na conferência abaixo */ }
  if (a?.formato !== 'money' || ![a.salvoEm, a.sal, a.iv, a.selo, a.dados].every((x) => typeof x === 'string')) throw new ErroDeEntrada('Esse não é um arquivo .money válido.');
  if (a.versao !== VERSAO) throw new ErroDeEntrada('Esse arquivo foi feito por outra versão do portal.');
  let conteudo;
  try {
    const dados = deBase64(a.dados), selo = deBase64(a.selo), tudo = new Uint8Array(dados.length + SELO);
    if (selo.length !== SELO) throw new Error('selo');
    tudo.set(dados); tudo.set(selo, dados.length);
    const aberto = await crypto.subtle.decrypt(cifra(deBase64(a.iv), a.salvoEm), await chaveDe(String(senha ?? ''), deBase64(a.sal), 'decrypt'), tudo);
    conteudo = JSON.parse(new TextDecoder().decode(aberto));
  } catch { throw new ErroDeEntrada('Senha errada ou arquivo danificado. Nada foi alterado no portal.'); }
  const { carteira, evolucao } = conteudo;
  if (!Array.isArray(carteira?.bitcoin) || !Array.isArray(carteira.bens) || !Array.isArray(evolucao?.fotos)) throw new ErroDeEntrada('O conteúdo desse arquivo está incompleto. Nada foi alterado no portal.');
  for (const c of carteira.bitcoin) validarChave(c.chave);
  return { salvoEm: a.salvoEm, carteira, evolucao };
}

// Marca do que você cadastrou, sem saldos e preços que mudam sozinhos: serve para saber se falta salvar.
export const marcaDe = ({ bitcoin, b3, revolut, bens }, { fotos }) => bytesToHex(sha256(bytes(JSON.stringify([bitcoin, b3, revolut, bens, fotos]))));
