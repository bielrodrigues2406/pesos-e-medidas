// Abertura: as letras do título caem como pesos, a agulha reage a cada pouso e a
// narrativa surge palavra por palavra. "Abrir a bancada" sobe a abertura como cortina.

const REPOUSO = 139; // ângulo da agulha sobre a escala, em graus
const reduzido = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ------------------------------------------------------------------ agulha

// Mola amortecida: a agulha procura o alvo e oscila como o ponteiro de uma balança.
// Gira juntos a agulha e as duas sombras (cada uma com seu deslocamento fixo).
function criarAgulha(partes) {
  let angulo = REPOUSO - 32;
  let velocidade = 0;
  let alvo = REPOUSO;
  let ponteiro = 0;
  let quadro = null;
  let ultimo = null;
  let ativo = true;

  function desenhar() {
    const giro = `rotate(${angulo.toFixed(3)})`;
    partes.forEach((parte) => parte.setAttribute("transform", giro));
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
      quadro = null; // sem isto, retomar() acha que ainda está rodando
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
  const agulha = criarAgulha([...abertura.querySelectorAll("[data-gira]")]);

  const letras = quebrarTitulo(titulo);
  const trechos = quebrarFrases(frases);
  const animacoes = [];
  let apresentando = false;

  // O botão só recebe foco automático de quem está usando o teclado; com o mouse,
  // o anel de foco apareceria sem motivo.
  let usouTeclado = false;
  document.addEventListener("keydown", () => (usouTeclado = true), { capture: true });
  document.addEventListener("pointerdown", () => (usouTeclado = false), { capture: true });
  function focarEntrar() {
    if (usouTeclado) entrar.focus({ preventScroll: true });
  }

  // Cada apresentação ganha um número; reabrir pelo logotipo invalida a anterior,
  // que estaria esperando um setTimeout e voltaria a mexer na tela.
  let geracao = 0;

  async function apresentar() {
    const minha = ++geracao;
    if (reduzido()) {
      focarEntrar();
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
    if (minha !== geracao) return;

    // Narrativa: cada frase acrescenta um peso; a agulha balança e assenta.
    const toques = [3.2, -2.4, 1.6];
    for (const [i, palavras] of trechos.entries()) {
      if (!apresentando || minha !== geracao) return;
      agulha.impulso(toques[i] ?? 1);
      palavras.forEach((trecho, j) => {
        animacoes.push(trecho.animate([
          { opacity: 0, transform: "translateY(0.35em)", filter: "blur(6px)" },
          { opacity: 1, transform: "translateY(0)", filter: "blur(0)" },
        ], { duration: 560, delay: j * 34, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }));
      });
      await espera(palavras.length * 34 + 620);
    }
    // Pulou durante a última frase: adiantar() já mostrou tudo e cuidou do foco.
    if (!apresentando || minha !== geracao) return;

    animacoes.push(acoes.animate([
      { opacity: 0, transform: "translateY(10px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 520, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }));
    apresentando = false;
    // As animações seguram o estado final; a classe não pode sobrar para uma reabertura sem movimento.
    abertura.classList.remove("abertura--animando");
    focarEntrar();
    medir();
  }

  // Depois da narrativa a balança continua medindo: de tempos em tempos um novo
  // valor chega e a agulha procura a nova posição, oscila e assenta.
  let medicao = null;
  function medir() {
    clearTimeout(medicao);
    if (reduzido() || abertura.hidden) return;
    medicao = setTimeout(() => {
      const leitura = REPOUSO + (Math.random() * 13 - 6);
      agulha.alvo(leitura);
      agulha.impulso((Math.random() - 0.5) * 3);
      medir();
    }, 2600 + Math.random() * 2600);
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
    focarEntrar();
    medir();
  }

  let saindo = false;
  async function sair() {
    if (saindo) return; // a roda do mouse dispara vários eventos seguidos
    saindo = true;
    adiantar();
    clearTimeout(medicao);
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
    // Com o navegador sobrecarregado a animação pode atrasar; a bancada abre mesmo assim.
    await Promise.race([cortina.finished.catch(() => {}), espera(1300)]);
    fechar();
  }

  // Enquanto a abertura cobre a tela, o resto da página fica fora do Tab e do leitor de tela.
  const fundo = [...document.body.children].filter((el) => el !== abertura && el.tagName !== "SCRIPT");
  function bloquearFundo(sim) {
    fundo.forEach((el) => (el.inert = sim));
  }

  function fechar() {
    clearTimeout(medicao);
    agulha.parar();
    abertura.hidden = true;
    document.body.classList.remove("com-abertura");
    bloquearFundo(false);
    aoEntrar();
  }

  function abrir() {
    saindo = false;
    abertura.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    animacoes.length = 0;
    // adiantar() deixou opacidade fixa nas peças; sem limpar, elas não animariam de novo.
    [...letras, ...trechos.flat(), acoes].forEach((el) => el.style.removeProperty("opacity"));
    abertura.hidden = false;
    document.body.classList.add("com-abertura");
    bloquearFundo(true);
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

  // A página sempre começa pela abertura; o logotipo da bancada volta para ela.
  bloquearFundo(true);
  apresentar();

  return { abrir };
}

