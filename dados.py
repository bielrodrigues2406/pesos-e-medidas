"""Bases de dados: embutidas, CSV enviado pelo usuário e pré-processamento."""

import csv
import io
import uuid
from dataclasses import dataclass
from typing import Optional

import numpy as np
from sklearn.datasets import load_breast_cancer, load_digits, load_iris
from sklearn.model_selection import train_test_split


class ErroDeDados(ValueError):
    """Problema nos dados que deve virar mensagem para o usuário."""


@dataclass
class Base:
    chave: str
    nome: str
    X: np.ndarray
    y: np.ndarray
    classes: list
    atributos: list
    tipo: str  # "tabular" | "imagem"
    forma_imagem: Optional[tuple] = None
    valor_maximo: Optional[float] = None  # escala do pixel, só para imagens
    origem: str = "embutida"

    def resumo(self) -> dict:
        return {
            "chave": self.chave,
            "nome": self.nome,
            "tipo": self.tipo,
            "origem": self.origem,
            "amostras": int(len(self.y)),
            "atributos": self.atributos,
            "classes": self.classes,
            "forma_imagem": list(self.forma_imagem) if self.forma_imagem else None,
        }


@dataclass
class Particao:
    X_treino: np.ndarray
    X_teste: np.ndarray
    y_treino: np.ndarray
    y_teste: np.ndarray
    media: Optional[np.ndarray] = None
    desvio: Optional[np.ndarray] = None


def _iris() -> Base:
    d = load_iris()
    return Base(
        chave="iris",
        nome="Iris",
        X=d.data.astype(float),
        y=d.target.astype(int),
        classes=["setosa", "versicolor", "virginica"],
        atributos=["comprimento da sépala", "largura da sépala", "comprimento da pétala", "largura da pétala"],
        tipo="tabular",
    )


def _cancer_de_mama() -> Base:
    d = load_breast_cancer()
    return Base(
        chave="cancer_mama",
        nome="Câncer de mama",
        X=d.data.astype(float),
        y=d.target.astype(int),
        classes=["maligno", "benigno"],
        atributos=list(d.feature_names),
        tipo="tabular",
    )


def _digitos() -> Base:
    d = load_digits()
    return Base(
        chave="digitos",
        nome="Dígitos 8×8",
        X=d.data.astype(float),
        y=d.target.astype(int),
        classes=[str(c) for c in range(10)],
        atributos=[f"pixel ({i // 8},{i % 8})" for i in range(64)],
        tipo="imagem",
        forma_imagem=(8, 8),
        valor_maximo=16.0,
    )


_EMBUTIDAS = {base.chave: base for base in (_iris(), _cancer_de_mama(), _digitos())}
_ENVIADAS: dict = {}
LIMITE_ENVIADAS = 20


def listar() -> list:
    return [b.resumo() for b in list(_EMBUTIDAS.values()) + list(_ENVIADAS.values())]


def obter(chave: str) -> Base:
    base = _EMBUTIDAS.get(chave) or _ENVIADAS.get(chave)
    if base is None:
        raise ErroDeDados("A base escolhida não está mais disponível. Envie o CSV de novo.")
    return base


def particionar(base: Base, proporcao_teste: float, semente: int) -> Particao:
    X_treino, X_teste, y_treino, y_teste = train_test_split(
        base.X, base.y, test_size=proporcao_teste, random_state=semente, stratify=base.y
    )

    if base.tipo == "imagem":
        # Pixels vão para [0, 1] com a escala conhecida do sensor, igual nos dois conjuntos.
        return Particao(X_treino / base.valor_maximo, X_teste / base.valor_maximo, y_treino, y_teste)

    # Padronização com média e desvio do treino apenas: o teste não vaza para o modelo.
    media = X_treino.mean(axis=0)
    desvio = X_treino.std(axis=0)
    desvio[desvio == 0] = 1.0
    return Particao(
        (X_treino - media) / desvio,
        (X_teste - media) / desvio,
        y_treino,
        y_teste,
        media=media,
        desvio=desvio,
    )


# ---------------------------------------------------------------- CSV enviado

def _detectar_dialeto(amostra: str):
    try:
        return csv.Sniffer().sniff(amostra, delimiters=",;\t")
    except csv.Error:
        return csv.excel


def _numero(texto: str) -> float:
    return float(texto.strip().replace(",", "."))


def _eh_numero(texto: str) -> bool:
    try:
        _numero(texto)
        return True
    except ValueError:
        return False


def carregar_csv(conteudo: bytes, nome_arquivo: str) -> Base:
    """Lê um CSV em que a última coluna é a classe e as demais são numéricas."""
    try:
        texto = conteudo.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            texto = conteudo.decode("latin-1")
        except UnicodeDecodeError as erro:
            raise ErroDeDados("Não consegui ler o arquivo como texto. Salve o CSV em UTF-8.") from erro

    linhas = [linha for linha in csv.reader(io.StringIO(texto), _detectar_dialeto(texto[:4096])) if any(c.strip() for c in linha)]
    if len(linhas) < 2:
        raise ErroDeDados("O CSV está vazio ou tem uma linha só.")

    primeira = linhas[0]
    tem_cabecalho = not all(_eh_numero(c) for c in primeira[:-1])
    cabecalho = [c.strip() for c in primeira] if tem_cabecalho else None
    registros = linhas[1:] if tem_cabecalho else linhas

    n_colunas = len(primeira)
    if n_colunas < 2:
        raise ErroDeDados("O CSV precisa de pelo menos duas colunas: atributos e, na última, a classe.")

    valores, rotulos = [], []
    for numero_linha, registro in enumerate(registros, start=2 if tem_cabecalho else 1):
        if len(registro) != n_colunas:
            raise ErroDeDados(
                f"A linha {numero_linha} tem {len(registro)} colunas, mas o arquivo começa com {n_colunas}."
            )
        linha_numerica = []
        for coluna, celula in enumerate(registro[:-1], start=1):
            if not celula.strip():
                raise ErroDeDados(f"Valor vazio na linha {numero_linha}, coluna {coluna}.")
            try:
                linha_numerica.append(_numero(celula))
            except ValueError:
                raise ErroDeDados(
                    f"“{celula.strip()}” na linha {numero_linha}, coluna {coluna}, não é número. "
                    "Só a última coluna (a classe) pode ter texto."
                ) from None
        classe = registro[-1].strip()
        if not classe:
            raise ErroDeDados(f"A classe está vazia na linha {numero_linha}.")
        valores.append(linha_numerica)
        rotulos.append(classe)

    X = np.array(valores, dtype=float)
    if not np.all(np.isfinite(X)):
        raise ErroDeDados("O CSV tem valores infinitos ou NaN.")

    nomes_classes = sorted(set(rotulos), key=_chave_de_ordenacao)
    if len(nomes_classes) < 2:
        raise ErroDeDados("A coluna de classe tem um valor só. São necessárias pelo menos duas classes.")
    indice = {nome: i for i, nome in enumerate(nomes_classes)}
    y = np.array([indice[r] for r in rotulos], dtype=int)

    contagem = np.bincount(y)
    if contagem.min() < 2:
        rara = nomes_classes[int(np.argmin(contagem))]
        raise ErroDeDados(f"A classe “{rara}” tem uma amostra só; não dá para separar treino e teste.")

    atributos = cabecalho[:-1] if cabecalho else [f"x{i}" for i in range(1, n_colunas)]
    atributos = [a or f"x{i}" for i, a in enumerate(atributos, start=1)]

    if len(_ENVIADAS) >= LIMITE_ENVIADAS:
        _ENVIADAS.pop(next(iter(_ENVIADAS)))

    chave = f"csv-{uuid.uuid4().hex[:8]}"
    base = Base(
        chave=chave,
        nome=nome_arquivo,
        X=X,
        y=y,
        classes=nomes_classes,
        atributos=atributos,
        tipo="tabular",
        origem="csv",
    )
    _ENVIADAS[chave] = base
    return base


def _chave_de_ordenacao(rotulo: str):
    # Classes numéricas em ordem numérica (2 antes de 10); texto em ordem alfabética.
    return (0, _numero(rotulo), "") if _eh_numero(rotulo) else (1, 0.0, rotulo.lower())
