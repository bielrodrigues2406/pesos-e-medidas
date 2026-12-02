// Bancada: formulário de configuração, com ajuda imediata quando uma escolha não combina.

import { enviarBase } from "./api.js";
import { escapar, inteiro, listaPt, plural } from "./formato.js";

const NOTAS_DOS_MODELOS = {
  perceptron: "sem camada oculta",
  mlp: "camadas ocultas",
  cnn: "convolução",
};

const PADROES = {
  perceptron: { ativacao: "sigmoide", taxa: "0,1", epocas: 50, lote: 16 },
  mlp: { ativacao: "relu", taxa: "0,05", epocas: 100, lote: 16 },
  cnn: { ativacao: "relu", taxa: "0,1", epocas: 15, lote: 32 },
};

const MOTIVOS = {
  degrau: "O degrau tem derivada zero em quase todo ponto, então o gradiente não chega às camadas anteriores.",
  relu: "No Perceptron a saída é comparada a um alvo limitado (0 e 1, ou −1 e 1), e a ReLU não tem teto.",
  leaky_relu: "No Perceptron a saída é comparada a um alvo limitado (0 e 1, ou −1 e 1), e a Leaky ReLU não tem teto.",
};

const MAX_CAMADAS = 4;
const MAX_NEURONIOS = 256;

// ----------------------------------------------------------- miniaturas

const COR_CLASSE = (i) => `var(--serie-${(i % 10) + 1})`;

// Nuvem de pontos (bases tabulares) ou a própria imagem (bases de imagem).
function miniatura(previa) {
  if (!previa) return "";
  if (previa.tipo === "imagem") {
    const lado = Math.round(Math.sqrt(previa.pixels.length));
    const pixels = previa.pixels
      .map((v, i) => v > 0.02
        ? `<rect x="${i % lado}" y="${Math.floor(i / lado)}" width="1.02" height="1.02" style="fill:color-mix(in oklab, var(--tinta) ${Math.round(v * 100)}%, transparent)"/>`
        : "")
      .join("");
    return `<svg viewBox="-1 -1 ${lado + 2} ${lado + 2}" preserveAspectRatio="xMidYMid meet">${pixels}</svg>`;
  }
  const pontos = previa.pontos
    .map(([x, y, c]) => `<circle cx="${(4 + x * 48).toFixed(1)}" cy="${(36 - y * 32).toFixed(1)}" r="1.7" style="fill:${COR_CLASSE(c)}"/>`)
    .join("");
  return `<svg viewBox="0 0 56 40">${pontos}</svg>`;
}

function distribuicao(base) {
  const total = base.contagem.reduce((a, b) => a + b, 0) || 1;
  const segmentos = base.contagem
    .map((n, i) => `<span class="distribuicao__parte" style="--fatia:${n / total};--cor:${COR_CLASSE(i)}" title="${escapar(base.classes[i])}: ${inteiro(n)}"></span>`)
    .join("");
  const legenda = base.classes.length <= 4
    ? base.classes.map((c, i) => `<span class="distribuicao__item"><span class="distribuicao__cor" style="--cor:${COR_CLASSE(i)}"></span>${escapar(c)} <strong>${inteiro(base.contagem[i])}</strong></span>`).join("")
    : `<span class="distribuicao__item">de ${inteiro(Math.min(...base.contagem))} a ${inteiro(Math.max(...base.contagem))} amostras por classe</span>`;
  return `<span class="distribuicao" role="img" aria-label="Amostras por classe">${segmentos}</span><span class="distribuicao__legenda">${legenda}</span>`;
}

// "17 atributos, 3 de texto": a coluna de texto vira várias entradas 0/1 lá dentro.
function descreverColunas(base) {
  const colunas = base.colunas ?? base.atributos;
  const texto = (base.colunas ?? []).filter((c) => c.tipo === "categoria").length;
  return `${colunas.length} atributos${texto ? `, ${texto} de texto` : ""}`;
}

// O que a leitura do CSV decidiu sozinha, dito com clareza para não parecer mágica.
function notasDaBase(base) {
  const notas = [
    ...(base.ignoradas ?? []).map((nome) => `${escapar(nome)} ignorada: é um identificador, um número diferente por linha.`),
    ...(base.preenchidas ?? []).map((p) => `${escapar(p.coluna)}: ${inteiro(p.vazias)} ${p.vazias === 1 ? "valor vazio preenchido" : "valores vazios preenchidos"} com ${escapar(p.com)}.`),
  ];
  return notas.length ? `<span class="base__notas">${notas.map((n) => `<span class="base__nota">${n}</span>`).join("")}</span>` : "";
}

// Gráfico da própria função de ativação, para reconhecer de relance.
const FUNCOES = {
  degrau: (x) => (x >= 0 ? 1 : 0),
  sigmoide: (x) => 1 / (1 + Math.exp(-x * 1.6)),
  tanh: (x) => Math.tanh(x * 1.2),
  relu: (x) => Math.max(0, x) * 0.55,
  leaky_relu: (x) => (x > 0 ? x * 0.55 : x * 0.14),
};

function curva(chave) {
  const f = FUNCOES[chave];
  if (!f) return "";
  const px = (x) => (2 + (x + 2.5) * 4.4).toFixed(1);
  const py = (y) => (15.5 - Math.max(-1.1, Math.min(1.25, y)) * 9.5).toFixed(1);
  let d;
  if (chave === "degrau") {
    d = `M${px(-2.5)},${py(0)}H${px(0)}V${py(1)}H${px(2.5)}`; // salto vertical limpo em z = 0
  } else {
    d = Array.from({ length: 41 }, (_, i) => {
      const x = -2.5 + (5 * i) / 40;
      return `${i ? "L" : "M"}${px(x)},${py(f(x))}`;
    }).join("");
  }
  return `<svg class="ficha__curva" viewBox="0 0 26 26" aria-hidden="true"><path class="ficha__eixo" d="M2 15.5h22M13 3v21"/><path class="ficha__traco" d="${d}" pathLength="1"/></svg>`;
}

export function criarBancada(formulario, catalogo, { aoMudar, aoTreinar }) {
  const el = {
    modelos: formulario.querySelector("#modelos"),
    bases: formulario.querySelector("#bases"),
    envio: formulario.querySelector("#envio"),
    arquivo: formulario.querySelector(".envio__arquivo"),
    avisoBase: formulario.querySelector("#aviso-base"),
    ativacoes: formulario.querySelector("#ativacoes"),
    avisoAtivacao: formulario.querySelector("#aviso-ativacao"),
    arquitetura: formulario.querySelector("#grupo-arquitetura"),
    camadas: formulario.querySelector("#camadas"),
    adicionarCamada: formulario.querySelector("#adicionar-camada"),
    convolucao: formulario.querySelector("#grupo-convolucao"),
    limiteEpocas: formulario.querySelector("#limite-epocas"),
    teste: formulario.elements.teste,
    saidaTeste: formulario.querySelector("#saida-teste"),
    atalhos: formulario.querySelector(".atalhos"),
    resumo: formulario.querySelector("#resumo"),
  };

  const editados = new Set();
  let camadas = [16, 8];

  // ------------------------------------------------------------ desenho

  function desenharModelos() {
    el.modelos.innerHTML = Object.entries(catalogo.modelos)
      .map(([chave, modelo], i) => `
        <label class="modelo">
          <input type="radio" name="modelo" value="${chave}" ${i === 0 ? "checked" : ""}>
          <span class="modelo__foto">
            <img src="/static/img/modelo-${chave}.webp" alt="" width="320" height="320" decoding="async">
          </span>
          <span class="modelo__nome">${escapar(modelo.nome)}</span>
          <span class="modelo__nota">${NOTAS_DOS_MODELOS[chave] ?? ""}</span>
        </label>`)
      .join("");
  }

  function desenharBases(selecionada) {
    const atual = selecionada ?? valor("base") ?? catalogo.bases[0]?.chave;
    el.bases.innerHTML = catalogo.bases
      .map((base) => {
        const forma = base.forma_imagem
          ? `${inteiro(base.amostras)} imagens ${base.forma_imagem.join("×")}`
          : `${inteiro(base.amostras)} amostras, ${descreverColunas(base)}`;
        const tipo = base.origem === "csv"
          ? `<span class="base__tipo base__tipo--sua">sua base</span>`
          : `<span class="base__tipo">${base.tipo === "imagem" ? "imagem" : "tabular"}</span>`;
        return `
          <div class="base">
            <input type="radio" name="base" value="${escapar(base.chave)}" ${base.chave === atual ? "checked" : ""}
              aria-label="${escapar(base.nome)}" aria-describedby="detalhe-${escapar(base.chave)}">
            <span class="base__miniatura" aria-hidden="true">${miniatura(base.previa)}</span>
            <span class="base__nome">${escapar(base.nome)}
              <span class="base__meta">${forma}, ${base.classes.length} classes</span>
            </span>
            ${tipo}
            <span class="base__detalhe" id="detalhe-${escapar(base.chave)}">
              <span class="base__detalhe-corpo">${distribuicao(base)}${notasDaBase(base)}</span>
            </span>
          </div>`;
      })
      .join("");
  }

  function desenharAtivacoes() {
    const modelo = valor("modelo");
    const permitidas = catalogo.modelos[modelo].ativacoes;
    const atual = valor("ativacao") ?? PADROES[modelo].ativacao;
    el.ativacoes.innerHTML = Object.entries(catalogo.ativacoes)
      .map(([chave, nome]) => {
        const fora = !permitidas.includes(chave);
        return `
          <label class="ficha ${fora ? "ficha--fora" : ""}">
            <input type="radio" name="ativacao" value="${chave}" ${chave === atual ? "checked" : ""}
              ${fora ? 'aria-describedby="aviso-ativacao"' : ""}>
            ${curva(chave)}
            ${escapar(nome)}
          </label>`;
      })
      .join("");
  }

  function desenharCamadas() {
    el.camadas.innerHTML = camadas
      .map((n, i) => `
        <li class="camada" data-indice="${i}">
          <span class="camada__nome">neurônios</span>
          <span class="passo">
            <button type="button" data-acao="menos" aria-label="Menos neurônios na oculta ${i + 1}" ${n <= 1 ? "disabled" : ""}>
              <svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10"/></svg>
            </button>
            <input type="number" min="1" max="${MAX_NEURONIOS}" value="${n}" inputmode="numeric"
              aria-label="Neurônios na camada oculta ${i + 1}">
            <button type="button" data-acao="mais" aria-label="Mais neurônios na oculta ${i + 1}" ${n >= MAX_NEURONIOS ? "disabled" : ""}>
              <svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 5v10M5 10h10"/></svg>
            </button>
          </span>
          <button type="button" class="botao-icone" data-acao="remover" aria-label="Remover oculta ${i + 1}" ${camadas.length <= 1 ? "disabled" : ""}>
            <svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8"/></svg>
          </button>
        </li>`)
      .join("");
    el.adicionarCamada.disabled = camadas.length >= MAX_CAMADAS;
  }

  // ------------------------------------------------------------ leitura

  function valor(nome) {
    // Funciona para campo simples e para grupo de rádios (RadioNodeList.value).
    return formulario.elements[nome]?.value || null;
  }

  function baseAtual() {
    return catalogo.bases.find((b) => b.chave === valor("base"));
  }

  function ler() {
    const modelo = valor("modelo");
    return {
      modelo,
      base: valor("base"),
      ativacao: valor("ativacao"),
      taxa: valor("taxa"),
      epocas: valor("epocas"),
      lote: valor("lote"),
      teste: Number(el.teste.value) / 100,
      semente: valor("semente"),
      camadas: [...camadas],
      filtros: valor("filtros"),
      kernel: valor("kernel"),
    };
  }

  // ------------------------------------------------------------ avisos

  function atualizarAvisos() {
    const modelo = valor("modelo");
    const regras = catalogo.modelos[modelo];
    const base = baseAtual();

    if (base && !regras.tipos_de_base.includes(base.tipo)) {
      const imagem = catalogo.bases.find((b) => b.tipo === "imagem");
      el.avisoBase.innerHTML = `A ${escapar(regras.nome)} trabalha com imagens, e “${escapar(base.nome)}” é tabular.`
        + (imagem ? ` <button type="button" data-base="${escapar(imagem.chave)}">Usar ${escapar(imagem.nome)}</button>` : "");
      el.avisoBase.hidden = false;
    } else {
      el.avisoBase.hidden = true;
    }

    const ativacao = valor("ativacao");
    if (ativacao && !regras.ativacoes.includes(ativacao)) {
      const nomes = regras.ativacoes.map((a) => catalogo.ativacoes[a]);
      const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} ou ${nomes.at(-1)}` : nomes[0];
      el.avisoAtivacao.innerHTML = `<p>${escapar(MOTIVOS[ativacao] ?? `${catalogo.ativacoes[ativacao]} não serve aqui.`)} Use ${escapar(lista)}.</p>
        <span class="aviso__acoes">${regras.ativacoes.map((a) => `<button type="button" data-ativacao="${a}">Usar ${escapar(catalogo.ativacoes[a])}</button>`).join("")}</span>`;
      el.avisoAtivacao.hidden = false;
    } else {
      el.avisoAtivacao.hidden = true;
    }
  }

  function trocarModelo() {
    const modelo = valor("modelo");
    const regras = catalogo.modelos[modelo];
    const padrao = PADROES[modelo];

    if (!regras.ativacoes.includes(valor("ativacao")) || !editados.has("ativacao")) {
      formulario.elements.ativacao.value = padrao.ativacao;
    }
    desenharAtivacoes();

    for (const campo of ["taxa", "epocas", "lote"]) {
      if (!editados.has(campo)) formulario.elements[campo].value = padrao[campo];
    }
    const epocas = formulario.elements.epocas;
    epocas.max = regras.max_epocas;
    if (Number(epocas.value) > regras.max_epocas) epocas.value = regras.max_epocas;
    el.limiteEpocas.textContent = `até ${regras.max_epocas}`;

    const base = baseAtual();
    if (base && !regras.tipos_de_base.includes(base.tipo)) {
      const compativel = catalogo.bases.find((b) => regras.tipos_de_base.includes(b.tipo));
      if (compativel) selecionarBase(compativel.chave);
    }

    el.arquitetura.hidden = modelo !== "mlp";
    el.convolucao.hidden = modelo !== "cnn";
  }

  function selecionarBase(chave) {
    const radio = [...formulario.querySelectorAll('input[name="base"]')].find((r) => r.value === chave);
    if (radio) radio.checked = true;
    else desenharBases(chave);
  }

  // ---------------------------------------------------------- erros

  const ICONE_ERRO = '<svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 6.2v4.6M10 13.6v.1"/></svg>';

  function limparErros() {
    formulario.querySelectorAll("[aria-invalid]").forEach((c) => c.removeAttribute("aria-invalid"));
    formulario.querySelectorAll(".campo__aviso[data-servidor]").forEach((p) => p.remove());
    formulario.querySelectorAll(".grupo--erro").forEach((g) => g.classList.remove("grupo--erro"));
  }

  // Uma sacudida curta, uma vez, para o olho achar onde está o problema.
  function sacudir(elemento) {
    if (!elemento || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    elemento.animate(
      [{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(4px)" },
        { transform: "translateX(-2px)" }, { transform: "translateX(0)" }],
      { duration: 360, easing: "ease-out" },
    );
  }

  function avisoDoServidor(campo, mensagem) {
    const aviso = document.createElement("p");
    aviso.className = "campo__aviso campo__aviso--icone";
    aviso.dataset.servidor = "";
    aviso.id = `erro-${campo}`;
    aviso.innerHTML = `${ICONE_ERRO}<span></span>`;
    aviso.lastElementChild.textContent = mensagem;
    return aviso;
  }

  // Devolve o controle que deve receber o foco.
  function marcarErro(campo, mensagem) {
    const alvo = formulario.elements[campo];
    if (!alvo) return null;

    // Grupo de opções (modelo, base, ativação): marca o grupo inteiro.
    if (alvo instanceof RadioNodeList || alvo.type === "radio") {
      const primeiro = alvo instanceof RadioNodeList ? alvo[0] : alvo;
      const grupo = primeiro?.closest(".grupo");
      if (!grupo) return null;
      grupo.classList.add("grupo--erro");
      const avisoCliente = grupo.querySelector(".campo__aviso:not([data-servidor])");
      if (!avisoCliente || avisoCliente.hidden) grupo.append(avisoDoServidor(campo, mensagem));
      sacudir(grupo);
      return formulario.querySelector(`input[name="${campo}"]:checked`) ?? primeiro;
    }
    if (alvo.type === "range") return alvo;

    alvo.setAttribute("aria-invalid", "true");
    const aviso = avisoDoServidor(campo, mensagem);
    alvo.setAttribute("aria-describedby", aviso.id);
    const campoVisual = alvo.closest(".campo");
    campoVisual?.append(aviso);
    sacudir(campoVisual);
    return alvo;
  }

  // Aplica um valor vindo de uma correção rápida, como se a pessoa tivesse escolhido.
  function definir(nome, valor) {
    if (nome === "base") {
      selecionarBase(valor);
    } else {
      formulario.elements[nome].value = valor;
      editados.add(nome);
      if (nome === "ativacao") desenharAtivacoes();
    }
    limparErros();
    mudou();
  }

  function focarCampo(nome) {
    const alvo = formulario.elements[nome];
    const controle = alvo instanceof RadioNodeList
      ? formulario.querySelector(`input[name="${nome}"]:checked`) ?? alvo[0]
      : alvo;
    controle?.focus();
    controle?.closest(".grupo, .campo")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // --------------------------------------------------------- envio CSV

  async function enviar(arquivo) {
    if (!arquivo) return;
    el.envio.setAttribute("aria-busy", "true");
    el.avisoBase.hidden = true;
    try {
      const base = await enviarBase(arquivo);
      catalogo.bases.push(base);
      desenharBases(base.chave);
      if (valor("modelo") === "cnn") {
        formulario.elements.modelo.value = "perceptron";
        trocarModelo();
      }
      mudou();
    } catch (erro) {
      el.avisoBase.innerHTML = `
        <div class="aviso-csv" role="alert">
          <p class="aviso-csv__titulo">Não deu para usar “${escapar(arquivo.name)}”</p>
          <p class="aviso-csv__texto">${escapar(erro.message)}</p>
          <details class="aviso-csv__formato">
            <summary>Formato esperado</summary>
            <ul>
              <li>Última coluna é a classe, em texto ou número.</li>
              <li>As outras colunas precisam ser números, com ponto ou vírgula decimal.</li>
              <li>Cabeçalho é opcional; separador vírgula, ponto e vírgula ou tabulação.</li>
              <li>Cada classe com pelo menos duas amostras.</li>
            </ul>
          </details>
        </div>`;
      el.avisoBase.hidden = false;
      sacudir(el.envio);
    } finally {
      el.envio.removeAttribute("aria-busy");
      el.arquivo.value = "";
    }
  }

  // --------------------------------------------------------- eventos

  function mudou() {
    atualizarAvisos();
    atualizarResumo();
    aoMudar(ler(), baseAtual());
  }

  // Uma linha com o que vai rodar, logo acima do botão.
  function atualizarResumo() {
    const config = ler();
    const base = baseAtual();
    const modelo = catalogo.modelos[config.modelo]?.nome ?? "";
    const arquitetura = config.modelo === "mlp"
      ? `, ocultas ${listaPt(config.camadas)}`
      : config.modelo === "cnn" ? `, ${plural(config.filtros, "filtro", "filtros")} ${config.kernel}×${config.kernel}` : "";
    el.resumo.innerHTML = `<strong>${escapar(modelo)}</strong> em <strong>${escapar(base?.nome ?? "")}</strong>`
      + `${arquitetura}, ${escapar(catalogo.ativacoes[config.ativacao] ?? "")}, `
      + `<i class="mat">η</i> ${escapar(config.taxa ?? "")}, ${escapar(plural(config.epocas ?? 0, "época", "épocas"))}`;
    el.atalhos.querySelectorAll("button").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.taxa === String(config.taxa).trim())));
  }

  formulario.addEventListener("change", (evento) => {
    const alvo = evento.target;
    if (alvo.name === "ativacao") editados.add("ativacao");
    if (alvo.name === "modelo") trocarModelo();
    if (alvo === el.arquivo) return enviar(alvo.files[0]);
    if (alvo.closest(".camada")) return;
    mudou();
  });

  formulario.addEventListener("input", (evento) => {
    const alvo = evento.target;
    if (["taxa", "epocas", "lote"].includes(alvo.name)) editados.add(alvo.name);
    if (alvo.getAttribute("aria-invalid")) {
      alvo.removeAttribute("aria-invalid");
      alvo.removeAttribute("aria-describedby");
      formulario.querySelector(`#erro-${alvo.name}`)?.remove();
    }
    if (alvo === el.teste) atualizarFaixa();
    if (["taxa", "epocas", "filtros"].includes(alvo.name)) atualizarResumo();
    if (alvo.closest(".camada") && alvo.type === "number") {
      const i = Number(alvo.closest(".camada").dataset.indice);
      const n = Math.round(Number(alvo.value));
      if (n >= 1 && n <= MAX_NEURONIOS) {
        camadas[i] = n;
        mudou();
      }
    }
  });

  // Valor fora do limite numa camada oculta: ao sair do campo, volta para o que vale
  // de verdade, em vez de mostrar 500 e treinar com o número anterior.
  el.camadas.addEventListener("focusout", (evento) => {
    const campo = evento.target;
    if (campo.type !== "number") return;
    const i = Number(campo.closest(".camada").dataset.indice);
    const n = Math.round(Number(campo.value));
    const valido = Number.isFinite(n) ? Math.min(MAX_NEURONIOS, Math.max(1, n)) : camadas[i];
    if (String(valido) !== campo.value) {
      camadas[i] = valido;
      desenharCamadas();
      mudou();
    }
  });

  el.camadas.addEventListener("click", (evento) => {
    const botao = evento.target.closest("button[data-acao]");
    if (!botao) return;
    const i = Number(botao.closest(".camada").dataset.indice);
    const acao = botao.dataset.acao;
    if (acao === "remover") camadas.splice(i, 1);
    if (acao === "mais") camadas[i] = Math.min(MAX_NEURONIOS, camadas[i] < 8 ? camadas[i] + 1 : camadas[i] + 4);
    if (acao === "menos") camadas[i] = Math.max(1, camadas[i] <= 8 ? camadas[i] - 1 : camadas[i] - 4);
    desenharCamadas();
    const seletor = acao === "remover" ? "#adicionar-camada" : `.camada[data-indice="${i}"] [data-acao="${acao}"]`;
    (el.camadas.querySelector(seletor) ?? el.adicionarCamada)?.focus();
    mudou();
  });

  el.adicionarCamada.addEventListener("click", () => {
    if (camadas.length >= MAX_CAMADAS) return;
    camadas.push(camadas.at(-1) ?? 8);
    desenharCamadas();
    el.camadas.querySelector(".camada:last-child input")?.focus();
    mudou();
  });

  el.atalhos.addEventListener("click", (evento) => {
    const botao = evento.target.closest("button[data-taxa]");
    if (!botao) return;
    const campo = formulario.elements.taxa;
    campo.value = botao.dataset.taxa;
    campo.removeAttribute("aria-invalid");
    formulario.querySelector("#erro-taxa")?.remove();
    editados.add("taxa");
    atualizarResumo();
  });

  el.avisoAtivacao.addEventListener("click", (evento) => {
    const botao = evento.target.closest("button[data-ativacao]");
    if (!botao) return;
    definir("ativacao", botao.dataset.ativacao);
    formulario.querySelector(`input[name="ativacao"][value="${botao.dataset.ativacao}"]`)?.focus();
  });

  el.avisoBase.addEventListener("click", (evento) => {
    const botao = evento.target.closest("button[data-base]");
    if (!botao) return;
    selecionarBase(botao.dataset.base);
    mudou();
  });

  for (const tipo of ["dragenter", "dragover"]) {
    el.envio.addEventListener(tipo, (evento) => {
      evento.preventDefault();
      el.envio.classList.add("arrastando");
    });
  }
  for (const tipo of ["dragleave", "drop"]) {
    el.envio.addEventListener(tipo, () => el.envio.classList.remove("arrastando"));
  }
  el.envio.addEventListener("drop", (evento) => {
    evento.preventDefault();
    enviar(evento.dataTransfer.files[0]);
  });

  // Durante um treino, um segundo envio só abortaria o primeiro e pesaria no servidor;
  // para trocar de ideia existe o "Cancelar" do painel de treino.
  let treinando = false;
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    if (treinando) return;
    aoTreinar(ler());
  });

  document.addEventListener("keydown", (evento) => {
    if (document.body.classList.contains("com-abertura")) return; // a bancada ainda está atrás da abertura
    if (evento.key === "Enter" && (evento.ctrlKey || evento.metaKey)) {
      evento.preventDefault();
      formulario.requestSubmit();
    }
  });

  function atualizarFaixa() {
    const { min, max, value } = el.teste;
    el.teste.style.setProperty("--preenchido", `${((value - min) / (max - min)) * 100}%`);
    el.saidaTeste.textContent = `${value}%`;
  }

  // ------------------------------------------------------------ início

  desenharModelos();
  desenharBases();
  desenharAtivacoes();
  desenharCamadas();
  trocarModelo();
  atualizarFaixa();
  atualizarAvisos();

  return {
    ler,
    baseAtual,
    limparErros,
    marcarErro,
    definir,
    focarCampo,
    ocupado(sim) {
      treinando = sim;
      formulario.querySelector(".bancada__rolagem").inert = sim;
    },
    iniciar: mudou,
  };
}
