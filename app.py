"""Aplicação Flask: página de configuração e API de treino."""

import logging
import os

from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

import dados
import treino
from rede import ativacoes

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024
# Sem isto, um servidor aberto há tempo entrega o HTML antigo com o JavaScript novo.
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.jinja_env.auto_reload = True
# Estáticos revalidados a cada carregamento: os módulos JS se importam sem número de versão.
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0
app.json.ensure_ascii = False
app.json.sort_keys = False
# O filtro tojson do Jinja ordena as chaves por padrão; a ordem aqui é a da interface.
app.jinja_env.policies["json.dumps_kwargs"] = {"sort_keys": False}

log = logging.getLogger(__name__)


@app.get("/")
def index():
    catalogo = {
        "modelos": treino.MODELOS,
        "ativacoes": {chave: a.nome for chave, a in ativacoes.ATIVACOES.items()},
        "bases": dados.listar(),
    }
    return render_template("index.html", catalogo=catalogo)


@app.post("/api/treinar")
def treinar():
    form = request.get_json(silent=True)
    if not isinstance(form, dict):
        return _erro("Envie a configuração do treino em JSON.")
    return jsonify(treino.executar(form))


@app.post("/api/bases")
def enviar_base():
    arquivo = request.files.get("arquivo")
    if arquivo is None or not arquivo.filename:
        return _erro("Escolha um arquivo CSV.", campo="base")
    if not arquivo.filename.lower().endswith((".csv", ".txt")):
        return _erro("O arquivo precisa ser .csv.", campo="base")
    base = dados.carregar_csv(arquivo.read(), arquivo.filename)
    return jsonify(base.resumo()), 201


@app.get("/api/execucoes/<id_execucao>/neuronios/<int:camada>/<int:neuronio>")
def trajetoria(id_execucao, camada, neuronio):
    return jsonify(treino.trajetoria(id_execucao, camada, neuronio))


@app.post("/api/execucoes/<id_execucao>/prever")
def prever_exemplo(id_execucao):
    form = request.get_json(silent=True)
    if not isinstance(form, dict):
        return _erro("Envie os valores do exemplo em JSON.")
    return jsonify(treino.prever_exemplo(id_execucao, form))


@app.errorhandler(treino.ErroDeEntrada)
def erro_de_entrada(erro):
    return _erro(str(erro), campo=erro.campo, status=erro.status)


@app.errorhandler(dados.ErroDeDados)
def erro_de_dados(erro):
    return _erro(str(erro), campo=erro.campo)


@app.errorhandler(RequestEntityTooLarge)
def arquivo_grande(_erro):
    return _erro("O arquivo passa de 5 MB.", campo="base", status=413)


@app.errorhandler(Exception)
def erro_inesperado(erro):
    if isinstance(erro, HTTPException):
        return _erro(erro.description, status=erro.code)
    log.exception("Falha não tratada")
    return _erro("Algo falhou no servidor durante o treino. Os detalhes estão no terminal.", status=500)


def _erro(mensagem, campo=None, status=400):
    return jsonify({"erro": mensagem, "campo": campo}), status


if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG") == "1", port=int(os.environ.get("PORT", 5000)))
