import json

ACCOUNT = {"id": "a1", "nome": "Conta principal", "inst": "Banco X", "tipo": "corrente", "m": "BRL", "si": 1000, "ref": "2026-11-30", "ident": "", "st": "ativa", "ajustes": []}
TX = {"id": "t1", "d": "2026-12-05", "desc": "Mercado", "tipo": "despesa", "v": -120.5, "m": "BRL", "conta": "a1", "cat": "mercado", "st": "confirmado", "og": "manual", "hist": []}


def test_new_user_starts_empty_with_default_categories(client):
    r = client.get("/api/v1/state")
    assert r.status_code == 200
    body = r.json()
    cols = body["collections"]
    assert cols["accounts"] == [] and cols["transactions"] == [] and cols["budgets"] == {}
    ids = {c["id"] for c in cols["categories"]}
    assert {"transf", "invest", "fatura", "ajuste", "semcat"} <= ids
    assert body["settings"]["base"] == "BRL"
    assert body["meta"]["today"]


def test_changes_upsert_update_and_delete(client):
    r = client.post("/api/v1/changes", json={"upserts": {"accounts": [ACCOUNT], "transactions": [TX], "budgets": [{"id": "2026-12", "value": {"cats": {"mercado": 800}, "subs": {}, "rollover": False, "alertas": [80, 100]}}]}})
    assert r.status_code == 200, r.text
    assert r.json()["saved"] == 3

    edited = {**TX, "desc": "Mercado do bairro", "extra": {"livre": True}}
    client.post("/api/v1/changes", json={"upserts": {"transactions": [edited]}, "settings": {"nome": "Ana", "base": "BRL"}})
    cols = client.get("/api/v1/state").json()
    assert cols["settings"]["nome"] == "Ana"
    tx = cols["collections"]["transactions"][0]
    assert tx["desc"] == "Mercado do bairro" and tx["extra"] == {"livre": True}
    assert cols["collections"]["budgets"]["2026-12"]["cats"] == {"mercado": 800}

    client.post("/api/v1/changes", json={"deletes": {"transactions": ["t1"], "budgets": ["2026-12"]}})
    cols = client.get("/api/v1/state").json()["collections"]
    assert cols["transactions"] == [] and cols["budgets"] == {}
    assert len(cols["accounts"]) == 1


def test_invalid_records_are_rejected_without_partial_writes(client):
    bad = {**TX, "id": "t2", "d": "05/12/2026"}
    r = client.post("/api/v1/changes", json={"upserts": {"accounts": [ACCOUNT], "transactions": [bad]}})
    assert r.status_code == 422
    assert "transactions t2" in r.json()["detail"]
    assert client.get("/api/v1/state").json()["collections"]["accounts"] == []

    no_source = {**TX, "conta": None}
    r = client.post("/api/v1/changes", json={"upserts": {"transactions": [no_source]}})
    assert r.status_code == 422 and "conta ou de um cartão" in r.json()["detail"]

    r = client.post("/api/v1/changes", json={"upserts": {"desconhecido": [{"id": "x"}]}})
    assert r.status_code == 422

    r = client.post("/api/v1/changes", json={"upserts": {"budgets": [{"id": "dezembro", "value": {}}]}})
    assert r.status_code == 422 and "AAAA-MM" in r.json()["detail"]


def test_system_categories_cannot_be_deleted(client):
    r = client.post("/api/v1/changes", json={"deletes": {"categories": ["transf"]}})
    assert r.status_code == 422
    r = client.post("/api/v1/changes", json={"deletes": {"categories": ["lazer"]}})
    assert r.status_code == 200 and r.json()["deleted"] == 1


def test_replace_state_then_export_and_delete_all(client):
    state = {
        "settings": {"nome": "Exemplo", "base": "BRL"},
        "collections": {"accounts": [ACCOUNT], "transactions": [TX], "inv_hist": {"2026-11": {"aportado": 10, "mercado": 11}}},
    }
    r = client.put("/api/v1/state", json=state)
    assert r.status_code == 200, r.text
    body = client.get("/api/v1/state").json()
    assert body["settings"]["nome"] == "Exemplo"
    assert len(body["collections"]["transactions"]) == 1
    assert any(c["id"] == "transf" for c in body["collections"]["categories"])

    r = client.get("/api/v1/export")
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    backup = json.loads(r.content)
    assert backup["formato"].startswith("finance-controller/backup")
    assert backup["collections"]["accounts"][0]["id"] == "a1"

    r = client.put("/api/v1/state", json={"collections": {"accounts": [ACCOUNT, ACCOUNT]}})
    assert r.status_code == 422 and "repetido" in r.json()["detail"]

    assert client.delete("/api/v1/state").status_code == 200
    body = client.get("/api/v1/state").json()
    assert body["collections"]["accounts"] == [] and body["settings"]["nome"] == "Você"

    assert client.put("/api/v1/state", json=backup).status_code == 200
    assert client.get("/api/v1/state").json()["collections"]["accounts"][0]["nome"] == "Conta principal"


def test_invalid_ofx_returns_friendly_error(client):
    r = client.post("/api/v1/imports/analyze", files={"file": ("x.ofx", b"isso nao e um ofx", "application/x-ofx")})
    assert r.status_code == 422
    assert "OFX" in r.json()["detail"]
    r = client.post("/api/v1/imports/analyze", files={"file": ("y.ofx", b"OFXHEADER:100\n<OFX>sem lancamentos", "application/x-ofx")})
    assert r.status_code == 422
    assert "Nenhum lançamento" in r.json()["detail"]


def test_file_upload_download_limits_and_cleanup(client):
    r = client.post("/api/v1/files", files={"file": ("recibo.png", b"\x89PNG fake", "image/png")})
    assert r.status_code == 201
    fid = r.json()["id"]
    got = client.get(f"/api/v1/files/{fid}")
    assert got.status_code == 200 and got.content == b"\x89PNG fake"
    assert got.headers["content-type"] == "image/png"

    assert client.post("/api/v1/files", files={"file": ("planilha.xls", b"x", "application/vnd.ms-excel")}).status_code == 415
    assert client.post("/api/v1/files", files={"file": ("vazio.pdf", b"", "application/pdf")}).status_code == 422
    big = b"0" * (10 * 1024 * 1024 + 1)
    assert client.post("/api/v1/files", files={"file": ("grande.pdf", big, "application/pdf")}).status_code == 413

    client.delete("/api/v1/state")
    assert client.get(f"/api/v1/files/{fid}").status_code == 404


def test_site_and_health_are_served(client):
    assert client.get("/health").json()["status"] == "ok"
    r = client.get("/")
    assert r.status_code == 200 and "<html" in r.text.lower()
    assert r.headers["cache-control"] == "no-cache"
    assert client.get("/api/v1/state").headers["cache-control"] == "no-store"


def test_lists_keep_creation_order(client):
    ids = ["t10", "t2", "t1", "zz", "a9"]
    tx = [{"id": i, "d": "2026-12-01", "desc": i, "tipo": "despesa", "v": -1, "m": "BRL", "conta": "a1", "cat": "semcat", "st": "confirmado", "og": "manual"} for i in ids]
    acc = {"id": "a1", "nome": "Conta", "inst": "Banco", "tipo": "corrente", "m": "BRL", "si": 0, "ref": "2026-11-30", "st": "ativa"}
    r = client.post("/api/v1/changes", json={"upserts": {"accounts": [acc], "transactions": tx[:3]}})
    assert r.status_code == 200, r.text
    r = client.post("/api/v1/changes", json={"upserts": {"transactions": tx[3:]}})
    assert r.status_code == 200, r.text
    got = [t["id"] for t in client.get("/api/v1/state").json()["collections"]["transactions"]]
    assert got == ids
    # Alterar um item não muda a posição dele
    changed = dict(tx[0], desc="alterado")
    assert client.post("/api/v1/changes", json={"upserts": {"transactions": [changed]}}).status_code == 200
    got = [t["id"] for t in client.get("/api/v1/state").json()["collections"]["transactions"]]
    assert got == ids
    # Substituição completa preserva a ordem enviada
    state = client.get("/api/v1/state").json()
    state["collections"]["transactions"].reverse()
    assert client.put("/api/v1/state", json={"settings": state["settings"], "collections": state["collections"]}).status_code == 200
    got = [t["id"] for t in client.get("/api/v1/state").json()["collections"]["transactions"]]
    assert got == list(reversed(ids))
