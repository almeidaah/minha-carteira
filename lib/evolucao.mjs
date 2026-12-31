// Fotos do patrimônio: cada gravação guarda o total, o câmbio e o valor de cada ativo naquele momento.
import { ErroDeEntrada } from './bitcoin.mjs';

const doisDigitos = (n) => String(n).padStart(2, '0');
export const diaLocal = (d = new Date()) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;

export function tirarFoto(carteira, agora = new Date()) {
  const faltam = [...carteira.fontes.bitcoin.filter((b) => b.saldo === null).map((b) => b.rotulo), ...carteira.posicoes.filter((p) => p.valorBRL === null).map((p) => p.ativo)];
  if (faltam.length) throw new ErroDeEntrada(`Não gravei, porque o total ficaria errado: sem valor agora para ${[...new Set(faltam)].join(', ')}. Tente de novo em alguns minutos.`);
  if (!carteira.posicoes.length) throw new ErroDeEntrada('Ainda não há nada na carteira para gravar.');
  return {
    data: diaLocal(agora), gravadoEm: agora.toISOString(), total: carteira.total, dolar: carteira.dolar, euro: carteira.euro, avisos: carteira.avisos,
    ativos: carteira.posicoes.map((p) => ({ classe: p.classe, ativo: p.ativo, nome: p.nome, quantidade: p.quantidade, preco: p.preco, moeda: p.moeda, valorBRL: p.valorBRL })),
  };
}

// Uma foto por dia: gravar de novo no mesmo dia substitui a anterior.
export function guardarFoto(fotos, foto) {
  const i = fotos.findIndex((f) => f.data === foto.data);
  if (i < 0) fotos.push(foto); else fotos[i] = foto;
  fotos.sort((a, b) => a.data.localeCompare(b.data));
  return i >= 0;
}

export const resumir = (fotos) => fotos.map(({ ativos, ...f }) => {
  const classes = {};
  for (const a of ativos) classes[a.classe] = (classes[a.classe] ?? 0) + a.valorBRL;
  return { ...f, classes };
});
