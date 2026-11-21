// Números no padrão brasileiro, com sinal explícito e o menos tipográfico (−).

const MENOS = "−";

export function decimal(valor, casas = 3) {
  if (valor == null || Number.isNaN(valor)) return "—";
  const texto = Math.abs(valor).toLocaleString("pt-BR", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
  return valor < 0 && Number(texto.replace(",", ".")) !== 0 ? MENOS + texto : texto;
}

export function comSinal(valor, casas = 3) {
  if (valor == null || Number.isNaN(valor)) return "—";
  const texto = decimal(valor, casas);
  if (texto.startsWith(MENOS)) return texto;
  return "+" + texto;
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

export function classeDoSinal(valor) {
  if (valor > 0) return "pos";
  if (valor < 0) return "neg";
  return "zero";
}

export function escapar(texto) {
  return String(texto)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
