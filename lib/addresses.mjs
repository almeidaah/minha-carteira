// Calcula os endereços de uma conta a partir da chave pública, sem enviar a chave a ninguém.
import { HDKey } from '@scure/bip32';
import { p2pkh, p2sh, p2tr, p2wpkh } from '@scure/btc-signer';

const VERSAO = { xpub: 0x0488b21e, ypub: 0x049d7cb2, zpub: 0x04b24746 };
const FORMATOS = {
  legado: (k) => p2pkh(k).address,
  compativel: (k) => p2sh(p2wpkh(k)).address,
  segwit: (k) => p2wpkh(k).address,
  taproot: (k) => p2tr(k.slice(1)).address,
};
const DA_CHAVE = { xpub: 'legado', ypub: 'compativel', zpub: 'segwit' };
const DA_FUNCAO = { 'pkh(': 'legado', 'sh(wpkh(': 'compativel', 'wpkh(': 'segwit', 'tr(': 'taproot' };

// Aceita a chave pura ou o descritor do Trezor Suite, como tr([…]xpub…/<0;1>/*). Devolve os ramos (recebimento e troco).
export function ramosDe(chave) {
  const m = chave.match(/^(pkh\(|sh\(wpkh\(|wpkh\(|tr\()?(?:\[[^\]]*\])?(([xyz]pub)[1-9A-HJ-NP-Za-km-z]+)([^)#]*)/);
  const caminho = m?.[4].match(/^(?:\/(?:<(\d+);(\d+)>|(\d+))\/\*)?$/);
  if (!caminho) throw new Error('formato de chave não suportado');
  const raiz = HDKey.fromExtendedKey(m[2], { public: VERSAO[m[3]], private: 0 }), endereco = FORMATOS[m[1] ? DA_FUNCAO[m[1]] : DA_CHAVE[m[3]]];
  const ramos = caminho[3] ? [caminho[3]] : [caminho[1] ?? 0, caminho[2] ?? 1];
  return ramos.map((r) => { const ramo = raiz.deriveChild(Number(r)); return (i) => endereco(ramo.deriveChild(i).publicKey); });
}
