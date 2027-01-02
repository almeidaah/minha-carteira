// Imóveis, veículos e reservas: o valor é informado por você. Só o câmbio de euro e dólar se atualiza.
import { ErroDeEntrada } from './bitcoin.mjs';

export const TIPOS = { imovel: { classe: 'Imóveis', moeda: 'BRL' }, veiculo: { classe: 'Veículos', moeda: 'EUR' }, reserva: { classe: 'Reservas', moedas: ['BRL', 'EUR', 'USD'] } };
// Na reserva, a moeda é escolhida em cada uma; nos outros, é sempre a mesma.
export const moedaDoBem = (b) => TIPOS[b.tipo].moeda ?? b.moeda;

export function validarBem({ id, tipo, nome, valor, moeda } = {}) {
  if (!Object.hasOwn(TIPOS, tipo ?? '')) throw new ErroDeEntrada('Escolha imóvel ou veículo.');
  const { moedas } = TIPOS[tipo];
  if (moedas && !moedas.includes(moeda)) throw new ErroDeEntrada('Escolha real, euro ou dólar.');
  const limpo = String(nome ?? '').trim().slice(0, 60);
  if (!limpo) throw new ErroDeEntrada(moedas ? 'Dê um nome à reserva.' : 'Dê um nome ao bem.');
  if (typeof valor !== 'number' || !(valor > 0) || valor > 1e12) throw new ErroDeEntrada('Informe um valor maior que zero.');
  return { id: id ? String(id) : crypto.randomUUID(), tipo, nome: limpo, ...(moedas ? { moeda } : {}), valor: Math.round(valor * 100) / 100, informadoEm: new Date().toISOString() };
}
