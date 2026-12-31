// Repassa ao Yahoo e à Trezor só as perguntas que o portal faz. Não guarda nem registra nada.
const PERMITIDOS = [
  /^https:\/\/query1\.finance\.yahoo\.com\/v8\/finance\/chart\/[A-Z0-9.-]{1,20}(%3DX|=X)?\?(range=1d&interval=1d|period1=\d{1,12}&period2=\d{1,12}&interval=1d)$/,
  /^https:\/\/btc[123]\.trezor\.io\/api\/v2\/xpub\/[A-Za-z0-9%()*'._-]{20,400}\?details=txs&tokens=used&pageSize=200&page=\d{1,4}$/,
];
const CABECALHOS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const recusar = (status, erro) => new Response(JSON.stringify({ erro }), { status, headers: CABECALHOS });

export async function consultar(pedido, buscar = fetch) {
  // Só a própria página pode usar: outro site não consegue mandar este cabeçalho nem a mesma origem.
  const origem = pedido.headers.get('origin'), host = pedido.headers.get('host') ?? new URL(pedido.url).host;
  if (pedido.headers.get('x-carteira') !== '1' || !origem || URL.parse(origem)?.host !== host) return recusar(403, 'Acesso recusado.');
  let url;
  try {
    const texto = await pedido.text();
    if (texto.length > 2000) throw new Error('grande');
    ({ url } = JSON.parse(texto));
  } catch { return recusar(400, 'Pedido inválido.'); }
  if (typeof url !== 'string' || !PERMITIDOS.some((p) => p.test(url))) return recusar(400, 'Consulta não permitida.');
  try {
    const r = await buscar(url, { redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' } });
    return new Response(await r.text(), { status: r.status, headers: CABECALHOS });
  } catch { return recusar(502, 'A fonte não respondeu.'); }
}
