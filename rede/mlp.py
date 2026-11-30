"""Perceptron multicamadas em NumPy, treinado por retropropagação.

Camadas ocultas usam a ativação escolhida; a saída usa softmax com entropia
cruzada. A implementação é própria (e não MLPClassifier) para aceitar Leaky ReLU
e expor os pesos de cada camada no mesmo formato do Perceptron: uma linha de
``W`` por neurônio.
"""

import numpy as np

from .ativacoes import Ativacao, entropia_cruzada, softmax


def inicializar(rng, n_entradas: int, n_saidas: int, ativacao: str) -> np.ndarray:
    """He para ReLU e Leaky ReLU; Xavier (Glorot) para sigmoide e tanh."""
    if ativacao in ("relu", "leaky_relu"):
        desvio = np.sqrt(2.0 / n_entradas)
    else:
        desvio = np.sqrt(2.0 / (n_entradas + n_saidas))
    return rng.normal(0.0, desvio, size=(n_saidas, n_entradas))


class MLP:
    def __init__(self, n_entradas: int, ocultas: list, n_classes: int, ativacao: Ativacao, taxa: float, semente: int):
        if ativacao.derivada is None:
            raise ValueError("A MLP precisa de uma ativação diferenciável.")
        self.ativacao = ativacao
        self.taxa = taxa
        self.n_classes = n_classes

        rng = np.random.default_rng(semente)
        tamanhos = [n_entradas, *ocultas, n_classes]
        pares = list(zip(tamanhos[:-1], tamanhos[1:]))
        # Ocultas seguem a ativação escolhida; a saída alimenta o softmax e usa Xavier.
        self.W = [
            inicializar(rng, a, b, ativacao.chave if i < len(pares) - 1 else "sigmoide")
            for i, (a, b) in enumerate(pares)
        ]
        self.b = [np.zeros(b) for b in tamanhos[1:]]

    def parametros(self) -> list:
        return list(zip(self.W, self.b))

    def _propagar(self, X: np.ndarray):
        """Devolve as entradas líquidas z e as saídas a de cada camada (a[0] = X)."""
        saidas, liquidas = [X], []
        for i, (W, b) in enumerate(zip(self.W, self.b)):
            z = saidas[-1] @ W.T + b
            liquidas.append(z)
            ultima = i == len(self.W) - 1
            saidas.append(softmax(z) if ultima else self.ativacao.funcao(z))
        return liquidas, saidas

    def probabilidades(self, X: np.ndarray) -> np.ndarray:
        return self._propagar(X)[1][-1]

    def prever(self, X: np.ndarray) -> np.ndarray:
        return np.argmax(self.probabilidades(X), axis=1)

    def perda(self, X: np.ndarray, y: np.ndarray) -> float:
        return entropia_cruzada(self.probabilidades(X), y)

    def avaliar(self, X: np.ndarray, y: np.ndarray) -> tuple:
        probabilidades = self.probabilidades(X)
        return entropia_cruzada(probabilidades, y), np.argmax(probabilidades, axis=1)

    def gradientes(self, X: np.ndarray, y: np.ndarray):
        liquidas, saidas = self._propagar(X)
        n = len(X)
        alvo = np.zeros_like(saidas[-1])
        alvo[np.arange(n), y] = 1.0

        # Softmax + entropia cruzada: o erro na saída é simplesmente p - alvo.
        delta = (saidas[-1] - alvo) / n
        grad_W, grad_b = [None] * len(self.W), [None] * len(self.W)
        for camada in reversed(range(len(self.W))):
            grad_W[camada] = delta.T @ saidas[camada]
            grad_b[camada] = delta.sum(axis=0)
            if camada > 0:
                delta = (delta @ self.W[camada]) * self.ativacao.derivada(liquidas[camada - 1])
        return grad_W, grad_b

    def ajustar(self, X: np.ndarray, y: np.ndarray) -> None:
        grad_W, grad_b = self.gradientes(X, y)
        for camada in range(len(self.W)):
            self.W[camada] -= self.taxa * grad_W[camada]
            self.b[camada] -= self.taxa * grad_b[camada]
