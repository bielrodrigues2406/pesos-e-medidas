// Ponto de entrada: liga a bancada, a prévia da rede e a área de resultados.

import { iniciarAbertura } from "./abertura.js";
import { treinar } from "./api.js";
import { criarBancada } from "./bancada.js";
import { criarEsquema } from "./esquema.js";
import { estado } from "./estado.js";
import { escapar, segundos } from "./formato.js";
import { colunasDoModelo, desenharResultado } from "./resultados.js";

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
};

let previa = null;
let controle = null;

function descreverPrevia(config, base) {
  if (!base) return "";
  const n = base.forma_imagem ? base.forma_imagem.join("×") + " pixels" : `${base.atributos.length} atributos`;
  const classes = base.classes.length;
  if (config.modelo === "perceptron") {
    const saidas = classes === 2 ? "um neurônio de saída" : `${classes} neurônios de saída, um contra todos`;
    return `${escapar(base.nome)} entra com ${n} e sai em ${saidas}. Cada ligação é um peso que o treino vai ajustar.`;
  }
  if (config.modelo === "mlp") {
    const ocultas = config.camadas.length === 1 ? "uma camada oculta" : `${config.camadas.length} camadas ocultas`;
    return `${escapar(base.nome)} entra com ${n}, passa por ${ocultas} e termina em ${classes} saídas com softmax.`;
  }
  return `Cada imagem ${n} passa por ${config.filtros} filtros ${config.kernel}×${config.kernel}, pooling 2×2 e uma camada densa com ${classes} saídas.`;
}

function atualizarPrevia(config, base) {
  if (!base || !el.relatorio.hidden) return;
  el.vazioTexto.innerHTML = descreverPrevia(config, base);
  previa?.desligar();
  previa = criarEsquema(el.previa, colunasDoModelo(config, base), { pulsar: true });
}

function mostrarErro(mensagem) {
  el.alerta.innerHTML = `
    <svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 6.2v4.6M10 13.6v.1"/></svg>
    <p>${escapar(mensagem)}</p>`;
  el.alerta.hidden = false;
}

async function executar(config) {
  controle?.abort();
  controle = new AbortController();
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

  try {
    const resultado = await treinar(config, controle.signal);
    el.vazio.hidden = true;
    el.relatorio.hidden = false;
    previa?.desligar();
    previa = null;
    desenharResultado(el.relatorio, resultado, catalogo);
    if (window.matchMedia("(max-width: 64rem)").matches) {
      el.painel.scrollIntoView({ block: "start" });
    }
  } catch (erro) {
    if (erro.name === "AbortError") return;
    mostrarErro(erro.message);
    const campo = erro.campo && bancada.marcarErro(erro.campo, erro.message);
    if (campo) campo.focus();
    else el.alerta.scrollIntoView({ block: "nearest" });
  } finally {
    clearInterval(relogio);
    el.rotuloBotao.textContent = "Treinar rede";
    el.botao.removeAttribute("aria-busy");
    el.painel.removeAttribute("aria-busy");
    bancada.ocupado(false);
  }
}

const bancada = criarBancada(document.getElementById("bancada"), catalogo, {
  aoMudar: atualizarPrevia,
  aoTreinar: executar,
});
bancada.iniciar();

const abertura = iniciarAbertura({
  aoEntrar: () => document.querySelector('#bancada input[name="modelo"]:checked')?.focus({ preventScroll: true }),
});
document.querySelector(".topo .marca").addEventListener("click", (evento) => {
  evento.preventDefault();
  abertura.abrir();
});
