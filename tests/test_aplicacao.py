import io

import numpy as np
import pytest

import dados
from app import app

CONFIG = {
    "modelo": "perceptron", "base": "iris", "ativacao": "sigmoide",
    "taxa": "0,1", "epocas": 50, "lote": 16, "teste": 0.25, "semente": 42,
}


@pytest.fixture
def cliente():
    app.config["TESTING"] = True
    return app.test_client()


def enviar_csv(cliente, texto, nome="base.csv"):
    return cliente.post("/api/bases", data={"arquivo": (io.BytesIO(texto.encode()), nome)},
                        content_type="multipart/form-data")


def test_pagina_inicial_carrega(cliente):
    resposta = cliente.get("/")
    assert resposta.status_code == 200
    assert "Treinar rede" in resposta.get_data(as_text=True)


def test_treino_do_perceptron_devolve_historico_completo(cliente):
    corpo = cliente.post("/api/treinar", json=CONFIG).get_json()
    assert len(corpo["curvas"]["perda_treino"]) == 51
    assert len(corpo["perceptron"]["W"]) == 51
    assert len(corpo["camadas"][0]["norma_delta"]) == 50
    assert corpo["epocas_selecionadas"][-1] == 50


@pytest.mark.parametrize("mudanca, campo", [
    ({"ativacao": "relu"}, "ativacao"),
    ({"modelo": "mlp", "ativacao": "degrau", "camadas": [4]}, "ativacao"),
    ({"modelo": "cnn", "ativacao": "relu", "filtros": 4, "kernel": 3}, "base"),
    ({"epocas": 500}, "epocas"),
    ({"taxa": "abc"}, "taxa"),
    ({"lote": 10_000}, "lote"),
])
def test_entradas_invalidas_voltam_como_mensagem(cliente, mudanca, campo):
    resposta = cliente.post("/api/treinar", json=CONFIG | mudanca)
    assert resposta.status_code == 400
    corpo = resposta.get_json()
    assert corpo["campo"] == campo
    assert corpo["erro"]


def test_csv_valido_pode_ser_treinado_sem_reiniciar(cliente):
    linhas = ["altura;peso;classe"] + [f"{1 + i % 7},{i % 3};{i * 0.5:.1f};{'a' if i % 2 else 'b'}".replace(",", ".", 1) for i in range(40)]
    resposta = enviar_csv(cliente, "\n".join(linhas))
    assert resposta.status_code == 201
    base = resposta.get_json()
    assert base["classes"] == ["a", "b"]

    treino = cliente.post("/api/treinar", json=CONFIG | {"base": base["chave"], "modelo": "mlp", "ativacao": "relu", "camadas": [4]})
    assert treino.status_code == 200


@pytest.mark.parametrize("texto, trecho", [
    ("x,y,classe\n1,2,a\n1,oi,b\n3,4,a\n", "não é número"),
    ("x,classe\n1,a\n2,a\n", "um valor só"),
    ("x,y,classe\n1,2,a\n1,2\n", "colunas"),
    ("", "vazio"),
])
def test_csv_mal_formatado_explica_o_problema(cliente, texto, trecho):
    resposta = enviar_csv(cliente, texto)
    assert resposta.status_code == 400
    assert trecho in resposta.get_json()["erro"]


def test_padronizacao_usa_apenas_o_treino():
    base = dados.obter("iris")
    particao = dados.particionar(base, 0.25, 42)
    np.testing.assert_allclose(particao.X_treino.mean(axis=0), 0, atol=1e-12)
    np.testing.assert_allclose(particao.X_treino.std(axis=0), 1, atol=1e-12)
    assert not np.allclose(particao.X_teste.mean(axis=0), 0, atol=1e-3)


def test_imagens_ficam_entre_zero_e_um():
    particao = dados.particionar(dados.obter("digitos"), 0.25, 42)
    assert particao.X_treino.min() >= 0 and particao.X_treino.max() <= 1
