// Abertura: as letras do título caem como pesos, a agulha reage a cada pouso e a
// narrativa surge palavra por palavra. "Abrir a bancada" sobe a abertura como cortina.

const REPOUSO = 139; // ângulo da agulha sobre a escala, em graus
const CHAVE_VISTA = "pesos-e-medidas:abertura-vista";

const reduzido = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function lerSessao() {
  try {
    return sessionStorage.getItem(CHAVE_VISTA) === "1";
  } catch {
    return false;
  }
}

function gravarSessao() {
  try {
    sessionStorage.setItem(CHAVE_VISTA, "1");
  } catch {
    // Sem armazenamento: a abertura volta a cada carregamento, sem prejuízo.
  }
}

// ------------------------------------------------------------------ agulha

// Mola amortecida: a agulha procura o alvo e oscila como o ponteiro de uma balança.
function criarAgulha(agulha, sombra) {
  let angulo = REPOUSO - 32;
  let velocidade = 0;
  let alvo = REPOUSO;
  let ponteiro = 0;
  let quadro = null;
  let ultimo = null;
  let ativo = true;

  function desenhar() {
    agulha.setAttribute("transform", `rotate(${angulo.toFixed(3)})`);
    sombra.firstElementChild.setAttribute("transform", `rotate(${angulo.toFixed(3)})`);
  }

  function passo(agora) {
    const dt = Math.min(0.033, ((agora - (ultimo ?? agora)) / 1000) || 0.016);
    ultimo = agora;
    // Respiração lenta e atenção ao ponteiro do mouse: o instrumento é sensível.
    const deriva = Math.sin(agora / 2300) * 0.5 + Math.sin(agora / 870) * 0.15;
    const destino = alvo + deriva + ponteiro * 2.4;
    const aceleracao = -38 * (angulo - destino) - 4.2 * velocidade;
    velocidade += aceleracao * dt;
    angulo += velocidade * dt;
    desenhar();
    quadro = ativo ? requestAnimationFrame(passo) : null;
  }

  if (reduzido()) {
    angulo = REPOUSO;
    desenhar();
  } else {
    quadro = requestAnimationFrame(passo);
  }

  return {
    impulso(graus) {
      if (!reduzido()) velocidade += graus * 9;
    },
    alvo(graus) {
      alvo = graus;
    },
    ponteiro(fracao) {
      ponteiro = fracao;
    },
    parar() {
      ativo = false;
      if (quadro) cancelAnimationFrame(quadro);
    },
    retomar() {
      if (reduzido() || quadro) return;
      ativo = true;
      ultimo = null;
      quadro = requestAnimationFrame(passo);
    },
  };
}

// ----------------------------------------------------------- texto em peças

function quebrarTitulo(titulo) {
  const texto = titulo.textContent.trim();
  titulo.setAttribute("aria-label", texto);
  titulo.textContent = "";
  const letras = [];
  texto.split(" ").forEach((palavra, i) => {
    if (i > 0) titulo.append(" ");
    const caixa = document.createElement("span");
    caixa.className = "abertura__palavra";
    caixa.setAttribute("aria-hidden", "true");
    for (const caractere of palavra) {
      const letra = document.createElement("span");
      letra.className = "abertura__letra";
      letra.textContent = caractere;
      caixa.append(letra);
      letras.push(letra);
    }
    titulo.append(caixa);
  });
  return letras;
}

function quebrarFrases(itens) {
  return [...itens].map((item) => {
    const palavras = item.textContent.trim().split(/\s+/);
    item.textContent = "";
    return palavras.map((palavra, i) => {
      if (i > 0) item.append(" ");
      const trecho = document.createElement("span");
      trecho.className = "abertura__trecho";
      trecho.textContent = palavra;
      item.append(trecho);
      return trecho;
    });
  });
}

const espera = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

// ------------------------------------------------------------------ início

export function iniciarAbertura({ aoEntrar }) {
  const abertura = document.getElementById("abertura");
  const titulo = abertura.querySelector(".abertura__titulo");
  const frases = abertura.querySelectorAll(".abertura__historia li");
  const acoes = abertura.querySelector(".abertura__acoes");
  const entrar = abertura.querySelector("#entrar");
  const agulha = criarAgulha(abertura.querySelector("#agulha"), abertura.querySelector("#agulha-sombra-grupo"));

  const letras = quebrarTitulo(titulo);
  const trechos = quebrarFrases(frases);
  const animacoes = [];
  let apresentando = false;

  async function apresentar() {
    if (reduzido()) {
      entrar.focus({ preventScroll: true });
      return;
    }
    apresentando = true;
    abertura.classList.add("abertura--animando");

    // Cada letra cai e pousa; o pouso empurra a agulha um pouco.
    letras.forEach((letra, i) => {
      const altura = 0.9 + ((i * 37) % 7) / 10;
      const giro = ((i * 53) % 9) - 4;
      const anim = letra.animate([
        { opacity: 0, transform: `translateY(-${altura}em) rotate(${giro}deg)` },
        { opacity: 1, transform: "translateY(0.04em) rotate(0deg)", offset: 0.78 },
        { opacity: 1, transform: "translateY(0) rotate(0deg)" },
      ], { duration: 640, delay: 260 + i * 62, easing: "cubic-bezier(0.55, 0, 0.3, 1)", fill: "both" });
      anim.finished.then(() => agulha.impulso(0.55 + (i % 3) * 0.2)).catch(() => {});
      animacoes.push(anim);
    });

    await espera(260 + letras.length * 62 + 520);

    // Narrativa: cada frase acrescenta um peso; a agulha balança e assenta.
    const toques = [3.2, -2.4, 1.6];
    for (const [i, palavras] of trechos.entries()) {
      if (!apresentando) return;
      agulha.impulso(toques[i] ?? 1);
      palavras.forEach((trecho, j) => {
        animacoes.push(trecho.animate([
          { opacity: 0, transform: "translateY(0.35em)", filter: "blur(6px)" },
          { opacity: 1, transform: "translateY(0)", filter: "blur(0)" },
        ], { duration: 560, delay: j * 34, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }));
      });
      await espera(palavras.length * 34 + 620);
    }

    animacoes.push(acoes.animate([
      { opacity: 0, transform: "translateY(10px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 520, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }));
    apresentando = false;
    entrar.focus({ preventScroll: true });
  }

  // Qualquer clique ou tecla durante a apresentação adianta tudo para o fim.
  function adiantar() {
    if (!apresentando) return;
    apresentando = false;
    animacoes.forEach((a) => a.finish());
    [...letras, ...trechos.flat(), acoes].forEach((el) => {
      el.getAnimations().forEach((a) => a.finish());
      el.style.opacity = 1;
    });
    abertura.classList.remove("abertura--animando");
    entrar.focus({ preventScroll: true });
  }

  async function sair() {
    gravarSessao();
    adiantar();
    if (reduzido()) {
      fechar();
      return;
    }
    agulha.alvo(REPOUSO + 21); // o último peso: a agulha dispara
    agulha.impulso(-6);
    letras.forEach((letra, i) => {
      letra.animate([
        { transform: "translateY(0)", opacity: 1 },
        { transform: "translateY(-0.6em)", opacity: 0 },
      ], { duration: 380, delay: i * 18, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" });
    });
    await espera(260);
    const cortina = abertura.animate([
      { transform: "translateY(0)" },
      { transform: "translateY(-100%)" },
    ], { duration: 820, easing: "cubic-bezier(0.76, 0, 0.24, 1)", fill: "forwards" });
    await cortina.finished;
    fechar();
  }

  function fechar() {
    agulha.parar();
    abertura.hidden = true;
    document.body.classList.remove("com-abertura");
    aoEntrar();
  }

  function abrir() {
    abertura.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    animacoes.length = 0;
    abertura.hidden = false;
    document.body.classList.add("com-abertura");
    agulha.alvo(REPOUSO);
    agulha.retomar();
    apresentar();
  }

  entrar.addEventListener("click", (evento) => {
    evento.stopPropagation();
    sair();
  });
  abertura.addEventListener("click", adiantar);
  abertura.addEventListener("pointermove", (evento) => {
    agulha.ponteiro((evento.clientX / window.innerWidth) * 2 - 1);
  });
  abertura.addEventListener("pointerleave", () => agulha.ponteiro(0));
  document.addEventListener("keydown", (evento) => {
    if (abertura.hidden) return;
    if (apresentando) {
      adiantar();
      if (evento.key !== "Tab") evento.preventDefault();
      return;
    }
    if (evento.key === "ArrowDown" || evento.key === "PageDown") {
      evento.preventDefault();
      sair();
    }
  });
  abertura.addEventListener("wheel", (evento) => {
    if (evento.deltaY > 30 && !apresentando) sair();
  }, { passive: true });

  if (lerSessao()) {
    abertura.hidden = true;
    document.body.classList.remove("com-abertura");
    agulha.parar();
  } else {
    apresentar();
  }

  return { abrir };
}

