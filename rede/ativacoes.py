"""Funções de ativação e suas derivadas em relação à entrada líquida z."""

from dataclasses import dataclass
from typing import Callable, Optional

import numpy as np

INCLINACAO_LEAKY = 0.01


def _sigmoide(z: np.ndarray) -> np.ndarray:
    # Forma estável: evita overflow de exp para |z| grande.
    saida = np.empty_like(z, dtype=float)
    positivo = z >= 0
    saida[positivo] = 1.0 / (1.0 + np.exp(-z[positivo]))
    exp_z = np.exp(z[~positivo])
    saida[~positivo] = exp_z / (1.0 + exp_z)
    return saida


def _derivada_sigmoide(z: np.ndarray) -> np.ndarray:
    s = _sigmoide(z)
    return s * (1.0 - s)


@dataclass(frozen=True)
class Ativacao:
    chave: str
    nome: str
    funcao: Callable[[np.ndarray], np.ndarray]
    derivada: Optional[Callable[[np.ndarray], np.ndarray]]
    # Valores-alvo usados pelo Perceptron para "não é a classe" e "é a classe".
    alvo_negativo: float = 0.0
    alvo_positivo: float = 1.0

    @property
    def diferenciavel(self) -> bool:
        return self.derivada is not None


ATIVACOES = {
    "degrau": Ativacao(
        chave="degrau",
        nome="Degrau",
        funcao=lambda z: (z >= 0).astype(float),
        derivada=None,
    ),
    "sigmoide": Ativacao(
        chave="sigmoide",
        nome="Sigmoide",
        funcao=_sigmoide,
        derivada=lambda z: _derivada_sigmoide(z),
    ),
    "tanh": Ativacao(
        chave="tanh",
        nome="Tanh",
        funcao=np.tanh,
        derivada=lambda z: 1.0 - np.tanh(z) ** 2,
        alvo_negativo=-1.0,
    ),
    "relu": Ativacao(
        chave="relu",
        nome="ReLU",
        funcao=lambda z: np.maximum(z, 0.0),
        derivada=lambda z: (z > 0).astype(float),
    ),
    "leaky_relu": Ativacao(
        chave="leaky_relu",
        nome="Leaky ReLU",
        funcao=lambda z: np.where(z > 0, z, INCLINACAO_LEAKY * z),
        derivada=lambda z: np.where(z > 0, 1.0, INCLINACAO_LEAKY),
    ),
}


def obter(chave: str) -> Ativacao:
    return ATIVACOES[chave]


def softmax(z: np.ndarray) -> np.ndarray:
    deslocado = z - z.max(axis=1, keepdims=True)
    exp_z = np.exp(deslocado)
    return exp_z / exp_z.sum(axis=1, keepdims=True)


def entropia_cruzada(probabilidades: np.ndarray, rotulos: np.ndarray) -> float:
    n = len(rotulos)
    corretas = probabilidades[np.arange(n), rotulos]
    return float(-np.mean(np.log(np.clip(corretas, 1e-12, 1.0))))
