// Bancada: formulário de configuração, com ajuda imediata quando uma escolha não combina.

import { enviarBase } from "./api.js";
import { escapar, inteiro } from "./formato.js";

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
  };

  const editados = new Set();
  let camadas = [16, 8];

  // ------------------------------------------------------------ desenho

  function desenharModelos() {
    el.modelos.innerHTML = Object.entries(catalogo.modelos)
      .map(([chave, modelo], i) => `
        <label class="segmentado__opcao">
          <input type="radio" name="modelo" value="${chave}" ${i === 0 ? "checked" : ""}>
          <span class="segmentado__nome">${escapar(modelo.nome)}</span>
          <span class="segmentado__nota">${NOTAS_DOS_MODELOS[chave] ?? ""}</span>
        </label>`)
      .join("");
  }

  function desenharBases(selecionada) {
    const atual = selecionada ?? valor("base") ?? catalogo.bases[0]?.chave;
    el.bases.innerHTML = catalogo.bases
      .map((base) => {
        const forma = base.forma_imagem
          ? `${inteiro(base.amostras)} imagens ${base.forma_imagem.join("×")}`
          : `${inteiro(base.amostras)} amostras, ${base.atributos.length} atributos`;
        const tipo = base.origem === "csv"
          ? `<span class="base__tipo base__tipo--sua">sua base</span>`
          : `<span class="base__tipo">${base.tipo === "imagem" ? "imagem" : "tabular"}</span>`;
        return `
          <li class="base">
            <input type="radio" name="base" value="${escapar(base.chave)}" ${base.chave === atual ? "checked" : ""}
              aria-label="${escapar(base.nome)}">
            <span class="base__marcador" aria-hidden="true"></span>
            <span class="base__nome">${escapar(base.nome)}
              <span class="base__meta">${forma}, ${base.classes.length} classes</span>
            </span>
            ${tipo}
          </li>`;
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
      el.avisoAtivacao.textContent = `${MOTIVOS[ativacao] ?? `${catalogo.ativacoes[ativacao]} não serve aqui.`} Use ${lista}.`;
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

  function limparErros() {
    formulario.querySelectorAll("[aria-invalid]").forEach((c) => c.removeAttribute("aria-invalid"));
    formulario.querySelectorAll(".campo__aviso[data-servidor]").forEach((p) => p.remove());
  }

  function marcarErro(campo, mensagem) {
    const alvo = formulario.elements[campo];
    if (!alvo || alvo instanceof RadioNodeList || alvo.type === "radio" || alvo.type === "range") return null;
    alvo.setAttribute("aria-invalid", "true");
    const aviso = document.createElement("p");
    aviso.className = "campo__aviso";
    aviso.dataset.servidor = "";
    aviso.id = `erro-${campo}`;
    aviso.textContent = mensagem;
    alvo.setAttribute("aria-describedby", aviso.id);
    alvo.closest(".campo")?.append(aviso);
    return alvo;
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
      el.avisoBase.textContent = erro.message;
      el.avisoBase.hidden = false;
    } finally {
      el.envio.removeAttribute("aria-busy");
      el.arquivo.value = "";
    }
  }

  // --------------------------------------------------------- eventos

  function mudou() {
    atualizarAvisos();
    aoMudar(ler(), baseAtual());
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
      formulario.querySelector(`#erro-${alvo.name}`)?.remove();
    }
    if (alvo === el.teste) atualizarFaixa();
    if (alvo.closest(".camada") && alvo.type === "number") {
      const i = Number(alvo.closest(".camada").dataset.indice);
      const n = Math.round(Number(alvo.value));
      if (n >= 1 && n <= MAX_NEURONIOS) {
        camadas[i] = n;
        mudou();
      }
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

  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    aoTreinar(ler());
  });

  document.addEventListener("keydown", (evento) => {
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
    ocupado(sim) {
      formulario.querySelector(".bancada__rolagem").inert = sim;
    },
    iniciar: mudou,
  };
}
