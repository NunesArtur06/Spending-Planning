# Spending Planning

App para acompanhar as finanças pessoais. Você importa os extratos do banco e as faturas do cartão, e ele organiza tudo: saldos, faturas, parcelas, assinaturas, investimentos, orçamento e metas.

O app só **mostra** as finanças. Ele não faz pagamentos, transferências nem qualquer operação no banco.

## Como rodar

Você precisa do [Python](https://www.python.org/downloads/) 3.10 ou mais novo. Não precisa de Node nem de banco de dados: tudo roda com o Python.

**1. Instale (só na primeira vez)**

Windows (PowerShell):

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

macOS ou Linux:

```bash
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

**2. Inicie**

Windows (PowerShell), dentro da pasta `backend`:

```powershell
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

macOS ou Linux, dentro da pasta `backend`:

```bash
.venv/bin/python -m uvicorn app.main:app --port 8000
```

**3. Abra** <http://localhost:8000> no navegador.

O app começa vazio. Para conhecer as telas sem usar seus dados, clique em **Carregar dados de exemplo** (dá para apagar depois em *Configurações*). Para parar, aperte `Ctrl+C` no terminal.

## Como usar

1. **Importe um extrato** em *Importar extrato*. Funciona com OFX de qualquer banco, CSV do Nubank (conta e cartão), CSV do Banco do Brasil e qualquer outro CSV (aí você indica as colunas).
2. **Confira a prévia.** O app mostra cada lançamento já classificado e sugere o que falta cadastrar: a conta, o cartão, as assinaturas, as aplicações. Desmarque o que não quiser.
3. **Confirme.** A partir daí os gráficos, as faturas e os saldos se atualizam sozinhos.

Importar o mesmo arquivo de novo não duplica nada. As alterações são salvas automaticamente.

## Como o projeto funciona

São duas partes, e o backend serve as duas no mesmo endereço:

```
web/        o site: HTML, CSS e JavaScript puro, sem build
backend/    a API em Python (FastAPI): guarda os dados e lê os extratos
data/       criada ao iniciar: o banco (finance.db) e os arquivos enviados; fica fora do git
```

O site carrega todos os dados ao abrir, faz os cálculos no navegador e envia ao backend só o que mudou.

**Onde está cada coisa**

| Arquivo | O que faz |
|---|---|
| `web/index.html` | Estrutura da página e todo o CSS. |
| `web/data.js` | Listas de dados (contas, cartões, transações…) e funções de data. |
| `web/core.js` | Regras de cálculo: saldos, faturas, fluxo de caixa, contas a pagar. |
| `web/views1.js` | Telas de transações, conciliação e o assistente de importação. |
| `web/views2.js` | Telas de recorrências, documentos e configurações. |
| `web/views3.js` | Dashboard, contas, cartões, metas, orçamento, investimentos, contas a pagar e relatórios. |
| `web/api.js` | Conversa com o backend: carrega e salva os dados. |
| `web/demo.js` | Dados de exemplo (todos fictícios). |
| `backend/app/main.py` | Inicia a API e serve o site. |
| `backend/app/api/v1/` | Rotas da API: dados (`state.py`), arquivos (`files.py`) e importação (`imports.py`). |
| `backend/app/services/importer.py` | O coração da importação: classifica cada lançamento e sugere as configurações. |
| `backend/app/services/parsers/` | Leitores de cada formato de extrato (Nubank, Banco do Brasil, OFX, CSV genérico). |
| `backend/app/services/store.py` | Grava e lê os dados no banco. |
| `backend/app/schemas/state.py` | Valida cada tipo de registro antes de gravar. |

A documentação das rotas da API fica em <http://localhost:8000/docs> com o app rodando.

## O que a importação reconhece

- **Suas contas e cartões**, pelo nome e pelo conteúdo do arquivo; cria os que ainda não existem.
- **Transferências entre contas suas** (Pix para o seu próprio nome): não contam como receita nem despesa.
- **Pagamentos de fatura**, na conta e no cartão, registrados uma vez só.
- **Estornos e reembolsos** de valor exato.
- **Parcelas**: liga as parcelas da mesma compra e prevê as próximas.
- **Assinaturas, Pix agendados e contas mensais**: viram lembretes em *Contas a pagar*.
- **Aplicações e resgates** (Caixinha, RDB, CDB, Tesouro, fundos…): vão para *Investimentos*.
- **Categorias**: aprende com o que você já classificou antes.

## Dados

- Tudo fica no seu computador, na pasta `data/`.
- **Backup:** *Configurações → Baixar backup*; para voltar, *Restaurar backup*.
- **Zerar o app:** *Configurações → Apagar todos os dados*. Ou pare o servidor e apague a pasta `data/`.
- Para mudar onde os dados ficam, copie `backend/.env.example` para `backend/.env` e ajuste `DATABASE_URL` e `FILES_DIR`.

## Testes

Dentro da pasta `backend`:

```powershell
.venv\Scripts\python -m pytest
```

No macOS ou Linux: `.venv/bin/python -m pytest`.
