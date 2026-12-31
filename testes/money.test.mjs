import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, randomBytes, scryptSync } from 'node:crypto';
import { criarPortal } from '../lib/portal.mjs';
import { abrir, fechar } from '../lib/money.mjs';

const conteudo = { carteira: { bitcoin: [], bens: [{ nome: 'Casa Azul' }] }, evolucao: { fotos: [] } }, SENHA = 'senha-de-teste';

test('abre com a senha certa, e o conteúdo não aparece no arquivo', async () => {
  const t = await fechar(conteudo, SENHA);
  assert.doesNotMatch(t, /Casa|bens/);
  assert.deepEqual((await abrir(t, SENHA)).carteira, conteudo.carteira);
});
test('recusa senha errada, arquivo alterado, arquivo estranho e senha curta', async () => {
  const t = await fechar(conteudo, SENHA), a = JSON.parse(t);
  await assert.rejects(abrir(t, 'outra-senha'), /Senha errada/);
  await assert.rejects(abrir(JSON.stringify({ ...a, salvoEm: '2030-01-01T00:00:00.000Z' }), SENHA), /Senha errada/);
  await assert.rejects(abrir(JSON.stringify({ ...a, selo: a.selo.slice(0, 8) }), SENHA), /Senha errada/);
  for (const x of ['', 'null', '{}', '%PDF']) await assert.rejects(abrir(x, SENHA), /não é um arquivo/);
  await assert.rejects(fechar(conteudo, '123'), /pelo menos 4/);
  assert.deepEqual((await abrir(await fechar(conteudo, '0123'), '0123')).evolucao, conteudo.evolucao);
});
test('abre arquivos feitos pela versão anterior, que usava o Node', async () => {
  const sal = randomBytes(16), iv = randomBytes(12), salvoEm = '2026-12-31T12:00:00.000Z';
  const c = createCipheriv('aes-256-gcm', scryptSync(SENHA, sal, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 }), iv).setAAD(Buffer.from(`money|1|${salvoEm}`));
  const dados = Buffer.concat([c.update(JSON.stringify(conteudo)), c.final()]);
  const antigo = { formato: 'money', versao: 1, salvoEm, sal: sal.toString('base64'), iv: iv.toString('base64'), selo: c.getAuthTag().toString('base64'), dados: dados.toString('base64') };
  assert.deepEqual(await abrir(JSON.stringify(antigo), SENHA), { salvoEm, ...conteudo });
});
test('salva em um portal e abre em outro', async () => {
  const a = criarPortal(), b = criarPortal(), enviar = (p, c, corpo) => p('POST', c, corpo && JSON.stringify(corpo));
  const situacao = async (p) => (await p('GET', 'carteira')).arquivo;
  await enviar(a, 'bens', { tipo: 'imovel', nome: 'Casa', valor: 1000 });
  await enviar(a, 'evolucao');
  assert.deepEqual(await situacao(a), { salvoEm: null, pendente: true, vazia: false });
  const salvo = await enviar(a, 'money/salvar', { senha: SENHA });
  assert.deepEqual(await situacao(a), { salvoEm: salvo.salvoEm, pendente: false, vazia: false });
  await enviar(a, 'bens', { tipo: 'veiculo', nome: 'Carro', valor: 10 });
  assert.equal((await situacao(a)).pendente, true);

  await enviar(b, 'bens', { tipo: 'imovel', nome: 'Antigo', valor: 5 });
  await assert.rejects(enviar(b, 'money/abrir', { senha: 'errada-errada', arquivo: salvo.texto }), /Senha errada/);
  assert.equal((await b('GET', 'carteira')).bens[0].nome, 'Antigo');
  await enviar(b, 'money/abrir', { senha: SENHA, arquivo: salvo.texto });
  const c = await b('GET', 'carteira');
  assert.deepEqual([c.bens.map((x) => x.nome), c.arquivo.pendente, (await b('GET', 'evolucao')).fotos.length], [['Casa'], false, 1]);
});
