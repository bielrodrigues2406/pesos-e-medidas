import numpy as np
import pytest

from rede.ativacoes import obter
from rede.cnn import CNN
from rede.historico import treinar
from rede.mlp import MLP
from rede.perceptron import Perceptron


def derivada_numerica(modelo, X, y, parametro, indice, passo=1e-6):
    original = parametro[indice]
    parametro[indice] = original + passo
    acima = modelo.perda(X, y)
    parametro[indice] = original - passo
    abaixo = modelo.perda(X, y)
    parametro[indice] = original
    return (acima - abaixo) / (2 * passo)


@pytest.fixture
def lote():
    rng = np.random.default_rng(0)
    return rng.random((6, 64)), rng.integers(0, 10, 6)


def test_perceptron_degrau_segue_a_regra_classica():
    modelo = Perceptron(2, 2, obter("degrau"), taxa=0.5, semente=1)
    modelo.W[:] = [[0.2, -0.4]]
    modelo.b[:] = [0.1]
    x = np.array([[1.0, 2.0]])

    # z = 0.2 - 0.8 + 0.1 = -0.5 -> y = 0; alvo 1 -> erro 1
    modelo.ajustar(x, np.array([1]))

    np.testing.assert_allclose(modelo.W, [[0.2 + 0.5 * 1.0, -0.4 + 0.5 * 2.0]])
    np.testing.assert_allclose(modelo.b, [0.1 + 0.5])
    assert modelo.primeira_atualizacao["erro"][0] == 1.0


def test_perceptron_sigmoide_segue_a_regra_delta():
    modelo = Perceptron(2, 2, obter("sigmoide"), taxa=0.1, semente=1)
    modelo.W[:] = [[0.3, 0.1]]
    modelo.b[:] = [0.0]
    x = np.array([[1.0, -1.0]])
    z = 0.2
    y = 1 / (1 + np.exp(-z))
    esperado = 0.1 * (0 - y) * y * (1 - y) * x[0]

    modelo.ajustar(x, np.array([0]))

    np.testing.assert_allclose(modelo.W[0] - [0.3, 0.1], esperado)


def test_perceptron_aprende_e_logico():
    X = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=float)
    y = np.array([0, 0, 0, 1])
    modelo = Perceptron(2, 2, obter("degrau"), taxa=0.2, semente=3)
    historico = treinar(modelo, X, y, X, y, epocas=30, lote=1, semente=3)
    assert historico.acuracia_treino[-1] == 1.0
    assert historico.n_epocas == 30
    assert len(historico.pesos) == 31  # época 0 + 30 épocas


def test_perceptron_multiclasse_usa_um_neuronio_por_classe():
    modelo = Perceptron(4, 3, obter("tanh"), taxa=0.1, semente=0)
    assert modelo.W.shape == (3, 4)
    assert set(np.unique(modelo.alvos(np.array([0, 1, 2])))) == {-1.0, 1.0}


@pytest.mark.parametrize("ativacao", ["sigmoide", "tanh", "relu", "leaky_relu"])
def test_gradientes_da_mlp_batem_com_a_derivada_numerica(lote, ativacao):
    X, y = lote
    modelo = MLP(64, [7, 5], 10, obter(ativacao), taxa=0.1, semente=1)
    grad_W, grad_b = modelo.gradientes(X, y)
    for camada, indice in [(0, (2, 3)), (1, (4, 1)), (2, (9, 0))]:
        numerica = derivada_numerica(modelo, X, y, modelo.W[camada], indice)
        assert numerica == pytest.approx(grad_W[camada][indice], abs=1e-7)
    assert derivada_numerica(modelo, X, y, modelo.b[1], (2,)) == pytest.approx(grad_b[1][2], abs=1e-7)


@pytest.mark.parametrize("ativacao", ["sigmoide", "tanh", "relu", "leaky_relu"])
@pytest.mark.parametrize("kernel", [2, 3])
def test_gradientes_da_cnn_batem_com_a_derivada_numerica(lote, ativacao, kernel):
    X, y = lote
    modelo = CNN((8, 8), 3, kernel, 10, obter(ativacao), taxa=0.1, semente=1)
    grad_K, grad_bk, grad_W, grad_b = modelo.gradientes(X, y)
    assert derivada_numerica(modelo, X, y, modelo.K, (1, 0, 1)) == pytest.approx(grad_K[1, 0, 1], abs=1e-7)
    assert derivada_numerica(modelo, X, y, modelo.bk, (2,)) == pytest.approx(grad_bk[2], abs=1e-7)
    assert derivada_numerica(modelo, X, y, modelo.W, (3, 5)) == pytest.approx(grad_W[3, 5], abs=1e-7)


def test_mlp_recusa_degrau():
    with pytest.raises(ValueError):
        MLP(4, [3], 2, obter("degrau"), taxa=0.1, semente=0)


class _ModeloQueDiverge:
    """Modelo mínimo cujos pesos explodem na segunda época."""

    def __init__(self):
        self.W = np.zeros((1, 1))
        self.b = np.zeros(1)
        self.ajustes = 0

    def parametros(self):
        return [(self.W, self.b)]

    def ajustar(self, X, y):
        self.ajustes += 1
        if self.ajustes >= 2:
            self.W[:] = np.inf

    def avaliar(self, X, y):
        return float(self.W.sum()), np.zeros(len(y), dtype=int)


def test_treino_para_na_epoca_em_que_diverge():
    X, y = np.zeros((4, 1)), np.zeros(4, dtype=int)
    historico = treinar(_ModeloQueDiverge(), X, y, X, y, epocas=50, lote=4, semente=0)
    assert historico.divergiu_na_epoca == 2
    assert historico.n_epocas == 2


@pytest.mark.parametrize("ativacao", ["tanh", "sigmoide"])
def test_perceptron_com_lote_aplica_a_media_das_contribuicoes(ativacao):
    f = obter(ativacao)
    modelo = Perceptron(2, 2, f, taxa=0.2, semente=0)
    W0 = modelo.W.copy()
    X = np.array([[1.0, 0.0], [0.0, 1.0]])
    y = np.array([1, 0])
    z = X @ W0.T + modelo.b
    sinal = (modelo.alvos(y) - f.funcao(z)) * f.derivada(z)
    esperado = W0 + 0.2 * (sinal.T @ X) / 2
    modelo.ajustar(X, y)
    np.testing.assert_allclose(modelo.W, esperado)


def test_cnn_recusa_degrau():
    with pytest.raises(ValueError):
        CNN((8, 8), 2, 3, 10, obter("degrau"), taxa=0.1, semente=0)
