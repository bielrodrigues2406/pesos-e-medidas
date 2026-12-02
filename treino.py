"""Valida a configuração vinda do formulário, treina e monta a resposta da página."""

import threading
import uuid
from collections import OrderedDict
from dataclasses import dataclass

import numpy as np

import dados
from rede import ativacoes
from rede.cnn import CNN
from rede.historico import Historico, treinar
from rede.mlp import MLP
from rede.perceptron import Perceptron


class ErroDeEntrada(ValueError):
    """Configuração inválida; a mensagem é mostrada ao lado do campo."""

    def __init__(self, mensagem: str, campo: str = None, status: int = 400):
        super().__init__(mensagem)
        self.campo = campo
        self.status = status


MODELOS = {
    "perceptron": {
        "nome": "Perceptron",
        "ativacoes": ["degrau", "sigmoide", "tanh"],
        "max_epocas": 200,
        "tipos_de_base": ["tabular", "imagem"],
        "perda": "erro quadrático médio",
    },
    "mlp": {
        "nome": "MLP",
        "ativacoes": ["sigmoide", "tanh", "relu", "leaky_relu"],
        "max_epocas": 200,
        "tipos_de_base": ["tabular", "imagem"],
        "perda": "entropia cruzada",
    },
    "cnn": {
        "nome": "CNN",
        "ativacoes": ["relu", "leaky_relu", "sigmoide", "tanh"],
        "max_epocas": 30,
        "tipos_de_base": ["imagem"],
        "perda": "entropia cruzada",
    },
}

MAX_CAMADAS_OCULTAS = 4
MAX_NEURONIOS = 256

EPOCAS_SELECIONADAS = (0, 1, 2, 5, 10, 25, 50, 100, 150, 200)
EXECUCOES_GUARDADAS = 8


@dataclass
class Execucao:
    historico: Historico
    nomes_camadas: list
    entradas_por_camada: list
    modelo: object = None
    base: dados.Base = None
    particao: dados.Particao = None


_execucoes: "OrderedDict[str, Execucao]" = OrderedDict()
_trava = threading.Lock()  # o servidor de desenvolvimento atende em várias threads


def _br(valor: float) -> str:
    return f"{valor:g}".replace(".", ",")


# ------------------------------------------------------------------ validação

def _inteiro(form: dict, campo: str, minimo: int, maximo: int, rotulo: str) -> int:
    try:
        valor = int(str(form.get(campo, "")).strip())
    except ValueError:
        raise ErroDeEntrada(f"{rotulo} precisa ser um número inteiro.", campo) from None
    if not minimo <= valor <= maximo:
        raise ErroDeEntrada(f"{rotulo} vai de {minimo} a {maximo}; você informou {valor}.", campo)
    return valor


def _real(form: dict, campo: str, minimo: float, maximo: float, rotulo: str) -> float:
    try:
        valor = float(str(form.get(campo, "")).strip().replace(",", "."))
    except ValueError:
        raise ErroDeEntrada(f"{rotulo} precisa ser um número.", campo) from None
    if not np.isfinite(valor) or not minimo < valor <= maximo:
        raise ErroDeEntrada(f"{rotulo} precisa ficar entre {_br(minimo)} (exclusive) e {_br(maximo)}.", campo)
    return valor


def ler_configuracao(form: dict) -> dict:
    modelo = form.get("modelo")
    if modelo not in MODELOS:
        raise ErroDeEntrada("Escolha um modelo: Perceptron, MLP ou CNN.", "modelo")
    regras = MODELOS[modelo]

    base = dados.obter(str(form.get("base", "")))
    if base.tipo not in regras["tipos_de_base"]:
        raise ErroDeEntrada(
            f"A {regras['nome']} precisa de uma base de imagens; “{base.nome}” é tabular. Use Dígitos 8×8.",
            "base",
        )

    ativacao = form.get("ativacao")
    if ativacao not in ativacoes.ATIVACOES:
        raise ErroDeEntrada("Escolha uma função de ativação.", "ativacao")
    if ativacao not in regras["ativacoes"]:
        permitidas = ", ".join(ativacoes.obter(a).nome for a in regras["ativacoes"])
        motivo = ""
        if ativacao == "degrau":
            motivo = " A derivada do degrau é zero em quase todo ponto, então o gradiente não chega às camadas."
        raise ErroDeEntrada(
            f"{ativacoes.obter(ativacao).nome} não serve para {regras['nome']}.{motivo} Use {permitidas}.",
            "ativacao",
        )

    config = {
        "modelo": modelo,
        "base": base.chave,
        "ativacao": ativacao,
        "taxa": _real(form, "taxa", 0.0, 10.0, "A taxa de aprendizado"),
        "epocas": _inteiro(form, "epocas", 1, regras["max_epocas"], "O número de épocas"),
        "lote": _inteiro(form, "lote", 1, 4096, "O tamanho do lote"),
        "teste": _real(form, "teste", 0.05, 0.5, "A proporção de teste"),
        "semente": _inteiro(form, "semente", 0, 2**31 - 1, "A semente"),
    }
    if modelo == "mlp":
        config["camadas"] = _camadas_ocultas(form.get("camadas"))
    if modelo == "cnn":
        config["filtros"] = _inteiro(form, "filtros", 1, 16, "O número de filtros")
        config["kernel"] = _inteiro(form, "kernel", 2, 5, "O tamanho do kernel")
    return config


def _camadas_ocultas(valor) -> list:
    if isinstance(valor, str):
        valor = [parte for parte in valor.replace(";", ",").split(",") if parte.strip()]
    if not isinstance(valor, list) or not valor:
        raise ErroDeEntrada("Informe pelo menos uma camada oculta.", "camadas")
    if len(valor) > MAX_CAMADAS_OCULTAS:
        raise ErroDeEntrada(f"Use no máximo {MAX_CAMADAS_OCULTAS} camadas ocultas.", "camadas")
    camadas = []
    for i, n in enumerate(valor, start=1):
        try:
            n = int(str(n).strip())
        except ValueError:
            raise ErroDeEntrada(f"A camada oculta {i} precisa de um número inteiro de neurônios.", "camadas") from None
        if not 1 <= n <= MAX_NEURONIOS:
            raise ErroDeEntrada(f"A camada oculta {i} pode ter de 1 a {MAX_NEURONIOS} neurônios.", "camadas")
        camadas.append(n)
    return camadas


# --------------------------------------------------------------------- treino

def _criar_modelo(config: dict, base: dados.Base, n_entradas: int):
    """Devolve o modelo e, por camada, o nome, as entradas e os neurônios."""
    ativacao = ativacoes.obter(config["ativacao"])
    n_classes = len(base.classes)

    if config["modelo"] == "mlp":
        ocultas = config["camadas"]
        modelo = MLP(n_entradas, ocultas, n_classes, ativacao, config["taxa"], config["semente"])
        neuronios = [[f"neurônio {j}" for j in range(1, n + 1)] for n in ocultas] + [list(base.classes)]
        nomes = [f"Oculta {i}" for i in range(1, len(ocultas) + 1)] + ["Saída"]
        entradas = [list(base.atributos)] + [
            [f"{nomes[i]}, n{j}" for j in range(1, n + 1)] for i, n in enumerate(ocultas)
        ]
        return modelo, nomes, entradas, neuronios

    if config["modelo"] == "cnn":
        k = config["kernel"]
        modelo = CNN(base.forma_imagem, config["filtros"], k, n_classes, ativacao, config["taxa"], config["semente"])
        filtros = [f"filtro {j}" for j in range(1, modelo.n_filtros + 1)]
        p, q = modelo.forma_pool
        # Mesma ordem do achatamento: linha, coluna e, por último, o filtro.
        entradas_densa = [f"f{j + 1} ({a},{b})" for a in range(p) for b in range(q) for j in range(modelo.n_filtros)]
        entradas_filtro = [f"posição ({a},{b})" for a in range(k) for b in range(k)]
        return modelo, ["Convolução", "Densa"], [entradas_filtro, entradas_densa], [filtros, list(base.classes)]

    modelo = Perceptron(n_entradas, n_classes, ativacao, config["taxa"], config["semente"])
    saidas = [base.classes[1]] if modelo.n_saidas == 1 else list(base.classes)
    return modelo, ["Saída"], [list(base.atributos)], [saidas]


def executar(form: dict) -> dict:
    config = ler_configuracao(form)
    base = dados.obter(config["base"])
    particao = dados.particionar(base, config["teste"], config["semente"])
    if config["lote"] > len(particao.y_treino):
        raise ErroDeEntrada(
            f"O lote ({config['lote']}) é maior que o conjunto de treino ({len(particao.y_treino)} amostras).",
            "lote",
        )

    X_treino, X_teste = particao.X_treino, particao.X_teste
    modelo, nomes_camadas, entradas, saidas = _criar_modelo(config, base, X_treino.shape[1])
    amostra = X_teste[:1]
    mapas_iniciais = modelo.mapas_de_ativacao(amostra)[0] if config["modelo"] == "cnn" else None

    historico = treinar(
        modelo, X_treino, particao.y_treino, X_teste, particao.y_teste,
        epocas=config["epocas"], lote=config["lote"], semente=config["semente"],
    )
    if historico.divergiu_na_epoca is not None:
        raise ErroDeEntrada(
            f"O treino divergiu na época {historico.divergiu_na_epoca}: a perda virou infinita. "
            "Diminua a taxa de aprendizado.",
            "taxa",
        )

    id_execucao = uuid.uuid4().hex[:12]
    _guardar(id_execucao, Execucao(historico, nomes_camadas, entradas, modelo, base, particao))

    previsto = modelo.prever(X_teste)
    resposta = {
        "id": id_execucao,
        "base": base.resumo() | {"treino": int(len(particao.y_treino)), "teste": int(len(particao.y_teste))},
        "metricas": {
            "acuracia_treino": historico.acuracia_treino[-1],
            "acuracia_teste": historico.acuracia_teste[-1],
            "perda_final": historico.perda_treino[-1],
            "nome_perda": MODELOS[config["modelo"]]["perda"],
            "duracao_s": round(historico.duracao_s, 3),
        },
        "curvas": {
            "perda_treino": historico.perda_treino,
            "perda_teste": historico.perda_teste,
            "acuracia_treino": historico.acuracia_treino,
            "acuracia_teste": historico.acuracia_teste,
        },
        "camadas": _resumo_camadas(historico, nomes_camadas, entradas, saidas),
        "epocas_selecionadas": [e for e in EPOCAS_SELECIONADAS if e < historico.n_epocas] + [historico.n_epocas],
        "confusao": _matriz_de_confusao(particao.y_teste, previsto, len(base.classes)),
        "teste_manual": _teste_manual(base, particao, previsto),
    }
    if config["modelo"] == "perceptron":
        resposta["perceptron"] = _detalhes_perceptron(modelo, historico, particao)
    if config["modelo"] == "cnn":
        resposta["cnn"] = {
            "kernel": config["kernel"],
            "forma_mapa": list(modelo.forma_mapa),
            "filtros": [W[0] for W in historico.pesos],  # [época][filtro][k][k]
            "amostra": {
                "imagem": amostra[0].reshape(base.forma_imagem),
                "classe": int(particao.y_teste[0]),
                "prevista": int(previsto[0]),
                "mapas_iniciais": mapas_iniciais,
                "mapas_finais": modelo.mapas_de_ativacao(amostra)[0],
            },
        }
    # A configuração volta como veio: arredondar faria η = 0,0000001 aparecer como 0.
    return _para_json(resposta) | {"config": config}


def trajetoria(id_execucao: str, camada: int, neuronio: int) -> dict:
    with _trava:
        execucao = _execucoes.get(id_execucao)
    if execucao is None:
        raise ErroDeEntrada("Esse treino expirou da memória do servidor. Treine de novo.", status=404)
    historico = execucao.historico
    if not 0 <= camada < len(historico.pesos[0]):
        raise ErroDeEntrada("Camada inexistente.", status=404)
    if not 0 <= neuronio < historico.pesos[0][camada].shape[0]:
        raise ErroDeEntrada("Neurônio inexistente nessa camada.", status=404)
    bias, pesos = historico.trajetoria(camada, neuronio)
    return _para_json({
        "camada": camada,
        "neuronio": neuronio,
        "nomes": execucao.entradas_por_camada[camada],
        "bias": bias,
        "pesos": pesos.T,  # [peso][época]
    })


def prever_exemplo(id_execucao: str, form: dict) -> dict:
    """Passa por um modelo já treinado um exemplo digitado na página, na unidade da base.

    Chega um valor por coluna, como o usuário vê a base: número, ou o nome da categoria.
    """
    with _trava:
        execucao = _execucoes.get(id_execucao)
    if execucao is None or execucao.modelo is None:
        raise ErroDeEntrada("Esse treino expirou da memória do servidor. Treine de novo.", status=404)
    base, particao, modelo = execucao.base, execucao.particao, execucao.modelo

    valores = form.get("valores")
    n = len(base.colunas)
    if not isinstance(valores, list) or len(valores) != n:
        raise ErroDeEntrada(f"Envie {n} valores, um para cada coluna da base.", "valores")
    numeros = {}
    for i, coluna in enumerate(base.colunas):
        if coluna["tipo"] != "numero":
            continue
        try:
            numeros[i] = float(str(valores[i]).replace(",", "."))
        except ValueError:
            raise ErroDeEntrada(f"{coluna['nome']} precisa ser um número.", "valores") from None
        if not np.isfinite(numeros[i]):
            raise ErroDeEntrada(f"{coluna['nome']} precisa ser um número finito.", "valores")
    x = base.expandir(valores)

    X = particao.escalar(x[None, :])
    classe = int(modelo.prever(X)[0])
    resposta = {"classe": classe, "nome": base.classes[classe]}

    if isinstance(modelo, Perceptron):
        z = modelo.entrada_liquida(X)[0]
        saida = modelo.ativacao.funcao(z)
        nomes = [base.classes[1]] if modelo.n_saidas == 1 else list(base.classes)
        resposta["neuronios"] = [{"nome": nome, "z": z[i], "saida": saida[i]} for i, nome in enumerate(nomes)]
    else:
        resposta["probabilidades"] = modelo.probabilidades(X)[0]

    # Valores fora do que o treino viu: o modelo responde, mas está extrapolando.
    minimos, maximos = _faixa_do_treino(base, particao)
    resposta["fora_da_faixa"] = [] if base.tipo == "imagem" else [
        base.colunas[i]["nome"] for i, v in numeros.items() if v < minimos[i] or v > maximos[i]
    ]
    return _para_json(resposta)


def _faixa_do_treino(base: dados.Base, particao: dados.Particao) -> tuple:
    """Mínimo e máximo de cada coluna numérica no treino, na unidade da base; None nas categorias."""
    originais = particao.original(particao.X_treino)
    minimos, maximos = [], []
    for coluna in base.colunas:
        numerica = coluna["tipo"] == "numero"
        minimos.append(float(originais[:, coluna["indices"][0]].min()) if numerica else None)
        maximos.append(float(originais[:, coluna["indices"][0]].max()) if numerica else None)
    return minimos, maximos


def _teste_manual(base: dados.Base, particao: dados.Particao, previsto) -> dict:
    """Um exemplo do teste por classe, na unidade original, para preencher o formulário."""
    originais = particao.original(particao.X_teste)
    exemplos = []
    for c in range(len(base.classes)):
        indices = np.flatnonzero(particao.y_teste == c)
        if len(indices):
            i = int(indices[0])
            valores = [round(v, 4) if isinstance(v, float) else v for v in base.recolher(originais[i])]
            exemplos.append({"classe": c, "prevista": int(previsto[i]), "valores": valores})
    minimos, maximos = _faixa_do_treino(base, particao)
    return {"exemplos": exemplos, "minimos": minimos, "maximos": maximos, "valor_maximo": base.valor_maximo}


# ---------------------------------------------------------------- utilidades

def _guardar(id_execucao: str, execucao: Execucao) -> None:
    with _trava:
        _execucoes[id_execucao] = execucao
        while len(_execucoes) > EXECUCOES_GUARDADAS:
            _execucoes.popitem(last=False)


def _resumo_camadas(historico: Historico, nomes, entradas, saidas) -> list:
    camadas = []
    for i, nome in enumerate(nomes):
        camadas.append({
            "nome": nome,
            "forma": list(historico.pesos[0][i].shape),
            "entradas": entradas[i],
            "neuronios": saidas[i],
            "W_inicial": historico.pesos[0][i].reshape(historico.pesos[0][i].shape[0], -1),
            "W_final": historico.pesos[-1][i].reshape(historico.pesos[-1][i].shape[0], -1),
            "b_inicial": historico.bias[0][i],
            "b_final": historico.bias[-1][i],
            "norma_delta": historico.norma_da_variacao(i),
        })
    return camadas


def _matriz_de_confusao(real, previsto, n_classes) -> list:
    matriz = np.zeros((n_classes, n_classes), dtype=int)
    np.add.at(matriz, (real, previsto), 1)
    return matriz


def _detalhes_perceptron(modelo, historico: Historico, particao) -> dict:
    traco = modelo.primeira_atualizacao
    return {
        "W": [W[0] for W in historico.pesos],
        "b": [b[0] for b in historico.bias],
        "pontos": {"X": particao.X_treino, "y": particao.y_treino},
        "alvos": [modelo.ativacao.alvo_negativo, modelo.ativacao.alvo_positivo],
        "primeira_atualizacao": traco,
    }


def _para_json(valor):
    """Converte arrays e escalares do NumPy, arredondando para caber bem na página."""
    if isinstance(valor, dict):
        return {k: _para_json(v) for k, v in valor.items()}
    if isinstance(valor, (list, tuple)):
        return [_para_json(v) for v in valor]
    if isinstance(valor, np.ndarray):
        if np.issubdtype(valor.dtype, np.integer):
            return valor.tolist()
        return np.round(valor.astype(float), 6).tolist()
    if isinstance(valor, np.integer):
        return int(valor)
    if isinstance(valor, (float, np.floating)):
        return round(float(valor), 6)
    return valor
