"""Importação com análise automática: identificação de contas, cartões, faturas, transferências, estornos,
parcelas, recorrências, assinaturas e investimentos."""

from datetime import date

import pytest

from app.api.deps import get_today

HOJE = date(2026, 12, 15)

NU_CONTA = "\n".join([
    "Data,Valor,Identificador,Descrição",
    "10/11/2026,-200.00,n-01,Transferência enviada pelo Pix - JOANA LIMPEZA - •••.111.222-•• - ITAÚ UNIBANCO S.A. (0341) Agência: 10 Conta: 99-1",
    "01/12/2026,1000.00,n-02,Transferência recebida pelo Pix - JOAO PEREIRA - •••.123.456-•• - BCO DO BRASIL S.A. (0001) Agência: 1234 Conta: 56789-0",
    "02/12/2026,-18.50,n-03,Compra no débito - PADARIA BELA VISTA",
    "03/12/2026,-500.00,n-04,Aplicação RDB",
    "04/12/2026,-2500.00,n-05,Transferência enviada pelo Pix - IMOBILIARIA LAR - 12.345.678/0001-90 - ITAÚ UNIBANCO S.A. (0341) Agência: 1 Conta: 2-3",
    "05/12/2026,-55.90,n-06,Compra no débito - NETFLIX.COM",
    "06/12/2026,18.50,n-07,Estorno - Compra no débito - PADARIA BELA VISTA",
    "07/12/2026,-45.90,n-08,Compra no débito - RESTAURANTE SABOR",
    "08/12/2026,-850.40,n-09,Pagamento de fatura",
    "09/12/2026,45.90,n-10,Transferência recebida pelo Pix - MARIA SOUZA - •••.999.888-•• - NU PAGAMENTOS - IP (0260) Agência: 1 Conta: 777-1",
    "10/12/2026,-200.00,n-11,Transferência enviada pelo Pix - JOANA LIMPEZA - •••.111.222-•• - ITAÚ UNIBANCO S.A. (0341) Agência: 10 Conta: 99-1",
    "11/12/2026,200.00,n-12,Resgate RDB",
    "12/12/2026,-300.00,n-13,Transferência enviada pelo Pix - JOAO PEREIRA - •••.123.456-•• - BCO DO BRASIL S.A. (0001) Agência: 1234 Conta: 56789-0",
]) + "\n"

NU_CARTAO = "\n".join([
    "date,title,amount",
    "2026-11-28,Supermercado Dia,120.00",
    "2026-11-30,Loja Roupa Centro,79.90",
    "2026-12-01,Loja Digital - Parcela 2/6,300.00",
    "2026-12-03,Spotify,21.90",
    "2026-12-04,Estorno de compra Loja Roupa Centro,-79.90",
    "2026-12-08,Pagamento recebido,-850.40",
]) + "\n"


@pytest.fixture()
def api(client):
    client.app.dependency_overrides[get_today] = lambda: HOJE
    yield client
    client.app.dependency_overrides.clear()


def _analyze(api, name, content, opcoes=None):
    import json
    r = api.post("/api/v1/imports/analyze", files={"file": (name, content.encode("utf-8"), "text/csv")},
                 data={"opcoes": json.dumps(opcoes or {})})
    assert r.status_code == 200, r.text
    return r.json()


def _commit(api, res, opcoes=None, edicoes=None):
    r = api.post(f"/api/v1/imports/{res['arquivo']['id']}/commit", json={"opcoes": opcoes or {}, "edicoes": edicoes or {}})
    assert r.status_code == 200, r.text
    return r.json()


def _row(res, ext):
    return next(x for x in res["linhas"] if x["ext"] == ext)


def _state(api):
    return api.get("/api/v1/state").json()


def test_account_statement_is_fully_classified(api):
    res = _analyze(api, "NU_12345678_01NOV2026_14DEZ2026.csv", NU_CONTA)
    assert res["origem"]["inst"] == "Nubank" and res["alvo"]["novo"] and res["alvo"]["tipo"] == "conta"
    # Titular inferido: o mesmo nome manda e recebe transferências
    assert res["titular"]["nomes"] == ["Joao Pereira"] and res["titular"]["inferido"]

    r = _row(res, "n-02")
    assert r["tipo"] == "transferencia" and "mesma titularidade" in r["tags"]
    assert _row(res, "n-13")["tipo"] == "transferencia"
    pay = _row(res, "n-09")
    assert pay["tipo"] == "pagamento_fatura" and pay["cartao"] and pay["cat"] == "fatura"
    deb = _row(res, "n-03")
    assert deb["tipo"] == "despesa" and deb["cat"] == "mercado" and deb["sub"] == "Padaria" and deb["cartao"] and deb["desc"] == "PADARIA BELA VISTA"
    assert _row(res, "n-04")["tipo"] == "aporte" and _row(res, "n-12")["tipo"] == "resgate"
    rent = _row(res, "n-05")
    assert rent["tipo"] == "despesa" and rent["cat"] == "moradia"
    net = _row(res, "n-06")
    assert net["cat"] == "assinaturas" and "assinatura" in net["tags"]
    est = _row(res, "n-07")
    assert est["tipo"] == "estorno" and est["cat"] == "mercado"
    reemb = _row(res, "n-10")
    assert reemb["tipo"] == "estorno" and "reembolso" in reemb["tags"] and reemb["cat"] == "restaurantes"
    assert "recorrente" in _row(res, "n-11")["tags"]

    tipos = {p["id"].split(":")[0] for p in res["propostas"]}
    assert {"conta", "cartao", "categoria", "ativo", "serie"} <= tipos
    titles = " | ".join(p["titulo"] for p in res["propostas"])
    assert "Nubank Crédito" in titles and "Nubank Débito" in titles and "Conta Banco do Brasil" in titles
    assert "Netflix" in titles and "Joana Limpeza" in titles and "RDB Nubank" in titles

    resumo = _commit(api, res)
    assert resumo["novos"] == 13 and resumo["configuracoes"]

    st = _state(api)
    cols = st["collections"]
    accs = {a["nome"]: a for a in cols["accounts"]}
    assert {"Conta Nubank", "Conta Banco do Brasil"} <= set(accs)
    nu, bb = accs["Conta Nubank"], accs["Conta Banco do Brasil"]
    assert nu["tipo"] == "pagamento" and nu["ident"] == "Conta ••••5678"
    cards = {c["mod"]: c for c in cols["cards"]}
    assert cards["credito"]["liq"] == nu["id"] and cards["credito"]["venc"] == 8 and cards["debito"]["liq"] == nu["id"]
    tx = cols["transactions"]
    # Transferência própria com os dois lados
    sent = next(t for t in tx if t.get("ext") == "n-13")
    legs = [t for t in tx if t.get("tid") == sent["tid"]]
    assert len(legs) == 2 and {t["conta"] for t in legs} == {nu["id"], bb["id"]} and round(sum(t["v"] for t in legs), 2) == 0
    # Pagamento de fatura ligado à fatura de dezembro
    p = next(t for t in tx if t.get("ext") == "n-09")
    assert p["fat"] == f"{cards['credito']['id']}:2026-12" and p["v"] == -850.40
    # Estorno marca a compra original
    orig = next(t for t in tx if t.get("ext") == "n-03")
    assert orig.get("estornado") is True and next(t for t in tx if t.get("ext") == "n-07")["pai"] == orig["id"]
    # Investimento: aplicação líquida de 300 no RDB
    rdb = next(a for a in cols["assets"] if a["nome"] == "RDB Nubank")
    assert rdb["pm"] == 300 and rdb["cot"] == 300
    assert {m["tipo"] for m in cols["inv_movs"]} == {"aporte", "resgate"}
    # Recorrências: Netflix no débito e o Pix mensal para a diarista
    series = {s["nome"]: s for s in cols["series"]}
    assert "Netflix" in series and series["Netflix"]["cat"] == "assinaturas"
    assert any("Joana" in n for n in series)
    assert any(c["id"] == "assinaturas" for c in cols["categories"])
    # Titular guardado nas preferências
    assert st["settings"]["titulares"] == ["Joao Pereira"] and st["settings"]["nome"] == "Joao Pereira"
    assert cols["imports"][0]["novos"] == 13 and cols["docs"][0]["st"] == "processado"

    # Importar de novo: tudo duplicado, nada novo
    again = _analyze(api, "NU_12345678_01NOV2026_14DEZ2026.csv", NU_CONTA)
    assert again["alvo"]["id"] == nu["id"] and not again["alvo"]["novo"]
    assert again["resumo"]["novos"] == 0 and again["resumo"]["duplicados"] == 13


def test_card_invoice_installments_refunds_and_payment(api):
    _commit(api, _analyze(api, "NU_12345678_01NOV2026_14DEZ2026.csv", NU_CONTA))
    res = _analyze(api, "Nubank_2026-12-15.csv", NU_CARTAO)
    st = _state(api)
    credit = next(c for c in st["collections"]["cards"] if c["mod"] == "credito")
    # O cartão já cadastrado pelo pagamento de fatura é reconhecido
    assert res["alvo"] == {"tipo": "cartao", "id": credit["id"], "novo": False}
    parc = next(x for x in res["linhas"] if "Parcela" in x["banco"])
    assert parc["tipo"] == "despesa" and "parcela 2/6" in parc["tags"] and parc["dc"] == "2026-11-01" and parc["desc"] == "Loja Digital"
    est = next(x for x in res["linhas"] if x["banco"].startswith("Estorno"))
    assert est["tipo"] == "estorno"
    pay = next(x for x in res["linhas"] if x["banco"] == "Pagamento recebido")
    assert pay["situacao"] == "duplicado"  # já veio do extrato da conta
    spot = next(x for x in res["linhas"] if x["banco"] == "Spotify")
    assert spot["cat"] == "assinaturas" and spot["sub"] == "Música"
    assert any(p["tipo"] == "parcelas" and "4 parcelas" in p["titulo"] for p in res["propostas"])
    assert any(p["tipo"] == "serie" and "Spotify" in p["titulo"] for p in res["propostas"])

    _commit(api, res)
    tx = _state(api)["collections"]["transactions"]
    group = [t for t in tx if t.get("pai") == next(t for t in tx if t.get("parc") == "2/6")["pai"]]
    assert sorted(t["parc"] for t in group) == ["2/6", "3/6", "4/6", "5/6", "6/6"]
    assert all(t["st"] == "previsto" for t in group if t["parc"] != "2/6")
    roupa = next(t for t in tx if t["desc"] == "Loja Roupa Centro")
    assert roupa.get("estornado") is True
    spotify = next(s for s in _state(api)["collections"]["series"] if s["nome"] == "Spotify")
    assert spotify["cartao"] == credit["id"] and spotify["conta"] == credit["liq"]

    # A fatura seguinte confirma a parcela prevista em vez de duplicar
    nxt = _analyze(api, "Nubank_2027-01-15.csv", "date,title,amount\n2027-01-01,Loja Digital - Parcela 3/6,300.00\n")
    row = nxt["linhas"][0]
    assert row["situacao"] == "previsto" and row["acao"] == "conciliar"
    _commit(api, nxt)
    p3 = next(t for t in _state(api)["collections"]["transactions"] if t.get("parc") == "3/6")
    assert p3["st"] == "confirmado" and p3.get("ext")


def test_rejected_proposals_and_holder_override(api):
    res = _analyze(api, "NU_12345678_01NOV2026_14DEZ2026.csv", NU_CONTA)
    card = next(p for p in res["propostas"] if p["titulo"] == "Novo cartão: Nubank Crédito")
    sub = next(p for p in res["propostas"] if p["tipo"] == "categoria")
    opts = {"recusadas": [card["id"], sub["id"]], "titular": ""}
    res2 = api.post(f"/api/v1/imports/{res['arquivo']['id']}/analyze", json={"opcoes": opts}).json()
    # Propostas recusadas continuam na lista, desmarcadas
    again = {p["id"]: p for p in res2["propostas"]}
    assert again[card["id"]]["marcado"] is False and again[sub["id"]]["marcado"] is False
    # Sem cartão, o pagamento não vira despesa; sem a categoria, Netflix vai para Lazer
    assert _row(res2, "n-09")["tipo"] == "transferencia" and _row(res2, "n-09")["cat"] == "fatura"
    assert _row(res2, "n-06")["cat"] == "lazer"
    # Sem titular, transferências para a mesma pessoa não são reconhecidas
    assert _row(res2, "n-13")["tipo"] == "despesa"
    _commit(api, res2, opts, edicoes={"5": {"cat": "moradia", "desc": "Aluguel de dezembro"}, "3": {"acao": "ignorar"}})
    cols = _state(api)["collections"]
    assert not any(c["mod"] == "credito" for c in cols["cards"])
    assert not any(c["id"] == "assinaturas" for c in cols["categories"])
    assert next(t for t in cols["transactions"] if t.get("ext") == "n-05")["desc"] == "Aluguel de dezembro"
    assert not any(t.get("ext") == "n-03" for t in cols["transactions"])


def test_bb_statement_opening_balance_and_new_account_balance(api):
    bb = "\n".join([
        '"Data","Dependencia Origem","Histórico","Data do Balancete","Número do documento","Valor",',
        '"30/11/2026","","Saldo Anterior","","0","1500,00",',
        '"02/12/2026","","Pix - Enviado 02/12 10:30 Padaria Pao Quente","","1","-25,00",',
        '"05/12/2026","","Rendimento Poupança","","2","3,10",',
        '"06/12/2026","","Pagamento de Fatura Cartão Ourocard","","3","-410,00",',
        '"10/12/2026","","S A L D O","","0","1068,10",',
    ]) + "\n"
    res = _analyze(api, "extrato.csv", bb)
    assert res["origem"]["inst"] == "Banco do Brasil" and res["origem"]["saldo_ini"] == 1500
    conta = next(p for p in res["propostas"] if p["tipo"] == "conta")
    assert "1.500,00" in conta["detalhe"]
    rend = next(x for x in res["linhas"] if "Rendimento" in x["banco"])
    assert rend["tipo"] == "receita" and rend["cat"] == "rend"
    fat = next(x for x in res["linhas"] if "Ourocard" in x["banco"])
    assert fat["tipo"] == "pagamento_fatura"
    _commit(api, res)
    cols = _state(api)["collections"]
    acc = next(a for a in cols["accounts"] if a["inst"] == "Banco do Brasil")
    assert acc["si"] == 1500 and acc["ref"] == "2026-11-30"
    saldo = acc["si"] + sum(t["v"] for t in cols["transactions"] if t.get("conta") == acc["id"] and t["st"] in ("confirmado", "conciliado"))
    assert round(saldo, 2) == 1068.10


def test_generic_csv_needs_columns_and_target(api):
    csv = "Quando;O que;Quanto\n01/12/2026;Supermercado Central;-120,50\n02/12/2026;Uber trip;-23,90\nxx;Linha ruim;abc\n"
    res = _analyze(api, "minha_planilha.csv", csv)
    assert res["mapeado"] is False and res["cab"] == ["Quando", "O que", "Quanto"]
    assert res["sugestao_map"] == {"d": 0, "desc": 1, "v": 2, "ext": -1}
    fid = res["arquivo"]["id"]
    r2 = api.post(f"/api/v1/imports/{fid}/analyze", json={"opcoes": {"map": res["sugestao_map"]}}).json()
    assert r2["precisa_alvo"] is True
    opts = {"map": res["sugestao_map"], "alvo": "nova", "ajustes": {}}
    r3 = api.post(f"/api/v1/imports/{fid}/analyze", json={"opcoes": opts}).json()
    assert [x["situacao"] for x in r3["linhas"]] == ["novo", "novo", "inválido"]
    assert r3["linhas"][0]["cat"] == "mercado" and r3["linhas"][1]["cat"] == "transporte"
    nova = next(p for p in r3["propostas"] if p["tipo"] == "conta")
    opts["ajustes"] = {nova["id"]: {"nome": "Carteira", "saldo_atual": "500"}}
    r4 = api.post(f"/api/v1/imports/{fid}/analyze", json={"opcoes": opts}).json()
    _commit(api, r4, opts)
    acc = next(a for a in _state(api)["collections"]["accounts"] if a["nome"] == "Carteira")
    assert acc["si"] == round(500 + 120.50 + 23.90, 2)


def test_learns_categories_from_history(api):
    first = _analyze(api, "NU_1_A.csv", "Data,Valor,Identificador,Descrição\n01/12/2026,-30.00,a1,Compra no débito - LOJA XYZ\n")
    _commit(api, first, edicoes={"1": {"cat": "lazer", "sub": "Cinema"}})
    second = _analyze(api, "NU_1_B.csv", "Data,Valor,Identificador,Descrição\n08/12/2026,-35.00,a2,Compra no débito - LOJA XYZ\n")
    row = second["linhas"][0]
    assert (row["cat"], row["sub"]) == ("lazer", "Cinema") and "aprendida" in " ".join(row["notas"])


def test_card_statement_alone_creates_card_and_pays_invoice(api):
    res = _analyze(api, "Nubank_2026-12-15.csv", NU_CARTAO)
    assert res["alvo"]["tipo"] == "cartao" and res["alvo"]["novo"]
    assert next(x for x in res["linhas"] if x["banco"] == "Supermercado Dia")["cat"] == "mercado"
    pay = next(x for x in res["linhas"] if x["banco"] == "Pagamento recebido")
    assert pay["tipo"] == "pagamento_fatura" and pay["situacao"] == "novo"
    _commit(api, res)
    cols = _state(api)["collections"]
    card = next(c for c in cols["cards"] if c["mod"] == "credito")
    assert card["fim"] == "0000" and card["venc"] and card["fecha"]
    p = next(t for t in cols["transactions"] if t["tipo"] == "pagamento_fatura")
    assert p["fat"].startswith(card["id"] + ":") and p["v"] == -850.40
    # Depois chega o extrato da conta: o pagamento passa a debitar a conta, sem duplicar
    res2 = _analyze(api, "NU_12345678_01NOV2026_14DEZ2026.csv", NU_CONTA)
    row = _row(res2, "n-09")
    assert row["situacao"] == "previsto" and row["acao"] == "conciliar" and row["match"] == p["id"]
    _commit(api, res2)
    tx = _state(api)["collections"]["transactions"]
    pays = [t for t in tx if t["tipo"] == "pagamento_fatura"]
    assert len(pays) == 1 and pays[0]["conta"] and pays[0]["st"] == "confirmado" and pays[0]["v"] == -850.40


def test_nubank_invoices_use_due_date_and_link_installments(api):
    # Fatura aberta primeiro (vence 06/01): as datas do cartão vêm do nome do arquivo, não da última compra
    aberta = "date,title,amount\n2026-12-05,Pagamento recebido,-153.71\n2026-12-03,Padaria,12.00\n2026-11-29,Livraria X - Parcela 4/4,27.47\n"
    res = _analyze(api, "Nubank_2027-01-06.csv", aberta)
    _commit(api, res)
    card = _state(api)["collections"]["cards"][0]
    assert (card["fecha"], card["venc"]) == (29, 6)
    # Fatura antiga com a primeira parcela (R$ 27,49) e outra com a terceira (R$ 27,47, lançada no início do ciclo)
    _commit(api, _analyze(api, "Nubank_2026-10-06.csv", "date,title,amount\n2026-09-11,Livraria X - Parcela 1/4,27.49\n2026-09-03,Mercado,40.00\n"))
    r3 = _analyze(api, "Nubank_2026-12-06.csv", "date,title,amount\n2026-10-30,Livraria X - Parcela 3/4,27.47\n2026-11-02,Pagamento recebido,-250.64\n")
    row = next(x for x in r3["linhas"] if "Parcela" in x["banco"])
    assert row["situacao"] == "previsto" and row["acao"] == "conciliar"
    _commit(api, r3)
    tx = _state(api)["collections"]["transactions"]
    fam = sorted((t["parc"], t["st"], t["v"], t["fat"][-7:]) for t in tx if t.get("parc"))
    assert fam == [("1/4", "confirmado", -27.49, "2026-10"), ("2/4", "previsto", -27.49, "2026-11"),
                   ("3/4", "confirmado", -27.47, "2026-12"), ("4/4", "confirmado", -27.47, "2027-01")]
    assert next(t for t in tx if t["desc"] == "Padaria")["fat"].endswith(":2027-01")
    pays = {t["d"]: t["fat"][-7:] for t in tx if t["tipo"] == "pagamento_fatura"}
    assert pays == {"2026-12-05": "2026-12", "2026-11-02": "2026-11"}


def test_existing_card_with_wrong_days_gets_correction(api):
    r = api.post("/api/v1/changes", json={"upserts": {"cards": [{"id": "cx", "nome": "Nubank", "band": "", "inst": "Nubank", "mod": "credito",
                                                                   "fim": "0000", "val": "", "liq": "", "lim": 0, "fecha": 15, "venc": 22, "st": "ativo",
                                                                   "alerta": 80, "teto": 0, "cor": "#000", "orig": "nubank:cartao"}]}})
    assert r.status_code == 200, r.text
    res = _analyze(api, "Nubank_2026-03-06.csv", "date,title,amount\n2026-02-10,Mercado,40.00\n")
    prop = next(p for p in res["propostas"] if p["tipo"] == "datas")
    assert prop["marcado"] and {c["k"]: c["valor"] for c in prop["campos"]} == {"fecha": 26, "venc": 6}
    _commit(api, res)
    card = _state(api)["collections"]["cards"][0]
    assert (card["fecha"], card["venc"]) == (26, 6)
