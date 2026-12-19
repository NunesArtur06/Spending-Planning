"""Leitor automático de CSV: um exemplo anonimizado de cada formato e um teste para cada confusão possível.

Os layouts dos bancos seguem o formato típico de cada exportação; nomes, contas e valores são fictícios.
"""

from datetime import date

import pytest

from app.services.parsers.auto_csv import DateReader, ler, number_format, to_number

HOJE = date(2026, 12, 15)


def _ler(text: str, nome: str = "extrato.csv", enc: str = "utf-8", **kw):
    return ler(text.encode(enc), nome, hoje=HOJE, **kw)


def _vals(leitura):
    return [x["v"] for x in leitura.linhas]


# ---------------------------------------------------------------------------
# Um exemplo de cada banco
# ---------------------------------------------------------------------------
def test_itau_sem_cabecalho_e_linha_de_saldo():
    csv = "02/12/2026;PIX TRANSF JOAO P02/12;-50,00\n03/12/2026;REND PAGO APLIC AUT MAIS;0,12\n05/12/2026;SALARIO EMPRESA X;3.500,00\n05/12/2026;SALDO DO DIA;3.950,12\n"
    L = _ler(csv, "itau_extrato_122026.csv")
    assert L.ok and L.origem["inst"] == "Itaú" and L.origem["tipo"] == "conta"
    assert _vals(L) == [-50.0, 0.12, 3500.0]  # 3.500,00 é três mil e quinhentos; a linha de saldo não vira lançamento
    assert L.origem["saldo_fim"] == 3950.12 and L.origem["data_saldo_fim"] == "2026-12-05"
    assert any("não tem cabeçalho" in a for a in L.avisos)


def test_bradesco_titulo_credito_debito_continuacao_total_e_latin1():
    csv = "\n".join([
        "Extrato de: Agência: 1234 | Conta: 12345-6",
        "Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$);",
        "30/11/2026;SALDO ANTERIOR;;;;1.000,00;",
        "01/12/2026;PIX ENVIADO;123456;;-50,00;950,00;",
        ";FULANO DE TAL;;;;;",
        "02/12/2026;TRANSFERENCIA PIX;223344;1.200,00;;2.150,00;",
        ";REM: EMPRESA ABC LTDA;;;;;",
        "03/12/2026;TARIFA BANCARIA;0;;-12,90;2.137,10;",
        ";Total;;1.200,00;-62,90;;",
    ])
    L = _ler(csv, "bradesco-dez.csv", enc="latin-1")
    assert L.ok and L.origem["inst"] == "Bradesco" and L.origem["cc"] == "123456"
    assert _vals(L) == [-50.0, 1200.0, -12.90]
    assert [x["banco"] for x in L.linhas[:2]] == ["PIX ENVIADO — FULANO DE TAL", "TRANSFERENCIA PIX — REM: EMPRESA ABC LTDA"]
    assert L.origem["saldo_ini"] == 1000.0 and L.origem["saldo_fim"] == 2137.10
    assert L.sinal == "debcred"


def test_santander_saldo_em_ordem_decrescente():
    csv = "Data;Histórico;Documento;Valor (R$);Saldo (R$)\n05/12/2026;PAGAMENTO DE BOLETO;001;-200,00;800,00\n03/12/2026;PIX RECEBIDO MARIA;002;500,00;1.000,00\n01/12/2026;COMPRA CARTAO DEBITO MERCADO;003;-100,00;500,00\n"
    L = _ler(csv, "Santander extrato.csv")
    assert L.ok and L.origem["inst"] == "Santander"
    assert _vals(L) == [-200.0, 500.0, -100.0]
    assert L.origem["saldo_fim"] == 800.0 and L.origem["data_saldo_fim"] == "2026-12-05"


def test_caixa_data_compacta_tipo_dc_e_ponto_decimal():
    csv = '"Conta";"Data_Mov";"Nr_Doc";"Historico";"Valor";"Deb_Cred"\n"0000000123456";"20261201";"000123";"SAQUE ATM";"100.00";"D"\n' \
          '"0000000123456";"20261202";"000124";"CRED PIX";"250.50";"C"\n"0000000123456";"20261203";"000000";"SALDO DIA";"150.50";"C"\n'
    L = _ler(csv, "caixa_extrato.csv")
    assert L.ok and L.sinal == "tipo"
    assert [(x["d"], x["v"]) for x in L.linhas] == [("2026-12-01", -100.0), ("2026-12-02", 250.5)]
    assert L.origem["inst"] == "Caixa" and L.origem["cc"] == "123456" and L.origem["saldo_fim"] == 150.5


def test_inter_titulo_com_saldo_e_descricao_em_duas_colunas():
    csv = "Extrato Conta Corrente \nConta ;12345678\nPeríodo ;01/12/2026 a 15/12/2026\nSaldo ;1.284,56\n\n" \
          "Data Lançamento;Histórico;Descrição;Valor;Saldo\n01/12/2026;Pix enviado ;Maria Souza;-50,00;1.184,56\n02/12/2026;Pix recebido ;Joao Pereira;100,00;1.284,56\n"
    L = _ler(csv, "Extrato-Inter-12-2026.csv")
    assert L.ok and L.origem["inst"] == "Inter" and L.origem["cc"] == "12345678"
    assert [x["banco"] for x in L.linhas] == ["Pix enviado — Maria Souza", "Pix recebido — Joao Pereira"]
    assert L.origem["saldo_fim"] == 1284.56


def test_c6_conta_entrada_saida_zeradas_e_duas_datas():
    csv = "EXTRATO DE CONTA CORRENTE C6 BANK\nAgência: 1 / Conta: 12345678-9\n\n" \
          "Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)\n" \
          "01/12/2026,02/12/2026,Pix enviado,MARIA SOUZA,0.00,50.00,950.00\n03/12/2026,03/12/2026,Pix recebido,JOAO PEREIRA,200.00,0.00,1150.00\n"
    L = _ler(csv, "extrato.csv")
    assert L.ok and L.origem["inst"] == "C6 Bank"
    assert [(x["d"], x["v"]) for x in L.linhas] == [("2026-12-01", -50.0), ("2026-12-03", 200.0)]  # vale a data do lançamento


def test_c6_cartao_parcela_final_e_moeda_estrangeira():
    csv = "Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)\n" \
          "28/11/2026;JOAO P;1234;Supermercado;MERCADO BOM;Única;0;0;150,00\n30/11/2026;JOAO P;5678;Departamento;LOJA X;2/3;0;0;100,00\n" \
          "01/12/2026;JOAO P;1234;Serviços;APP STREAMING;Única;9,99;5,40;53,95\n02/12/2026;JOAO P;1234;-;Inclusao de Pagamento    ;Única;0;0;-500,00\n"
    L = _ler(csv, "Fatura_C6_dez.csv")
    assert L.ok and L.tipo == "cartao" and L.origem["inst"] == "C6 Bank" and L.origem["fim"] == "1234"
    assert _vals(L) == [-150.0, -100.0, -53.95, 500.0]  # compras viram gasto; vale o valor em reais
    assert L.linhas[1]["parc"] == (2, 3) and L.linhas[0]["parc"] is None
    assert L.linhas[0]["cat_banco"] == "Supermercado"


def test_inter_cartao_tipo_com_parcela_e_valor_com_rs():
    csv = '"Data","Lançamento","Categoria","Tipo","Valor"\n"28/11/2026","MERCADO BOM","SUPERMERCADO","Compra à vista","R$ 150,00"\n' \
          '"30/11/2026","LOJA X","VESTUARIO","Parcela 2/3","R$ 100,00"\n"05/12/2026","PAGAMENTO ON LINE","OUTROS","Pagamento","-R$ 500,00"\n'
    L = _ler(csv, "fatura-inter-dez.csv")
    assert L.ok and L.tipo == "cartao" and _vals(L) == [-150.0, -100.0, 500.0]
    assert L.linhas[1]["parc"] == (2, 3)


def test_mercado_pago_resumo_antes_do_cabecalho():
    csv = "INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE\n100,00;500,00;-200,00;400,00\n\n" \
          "RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE\n" \
          "01-12-2026;Pagamento com QR Pix MERCADO;111;-50,00;50,00\n02-12-2026;Transferência recebida JOAO;222;500,00;550,00\n03-12-2026;Pagamento DROGARIA;333;-150,00;400,00\n"
    L = _ler(csv, "account_statement_mercadopago.csv")
    assert L.ok and L.origem["inst"] == "Mercado Pago"
    assert _vals(L) == [-50.0, 500.0, -150.0] and [x["ext"] for x in L.linhas] == ["111", "222", "333"]
    assert L.origem["saldo_ini"] == 100.0 and L.origem["saldo_fim"] == 400.0


def test_picpay_hora_separada_e_sinal_antes_do_rs():
    csv = 'Data;Hora;Descrição;Valor;Saldo\n"15/12/2026";"10:30";"Pix enviado para Maria";"- R$ 30,00";"R$ 70,00"\n"14/12/2026";"09:00";"Pix recebido de Joao";"R$ 100,00";"R$ 100,00"\n'
    L = _ler(csv, "picpay.csv")
    assert L.ok and L.origem["inst"] == "PicPay" and _vals(L) == [-30.0, 100.0]


def test_planilha_de_app_com_situacao_cancelada_e_pendente():
    csv = 'Data,Descrição,Categoria,Valor,Situação\n01/12/2026,Aluguel,Moradia,"-1.500,00",Pago\n02/12/2026,Show,Lazer,"-200,00",Cancelado\n20/12/2026,Internet,Casa,"-99,90",Pendente\n'
    L = _ler(csv, "organizze.csv")
    assert L.ok and _vals(L) == [-1500.0, -99.9]  # cancelado não entra
    assert L.linhas[1]["agendado"] is True


# ---------------------------------------------------------------------------
# Arquivo com várias contas e cartões (exportação "Minhas Finanças" do BB / Open Finance)
# ---------------------------------------------------------------------------
AGREGADO = "\n".join([
    "Descrição;Valor;Data;Quantidade de Parcelas;Número da Parcela;Descrição Complementar;Categoria;Sub-Categoria;Origem;Instituição;Agência;Conta",
    "IOF de Compra Internacional;--4.00;12/12/2026;0;0;Mastercard 1111;Tarifas e impostos;Encargos e Tarifas;Cartão;Nubank;0;",
    "Pix Enviado;--30.00;12/12/2026;0;0;Ana Clara Lima;Outros;Transferência;Conta;Banco do Brasil;1234;56789",
    "Pix Recebido;30.00;12/12/2026;0;0;Joao Pereira;Receitas;Outros Rendimentos;Conta;Banco do Brasil;1234;56789",
    "Pix Enviado;--30.00;12/12/2026;0;0;Joao Pereira da Silva;Outros;Transferência;Conta;Nubank;1;99887766",
    "Loja Online;--61.34;16/10/2026;3;1;Mastercard 1111;Outros;Gastos Diversos;Cartão;Nubank;0;",
    "Loja Online;--61.33;01/11/2026;3;2;Mastercard 2222;Outros;Gastos Diversos;Cartão;Nubank;0;",
    "Pagamento Amento Recebido;145.20;07/12/2026;0;0;Mastercard 1111;Receitas;Outros Rendimentos;Cartão;Nubank;0;",
    "Pagamento de Fatura;--145.20;07/12/2026;0;0;;Outros;Gastos Diversos;Conta;Nubank;1;99887766",
    "Resgate de Investimento;--200.00;07/12/2026;0;0;;Investimentos;Aplicação;Conta;Nubank;1;99887766",
    "Resgate de Investimento;30.00;03/12/2026;0;0;;Investimentos;Resgate de Investimentos;Conta;Nubank;1;99887766",
    "Padaria Central;--12.80;11/12/2026;0;0;Padaria Central;Alimentação;Bar, Rest. e Padaria;Conta;Banco do Brasil;1234;56789",
    "Pix Recebido;13.00;11/12/2026;0;0;Ana Clara Lima;Receitas;Outros Rendimentos;Conta;Nubank;1;99887766",
    "Salario;1400.00;07/12/2026;0;0;;Receitas;Salário;Conta;Banco Brb;169;1690012345",
]) + "\n"


def test_agregado_separa_cada_conta_e_cartao():
    L = _ler(AGREGADO, "document.csv")
    assert L.ok and L.multi
    fontes = {f["origem"]["chave"]: f for f in L.fontes.values()}
    assert set(fontes) == {"nubank:cartao", "banco do brasil:conta:56789", "nubank:conta:99887766", "brb:conta:1690012345"}
    assert fontes["nubank:cartao"]["fins"] == ["1111", "2222"]
    assert fontes["brb:conta:1690012345"]["origem"]["inst"] == "BRB"
    linhas = {x["linha"]: x for x in L.linhas}
    assert linhas[2]["v"] == -4.0 and linhas[2]["banco"] == "IOF de Compra Internacional"  # o número do cartão não entra na descrição
    assert linhas[3]["banco"] == "Pix Enviado — Ana Clara Lima"
    assert linhas[12]["banco"] == "Padaria Central"  # complemento igual à descrição não se repete
    assert linhas[6]["parc"] == (1, 3) and linhas[7]["parc"] == (2, 3) and linhas[2]["parc"] is None
    assert linhas[2]["cat_banco"] == "Tarifas e impostos › Encargos e Tarifas"


# ---------------------------------------------------------------------------
# Confusões possíveis
# ---------------------------------------------------------------------------
def test_utf16_com_tab_e_linha_sep_do_excel():
    csv = "Data\tDescrição\tValor\n01/12/2026\tMercado\t-10,50\n02/12/2026\tPadaria\t-5,00\n"
    assert _vals(ler(csv.encode("utf-16"), "x.csv", hoje=HOJE)) == [-10.5, -5.0]
    csv2 = "sep=;\nData;Descrição;Valor\n01/12/2026;Mercado;-10,50\n02/12/2026;Padaria;-5,00\n"
    assert _vals(_ler(csv2)) == [-10.5, -5.0]


def test_virgula_decimal_sem_aspas_em_csv_de_virgula():
    csv = "Data,Descrição,Valor\n01/12/2026,Mercado,-120,50\n02/12/2026,Padaria,-5,00\n03/12/2026,Salario,3.000,00\n"
    assert _vals(_ler(csv)) == [-120.5, -5.0, 3000.0]


@pytest.mark.parametrize("texto,fmt,esperado", [
    ("1.234,56", "BR", 1234.56), ("1,234.56", "US", 1234.56), ("1234.56", "US", 1234.56), ("R$ 1.234,56", "BR", 1234.56),
    ("-R$ 50,00", "BR", -50.0), ("50,00-", "BR", -50.0), ("(50,00)", "BR", -50.0), ("50,00 D", "BR", -50.0), ("50,00 C", "BR", 50.0),
    ("--16.00", "US", -16.0), ("−50,00", "BR", -50.0), ("1.234", "BR", 1234.0), ("+10,00", "BR", 10.0),
])
def test_formatos_de_valor(texto, fmt, esperado):
    assert to_number(texto, fmt) == esperado


def test_formato_do_numero_decidido_pela_coluna():
    # "1.500" sozinho é ambíguo; na coluna com "20,00" é mil e quinhentos
    assert number_format(["1.500", "20,00", "3,10"]) == "BR"
    assert number_format(["1,500.00", "20.00"]) == "US"
    csv = "Data;Descrição;Valor\n01/12/2026;Aluguel;-1.500\n02/12/2026;Padaria;-20,00\n"
    assert _vals(_ler(csv)) == [-1500.0, -20.0]


@pytest.mark.parametrize("valores,texto,esperado", [
    (["01/12/2026"], "01/12/2026", date(2026, 12, 1)),
    (["01/12/26"], "01/12/26", date(2026, 12, 1)),
    (["2026-12-01"], "2026-12-01 10:23:45", date(2026, 12, 1)),
    (["2026-12-01T10:23:45Z"], "2026-12-01T10:23:45Z", date(2026, 12, 1)),
    (["20261201"], "20261201", date(2026, 12, 1)),
    (["01.12.2026"], "01.12.2026", date(2026, 12, 1)),
    (["15 dez 2026"], "15 dez 2026", date(2026, 12, 15)),
    (["15/DEZ/2026"], "15/DEZ/2026", date(2026, 12, 15)),
    (["15 de dezembro de 2026"], "15 de dezembro de 2026", date(2026, 12, 15)),
    (["Dec 15, 2026"], "Dec 15, 2026", date(2026, 12, 15)),
    (["12/25/2026", "12/01/2026"], "12/01/2026", date(2026, 12, 1)),  # só vira mês/dia porque 25 não pode ser mês
    (["03/04/2026"], "03/04/2026", date(2026, 4, 3)),  # na dúvida, dia/mês (Brasil)
])
def test_formatos_de_data(valores, texto, esperado):
    assert DateReader(valores, HOJE).parse(texto) == esperado


def test_data_sem_ano_usa_o_periodo_do_extrato():
    csv = "Fatura do cartão\nPeríodo: 20/12/2025 a 19/01/2026\n\nData;Descrição;Valor\n28/12;Mercado;100,00\n05/01;Farmacia;50,00\n10/01;Pagamento recebido;-150,00\n"
    L = _ler(csv, "fatura.csv")
    assert [x["d"] for x in L.linhas] == ["2025-12-28", "2026-01-05", "2026-01-10"]
    assert any("não têm ano" in a for a in L.avisos)


def test_coluna_de_saldo_nunca_vira_valor_mesmo_sem_nome():
    # Cabeçalho sem nomes úteis: a coluna que acumula a outra é o saldo
    csv = "a;b;c;d\n01/12/2026;Mercado;-100,00;900,00\n02/12/2026;Salario;1.000,00;1.900,00\n03/12/2026;Padaria;-20,00;1.880,00\n"
    L = _ler(csv)
    assert L.ok and _vals(L) == [-100.0, 1000.0, -20.0] and L.papeis["saldo"] == 3


def test_sinal_corrigido_pela_coluna_de_saldo():
    # Banco que exporta saída positiva e entrada negativa: o saldo denuncia
    csv = "Data;Descrição;Valor;Saldo\n01/12/2026;Mercado;100,00;900,00\n02/12/2026;Salario;-1.000,00;1.900,00\n03/12/2026;Padaria;20,00;1.880,00\n"
    L = _ler(csv)
    assert _vals(L) == [-100.0, 1000.0, -20.0] and any("corrigido pela coluna de saldo" in a for a in L.avisos)


def test_todos_positivos_sem_tipo_nem_saldo_pede_confirmacao():
    csv = "Data;Descrição;Valor\n01/12/2026;Mercado;100,00\n02/12/2026;Salario;1.000,00\n03/12/2026;Padaria;20,00\n"
    L = _ler(csv, "extrato-conta.csv")
    assert not L.ok and any("positivos" in a for a in L.avisos)


def test_fatura_generica_com_compras_positivas_inverte():
    csv = "Data;Estabelecimento;Valor\n01/12/2026;Mercado;100,00\n02/12/2026;Farmacia;20,00\n05/12/2026;Pagamento efetuado;-500,00\n"
    L = _ler(csv, "cartao.csv")
    assert L.tipo == "cartao" and _vals(L) == [-100.0, -20.0, 500.0]


def test_extrato_de_conta_com_saidas_negativas_nao_inverte():
    csv = "Data;Descrição;Valor\n01/12/2026;Pix enviado Maria;-100,00\n02/12/2026;Pix recebido Joao;300,00\n05/12/2026;Pagamento de fatura;-500,00\n"
    L = _ler(csv, "conta.csv")
    assert L.tipo == "conta" and _vals(L) == [-100.0, 300.0, -500.0]


def test_cabecalho_repetido_secao_futura_e_rodape():
    csv = "\n".join([
        "Data;Descrição;Valor",
        "01/12/2026;Mercado;-10,00",
        "Data;Descrição;Valor",
        "02/12/2026;Padaria;-5,00",
        "Lançamentos futuros",
        "20/12/2026;Aluguel agendado;-1.500,00",
        "Valores sujeitos a alteração",
    ])
    L = _ler(csv)
    assert _vals(L) == [-10.0, -5.0, -1500.0] and L.linhas[2]["agendado"] is True


def test_identificador_repetido_nao_serve_e_unico_serve():
    rep = "Data;Descrição;Documento;Valor\n01/12/2026;Cafe;0;-5,00\n01/12/2026;Cafe;0;-5,00\n"
    L = _ler(rep)
    assert [x["ext"] for x in L.linhas] == ["", ""] and len(L.linhas) == 2  # dois cafés iguais continuam dois lançamentos
    uni = "Data;Descrição;Identificador;Valor\n01/12/2026;Cafe;a1;-5,00\n01/12/2026;Cafe;a2;-5,00\n"
    assert [x["ext"] for x in _ler(uni).linhas] == ["a1", "a2"]


def test_conta_e_agencia_numericas_nao_viram_valor():
    csv = "Agencia;Conta;Data;Lancamento;Valor\n1234;567890;01/12/2026;Mercado;-10,50\n1234;567890;02/12/2026;Padaria;-5,25\n1234;567890;03/12/2026;Pix recebido;100,00\n"
    L = _ler(csv, "itau.csv")
    assert _vals(L) == [-10.5, -5.25, 100.0] and L.origem["cc"] == "567890"


def test_linha_quebrada_no_meio_aparece_como_invalida():
    csv = "Data;Descrição;Valor\n01/12/2026;Mercado;-10,00\n31/02/2026;Data impossivel;-5,00\n03/12/2026;Padaria;abc\n04/12/2026;Farmacia;-7,00\n"
    L = _ler(csv)
    assert [x["erro"] for x in L.linhas] == [None, "Data inválida", "Valor inválido", None]


def test_valor_zero_e_cancelado_nao_viram_lancamento():
    csv = "Data;Descrição;Valor;Status\n01/12/2026;Compra cancelada;0,00;Concluído\n02/12/2026;Mercado;-10,00;Concluído\n03/12/2026;Loja;-50,00;Estornado\n"
    L = _ler(csv)
    assert _vals(L) == [-10.0] and L.ignoradas == 2


def test_mapeamento_do_usuario_tem_prioridade():
    csv = "a;b;c;d\n01/12/2026;Mercado;-120,50;-118,00\n02/12/2026;Farmacia;-23,90;-20,00\n03/12/2026;Cinema;-40,00;-35,00\n"
    L = _ler(csv)
    assert not L.ok and any("duas colunas" in a for a in L.avisos)
    L2 = _ler(csv, mapa={"d": 0, "desc": 1, "v": 3, "ext": -1, "inverter": True})
    assert L2.ok and _vals(L2) == [118.0, 20.0, 35.0]


def test_arquivo_sem_lancamentos_da_erro_claro():
    from app.services.parsers.base import StatementParseError
    with pytest.raises(StatementParseError):
        _ler("Nome;Telefone\nMaria;1234\n")
