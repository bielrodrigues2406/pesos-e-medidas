// Ponto de entrada: liga a bancada, a prévia da rede e a área de resultados.

import { iniciarAbertura } from "./abertura.js";
import { treinar } from "./api.js";
import { criarBancada } from "./bancada.js";
import { criarEsquema } from "./esquema.js";
import { estado } from "./estado.js";
import { escapar, porcentagem, segundos } from "./formato.js";
import { colunasDoModelo, desenharResultado } from "./resultados.js";
import { criarPainelDeTreino } from "./treinando.js";

const catalogo = JSON.parse(document.getElementById("catalogo").textContent);
estado.catalogo = catalogo;

const el = {
  painel: document.getElementById("resultados"),
  alerta: document.getElementById("alerta"),
  vazio: document.getElementById("vazio"),
  vazioTexto: document.getElementById("vazio-texto"),
  previa: document.getElementById("esquema-previa"),
  relatorio: document.getElementById("relatorio"),
  botao: document.getElementById("treinar"),
  rotuloBotao: document.querySelector(".botao-primario__rotulo"),
  anuncio: document.getElementById("status-treino"),
};

let previa = null;
let controle = null;
let ultimoResultado = null; // para comparar o treino novo com o anterior na mesma base

function descreverPrevia(config, base) {
  if (!base) return "";
  const n = base.forma_imagem ? base.forma_imagem.join("×") + " pixels" : `${base.atributos.length} atributos`;
  const classes = base.classes.length;
  if (config.modelo === "perceptron") {
    const saidas = classes === 2 ? "um neurônio de saída" : `${classes} neurônios de saída, um contra todos`;
    return `${base.nome} entra com ${n} e sai em ${saidas}. Cada ligação é um peso que o treino vai ajustar.`;
  }
  if (config.modelo === "mlp") {
    const ocultas = config.camadas.length === 1 ? "uma camada oculta" : `${config.camadas.length} camadas ocultas`;
    return `${base.nome} entra com ${n}, passa por ${ocultas} e termina em ${classes} saídas com softmax.`;
  }
  const filtros = Number(config.filtros) === 1 ? "1 filtro" : `${config.filtros} filtros`;
  return `Cada imagem ${n} passa por ${filtros} ${config.kernel}×${config.kernel}, pooling 2×2 e uma camada densa com ${classes} saídas.`;
}

function atualizarPrevia(config, base) {
  if (!base || !el.relatorio.hidden) return;
  el.vazioTexto.textContent = descreverPrevia(config, base);
  previa?.desligar();
  previa = criarEsquema(el.previa, colunasDoModelo(config, base), { pulsar: true });
}

// Correção de um clique para os erros mais comuns: aplica o valor e treina de novo.
function correcaoPara(erro, config) {
  const regras = catalogo.modelos[config.modelo];
  const numero = (texto) => Number(String(texto).replace(",", "."));
  switch (erro.campo) {
    case "epocas": {
      const alvo = numero(config.epocas) > regras.max_epocas ? regras.max_epocas : 1;
      return { rotulo: `Usar ${alvo} ${alvo === 1 ? "época" : "épocas"} e treinar`, campo: "epocas", valor: String(alvo) };
    }
    case "taxa": {
      const atual = numero(config.taxa);
      if (Number.isFinite(atual) && atual > 0 && erro.message.includes("diverg")) {
        const menor = String(atual / 10).replace(".", ",");
        return { rotulo: `Usar η = ${menor} e treinar`, campo: "taxa", valor: menor };
      }
      return { rotulo: "Usar η = 0,1 e treinar", campo: "taxa", valor: "0,1" };
    }
    case "lote": {
      // Lote maior que o treino: a maior potência de 2 que ainda cabe nas amostras de treino.
      const amostras = Number(erro.message.match(/\((\d+) amostras?\)/)?.[1]);
      const alvo = amostras > 0 ? Math.min(16, 2 ** Math.floor(Math.log2(amostras))) : 16;
      return { rotulo: `Usar lote ${alvo} e treinar`, campo: "lote", valor: String(alvo) };
    }
    case "ativacao": {
      const padrao = config.modelo === "perceptron" ? "sigmoide" : "relu";
      return { rotulo: `Usar ${catalogo.ativacoes[padrao]} e treinar`, campo: "ativacao", valor: padrao };
    }
    case "base": {
      const compativel = catalogo.bases.find((b) => regras.tipos_de_base.includes(b.tipo));
      return compativel && { rotulo: `Usar ${compativel.nome} e treinar`, campo: "base", valor: compativel.chave };
    }
    default:
      return null;
  }
}

function tituloDoErro(erro) {
  if (erro.campo) return "Ajuste a configuração";
  if (erro.message.startsWith("Sem conexão")) return "Servidor fora do ar";
  return "O treino não terminou";
}

function mostrarErro(erro, config) {
  const correcao = correcaoPara(erro, config);
  el.alerta.innerHTML = `
    <svg class="icone alerta__icone" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 6.2v4.6M10 13.6v.1"/></svg>
    <div class="alerta__corpo">
      <p class="alerta__titulo">${tituloDoErro(erro)}</p>
      <p class="alerta__texto">${escapar(erro.message)}</p>
      ${correcao || erro.campo ? `<div class="alerta__acoes">
        ${correcao ? `<button type="button" class="alerta__corrigir">${escapar(correcao.rotulo)}</button>` : ""}
        ${erro.campo ? `<button type="button" class="alerta__ir">Ir para o campo</button>` : ""}
      </div>` : ""}
    </div>
    <button type="button" class="alerta__fechar" aria-label="Fechar aviso">
      <svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8"/></svg>
    </button>`;
  el.alerta.hidden = false;

  el.alerta.querySelector(".alerta__fechar").addEventListener("click", () => {
    el.alerta.hidden = true;
  });
  el.alerta.querySelector(".alerta__ir")?.addEventListener("click", () => bancada.focarCampo(erro.campo));
  el.alerta.querySelector(".alerta__corrigir")?.addEventListener("click", () => {
    bancada.definir(correcao.campo, correcao.valor);
    el.alerta.hidden = true;
    executar(bancada.ler());
  });
}

async function executar(config) {
  controle?.abort();
  const meuControle = new AbortController();
  controle = meuControle;
  bancada.limparErros();
  el.alerta.hidden = true;

  const inicio = performance.now();
  const relogio = setInterval(() => {
    el.rotuloBotao.textContent = `Treinando… ${segundos((performance.now() - inicio) / 1000)}`;
  }, 100);
  el.rotuloBotao.textContent = "Treinando…";
  el.botao.setAttribute("aria-busy", "true");
  el.painel.setAttribute("aria-busy", "true");
  bancada.ocupado(true);
  const painelDeTreino = criarPainelDeTreino(el.painel, {
    config,
    base: bancada.baseAtual(),
    catalogo,
    aoCancelar: () => meuControle.abort(),
  });

  let campoComErro = null;
  let resultado = null;
  // Só a resposta do servidor decide se o treino falhou.
  try {
    resultado = await treinar(config, meuControle.signal);
  } catch (erro) {
    if (erro.name !== "AbortError") {
      mostrarErro(erro, config);
      campoComErro = erro.campo && bancada.marcarErro(erro.campo, erro.message);
      if (!campoComErro) el.alerta.scrollIntoView({ block: "nearest" });
    }
  } finally {
    painelDeTreino.fechar();
    clearInterval(relogio);
  }

  // O treino deu certo; uma falha ao desenhar algum detalhe não pode virar "erro de treino".
  if (resultado && controle === meuControle) {
    try {
      el.vazio.hidden = true;
      el.relatorio.hidden = false;
      previa?.desligar();
      previa = null;
      const anterior = ultimoResultado?.base.chave === resultado.base.chave ? ultimoResultado : null;
      desenharResultado(el.relatorio, resultado, catalogo, anterior);
      ultimoResultado = resultado;
      anunciar(`Treino concluído: acurácia de teste ${porcentagem(resultado.metricas.acuracia_teste)}.`);
      if (window.matchMedia("(max-width: 64rem)").matches) {
        el.painel.scrollIntoView({ block: "start" });
      }
    } catch (erro) {
      console.error("O treino terminou, mas uma parte do resultado não pôde ser desenhada:", erro);
    }
  }
  // Um treino novo pode ter começado enquanto este terminava; só o mais recente destrava a página.
  if (controle === meuControle) {
    controle = null;
    el.rotuloBotao.textContent = "Treinar rede";
    el.botao.removeAttribute("aria-busy");
    el.painel.removeAttribute("aria-busy");
    bancada.ocupado(false);
    // Só depois de a bancada voltar a aceitar foco.
    campoComErro?.focus();
  }
}

// Avisos curtos para leitor de tela, sem narrar a página inteira a cada mudança.
function anunciar(texto) {
  if (!el.anuncio) return;
  el.anuncio.textContent = "";
  requestAnimationFrame(() => (el.anuncio.textContent = texto));
}

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape" && !el.alerta.hidden) el.alerta.hidden = true;
});

const bancada = criarBancada(document.getElementById("bancada"), catalogo, {
  aoMudar: atualizarPrevia,
  aoTreinar: executar,
});
bancada.iniciar();

// Ao subir a cortina, a bancada e a prévia entram em sequência, de cima para baixo.
function revelarMesa() {
  document.querySelector('#bancada input[name="modelo"]:checked')?.focus({ preventScroll: true });
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const pecas = [
    ...document.querySelectorAll(".bancada .grupo:not([hidden])"),
    document.querySelector(".bancada__acao"),
    ...document.querySelectorAll(".painel > section:not([hidden]) > *, .relatorio:not([hidden]) > *"),
  ].filter(Boolean);
  pecas.forEach((peca, i) => {
    peca.animate([
      { opacity: 0, transform: "translateY(14px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 620, delay: 60 + Math.min(i, 8) * 55, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" });
  });
}

const abertura = iniciarAbertura({ aoEntrar: revelarMesa });
document.querySelector(".topo .marca").addEventListener("click", (evento) => {
  evento.preventDefault();
  abertura.abrir();
});
