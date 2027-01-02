// O portal inteiro, dentro da página: os dados ficam só na memória desta aba e somem ao fechar ou recarregar.
import { CARTEIRA_VAZIA, Memoria } from './memory.mjs';
import { consultarConta, ErroDeEntrada, mascarar, novaConta, validarChave } from './bitcoin.mjs';
import { validarBem } from './assets.mjs';
import { precosQueFaltam } from './bitcoin-average.mjs';
import { guardarFoto, resumir, tirarFoto } from './history.mjs';
import { abrir, fechar, marcaDe } from './money.mjs';
import { lerPosicao } from './b3-position-excel.mjs';
import { juntar, lerExtrato } from './revolut.mjs';
import { montar } from './portfolio.mjs';
import { comeca } from './spreadsheet.mjs';

const MAX_ARQUIVO = 20 * 1024 * 1024, VALIDADE_BTC = 15 * 60_000, NOVA_TENTATIVA = 2 * 60_000;

const lerJson = (texto) => JSON.parse(texto) ?? {};
function conferirTamanho(bytes) {
  if (bytes.length > MAX_ARQUIVO) throw new ErroDeEntrada('O arquivo é grande demais (máximo de 20 MB).');
  return bytes;
}

const vazia = (d, e) => !d.bitcoin.length && !d.bens.length && !d.revolut && !d.b3 && !e.fotos.length;

// "inicial" é opcional: sem ele, o portal abre vazio e espera um arquivo .money.
export function criarPortal({ inicial = {}, consultar = consultarConta } = {}) {
  const dados = new Memoria(CARTEIRA_VAZIA, inicial.carteira), evolucao = new Memoria({ fotos: [] }, inicial.evolucao), cacheBtc = new Map();

  const emAndamento = new Map();
  function atualizarConta(c) {
    if (!emAndamento.has(c.id)) {
      emAndamento.set(c.id, (async () => {
        const r = { em: Date.now() };
        try {
          r.dados = await consultar(c.chave);
          await dados.alterar((d) => { if (d.bitcoin.some((x) => x.id === c.id)) d.ultimoBtc = { ...d.ultimoBtc, [c.id]: r.dados }; });
        } catch (e) { r.erro = e.message; r.dados = cacheBtc.get(c.id)?.dados; }
        r.em = Date.now();
        cacheBtc.set(c.id, r);
      })().finally(() => emAndamento.delete(c.id)));
    }
    return emAndamento.get(c.id);
  }

  // Com um saldo já lido, responde na hora e atualiza por trás; só a primeira leitura e a gravação da foto esperam.
  async function conta(c, guardado, esperar) {
    let r = cacheBtc.get(c.id);
    if (!r || Date.now() - r.em > (r.erro ? NOVA_TENTATIVA : VALIDADE_BTC)) {
      const tarefa = atualizarConta(c);
      if (esperar || (!r?.dados && !guardado)) await tarefa;
      r = cacheBtc.get(c.id);
    }
    return { id: c.id, rotulo: c.rotulo, mascara: mascarar(c.chave), dados: r?.dados ?? guardado, erro: r?.erro };
  }

  async function lerCarteira(esperar = false) {
    const d = await dados.ler();
    const bitcoin = await Promise.all(d.bitcoin.map((c) => conta(c, d.ultimoBtc?.[c.id], esperar))), guardados = d.precosBtc ?? {};
    const novos = await precosQueFaltam(bitcoin, guardados);
    if (Object.keys(novos).length) await dados.alterar((x) => { x.precosBtc = { ...x.precosBtc, ...novos }; });
    return montar({ ...d, bitcoin, precosBtc: { ...guardados, ...novos } });
  }

  const rotas = {
    'GET carteira': async () => {
      // Movimentações e proventos podem ser milhares, e a página não os usa.
      const { movimentacoes, proventos, ...c } = await lerCarteira(), [d, e] = await Promise.all([dados.ler(), evolucao.ler()]);
      return { ...c, arquivo: { salvoEm: d.arquivo?.salvoEm ?? null, pendente: !vazia(d, e) && marcaDe(d, e) !== d.arquivo?.marca, vazia: vazia(d, e) } };
    },
    // Devolve o arquivo pronto, e a página o entrega ao navegador para baixar.
    'POST money/salvar': async (corpo) => {
      const { senha } = lerJson(corpo), [carteira, e] = await Promise.all([dados.ler(), evolucao.ler()]), salvoEm = new Date().toISOString();
      const texto = await fechar({ carteira, evolucao: e }, senha, salvoEm);
      await dados.alterar((d) => { d.arquivo = { salvoEm, marca: marcaDe(carteira, e) }; });
      return { texto, salvoEm };
    },
    'POST money/abrir': async (corpo) => {
      const { senha, arquivo } = lerJson(corpo);
      const novo = await abrir(arquivo, senha);
      await dados.alterar((d) => {
        for (const k of Object.keys(d)) delete d[k];
        Object.assign(d, novo.carteira, { arquivo: { salvoEm: novo.salvoEm, marca: marcaDe(novo.carteira, novo.evolucao) } });
      });
      await evolucao.alterar((x) => { x.fotos = novo.evolucao.fotos; });
      cacheBtc.clear();
      return { salvoEm: novo.salvoEm };
    },
    'GET evolucao': async () => ({ fotos: resumir((await evolucao.ler()).fotos) }),
    'POST evolucao': async () => {
      const foto = tirarFoto(await lerCarteira(true));
      return { data: foto.data, substituiu: await evolucao.alterar((e) => guardarFoto(e.fotos, foto)) };
    },
    'DELETE evolucao': async (_, busca) => {
      await evolucao.alterar((e) => { e.fotos = e.fotos.filter((f) => f.data !== busca.get('data')); });
      return { ok: true };
    },
    'POST bitcoin': async (corpo) => {
      const j = lerJson(corpo);
      const nova = novaConta(validarChave(j.chave), j.rotulo);
      await dados.alterar((d) => {
        if (d.bitcoin.some((c) => c.chave === nova.chave)) throw new ErroDeEntrada('Essa chave já está cadastrada.');
        d.bitcoin.push(nova);
      });
      return { ok: true };
    },
    'DELETE bitcoin': async (_, busca) => {
      const id = busca.get('id');
      await dados.alterar((d) => { d.bitcoin = d.bitcoin.filter((c) => c.id !== id); delete d.ultimoBtc?.[id]; });
      cacheBtc.delete(id);
      return { ok: true };
    },
    'POST bens': async (corpo) => {
      const j = lerJson(corpo);
      const bem = validarBem(j);
      await dados.alterar((d) => {
        const i = d.bens.findIndex((b) => b.id === bem.id);
        if (j.id && i < 0) throw new ErroDeEntrada('Esse bem não existe mais.');
        if (i < 0) d.bens.push(bem); else d.bens[i] = bem;
      });
      return { ok: true };
    },
    'DELETE bens': async (_, busca) => {
      await dados.alterar((d) => { d.bens = d.bens.filter((b) => b.id !== busca.get('id')); });
      return { ok: true };
    },
    'POST revolut': async (corpo) => {
      let extrato;
      const arquivo = conferirTamanho(corpo);
      if (comeca(arquivo, '%PDF')) {
        let retrato;
        try { retrato = await (await import('./revolut-pdf.mjs')).lerExtratoPdf(arquivo); } catch (e) { throw new ErroDeEntrada(e.message); }
        return dados.alterar((d) => {
          const atual = d.revolut?.retrato?.data;
          if (atual > retrato.data) throw new ErroDeEntrada('Esse extrato é mais antigo do que o que já está no portal. Para usar o antigo, apague os dados da Revolut antes.');
          d.revolut = { eventos: [], ...d.revolut, retrato, atualizadoEm: new Date().toISOString() };
          return { posicoes: retrato.posicoes.length, data: retrato.data };
        });
      }
      try { extrato = lerExtrato(arquivo); } catch (e) { throw new ErroDeEntrada(e.message); }
      return dados.alterar((d) => {
        const { eventos, adicionados } = juntar(d.revolut?.eventos ?? [], extrato.eventos);
        d.revolut = { ...d.revolut, eventos, atualizadoEm: new Date().toISOString() };
        return { adicionados, repetidos: extrato.eventos.length - adicionados, ignoradas: extrato.ignoradas };
      });
    },
    'DELETE revolut': async () => { await dados.alterar((d) => { d.revolut = null; }); return { ok: true }; },
    'POST b3': async (corpo) => {
      const arquivo = conferirTamanho(corpo);
      let r;
      try { r = lerPosicao(arquivo); } catch (e) { throw new ErroDeEntrada(e.message); }
      const agora = new Date().toISOString();
      await dados.alterar((d) => { d.b3 = { posicoes: r.posicoes, movimentacoes: [], dataCarga: null, posicaoEm: agora, atualizadoEm: agora }; });
      return { papeis: r.posicoes.length, fora: r.semQuantidade };
    },
    'DELETE b3': async () => { await dados.alterar((d) => { d.b3 = null; }); return { ok: true }; },
  };

  // caminho: "bens", "bens?id=…". corpo: texto JSON ou os bytes de um arquivo.
  return async (metodo, caminho, corpo) => {
    const [rota, busca] = caminho.split('?');
    return rotas[`${metodo} ${rota}`](corpo, new URLSearchParams(busca));
  };
}
