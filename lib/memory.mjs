// Guarda os dados só na memória, enquanto o portal está aberto. Nada é escrito no computador.
export const CARTEIRA_VAZIA = { bitcoin: [], b3: null, revolut: null, bens: [] };

export class Memoria {
  #dados; #fila = Promise.resolve();
  constructor(vazio, inicial = {}) { this.#dados = structuredClone({ ...vazio, ...inicial }); }
  async ler() { return structuredClone(this.#dados); }

  // Uma alteração por vez; se ela falhar no meio, nada muda.
  alterar(fn) {
    const tarefa = this.#fila.then(async () => {
      const dados = await this.ler(), retorno = await fn(dados);
      this.#dados = dados;
      return retorno;
    });
    this.#fila = tarefa.catch(() => {});
    return tarefa;
  }
}
