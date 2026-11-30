"""Perceptron de uma camada, implementado em NumPy.

- Duas classes: um único neurônio de saída.
- Mais de duas classes: um neurônio por classe (um contra todos); a classe
  prevista é a do neurônio com maior entrada líquida.

Regras de ajuste, com ``erro = t - y`` calculado por amostra:
- degrau: regra clássica, ``w <- w + eta * erro * x`` e ``b <- b + eta * erro``;
- sigmoide e tanh: regra delta, ``w <- w + eta * erro * f'(z) * x``.
Com lote maior que 1, aplica-se a média das contribuições das amostras do lote.
"""

import numpy as np

from .ativacoes import Ativacao


class Perceptron:
    def __init__(self, n_entradas: int, n_classes: int, ativacao: Ativacao, taxa: float, semente: int):
        self.ativacao = ativacao
        self.taxa = taxa
        self.n_classes = n_classes
        self.n_saidas = 1 if n_classes == 2 else n_classes

        rng = np.random.default_rng(semente)
        self.W = rng.uniform(-0.5, 0.5, size=(self.n_saidas, n_entradas))
        self.b = np.zeros(self.n_saidas)
        self.primeira_atualizacao = None
        self._n_ajustes = 0

    def parametros(self) -> list:
        return [(self.W, self.b)]

    def entrada_liquida(self, X: np.ndarray) -> np.ndarray:
        return X @ self.W.T + self.b

    def saida(self, X: np.ndarray) -> np.ndarray:
        return self.ativacao.funcao(self.entrada_liquida(X))

    def alvos(self, y: np.ndarray) -> np.ndarray:
        if self.n_saidas == 1:
            positivos = (y == 1)[:, None]
        else:
            positivos = y[:, None] == np.arange(self.n_saidas)[None, :]
        return np.where(positivos, self.ativacao.alvo_positivo, self.ativacao.alvo_negativo)

    def prever(self, X: np.ndarray) -> np.ndarray:
        # Toda ativação aqui é monótona, então comparar z equivale a comparar f(z)
        # e evita empates quando o degrau satura várias saídas em 1.
        z = self.entrada_liquida(X)
        if self.n_saidas == 1:
            return (z[:, 0] >= 0).astype(int)
        return np.argmax(z, axis=1)

    def perda(self, X: np.ndarray, y: np.ndarray) -> float:
        """Erro quadrático médio entre a saída do neurônio e o alvo."""
        return float(np.mean((self.alvos(y) - self.saida(X)) ** 2))

    def avaliar(self, X: np.ndarray, y: np.ndarray) -> tuple:
        """Perda e classes previstas com uma única propagação."""
        z = self.entrada_liquida(X)
        perda = float(np.mean((self.alvos(y) - self.ativacao.funcao(z)) ** 2))
        previsto = (z[:, 0] >= 0).astype(int) if self.n_saidas == 1 else np.argmax(z, axis=1)
        return perda, previsto

    def ajustar(self, X: np.ndarray, y: np.ndarray) -> None:
        z = self.entrada_liquida(X)
        saida = self.ativacao.funcao(z)
        alvo = self.alvos(y)
        erro = alvo - saida

        if self.ativacao.diferenciavel:
            sinal = erro * self.ativacao.derivada(z)
        else:
            sinal = erro

        delta_W = self.taxa * (sinal.T @ X) / len(X)
        delta_b = self.taxa * sinal.mean(axis=0)

        # Guarda o primeiro ajuste, conta por conta, quando ele vem de uma única
        # amostra (lote = 1): é o caso que dá para conferir à mão.
        primeiro_ajuste = self._n_ajustes == 0
        if primeiro_ajuste and len(X) == 1:
            self.primeira_atualizacao = {
                "x": X[0].copy(),
                "classe": int(y[0]),
                "z": z[0].copy(),
                "saida": saida[0].copy(),
                "alvo": alvo[0].copy(),
                "erro": erro[0].copy(),
                "derivada": None if not self.ativacao.diferenciavel else self.ativacao.derivada(z)[0].copy(),
                "W_antes": self.W.copy(),
                "b_antes": self.b.copy(),
                "delta_W": delta_W.copy(),
                "delta_b": delta_b.copy(),
            }

        self.W += delta_W
        self.b += delta_b
        self._n_ajustes += 1

        if primeiro_ajuste and self.primeira_atualizacao is not None:
            self.primeira_atualizacao["W_depois"] = self.W.copy()
            self.primeira_atualizacao["b_depois"] = self.b.copy()
