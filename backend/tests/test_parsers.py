from datetime import date

import pytest

from app.services.parsers.banco_brasil import BancoDoBrasilCsvParser
from app.services.parsers.base import MappingRequiredError
from app.services.parsers.dynamic_csv import DynamicCustomCsvParser
from app.services.parsers.nubank_account import NubankAccountCsvParser
from app.services.parsers.nubank_card import NubankCardCsvParser
from app.services.parsers.ofx_parser import UniversalOfxParser


def test_banco_do_brasil_parser_handles_double_dash_and_br_dates():
    csv_data = (
        "Descrição;Valor;Data;Número do Documento;Descrição Complementar;Categoria;Sub-Categoria\n"
        "Compra com Cartão;--16.00;02/12/2026;12345;PADARIA BOM PAO;Alimentação;Padaria\n"
        "Pix Recebido;150,50;03/12/2026;999;REEMBOLSO;Receitas;Pix\n"
        "Saldo do Dia;134.50;03/12/2026;000;;; \n"
    ).encode("utf-8")

    items = BancoDoBrasilCsvParser().parse(
        csv_data, user_id="u1", account_id="bb", filename="bb.csv"
    )
    assert len(items) == 2
    assert items[0].occurred_at == date(2026, 12, 2)
    assert items[0].amount == -16.00
    assert items[0].suggested_kind == "expense"
    assert "PADARIA BOM PAO" in items[0].raw_description
    assert items[1].amount == 150.50
    assert items[1].suggested_kind == "income"


def test_nubank_account_parser_uses_identificador_uuid():
    csv_data = (
        "Data,Valor,Identificador,Descrição\n"
        "04/12/2026,-29.99,674f8a10-1111-4444-8888-abcdef123456,Uber Viagem\n"
        "05/12/2026,1521.00,674f8a10-2222-4444-8888-abcdef123456,Salário\n"
    ).encode("utf-8")

    items = NubankAccountCsvParser().parse(
        csv_data, user_id="u1", account_id="nu-acc", filename="nu_conta.csv"
    )
    assert len(items) == 2
    assert items[0].external_id == "674f8a10-1111-4444-8888-abcdef123456"
    assert items[0].amount == -29.99
    assert items[0].occurred_at == date(2026, 12, 4)
    assert items[1].amount == 1521.00


def test_nubank_card_parser_inverts_purchase_sign():
    csv_data = (
        "date,title,amount\n"
        "2026-12-06,Jantar Restaurante Sabor,180.00\n"
        "2026-12-07,Pagamento recebido,-101.00\n"
    ).encode("utf-8")

    items = NubankCardCsvParser().parse(
        csv_data, user_id="u1", account_id="nu-cc", filename="nubank_card.csv"
    )
    assert len(items) == 2
    assert items[0].occurred_at == date(2026, 12, 6)
    assert items[0].amount == -180.00
    assert items[0].suggested_kind == "expense"
    assert items[1].amount == 101.00


def test_universal_ofx_parser_extracts_fitid_and_memo():
    ofx_payload = """OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
  <BANKMSGSRSV1>
    <STMTTRNRS>
      <STMTRS>
        <CURDEF>BRL
        <BANKACCTFROM>
          <BANKID>0070
          <ACCTID>12345
          <ACCTTYPE>CHECKING
        </BANKACCTFROM>
        <BANKTRANLIST>
          <DTSTART>20261201
          <DTEND>20261209
          <STMTTRN>
            <TRNTYPE>CREDIT
            <DTPOSTED>20261201120000
            <TRNAMT>1521.00
            <FITID>FITID-BRB-001
            <MEMO>CREDITO SALARIO EMPRESA
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>DEBIT
            <DTPOSTED>20261202120000
            <TRNAMT>-152.10
            <FITID>FITID-BRB-002
            <MEMO>PIX ENVIADO DIZIMO
          </STMTTRN>
        </BANKTRANLIST>
      </STMTRS>
    </STMTTRNRS>
  </BANKMSGSRSV1>
</OFX>
""".encode("utf-8")

    items = UniversalOfxParser().parse(
        ofx_payload, user_id="u1", account_id="brb", filename="brb.ofx"
    )
    assert len(items) == 2
    assert items[0].external_id == "ofx:brb:FITID-BRB-001"
    assert items[0].amount == 1521.00
    assert items[0].occurred_at == date(2026, 12, 1)
    assert items[1].amount == -152.10


def test_dynamic_custom_csv_raises_mapping_required_then_parses():
    raw_csv = (
        "Data_Mov;Hist_Lancamento;Vlr_Doc\n"
        "08/12/2026;MERCADO MODELO;-112,40\n"
        "09/12/2026;REEMBOLSO;45,00\n"
    ).encode("utf-8")

    parser = DynamicCustomCsvParser()
    with pytest.raises(MappingRequiredError) as exc_info:
        parser.parse(raw_csv, user_id="u1", account_id="custom", filename="gen.csv")

    assert exc_info.value.headers == ["Data_Mov", "Hist_Lancamento", "Vlr_Doc"]
    assert len(exc_info.value.sample_rows) == 2

    items = parser.parse(
        raw_csv,
        user_id="u1",
        account_id="custom",
        filename="gen.csv",
        custom_mapping={
            "delimiter": ";",
            "date_col": "Data_Mov",
            "description_col": "Hist_Lancamento",
            "amount_col": "Vlr_Doc",
            "number_format": "BR",
        },
    )
    assert len(items) == 2
    assert items[0].amount == -112.40
    assert items[1].amount == 45.00


# --- Casos adicionais (endurecimento) ---
from app.services.parsers import StatementParseError, detect_preset, get_parser  # noqa: E402


def test_identical_rows_in_same_file_are_not_collapsed_and_ids_are_stable():
    csv_data = (
        "Descrição;Valor;Data;Número do Documento;Descrição Complementar\n"
        "Compra com Cartão;--5.00;02/12/2026;1;CAFE\n"
        "Compra com Cartão;--5.00;02/12/2026;1;CAFE\n"
    ).encode("utf-8")
    parser = BancoDoBrasilCsvParser()
    first = parser.parse(csv_data, user_id="u1", account_id="bb", filename="bb.csv")
    again = parser.parse(csv_data, user_id="u1", account_id="bb", filename="bb.csv")
    assert len(first) == 2
    assert first[0].external_id != first[1].external_id
    assert [i.external_id for i in first] == [i.external_id for i in again]


def test_banco_do_brasil_new_layout_uses_tipo_lancamento_for_sign():
    csv_data = (
        '"Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento"\n'
        '"01/12/2026","Saldo Anterior","","","1.000,00",""\n'
        '"02/12/2026","Pix - Enviado","02/12 10:00 Mercado X","1","45,90","Saída"\n'
        '"03/12/2026","Pix - Recebido","03/12 09:00 Fulano","2","100,00","Entrada"\n'
    ).encode("latin-1")
    items = BancoDoBrasilCsvParser().parse(csv_data, user_id="u1", account_id="bb", filename="bb.csv")
    assert [i.amount for i in items] == [-45.90, 100.00]
    assert "Mercado X" in items[0].raw_description


def test_nubank_card_marks_bill_payment_as_internal_and_refund_reduces_spend():
    csv_data = b"date,title,amount\n2026-12-06,Loja,50.00\n2026-12-07,Estorno Loja,-20.00\n2026-12-08,Pagamento recebido,-101.00\n"
    items = NubankCardCsvParser().parse(csv_data, user_id="u1", account_id="nu-cc", filename="fatura.csv")
    assert items[0].amount == -50.00 and items[0].suggested_kind == "expense"
    assert items[1].amount == 20.00 and items[1].suggested_kind == "expense"
    assert items[2].suggested_kind == "internal_transfer"


def test_ofx_with_bom_and_leading_whitespace_is_accepted():
    payload = (
        "﻿\n  OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nSECURITY:NONE\nENCODING:USASCII\n"
        "CHARSET:1252\nCOMPRESSION:NONE\nOLDFILEUID:NONE\nNEWFILEUID:NONE\n\n"
        "<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>1<ACCTID>2<ACCTTYPE>CHECKING</BANKACCTFROM>"
        "<BANKTRANLIST><DTSTART>20261201<DTEND>20261231"
        "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205<TRNAMT>-10.00<FITID>A1<MEMO>PADARIA</STMTTRN>"
        "</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>"
    ).encode("utf-8")
    items = UniversalOfxParser().parse(payload, user_id="u1", account_id="acc", filename="x.ofx")
    assert len(items) == 1 and items[0].amount == -10.00


def test_invalid_ofx_raises_friendly_error():
    with pytest.raises(StatementParseError):
        UniversalOfxParser().parse(b"isso nao e um ofx", user_id="u1", account_id="a", filename="x.ofx")


def test_bad_date_reports_line_number():
    csv_data = b"Data,Valor,Identificador,Descri\xc3\xa7\xc3\xa3o\n04/12/2026,-1.00,id1,A\n31-31-2026,-2.00,id2,B\n"
    with pytest.raises(StatementParseError) as exc:
        NubankAccountCsvParser().parse(csv_data, user_id="u1", account_id="a", filename="n.csv")
    assert exc.value.row == 3


def test_dynamic_csv_supports_debit_credit_columns_and_invert():
    raw = b"Data;Historico;Debito;Credito\n01/12/2026;Mercado;50,00;\n02/12/2026;Salario;;1.500,00\n"
    items = DynamicCustomCsvParser().parse(
        raw,
        user_id="u1",
        account_id="a",
        filename="g.csv",
        custom_mapping={"date_col": "Data", "description_col": "Historico", "debit_col": "Debito", "credit_col": "Credito"},
    )
    assert [i.amount for i in items] == [-50.00, 1500.00]


@pytest.mark.parametrize(
    ("content", "filename", "expected"),
    [
        (b"Data,Valor,Identificador,Descri\xc3\xa7\xc3\xa3o\n", "nu.csv", "nubank_account_csv"),
        (b"date,title,amount\n", "fatura.csv", "nubank_card_csv"),
        ('"Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento"\n'.encode(), "bb.csv", "bb_csv"),
        (b"OFXHEADER:100\n", "extrato.txt", "ofx"),
        (b"col1;col2;col3\n", "brb.csv", None),
    ],
)
def test_detect_preset(content, filename, expected):
    assert detect_preset(content, filename) == expected


def test_get_parser_prefers_detected_format_over_wrong_account_preset():
    csv_data = b"Descri\xc3\xa7\xc3\xa3o;Valor;Data;N;Descri\xc3\xa7\xc3\xa3o Complementar\nPadaria;--20.00;07/12/2026;1;CAFE\n"
    parser = get_parser("ofx", filename="bb_dez.csv", raw_bytes=csv_data)
    assert isinstance(parser, BancoDoBrasilCsvParser)
