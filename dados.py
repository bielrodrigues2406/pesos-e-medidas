"""Bases de dados: embutidas, CSV enviado pelo usuário e pré-processamento."""

import csv
import math
import threading
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import numpy as np
from sklearn.datasets import load_breast_cancer, load_digits, load_iris
from sklearn.model_selection import train_test_split


class ErroDeDados(ValueError):
    """Problema nos dados que deve virar mensagem para o usuário."""

    def __init__(self, mensagem: str, campo: str = "base"):
        super().__init__(mensagem)
        self.campo = campo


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
            "contagem": np.bincount(self.y, minlength=len(self.classes)).tolist(),
            "previa": self.previa(),
        }

    def previa(self) -> dict:
        """Miniatura feita com os próprios dados, para a lista de bases."""
        if self.tipo == "imagem":
            # Uma amostra real; o 3 tem traço reconhecível mesmo em 8×8.
            indice = int(np.flatnonzero(self.y == min(3, len(self.classes) - 1))[0])
            pixels = self.X[indice] / self.valor_maximo
            return {"tipo": "imagem", "pixels": np.round(pixels, 2).tolist()}

        # Nuvem de pontos nas duas componentes principais, com amostra estratificada.
        padronizado = (self.X - self.X.mean(axis=0)) / np.where(self.X.std(axis=0) == 0, 1, self.X.std(axis=0))
        _, _, componentes = np.linalg.svd(padronizado, full_matrices=False)
        plano = padronizado @ componentes[:2].T if padronizado.shape[1] > 1 else np.c_[padronizado, np.zeros(len(padronizado))]
        rng = np.random.default_rng(0)
        por_classe = max(8, 90 // len(self.classes))
        escolhidos = np.concatenate([
            rng.permutation(np.flatnonzero(self.y == c))[:por_classe] for c in range(len(self.classes))
        ])
        pontos = plano[escolhidos]
        minimo, maximo = pontos.min(axis=0), pontos.max(axis=0)
        normalizado = (pontos - minimo) / np.where(maximo - minimo == 0, 1, maximo - minimo)
        return {
            "tipo": "pontos",
            "pontos": [[round(float(a), 3), round(float(b), 3), int(self.y[i])] for (a, b), i in zip(normalizado, escolhidos)],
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
_TRAVA = threading.Lock()  # o servidor de desenvolvimento atende em várias threads
LIMITE_ENVIADAS = 20


def listar() -> list:
    with _TRAVA:
        enviadas = list(_ENVIADAS.values())
    return [b.resumo() for b in list(_EMBUTIDAS.values()) + enviadas]


def obter(chave: str) -> Base:
    base = _EMBUTIDAS.get(chave) or _ENVIADAS.get(chave)
    if base is None:
        raise ErroDeDados("A base escolhida não está mais disponível. Envie o CSV de novo.")
    return base


def particionar(base: Base, proporcao_teste: float, semente: int) -> Particao:
    n_classes = len(base.classes)
    n_teste = math.ceil(proporcao_teste * len(base.y))
    n_treino = len(base.y) - n_teste
    # A divisão estratificada precisa de ao menos uma amostra de cada classe em cada lado.
    if n_teste < n_classes or n_treino < n_classes:
        lado = "teste" if n_teste < n_classes else "treino"
        raise ErroDeDados(
            f"Com {len(base.y)} amostras e {n_classes} classes, separar {round(proporcao_teste * 100)}% "
            f"deixa o {lado} sem lugar para todas as classes. "
            + ("Aumente a proporção de teste." if lado == "teste" else "Diminua a proporção de teste."),
            campo="teste",
        )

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

SEPARADORES = (";", "\t", ",")


def _detectar_separador(linhas: list) -> str:
    """Escolhe o separador que mais produz números e com que mais linhas concordam.

    O csv.Sniffer erra com ";" e vírgula decimal (1,5;2,3;a); contar colunas não erra.
    Uma linha malformada não desqualifica o separador: ela é apontada depois, com o número.
    Sem cabeçalho, "1,5;2,0;a" também divide em 3 pela vírgula, mas em pedaços que não são
    números ("5;2"); por isso os campos numéricos pesam primeiro.
    """
    amostra = [linha for linha in linhas[:30] if linha.strip()]
    if not amostra:
        return ","
    melhor, melhor_nota = ",", (-1, 0, 1)
    for separador in SEPARADORES:
        campos = [next(csv.reader([linha], delimiter=separador)) for linha in amostra]
        colunas = len(campos[0])
        if colunas < 2:
            continue
        numericos = sum(_eh_numero(campo) for linha in campos for campo in linha)
        concordam = sum(len(linha) == colunas for linha in campos)
        nota = (numericos, concordam, colunas)
        if nota > melhor_nota:
            melhor, melhor_nota = separador, nota
    return melhor


def _numero(texto: str) -> float:
    return float(texto.strip().replace(",", "."))


def _eh_numero(texto: str) -> bool:
    try:
        return math.isfinite(_numero(texto))
    except ValueError:
        return False


def _decodificar(conteudo: bytes) -> str:
    if b"\x00" in conteudo[:4096]:
        raise ErroDeDados("O arquivo não é texto. Exporte a planilha como CSV antes de enviar.")
    for codificacao in ("utf-8-sig", "cp1252"):
        try:
            return conteudo.decode(codificacao)
        except UnicodeDecodeError:
            continue
    raise ErroDeDados("Não consegui ler o arquivo como texto. Salve o CSV em UTF-8.")


def carregar_csv(conteudo: bytes, nome_arquivo: str) -> Base:
    """Lê um CSV em que a última coluna é a classe e as demais são numéricas."""
    texto = _decodificar(conteudo)
    linhas_texto = texto.splitlines()
    separador = _detectar_separador(linhas_texto)

    # Número da linha no arquivo original, contando as vazias, para a mensagem bater com o editor.
    linhas = [
        (numero, registro)
        for numero, registro in enumerate(csv.reader(linhas_texto, delimiter=separador), start=1)
        if any(c.strip() for c in registro)
    ]
    if len(linhas) < 2:
        raise ErroDeDados("O CSV está vazio ou tem uma linha só.")

    primeira = linhas[0][1]
    tem_cabecalho = not all(_eh_numero(c) for c in primeira[:-1])
    cabecalho = [c.strip() for c in primeira] if tem_cabecalho else None
    registros = linhas[1:] if tem_cabecalho else linhas

    n_colunas = len(primeira)
    if n_colunas < 2:
        raise ErroDeDados("O CSV precisa de pelo menos duas colunas: atributos e, na última, a classe.")

    valores, rotulos = [], []
    for numero_linha, registro in registros:
        if len(registro) != n_colunas:
            raise ErroDeDados(
                f"A linha {numero_linha} tem {len(registro)} colunas, mas o arquivo começa com {n_colunas}."
            )
        linha_numerica = []
        for coluna, celula in enumerate(registro[:-1], start=1):
            if not celula.strip():
                raise ErroDeDados(f"Valor vazio na linha {numero_linha}, coluna {coluna}.")
            try:
                valor = _numero(celula)
            except ValueError:
                raise ErroDeDados(
                    f"“{celula.strip()}” na linha {numero_linha}, coluna {coluna}, não é número. "
                    "Só a última coluna (a classe) pode ter texto."
                ) from None
            if not math.isfinite(valor):
                raise ErroDeDados(f"Valor infinito ou NaN na linha {numero_linha}, coluna {coluna}.")
            linha_numerica.append(valor)
        classe = registro[-1].strip()
        if not classe:
            raise ErroDeDados(f"A classe está vazia na linha {numero_linha}.")
        valores.append(linha_numerica)
        rotulos.append(classe)

    X = np.array(valores, dtype=float)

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

    nome = Path(nome_arquivo or "base.csv").name[:80]
    chave = f"csv-{uuid.uuid4().hex[:8]}"
    base = Base(
        chave=chave,
        nome=nome,
        X=X,
        y=y,
        classes=nomes_classes,
        atributos=atributos,
        tipo="tabular",
        origem="csv",
    )
    with _TRAVA:
        if len(_ENVIADAS) >= LIMITE_ENVIADAS:
            _ENVIADAS.pop(next(iter(_ENVIADAS)))
        _ENVIADAS[chave] = base
    return base

def _chave_de_ordenacao(rotulo: str):
    # Classes numéricas em ordem numérica (2 antes de 10); texto em ordem alfabética.
    return (0, _numero(rotulo), "") if _eh_numero(rotulo) else (1, 0.0, rotulo.lower())
