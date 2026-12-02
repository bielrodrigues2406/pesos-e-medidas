// Chamadas ao servidor. Erros viram ErroDaApi com a mensagem pronta para exibir.

export class ErroDaApi extends Error {
  constructor(mensagem, campo = null) {
    super(mensagem);
    this.campo = campo;
  }
}

async function pedir(url, opcoes) {
  let resposta;
  try {
    resposta = await fetch(url, opcoes);
  } catch (erro) {
    if (erro.name === "AbortError") throw erro;
    throw new ErroDaApi("Sem conexão com o servidor. Confira se o python app.py ainda está rodando.");
  }

  let corpo = null;
  try {
    corpo = await resposta.json();
  } catch {
    // Resposta sem JSON: trata abaixo pelo status.
  }

  if (!resposta.ok) {
    throw new ErroDaApi(corpo?.erro ?? `O servidor respondeu com erro ${resposta.status}.`, corpo?.campo ?? null);
  }
  return corpo;
}

export function treinar(configuracao, sinal) {
  return pedir("/api/treinar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(configuracao),
    signal: sinal,
  });
}

export function enviarBase(arquivo) {
  const dados = new FormData();
  dados.append("arquivo", arquivo);
  return pedir("/api/bases", { method: "POST", body: dados });
}

export function prever(idExecucao, valores) {
  return pedir(`/api/execucoes/${idExecucao}/prever`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ valores }),
  });
}

export function trajetoria(idExecucao, camada, neuronio) {
  return pedir(`/api/execucoes/${idExecucao}/neuronios/${camada}/${neuronio}`);
}
