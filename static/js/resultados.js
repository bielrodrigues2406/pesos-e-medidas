// Área de resultados: tudo o que depende de um treino concluído.

import { trajetoria } from "./api.js";
import { criarEsquema, legendaDoEsquema } from "./esquema.js";
import { assinar, definir, estado, limparOuvintes } from "./estado.js";
import { classeDoSinal, comSinal, decimal, escapar, inteiro, porcentagem, segundos } from "./formato.js";
import { SERIES, barras, corDoPeso, dispersao, imagemCinza, ladrilho, legendaDeClasses, linhas, mapaDeCalor } from "./graficos.js";
import { criarRegua } from "./regua.js";

const MAX_SERIES = 8;
const MAX_COLUNAS_TABELA = 6;
const NOMES_ATIVACAO = { degrau: "degrau", sigmoide: "sigmoide", tanh: "tanh", relu: "ReLU", leaky_relu: "Leaky ReLU" };

let desligaveis = [];
let cacheTrajetorias = new Map();

export function desenharResultado(alvo, resultado, catalogo) {
  desligaveis.forEach((d) => d.desligar?.());
  desligaveis = [];
  cacheTrajetorias = new Map();
  limparOuvintes("epoca");
  limparOuvintes("foco");

  estado.resultado = resultado;
  estado.epoca = resultado.curvas.perda_treino.length - 1;
  estado.foco = { camada: 0, neuronio: 0 };

  const ehPerceptron = resultado.config.modelo === "perceptron";
  const temConta = ehPerceptron && resultado.perceptron?.primeira_atualizacao;

  alvo.innerHTML = `
    ${resumo(resultado, catalogo)}
    <div class="regua-fixa" id="regua"></div>

    <section class="secao" aria-labelledby="t-curvas">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-curvas">Curvas de treino</h2>
        <p class="secao__texto">Clique ou arraste sobre um gráfico para mover a régua até aquela época.</p>
      </div>
      <div class="duas-colunas">
        <figure class="figura">
          <figcaption class="figura__titulo">Perda por época <span class="figura__nota">${escapar(resultado.metricas.nome_perda)}</span></figcaption>
          <div class="figura__grafico" id="g-perda"></div>
          <ul class="legenda" id="l-perda"></ul>
        </figure>
        <figure class="figura">
          <figcaption class="figura__titulo">Acurácia por época</figcaption>
          <div class="figura__grafico" id="g-acuracia"></div>
          <ul class="legenda" id="l-acuracia"></ul>
        </figure>
      </div>
    </section>

    <section class="secao" aria-labelledby="t-pesos">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-pesos">Ajuste dos pesos e do bias</h2>
        <p class="secao__texto">Escolha um neurônio no esquema ou nos mapas. A trajetória e a tabela seguem a régua.</p>
      </div>
      <div class="inspecao">
        <figure class="figura figura--esquema">
          <figcaption class="figura__titulo">Rede ${ehPerceptron ? "na época da régua" : "ao fim do treino"}</figcaption>
          <div class="esquema" id="esquema-treino"></div>
          <p class="esquema__legenda">${legendaDoEsquema()}</p>
        </figure>
        <div class="neuronio" id="neuronio"></div>
      </div>
    </section>

    <section class="secao" aria-labelledby="t-camadas">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-camadas">Camada inteira</h2>
        <p class="secao__texto">Cada linha é um neurônio e cada coluna, um peso de entrada. Azul é negativo, âmbar é positivo, e a intensidade acompanha o módulo.</p>
      </div>
      <div class="camadas-mapa" id="camadas-mapa"></div>
    </section>

    ${ehPerceptron ? `
    <section class="secao" aria-labelledby="t-fronteira">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-fronteira">Fronteira de decisão</h2>
        <p class="secao__texto">Os demais atributos ficam na média do treino, que é zero depois da padronização.</p>
      </div>
      <div class="fronteira" id="fronteira"></div>
    </section>` : ""}

    ${resultado.cnn ? `<section class="secao" aria-labelledby="t-filtros" id="secao-filtros"></section>` : ""}

    ${ehPerceptron ? `
    <section class="secao" aria-labelledby="t-conta">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-conta">Primeira atualização, conta por conta</h2>
        <p class="secao__texto">${temConta
          ? "O primeiro ajuste do treino, feito com uma única amostra. Dá para refazer na calculadora e conferir."
          : "Treine com lote 1 para ver o primeiro ajuste aberto em contas: com lotes maiores, o ajuste é a média de várias amostras."}</p>
      </div>
      <div id="conta"></div>
    </section>` : ""}

    <section class="secao" aria-labelledby="t-confusao">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-confusao">Matriz de confusão do teste</h2>
        <p class="secao__texto">Linhas são a classe real; colunas, a classe prevista. A diagonal são os acertos.</p>
      </div>
      <div id="confusao"></div>
    </section>`;

  const regua = criarRegua(alvo.querySelector("#regua"), resultado.curvas, {
    aoMudar: (epoca) => definir("epoca", epoca),
  });
  desligaveis.push(regua);
  const irPara = (epoca) => regua.irPara(epoca);

  desenharCurvas(alvo, resultado, irPara);
  desenharEsquemaTreinado(alvo, resultado);
  desenharNeuronio(alvo.querySelector("#neuronio"), resultado, irPara);
  desenharCamadas(alvo.querySelector("#camadas-mapa"), resultado, irPara);
  if (ehPerceptron) desenharFronteira(alvo.querySelector("#fronteira"), resultado);
  if (temConta) desenharConta(alvo.querySelector("#conta"), resultado);
  if (resultado.cnn) desenharFiltros(alvo.querySelector("#secao-filtros"), resultado);
  desenharConfusao(alvo.querySelector("#confusao"), resultado);

  const epocaFinal = estado.epoca;
  estado.epoca = -1;
  definir("epoca", epocaFinal);
  anunciarChegada(alvo, regua);
}

function anunciarChegada(alvo, regua) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  [...alvo.children].forEach((filho, i) => filho.style.setProperty("--ordem", Math.min(i, 6)));
  alvo.classList.remove("relatorio--chegando");
  void alvo.offsetWidth; // reinicia as animações quando um treino substitui outro
  alvo.classList.add("relatorio--chegando");
  // Espera os gráficos medirem a largura antes de mover a agulha.
  requestAnimationFrame(() => requestAnimationFrame(() => regua.varrer()));
  setTimeout(() => alvo.classList.remove("relatorio--chegando"), 1800);
}

// ------------------------------------------------------------------- resumo

function resumo(r, catalogo) {
  const { config, base, metricas, camadas } = r;
  const modelo = catalogo.modelos[config.modelo].nome;
  const acertosTreino = Math.round(metricas.acuracia_treino * base.treino);
  const acertosTeste = Math.round(metricas.acuracia_teste * base.teste);

  const arquitetura = config.modelo === "mlp"
    ? `, ocultas ${config.camadas.join(" e ")}`
    : config.modelo === "cnn" ? `, ${config.filtros} filtros ${config.kernel}×${config.kernel}` : "";
  const parametros = camadas.reduce((s, c) => s + c.forma.reduce((a, b) => a * b, 1) + c.forma[0], 0);

  return `
    <header class="resumo">
      <div class="resumo__titulo">
        <h1 class="resumo__nome">${escapar(modelo)} <span class="resumo__em">em</span> ${escapar(base.nome)}</h1>
        <p class="resumo__config">
          ${NOMES_ATIVACAO[config.ativacao]}${arquitetura}, <i class="mat">η</i> = ${decimal(config.taxa, String(config.taxa).split(".")[1]?.length ?? 0)},
          ${config.epocas} épocas, lote ${config.lote}, ${Math.round(config.teste * 100)}% para teste, semente ${config.semente}.
          ${inteiro(parametros)} parâmetros treinados em ${segundos(metricas.duracao_s)}.
        </p>
      </div>
      <dl class="medidores">
        <div class="medidor">
          <dt class="medidor__nome">Acurácia de treino</dt>
          <dd class="medidor__valor">${porcentagem(metricas.acuracia_treino)}</dd>
          <dd class="medidor__nota">${inteiro(acertosTreino)} de ${inteiro(base.treino)} amostras</dd>
        </div>
        <div class="medidor medidor--destaque">
          <dt class="medidor__nome">Acurácia de teste</dt>
          <dd class="medidor__valor">${porcentagem(metricas.acuracia_teste)}</dd>
          <dd class="medidor__nota">${inteiro(acertosTeste)} de ${inteiro(base.teste)} amostras</dd>
        </div>
        <div class="medidor">
          <dt class="medidor__nome">Perda final</dt>
          <dd class="medidor__valor">${decimal(metricas.perda_final, 4)}</dd>
          <dd class="medidor__nota">${escapar(metricas.nome_perda)}, treino</dd>
        </div>
      </dl>
    </header>`;
}

// ------------------------------------------------------------------- curvas

function desenharCurvas(alvo, r, irPara) {
  const { curvas } = r;
  const perda = linhas(alvo.querySelector("#g-perda"), [
    { nome: "treino", valores: curvas.perda_treino, cor: "var(--tinta)" },
    { nome: "teste", valores: curvas.perda_teste, cor: "var(--serie-2)", tracejado: true },
  ], { legenda: alvo.querySelector("#l-perda"), aoEscolherEpoca: irPara, descricao: "Perda de treino e de teste por época", formatoLegenda: (v) => decimal(v, 4) });

  const acuracia = linhas(alvo.querySelector("#g-acuracia"), [
    { nome: "treino", valores: curvas.acuracia_treino, cor: "var(--tinta)" },
    { nome: "teste", valores: curvas.acuracia_teste, cor: "var(--serie-2)", tracejado: true },
  ], {
    legenda: alvo.querySelector("#l-acuracia"), aoEscolherEpoca: irPara,
    dominioY: [0, 1], formatoY: (v) => `${Math.round(v * 100)}%`, formatoLegenda: (v) => porcentagem(v),
    descricao: "Acurácia de treino e de teste por época",
  });

  desligaveis.push(perda, acuracia);
  assinar("epoca", (e) => {
    perda.cursor(e);
    acuracia.cursor(e);
  });
}

// ------------------------------------------------------------------ esquema

export function colunasDoModelo(config, base, camadas) {
  const nEntradas = base.forma_imagem ? base.forma_imagem[0] * base.forma_imagem[1] : base.atributos.length;
  const nClasses = base.classes.length;
  const entrada = { n: nEntradas, rotulo: nEntradas === 1 ? "entrada" : "entradas", nomes: base.atributos };
  const saidasPerceptron = nClasses === 2 ? 1 : nClasses;
  const nomesSaida = config.modelo === "perceptron" && nClasses === 2 ? [base.classes[1]] : base.classes;
  const saida = { n: config.modelo === "perceptron" ? saidasPerceptron : nClasses, rotulo: "saídas", nomes: nomesSaida };
  if (saida.n === 1) saida.rotulo = "saída";

  if (config.modelo === "mlp") {
    const ocultas = (camadas ?? config.camadas).map((n, i) => ({ n, rotulo: `na oculta ${i + 1}`, nomes: Array.from({ length: n }, (_, j) => `neurônio ${j + 1}`) }));
    return { colunas: [entrada, ...ocultas, saida] };
  }
  if (config.modelo === "cnn") {
    return { colunas: [{ ...entrada, rotulo: "pixels" }, saida], convolucao: { filtros: Number(config.filtros), kernel: Number(config.kernel) } };
  }
  return { colunas: [entrada, saida] };
}

function desenharEsquemaTreinado(alvo, r) {
  const desenho = colunasDoModelo(r.config, r.base);
  desenho.colunas.slice(1).forEach((coluna, i) => {
    const camada = r.camadas[r.config.modelo === "cnn" ? i + 1 : i];
    if (camada) coluna.nomes = camada.neuronios;
  });

  const esquema = criarEsquema(alvo.querySelector("#esquema-treino"), desenho, {
    aoEscolher: (foco) => definir("foco", foco),
    foco: estado.foco,
  });
  desligaveis.push(esquema);
  assinar("foco", (foco) => esquema.foco(foco));

  if (r.config.modelo === "perceptron") {
    assinar("epoca", (e) => esquema.pesos([r.perceptron.W[e]]));
  } else {
    esquema.pesos(r.camadas.map((c) => c.W_final));
  }
}

// ---------------------------------------------------------- neurônio em foco

function desenharNeuronio(alvo, r, irPara) {
  let grafico = null;
  let modo = "primeiros";
  let atualizar = null;

  async function mostrar({ camada, neuronio }) {
    const info = r.camadas[camada];
    const nomeNeuronio = info.neuronios[neuronio] ?? `neurônio ${neuronio + 1}`;
    alvo.setAttribute("aria-busy", "true");

    let dados;
    try {
      const chave = `${camada}:${neuronio}`;
      if (!cacheTrajetorias.has(chave)) cacheTrajetorias.set(chave, await trajetoria(r.id, camada, neuronio));
      dados = cacheTrajetorias.get(chave);
    } catch (erro) {
      alvo.innerHTML = `<p class="campo__aviso">${escapar(erro.message)}</p>`;
      return;
    } finally {
      alvo.removeAttribute("aria-busy");
    }

    const n = dados.pesos.length;
    const deltas = dados.pesos.map((serie) => Math.abs(serie.at(-1) - serie[0]));
    const ordem = modo === "maiores"
      ? [...deltas.keys()].sort((a, b) => deltas[b] - deltas[a])
      : [...deltas.keys()];
    const escolhidos = ordem.slice(0, MAX_SERIES);
    const naTabela = escolhidos.slice(0, MAX_COLUNAS_TABELA);
    const nomePeso = (i) => dados.nomes[i] ?? `entrada ${i + 1}`;

    const seletorCamada = r.camadas.length > 1
      ? `<label class="campo campo--compacto"><span class="campo__rotulo">Camada</span>
          <select class="entrada" data-seletor="camada">
            ${r.camadas.map((c, i) => `<option value="${i}" ${i === camada ? "selected" : ""}>${escapar(c.nome)}</option>`).join("")}
          </select></label>`
      : "";
    const seletorNeuronio = `<label class="campo campo--compacto"><span class="campo__rotulo">Neurônio</span>
        <select class="entrada" data-seletor="neuronio">
          ${info.neuronios.map((nome, i) => `<option value="${i}" ${i === neuronio ? "selected" : ""}>${escapar(nome)}</option>`).join("")}
        </select></label>`;

    alvo.innerHTML = `
      <div class="neuronio__cabeca">
        <div>
          <h3 class="neuronio__titulo">${escapar(info.nome)}: ${escapar(nomeNeuronio)}</h3>
          <p class="neuronio__nota">${inteiro(n)} pesos de entrada e um bias${n > MAX_SERIES ? `; no gráfico, ${MAX_SERIES} ${modo === "maiores" ? "dos que mais mudaram" : "primeiros"}` : ""}.</p>
        </div>
        <div class="neuronio__seletores">${seletorCamada}${seletorNeuronio}</div>
      </div>
      ${n > MAX_SERIES ? `
        <div class="alternador" role="radiogroup" aria-label="Quais pesos mostrar">
          <label><input type="radio" name="modo-pesos" value="primeiros" ${modo === "primeiros" ? "checked" : ""}> Primeiros pesos</label>
          <label><input type="radio" name="modo-pesos" value="maiores" ${modo === "maiores" ? "checked" : ""}> Os que mais mudaram</label>
        </div>` : ""}
      <figure class="figura figura--sem-borda">
        <figcaption class="sr-only">Trajetória do bias e dos pesos do neurônio ao longo das épocas</figcaption>
        <div class="figura__grafico" id="g-neuronio"></div>
        <ul class="legenda legenda--colunas" id="l-neuronio"></ul>
      </figure>
      <div class="tabela-rolagem" tabindex="0" role="region" aria-label="Bias e pesos em épocas selecionadas">
        <table class="tabela" id="t-neuronio"></table>
      </div>`;

    const series = [
      { nome: "bias", valores: dados.bias, cor: "var(--tinta)", tracejado: true, largura: 2 },
      ...escolhidos.map((i, k) => ({ nome: nomePeso(i), valores: dados.pesos[i], cor: SERIES[k % 10] })),
    ];
    grafico?.desligar();
    grafico = linhas(alvo.querySelector("#g-neuronio"), series, {
      altura: 260, legenda: alvo.querySelector("#l-neuronio"), aoEscolherEpoca: irPara, zero: true,
      formatoLegenda: (v) => comSinal(v, 3), descricao: `Trajetória do bias e de ${escolhidos.length} pesos de ${nomeNeuronio}`,
    });
    grafico.cursor(estado.epoca);

    const tabela = alvo.querySelector("#t-neuronio");
    const desenharTabela = (epocaRegua) => {
      const epocas = [...r.epocas_selecionadas];
      if (!epocas.includes(epocaRegua)) epocas.push(epocaRegua);
      epocas.sort((a, b) => a - b);
      const celula = (v) => `<td class="num ${classeDoSinal(v)}">${comSinal(v, 3)}</td>`;
      tabela.innerHTML = `
        <thead><tr>
          <th scope="col">Época</th>
          <th scope="col">bias</th>
          ${naTabela.map((i, k) => `<th scope="col" title="${escapar(nomePeso(i))}"><span class="tabela__serie" style="--cor:${SERIES[k % 10]}"></span><i class="mat">w</i><sub>${i + 1}</sub><span class="tabela__nome">${escapar(nomePeso(i))}</span></th>`).join("")}
        </tr></thead>
        <tbody>
          ${epocas.map((e) => `
            <tr class="${e === epocaRegua ? "tabela__linha--regua" : ""}" data-epoca="${e}">
              <th scope="row">${e}${e === epocaRegua ? '<span class="sr-only"> (régua)</span>' : ""}</th>
              ${celula(dados.bias[e])}
              ${naTabela.map((i) => celula(dados.pesos[i][e])).join("")}
            </tr>`).join("")}
        </tbody>
        <tfoot><tr>
          <th scope="row">Δ total</th>
          ${celula(dados.bias.at(-1) - dados.bias[0])}
          ${naTabela.map((i) => celula(dados.pesos[i].at(-1) - dados.pesos[i][0])).join("")}
        </tr></tfoot>`;
    };
    desenharTabela(estado.epoca);
    tabela.onclick = (evento) => {
      const linha = evento.target.closest("tr[data-epoca]");
      if (linha) irPara(Number(linha.dataset.epoca));
    };
    atualizar = (e) => {
      grafico.cursor(e);
      desenharTabela(e);
    };

    alvo.querySelectorAll("select[data-seletor]").forEach((s) => s.addEventListener("change", () => {
      const novaCamada = s.dataset.seletor === "camada" ? Number(s.value) : camada;
      const novoNeuronio = s.dataset.seletor === "camada" ? 0 : Number(s.value);
      definir("foco", { camada: novaCamada, neuronio: novoNeuronio });
      alvo.querySelector(`select[data-seletor="${s.dataset.seletor}"]`)?.focus();
    }));
    alvo.querySelectorAll('input[name="modo-pesos"]').forEach((radio) => radio.addEventListener("change", () => {
      modo = radio.value;
      mostrar(estado.foco).then(() => alvo.querySelector(`input[value="${modo}"]`)?.focus());
    }));
  }

  assinar("foco", (foco) => mostrar(foco));
  assinar("epoca", (e) => atualizar?.(e));
  desligaveis.push({ desligar: () => grafico?.desligar() });
  mostrar(estado.foco);
}

// ------------------------------------------------------------ camada inteira

function desenharCamadas(alvo, r, irPara) {
  const ehPerceptron = r.config.modelo === "perceptron";

  alvo.innerHTML = r.camadas.map((c, l) => {
    const pequena = c.W_inicial[0].length <= 10 && c.W_inicial.length <= 12;
    const paineis = ehPerceptron
      ? [["inicial", "Época 0"], ["regua", "Na régua"], ["final", "Final"], ["delta", "Δ total"]]
      : [["inicial", "Inicial"], ["final", "Final"], ["delta", "Δ total"]];
    return `
      <article class="camada-mapa" data-camada="${l}">
        <header class="camada-mapa__cabeca">
          <h3 class="camada-mapa__titulo">${escapar(c.nome)}</h3>
          <p class="camada-mapa__forma">${c.forma[0]} ${c.forma[0] === 1 ? "neurônio" : "neurônios"} × ${c.W_inicial[0].length} pesos</p>
        </header>
        <div class="mapas ${pequena ? "mapas--valores" : ""}" style="--paineis:${paineis.length}">
          ${paineis.map(([id, titulo]) => `
            <figure class="mapa-painel">
              <figcaption class="mapa-painel__titulo">${titulo}${id === "regua" ? ' <span class="mapa-painel__epoca" data-epoca-regua></span>' : ""}</figcaption>
              <div class="mapa-painel__corpo" data-mapa="${id}"></div>
            </figure>`).join("")}
        </div>
        <div class="escala-cor" aria-hidden="true">
          <span>${comSinal(-escalaDe(c), 2)}</span><span class="escala-cor__barra"></span><span>${comSinal(escalaDe(c), 2)}</span>
        </div>
        ${l === 0 && r.base.forma_imagem && r.config.modelo !== "cnn" ? `
        <figure class="figura figura--sem-borda ladrilhos-figura">
          <figcaption class="figura__titulo">Pesos de cada neurônio na forma da imagem
            <span class="figura__nota">${ehPerceptron ? "época 0 e época da régua" : "antes e depois do treino"}, ${r.base.forma_imagem.join("×")} pixels</span></figcaption>
          <div class="ladrilhos" data-ladrilhos></div>
        </figure>` : ""}
        <figure class="figura figura--sem-borda camada-mapa__norma">
          <figcaption class="figura__titulo">Norma da variação dos pesos por época <span class="figura__nota">‖<i class="mat">W</i><sub>e</sub> − <i class="mat">W</i><sub>e−1</sub>‖</span></figcaption>
          <div class="figura__grafico" data-norma></div>
        </figure>
      </article>`;
  }).join("");

  r.camadas.forEach((c, l) => {
    const artigo = alvo.querySelector(`[data-camada="${l}"]`);
    const escala = escalaDe(c);
    const delta = c.W_final.map((linha, i) => linha.map((v, j) => v - c.W_inicial[i][j]));
    const escalaDelta = Math.max(...delta.flat().map(Math.abs), 1e-12);
    const pequena = c.W_inicial[0].length <= 10 && c.W_inicial.length <= 12;
    const comBias = (W, b) => W.map((linha, i) => [b[i], ...linha]);
    const escolher = (i) => definir("foco", { camada: l, neuronio: i });
    const opcoes = {
      rotulosLinhas: c.neuronios,
      rotulosColunas: pequena ? ["b", ...c.W_inicial[0].map((_, j) => `w${j + 1}`)] : null,
      aoEscolherLinha: escolher,
      mostrarValores: pequena,
      selecionada: estado.foco.camada === l ? estado.foco.neuronio : null,
    };

    const mapas = {
      inicial: mapaDeCalor(artigo.querySelector('[data-mapa="inicial"]'), pequena ? comBias(c.W_inicial, c.b_inicial) : c.W_inicial, { ...opcoes, maximo: escala, rotulo: `${c.nome}: pesos iniciais` }),
      final: mapaDeCalor(artigo.querySelector('[data-mapa="final"]'), pequena ? comBias(c.W_final, c.b_final) : c.W_final, { ...opcoes, maximo: escala, rotulo: `${c.nome}: pesos finais` }),
      delta: mapaDeCalor(artigo.querySelector('[data-mapa="delta"]'), pequena ? comBias(delta, c.b_final.map((b, i) => b - c.b_inicial[i])) : delta, { ...opcoes, maximo: escalaDelta, rotulo: `${c.nome}: variação total dos pesos` }),
    };

    if (ehPerceptron) {
      const W = r.perceptron.W;
      const b = r.perceptron.b;
      const naRegua = mapaDeCalor(artigo.querySelector('[data-mapa="regua"]'), pequena ? comBias(W.at(-1), b.at(-1)) : W.at(-1), { ...opcoes, maximo: escala, rotulo: `${c.nome}: pesos na época da régua` });
      mapas.regua = naRegua;
      const rotulo = artigo.querySelector("[data-epoca-regua]");
      assinar("epoca", (e) => {
        naRegua.preencher(pequena ? comBias(W[e], b[e]) : W[e]);
        rotulo.textContent = `época ${e}`;
      });
    }

    if (pequena) {
      artigo.querySelectorAll(".mapa").forEach((m) => m.classList.add("mapa--com-bias"));
    }

    const ladrilhos = artigo.querySelector("[data-ladrilhos]");
    if (ladrilhos) desenharLadrilhos(ladrilhos, r, c, escala, escolher);

    assinar("foco", (foco) => {
      Object.values(mapas).forEach((m) => m.selecionar(foco.camada === l ? foco.neuronio : null));
    });

    const norma = barras(artigo.querySelector("[data-norma]"), c.norma_delta, {
      aoEscolherEpoca: irPara, descricao: `Norma da variação dos pesos de ${c.nome} a cada época`,
    });
    desligaveis.push(norma);
    assinar("epoca", (e) => norma.cursor(e));
  });
}

const MAX_LADRILHOS = 32;

function desenharLadrilhos(alvo, r, camada, escala, escolher) {
  const forma = r.base.forma_imagem;
  const W = r.perceptron?.W;
  const quantos = Math.min(camada.W_inicial.length, MAX_LADRILHOS);
  const depois = [];

  for (let i = 0; i < quantos; i++) {
    const nome = camada.neuronios[i];
    const item = document.createElement("button");
    item.type = "button";
    item.className = "ladrilhos__item";
    item.setAttribute("aria-label", `Inspecionar ${nome}`);
    item.addEventListener("click", () => escolher(i));

    const final = W ? W.at(-1)[i] : camada.W_final[i];
    const tileDepois = ladrilho(final, forma, escala, `${nome}, pesos ${W ? "na época da régua" : "finais"}`);
    depois.push(tileDepois);
    item.append(
      ladrilho(camada.W_inicial[i], forma, escala, `${nome}, pesos iniciais`),
      Object.assign(document.createElement("span"), { className: "ladrilhos__seta", textContent: "→", ariaHidden: "true" }),
      tileDepois,
      Object.assign(document.createElement("span"), { className: "ladrilhos__nome", textContent: nome }),
    );
    alvo.append(item);
  }

  if (camada.W_inicial.length > quantos) {
    const resto = document.createElement("p");
    resto.className = "ladrilhos__resto";
    resto.textContent = `Mais ${camada.W_inicial.length - quantos} neurônios nos mapas acima.`;
    alvo.append(resto);
  }

  const marcar = (foco) => {
    [...alvo.querySelectorAll(".ladrilhos__item")].forEach((item, i) =>
      item.setAttribute("aria-pressed", String(foco.camada === 0 && foco.neuronio === i)));
  };
  assinar("foco", marcar);
  marcar(estado.foco);

  if (W) {
    assinar("epoca", (e) => {
      depois.forEach((tile, i) => {
        [...tile.children].forEach((pixel, j) => (pixel.style.background = corDoPeso(W[e][i][j], escala)));
      });
    });
  }
}

function escalaDe(camada) {
  const todos = [...camada.W_inicial.flat(), ...camada.W_final.flat(), ...camada.b_inicial, ...camada.b_final];
  return Math.max(...todos.map(Math.abs), 1e-12);
}

// ------------------------------------------------------------ fronteira

function desenharFronteira(alvo, r) {
  const { atributos, classes } = r.base;
  const { W, b, pontos } = r.perceptron;

  // Par inicial: os dois atributos com mais peso no fim do treino, somando todos os neurônios.
  const peso = atributos.map((_, j) => W.at(-1).reduce((s, linha) => s + Math.abs(linha[j]), 0));
  const ordem = [...peso.keys()].sort((a, b2) => peso[b2] - peso[a]);
  let ix = ordem[0];
  let iy = ordem[1] ?? ordem[0];

  const opcoes = (selecionado) => atributos.map((nome, j) => `<option value="${j}" ${j === selecionado ? "selected" : ""}>${escapar(nome)}</option>`).join("");

  alvo.innerHTML = `
    <div class="fronteira__controles">
      <label class="campo campo--compacto"><span class="campo__rotulo">Eixo horizontal</span><select class="entrada" data-eixo="x">${opcoes(ix)}</select></label>
      <label class="campo campo--compacto"><span class="campo__rotulo">Eixo vertical</span><select class="entrada" data-eixo="y">${opcoes(iy)}</select></label>
    </div>
    <div class="fronteira__corpo">
      <figure class="figura figura--sem-borda fronteira__grafico">
        <figcaption class="sr-only">Pontos de treino e retas de decisão</figcaption>
        <div class="figura__grafico" id="g-fronteira"></div>
      </figure>
      <div class="fronteira__lado">
        <h3 class="fronteira__titulo">Classes</h3>
        <ul class="legenda legenda--vertical">${legendaDeClasses(classes)}</ul>
        <h3 class="fronteira__titulo">Retas do neurônio em foco</h3>
        <p class="fronteira__texto" id="fronteira-neuronio"></p>
        <ul class="legenda legenda--vertical">
          <li class="legenda__item"><span class="legenda__reta legenda__reta--atual"></span><span class="legenda__nome">na época da régua</span></li>
          <li class="legenda__item"><span class="legenda__reta"></span><span class="legenda__nome">épocas 0, 1, 5 e a última, da mais clara à mais escura</span></li>
        </ul>
        <p class="fronteira__texto">O fundo pinta a classe que a rede prevê em cada ponto do plano na época da régua.</p>
      </div>
    </div>`;

  let grafico = null;
  const total = W.length - 1;
  const fixas = [...new Set([0, 1, 5, total].filter((e) => e <= total))];

  function montar() {
    grafico?.desligar();
    const neuronio = Math.min(estado.foco.neuronio, W[0].length - 1);
    const nomeNeuronio = r.camadas[0].neuronios[neuronio];
    alvo.querySelector("#fronteira-neuronio").textContent = W[0].length === 1
      ? `Um único neurônio de saída: acima da reta, a rede diz “${nomeNeuronio}”.`
      : `“${nomeNeuronio}” contra as demais. Escolha outro neurônio no esquema ou nos mapas.`;

    const regioes = (e, x, y) => {
      const z = W[e].map((linha, k) => linha[ix] * x + linha[iy] * y + b[e][k]);
      if (z.length === 1) return z[0] >= 0 ? 1 : 0;
      let melhor = 0;
      for (let k = 1; k < z.length; k++) if (z[k] > z[melhor]) melhor = k;
      return melhor;
    };
    const reta = (e) => [W[e][neuronio][ix], W[e][neuronio][iy], b[e][neuronio]];

    grafico = dispersao(alvo.querySelector("#g-fronteira"), {
      pontos: pontos.X.map((linha, i) => [linha[ix], linha[iy], pontos.y[i]]),
      classes,
      regioes,
      retas: { fixas: fixas.map((e) => ({ epoca: e, w: reta(e) })), naEpoca: reta },
      rotuloX: atributos[ix],
      rotuloY: atributos[iy],
    });
    grafico.cursor(estado.epoca);
  }

  alvo.querySelectorAll("select[data-eixo]").forEach((s) => s.addEventListener("change", () => {
    if (s.dataset.eixo === "x") ix = Number(s.value);
    else iy = Number(s.value);
    montar();
  }));

  assinar("epoca", (e) => grafico?.cursor(e));
  assinar("foco", () => montar());
  desligaveis.push({ desligar: () => grafico?.desligar() });
  montar();
}

// --------------------------------------------------------------- filtros

function desenharFiltros(alvo, r) {
  const { filtros, kernel, amostra, forma_mapa: formaMapa } = r.cnn;
  const forma = [kernel, kernel];
  const achatar = (f) => f.flat();
  const total = filtros.length - 1;
  const escala = Math.max(...filtros[0].flat(2).map(Math.abs), ...filtros[total].flat(2).map(Math.abs), 1e-12);
  const deltas = filtros[0].map((f, j) => achatar(f).map((v, i) => achatar(filtros[total][j])[i] - v));
  const escalaDelta = Math.max(...deltas.flat().map(Math.abs), 1e-12);
  const { classes } = r.base;

  alvo.innerHTML = `
    <div class="secao__cabeca">
      <h2 class="secao__titulo" id="t-filtros">Filtros da convolução</h2>
      <p class="secao__texto">Cada filtro ${kernel}×${kernel} desliza pela imagem e responde forte onde o desenho parece com ele. Âmbar soma o pixel, azul subtrai.</p>
    </div>
    <div class="filtros">
      <div class="filtros__grade" role="list"></div>
      <div class="escala-cor" aria-hidden="true">
        <span>${comSinal(-escala, 2)}</span><span class="escala-cor__barra"></span><span>${comSinal(escala, 2)}</span>
      </div>
    </div>
    <figure class="figura amostra">
      <figcaption class="figura__titulo">Um dígito do teste passando pelos filtros
        <span class="figura__nota">classe real ${escapar(classes[amostra.classe])}, prevista ${escapar(classes[amostra.prevista])}; mapas ${formaMapa.join("×")} depois da ativação</span></figcaption>
      <div class="amostra__corpo">
        <div class="amostra__entrada"></div>
        <div class="amostra__mapas">
          <p class="amostra__rotulo">Antes do treino</p>
          <div class="amostra__linha" data-mapas="iniciais"></div>
          <p class="amostra__rotulo">Depois do treino</p>
          <div class="amostra__linha" data-mapas="finais"></div>
        </div>
      </div>
    </figure>`;

  const grade = alvo.querySelector(".filtros__grade");
  const naRegua = [];
  filtros[0].forEach((inicial, j) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "filtro";
    item.setAttribute("role", "listitem");
    item.setAttribute("aria-label", `Inspecionar o filtro ${j + 1}`);
    item.addEventListener("click", () => definir("foco", { camada: 0, neuronio: j }));

    const quadro = (titulo, tile) => {
      const coluna = document.createElement("span");
      coluna.className = "filtro__quadro";
      const legenda = document.createElement("span");
      legenda.className = "filtro__legenda";
      legenda.textContent = titulo;
      coluna.append(tile, legenda);
      return coluna;
    };
    const atual = ladrilho(achatar(filtros[total][j]), forma, escala, `Filtro ${j + 1} na época da régua`);
    naRegua.push(atual);
    const nome = document.createElement("span");
    nome.className = "filtro__nome";
    nome.textContent = `Filtro ${j + 1}`;
    item.append(
      nome,
      quadro("época 0", ladrilho(achatar(inicial), forma, escala, `Filtro ${j + 1} inicial`)),
      quadro("na régua", atual),
      quadro("Δ total", ladrilho(deltas[j], forma, escalaDelta, `Variação do filtro ${j + 1}`)),
    );
    grade.append(item);
  });

  assinar("epoca", (e) => {
    naRegua.forEach((tile, j) => {
      const valores = achatar(filtros[e][j]);
      [...tile.children].forEach((pixel, i) => (pixel.style.background = corDoPeso(valores[i], escala)));
    });
  });
  const marcar = (foco) => [...grade.children].forEach((item, j) =>
    item.setAttribute("aria-pressed", String(foco.camada === 0 && foco.neuronio === j)));
  assinar("foco", marcar);
  marcar(estado.foco);

  alvo.querySelector(".amostra__entrada").append(imagemCinza(amostra.imagem.flat(), r.base.forma_imagem, "Imagem de entrada"));
  for (const momento of ["iniciais", "finais"]) {
    const linha = alvo.querySelector(`[data-mapas="${momento}"]`);
    amostra[`mapas_${momento}`].forEach((mapa, j) => {
      linha.append(imagemCinza(mapa.flat(), formaMapa, `Mapa do filtro ${j + 1}, ${momento === "iniciais" ? "antes" : "depois"} do treino`));
    });
  }
}

// ---------------------------------------------------------- conta manual

function desenharConta(alvo, r) {
  const t = r.perceptron.primeira_atualizacao;
  const { atributos, classes } = r.base;
  const ativacao = r.config.ativacao;
  const eta = r.config.taxa;
  const casas = 6;

  function montar() {
    const k = Math.min(estado.foco.neuronio, t.z.length - 1);
    const w = t.W_antes[k];
    const nomeNeuronio = r.camadas[0].neuronios[k];
    const termos = w.map((wi, i) => wi * t.x[i]);
    const temDerivada = t.derivada != null;
    const sinal = temDerivada ? t.erro[k] * t.derivada[k] : t.erro[k];
    const formula = {
      degrau: "<i class=\"mat\">y</i> = 1 se <i class=\"mat\">z</i> ≥ 0, senão 0",
      sigmoide: "<i class=\"mat\">y</i> = 1 / (1 + <i class=\"mat\">e</i><sup>−<i>z</i></sup>)",
      tanh: "<i class=\"mat\">y</i> = tanh(<i class=\"mat\">z</i>)",
    }[ativacao];
    const regra = temDerivada
      ? "Δ<i class=\"mat\">w<sub>i</sub></i> = <i class=\"mat\">η</i> · (<i class=\"mat\">t</i> − <i class=\"mat\">y</i>) · <i class=\"mat\">f</i>′(<i class=\"mat\">z</i>) · <i class=\"mat\">x<sub>i</sub></i>"
      : "Δ<i class=\"mat\">w<sub>i</sub></i> = <i class=\"mat\">η</i> · (<i class=\"mat\">t</i> − <i class=\"mat\">y</i>) · <i class=\"mat\">x<sub>i</sub></i>";
    const fator = eta * sinal;

    alvo.innerHTML = `
      <div class="conta">
        <ol class="conta__passos">
          <li class="conta__passo">
            <span class="conta__rotulo">Amostra sorteada</span>
            <span class="conta__valor">classe real “${escapar(classes[t.classe])}”; neurônio “${escapar(nomeNeuronio)}”</span>
          </li>
          <li class="conta__passo">
            <span class="conta__rotulo">Entrada líquida</span>
            <span class="conta__expressao"><i class="mat">z</i> = Σ <i class="mat">w<sub>i</sub> x<sub>i</sub></i> + <i class="mat">b</i> = ${termos.length <= 6 ? termos.map((v) => `(${comSinal(v, 4)})`).join(" + ") + ` + (${comSinal(t.b_antes[k], 4)})` : `${termos.length} termos + (${comSinal(t.b_antes[k], 4)})`}</span>
            <span class="conta__resultado">${comSinal(t.z[k], casas)}</span>
          </li>
          <li class="conta__passo">
            <span class="conta__rotulo">Saída</span>
            <span class="conta__expressao">${formula}</span>
            <span class="conta__resultado">${comSinal(t.saida[k], casas)}</span>
          </li>
          <li class="conta__passo">
            <span class="conta__rotulo">Alvo</span>
            <span class="conta__expressao"><i class="mat">t</i> = ${t.alvo[k] === r.perceptron.alvos[1] ? "é a classe do neurônio" : "não é a classe do neurônio"}</span>
            <span class="conta__resultado">${decimal(t.alvo[k], 0)}</span>
          </li>
          <li class="conta__passo">
            <span class="conta__rotulo">Erro</span>
            <span class="conta__expressao"><i class="mat">t</i> − <i class="mat">y</i></span>
            <span class="conta__resultado">${comSinal(t.erro[k], casas)}</span>
          </li>
          ${temDerivada ? `
          <li class="conta__passo">
            <span class="conta__rotulo">Derivada</span>
            <span class="conta__expressao"><i class="mat">f</i>′(<i class="mat">z</i>) ${ativacao === "sigmoide" ? "= <i class=\"mat\">y</i>(1 − <i class=\"mat\">y</i>)" : "= 1 − <i class=\"mat\">y</i>²"}</span>
            <span class="conta__resultado">${comSinal(t.derivada[k], casas)}</span>
          </li>` : ""}
          <li class="conta__passo">
            <span class="conta__rotulo">Regra</span>
            <span class="conta__expressao">${regra}, com <i class="mat">η</i> = ${decimal(eta, 4)}</span>
            <span class="conta__resultado">fator ${comSinal(fator, casas)}</span>
          </li>
        </ol>
        <div class="tabela-rolagem" tabindex="0" role="region" aria-label="Ajuste de cada peso na primeira atualização">
          <table class="tabela tabela--conta">
            <thead><tr>
              <th scope="col">Parâmetro</th>
              <th scope="col"><i class="mat">x<sub>i</sub></i> (padronizado)</th>
              <th scope="col">Antes</th>
              <th scope="col">Δ = fator · <i class="mat">x<sub>i</sub></i></th>
              <th scope="col">Depois</th>
            </tr></thead>
            <tbody>
              ${w.map((wi, i) => `
                <tr>
                  <th scope="row"><i class="mat">w</i><sub>${i + 1}</sub> <span class="tabela__nome">${escapar(atributos[i] ?? "")}</span></th>
                  <td class="num">${comSinal(t.x[i], casas)}</td>
                  <td class="num ${classeDoSinal(wi)}">${comSinal(wi, casas)}</td>
                  <td class="num ${classeDoSinal(t.delta_W[k][i])}">${comSinal(t.delta_W[k][i], casas)}</td>
                  <td class="num ${classeDoSinal(t.W_depois[k][i])}">${comSinal(t.W_depois[k][i], casas)}</td>
                </tr>`).join("")}
            </tbody>
            <tfoot><tr>
              <th scope="row"><i class="mat">b</i> <span class="tabela__nome">bias, Δ = fator</span></th>
              <td class="num">1</td>
              <td class="num ${classeDoSinal(t.b_antes[k])}">${comSinal(t.b_antes[k], casas)}</td>
              <td class="num ${classeDoSinal(t.delta_b[k])}">${comSinal(t.delta_b[k], casas)}</td>
              <td class="num ${classeDoSinal(t.b_depois[k])}">${comSinal(t.b_depois[k], casas)}</td>
            </tr></tfoot>
          </table>
        </div>
      </div>`;
  }

  assinar("foco", montar);
  montar();
}

// ------------------------------------------------------------ confusão

function desenharConfusao(alvo, r) {
  const matriz = r.confusao;
  const classes = r.base.classes;
  const maximo = Math.max(...matriz.flat(), 1);
  const acertos = matriz.reduce((s, linha, i) => s + linha[i], 0);
  const total = matriz.flat().reduce((s, v) => s + v, 0);

  alvo.innerHTML = `
    <div class="tabela-rolagem" tabindex="0" role="region" aria-label="Matriz de confusão">
      <table class="confusao">
        <caption class="confusao__legenda">${inteiro(acertos)} acertos em ${inteiro(total)} amostras de teste</caption>
        <thead>
          <tr><td></td><th scope="colgroup" colspan="${classes.length}" class="confusao__eixo">previsto</th></tr>
          <tr><th scope="col" class="confusao__eixo confusao__eixo--real">real</th>${classes.map((c) => `<th scope="col">${escapar(c)}</th>`).join("")}</tr>
        </thead>
        <tbody>
          ${matriz.map((linha, i) => `
            <tr>
              <th scope="row">${escapar(classes[i])}</th>
              ${linha.map((v, j) => {
                const p = (v / maximo) * 100;
                const cor = i === j ? "var(--tinta)" : "var(--agulha)";
                const escura = p > 55;
                return `<td class="confusao__celula ${i === j ? "confusao__celula--acerto" : ""} ${escura ? "confusao__celula--escura" : ""} ${v === 0 ? "confusao__celula--zero" : ""}"
                  style="background:color-mix(in oklab, ${cor} ${(v === 0 ? 0 : 8 + p * 0.82).toFixed(1)}%, var(--folha))">${v}</td>`;
              }).join("")}
            </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

