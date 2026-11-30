// Números no padrão brasileiro, com sinal explícito e o menos tipográfico (−).

const MENOS = "−";

// O sinal segue o valor já arredondado: −0,0001 com 3 casas é 0,000, não −0,000.
function arredondar(valor, casas) {
  return Number(valor.toFixed(casas));
}

export function decimal(valor, casas = 3) {
  if (valor == null || Number.isNaN(valor)) return "—";
  if (!Number.isFinite(valor)) return valor > 0 ? "∞" : `${MENOS}∞`;
  const arredondado = arredondar(valor, casas);
  const texto = Math.abs(arredondado).toLocaleString("pt-BR", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
  return arredondado < 0 ? MENOS + texto : texto;
}

// Sinal explícito para positivos; zero fica sem sinal, coerente com a classe "zero".
export function comSinal(valor, casas = 3) {
  if (valor == null || Number.isNaN(valor)) return "—";
  const texto = decimal(valor, casas);
  if (texto.startsWith(MENOS) || !Number.isFinite(valor) && valor < 0) return texto;
  return Number.isFinite(valor) && arredondar(valor, casas) === 0 ? texto : "+" + texto;
}

export function porcentagem(fracao, casas = 1) {
  return decimal(fracao * 100, casas) + "%";
}

export function inteiro(valor) {
  return Number(valor).toLocaleString("pt-BR");
}

export function segundos(valor) {
  if (valor < 1) return decimal(valor * 1000, 0) + " ms";
  return decimal(valor, valor < 10 ? 2 : 1) + " s";
}

// Casas suficientes para distinguir valores de ordem de grandeza diferente.
export function compacto(valor) {
  const abs = Math.abs(valor);
  if (abs !== 0 && abs < 0.001) {
    const [mantissa, expoente] = valor.toExponential(1).split("e");
    return `${decimal(Number(mantissa), 1)}×10${sobrescrito(Number(expoente))}`;
  }
  if (abs >= 100) return decimal(valor, 0);
  if (abs >= 10) return decimal(valor, 1);
  return decimal(valor, abs >= 1 ? 2 : 3);
}

function sobrescrito(n) {
  const mapa = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
  return String(n).split("").map((c) => mapa[c] ?? c).join("");
}

export function classeDoSinal(valor, casas = 3) {
  const arredondado = Number.isFinite(valor) ? arredondar(valor, casas) : valor;
  if (arredondado > 0) return "pos";
  if (arredondado < 0) return "neg";
  return "zero";
}

export function escapar(texto) {
  return String(texto)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Maior módulo entre listas aninhadas, sem espalhar argumentos: Math.max(...lista)
// estoura a pilha do navegador com dezenas de milhares de pesos (MLP 256 × 256).
export function maiorModulo(...listas) {
  let maior = 0;
  const visitar = (valor) => {
    if (Array.isArray(valor)) {
      for (const item of valor) visitar(item);
    } else if (Number.isFinite(valor)) {
      const modulo = Math.abs(valor);
      if (modulo > maior) maior = modulo;
    }
  };
  listas.forEach(visitar);
  return maior || 1e-12;
}

// "16, 8 e 4" em vez de "16 e 8 e 4".
export function listaPt(itens) {
  const lista = itens.map(String);
  return lista.length > 1 ? `${lista.slice(0, -1).join(", ")} e ${lista.at(-1)}` : lista[0] ?? "";
}

export function plural(n, singular, pluralTexto) {
  return `${inteiro(n)} ${Number(n) === 1 ? singular : pluralTexto}`;
}

// Taxa de aprendizado como foi digitada: 1e-7 vira "0,0000001", nunca "0".
export function taxa(valor) {
  return Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 12, useGrouping: false });
}
