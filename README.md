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

**3. Abra** <http://localhost:8000> no navegador e crie a sua conta.

A primeira conta criada fica com os dados que já estavam no app (quem usava antes do login não perde nada) e é a administradora: é ela que lê os feedbacks. Depois dela, só entra quem tiver um código de convite (ver [Publicar para testes](#publicar-para-testes)).

O app começa vazio. Para conhecer as telas sem usar seus dados, clique em **Carregar dados de exemplo** (dá para apagar depois em *Configurações*). Para parar, aperte `Ctrl+C` no terminal.

## Como usar

1. **Importe um extrato** em *Importar extrato*. Funciona com OFX e CSV de qualquer banco, inclusive arquivos com várias contas e cartões (como a exportação do "Minhas Finanças" do BB). O app acha sozinho as colunas; só pede para conferir quando o arquivo é ambíguo.
2. **Confira a prévia.** O app mostra cada lançamento já classificado e sugere o que falta cadastrar: a conta, o cartão, as assinaturas, as aplicações. Desmarque o que não quiser.
3. **Confirme.** A partir daí os gráficos, as faturas e os saldos se atualizam sozinhos.

Importar o mesmo arquivo de novo não duplica nada. As alterações são salvas automaticamente.

**Mais recursos**

- **Regras de categoria** (*Configurações → Regras de categoria*): "se a descrição contém *uber*, é Transporte". A regra pode olhar também o valor (exato ou numa faixa), a conta ou o cartão e se é entrada ou saída, e pode dar um nome padrão, pôr uma tag, ignorar o lançamento na importação ou só sugerir. Vale a primeira regra da lista que bater (arraste para mudar a ordem). As regras agem na importação; para os lançamentos que já existem, *Criar e aplicar* (ou *Aplicar aos existentes*, na lista) mostra antes o que muda e pode ser desfeito. Desligando *Mostrar nos gráficos*, o que bate com a regra sai dos gráficos e totais por categoria do Dashboard e dos Relatórios, sem mexer em saldos, faturas e orçamentos. Ao trocar a categoria de um lançamento, o app oferece *Sempre categorizar assim*.
- **Busca e filtros**: em *Transações*, a busca aceita nome ou valor (`45,90` acha entradas e saídas; `45` acha de 45,00 a 45,99; `-45` só saídas). Tipo, movimento, status, origem e tags ficam em *Filtros avançados*.
- **Investimentos**: clique num ativo para ver quanto está aplicado, o resultado, as movimentações e cada atualização de valor ("da última vez, foi de X para Y"), com o rendimento separado do que você aplicou ou resgatou.
- **Exportar**: em *Transações*, *Exportar* baixa uma planilha (Excel ou CSV) com os lançamentos dos filtros da tela, no período que você escolher. *Relatórios* e *Contas a pagar* também exportam, e o relatório sai em PDF pelo botão *PDF* (use "Salvar como PDF" na janela de impressão).
- **Notas**: valores a cobrar ou a pagar, lembretes e listas, com fotos e PDFs anexados. A nota fixada aparece no Dashboard. Quando o dinheiro passar de mão, *Virar lançamento* ou *Virar conta a pagar* cria o registro e fecha a nota. Notas não mexem nos saldos.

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
| `web/views4.js` | Exportação (planilha e PDF), regras de categoria e notas. |
| `web/views5.js` | Detalhe de um investimento: histórico de valores e movimentações. |
| `web/api.js` | Conversa com o backend: carrega e salva os dados. |
| `web/demo.js` | Dados de exemplo (todos fictícios). |
| `backend/app/main.py` | Inicia a API e serve o site. |
| `backend/app/api/v1/` | Rotas da API: dados (`state.py`), arquivos (`files.py`), importação (`imports.py`), exportação (`exports.py`), regras (`rules.py`) e recorrências duplicadas (`series.py`). |
| `backend/app/services/rules.py` | Regras de categoria: o teste de cada regra, a aplicação na importação e nos lançamentos existentes, e o desfazer. |
| `backend/app/services/series_dedupe.py` | Recorrências duplicadas: quando duas séries são a mesma conta (estabelecimento, valor parecido, mesma conta ou cartão) e a junção que mantém os pagamentos. A importação usa as mesmas regras para não sugerir uma série que já existe. |
| `backend/app/services/sheets.py` | Gera as planilhas (CSV e XLSX); `transactions_export.py` aplica os mesmos filtros da tela Transações. |
| `backend/app/services/importer.py` | O coração da importação: classifica cada lançamento e sugere as configurações. |
| `backend/app/services/parsers/` | Leitores de extrato: Nubank, Banco do Brasil e OFX têm leitor próprio; qualquer outro CSV passa pelo leitor automático (`auto_csv.py`). |
| `backend/app/services/store.py` | Grava e lê os dados no banco. |
| `backend/app/schemas/state.py` | Valida cada tipo de registro antes de gravar. |

A documentação das rotas da API fica em <http://localhost:8000/docs> com o app rodando.

## O que a importação reconhece

- **Qualquer CSV**: acha o cabeçalho (mesmo com linhas de título antes), as colunas de data, descrição e valor (ou crédito e débito), o formato dos números e das datas e o sinal certo. A lista do que é tratado está no início de `backend/app/services/parsers/auto_csv.py`.
- **Suas contas e cartões**, pelo nome e pelo conteúdo do arquivo; cria os que ainda não existem. Num arquivo com várias contas e cartões, cada lançamento vai para a sua origem.
- **O mesmo lançamento vindo de outro arquivo** (o CSV do banco e depois o de um agregador, por exemplo): fica marcado como provável duplicado.
- **Transferências entre contas suas** (Pix para o seu próprio nome): não contam como receita nem despesa. O seu nome só é deduzido com prova (o mesmo valor saindo de uma conta sua e entrando em outra com esse nome, ou o nome no cabeçalho do extrato); senão, o app pergunta.
- **Pagamentos de fatura**, na conta e no cartão, registrados uma vez só.
- **Estornos e reembolsos** de valor exato.
- **Parcelas**: liga as parcelas da mesma compra e prevê as próximas.
- **Assinaturas, Pix agendados e contas mensais**: viram lembretes em *Contas a pagar*.
- **Aplicações e resgates** (Caixinha, RDB, CDB, Tesouro, fundos…): vão para *Investimentos*.
- **Categorias**: aprende com o que você já classificou antes. Suas regras de categoria vêm por cima disso, e o que você muda na prévia vale mais que tudo.

## Como os totais são calculados

- **Entradas e saídas das contas:** todo dinheiro que entra ou sai das contas, inclusive transferências entre contas suas e pagamento de fatura. Compras no cartão, aplicações e resgates ficam de fora. É a mesma regra do "Minhas Finanças" do Banco do Brasil.
- **Receitas e despesas:** o que você ganhou e gastou, por categoria, com as compras no cartão e sem as transferências entre contas suas.
- **Fatura do cartão:** é a soma das compras registradas. O arquivo do banco pode omitir compras: em *Cartões*, use *Conferir com o banco* para informar o total da fatura e ver se falta ou sobra algo. A importação também avisa quando há IOF de compra internacional sem a compra.
- **Saldo das contas:** quando o arquivo não informa o saldo, o app usa uma estimativa e pede o valor real no painel.

## Dados

- Rodando no seu computador, tudo fica na pasta `data/`. Cada conta só vê os próprios dados e arquivos.
- **Backup:** *Configurações → Baixar backup* (inclui regras e notas; os arquivos anexados ficam em `data/arquivos`); para voltar, *Restaurar backup*.
- **Zerar o app:** *Configurações → Apagar todos os dados*. Ou pare o servidor e apague a pasta `data/`.
- Para mudar onde os dados ficam, copie `backend/.env.example` para `backend/.env` e ajuste `DATABASE_URL` e `FILES_DIR`.
- **Contas:** em *Configurações → Conta e privacidade* dá para sair, trocar a senha e apagar a conta (apaga também os dados e os arquivos dela). As senhas ficam guardadas só como hash (scrypt).

## Publicar para testes

O app pode ficar online no [Fly.io](https://fly.io) para outras pessoas testarem, cada uma com a própria conta. Ele roda numa máquina pequena em Ashburn (EUA), com um disco de 1 GB para o banco, os arquivos e os backups. Quando ninguém está usando, a máquina desliga sozinha e liga de novo no primeiro acesso (leva alguns segundos).

**Configuração (uma vez só, dá para fazer pelo celular)**

1. Crie uma conta no Fly.io.
2. No painel do Fly, escolha a organização *Personal* e abra **Tokens**. Crie um token da organização e copie.
3. No GitHub, abra o repositório em **Settings → Secrets and variables → Actions**:
   - aba **Secrets**: crie `FLY_API_TOKEN` com o token do passo 2;
   - aba **Secrets**: crie `INVITE_CODES` com um ou mais códigos de convite separados por vírgula (ex.: `amigos2027`);
   - aba **Variables**: crie `FLY_APP` com o nome do app, que vira o endereço `https://NOME.fly.dev`. Tem que ser único no Fly (ex.: `spending-planning-artur`).
4. Em **Actions**, abra **Configurar Fly.io** e clique em **Run workflow**. Ele cria o app e o disco, grava os convites e publica. O endereço aparece no resumo da execução.
5. Abra o endereço e **crie a sua conta antes de mandar os convites**: a primeira conta é a administradora.

**Convidar pessoas:** mande o link `https://NOME.fly.dev/entrar.html?convite=SEU-CODIGO`; o código já vem preenchido. Para trocar ou encerrar convites, mude `INVITE_CODES` e rode **Configurar Fly.io** de novo. Quem já tem conta continua entrando.

**Atualizações:** cada push na `main` (ou merge de PR) publica a versão nova sozinho, pela automação **Deploy**.

**Feedback:** quem testa usa o botão de balão no topo (ou a faixa "Versão de testes"). Os comentários chegam em *Configurações → Feedback*, só para a conta administradora, com a tela em que a pessoa estava.

**Backups:** o app guarda uma cópia do banco por dia em `/data/backups` (as 7 mais recentes). Os arquivos enviados ficam em `/data/arquivos`.

**Privacidade:** os dados de quem testa ficam no servidor que você controla. Avise as pessoas disso antes de elas importarem extratos reais.

**Custo:** o plano gratuito do Fly.io inclui US$ 5 de uso por mês, o que deve cobrir uma máquina pequena com desligamento automático e um disco de 1 GB. Se o uso passar disso, o Fly muda a conta para o plano pago e cobra o mês inteiro, não só a diferença; acompanhe em *Billing* no painel.
