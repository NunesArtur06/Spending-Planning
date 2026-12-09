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
    assert items[0].external_id == "FITID-BRB-001"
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
