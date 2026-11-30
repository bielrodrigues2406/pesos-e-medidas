// Régua de épocas: trilho com marcas de régua, a curva de perda ao fundo e uma agulha.
// Mover a agulha muda a época de toda a página. O controle real é um <input type="range">.

import { compacto, porcentagem } from "./formato.js";
import { marcas } from "./graficos.js";

const MARGEM = 9; // metade do polegar invisível do range: mantém agulha e marcas alinhadas

export function criarRegua(alvo, curvas, { aoMudar }) {
  const total = curvas.perda_treino.length - 1;
  // Primeira época em que a acurácia de teste chegou ao máximo.
  const melhor = curvas.acuracia_teste.indexOf(Math.max(...curvas.acuracia_teste));

  alvo.innerHTML = `
    <div class="regua" role="group" aria-label="Régua de épocas">
      <div class="regua__controles">
        <button type="button" class="regua__passo" data-passo="-1" aria-label="Época anterior">
          <svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 5 7.5 10l5 5"/></svg>
        </button>
        <button type="button" class="regua__tocar" aria-label="Reproduzir o treino">
          <svg class="icone icone--tocar" viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 4.5v11l9-5.5z"/></svg>
          <svg class="icone icone--pausar" viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4.5v11M13 4.5v11"/></svg>
        </button>
        <button type="button" class="regua__passo" data-passo="1" aria-label="Próxima época">
          <svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><path d="m7.5 5 5 5-5 5"/></svg>
        </button>
      </div>
      <div class="regua__leitura" aria-hidden="true">
        <span class="regua__epoca">Época <strong></strong><span class="regua__total"> de ${total}</span></span>
        <span class="regua__medidas"></span>
      </div>
      <div class="regua__trilho">
        <svg class="regua__escala" aria-hidden="true"></svg>
        <div class="regua__agulha" aria-hidden="true"><span class="regua__cabeca"></span></div>
        <input type="range" class="regua__faixa" min="0" max="${total}" step="1" value="${total}"
          aria-label="Época observada" aria-valuetext="">
      </div>
    </div>`;

  const regua = alvo.querySelector(".regua");
  const faixa = alvo.querySelector(".regua__faixa");
  const agulha = alvo.querySelector(".regua__agulha");
  const escala = alvo.querySelector(".regua__escala");
  const numero = alvo.querySelector(".regua__epoca strong");
  const medidas = alvo.querySelector(".regua__medidas");
  const tocar = alvo.querySelector(".regua__tocar");
  const trilho = alvo.querySelector(".regua__trilho");

  function desenharEscala() {
    const largura = trilho.clientWidth;
    const altura = trilho.clientHeight;
    if (!largura) return;
    escala.setAttribute("viewBox", `0 0 ${largura} ${altura}`);
    const util = largura - 2 * MARGEM;
    const x = (e) => MARGEM + (total === 0 ? 0 : (e / total) * util);

    // Curva de perda de treino ao fundo, normalizada na altura do trilho.
    const perdas = curvas.perda_treino;
    const max = Math.max(...perdas.filter(Number.isFinite));
    const min = Math.min(...perdas.filter(Number.isFinite));
    const topo = 6;
    const base = altura - 22;
    const y = (v) => base - ((v - min) / (max - min || 1)) * (base - topo);
    const linha = perdas.map((v, e) => `${e === 0 ? "M" : "L"}${x(e).toFixed(1)},${y(v).toFixed(1)}`).join("");
    let svg = `<path class="regua__area" d="${linha}L${x(total)},${base}L${x(0)},${base}Z"/>`;
    svg += `<path class="regua__curva" d="${linha}"/>`;

    // Marcas: uma por época quando cabem, com tiques maiores nos múltiplos.
    const pxPorEpoca = util / Math.max(total, 1);
    const fino = pxPorEpoca >= 3 ? 1 : pxPorEpoca >= 1 ? 5 : 10;
    const rotulos = new Set(marcas(0, total, Math.max(2, Math.floor(util / 70))).map(Math.round));
    rotulos.add(total);
    let tiques = "";
    for (let e = 0; e <= total; e += fino) {
      const grande = rotulos.has(e);
      const medio = e % (fino * 5) === 0;
      const h = grande ? 10 : medio ? 7 : 4;
      tiques += `M${x(e).toFixed(1)},${base}v${h}`;
    }
    svg += `<path class="regua__tiques" d="${tiques}"/>`;
    for (const e of rotulos) {
      if (e !== total && x(total) - x(e) < 26) continue;
      svg += `<text class="regua__numero" x="${x(e).toFixed(1)}" y="${altura - 1}" text-anchor="middle">${e}</text>`;
    }
    svg += `<line class="regua__base" x1="${MARGEM}" x2="${largura - MARGEM}" y1="${base}" y2="${base}"/>`;

    // Marco da melhor acurácia de teste: losango sobre a linha de base e rótulo curto.
    const xm = x(melhor).toFixed(1);
    const perto = x(total) - x(melhor) < 70;
    svg += `<g class="regua__marco">
      <line x1="${xm}" x2="${xm}" y1="${topo}" y2="${base}"/>
      <path d="M${xm},${base - 4}l4,4l-4,4l-4,-4z"/>
      <text x="${perto ? Number(xm) - 6 : Number(xm) + 6}" y="${topo + 6}" text-anchor="${perto ? "end" : "start"}">melhor teste</text>
    </g>`;
    escala.innerHTML = svg;
  }

  function posicionar(epoca) {
    const fracao = total === 0 ? 0 : epoca / total;
    agulha.style.left = `calc(${MARGEM}px + (100% - ${2 * MARGEM}px) * ${fracao})`;
    numero.textContent = epoca;
    const perda = compacto(curvas.perda_treino[epoca]);
    const acerto = porcentagem(curvas.acuracia_teste[epoca]);
    medidas.textContent = `perda ${perda}, acerto no teste ${acerto}${epoca === melhor ? ", o melhor" : ""}`;
    faixa.setAttribute("aria-valuetext", `Época ${epoca} de ${total}: perda ${perda}, acerto no teste ${acerto}`);
  }

  // ------------------------------------------------------------- reprodução

  let quadro = null;
  function parar() {
    if (quadro) cancelAnimationFrame(quadro);
    quadro = null;
    regua.classList.remove("regua--tocando");
    tocar.setAttribute("aria-label", "Reproduzir o treino");
  }

  function reproduzir() {
    let epoca = Number(faixa.value);
    if (epoca >= total) epoca = 0;
    const intervalo = Math.min(140, Math.max(16, 4200 / Math.max(total, 1)));
    let ultimo = 0;
    regua.classList.add("regua--tocando");
    tocar.setAttribute("aria-label", "Pausar a reprodução");
    const passo = (agora) => {
      if (agora - ultimo >= intervalo) {
        ultimo = agora;
        definir(epoca);
        if (epoca >= total) return parar();
        epoca += 1;
      }
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
  }

  // Varredura de abertura: a agulha vai de 0 à última época com desaceleração,
  // e a página inteira reencena o treino junto com ela.
  function varrer(duracao = 1400) {
    parar();
    const inicio = performance.now();
    regua.classList.add("regua--tocando");
    tocar.setAttribute("aria-label", "Pausar a reprodução");
    const passo = (agora) => {
      const t = Math.min(1, (agora - inicio) / duracao);
      const suave = 1 - (1 - t) ** 3;
      const epoca = Math.round(suave * total);
      if (epoca !== Number(faixa.value) || t === 0) definir(epoca);
      if (t < 1) quadro = requestAnimationFrame(passo);
      else parar();
    };
    quadro = requestAnimationFrame(passo);
  }

  tocar.addEventListener("click", () => (quadro ? parar() : reproduzir()));
  // Avançar de uma em uma época, para explicar a fronteira girando durante a apresentação.
  alvo.querySelectorAll(".regua__passo").forEach((botao) => botao.addEventListener("click", () => {
    parar();
    definir(Math.max(0, Math.min(total, Number(faixa.value) + Number(botao.dataset.passo))));
  }));
  faixa.addEventListener("input", () => {
    parar();
    definir(Number(faixa.value), false);
  });
  faixa.addEventListener("keydown", (evento) => {
    if (evento.key === " ") {
      evento.preventDefault();
      quadro ? parar() : reproduzir();
    }
  });

  function definir(epoca, moverFaixa = true) {
    if (moverFaixa) faixa.value = epoca;
    posicionar(epoca);
    aoMudar(epoca);
  }

  const observador = new ResizeObserver(desenharEscala);
  observador.observe(trilho);
  posicionar(total);

  return {
    varrer,
    irPara: (epoca) => {
      parar();
      definir(Math.max(0, Math.min(total, epoca)));
    },
    desligar() {
      parar();
      observador.disconnect();
    },
  };
}
