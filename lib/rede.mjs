// Consultas à internet. O Yahoo não aceita pedidos vindos direto de uma página, então no navegador
// ele passa pela função /api/consulta, que só repassa a pergunta.
const NO_NAVEGADOR = typeof document !== 'undefined';
const POR_FUNCAO = /^https:\/\/query1\.finance\.yahoo\.com\//;

export function rede(url, { signal } = {}) {
  if (!NO_NAVEGADOR) return fetch(url, { signal, headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' } });
  if (!POR_FUNCAO.test(url)) return fetch(url, { signal, referrerPolicy: 'no-referrer' });
  // O endereço vai no corpo do pedido, e não na URL, para os códigos dos ativos não aparecerem em registros de acesso.
  return fetch('/api/consulta', { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-carteira': '1' }, body: JSON.stringify({ url }) });
}
