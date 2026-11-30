// Gráficos em SVG desenhados à mão: linhas por época, barras, mapa de calor e dispersão.
// Todos acompanham a época da régua e devolvem uma função para mover o cursor sem redesenhar.

import { compacto, decimal, escapar, maiorModulo } from "./formato.js";

const NS = "http://www.w3.org/2000/svg";
export const SERIES = Array.from({ length: 10 }, (_, i) => `var(--serie-${i + 1})`);

// ------------------------------------------------------------------ escalas

function linear([d0, d1], [r0, r1]) {
  const fator = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  const f = (v) => r0 + (v - d0) * fator;
  f.inversa = (p) => (fator === 0 ? d0 : d0 + (p - r0) / fator);
  return f;
}

export function marcas(min, max, alvo = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const bruto = (max - min) / alvo;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? 10 * potencia;
  const inicio = Math.ceil(min / passo - 1e-9) * passo;
  const lista = [];
  for (let v = inicio; v <= max + passo * 1e-9; v += passo) lista.push(Math.abs(v) < passo * 1e-9 ? 0 : v);
  return lista;
}

// Casas decimais suficientes para o passo entre marcas (0,25 → 2 casas; 50 → 0).
function formatoDasMarcas(lista) {
  const passo = lista.length > 1 ? Math.abs(lista[1] - lista[0]) : Math.abs(lista[0] ?? 1);
  if (passo !== 0 && passo < 0.001) return compacto;
  const casas = passo === 0 ? 2 : Math.min(3, Math.max(0, Math.ceil(-Math.log10(passo) - 1e-9)));
  const exigeMais = lista.some((v) => Math.abs(v * 10 ** casas - Math.round(v * 10 ** casas)) > 1e-6);
  return (v) => decimal(v, exigeMais ? casas + 1 : casas);
}

function marcasDeEpoca(total, largura) {
  const caberia = Math.max(2, Math.floor(largura / 56));
  const passo = [1, 2, 5, 10, 20, 25, 50, 100].find((p) => total / p <= caberia) ?? 100;
  const lista = [];
  for (let e = 0; e <= total; e += passo) lista.push(e);
  return lista;
}

function dominio(series, fixo) {
  if (fixo) return fixo;
  let min = Infinity;
  let max = -Infinity;
  for (const s of series) {
    for (const v of s.valores) {
      if (Number.isFinite(v)) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
  }
  if (!Number.isFinite(min)) return [0, 1];
  if (min === max) return [min - 1, max + 1];
  const folga = (max - min) * 0.08;
  return [min - folga, max + folga];
}

function no(tag, atributos = {}, pai) {
  const elemento = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(atributos)) {
    if (v != null) elemento.setAttribute(k, v);
  }
  pai?.append(elemento);
  return elemento;
}

// Redesenha quando o contêiner muda de largura.
export function responsivo(alvo, desenhar) {
  let largura = 0;
  let api = null;
  let epocaAtual = null;
  let quadro = null;
  // Redesenhar dentro do callback muda a altura de quem também é observado e gera
  // "ResizeObserver loop completed"; no quadro seguinte, a medida já assentou.
  const observador = new ResizeObserver(([entrada]) => {
    const nova = Math.round(entrada.contentRect.width);
    if (nova === largura || nova === 0) return;
    largura = nova;
    if (quadro != null) return;
    quadro = requestAnimationFrame(() => {
      quadro = null;
      api = desenhar(largura);
      if (epocaAtual != null) api?.cursor?.(epocaAtual);
    });
  });
  observador.observe(alvo);
  return {
    cursor(epoca) {
      epocaAtual = epoca;
      api?.cursor?.(epoca);
    },
    desligar: () => {
      observador.disconnect();
      if (quadro != null) cancelAnimationFrame(quadro);
    },
  };
}

// Converte a posição do ponteiro em época e repassa enquanto o botão estiver pressionado.
function arrastarEpoca(svg, x, total, aoEscolher, guia) {
  if (!aoEscolher) return;
  let pressionado = false;
  const epocaDe = (evento) => {
    const caixa = svg.getBoundingClientRect();
    const px = ((evento.clientX - caixa.left) / caixa.width) * svg.viewBox.baseVal.width;
    return Math.max(0, Math.min(total, Math.round(x.inversa(px))));
  };
  svg.addEventListener("pointerdown", (evento) => {
    pressionado = true;
    svg.setPointerCapture(evento.pointerId);
    aoEscolher(epocaDe(evento));
  });
  svg.addEventListener("pointermove", (evento) => {
    const epoca = epocaDe(evento);
    if (guia) {
      guia.setAttribute("transform", `translate(${x(epoca)},0)`);
      guia.style.opacity = 1;
    }
    if (pressionado) aoEscolher(epoca);
  });
  svg.addEventListener("pointerup", () => (pressionado = false));
  svg.addEventListener("pointerleave", () => {
    if (guia) guia.style.opacity = 0;
  });
  svg.style.cursor = "crosshair";
  svg.style.touchAction = "pan-y";
}

// ------------------------------------------------------------------ linhas

/**
 * series: [{ nome, valores, cor, tracejado }]
 * opcoes: { altura, dominioY, formatoY, aoEscolherEpoca, legenda (elemento), formatoLegenda }
 */
export function linhas(alvo, series, opcoes = {}) {
  const { altura = 220, dominioY, formatoY, aoEscolherEpoca, legenda, formatoLegenda = compacto, zero = false, faixa } = opcoes;
  const total = Math.max(...series.map((s) => s.valores.length)) - 1;

  return responsivo(alvo, (largura) => {
    alvo.replaceChildren();
    const m = { topo: 12, direita: 14, base: 28, esquerda: 48 };
    const svg = no("svg", {
      viewBox: `0 0 ${largura} ${altura}`,
      width: largura,
      height: altura,
      class: "grafico",
      role: "img",
      "aria-label": opcoes.descricao ?? series.map((s) => s.nome).join(", "),
    }, alvo);

    const [y0, y1] = dominio(series, dominioY);
    const x = linear([0, Math.max(total, 1)], [m.esquerda, largura - m.direita]);
    const y = linear([y0, y1], [altura - m.base, m.topo]);

    const eixos = no("g", { class: "grafico__eixos" }, svg);
    const marcasY = marcas(y0, y1, altura > 180 ? 5 : 3);
    const formato = formatoY ?? formatoDasMarcas(marcasY);
    for (const v of marcasY) {
      no("line", { x1: m.esquerda, x2: largura - m.direita, y1: y(v), y2: y(v), class: v === 0 && zero ? "grafico__zero" : "grafico__grade" }, eixos);
      const rotulo = no("text", { x: m.esquerda - 8, y: y(v), class: "grafico__rotulo", "text-anchor": "end", "dominant-baseline": "middle" }, eixos);
      rotulo.textContent = formato(v);
    }
    for (const e of marcasDeEpoca(total, largura - m.esquerda - m.direita)) {
      no("line", { x1: x(e), x2: x(e), y1: altura - m.base, y2: altura - m.base + 4, class: "grafico__tique" }, eixos);
      const rotulo = no("text", { x: x(e), y: altura - m.base + 17, class: "grafico__rotulo", "text-anchor": "middle" }, eixos);
      rotulo.textContent = e;
    }
    no("line", { x1: m.esquerda, x2: largura - m.direita, y1: altura - m.base, y2: altura - m.base, class: "grafico__base" }, eixos);

    const guia = no("g", { class: "grafico__guia", style: "opacity:0" }, svg);
    no("line", { y1: m.topo, y2: altura - m.base }, guia);

    // Faixa entre duas séries (treino e teste): mostra a distância entre elas.
    if (faixa) {
      const [a, b] = faixa.map((i) => series[i].valores);
      const ida = a.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
      const volta = b.map((v, i) => [i, v]).reverse().map(([i, v]) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
      no("path", { d: `${ida}${volta}Z`, class: "grafico__faixa" }, svg);
    }

    const caminhos = no("g", { class: "grafico__series" }, svg);
    for (const s of series) {
      const d = s.valores
        .map((v, i) => (Number.isFinite(v) ? `${i === 0 || !Number.isFinite(s.valores[i - 1]) ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}` : ""))
        .join("");
      no("path", {
        d,
        class: "grafico__linha",
        style: `stroke:${s.cor}`,
        "stroke-dasharray": s.tracejado ? "5 4" : null,
        pathLength: s.tracejado ? null : 1, // permite desenhar a linha na chegada do resultado
        "stroke-width": s.largura ?? 1.75,
      }, caminhos);
      if (s.valores.length === 1) {
        no("circle", { cx: x(0), cy: y(s.valores[0]), r: 3, style: `fill:${s.cor}` }, caminhos);
      }
    }

    const cursor = no("g", { class: "grafico__cursor" }, svg);
    no("line", { y1: m.topo - 4, y2: altura - m.base, class: "grafico__agulha" }, cursor);
    const pontos = series.map((s) => no("circle", { r: 3.5, class: "grafico__ponto", style: `stroke:${s.cor}` }, cursor));

    arrastarEpoca(svg, x, total, aoEscolherEpoca, guia);

    const api = {
      cursor(epoca) {
        const e = Math.min(epoca, total);
        cursor.setAttribute("transform", `translate(${x(e)},0)`);
        series.forEach((s, i) => {
          const v = s.valores[e];
          pontos[i].style.display = Number.isFinite(v) ? "" : "none";
          if (Number.isFinite(v)) pontos[i].setAttribute("cy", y(v));
        });
        if (legenda) atualizarLegenda(legenda, series, e, formatoLegenda);
      },
    };
    return api;
  });
}

function atualizarLegenda(legenda, series, epoca, formato) {
  if (legenda.childElementCount !== series.length) {
    legenda.innerHTML = series
      .map((s) => `
        <li class="legenda__item">
          <span class="legenda__amostra ${s.tracejado ? "legenda__amostra--tracejada" : ""}" style="--cor:${s.cor}"></span>
          <span class="legenda__nome">${escapar(s.nome)}</span>
          <span class="legenda__valor"></span>
        </li>`)
      .join("");
  }
  [...legenda.children].forEach((item, i) => {
    item.querySelector(".legenda__valor").textContent = formato(series[i].valores[epoca]);
  });
}

// ------------------------------------------------------------------ barras

export function barras(alvo, valores, opcoes = {}) {
  // valores[i] corresponde à época i + 1 (variação entre i e i + 1).
  const { altura = 140, aoEscolherEpoca, descricao } = opcoes;
  const total = valores.length;

  return responsivo(alvo, (largura) => {
    alvo.replaceChildren();
    const m = { topo: 10, direita: 14, base: 26, esquerda: 48 };
    const svg = no("svg", { viewBox: `0 0 ${largura} ${altura}`, width: largura, height: altura, class: "grafico", role: "img", "aria-label": descricao }, alvo);
    const maximo = Math.max(...valores.filter(Number.isFinite), 1e-12);
    const x = linear([0, total], [m.esquerda, largura - m.direita]);
    const y = linear([0, maximo * 1.08], [altura - m.base, m.topo]);
    const passo = (largura - m.esquerda - m.direita) / Math.max(total, 1);
    const larguraBarra = Math.max(1, passo * (passo > 6 ? 0.62 : 0.8));

    const eixos = no("g", { class: "grafico__eixos" }, svg);
    const marcasY = marcas(0, maximo * 1.08, 3);
    const formato = formatoDasMarcas(marcasY);
    for (const v of marcasY) {
      no("line", { x1: m.esquerda, x2: largura - m.direita, y1: y(v), y2: y(v), class: "grafico__grade" }, eixos);
      no("text", { x: m.esquerda - 8, y: y(v), class: "grafico__rotulo", "text-anchor": "end", "dominant-baseline": "middle" }, eixos).textContent = formato(v);
    }
    for (const e of marcasDeEpoca(total, largura - m.esquerda - m.direita)) {
      if (e === 0) continue;
      no("text", { x: x(e - 0.5), y: altura - m.base + 17, class: "grafico__rotulo", "text-anchor": "middle" }, eixos).textContent = e;
    }

    const grupo = no("g", {}, svg);
    const retangulos = valores.map((v, i) =>
      no("rect", {
        x: x(i) + (passo - larguraBarra) / 2,
        y: y(v),
        width: larguraBarra,
        height: Math.max(0, altura - m.base - y(v)),
        class: "grafico__barra",
        rx: larguraBarra > 4 ? 1.5 : 0,
      }, grupo),
    );
    no("line", { x1: m.esquerda, x2: largura - m.direita, y1: altura - m.base, y2: altura - m.base, class: "grafico__base" }, svg);

    // A época e corresponde à barra e − 1; o eixo vai de 0 a total para alinhar com as linhas.
    const xEpoca = linear([0, total], [m.esquerda, largura - m.direita]);
    arrastarEpoca(svg, { inversa: (p) => xEpoca.inversa(p) + 0.5 }, total, aoEscolherEpoca); // só a inversa é usada

    return {
      cursor(epoca) {
        retangulos.forEach((r, i) => r.classList.toggle("grafico__barra--atual", i === epoca - 1));
      },
    };
  });
}

// ------------------------------------------------------------ mapa de calor

export function corDoPeso(valor, maximo) {
  if (!Number.isFinite(valor) || maximo === 0) return "var(--neutro-mapa)";
  const p = Math.min(100, (Math.abs(valor) / maximo) * 100);
  const sinal = valor >= 0 ? "var(--positivo)" : "var(--negativo)";
  return `color-mix(in oklab, ${sinal} ${p.toFixed(1)}%, var(--neutro-mapa))`;
}

// Texto sobre a célula: escuro no âmbar (claro demais para branco) e branco só no azul forte.
function textoClaroSobre(valor, escala) {
  return valor < 0 && Math.abs(valor) / escala > 0.78;
}

// ------------------------------------------------ cores resolvidas para o canvas

function oklchParaRgb(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return linear.map((c) => {
    const v = Math.max(0, Math.min(1, c));
    return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
  });
}

function oklabDoToken(nome) {
  const texto = getComputedStyle(document.documentElement).getPropertyValue(nome);
  const [L, C, h] = (texto.match(/[\d.]+/g) ?? ["0.9", "0", "0"]).map(Number);
  return [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];
}

function rgbDoToken(nome) {
  const texto = getComputedStyle(document.documentElement).getPropertyValue(nome);
  const [L, C, h] = (texto.match(/[\d.]+/g) ?? ["0.5", "0", "0"]).map(Number);
  return oklchParaRgb(L, C, h);
}

// Mesma mistura em OKLab que o color-mix() dos mapas em HTML, para o canvas.
function paletaDoCanvas() {
  const [pos, neg, neutro] = ["--positivo", "--negativo", "--neutro-mapa"].map(oklabDoToken);
  const mistura = (alvo, p) => {
    const [L, a, b] = neutro.map((n, i) => n + (alvo[i] - n) * p);
    return oklchParaRgb(L, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI);
  };
  return (valor, escala) => {
    if (!Number.isFinite(valor)) return mistura(neutro, 0);
    const p = Math.min(1, Math.abs(valor) / escala);
    return mistura(valor >= 0 ? pos : neg, p);
  };
}

const LIMITE_CELULAS_HTML = 2048;

/**
 * Mapa linhas × colunas. Cada linha é um neurônio (ou filtro), cada coluna um peso de entrada.
 * Até ~2 mil células usa HTML (com números, se couber); acima disso desenha num canvas,
 * para uma camada 256 × 256 não criar 65 mil elementos na página.
 */
export function mapaDeCalor(alvo, matriz, opcoes = {}) {
  const linhasN = matriz.length;
  const colunasN = matriz[0]?.length ?? 0;
  if (linhasN * colunasN > LIMITE_CELULAS_HTML) return mapaEmCanvas(alvo, matriz, opcoes);

  const { maximo, rotulosLinhas = [], rotulosColunas, selecionada = null, aoEscolherLinha, mostrarValores = false, rotulo } = opcoes;
  const escala = maximo ?? maiorModulo(matriz);

  const grade = document.createElement("div");
  grade.className = "mapa";
  grade.style.setProperty("--colunas", colunasN);
  grade.style.setProperty("--linhas", linhasN);
  if (mostrarValores || colunasN === 1) grade.classList.add("mapa--valores");
  // Com linhas clicáveis é um grupo de botões; "img" esconderia os botões do leitor de tela.
  grade.setAttribute("role", aoEscolherLinha ? "group" : "img");
  grade.setAttribute("aria-label", rotulo ?? `Mapa de ${linhasN} por ${colunasN} pesos`);

  if (rotulosColunas) {
    const cabeca = document.createElement("div");
    cabeca.className = "mapa__linha mapa__cabeca";
    cabeca.setAttribute("aria-hidden", "true");
    for (const texto of rotulosColunas) {
      const celula = document.createElement("span");
      celula.className = "mapa__rotulo";
      const [letra, indice] = [texto[0], texto.slice(1)];
      const variavel = document.createElement("i");
      variavel.className = "mat";
      variavel.textContent = letra;
      celula.append(variavel);
      if (indice) {
        const sub = document.createElement("sub");
        sub.textContent = indice;
        celula.append(sub);
      }
      cabeca.append(celula);
    }
    grade.append(cabeca);
  }
  const inicioLinhas = grade.childElementCount;

  const pintar = (celula, valor) => {
    celula.style.background = corDoPeso(valor, escala);
    if (mostrarValores) {
      celula.textContent = decimal(valor, 2);
      celula.classList.toggle("mapa__celula--clara", textoClaroSobre(valor, escala));
    }
    celula.title = decimal(valor, 4);
  };

  matriz.forEach((linha, i) => {
    const fila = document.createElement(aoEscolherLinha ? "button" : "div");
    fila.className = "mapa__linha";
    if (aoEscolherLinha) {
      fila.type = "button";
      fila.setAttribute("aria-label", `Inspecionar ${rotulosLinhas[i] ?? `neurônio ${i + 1}`}`);
      fila.setAttribute("aria-pressed", String(i === selecionada));
      fila.addEventListener("click", () => aoEscolherLinha(i));
    }
    for (const valor of linha) {
      const celula = document.createElement("span");
      celula.className = "mapa__celula";
      pintar(celula, valor);
      fila.append(celula);
    }
    grade.append(fila);
  });

  alvo.replaceChildren(grade);
  return {
    selecionar(i) {
      [...grade.children].slice(inicioLinhas).forEach((fila, j) => fila.setAttribute("aria-pressed", String(i === j)));
    },
    preencher(novaMatriz) {
      novaMatriz.forEach((linha, i) => {
        const celulas = grade.children[inicioLinhas + i].children;
        linha.forEach((valor, j) => pintar(celulas[j], valor));
      });
    },
  };
}

function mapaEmCanvas(alvo, matriz, opcoes) {
  const { maximo, rotulosLinhas = [], selecionada = null, aoEscolherLinha, rotulo } = opcoes;
  const linhasN = matriz.length;
  const colunasN = matriz[0].length;
  const escala = maximo ?? maiorModulo(matriz);
  const cor = paletaDoCanvas();

  const caixa = document.createElement("div");
  caixa.className = "mapa mapa--canvas";
  const canvas = document.createElement("canvas");
  canvas.width = colunasN;
  canvas.height = linhasN;
  canvas.className = "mapa__canvas";
  canvas.style.aspectRatio = `${colunasN} / ${Math.max(linhasN, colunasN / 6)}`;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", rotulo ?? `Mapa de ${linhasN} por ${colunasN} pesos`);
  const marca = document.createElement("span");
  marca.className = "mapa__marca";
  marca.setAttribute("aria-hidden", "true");
  caixa.append(canvas, marca);

  const contexto = canvas.getContext("2d");
  const imagem = contexto.createImageData(colunasN, linhasN);
  function desenhar(m) {
    for (let i = 0; i < linhasN; i++) {
      for (let j = 0; j < colunasN; j++) {
        const [r, g, b] = cor(m[i][j], escala);
        const k = 4 * (i * colunasN + j);
        imagem.data[k] = r;
        imagem.data[k + 1] = g;
        imagem.data[k + 2] = b;
        imagem.data[k + 3] = 255;
      }
    }
    contexto.putImageData(imagem, 0, 0);
  }

  // A linha escolhida vale para clique, teclado e para a seleção feita em outro mapa.
  // −1 enquanto nenhuma linha deste mapa está escolhida: a primeira seta para baixo vai à linha 1.
  let atual = selecionada ?? -1;
  function selecionar(i) {
    marca.hidden = i == null || i < 0 || i >= linhasN;
    if (marca.hidden) return;
    atual = i;
    marca.style.top = `${(i / linhasN) * 100}%`;
    marca.style.height = `${100 / linhasN}%`;
    if (aoEscolherLinha) {
      canvas.setAttribute("aria-valuenow", String(i + 1));
      canvas.setAttribute("aria-valuetext", rotulosLinhas[i] ?? `Neurônio ${i + 1}`);
    }
  }

  if (aoEscolherLinha) {
    // Sem um botão por linha, o canvas vira um controle deslizante vertical: clique ou setas.
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "slider");
    canvas.setAttribute("aria-orientation", "vertical");
    canvas.setAttribute("aria-valuemin", "1");
    canvas.setAttribute("aria-valuemax", String(linhasN));
    // Obrigatório num slider, mesmo antes de escolher: começa na primeira linha.
    canvas.setAttribute("aria-valuenow", "1");
    canvas.setAttribute("aria-valuetext", rotulosLinhas[0] ?? "Neurônio 1");
    canvas.setAttribute("aria-label", `${canvas.getAttribute("aria-label")}. Clique numa linha ou use as setas para escolher o neurônio.`);
    const escolher = (i) => {
      const linha = Math.max(0, Math.min(linhasN - 1, i));
      if (linha === atual && !marca.hidden) return;
      atual = linha;
      aoEscolherLinha(linha);
    };
    canvas.addEventListener("click", (evento) => {
      const caixaCanvas = canvas.getBoundingClientRect();
      escolher(Math.floor(((evento.clientY - caixaCanvas.top) / caixaCanvas.height) * linhasN));
    });
    const passos = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 };
    canvas.addEventListener("keydown", (evento) => {
      let alvoLinha = null;
      if (evento.key in passos) alvoLinha = atual + passos[evento.key];
      else if (evento.key === "Home") alvoLinha = 0;
      else if (evento.key === "End") alvoLinha = linhasN - 1;
      if (alvoLinha == null) return;
      evento.preventDefault();
      escolher(alvoLinha);
    });
    canvas.title = rotulosLinhas.length ? "Clique numa linha para inspecionar o neurônio" : "";
  }

  desenhar(matriz);
  selecionar(selecionada);
  alvo.replaceChildren(caixa);
  return { selecionar, preencher: desenhar };
}
// ---------------------------------------------------------------- ladrilhos

/** Um vetor de pesos redesenhado na forma da imagem de entrada (ou do kernel). */
export function ladrilho(valores, [linhasN, colunasN], escala, rotulo) {
  const grade = document.createElement("span");
  grade.className = "ladrilho";
  grade.style.setProperty("--colunas", colunasN);
  grade.style.setProperty("--linhas", linhasN);
  grade.setAttribute("role", "img");
  if (rotulo) grade.setAttribute("aria-label", rotulo);
  for (const valor of valores) {
    const pixel = document.createElement("span");
    pixel.style.background = corDoPeso(valor, escala);
    grade.append(pixel);
  }
  return grade;
}

// Escala de cinza do menor (papel) ao maior valor (tinta) da própria imagem.
export function imagemCinza(valores, [linhasN, colunasN], rotulo) {
  const grade = document.createElement("span");
  grade.className = "ladrilho ladrilho--cinza";
  grade.style.setProperty("--colunas", colunasN);
  grade.style.setProperty("--linhas", linhasN);
  grade.setAttribute("role", "img");
  if (rotulo) grade.setAttribute("aria-label", rotulo);
  const minimo = Math.min(...valores);
  const amplitude = Math.max(...valores) - minimo || 1;
  for (const valor of valores) {
    const pixel = document.createElement("span");
    pixel.style.background = `color-mix(in oklab, var(--tinta) ${(((valor - minimo) / amplitude) * 100).toFixed(1)}%, var(--folha))`;
    grade.append(pixel);
  }
  return grade;
}

// --------------------------------------------------------------- dispersão

/**
 * Pontos de treino em dois atributos, regiões de decisão na época da régua e
 * retas de um neurônio em épocas fixas.
 * desenhar(epoca) é chamado a cada movimento da régua.
 */
export function dispersao(alvo, { pontos, classes, regioes, retas, rotuloX, rotuloY, escalaDosEixos = "padronizado", errados }) {
  const altura = 360;
  let desenharEpoca = () => {};

  const ctrl = responsivo(alvo, (largura) => {
    alvo.replaceChildren();
    const lado = Math.min(largura, 560);
    const alt = Math.min(altura, lado);
    const m = { topo: 10, direita: 12, base: 34, esquerda: 60 };
    const caixa = document.createElement("div");
    caixa.className = "dispersao";
    alvo.append(caixa);
    // As regiões vão num canvas atrás do SVG: recolorir milhares de <rect> a cada época pesava.
    const fundo = document.createElement("canvas");
    fundo.className = "dispersao__fundo";
    Object.assign(fundo.style, {
      left: `${m.esquerda}px`, top: `${m.topo}px`,
      width: `${largura - m.esquerda - m.direita}px`, height: `${alt - m.topo - m.base}px`,
    });
    fundo.setAttribute("aria-hidden", "true");
    caixa.append(fundo);
    const svg = no("svg", {
      viewBox: `0 0 ${largura} ${alt}`, width: largura, height: alt, class: "grafico grafico--dispersao", role: "img",
      "aria-label": `Pontos de treino por ${rotuloX} e ${rotuloY}, com a fronteira de decisão`,
    }, caixa);

    const xs = pontos.map((p) => p[0]);
    const ys = pontos.map((p) => p[1]);
    const ext = (v) => {
      const min = Math.min(...v);
      const max = Math.max(...v);
      const folga = (max - min || 1) * 0.08;
      return [min - folga, max + folga];
    };
    const dx = ext(xs);
    const dy = ext(ys);
    const x = linear(dx, [m.esquerda, largura - m.direita]);
    const y = linear(dy, [alt - m.base, m.topo]);

    const clip = `recorte-${Math.random().toString(36).slice(2, 8)}`;
    const defs = no("defs", {}, svg);
    no("rect", { x: m.esquerda, y: m.topo, width: largura - m.esquerda - m.direita, height: alt - m.topo - m.base }, no("clipPath", { id: clip }, defs));

    const area = no("g", { "clip-path": `url(#${clip})` }, svg);

    const eixos = no("g", { class: "grafico__eixos" }, svg);
    const marcasX = marcas(...dx, 5);
    const formatoX = formatoDasMarcas(marcasX);
    for (const v of marcasX) {
      no("line", { x1: x(v), x2: x(v), y1: m.topo, y2: alt - m.base, class: v === 0 ? "grafico__zero" : "grafico__grade" }, eixos);
      no("text", { x: x(v), y: alt - m.base + 15, class: "grafico__rotulo", "text-anchor": "middle" }, eixos).textContent = formatoX(v);
    }
    const marcasY = marcas(...dy, 5);
    const formatoY = formatoDasMarcas(marcasY);
    for (const v of marcasY) {
      no("line", { x1: m.esquerda, x2: largura - m.direita, y1: y(v), y2: y(v), class: v === 0 ? "grafico__zero" : "grafico__grade" }, eixos);
      no("text", { x: m.esquerda - 8, y: y(v), class: "grafico__rotulo", "text-anchor": "end", "dominant-baseline": "middle" }, eixos).textContent = formatoY(v);
    }
    no("text", { x: largura - m.direita, y: alt - 4, class: "grafico__rotulo grafico__rotulo--eixo", "text-anchor": "end" }, eixos).textContent = `${rotuloX} (${escalaDosEixos}) →`;
    const ry = no("text", { x: 0, y: 0, class: "grafico__rotulo grafico__rotulo--eixo", "text-anchor": "end", transform: `translate(11,${m.topo}) rotate(-90)` }, eixos);
    ry.textContent = `${rotuloY} (${escalaDosEixos}) →`;

    const camadaPontos = no("g", { class: "dispersao__pontos" }, area);
    const circulos = pontos.map(([px, py, classe]) =>
      no("circle", { cx: x(px).toFixed(1), cy: y(py).toFixed(1), r: 3.6, class: "dispersao__ponto", style: `fill:${SERIES[classe % 10]}` }, camadaPontos));

    const camadaRetas = no("g", { class: "dispersao__retas" }, area);
    const camadaRotulos = no("g", { class: "dispersao__rotulos" }, svg);

    // Reta w_x·x + w_y·y + b = 0 recortada à área do gráfico.
    function segmento(wx, wy, b) {
      const [x0, x1] = dx;
      const [y0, y1] = dy;
      const pontosReta = [];
      if (Math.abs(wy) > 1e-12) {
        for (const xv of [x0, x1]) pontosReta.push([xv, -(wx * xv + b) / wy]);
      }
      if (Math.abs(wx) > 1e-12) {
        for (const yv of [y0, y1]) pontosReta.push([-(wy * yv + b) / wx, yv]);
      }
      const dentro = pontosReta.filter(([a, c]) => a >= x0 - 1e-9 && a <= x1 + 1e-9 && c >= y0 - 1e-9 && c <= y1 + 1e-9);
      if (dentro.length < 2) return null;
      dentro.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      return [dentro[0], dentro.at(-1)];
    }

    // Retas fixas (épocas selecionadas), mais clara a mais antiga.
    camadaRetas.replaceChildren();
    camadaRotulos.replaceChildren();
    retas.fixas.forEach(({ epoca, w }, i) => {
      const s = segmento(...w);
      if (!s) return;
      const intensidade = 0.25 + (0.6 * i) / Math.max(1, retas.fixas.length - 1);
      no("line", {
        x1: x(s[0][0]), y1: y(s[0][1]), x2: x(s[1][0]), y2: y(s[1][1]),
        class: "dispersao__reta", style: `opacity:${intensidade.toFixed(2)}`,
      }, camadaRetas);
      const [lx, ly] = s[1];
      no("text", {
        x: Math.min(x(lx), largura - m.direita - 2), y: Math.max(y(ly), m.topo + 10) - 4,
        class: "dispersao__rotulo-reta", "text-anchor": "end", style: `opacity:${Math.min(1, intensidade + 0.2).toFixed(2)}`,
      }, camadaRotulos).textContent = `ép. ${epoca}`;
    });
    const retaAtual = no("line", { class: "dispersao__reta dispersao__reta--atual" }, camadaRetas);

    // Regiões: grade grossa colorida pela classe prevista na época da régua.
    const colunasR = Math.max(24, Math.round((largura - m.esquerda - m.direita) / 9));
    const linhasR = Math.max(12, Math.round(colunasR * (alt - m.topo - m.base) / (largura - m.esquerda - m.direita)));
    fundo.width = colunasR;
    fundo.height = linhasR;
    const contexto = fundo.getContext("2d");
    const imagem = contexto.createImageData(colunasR, linhasR);
    const cores = SERIES.map((_, i) => rgbDoToken(`--serie-${i + 1}`));
    const passoX = (dx[1] - dx[0]) / colunasR;
    const passoY = (dy[1] - dy[0]) / linhasR;

    function pintarRegioes(epoca) {
      for (let j = 0; j < linhasR; j++) {
        const cy = dy[1] - (j + 0.5) * passoY; // a linha 0 do canvas é o topo do gráfico
        for (let i = 0; i < colunasR; i++) {
          const [r, g, b] = cores[regioes(epoca, dx[0] + (i + 0.5) * passoX, cy) % 10];
          const k = 4 * (j * colunasR + i);
          imagem.data[k] = r;
          imagem.data[k + 1] = g;
          imagem.data[k + 2] = b;
          imagem.data[k + 3] = 33; // ≈ 13% de opacidade, o mesmo tom de antes
        }
      }
      contexto.putImageData(imagem, 0, 0);
    }
    desenharEpoca = (epoca) => {
      if (errados) {
        const erro = errados(epoca);
        circulos.forEach((c, i) => c.classList.toggle("dispersao__ponto--erro", erro[i]));
      }
      pintarRegioes(epoca);
      const w = retas.naEpoca(epoca);
      const s = w && segmento(...w);
      retaAtual.style.display = s ? "" : "none";
      if (s) {
        retaAtual.setAttribute("x1", x(s[0][0]));
        retaAtual.setAttribute("y1", y(s[0][1]));
        retaAtual.setAttribute("x2", x(s[1][0]));
        retaAtual.setAttribute("y2", y(s[1][1]));
      }
    };

    return { cursor: (epoca) => desenharEpoca(epoca) };
  });

  return ctrl;
}

export function legendaDeClasses(classes) {
  return classes
    .map((nome, i) => `<li class="legenda__item"><span class="legenda__ponto" style="--cor:${SERIES[i % 10]}"></span><span class="legenda__nome">${escapar(nome)}</span></li>`)
    .join("");
}
