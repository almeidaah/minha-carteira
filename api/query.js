import { consultar } from '../lib/query.mjs';

export const POST = (pedido) => consultar(pedido);
