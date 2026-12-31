// Para usar no próprio computador: entrega a pasta dist e a mesma função que roda na Vercel.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { consultar } from './lib/consulta.mjs';

const RAIZ = import.meta.dirname, PORTA = Number(process.env.PORT) || 4190;
const TIPOS = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', txt: 'text/plain', xml: 'application/xml' };
const { headers: [{ headers }] } = JSON.parse(await readFile(path.join(RAIZ, 'vercel.json'), 'utf8'));
const seguranca = Object.fromEntries(headers.map((h) => [h.key, h.value]));

createServer(async (req, res) => {
  // Recusa outros nomes de host, para um site qualquer não alcançar o portal pelo seu navegador.
  if (![`localhost:${PORTA}`, `127.0.0.1:${PORTA}`].includes(req.headers.host)) { res.writeHead(403).end(); return; }
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'POST' && url.pathname === '/api/consulta') {
    const r = await consultar(new Request(url, { method: 'POST', headers: req.headers, body: req, duplex: 'half' }));
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
    return;
  }
  const nome = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  try {
    if (!/^[\w.-]+$/.test(nome)) throw new Error('caminho');
    const conteudo = await readFile(path.join(RAIZ, 'dist', nome));
    res.writeHead(200, { ...seguranca, 'cache-control': 'no-store', 'content-type': `${TIPOS[nome.split('.').at(-1)] ?? 'text/plain'}; charset=utf-8` }).end(conteudo);
  } catch { res.writeHead(404).end('Não encontrado.'); }
}).listen(PORTA, '127.0.0.1', () => console.log(`Portal em http://localhost:${PORTA}`));
