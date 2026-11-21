// Estado compartilhado da página. Quem desenha algo assina a chave de que depende.

const ouvintes = new Map();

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

export function limparOuvintes(chave) {
  ouvintes.get(chave)?.clear();
}
