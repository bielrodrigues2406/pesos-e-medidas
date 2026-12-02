"""Rede convolucional mínima em NumPy.

Convolução (F filtros k×k, passo 1, sem preenchimento) -> ativação ->
max pooling 2×2 -> camada densa com softmax. Cada filtro é tratado como um
"neurônio" da camada convolucional: seus k·k pesos ficam numa linha de ``K``.
"""

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view

from .ativacoes import Ativacao, entropia_cruzada, softmax
from .mlp import inicializar


class CNN:
    def __init__(self, forma_imagem: tuple, n_filtros: int, kernel: int, n_classes: int,
                 ativacao: Ativacao, taxa: float, semente: int):
        if ativacao.derivada is None:
            raise ValueError("A CNN precisa de uma ativação diferenciável.")
        altura, largura = forma_imagem
        if kernel > min(altura, largura) - 1:
            raise ValueError("O kernel precisa ser menor que a imagem.")
        self.forma_imagem = forma_imagem
        self.kernel = kernel
        self.ativacao = ativacao
        self.taxa = taxa

        self.forma_mapa = (altura - kernel + 1, largura - kernel + 1)
        self.forma_pool = (self.forma_mapa[0] // 2, self.forma_mapa[1] // 2)
        n_densa = self.forma_pool[0] * self.forma_pool[1] * n_filtros

        rng = np.random.default_rng(semente)
        self.K = inicializar(rng, kernel * kernel, n_filtros, ativacao.chave).reshape(n_filtros, kernel, kernel)
        self.bk = np.zeros(n_filtros)
        self.W = inicializar(rng, n_densa, n_classes, "sigmoide")  # Xavier antes do softmax
        self.b = np.zeros(n_classes)

    @property
    def n_filtros(self) -> int:
        return self.K.shape[0]

    def parametros(self) -> list:
        return [(self.K, self.bk), (self.W, self.b)]

    # ----------------------------------------------------------- propagação

    def _janelas(self, X: np.ndarray) -> np.ndarray:
        imagens = X.reshape(-1, *self.forma_imagem)
        janelas = sliding_window_view(imagens, (self.kernel, self.kernel), axis=(1, 2))
        return janelas.reshape(len(X), *self.forma_mapa, self.kernel * self.kernel)

    def _propagar(self, X: np.ndarray) -> dict:
        janelas = self._janelas(X)
        z_conv = janelas @ self.K.reshape(self.n_filtros, -1).T + self.bk  # (N, H', W', F)
        mapas = self.ativacao.funcao(z_conv)

        p, q = self.forma_pool
        recorte = mapas[:, : 2 * p, : 2 * q, :]
        blocos = recorte.reshape(len(X), p, 2, q, 2, self.n_filtros).transpose(0, 1, 3, 5, 2, 4)
        blocos = blocos.reshape(len(X), p, q, self.n_filtros, 4)
        vencedor = blocos.argmax(axis=-1)
        reduzido = np.take_along_axis(blocos, vencedor[..., None], axis=-1)[..., 0]

        plano = reduzido.reshape(len(X), -1)
        probabilidades = softmax(plano @ self.W.T + self.b)
        return {
            "janelas": janelas, "z_conv": z_conv, "mapas": mapas,
            "vencedor": vencedor, "plano": plano, "probabilidades": probabilidades,
        }

    def mapas_de_ativacao(self, X: np.ndarray) -> np.ndarray:
        """Saída de cada filtro depois da ativação: (N, F, H', W')."""
        return self._propagar(X)["mapas"].transpose(0, 3, 1, 2)

    def probabilidades(self, X: np.ndarray) -> np.ndarray:
        return self._propagar(X)["probabilidades"]

    def prever(self, X: np.ndarray) -> np.ndarray:
        return np.argmax(self.probabilidades(X), axis=1)

    def perda(self, X: np.ndarray, y: np.ndarray) -> float:
        return entropia_cruzada(self._propagar(X)["probabilidades"], y)

    def avaliar(self, X: np.ndarray, y: np.ndarray) -> tuple:
        probabilidades = self._propagar(X)["probabilidades"]
        return entropia_cruzada(probabilidades, y), np.argmax(probabilidades, axis=1)

    # -------------------------------------------------------- retropropagação

    def gradientes(self, X: np.ndarray, y: np.ndarray):
        n = len(X)
        c = self._propagar(X)
        alvo = np.zeros_like(c["probabilidades"])
        alvo[np.arange(n), y] = 1.0

        delta = (c["probabilidades"] - alvo) / n
        grad_W = delta.T @ c["plano"]
        grad_b = delta.sum(axis=0)

        # Volta pelo pooling: o gradiente só passa pela posição que venceu o máximo.
        p, q = self.forma_pool
        d_reduzido = (delta @ self.W).reshape(n, p, q, self.n_filtros)
        d_blocos = np.zeros((n, p, q, self.n_filtros, 4))
        np.put_along_axis(d_blocos, c["vencedor"][..., None], d_reduzido[..., None], axis=-1)
        d_recorte = d_blocos.reshape(n, p, q, self.n_filtros, 2, 2).transpose(0, 1, 4, 2, 5, 3)
        d_mapas = np.zeros_like(c["mapas"])
        d_mapas[:, : 2 * p, : 2 * q, :] = d_recorte.reshape(n, 2 * p, 2 * q, self.n_filtros)

        d_z = d_mapas * self.ativacao.derivada(c["z_conv"])
        grad_K = (d_z.reshape(-1, self.n_filtros).T @ c["janelas"].reshape(-1, self.kernel ** 2))
        grad_bk = d_z.sum(axis=(0, 1, 2))
        return grad_K.reshape(self.K.shape), grad_bk, grad_W, grad_b

    def ajustar(self, X: np.ndarray, y: np.ndarray) -> None:
        grad_K, grad_bk, grad_W, grad_b = self.gradientes(X, y)
        self.K -= self.taxa * grad_K
        self.bk -= self.taxa * grad_bk
        self.W -= self.taxa * grad_W
        self.b -= self.taxa * grad_b
