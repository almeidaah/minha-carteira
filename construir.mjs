// Monta a pasta dist, que é o que vai para o ar.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL, site = dominio ? `https://${dominio}` : 'http://localhost:4190';

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
await build({ entryPoints: ['publico/app.js'], outdir: 'dist', bundle: true, splitting: true, minify: true, format: 'esm', target: 'es2022', chunkNames: 'parte-[hash]', legalComments: 'linked', logLevel: 'warning' });
for (const nome of ['index.html', 'robots.txt', 'sitemap.xml']) {
  const texto = await readFile(`publico/${nome}`, 'utf8');
  await writeFile(`dist/${nome}`, texto.replaceAll('__SITE__', site).replaceAll('__VERSAO__', version));
}
await cp('publico/estilo.css', 'dist/estilo.css');
await cp('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'dist/pdf.worker.mjs');
console.log(`Versão ${version} pronta em dist, para ${site}`);
