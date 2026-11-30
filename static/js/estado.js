// Estado compartilhado da página. Quem desenha algo assina a chave de que depende.

const ouvintes = new Map();
const pendentes = new Map();
let quadro = null;

export const estado = {
  catalogo: null,
  resultado: null, // resposta de /api/treinar
  epoca: 0, // época sob a agulha da régua
  foco: { camada: 0, neuronio: 0 }, // neurônio inspecionado
};

export function assinar(chave, funcao) {
  if (!ouvintes.has(chave)) ouvintes.set(chave, new Set());
  ouvintes.get(chave).add(funcao);
}

export function definir(chave, valor) {
  if (estado[chave] === valor) return;
  estado[chave] = valor;
  ouvintes.get(chave)?.forEach((funcao) => funcao(valor));
}

// Para mudanças em rajada (arrastar a régua): guarda só o valor mais recente e
// avisa os ouvintes uma vez por quadro, para a página não ficar para trás do mouse.
export function definirNoQuadro(chave, valor) {
  pendentes.set(chave, valor);
  quadro ??= requestAnimationFrame(() => {
    quadro = null;
    const lote = [...pendentes];
    pendentes.clear();
    lote.forEach(([k, v]) => definir(k, v));
  });
}

export function limparOuvintes(chave) {
  ouvintes.get(chave)?.clear();
  pendentes.delete(chave);
}
