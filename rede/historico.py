"""Laço de treino comum aos modelos e registro dos parâmetros a cada época.

Todo modelo expõe ``parametros()`` como uma lista de camadas ``(W, b)``, em que
cada linha de ``W`` guarda os pesos de entrada de um neurônio (ou de um filtro,
achatado). A época 0 corresponde aos valores iniciais, antes de qualquer ajuste.
"""

from dataclasses import dataclass, field
from time import perf_counter
from typing import Optional

import numpy as np


@dataclass
class Historico:
    pesos: list = field(default_factory=list)  # [época][camada] -> W
    bias: list = field(default_factory=list)  # [época][camada] -> b
    perda_treino: list = field(default_factory=list)
    perda_teste: list = field(default_factory=list)
    acuracia_treino: list = field(default_factory=list)
    acuracia_teste: list = field(default_factory=list)
    duracao_s: float = 0.0
    divergiu_na_epoca: Optional[int] = None

    @property
    def n_epocas(self) -> int:
        return len(self.pesos) - 1

    def registrar(self, modelo, X_treino, y_treino, X_teste, y_teste) -> None:
        camadas = modelo.parametros()
        self.pesos.append([W.copy() for W, _ in camadas])
        self.bias.append([b.copy() for _, b in camadas])
        # Uma propagação por conjunto dá a perda e a previsão juntas.
        perda, previsto = modelo.avaliar(X_treino, y_treino)
        self.perda_treino.append(perda)
        self.acuracia_treino.append(acuracia(previsto, y_treino))
        perda, previsto = modelo.avaliar(X_teste, y_teste)
        self.perda_teste.append(perda)
        self.acuracia_teste.append(acuracia(previsto, y_teste))

    def norma_da_variacao(self, camada: int) -> list:
        """Norma de Frobenius de W(e) - W(e-1) para cada época e >= 1."""
        return [
            float(np.linalg.norm(self.pesos[e][camada] - self.pesos[e - 1][camada]))
            for e in range(1, len(self.pesos))
        ]

    def trajetoria(self, camada: int, neuronio: int) -> tuple:
        """Bias e pesos de um neurônio ao longo das épocas: (bias[E+1], pesos[E+1][n])."""
        bias = [float(b[camada][neuronio]) for b in self.bias]
        pesos = np.array([W[camada][neuronio].ravel() for W in self.pesos])
        return bias, pesos


def acuracia(previsto: np.ndarray, real: np.ndarray) -> float:
    return float(np.mean(previsto == real))


def treinar(modelo, X_treino, y_treino, X_teste, y_teste, epocas, lote, semente) -> Historico:
    rng = np.random.default_rng(semente)
    historico = Historico()
    inicio = perf_counter()

    historico.registrar(modelo, X_treino, y_treino, X_teste, y_teste)
    for epoca in range(1, epocas + 1):
        ordem = rng.permutation(len(X_treino))
        with np.errstate(over="ignore", invalid="ignore"):
            for inicio_lote in range(0, len(ordem), lote):
                indices = ordem[inicio_lote:inicio_lote + lote]
                modelo.ajustar(X_treino[indices], y_treino[indices])
            historico.registrar(modelo, X_treino, y_treino, X_teste, y_teste)
        # Perda infinita não volta: parar aqui poupa o resto das épocas.
        if not np.isfinite(historico.perda_treino[-1]):
            historico.divergiu_na_epoca = epoca
            break

    historico.duracao_s = perf_counter() - inicio
    return historico
