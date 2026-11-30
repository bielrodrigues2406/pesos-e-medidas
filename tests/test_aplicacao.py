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


def test_trajetoria_de_um_neuronio_e_erros_de_indice(cliente):
    corpo = cliente.post("/api/treinar", json=CONFIG).get_json()
    trajetoria = cliente.get(f"/api/execucoes/{corpo['id']}/neuronios/0/1").get_json()
    assert len(trajetoria["bias"]) == 51
    assert len(trajetoria["pesos"]) == 4  # um peso por atributo da Iris
    assert cliente.get(f"/api/execucoes/{corpo['id']}/neuronios/0/9").status_code == 404
    assert cliente.get("/api/execucoes/inexistente/neuronios/0/0").status_code == 404


def test_cnn_pela_api_devolve_filtros_e_mapas(cliente):
    config = CONFIG | {"modelo": "cnn", "base": "digitos", "ativacao": "relu", "epocas": 2, "filtros": 4, "kernel": 3}
    corpo = cliente.post("/api/treinar", json=config).get_json()
    assert len(corpo["cnn"]["filtros"]) == 3  # época 0 + 2 épocas
    assert len(corpo["cnn"]["filtros"][0]) == 4
    assert len(corpo["cnn"]["amostra"]["mapas_finais"]) == 4
    assert [c["nome"] for c in corpo["camadas"]] == ["Convolução", "Densa"]


def test_mesma_semente_reproduz_o_treino(cliente):
    a = cliente.post("/api/treinar", json=CONFIG).get_json()
    b = cliente.post("/api/treinar", json=CONFIG).get_json()
    assert a["curvas"] == b["curvas"]
    assert a["camadas"][0]["W_final"] == b["camadas"][0]["W_final"]


def test_taxa_muito_pequena_nao_e_arredondada(cliente):
    corpo = cliente.post("/api/treinar", json=CONFIG | {"taxa": "0,0000001", "epocas": 1}).get_json()
    assert corpo["config"]["taxa"] == pytest.approx(1e-7)


def test_base_pequena_demais_para_estratificar_vira_mensagem(cliente):
    linhas = ["x,classe"] + [f"{i},{'abcde'[i % 5]}" for i in range(20)]
    base = enviar_csv(cliente, "\n".join(linhas)).get_json()
    resposta = cliente.post("/api/treinar", json=CONFIG | {"base": base["chave"], "teste": 0.1, "lote": 1})
    assert resposta.status_code == 400
    assert resposta.get_json()["campo"] == "teste"


def test_csv_com_ponto_e_virgula_e_virgula_decimal():
    base = dados.carregar_csv("a;b;classe\n1,5;2,0;x\n0,5;1,0;y\n2,5;3,0;x\n1,0;0,5;y\n".encode(), "pv.csv")
    np.testing.assert_allclose(base.X[0], [1.5, 2.0])
    assert base.atributos == ["a", "b"]


def test_csv_ordena_classes_numericas_e_conta_linhas_vazias():
    base = dados.carregar_csv(b"x,classe\n1,10\n2,2\n3,10\n4,2\n", "n.csv")
    assert base.classes == ["2", "10"]
    with pytest.raises(dados.ErroDeDados, match="linha 4"):
        dados.carregar_csv(b"x,classe\n1,a\n\n1,2,b\n", "vazia.csv")


def test_csv_com_uma_linha_ruim_mantem_o_separador_e_aponta_a_linha():
    with pytest.raises(dados.ErroDeDados, match="linha 3 tem 2 colunas"):
        dados.carregar_csv(b"x;y;classe\n1,5;2,0;a\n1,5;2,0\n3,0;4,0;b\n", "mal.csv")
    # Sem cabeçalho, a vírgula também divide em 3, mas em pedaços que não são números.
    with pytest.raises(dados.ErroDeDados, match="linha 2 tem 2 colunas"):
        dados.carregar_csv(b"1,5;2,0;a\n2,5;3,0\n3,5;4,0;b\n4,5;5,0;b\n", "sem_cabecalho.csv")


def test_csv_binario_e_nan_sao_recusados():
    with pytest.raises(dados.ErroDeDados, match="não é texto"):
        dados.carregar_csv(b"PK\x03\x04\x00\x00binario", "planilha.csv")
    with pytest.raises(dados.ErroDeDados, match="NaN"):
        dados.carregar_csv(b"x,classe\n1,a\nnan,b\n2,a\n3,b\n", "nan.csv")


def test_nome_do_arquivo_perde_o_caminho():
    base = dados.carregar_csv(b"x,classe\n1,a\n2,b\n3,a\n4,b\n", "C:/pasta/../minha base.csv")
    assert base.nome == "minha base.csv"


def test_rotas_rejeitam_entrada_sem_formato(cliente):
    assert cliente.post("/api/treinar", data="texto").status_code == 400
    resposta = cliente.post("/api/bases", data={"arquivo": (io.BytesIO(b"x"), "dados.xlsx")}, content_type="multipart/form-data")
    assert resposta.status_code == 400
