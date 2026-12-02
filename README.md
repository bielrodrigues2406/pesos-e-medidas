# Pesos e medidas

Aplicação web em Flask para treinar e analisar três redes neurais (Perceptron, MLP e CNN) e acompanhar, época a época, como cada peso e cada bias foi ajustado.

Trabalho integrador da disciplina de Aprendizado de Máquina (PEPAPRM).

## Como rodar

Requer Python 3.10 ou mais recente.

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Abra http://127.0.0.1:5000 no navegador.

Para rodar os testes:

```bash
pip install -r requirements-dev.txt
python -m pytest
```

## O que a aplicação faz

- **Modelos**: Perceptron, MLP com até 4 camadas ocultas e CNN com uma camada convolucional.
- **Bases**: Iris, Câncer de mama, Dígitos 8×8 e qualquer CSV enviado pela página, sem reiniciar o servidor.
- **Ativações**: degrau, sigmoide, tanh, ReLU e Leaky ReLU, liberadas conforme o modelo.
- **Hiperparâmetros**: taxa de aprendizado, épocas (até 200 no Perceptron e na MLP, até 30 na CNN), tamanho do lote, proporção de teste e semente. Na MLP, camadas e neurônios; na CNN, filtros e kernel.
- **Resultados**: acurácia de treino e teste, perda final, matriz de confusão, curvas de perda e acurácia por época.
- **Ajuste dos parâmetros**:
  - régua de épocas que sincroniza toda a página e reproduz o treino;
  - trajetória do bias e dos pesos de qualquer neurônio (ou filtro), em gráfico e em tabela com Δ total;
  - mapas de calor por camada com pesos iniciais, finais e Δ, mais a norma da variação dos pesos por época;
  - fronteira de decisão do Perceptron em dois atributos, nas épocas 0, 1, 5 e na última;
  - filtros da CNN como imagens antes, durante e depois do treino, com os mapas de ativação de um dígito de teste;
  - primeira atualização do Perceptron aberta em contas (com lote 1), para conferir à mão.
- **Teste manual**: depois do treino, um exemplo novo digitado na unidade da base (ou um dígito desenhado, ou tirado de uma foto) passa pelo modelo treinado, com a mesma padronização do treino.

## Formato da base CSV

- Última coluna é a classe (texto ou número).
- As demais podem ser números ou categorias em texto (até 30 opções, como sexo ou tipo de prova); cada categoria vira uma entrada 0/1 (one-hot).
- Célula vazia é preenchida com a mediana da coluna (números) ou com "não informado" (categorias), e a página avisa quantas foram preenchidas.
- Uma coluna de identificador (`id`, `atleta_id`, `id_cliente`…, um inteiro diferente por linha) é ignorada.
- Cabeçalho é opcional. Separadores aceitos: vírgula, ponto e vírgula ou tabulação.
- Cada classe precisa de pelo menos duas amostras, para que treino e teste sejam estratificados.

Erros no arquivo aparecem na própria página com a linha e a coluna do problema.

## Decisões de implementação

**Pré-processamento.** Atributos tabulares são padronizados com média e desvio calculados só no conjunto de treino, evitando vazamento para o teste. Pixels são divididos pelo valor máximo do sensor e ficam em [0, 1].

**Perceptron** (`rede/perceptron.py`), em NumPy:
- com o degrau, regra clássica: `w ← w + η·(t − y)·x` e `b ← b + η·(t − y)`;
- com sigmoide ou tanh, regra delta: `w ← w + η·(t − y)·f'(z)·x`;
- duas classes usam um neurônio; mais de duas, um neurônio por classe (um contra todos), e vence o de maior entrada líquida;
- alvos 0 e 1 para degrau e sigmoide, −1 e 1 para tanh;
- com lote maior que 1, aplica-se a média das contribuições das amostras.

**MLP** (`rede/mlp.py`), também em NumPy, com retropropagação e saída softmax com entropia cruzada. A implementação própria permite Leaky ReLU, que o `MLPClassifier` não oferece. O degrau é recusado: sua derivada é zero em quase todo ponto, então o gradiente não chega às camadas anteriores e os pesos não saem do lugar.

**CNN** (`rede/cnn.py`): convolução sem preenchimento → ativação → max pooling 2×2 → densa com softmax. Cada filtro é tratado como um neurônio da camada convolucional, o que permite usar o mesmo histórico e as mesmas visualizações dos outros modelos.

**Histórico** (`rede/historico.py`): ao fim de cada época, guarda uma cópia de pesos e bias de todas as camadas, além dos valores iniciais (época 0). O servidor mantém os últimos treinos em memória e entrega a trajetória de cada neurônio sob demanda.

A semente fixa a inicialização, a divisão treino/teste e a ordem das amostras, então o mesmo formulário sempre produz o mesmo resultado.

## Estrutura

```
app.py              rotas Flask e tratamento de erros
treino.py           validação do formulário, treino e montagem da resposta
dados.py            bases embutidas, leitura do CSV e pré-processamento
rede/
  ativacoes.py      funções de ativação e derivadas
  perceptron.py     Perceptron em NumPy
  mlp.py            MLP em NumPy
  cnn.py            CNN em NumPy
  historico.py      laço de treino e registro por época
templates/          página única
static/             estilos, scripts, fontes e imagens
tests/              testes de regras, gradientes e API
```
