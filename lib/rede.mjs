// Consultas à internet. O Yahoo e a Trezor não aceitam pedidos vindos direto de uma página,
// então no navegador esses dois passam pela função /api/consulta, que só repassa a pergunta.
const NO_NAVEGADOR = typeof document !== 'undefined';
const POR_FUNCAO = /^https:\/\/(query1\.finance\.yahoo\.com|btc\d\.trezor\.io)\//;

export function rede(url, { signal } = {}) {
  if (!NO_NAVEGADOR) return fetch(url, { signal, headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' } });
  if (!POR_FUNCAO.test(url)) return fetch(url, { signal, referrerPolicy: 'no-referrer' });
  // O endereço vai no corpo do pedido, e não na URL, para a xpub não aparecer em registros de acesso.
  return fetch('/api/consulta', { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-carteira': '1' }, body: JSON.stringify({ url }) });
}
