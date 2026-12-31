// Imóveis e veículos: o valor é informado por você e não tem cotação automática.
import { ErroDeEntrada } from './bitcoin.mjs';

export const TIPOS = { imovel: { classe: 'Imóveis', moeda: 'BRL' }, veiculo: { classe: 'Veículos', moeda: 'EUR' } };

export function validarBem({ id, tipo, nome, valor } = {}) {
  if (!Object.hasOwn(TIPOS, tipo ?? '')) throw new ErroDeEntrada('Escolha imóvel ou veículo.');
  const limpo = String(nome ?? '').trim().slice(0, 60);
  if (!limpo) throw new ErroDeEntrada('Dê um nome ao bem.');
  if (typeof valor !== 'number' || !(valor > 0) || valor > 1e12) throw new ErroDeEntrada('Informe um valor maior que zero.');
  return { id: id ? String(id) : crypto.randomUUID(), tipo, nome: limpo, valor: Math.round(valor * 100) / 100, informadoEm: new Date().toISOString() };
}
