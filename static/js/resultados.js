// Área de resultados: tudo o que depende de um treino concluído.

import { trajetoria } from "./api.js";
import { criarEsquema, legendaDoEsquema } from "./esquema.js";
import { assinar, definir, definirNoQuadro, estado, limparOuvintes } from "./estado.js";
import { classeDoSinal, comSinal, compacto, decimal, escapar, inteiro, listaPt, maiorModulo, plural, porcentagem, segundos, taxa } from "./formato.js";
import { SERIES, barras, corDoPeso, dispersao, imagemCinza, ladrilho, legendaDeClasses, linhas, mapaDeCalor } from "./graficos.js";
import { criarRegua } from "./regua.js";
import { desenharTeste } from "./testar.js";

const MAX_SERIES = 8;
const MAX_COLUNAS_TABELA = 6;
const NOMES_ATIVACAO = { degrau: "degrau", sigmoide: "sigmoide", tanh: "tanh", relu: "ReLU", leaky_relu: "Leaky ReLU" };

let desligaveis = [];
let cacheTrajetorias = new Map();

export function desenharResultado(alvo, resultado, catalogo, anterior = null) {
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
    ${resumo(resultado, catalogo, anterior)}
    <div class="regua-fixa">
      <div id="regua"></div>
      ${sumario(resultado)}
    </div>

    <section class="secao" id="secao-curvas" aria-labelledby="t-curvas">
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

    <section class="secao" id="secao-pesos" aria-labelledby="t-pesos">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-pesos">Ajuste dos pesos e do bias</h2>
        <p class="secao__texto">Escolha um neurônio no esquema ou nos mapas. A trajetória e a tabela seguem a régua.</p>
      </div>
      <div class="inspecao">
        <figure class="figura figura--esquema">
          <figcaption class="figura__titulo">Rede ${ehPerceptron ? "na época da régua" : "ao fim do treino"}</figcaption>
          <div class="esquema" id="esquema-treino"></div>
          ${resultado.config.modelo === "cnn" ? `<p class="esquema__legenda">Os feixes tracejados passam pela pilha de filtros; clique nela para ver um filtro, ou numa saída para ver seus pesos.</p>` : `<p class="esquema__legenda">${legendaDoEsquema()}</p>`}
        </figure>
        <div class="neuronio" id="neuronio"></div>
      </div>
    </section>

    <section class="secao" id="secao-camadas" aria-labelledby="t-camadas">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-camadas">Camada inteira</h2>
        <p class="secao__texto">Cada linha é um neurônio e cada coluna, um peso de entrada. Azul é negativo, âmbar é positivo, e a intensidade acompanha o módulo.</p>
      </div>
      <div class="camadas-mapa" id="camadas-mapa"></div>
    </section>

    ${ehPerceptron ? `
    <section class="secao" id="secao-fronteira" aria-labelledby="t-fronteira">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-fronteira">Fronteira de decisão</h2>
        <p class="secao__texto">${resultado.base.tipo === "imagem"
          ? "Os demais pixels ficam em 0, o fundo da imagem; cada pixel vai de 0 a 1."
          : "Os demais atributos ficam na média do treino, que é zero depois da padronização."}</p>
      </div>
      <div class="fronteira" id="fronteira"></div>
    </section>` : ""}

    ${resultado.cnn ? `<section class="secao" aria-labelledby="t-filtros" id="secao-filtros"></section>` : ""}

    ${ehPerceptron ? `
    <section class="secao" id="secao-conta" aria-labelledby="t-conta">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-conta">Primeira atualização, conta por conta</h2>
        <p class="secao__texto">${temConta
          ? "O primeiro ajuste do treino, feito com uma única amostra. Dá para refazer na calculadora e conferir."
          : "Treine com lote 1 para ver o primeiro ajuste aberto em contas: com lotes maiores, o ajuste é a média de várias amostras."}</p>
      </div>
      <div id="conta"></div>
    </section>` : ""}

    <section class="secao" id="secao-confusao" aria-labelledby="t-confusao">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-confusao">Matriz de confusão do teste</h2>
        <p class="secao__texto">Linhas são a classe real; colunas, a classe prevista. A diagonal são os acertos.</p>
      </div>
      <div id="confusao"></div>
    </section>

    <section class="secao" id="secao-testar" aria-labelledby="t-testar">
      <div class="secao__cabeca">
        <h2 class="secao__titulo" id="t-testar">Testar um exemplo novo</h2>
        <p class="secao__texto">${resultado.base.tipo === "imagem"
          ? "Desenhe um dígito ou parta de uma imagem do teste. O modelo responde com os pesos do fim do treino."
          : "Digite os valores de uma amostra, na unidade da base, ou parta de um exemplo do teste. O modelo aplica a mesma padronização do treino e responde com os pesos finais."}</p>
      </div>
      <div id="testar"></div>
    </section>`;

  const regua = criarRegua(alvo.querySelector("#regua"), resultado.curvas, {
    aoMudar: (epoca) => definirNoQuadro("epoca", epoca),
  });
  desligaveis.push(regua);
  const irPara = (epoca) => regua.irPara(epoca);

  desenharCurvas(alvo, resultado, irPara, anterior);
  desenharEsquemaTreinado(alvo, resultado);
  desenharNeuronio(alvo.querySelector("#neuronio"), resultado, irPara);
  desenharCamadas(alvo.querySelector("#camadas-mapa"), resultado, irPara);
  if (ehPerceptron) desenharFronteira(alvo.querySelector("#fronteira"), resultado);
  if (temConta) desenharConta(alvo.querySelector("#conta"), resultado);
  if (resultado.cnn) desenharFiltros(alvo.querySelector("#secao-filtros"), resultado);
  desenharConfusao(alvo.querySelector("#confusao"), resultado);
  desligaveis.push(desenharTeste(alvo.querySelector("#testar"), resultado));
  acompanharSumario(alvo);

  const epocaFinal = estado.epoca;
  estado.epoca = -1;
  definir("epoca", epocaFinal);
  anunciarChegada(alvo, regua);
}

let timerChegada = null;

function anunciarChegada(alvo, regua) {
  clearTimeout(timerChegada);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  [...alvo.children].forEach((filho, i) => filho.style.setProperty("--ordem", Math.min(i, 6)));
  alvo.classList.remove("relatorio--chegando");
  void alvo.offsetWidth; // reinicia as animações quando um treino substitui outro
  alvo.classList.add("relatorio--chegando");
  // Espera os gráficos medirem a largura antes de mover a agulha.
  requestAnimationFrame(() => requestAnimationFrame(() => regua.varrer()));
  timerChegada = setTimeout(() => alvo.classList.remove("relatorio--chegando"), 1800);
}

// ------------------------------------------------------------------- resumo

function resumo(r, catalogo, anterior) {
  const { config, base, metricas, camadas } = r;
  const modelo = catalogo.modelos[config.modelo].nome;
  const acertosTreino = Math.round(metricas.acuracia_treino * base.treino);
  const acertosTeste = Math.round(metricas.acuracia_teste * base.teste);

  const arquitetura = config.modelo === "mlp"
    ? `, ocultas ${listaPt(config.camadas)}`
    : config.modelo === "cnn" ? `, ${plural(config.filtros, "filtro", "filtros")} ${config.kernel}×${config.kernel}` : "";
  const parametros = camadas.reduce((s, c) => s + c.forma.reduce((a, b) => a * b, 1) + c.forma[0], 0);

  return `
    <header class="resumo">
      <div class="resumo__titulo">
        <h1 class="resumo__nome">${escapar(modelo)} <span class="resumo__em">em</span> ${escapar(base.nome)}</h1>
        <p class="resumo__config">
          ${NOMES_ATIVACAO[config.ativacao]}${arquitetura}, <i class="mat">η</i> = ${taxa(config.taxa)},
          ${plural(config.epocas, "época", "épocas")}, lote ${config.lote}, ${Math.round(config.teste * 100)}% para teste, semente ${config.semente}.
          ${inteiro(parametros)} parâmetros treinados em ${segundos(metricas.duracao_s)}.
        </p>
      </div>
      <dl class="medidores">
        <div class="medidor">
          <dt class="medidor__nome">Acurácia de treino</dt>
          <dd class="medidor__valor">${porcentagem(metricas.acuracia_treino)}</dd>
          <dd class="medidor__nota">${inteiro(acertosTreino)} de ${inteiro(base.treino)} amostras</dd>
          ${comparacao(anterior, (m) => m.acuracia_treino, metricas, "pp")}
          <dd class="medidor__instrumento" aria-hidden="true">${mostrador(metricas.acuracia_treino)}</dd>
        </div>
        <div class="medidor medidor--destaque">
          <dt class="medidor__nome">Acurácia de teste</dt>
          <dd class="medidor__valor">${porcentagem(metricas.acuracia_teste)}</dd>
          <dd class="medidor__nota">${inteiro(acertosTeste)} de ${inteiro(base.teste)} amostras</dd>
          ${comparacao(anterior, (m) => m.acuracia_teste, metricas, "pp")}
          <dd class="medidor__instrumento" aria-hidden="true">${mostrador(metricas.acuracia_teste)}</dd>
        </div>
        <div class="medidor">
          <dt class="medidor__nome">Perda final</dt>
          <dd class="medidor__valor">${decimal(metricas.perda_final, 4)}</dd>
          <dd class="medidor__nota">${escapar(metricas.nome_perda)}, treino</dd>
          ${anterior?.metricas.nome_perda === metricas.nome_perda ? comparacao(anterior, (m) => m.perda_final, metricas, "perda") : ""}
          <dd class="medidor__instrumento" aria-hidden="true">${miniCurva(r.curvas.perda_treino)}</dd>
        </div>
      </dl>
      ${anterior ? `<p class="resumo__comparacao">Comparado ao treino anterior nesta base: ${escapar(diferencas(anterior.config, config, catalogo))}. A curva anterior aparece clara nos gráficos.</p>` : ""}
    </header>`;
}

// Mostrador semicircular de 0 a 100%, da mesma família da abertura.
function mostrador(fracao) {
  const cx = 32;
  const cy = 34;
  const ponto = (t, r) => {
    const a = Math.PI * (1 + t);
    return [(cx + r * Math.cos(a)).toFixed(2), (cy + r * Math.sin(a)).toFixed(2)];
  };
  let tiques = "";
  for (let i = 0; i <= 10; i++) {
    const [x0, y0] = ponto(i / 10, i % 5 === 0 ? 20 : 23);
    const [x1, y1] = ponto(i / 10, 27);
    tiques += `M${x0},${y0}L${x1},${y1}`;
  }
  const [ax, ay] = ponto(Math.min(Math.max(fracao, 0.001), 0.999), 27);
  return `
    <svg class="mostrador" viewBox="0 0 64 40">
      <path class="mostrador__tiques" d="${tiques}"/>
      <path class="mostrador__valor" d="M${cx - 27},${cy} A27,27 0 0 1 ${ax},${ay}"/>
      <line class="mostrador__agulha" x1="${cx}" y1="${cy}" x2="${cx - 24}" y2="${cy}" style="--giro:${(fracao * 180).toFixed(2)}deg"/>
      <circle class="mostrador__eixo" cx="${cx}" cy="${cy}" r="2.6"/>
    </svg>`;
}

// A própria curva de perda, em miniatura, terminando num ponto.
function miniCurva(valores) {
  const finitos = valores.filter(Number.isFinite);
  const max = Math.max(...finitos);
  const min = Math.min(...finitos);
  const x = (i) => 3 + (i / Math.max(1, valores.length - 1)) * 58;
  const y = (v) => 6 + (1 - (v - min) / (max - min || 1)) * 28;
  const d = valores.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return `
    <svg class="mostrador" viewBox="0 0 64 40">
      <path class="mostrador__curva" d="${d}" pathLength="1"/>
      <circle class="mostrador__fim" cx="${x(valores.length - 1).toFixed(1)}" cy="${y(valores.at(-1)).toFixed(1)}" r="2.6"/>
    </svg>`;
}

function sumario(r) {
  const itens = [
    ["curvas", "Curvas"],
    ["pesos", "Pesos e bias"],
    ["camadas", "Camada inteira"],
    r.config.modelo === "perceptron" && ["fronteira", "Fronteira"],
    r.cnn && ["filtros", "Filtros"],
    r.config.modelo === "perceptron" && ["conta", "Primeira atualização"],
    ["confusao", "Confusão"],
    ["testar", "Testar"],
  ].filter(Boolean);
  return `<nav class="sumario" aria-label="Seções do resultado">${itens
    .map(([id, nome]) => `<a class="sumario__item" href="#secao-${id}">${nome}</a>`).join("")}</nav>`;
}

// Destaca no sumário a última seção cujo topo já passou por baixo da régua.
function acompanharSumario(alvo) {
  const links = [...alvo.querySelectorAll(".sumario__item")];
  const secoes = links.map((a) => alvo.querySelector(a.getAttribute("href"))).filter(Boolean);
  const regua = alvo.querySelector(".regua-fixa");
  let quadro = null;

  function marcar() {
    quadro = null;
    const limite = regua.getBoundingClientRect().bottom + 40;
    let atual = null;
    for (const secao of secoes) {
      if (secao.getBoundingClientRect().top <= limite) atual = secao;
    }
    // No fim da página a última seção não alcança a régua; ela é a atual.
    const pagina = document.scrollingElement;
    if (pagina.scrollTop + window.innerHeight >= pagina.scrollHeight - 4) atual = secoes.at(-1);
    links.forEach((a) => {
      const ativo = atual && a.getAttribute("href") === `#${atual.id}`;
      a.classList.toggle("sumario__item--atual", Boolean(ativo));
      if (ativo) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  }
  const aoRolar = () => {
    quadro ??= requestAnimationFrame(marcar);
  };
  window.addEventListener("scroll", aoRolar, { passive: true });

  // A régua muda de altura conforme a largura; as âncoras precisam saber disso,
  // e o destaque é refeito quando o conteúdo acima cresce sem rolagem.
  const medirRegua = () => document.documentElement.style.setProperty("--altura-regua", `${Math.round(regua.offsetHeight)}px`);
  medirRegua();
  let quadroMedida = null;
  const medidor = new ResizeObserver(() => {
    quadroMedida ??= requestAnimationFrame(() => {
      quadroMedida = null;
      medirRegua();
      aoRolar();
    });
  });
  medidor.observe(regua);
  medidor.observe(alvo);
  desligaveis.push({
    desligar: () => {
      window.removeEventListener("scroll", aoRolar);
      medidor.disconnect();
      if (quadroMedida != null) cancelAnimationFrame(quadroMedida);
    },
  });
  marcar();
}
// ------------------------------------------------------------------- curvas

// Quanto o medidor mudou em relação ao treino anterior na mesma base.
function comparacao(anterior, valor, metricas, unidade) {
  if (!anterior) return "";
  const diferenca = valor(metricas) - valor(anterior.metricas);
  const texto = unidade === "pp" ? `${comSinal(diferenca * 100, 1)} pp` : comSinal(diferenca, 4);
  return `<dd class="medidor__comparacao">${texto} <span>vs. anterior</span></dd>`;
}

// O que mudou na configuração, em palavras: "η 0,1 → 0,01, Tanh → ReLU".
function diferencas(antes, agora, catalogo) {
  const rotulos = {
    modelo: (v) => catalogo.modelos[v]?.nome ?? v,
    ativacao: (v) => NOMES_ATIVACAO[v] ?? v,
    taxa: (v) => `η ${taxa(v)}`,
    epocas: (v) => plural(v, "época", "épocas"),
    lote: (v) => `lote ${v}`,
    teste: (v) => `${Math.round(v * 100)}% de teste`,
    semente: (v) => `semente ${v}`,
    camadas: (v) => (v ? `ocultas ${listaPt(v)}` : "sem ocultas"),
    filtros: (v) => (v ? plural(v, "filtro", "filtros") : "sem filtros"),
    kernel: (v) => (v ? `kernel ${v}×${v}` : "sem kernel"),
  };
  const mudancas = Object.entries(rotulos)
    .filter(([chave]) => JSON.stringify(antes[chave]) !== JSON.stringify(agora[chave]))
    .map(([chave, rotulo]) => `${rotulo(antes[chave])} → ${rotulo(agora[chave])}`);
  return mudancas.length ? mudancas.join("; ") : "mesma configuração";
}

function desenharCurvas(alvo, r, irPara, anterior) {
  const { curvas } = r;
  // A curva de teste do treino anterior entra clara, para comparar sem competir.
  // Cortada nas épocas do treino atual: o eixo X segue a régua, igual nos dois gráficos.
  const fantasma = (valores) => anterior
    ? [{ nome: "teste, treino anterior", valores: valores.slice(0, curvas.perda_teste.length), cor: "var(--tinta-3)", tracejado: true, largura: 1.2 }]
    : [];
  const mesmaPerda = anterior?.metricas.nome_perda === r.metricas.nome_perda;
  const perda = linhas(alvo.querySelector("#g-perda"), [
    { nome: "treino", valores: curvas.perda_treino, cor: "var(--tinta)" },
    { nome: "teste", valores: curvas.perda_teste, cor: "var(--serie-2)", tracejado: true },
    ...(mesmaPerda ? fantasma(anterior.curvas.perda_teste) : []),
  ], { faixa: [0, 1], legenda: alvo.querySelector("#l-perda"), aoEscolherEpoca: irPara, descricao: "Perda de treino e de teste por época", formatoLegenda: (v) => decimal(v, 4) });

  const acuracia = linhas(alvo.querySelector("#g-acuracia"), [
    { nome: "treino", valores: curvas.acuracia_treino, cor: "var(--tinta)" },
    { nome: "teste", valores: curvas.acuracia_teste, cor: "var(--serie-2)", tracejado: true },
    ...(anterior ? fantasma(anterior.curvas.acuracia_teste) : []),
  ], {
    faixa: [0, 1], legenda: alvo.querySelector("#l-acuracia"), aoEscolherEpoca: irPara,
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
  let seletorComFoco = null; // o seletor usado pelo teclado volta a ter foco depois que o neurônio chega

  // Só a resposta do pedido mais recente desenha: clicar rápido em A e depois em B
  // não pode deixar a resposta atrasada de A por cima de B.
  let pedido = 0;
  let vivo = true;
  desligaveis.push({ desligar: () => (vivo = false) });

  async function mostrar({ camada, neuronio }) {
    const info = r.camadas[camada];
    const nomeNeuronio = info.neuronios[neuronio] ?? `neurônio ${neuronio + 1}`;
    const meuPedido = ++pedido;
    alvo.setAttribute("aria-busy", "true");

    let dados;
    try {
      const chave = `${r.id}:${camada}:${neuronio}`;
      if (!cacheTrajetorias.has(chave)) cacheTrajetorias.set(chave, await trajetoria(r.id, camada, neuronio));
      dados = cacheTrajetorias.get(chave);
    } catch (erro) {
      if (vivo && meuPedido === pedido) alvo.innerHTML = `<p class="campo__aviso">${escapar(erro.message)}</p>`;
      return;
    } finally {
      if (meuPedido === pedido) alvo.removeAttribute("aria-busy");
    }
    if (!vivo || meuPedido !== pedido) return;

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
      </div>
      ${rankingDeDelta(dados, nomePeso)}`;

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
      seletorComFoco = s.dataset.seletor;
      definir("foco", { camada: novaCamada, neuronio: novoNeuronio });
    }));
    alvo.querySelectorAll('input[name="modo-pesos"]').forEach((radio) => radio.addEventListener("change", () => {
      modo = radio.value;
      mostrar(estado.foco).then(() => alvo.querySelector(`input[value="${modo}"]`)?.focus());
    }));
    // O HTML acabou de ser refeito: sem isto o foco cairia no body.
    if (seletorComFoco) {
      alvo.querySelector(`select[data-seletor="${seletorComFoco}"]`)?.focus();
      seletorComFoco = null;
    }
  }

  assinar("foco", (foco) => mostrar(foco));
  assinar("epoca", (e) => atualizar?.(e));
  desligaveis.push({ desligar: () => grafico?.desligar() });
  mostrar(estado.foco);
}

// O quanto cada peso mudou do início ao fim, do maior |Δ| para o menor.
const MAX_RANKING = 16;

function rankingDeDelta(dados, nomePeso) {
  const deltas = dados.pesos.map((serie, i) => ({ i, nome: nomePeso(i), delta: serie.at(-1) - serie[0] }));
  deltas.push({ i: -1, nome: "bias", delta: dados.bias.at(-1) - dados.bias[0] });
  deltas.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const mostrados = deltas.slice(0, MAX_RANKING);
  const maximo = Math.max(...mostrados.map((d) => Math.abs(d.delta)), 1e-12);

  return `
    <figure class="ranking">
      <figcaption class="figura__titulo">Quanto cada parâmetro mudou
        <span class="figura__nota">Δ total, do maior para o menor${deltas.length > MAX_RANKING ? `; ${MAX_RANKING} de ${deltas.length}` : ""}</span></figcaption>
      <ol class="ranking__lista">
        ${mostrados.map((d, k) => `
          <li class="ranking__item" style="--ordem:${k}">
            <span class="ranking__nome">${d.i < 0 ? "bias" : `<i class="mat">w</i><sub>${d.i + 1}</sub> ${escapar(d.nome)}`}</span>
            <span class="ranking__eixo">
              <span class="ranking__barra ranking__barra--${d.delta >= 0 ? "pos" : "neg"}" style="--fracao:${(Math.abs(d.delta) / maximo).toFixed(3)}"></span>
            </span>
            <span class="ranking__valor num ${classeDoSinal(d.delta)}">${comSinal(d.delta, 3)}</span>
          </li>`).join("")}
      </ol>
    </figure>`;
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
          <p class="camada-mapa__forma">${plural(c.forma[0], r.cnn && l === 0 ? "filtro" : "neurônio", r.cnn && l === 0 ? "filtros" : "neurônios")} × ${plural(c.W_inicial[0].length, "peso", "pesos")}</p>
        </header>
        <div class="mapas ${pequena ? "mapas--valores" : ""}" style="--paineis:${paineis.length}; --colunas-mapa:${c.W_inicial[0].length + 1}">
          ${paineis.map(([id, titulo]) => `
            <figure class="mapa-painel">
              <figcaption class="mapa-painel__titulo">${titulo}${id === "regua" ? ' <span class="mapa-painel__epoca" data-epoca-regua></span>' : ""}${id === "delta" ? ` <span class="mapa-painel__escala" title="O Δ tem escala própria, menor que a dos pesos">escala ±${escapar(compacto(escalaDoDelta(c)))}</span>` : ""}</figcaption>
              <div class="mapa-painel__corpo" data-mapa="${id}"></div>
            </figure>`).join("")}
        </div>
        <div class="escala-cor" aria-hidden="true">
          <span>${comSinal(-escalaDe(c, r), 2)}</span><span class="escala-cor__barra"></span><span>${comSinal(escalaDe(c, r), 2)}</span>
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
    const escala = escalaDe(c, r);
    const delta = c.W_final.map((linha, i) => linha.map((v, j) => v - c.W_inicial[i][j]));
    const escalaDelta = escalaDoDelta(c);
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

// O Δ total tem escala própria; sem ela, variações pequenas sumiriam na escala dos pesos.
function escalaDoDelta(camada) {
  const delta = camada.W_final.map((linha, i) => linha.map((v, j) => v - camada.W_inicial[i][j]));
  return maiorModulo(delta, camada.b_final.map((b, i) => b - camada.b_inicial[i]));
}

// Escala de cor da camada. No Perceptron, o mapa "na régua" percorre todas as épocas,
// então um peso que passa do valor final no meio do treino também precisa caber.
function escalaDe(camada, r) {
  const historico = r?.config.modelo === "perceptron" ? [r.perceptron.W, r.perceptron.b] : [];
  return maiorModulo(camada.W_inicial, camada.W_final, camada.b_inicial, camada.b_final, ...historico);
}

// ------------------------------------------------------------ fronteira

function desenharFronteira(alvo, r) {
  const { atributos, classes } = r.base;
  const { W, b, pontos } = r.perceptron;

  if (atributos.length < 2) {
    alvo.innerHTML = `<p class="fronteira__texto">A fronteira precisa de dois atributos para os eixos, e esta base tem um só.</p>`;
    return;
  }
  const escalaDosEixos = r.base.tipo === "imagem" ? "de 0 a 1" : "padronizado";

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
        <p class="fronteira__erros" aria-live="polite"><strong id="fronteira-erros"></strong> <span id="fronteira-erros-texto"></span></p>
        <h3 class="fronteira__titulo">Classes</h3>
        <ul class="legenda legenda--vertical">${legendaDeClasses(classes)}</ul>
        <h3 class="fronteira__titulo">Retas do neurônio em foco</h3>
        <p class="fronteira__texto" id="fronteira-neuronio"></p>
        <ul class="legenda legenda--vertical">
          <li class="legenda__item"><span class="legenda__reta legenda__reta--atual"></span><span class="legenda__nome">na época da régua</span></li>
          <li class="legenda__item"><span class="legenda__reta"></span><span class="legenda__nome">épocas 0, 1, 5 e a última, da mais clara à mais escura</span></li>
        </ul>
        <p class="fronteira__texto">O fundo pinta a classe que a rede prevê em cada ponto do plano na época da régua. O anel marca as amostras que a rede erra nessa época, usando todos os atributos.</p>
      </div>
    </div>`;

  let grafico = null;
  const total = W.length - 1;
  const fixas = [...new Set([0, 1, 5, total].filter((e) => e <= total))];

  // Previsão com todos os atributos (não só os dois do gráfico), memorizada por época.
  const cacheErros = new Map();
  function errados(e) {
    if (!cacheErros.has(e)) {
      cacheErros.set(e, pontos.X.map((linha, i) => {
        const z = W[e].map((pesos, k) => pesos.reduce((s, w, j) => s + w * linha[j], b[e][k]));
        const previsto = z.length === 1 ? Number(z[0] >= 0) : z.indexOf(Math.max(...z));
        return previsto !== pontos.y[i];
      }));
    }
    return cacheErros.get(e);
  }
  const contagem = alvo.querySelector("#fronteira-erros");
  const contagemTexto = alvo.querySelector("#fronteira-erros-texto");
  function atualizarContagem(e) {
    const n = errados(e).filter(Boolean).length;
    contagem.textContent = inteiro(n);
    contagemTexto.textContent = `${n === 1 ? "amostra errada" : "amostras erradas"} de ${inteiro(pontos.y.length)} no treino, na época ${e}`;
  }

  function montar() {
    grafico?.desligar();
    const neuronio = Math.min(estado.foco.neuronio, W[0].length - 1);
    const nomeNeuronio = r.camadas[0].neuronios[neuronio];
    // O lado da reta depende do sinal dos pesos, então a explicação fala da cor, não de "acima".
    alvo.querySelector("#fronteira-neuronio").textContent = W[0].length === 1
      ? `Um único neurônio de saída. A reta é onde z = 0; no lado pintado com a cor de “${nomeNeuronio}”, a rede diz “${nomeNeuronio}”.`
      : `“${nomeNeuronio}” contra as demais: a reta é onde a saída desse neurônio troca de lado. Escolha outro neurônio no esquema ou nos mapas.`;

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
      escalaDosEixos,
      errados,
    });
    grafico.cursor(estado.epoca);
  }

  // O mesmo atributo nos dois eixos somaria o peso duas vezes; escolher o do outro eixo troca os dois.
  const seletorX = alvo.querySelector('select[data-eixo="x"]');
  const seletorY = alvo.querySelector('select[data-eixo="y"]');
  alvo.querySelectorAll("select[data-eixo]").forEach((s) => s.addEventListener("change", () => {
    const novo = Number(s.value);
    if (s === seletorX) {
      if (novo === iy) iy = ix;
      ix = novo;
    } else {
      if (novo === ix) ix = iy;
      iy = novo;
    }
    seletorX.value = ix;
    seletorY.value = iy;
    montar();
  }));

  assinar("epoca", (e) => {
    grafico?.cursor(e);
    atualizarContagem(e);
  });
  assinar("foco", () => montar());
  atualizarContagem(estado.epoca);
  desligaveis.push({ desligar: () => grafico?.desligar() });
  montar();
}

// --------------------------------------------------------------- filtros

function desenharFiltros(alvo, r) {
  const { filtros, kernel, amostra, forma_mapa: formaMapa } = r.cnn;
  const forma = [kernel, kernel];
  const achatar = (f) => f.flat();
  const total = filtros.length - 1;
  const escala = maiorModulo(filtros);
  const deltas = filtros[0].map((f, j) => achatar(f).map((v, i) => achatar(filtros[total][j])[i] - v));
  const escalaDelta = maiorModulo(deltas);
  const { classes } = r.base;

  alvo.innerHTML = `
    <div class="secao__cabeca">
      <h2 class="secao__titulo" id="t-filtros">Filtros da convolução</h2>
      <p class="secao__texto">Cada filtro ${kernel}×${kernel} desliza pela imagem e responde forte onde o desenho parece com ele. Âmbar soma o pixel, azul subtrai.</p>
    </div>
    <div class="filtros">
      <div class="filtros__grade" role="group" aria-label="Filtros: escolha um para inspecionar"></div>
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
      quadro(`Δ (±${compacto(escalaDelta)})`, ladrilho(deltas[j], forma, escalaDelta, `Variação do filtro ${j + 1}`)),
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
    // O ponto (·) é o sinal de multiplicação das fórmulas, não um separador decorativo.
    const regra = temDerivada
      ? "Δ<i class=\"mat\">w<sub>i</sub></i> = <i class=\"mat\">η</i> · (<i class=\"mat\">t</i> − <i class=\"mat\">y</i>) · <i class=\"mat\">f</i>′(<i class=\"mat\">z</i>) · <i class=\"mat\">x<sub>i</sub></i>" // norte: waive NS-77
      : "Δ<i class=\"mat\">w<sub>i</sub></i> = <i class=\"mat\">η</i> · (<i class=\"mat\">t</i> − <i class=\"mat\">y</i>) · <i class=\"mat\">x<sub>i</sub></i>"; // norte: waive NS-77
    const fator = eta * sinal;

    alvo.innerHTML = `
      <div class="conta">
        ${Math.abs(fator) < 1e-12 ? `
        <p class="conta__nota">A rede já acertou esta amostra: o erro é zero, então nenhum peso mudou neste ajuste. É a regra funcionando, não um defeito. Troque a semente para sortear outra primeira amostra.</p>` : ""}
        ${balanca(termos, t.b_antes[k], atributos)}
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
            <span class="conta__expressao">${regra}, com <i class="mat">η</i> = ${taxa(eta)}</span>
            <span class="conta__resultado">fator ${comSinal(fator, casas)}</span>
          </li>
        </ol>
        <div class="tabela-rolagem" tabindex="0" role="region" aria-label="Ajuste de cada peso na primeira atualização">
          <table class="tabela tabela--conta">
            <thead><tr>
              <th scope="col">Parâmetro</th>
              <th scope="col"><i class="mat">x<sub>i</sub></i> (${r.base.tipo === "imagem" ? "de 0 a 1" : "padronizado"})</th>
              <th scope="col">Antes</th>
              <th scope="col">Δ = fator · <i class="mat">x<sub>i</sub></i></th>
              <th scope="col">Depois</th>
            </tr></thead>
            <tbody>
              ${w.map((wi, i) => `
                <tr>
                  <th scope="row"><i class="mat">w</i><sub>${i + 1}</sub> <span class="tabela__nome">${escapar(atributos[i] ?? "")}</span></th>
                  <td class="num">${comSinal(t.x[i], casas)}</td>
                  <td class="num ${classeDoSinal(wi, casas)}">${comSinal(wi, casas)}</td>
                  <td class="num ${classeDoSinal(t.delta_W[k][i], casas)}">${comSinal(t.delta_W[k][i], casas)}</td>
                  <td class="num ${classeDoSinal(t.W_depois[k][i], casas)}">${comSinal(t.W_depois[k][i], casas)}</td>
                </tr>`).join("")}
            </tbody>
            <tfoot><tr>
              <th scope="row"><i class="mat">b</i> <span class="tabela__nome">bias, Δ = fator</span></th>
              <td class="num">1</td>
              <td class="num ${classeDoSinal(t.b_antes[k], casas)}">${comSinal(t.b_antes[k], casas)}</td>
              <td class="num ${classeDoSinal(t.delta_b[k], casas)}">${comSinal(t.delta_b[k], casas)}</td>
              <td class="num ${classeDoSinal(t.b_depois[k], casas)}">${comSinal(t.b_depois[k], casas)}</td>
            </tr></tfoot>
          </table>
        </div>
      </div>`;
    animarBalanca(alvo.querySelector(".balanca"));
  }

  assinar("foco", montar);
  montar();
}

// ---------------------------------------------------------- balança do neurônio

// A entrada líquida como uma balança: termos wᵢxᵢ positivos num prato, negativos no
// outro, o bias no lado do seu sinal. O travessão inclina para o lado mais pesado e
// o saldo é z, o mesmo número da conta abaixo.
const BALANCA = { largura: 640, altura: 300, eixoX: 320, eixoY: 92, braco: 200, giroMaximo: 13 };

function balanca(termos, bias, atributos) {
  const itens = termos.map((v, i) => ({ v, nome: `w${i + 1}x${i + 1}`, titulo: atributos[i] ?? `x${i + 1}` }));
  itens.push({ v: bias, nome: "b", titulo: "bias" });
  const positivos = itens.filter((d) => d.v > 0);
  const negativos = itens.filter((d) => d.v < 0);
  const somaPos = positivos.reduce((s, d) => s + d.v, 0);
  const somaNeg = negativos.reduce((s, d) => s - d.v, 0);
  const z = somaPos - somaNeg;
  const maior = Math.max(somaPos, somaNeg, 1e-9);
  const giro = Math.max(-1, Math.min(1, z / maior)) * BALANCA.giroMaximo;

  const { largura, altura, eixoX, eixoY, braco } = BALANCA;
  // Pilha de blocos num prato: altura de cada bloco proporcional a |wᵢxᵢ|.
  // Com muitos atributos, os menores viram um bloco "outros": a pilha nunca passa dos tirantes.
  const MAX_BLOCOS = 6;
  const pilha = (lista, classe) => {
    let y = 0;
    const ordenada = [...lista].sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    if (ordenada.length > MAX_BLOCOS) {
      const resto = ordenada.splice(MAX_BLOCOS - 1);
      const v = resto.reduce((s, d) => s + d.v, 0);
      ordenada.push({ v, nome: `outros ${resto.length}`, titulo: `outros ${resto.length} termos somados` });
    }
    return ordenada
      .map((d) => {
        const h = Math.max(3, (Math.abs(d.v) / maior) * 64);
        y -= h + 2;
        return `<rect class="balanca__bloco balanca__bloco--${classe}" x="-30" y="${y.toFixed(1)}" width="60" height="${h.toFixed(1)}" rx="2"><title>${escapar(d.titulo)}: ${comSinal(d.v, 4)}</title></rect>
          ${h >= 13 ? `<text class="balanca__bloco-rotulo" x="0" y="${(y + h / 2 + 4).toFixed(1)}" text-anchor="middle">${escapar(d.nome)}</text>` : ""}`;
      })
      .join("");
  };
  const prato = (lado, lista, classe, soma, rotulo) => `
    <g class="balanca__prato" data-lado="${lado}">
      <line class="balanca__fio" x1="0" y1="0" x2="-32" y2="104"/>
      <line class="balanca__fio" x1="0" y1="0" x2="32" y2="104"/>
      <g transform="translate(0 104)">${pilha(lista, classe)}</g>
      <path class="balanca__bandeja" d="M-44 104 h88 l-8 8 h-72 z"/>
      <text class="balanca__soma" x="0" y="132" text-anchor="middle">${rotulo} ${classe === "pos" ? "+" : "−"}${decimal(soma, 4).replace("−", "")}</text>
    </g>`;

  let tiques = "";
  for (let g = -BALANCA.giroMaximo; g <= BALANCA.giroMaximo; g += BALANCA.giroMaximo / 4) {
    const a = ((g - 90) * Math.PI) / 180;
    const r0 = g === 0 ? 58 : 62;
    tiques += `M${(eixoX + r0 * Math.cos(a)).toFixed(1)},${(eixoY + r0 * Math.sin(a)).toFixed(1)}L${(eixoX + 68 * Math.cos(a)).toFixed(1)},${(eixoY + 68 * Math.sin(a)).toFixed(1)}`;
  }

  return `
    <figure class="balanca" data-giro="${giro.toFixed(3)}">
      <svg viewBox="0 0 ${largura} ${altura}" role="img"
        aria-label="Balança da entrada líquida: positivos somam ${comSinal(somaPos, 4)}, negativos ${comSinal(-somaNeg, 4)}, saldo z = ${comSinal(z, 4)}">
        <path class="balanca__escala" d="${tiques}"/>
        <path class="balanca__coluna" d="M${eixoX - 5} ${eixoY + 6} L${eixoX - 14} ${altura - 26} H${eixoX + 14} L${eixoX + 5} ${eixoY + 6} Z"/>
        <rect class="balanca__base" x="${eixoX - 70}" y="${altura - 26}" width="140" height="8" rx="2"/>
        <g class="balanca__travessao">
          <line class="balanca__braco" x1="${eixoX - braco}" y1="${eixoY}" x2="${eixoX + braco}" y2="${eixoY}"/>
          <line class="balanca__fiel" x1="${eixoX}" y1="${eixoY}" x2="${eixoX}" y2="${eixoY - 62}"/>
        </g>
        ${prato("esquerda", negativos, "neg", somaNeg, "negativos")}
        ${prato("direita", positivos, "pos", somaPos, "positivos")}
        <circle class="balanca__eixo" cx="${eixoX}" cy="${eixoY}" r="5"/>
        <text class="balanca__leitura" x="${eixoX}" y="18" text-anchor="middle">z = ${comSinal(z, 4)}</text>
      </svg>
      <figcaption class="balanca__legenda">
        Cada bloco é um termo <i class="mat">w<sub>i</sub>x<sub>i</sub></i> (o bias entra como <i class="mat">b</i>).
        O lado mais pesado vence: a diferença entre os pratos é a entrada líquida <i class="mat">z</i>.
      </figcaption>
    </figure>`;
}

// O travessão parte do nível e assenta na inclinação real, como uma balança que recebe os pesos.
function animarBalanca(figura) {
  if (!figura) return;
  const alvo = Number(figura.dataset.giro);
  const travessao = figura.querySelector(".balanca__travessao");
  const pratos = [...figura.querySelectorAll(".balanca__prato")];
  const { eixoX, eixoY, braco } = BALANCA;

  const aplicar = (graus) => {
    travessao.setAttribute("transform", `rotate(${graus.toFixed(3)} ${eixoX} ${eixoY})`);
    const a = (graus * Math.PI) / 180;
    pratos.forEach((p) => {
      const sinal = p.dataset.lado === "direita" ? 1 : -1;
      const x = eixoX + sinal * braco * Math.cos(a);
      const y = eixoY + sinal * braco * Math.sin(a);
      p.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    });
  };

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    aplicar(alvo);
    return;
  }
  // Mola amortecida: passa um pouco do ponto e assenta.
  let angulo = 0;
  let velocidade = 0;
  let ultimo = null;
  aplicar(0);
  const passo = (agora) => {
    const dt = Math.min(0.033, ((agora - (ultimo ?? agora)) / 1000) || 0.016);
    ultimo = agora;
    velocidade += (-60 * (angulo - alvo) - 7 * velocidade) * dt;
    angulo += velocidade * dt;
    aplicar(angulo);
    if (Math.abs(angulo - alvo) > 0.01 || Math.abs(velocidade) > 0.01) requestAnimationFrame(passo);
    else aplicar(alvo);
  };
  requestAnimationFrame(passo);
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
          <tr><td></td><th scope="colgroup" colspan="${classes.length}" class="confusao__eixo">previsto</th><td></td></tr>
          <tr><th scope="col" class="confusao__eixo confusao__eixo--real">real</th>${classes.map((c) => `<th scope="col">${escapar(c)}</th>`).join("")}<th scope="col" class="confusao__recall-titulo">acerto da classe</th></tr>
        </thead>
        <tbody>
          ${matriz.map((linha, i) => `
            <tr>
              <th scope="row">${escapar(classes[i])}</th>
              ${linha.map((v, j) => {
                const p = (v / maximo) * 100;
                const cor = i === j ? "var(--tinta)" : "var(--agulha)";
                const escura = i === j && p > 62; // branco só sobre a tinta escura dos acertos
                return `<td class="confusao__celula ${i === j ? "confusao__celula--acerto" : ""} ${escura ? "confusao__celula--escura" : ""} ${v === 0 ? "confusao__celula--zero" : ""}"
                  style="background:color-mix(in oklab, ${cor} ${(v === 0 ? 0 : 8 + p * 0.82).toFixed(1)}%, var(--folha))">${v}</td>`;
              }).join("")}
              ${(() => {
                const soma = linha.reduce((s, v) => s + v, 0);
                const fracao = soma ? linha[i] / soma : 0;
                return `<td class="confusao__recall"><span class="confusao__recall-barra" style="--fracao:${fracao.toFixed(3)}"></span>${soma ? porcentagem(fracao, 0) : "—"}<span class="confusao__recall-nota">${inteiro(linha[i])} de ${inteiro(soma)}</span></td>`;
              })()}
            </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

