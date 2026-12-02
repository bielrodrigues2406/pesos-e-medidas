// Teste manual: um exemplo digitado (ou desenhado) passa pelo modelo já treinado.

import { prever } from "./api.js";
import { SERIES } from "./graficos.js";
import { comSinal, decimal, escapar, porcentagem, taxa } from "./formato.js";

const ESPERA_MS = 140; // entre a última tecla (ou traço) e o pedido ao servidor

export function desenharTeste(alvo, r) {
  const { classes, tipo, forma_imagem: forma } = r.base;
  // Um campo por coluna, como a base chegou: número ou categoria (lista de opções).
  const colunas = r.base.colunas;
  const { exemplos, minimos, maximos, valor_maximo: valorMaximo } = r.teste_manual;
  const ehImagem = tipo === "imagem";
  const ehPerceptron = r.config.modelo === "perceptron";

  let valores = exemplos[0] ? [...exemplos[0].valores] : colunas.map((c) => (c.tipo === "numero" ? 0 : c.opcoes[0]));
  const valido = (valor, i) => (colunas[i].tipo === "numero" ? Number.isFinite(valor) : colunas[i].opcoes.includes(valor));
  let exemploAtual = exemplos[0] ?? null; // some quando o usuário mexe em algum valor
  let veioDeFoto = false; // para a nota dizer "foto sua" em vez de "desenho seu"
  let pedido = 0;
  let espera = null;
  let vivo = true;

  alvo.innerHTML = `
    <div class="testar">
      <div class="testar__entrada">
        <div class="testar__exemplos">
          <span class="testar__rotulo" id="testar-exemplos">Começar de um exemplo do teste</span>
          <div class="testar__fichas" role="group" aria-labelledby="testar-exemplos">
            ${exemplos.map((ex, i) => `
              <button type="button" class="testar__ficha" data-exemplo="${i}" aria-pressed="false">
                <span class="testar__cor" style="background:${SERIES[ex.classe % SERIES.length]}" aria-hidden="true"></span>${escapar(classes[ex.classe])}
              </button>`).join("")}
            ${ehImagem ? `<button type="button" class="testar__ficha testar__ficha--limpar" data-limpar>Limpar</button>` : ""}
          </div>
        </div>
        ${ehImagem ? `
        <div class="desenho">
          ${telaDeDesenho(forma)}
          <div class="desenho__lado">
            <label class="testar__ficha testar__ficha--foto">
              <svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 6.5h3l1.5-2h4l1.5 2h3v9h-13z"/><circle cx="10" cy="10.5" r="2.8"/></svg>
              Usar uma foto
              <input type="file" accept="image/*" class="sr-only" data-foto>
            </label>
            <figure class="desenho__foto" hidden>
              <img alt="Foto enviada, antes de reduzir">
              <figcaption>Sua foto. Na grade, o que a rede recebe: ${forma.join("×")} pixels. Dá para retocar com o pincel.</figcaption>
            </figure>
            <p class="campo__aviso" data-aviso-foto hidden></p>
            <p class="testar__dica">Arraste na grade para desenhar; comece num pixel aceso para apagar. Pelo teclado, use as setas e Espaço. Também dá para soltar uma foto em cima da grade.</p>
          </div>
        </div>` : camposTabulares(colunas, minimos, maximos)}
      </div>
      <div class="previsao" id="previsao">
        <p class="previsao__rotulo">O modelo diz</p>
        <p class="previsao__classe" id="previsao-classe">…</p>
        <p class="previsao__nota" id="previsao-nota"></p>
        <ol class="previsao__barras" id="previsao-barras" aria-label="${ehPerceptron ? "Saída de cada neurônio" : "Probabilidade de cada classe"}"></ol>
        <p class="previsao__regra">${regra(r)}</p>
        <p class="previsao__aviso" id="previsao-aviso" hidden></p>
        <p class="sr-only" id="previsao-anuncio" aria-live="polite"></p>
      </div>
    </div>`;

  const el = {
    classe: alvo.querySelector("#previsao-classe"),
    nota: alvo.querySelector("#previsao-nota"),
    barras: alvo.querySelector("#previsao-barras"),
    aviso: alvo.querySelector("#previsao-aviso"),
    anuncio: alvo.querySelector("#previsao-anuncio"),
    previsao: alvo.querySelector("#previsao"),
  };

  // --------------------------------------------------------------- entrada

  const campos = [...alvo.querySelectorAll("[data-atributo]")];
  const pixels = [...alvo.querySelectorAll("[data-pixel]")];

  function mostrarValores() {
    campos.forEach((campo) => {
      const i = Number(campo.dataset.atributo);
      campo.value = colunas[i].tipo === "numero" ? taxa(valores[i]) : valores[i];
      marcarCampo(campo, i);
    });
    pixels.forEach((p, i) => pintarPixel(p, valores[i]));
    alvo.querySelectorAll("[data-exemplo]").forEach((b) => {
      b.setAttribute("aria-pressed", String(exemploAtual === exemplos[Number(b.dataset.exemplo)]));
    });
  }

  function marcarCampo(campo, i) {
    if (colunas[i].tipo !== "numero") return;
    const valor = valores[i];
    const fora = Number.isFinite(valor) && (valor < minimos[i] || valor > maximos[i]);
    campo.closest(".testar__campo").classList.toggle("testar__campo--fora", fora);
    campo.setAttribute("aria-invalid", String(!Number.isFinite(valor)));
  }

  function pintarPixel(p, valor) {
    const nivel = Math.max(0, Math.min(1, valor / valorMaximo));
    p.style.setProperty("--nivel", nivel.toFixed(3));
    p.setAttribute("aria-label", `Linha ${Number(p.dataset.linha) + 1}, coluna ${Number(p.dataset.coluna) + 1}: ${nivel > 0.5 ? "aceso" : nivel > 0 ? "fraco" : "apagado"}`);
  }

  alvo.querySelectorAll("[data-exemplo]").forEach((botao) => botao.addEventListener("click", () => {
    exemploAtual = exemplos[Number(botao.dataset.exemplo)];
    valores = [...exemploAtual.valores];
    mostrarValores();
    pedirPrevisao(0);
  }));
  alvo.querySelector("[data-limpar]")?.addEventListener("click", () => {
    exemploAtual = null;
    valores = valores.map(() => 0);
    mostrarValores();
    pedirPrevisao(0);
  });

  campos.forEach((campo) => campo.addEventListener(campo.tagName === "SELECT" ? "change" : "input", () => {
    const i = Number(campo.dataset.atributo);
    if (campo.tagName === "SELECT") {
      valores[i] = campo.value;
    } else {
      const texto = campo.value.trim().replace(",", ".");
      valores[i] = texto === "" || texto === "-" ? NaN : Number(texto);
    }
    exemploAtual = null;
    alvo.querySelectorAll("[data-exemplo]").forEach((b) => b.setAttribute("aria-pressed", "false"));
    marcarCampo(campo, i);
    pedirPrevisao();
  }));

  if (ehImagem) {
    ligarDesenho();
    ligarFoto();
  }

  // Foto de um dígito escrito no papel: vira a mesma grade da base, no navegador mesmo.
  function ligarFoto() {
    const campo = alvo.querySelector("[data-foto]");
    const figura = alvo.querySelector(".desenho__foto");
    const aviso = alvo.querySelector("[data-aviso-foto]");
    const tela = alvo.querySelector(".tela");

    async function usar(arquivo) {
      aviso.hidden = true;
      if (!arquivo || !arquivo.type.startsWith("image/")) {
        aviso.textContent = "Escolha um arquivo de imagem (JPG, PNG…).";
        aviso.hidden = false;
        return;
      }
      try {
        const imagem = await carregarImagem(arquivo);
        valores = reduzirFoto(imagem, forma, valorMaximo);
        veioDeFoto = true;
        const img = figura.querySelector("img");
        if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
        img.src = URL.createObjectURL(arquivo);
        figura.hidden = false;
        exemploAtual = null;
        mostrarValores();
        pedirPrevisao(0);
      } catch (erro) {
        aviso.textContent = erro.message;
        aviso.hidden = false;
      }
    }

    campo.addEventListener("change", () => {
      usar(campo.files[0]);
      campo.value = ""; // a mesma foto de novo também dispara
    });
    tela.addEventListener("dragover", (evento) => {
      evento.preventDefault();
      tela.classList.add("tela--soltando");
    });
    tela.addEventListener("dragleave", () => tela.classList.remove("tela--soltando"));
    tela.addEventListener("drop", (evento) => {
      evento.preventDefault();
      tela.classList.remove("tela--soltando");
      usar(evento.dataTransfer.files[0]);
    });
  }

  // Pincel macio, como os dígitos da base: o pixel tocado acende inteiro e os vizinhos
  // ganham um pouco de tinta. Começar num pixel aceso troca o pincel por borracha.
  function ligarDesenho() {
    const [linhasN, colunasN] = forma;
    const tela = alvo.querySelector(".tela");
    let modo = null;

    const aplicar = (indice) => {
      const l = Math.floor(indice / colunasN);
      const c = indice % colunasN;
      if (modo === "apagar") {
        valores[indice] = 0;
      } else {
        valores[indice] = valorMaximo;
        for (const [dl, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const ll = l + dl;
          const cc = c + dc;
          if (ll < 0 || cc < 0 || ll >= linhasN || cc >= colunasN) continue;
          const vizinho = ll * colunasN + cc;
          valores[vizinho] = Math.max(valores[vizinho], Math.round(valorMaximo * 0.35));
        }
      }
      exemploAtual = null;
      mostrarValores();
      pedirPrevisao();
    };

    const indiceSob = (evento) => {
      const alvoToque = document.elementFromPoint(evento.clientX, evento.clientY)?.closest("[data-pixel]");
      return alvoToque && tela.contains(alvoToque) ? Number(alvoToque.dataset.pixel) : null;
    };

    tela.addEventListener("pointerdown", (evento) => {
      const i = indiceSob(evento);
      if (i == null) return;
      evento.preventDefault();
      tela.setPointerCapture(evento.pointerId);
      modo = valores[i] > valorMaximo / 2 ? "apagar" : "pintar";
      aplicar(i);
    });
    tela.addEventListener("pointermove", (evento) => {
      if (!modo) return;
      const i = indiceSob(evento);
      if (i != null && (modo === "apagar" ? valores[i] > 0 : valores[i] < valorMaximo)) aplicar(i);
    });
    const soltar = () => (modo = null);
    tela.addEventListener("pointerup", soltar);
    tela.addEventListener("pointercancel", soltar);

    // Teclado: um único pixel na ordem de tabulação, as setas movem o foco.
    let ativo = 0;
    const focar = (i) => {
      pixels[ativo].tabIndex = -1;
      ativo = i;
      pixels[ativo].tabIndex = 0;
      pixels[ativo].focus();
    };
    tela.addEventListener("keydown", (evento) => {
      const passos = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: colunasN, ArrowUp: -colunasN };
      if (evento.key in passos) {
        evento.preventDefault();
        const proximo = ativo + passos[evento.key];
        const mesmaLinha = Math.floor(proximo / colunasN) === Math.floor(ativo / colunasN);
        if (proximo >= 0 && proximo < pixels.length && (Math.abs(passos[evento.key]) !== 1 || mesmaLinha)) focar(proximo);
      } else if (evento.key === " " || evento.key === "Enter") {
        evento.preventDefault();
        modo = valores[ativo] > valorMaximo / 2 ? "apagar" : "pintar";
        aplicar(ativo);
        modo = null;
      }
    });
    pixels[0].tabIndex = 0;
  }

  // --------------------------------------------------------------- previsão

  function pedirPrevisao(atraso = ESPERA_MS) {
    clearTimeout(espera);
    if (!valores.every(valido)) {
      el.previsao.classList.add("previsao--parada");
      el.nota.textContent = "Preencha todos os campos com números para ver a previsão.";
      return;
    }
    espera = setTimeout(async () => {
      const meu = ++pedido;
      const origem = exemploAtual;
      el.previsao.setAttribute("aria-busy", "true");
      try {
        const resposta = await prever(r.id, valores);
        if (!vivo || meu !== pedido) return;
        mostrarPrevisao(resposta, origem);
      } catch (erro) {
        if (!vivo || meu !== pedido) return;
        el.previsao.classList.add("previsao--parada");
        el.nota.textContent = erro.message;
      } finally {
        if (meu === pedido) el.previsao.removeAttribute("aria-busy");
      }
    }, atraso);
  }

  function mostrarPrevisao(p, origem) {
    el.previsao.classList.remove("previsao--parada");
    const mudou = el.classe.textContent !== p.nome;
    el.classe.textContent = p.nome;
    el.classe.style.setProperty("--cor-classe", SERIES[p.classe % SERIES.length]);
    if (mudou && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.classe.animate([
        { opacity: 0, transform: "translateY(0.25em)" },
        { opacity: 1, transform: "translateY(0)" },
      ], { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }

    if (origem) {
      const acertou = origem.classe === p.classe;
      el.nota.innerHTML = acertou
        ? `<span class="previsao__selo previsao__selo--certo">Acertou</span> Este exemplo do teste é mesmo ${escapar(classes[origem.classe])}.`
        : `<span class="previsao__selo previsao__selo--errado">Errou</span> Este exemplo do teste é ${escapar(classes[origem.classe])}.`;
    } else {
      el.nota.textContent = !ehImagem
        ? "Valores seus: não há classe real para comparar."
        : veioDeFoto ? "Foto sua: não há classe real para comparar." : "Desenho seu: não há classe real para comparar.";
    }

    desenharBarras(p);

    el.aviso.hidden = !p.fora_da_faixa.length;
    if (p.fora_da_faixa.length) {
      el.aviso.textContent = `Fora da faixa vista no treino: ${p.fora_da_faixa.join(", ")}. O modelo responde, mas está extrapolando.`;
    }

    const confianca = p.probabilidades ? `, ${porcentagem(p.probabilidades[p.classe])}` : "";
    el.anuncio.textContent = `Previsão: ${p.nome}${confianca}.`;
  }

  function desenharBarras(p) {
    let linhas;
    if (p.probabilidades) {
      linhas = p.probabilidades.map((valor, c) => ({
        nome: classes[c], cor: c, fracao: valor, texto: porcentagem(valor), detalhe: "",
        vencedora: c === p.classe,
      }));
    } else {
      // Perceptron: a barra mostra f(z) entre o alvo negativo e o positivo da ativação.
      const [neg, pos] = r.perceptron.alvos;
      linhas = p.neuronios.map((n) => ({
        nome: n.nome, cor: classes.indexOf(n.nome), fracao: (n.saida - neg) / (pos - neg),
        texto: decimal(n.saida, 3), detalhe: `z ${comSinal(n.z, 3)}`,
        vencedora: n.nome === p.nome,
      }));
    }
    // Reaproveita as linhas existentes para a barra deslizar em vez de piscar.
    if (el.barras.children.length !== linhas.length) {
      el.barras.innerHTML = linhas.map(() => `
        <li class="previsao__linha">
          <span class="previsao__nome"></span>
          <span class="previsao__trilho"><span class="previsao__barra"></span></span>
          <span class="previsao__valor num"></span>
        </li>`).join("");
    }
    linhas.forEach((linha, i) => {
      const li = el.barras.children[i];
      li.classList.toggle("previsao__linha--vencedora", linha.vencedora);
      li.querySelector(".previsao__nome").textContent = linha.nome;
      const barra = li.querySelector(".previsao__barra");
      barra.style.setProperty("--fracao", Math.max(0, Math.min(1, linha.fracao)).toFixed(4));
      barra.style.setProperty("--cor-classe", SERIES[Math.max(0, linha.cor) % SERIES.length]);
      li.querySelector(".previsao__valor").innerHTML = linha.detalhe
        ? `${escapar(linha.texto)} <span class="previsao__z">${escapar(linha.detalhe)}</span>`
        : escapar(linha.texto);
    });
  }

  mostrarValores();
  pedirPrevisao(0);

  return {
    desligar() {
      vivo = false;
      clearTimeout(espera);
    },
  };
}

function camposTabulares(colunas, minimos, maximos) {
  return `
    <div class="testar__campos">
      ${colunas.map((coluna, i) => coluna.tipo === "numero" ? `
        <label class="testar__campo">
          <span class="testar__nome" title="${escapar(coluna.nome)}">${escapar(coluna.nome)}</span>
          <input class="entrada testar__entrada-numero" data-atributo="${i}" inputmode="decimal" autocomplete="off" spellcheck="false">
          <span class="testar__faixa">treino: ${escapar(taxa(Number(minimos[i].toFixed(4))))} a ${escapar(taxa(Number(maximos[i].toFixed(4))))}</span>
        </label>` : `
        <label class="testar__campo">
          <span class="testar__nome" title="${escapar(coluna.nome)}">${escapar(coluna.nome)}</span>
          <select class="entrada testar__entrada-numero" data-atributo="${i}">
            ${coluna.opcoes.map((opcao) => `<option value="${escapar(opcao)}">${escapar(opcao)}</option>`).join("")}
          </select>
          <span class="testar__faixa">${coluna.opcoes.length} opções</span>
        </label>`).join("")}
    </div>`;
}

function carregarImagem(arquivo) {
  return new Promise((resolver, rejeitar) => {
    const img = new Image();
    const url = URL.createObjectURL(arquivo);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolver(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rejeitar(new Error("Não consegui abrir essa imagem."));
    };
    img.src = url;
  });
}

const SEM_TRACO = "Não achei o traço do dígito. Use papel liso, caneta escura e boa luz.";

/**
 * Leva uma foto ao formato da base de dígitos (traço claro sobre fundo escuro, 0 a 16):
 * 1. tons de cinza; o traço é o que difere do fundo, medido na borda da foto;
 * 2. tira o fundo e o ruído, e estica o contraste do traço;
 * 3. recorta o dígito pela caixa do traço, num quadrado com margem, centralizado;
 * 4. reduz pela média de blocos 4×4, como a base original fez de 32×32 para 8×8.
 */
export function reduzirFoto(imagem, [linhasN, colunasN], valorMaximo) {
  const LADO = 256;
  const escala = Math.min(1, LADO / Math.max(imagem.naturalWidth || imagem.width, imagem.naturalHeight || imagem.height));
  const largura = Math.max(1, Math.round((imagem.naturalWidth || imagem.width) * escala));
  const altura = Math.max(1, Math.round((imagem.naturalHeight || imagem.height) * escala));
  const fonte = document.createElement("canvas");
  fonte.width = largura;
  fonte.height = altura;
  const ctx = fonte.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(imagem, 0, 0, largura, altura);
  const { data } = ctx.getImageData(0, 0, largura, altura);

  const luz = new Float32Array(largura * altura);
  for (let i = 0; i < luz.length; i++) {
    luz[i] = (0.2126 * data[4 * i] + 0.7152 * data[4 * i + 1] + 0.0722 * data[4 * i + 2]) / 255;
  }
  // O fundo é a mediana da borda; papel claro com tinta escura é o comum, quadro negro também serve.
  const borda = [];
  for (let x = 0; x < largura; x++) borda.push(luz[x], luz[(altura - 1) * largura + x]);
  for (let y = 0; y < altura; y++) borda.push(luz[y * largura], luz[y * largura + largura - 1]);
  borda.sort((a, b) => a - b);
  const fundo = borda[Math.floor(borda.length / 2)];
  const tinta = new Float32Array(luz.length);
  for (let i = 0; i < luz.length; i++) tinta[i] = Math.max(0, fundo > 0.5 ? fundo - luz[i] : luz[i] - fundo);

  const ordenada = Float32Array.from(tinta).sort();
  // Percentil alto, não o máximo: um traço fino de caneta ocupa menos de 1% da foto.
  const forte = ordenada[Math.floor(ordenada.length * 0.998)];
  if (!(forte >= 0.12)) throw new Error(SEM_TRACO);
  for (let i = 0; i < tinta.length; i++) {
    const v = tinta[i] / forte;
    tinta[i] = v < 0.3 ? 0 : Math.min(1, (v - 0.3) / 0.6);
  }

  let x0 = largura;
  let y0 = altura;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      if (tinta[y * largura + x] > 0.25) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  }
  if (x1 < 0) throw new Error(SEM_TRACO);

  // Recorte em volta do traço, com folga de 15%: os dígitos da base quase encostam na borda.
  // Um dígito estreito (o 1) não fica com uma coluna só: na base ele ocupa metade da largura,
  // então a janela horizontal tem no mínimo 45% da vertical e o traço se alarga com ela.
  const ladoY = Math.max(x1 - x0 + 1, y1 - y0 + 1) * 1.15;
  const ladoX = Math.max((x1 - x0 + 1) * 1.15, Math.min(ladoY, (y1 - y0 + 1) * 1.15 * 0.45));
  const cx = (x0 + x1 + 1) / 2;
  const cy = (y0 + y1 + 1) / 2;
  const sub = 4;
  const alvoW = colunasN * sub;
  const alvoH = linhasN * sub;
  const amostra = new Float32Array(alvoW * alvoH);
  for (let y = 0; y < alvoH; y++) {
    for (let x = 0; x < alvoW; x++) {
      const px = Math.floor(cx - ladoX / 2 + ((x + 0.5) / alvoW) * ladoX);
      const py = Math.floor(cy - ladoY / 2 + ((y + 0.5) / alvoH) * ladoY);
      amostra[y * alvoW + x] = px >= 0 && py >= 0 && px < largura && py < altura ? tinta[py * largura + px] : 0;
    }
  }
  // Traço de caneta é fino perto do tamanho do dígito; nos dígitos da base ele tem ~1/8 da
  // largura. Engrossar (máximo na vizinhança 3×3 da grade 4× maior) aproxima essa espessura.
  const grosso = new Float32Array(amostra.length);
  for (let y = 0; y < alvoH; y++) {
    for (let x = 0; x < alvoW; x++) {
      let maior = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && xx >= 0 && yy < alvoH && xx < alvoW) maior = Math.max(maior, amostra[yy * alvoW + xx]);
        }
      }
      grosso[y * alvoW + x] = maior;
    }
  }
  // Média de cada bloco 4×4, como a base original fez de 32×32 para 8×8.
  const valores = [];
  for (let l = 0; l < linhasN; l++) {
    for (let c = 0; c < colunasN; c++) {
      let soma = 0;
      for (let dy = 0; dy < sub; dy++) {
        for (let dx = 0; dx < sub; dx++) soma += grosso[(l * sub + dy) * alvoW + c * sub + dx];
      }
      valores.push(Math.round(Math.min(1, (soma / (sub * sub)) * 1.25) * valorMaximo));
    }
  }
  return valores;
}

function telaDeDesenho([linhasN, colunasN]) {
  let celulas = "";
  for (let l = 0; l < linhasN; l++) {
    for (let c = 0; c < colunasN; c++) {
      celulas += `<button type="button" class="tela__pixel" data-pixel="${l * colunasN + c}" data-linha="${l}" data-coluna="${c}" tabindex="-1"></button>`;
    }
  }
  return `<div class="tela" style="--colunas:${colunasN}" role="group" aria-label="Imagem ${linhasN}×${colunasN} para desenhar">${celulas}</div>`;
}

function regra(r) {
  if (r.config.modelo !== "perceptron") {
    return "A classe prevista é a de maior probabilidade na saída softmax, com os pesos do fim do treino.";
  }
  const { classes } = r.base;
  if (classes.length === 2) {
    return `Um único neurônio decide: <i class="mat">z</i> ≥ 0 dá ${escapar(classes[1])}; <i class="mat">z</i> &lt; 0 dá ${escapar(classes[0])}.`;
  }
  return "Um neurônio por classe, um contra todos: vence o de maior entrada líquida <i class=\"mat\">z</i>.";
}
