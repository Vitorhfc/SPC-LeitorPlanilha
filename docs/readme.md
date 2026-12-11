# SPC - Roteiro de Cobranca

Aplicacao web para transformar dados copiados de uma planilha em um roteiro de ligacao de cobranca. Ela organiza os clientes, boletos, historicos de contato e informacoes operacionais usadas pela equipe da Parana Clinicas.

O projeto roda inteiramente no navegador. Os dados importados e as preferencias sao mantidos apenas localmente no dispositivo.

## Funcionalidades

- Importacao por:
  - Texto copiado e colado da planilha;
  - Arquivos `.xlsx`, `.xlsm`, `.xls`, `.csv`, `.tsv` e `.txt`;
- Identificacao de clientes por CPF/CNPJ, codigo ou nome;
- Organizacao de boletos por vencimento, tipo, nota, valor, juros e situacao;
- Pesquisa e ordenacao da lista de clientes;
- Navegacao entre clientes, com marcacao de clientes ja trabalhados;
- Geracao de roteiro de abertura e fechamento da ligacao;
- Copia de telefone com ou sem DDD;
- Historico de contatos presente na planilha;
- Formularios para pedido de:
  - Parcelamento;
  - Desconto;
  - Reenvio de boleto;
- Geracao de linhas para controle externo e interno;
- Contadores de clientes e ligacoes;
- Contadores fixados na tela;
- Tema claro e escuro;
- Visualizacao virtualizada das linhas importadas;
- Armazenamento de preferencias no `localStorage` do navegador.

## Tecnologias

- HTML5;
- CSS3;
- JavaScript moderno com modulos ES;
- [SheetJS/XLSX](https://cdnjs.com/libraries/xlsx) para leitura de arquivos Excel;
- Google Fonts para tipografia.

Nao ha instalacao de dependencias, backend, banco de dados ou processo de compilacao.

## Executando o projeto

Como a aplicacao utiliza modulos JavaScript, execute-a por meio de um servidor HTTP local.

### Com Python

Na pasta do projeto:

```bash
python3 -m http.server 8000
```

Depois, acesse:

```text
http://localhost:8000
```

### Com Node.js

Se tiver o pacote `npx` disponivel:

```bash
npx serve .
```

O servidor informara o endereco local da aplicacao.

### Com VS Code

O projeto pode ser aberto diretamente no VS Code e executado com uma extensao de servidor local, como Live Server.

## Como usar

1. Informe o nome do atendente no campo **Atendente**.
2. Cole as linhas da planilha no campo **Tabela da planilha**, ou clique em **Importar planilha**.
3. Selecione um cliente na lista ou use os controles de ordenacao.
4. Revise os dados de contato e marque os boletos que devem entrar no roteiro.
5. Use **Copiar abertura** ou **Copiar roteiro** para levar o texto para a area de transferencia.
6. Gere pedidos ao setor e copie as mensagens prontas.
7. Preencha o resultado da ligacao em **Gerar registros de contato**.
8. Copie as linhas geradas para os controles externo e interno.
9. Navegue para o proximo cliente conforme o atendimento progride.

Ao avancar para o proximo cliente, a aplicacao pode registrar a movimentacao nos contadores e marcar o cliente como trabalhado.

## Entrada de dados

O parser foi preparado para reconhecer linhas que contenham:

- Nome do cliente;
- CPF ou CNPJ seguido do nome;
- Codigo do cliente;
- Data de vencimento no formato `DD/MM/AAAA`;
- Tipo do titulo;
- Numero da nota;
- Valor do titulo;
- Valor dos juros;
- Valor atualizado;
- E-mail e telefone;
- Historico de contatos, quando presente.

Ao importar Excel com mais de uma aba com dados, a aplicacao abre um modal para o usuario escolher qual aba ler. A aba que contem `NOMESOCIAL` ou `VENCIMENTO` vem pre-selecionada e marcada como "Parece o relatorio"; se nenhuma tiver, a primeira aba vem pre-selecionada. Com uma unica aba, importa direto. Cancelar o modal cancela a importacao.

Para arquivos CSV, TSV e TXT, o sistema tenta detectar automaticamente o separador e tambem aceita texto separado por tabs.

## Estrutura do projeto

```text
.
├── index.html
├── css/
│   ├── style.css
│   └── roteiro.css        # Aba Roteiro (grupos)
└── js/
    ├── App.js             # Inicializacao e orquestracao da interface
    ├── state.js           # Estado global e preferencias do navegador
    ├── utils.js           # Formatacao, validacoes e utilitarios
    ├── clipboard.js       # Copia para a area de transferencia
    ├── parser.js          # Interpretacao das linhas da planilha
    ├── importer.js        # Importacao de Excel, CSV, TSV e TXT
    ├── queue.js           # Ordenacao, filtros e navegacao
    ├── history.js         # Historico de contatos
    ├── scriptBuilder.js   # Montagem do roteiro de ligacao
    ├── requests.js        # Pedidos de parcelamento, desconto e reenvio
    ├── records.js         # Registros dos controles interno e externo
    ├── counters.js        # Contadores e preferencias diarias
    └── viewer.js          # Visualizacao das linhas importadas
```

## Privacidade e persistencia

- Nenhuma informacao do arquivo e enviada para um servidor pela aplicacao;
- Os contadores, tema, atendente, ordenacao e preferencias sao guardados no `localStorage`;
- O conteudo importado permanece na sessao da pagina;
- Limpar os dados do site no navegador remove as preferencias e contadores salvos;
- Arquivos Excel usam uma biblioteca carregada por CDN, portanto o acesso ao arquivo em si nao exige rede apos o carregamento da biblioteca, mas abrir essa pagina pela primeira vez pode exigir conexao com a internet.

## Navegadores

Utilize um navegador moderno com suporte a:

- Modulos JavaScript;
- `localStorage`;
- `Intl.NumberFormat`;
- `Clipboard API` ou permissao equivalente para copia.
