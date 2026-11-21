// Esquema da rede: colunas de neurônios ligados por arestas.
// Antes do treino mostra a arquitetura; depois, cada aresta ganha a cor do sinal do
// peso e espessura proporcional ao módulo. Neurônios que têm pesos podem ser escolhidos.

const NS = "http://www.w3.org/2000/svg";
const VISIVEIS = 8;

function no(tag, atributos = {}, pai) {
  const elemento = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(atributos)) if (v != null) elemento.setAttribute(k, v);
  pai?.append(elemento);
  return elemento;
}

// Quais índices aparecem quando a coluna tem neurônios demais.
function indicesVisiveis(n) {
  if (n <= VISIVEIS) return Array.from({ length: n }, (_, i) => i);
  return [...Array.from({ length: VISIVEIS - 2 }, (_, i) => i), null, n - 1];
}

function encurtar(texto, max = 22) {
  return texto.length > max ? texto.slice(0, max - 1) + "…" : texto;
}

/**
 * desenho: {
 *   colunas: [{ n, rotulo, nomes? }],   // da entrada à saída
 *   convolucao?: { filtros, kernel, forma }  // CNN: substitui a 1ª ligação por uma pilha de filtros
 * }
 */
export function criarEsquema(alvo, desenho, { aoEscolher, foco } = {}) {
  let pesos = null;
  let focoAtual = foco ?? null;
  let largura = 0;
  let arestas = [];
  let circulos = [];

  function desenhar() {
    largura = alvo.clientWidth;
    if (!largura) return;
    const { colunas, convolucao } = desenho;
    const maiorColuna = Math.min(VISIVEIS, Math.max(...colunas.map((c) => c.n)));
    const espaco = largura < 480 ? 26 : 32;
    const altura = Math.max(150, maiorColuna * espaco + 56);
    const nomesEntrada = colunas[0].nomes && colunas[0].n <= VISIVEIS && largura > 560;
    const m = { esquerda: nomesEntrada ? 150 : 24, direita: 24, topo: 16, base: 40 };
    const util = largura - m.esquerda - m.direita;

    alvo.replaceChildren();
    const svg = no("svg", {
      viewBox: `0 0 ${largura} ${altura}`, width: largura, height: altura, class: "esquema__svg",
      role: "group", "aria-label": descricao(),
    }, alvo);

    const colunasDesenho = convolucao ? [colunas[0], null, ...colunas.slice(1)] : colunas;
    const x = (i) => m.esquerda + (colunasDesenho.length === 1 ? util / 2 : (i / (colunasDesenho.length - 1)) * util);
    const yDe = (k, total) => m.topo + (altura - m.topo - m.base) * (total === 1 ? 0.5 : k / (total - 1));

    const posicoes = colunasDesenho.map((coluna, i) => {
      if (!coluna) return null;
      const indices = indicesVisiveis(coluna.n);
      const alturaUtil = Math.min(indices.length, VISIVEIS);
      const deslocamento = ((maiorColuna - alturaUtil) / 2) * espaco;
      return indices.map((indice, k) => ({
        indice,
        x: x(i),
        y: indices.length === 1 ? (altura - m.base + m.topo) / 2 : m.topo + deslocamento + k * ((altura - m.topo - m.base - 2 * deslocamento) / Math.max(1, indices.length - 1)),
      }));
    });

    const gArestas = no("g", { class: "esquema__arestas" }, svg);
    const gNos = no("g", { class: "esquema__nos" }, svg);
    arestas = [];
    circulos = [];

    // Arestas entre colunas consecutivas: a camada i liga a coluna i à i + 1.
    // Na CNN as ligações passam pela pilha de filtros e são desenhadas como feixe.
    for (let i = 0; i < colunasDesenho.length - 1; i++) {
      const origem = posicoes[i];
      const destino = posicoes[i + 1];
      if (!origem || !destino) continue;
      const camada = i;
      for (const d of destino) {
        if (d.indice == null) continue;
        for (const o of origem) {
          if (o.indice == null) continue;
          const linha = no("line", { x1: o.x, y1: o.y, x2: d.x, y2: d.y, class: "esquema__aresta" }, gArestas);
          arestas.push({ linha, camada, de: o.indice, para: d.indice });
        }
      }
    }

    if (convolucao) desenharConvolucao(svg, gArestas, posicoes, x, altura, m);

    // Nós.
    colunasDesenho.forEach((coluna, i) => {
      if (!coluna) return;
      const camadaDoNo = i - 1; // a coluna i (> 0) é a saída da camada i − 1
      const escolhivel = aoEscolher && i > 0;
      for (const p of posicoes[i]) {
        if (p.indice == null) {
          const t = no("text", { x: p.x, y: p.y + 4, class: "esquema__reticencias", "text-anchor": "middle" }, gNos);
          t.textContent = "⋮";
          continue;
        }
        const g = no("g", { class: "esquema__no" + (i === 0 ? " esquema__no--entrada" : "") }, gNos);
        if (escolhivel) {
          const nome = coluna.nomes?.[p.indice] ?? `neurônio ${p.indice + 1}`;
          g.setAttribute("tabindex", "0");
          g.setAttribute("role", "button");
          g.setAttribute("aria-label", `Inspecionar ${coluna.rotulo}: ${nome}`);
          g.classList.add("esquema__no--escolhivel");
          const escolher = () => aoEscolher({ camada: camadaDoNo, neuronio: p.indice });
          g.addEventListener("click", escolher);
          g.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              escolher();
            }
          });
        }
        no("circle", { cx: p.x, cy: p.y, r: 12, class: "esquema__alvo" }, g);
        no("circle", { cx: p.x, cy: p.y, r: i === 0 ? 4.5 : 6, class: "esquema__circulo" }, g);
        circulos.push({ g, camada: camadaDoNo, neuronio: p.indice });
        if (i === 0 && nomesEntrada) {
          const t = no("text", { x: p.x - 12, y: p.y + 4, class: "esquema__nome", "text-anchor": "end" }, gNos);
          t.textContent = encurtar(coluna.nomes[p.indice]);
        }
        if (i === colunasDesenho.length - 1 && coluna.nomes && coluna.n <= VISIVEIS && largura > 420) {
          const t = no("text", { x: p.x + 12, y: p.y + 4, class: "esquema__nome" }, gNos);
          t.textContent = encurtar(coluna.nomes[p.indice], 14);
        }
      }
      if (coluna.n > VISIVEIS) {
        const ultimo = posicoes[i].at(-1);
        const t = no("text", { x: ultimo.x, y: ultimo.y + 22, class: "esquema__mais", "text-anchor": "middle" }, gNos);
        t.textContent = `+${coluna.n - (VISIVEIS - 1)}`;
      }
      const rotulo = no("text", { x: x(i), y: altura - 8, class: "esquema__rotulo", "text-anchor": "middle" }, svg);
      rotulo.textContent = `${coluna.n} ${coluna.rotulo}`;
    });

    if (pesos) pintar();
    marcarFoco();
  }

  function desenharConvolucao(svg, gArestas, posicoes, x, altura, m) {
    const { filtros, kernel } = desenho.convolucao;
    const cx = x(1);
    const cy = (altura - m.base + m.topo) / 2;
    const lado = Math.min(46, (altura - m.topo - m.base) * 0.42);
    const pilha = Math.min(filtros, 6);
    const g = no("g", { class: "esquema__pilha" }, svg);
    for (let k = pilha - 1; k >= 0; k--) {
      const d = k * 5;
      no("rect", { x: cx - lado / 2 + d, y: cy - lado / 2 - d, width: lado, height: lado, rx: 2, class: "esquema__mapa" }, g);
    }
    const celula = lado / kernel;
    for (let i = 1; i < kernel; i++) {
      no("line", { x1: cx - lado / 2 + i * celula, x2: cx - lado / 2 + i * celula, y1: cy - lado / 2, y2: cy + lado / 2, class: "esquema__grade-filtro" }, g);
      no("line", { y1: cy - lado / 2 + i * celula, y2: cy - lado / 2 + i * celula, x1: cx - lado / 2, x2: cx + lado / 2, class: "esquema__grade-filtro" }, g);
    }
    const rotulo = no("text", { x: cx, y: altura - 8, class: "esquema__rotulo", "text-anchor": "middle" }, svg);
    rotulo.textContent = `${filtros} filtros ${kernel}×${kernel}`;

    // Entrada → pilha e pilha → saída: feixes discretos, não pesos individuais.
    for (const o of posicoes[0]) {
      if (o.indice == null) continue;
      no("line", { x1: o.x, y1: o.y, x2: cx - lado / 2, y2: cy, class: "esquema__aresta esquema__aresta--feixe" }, gArestas);
    }
    for (const d of posicoes[2] ?? []) {
      if (d.indice == null) continue;
      no("line", { x1: cx + lado / 2 + (pilha - 1) * 5, y1: cy - (pilha - 1) * 2.5, x2: d.x, y2: d.y, class: "esquema__aresta esquema__aresta--feixe" }, gArestas);
    }
  }

  function descricao() {
    const partes = desenho.colunas.map((c) => `${c.n} ${c.rotulo}`);
    if (desenho.convolucao) partes.splice(1, 0, `${desenho.convolucao.filtros} filtros ${desenho.convolucao.kernel}×${desenho.convolucao.kernel}`);
    return `Arquitetura: ${partes.join(", ")}`;
  }

  function pintar() {
    if (!pesos) {
      arestas.forEach(({ linha }) => linha.removeAttribute("style"));
      return;
    }
    const maximos = pesos.map((W) => Math.max(...W.flat().map(Math.abs), 1e-12));
    for (const { linha, camada, de, para } of arestas) {
      const W = pesos[camada];
      if (!W) continue;
      const v = W[para]?.[de];
      if (v == null) continue;
      const forca = Math.abs(v) / maximos[camada];
      linha.style.stroke = v >= 0 ? "var(--positivo)" : "var(--negativo)";
      linha.style.strokeWidth = (0.6 + 2.6 * forca).toFixed(2);
      linha.style.opacity = (0.18 + 0.72 * forca).toFixed(2);
    }
  }

  function marcarFoco() {
    for (const c of circulos) {
      const ativo = focoAtual && c.camada === focoAtual.camada && c.neuronio === focoAtual.neuronio;
      c.g.classList.toggle("esquema__no--foco", Boolean(ativo));
      if (c.g.hasAttribute("role")) c.g.setAttribute("aria-pressed", String(Boolean(ativo)));
    }
    for (const a of arestas) {
      const ativo = focoAtual && a.camada === focoAtual.camada && a.para === focoAtual.neuronio;
      a.linha.classList.toggle("esquema__aresta--foco", Boolean(ativo));
    }
  }

  const observador = new ResizeObserver(() => {
    if (alvo.clientWidth !== largura) desenhar();
  });
  observador.observe(alvo);
  desenhar();

  return {
    pesos(novos) {
      pesos = novos;
      pintar();
    },
    foco(novo) {
      focoAtual = novo;
      marcarFoco();
    },
    desligar: () => observador.disconnect(),
  };
}

export function legendaDoEsquema() {
  return `
    <span class="esquema__legenda-item"><span class="esquema__traco esquema__traco--pos"></span>peso positivo</span>
    <span class="esquema__legenda-item"><span class="esquema__traco esquema__traco--neg"></span>peso negativo</span>
    <span class="esquema__legenda-item">espessura = |peso|</span>`;
}

