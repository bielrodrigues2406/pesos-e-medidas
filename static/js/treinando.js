// Painel exibido enquanto o servidor treina. Não inventa progresso: mostra a rede
// que está sendo treinada, o tamanho real do trabalho e o tempo decorrido.

import { criarEsquema } from "./esquema.js";
import { escapar, inteiro, segundos } from "./formato.js";
import { colunasDoModelo } from "./resultados.js";

const ATRASO = 250; // treinos mais rápidos que isso não chegam a mostrar o painel

// Quantas vezes os pesos serão ajustados: épocas × lotes por época.
function tamanhoDoTrabalho(config, base) {
  const amostras = base.amostras;
  const teste = Math.ceil(Number(config.teste) * amostras);
  const treino = amostras - teste;
  const lote = Math.max(1, Math.round(Number(config.lote)) || 1);
  const epocas = Math.max(1, Math.round(Number(config.epocas)) || 1);
  return { treino, epocas, ajustes: epocas * Math.ceil(treino / lote) };
}

export function criarPainelDeTreino(painel, { config, base, catalogo, aoCancelar }) {
  let elemento = null;
  let esquema = null;
  let relogio = null;
  const inicio = performance.now();

  const espera = setTimeout(() => {
    const { treino, epocas, ajustes } = tamanhoDoTrabalho(config, base);
    const modelo = catalogo.modelos[config.modelo]?.nome ?? "";

    elemento = document.createElement("div");
    elemento.className = "treinando";
    elemento.setAttribute("role", "status");
    elemento.innerHTML = `
      <div class="treinando__cabeca">
        <p class="treinando__titulo">Treinando ${escapar(modelo)} em ${escapar(base.nome)}</p>
        <p class="treinando__tempo" aria-hidden="true">0,0 s</p>
      </div>
      <div class="treinando__rede"></div>
      <p class="treinando__trabalho">
        <strong>${inteiro(ajustes)}</strong> ajustes de pesos:
        ${inteiro(epocas)} ${epocas === 1 ? "época" : "épocas"} sobre ${inteiro(treino)} amostras de treino
      </p>
      <button type="button" class="treinando__cancelar">Cancelar</button>`;
    painel.append(elemento);

    esquema = criarEsquema(elemento.querySelector(".treinando__rede"), colunasDoModelo(config, base), { pulsar: true });
    elemento.querySelector(".treinando__cancelar").addEventListener("click", aoCancelar);

    const tempo = elemento.querySelector(".treinando__tempo");
    relogio = setInterval(() => {
      tempo.textContent = segundos((performance.now() - inicio) / 1000);
    }, 100);
  }, ATRASO);

  return {
    fechar() {
      clearTimeout(espera);
      clearInterval(relogio);
      if (!elemento) return;
      const alvo = elemento;
      elemento = null;
      esquema?.desligar();
      alvo.style.pointerEvents = "none";
      alvo.removeAttribute("role");
      const saida = alvo.animate(
        [{ opacity: 1, transform: "translate(-50%, 0) scale(1)" }, { opacity: 0, transform: "translate(-50%, -8px) scale(0.98)" }],
        { duration: 220, easing: "ease-in", fill: "forwards" }, // norte: waive NS-100 — é saída, não entrada
      );
      // A remoção não pode depender só da animação: com o navegador sobrecarregado
      // ou a aba em segundo plano, ela pode nunca terminar.
      const remover = () => alvo.remove();
      saida.finished.then(remover, remover);
      setTimeout(remover, 400);
    },
  };
}
