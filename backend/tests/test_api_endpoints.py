import io
import json
from datetime import date

import jwt
import openpyxl
from fastapi.testclient import TestClient

from app.api.deps import get_today
from app.core.config import get_settings
from app.db.session import get_db
from app.main import create_app

MAPPING = {
    "delimiter": ";",
    "date_col": "Data_Mov",
    "description_col": "Hist_Lancamento",
    "amount_col": "Vlr_Doc",
    "number_format": "BR",
}


def _setup_accounts(tc):
    brb = tc.post("/api/v1/accounts", json={"name": "BRB Salário", "institution": "BRB", "role": "income_hub", "parser_preset": "ofx"}).json()
    bb = tc.post(
        "/api/v1/accounts",
        json={"name": "BB Conta Giro", "institution": "Banco do Brasil", "role": "daily_spending", "parser_preset": "bb_csv", "opening_balance": 128.80},
    ).json()
    regional = tc.post(
        "/api/v1/accounts", json={"name": "Banco Regional", "institution": "Regional", "role": "credit_card", "parser_preset": "dynamic_csv"}
    ).json()
    return brb, bb, regional


def test_end_to_end_local_workflow(client):
    tc, extracts_dir, _ = client
    tc.app.dependency_overrides[get_today] = lambda: date(2026, 12, 12)

    assert tc.get("/health").json()["mode"] == "local"
    r = tc.put("/api/v1/profile", json={"full_name": "Artur Silva", "cpf_partial": "***.456.789-**", "onboarding_completed": True})
    assert r.status_code == 200 and r.json()["full_name"] == "Artur Silva"

    cat_by_name = {c["name"]: c for c in tc.get("/api/v1/categories").json()}
    assert {"Alimentação", "Lazer"} <= set(cat_by_name)

    brb, bb, regional = _setup_accounts(tc)
    assert bb["current_balance"] == 128.80

    r = tc.post(
        "/api/v1/rules",
        json={"priority": 1, "match_field": "description", "match_operator": "contains", "match_value": "restaurante",
              "target_category_id": cat_by_name["Lazer"]["id"], "target_kind": "expense"},
    )
    assert r.status_code == 201

    # CSV genérico: primeiro pede mapeamento, depois aplica a regra (sem diferenciar maiúsculas).
    csv = b"Data_Mov;Hist_Lancamento;Vlr_Doc\n06/12/2026;Jantar RESTAURANTE Sabor;-180,00\n"
    r = tc.post("/api/v1/statements/parse-preview", data={"account_id": regional["id"]}, files={"file": ("regional.csv", csv, "text/csv")})
    assert r.json()["requires_mapping"] is True
    assert r.json()["headers"] == ["Data_Mov", "Hist_Lancamento", "Vlr_Doc"]

    r = tc.post(
        "/api/v1/statements/parse-preview",
        data={"account_id": regional["id"], "custom_mapping": json.dumps(MAPPING)},
        files={"file": ("regional.csv", csv, "text/csv")},
    )
    body = r.json()
    assert body["new_count"] == 1 and body["items"][0]["category_id"] == cat_by_name["Lazer"]["id"]

    # O mapeamento fica salvo na conta: próximo upload não pede de novo.
    r = tc.post("/api/v1/statements/parse-preview", data={"account_id": regional["id"]}, files={"file": ("regional.csv", csv, "text/csv")})
    assert r.json()["requires_mapping"] is False

    c1 = tc.post("/api/v1/statements/commit", json={"account_id": regional["id"], "items": body["items"]}).json()
    c2 = tc.post("/api/v1/statements/commit", json={"account_id": regional["id"], "items": body["items"]}).json()
    assert (c1["inserted_count"], c1["skipped_duplicates"]) == (1, 0)
    assert (c2["inserted_count"], c2["skipped_duplicates"]) == (0, 1)
    assert c1["account_balance"] == -180.0

    dinner = tc.get("/api/v1/transactions?month=2026-12").json()["items"][0]

    # Regras de distribuição antes do salário: o salário gera o checklist automaticamente.
    r = tc.put(
        "/api/v1/paycheck-allocations",
        json={"allocations": [
            {"label": "Dízimo 10%", "allocation_type": "percentage", "value": 10, "priority_order": 1},
            {"label": "Conta Giro", "allocation_type": "fixed_amount", "value": 470, "target_account_id": bb["id"], "priority_order": 2},
            {"label": "Reserva", "allocation_type": "remainder", "value": 100, "priority_order": 3},
        ]},
    )
    assert r.status_code == 200
    assert tc.post("/api/v1/paycheck-allocations/simulate", json={"income_amount": 1521.0}).json()["total_allocated"] == 1521.0

    tc.post(
        "/api/v1/statements/commit",
        json={"account_id": brb["id"], "items": [
            {"external_id": "sal-dez-2026", "occurred_at": "2026-12-01", "amount": 1521.00, "raw_description": "Salário Empresa",
             "clean_description": "Salário Empresa", "kind": "income", "source_file": "manual"},
            {"external_id": "pix-giro", "occurred_at": "2026-12-01", "amount": -470.00, "raw_description": "PIX ENVIADO BB",
             "clean_description": "PIX ENVIADO BB", "kind": "expense", "source_file": "brb.ofx"},
            {"external_id": "pix-joao-2026", "occurred_at": "2026-12-06", "amount": 90.00, "raw_description": "Pix Recebido João",
             "clean_description": "Pix Recebido João", "kind": "split_reimbursement", "source_file": "brb.ofx"},
        ]},
    )
    run = tc.get("/api/v1/paycheck-runs?month=2026-12").json()
    assert run["income_amount"] == 1521.0 and len(run["items"]) == 3
    assert run["reconciled_count"] == 1  # a saída de 470 do hub quitou "Conta Giro"

    # Entrada correspondente na conta giro: vira transferência interna pareada.
    c = tc.post(
        "/api/v1/statements/commit",
        json={"account_id": bb["id"], "items": [
            {"external_id": "bb-in", "occurred_at": "2026-12-01", "amount": 470.00, "raw_description": "PIX RECEBIDO BRB",
             "clean_description": "PIX RECEBIDO BRB", "kind": "income", "source_file": "bb.csv"},
        ]},
    ).json()
    assert c["paired_transfers"] == 1

    pix = tc.get("/api/v1/transactions?month=2026-12&search=Jo%C3%A3o").json()["items"][0]
    r = tc.patch(f"/api/v1/transactions/{pix['id']}", json={"linked_transaction_id": dinner["id"]})
    assert r.status_code == 200 and r.json()["linked_transaction_id"] == dinner["id"]
    assert tc.patch(f"/api/v1/transactions/{pix['id']}", json={"linked_transaction_id": pix["id"]}).status_code == 422

    item_id = run["items"][0]["id"]
    r = tc.patch(f"/api/v1/paycheck-runs/items/{item_id}", json={"executed": True})
    assert r.json()["executed"] is True

    dash = tc.get("/api/v1/dashboard/summary?month=2026-12").json()
    k = dash["kpis"]
    assert k["net_income"] == 1521.0
    assert k["real_spend"] == 90.0  # 180 - 90 de reembolso
    assert k["internal_transfers_excluded"] == 470.0
    assert k["daily_accounts_balance"] == 598.80
    assert k["days_left_in_month"] == 20
    assert k["daily_burn_rate"] == 29.94
    assert dash["paycheck_checklist_source"] == "run"
    assert dash["paycheck_checklist"][0]["executed"] is True

    # Pasta monitorada: arquivo BB é roteado pela instituição detectada; arquivo desconhecido é reportado.
    (extracts_dir / "extrato_bb_dez.csv").write_text(
        "Descrição;Valor;Data;Número do Documento;Descrição Complementar;Categoria;Sub-Categoria\n"
        "Padaria;--20.00;07/12/2026;111;CAFE;;\n",
        encoding="utf-8",
    )
    (extracts_dir / "lixo.csv").write_text("a;b\n1;2\n", encoding="utf-8")
    sync = tc.post("/api/v1/statements/sync-local-folder").json()
    assert sync["files_processed"] == 1 and sync["total_inserted"] == 1
    statuses = {d["filename"]: d["status"] for d in sync["details"]}
    assert statuses == {"extrato_bb_dez.csv": "imported", "lixo.csv": "skipped"}
    # Rodar de novo não duplica.
    assert tc.post("/api/v1/statements/sync-local-folder").json()["total_inserted"] == 0

    xlsx = tc.get("/api/v1/export/excel?month=2026-12")
    wb = openpyxl.load_workbook(io.BytesIO(xlsx.content))
    assert wb.sheetnames == ["Lançamentos", "Orçamento", "Resumo"]
    assert wb["Lançamentos"].max_row >= 5

    backup = tc.get("/api/v1/export/portable-backup").json()
    assert backup["profile"]["full_name"] == "Artur Silva"
    tx_count = len(backup["transactions"])

    # Restaurar o backup reconstrói tudo com o mesmo saldo.
    r = tc.post(
        "/api/v1/export/portable-backup/restore",
        files={"file": ("b.json", json.dumps(backup).encode(), "application/json")},
    )
    assert r.status_code == 200 and r.json()["transactions"] == tx_count
    accounts = {a["name"]: a for a in tc.get("/api/v1/accounts").json()}
    assert accounts["BB Conta Giro"]["current_balance"] == 578.80
    tc.app.dependency_overrides.pop(get_today, None)


def test_parse_errors_return_422_with_friendly_message(client):
    tc, _, _ = client
    nu = tc.post("/api/v1/accounts", json={"name": "Nu", "institution": "Nubank", "role": "daily_spending", "parser_preset": "nubank_account_csv"}).json()
    bad = "Data,Valor,Identificador,Descrição\n99/99/2026,-1.00,id1,X\n".encode()
    r = tc.post("/api/v1/statements/parse-preview", data={"account_id": nu["id"]}, files={"file": ("nu.csv", bad, "text/csv")})
    assert r.status_code == 422
    assert "Linha 2" in r.json()["detail"]
    empty = tc.post("/api/v1/statements/parse-preview", data={"account_id": nu["id"]}, files={"file": ("nu.csv", b"  ", "text/csv")})
    assert empty.status_code == 422


def test_crud_rules_goals_and_one_click_rule(client):
    tc, _, _ = client
    cats = {c["name"]: c["id"] for c in tc.get("/api/v1/categories").json()}
    acc = tc.post("/api/v1/accounts", json={"name": "Nu", "institution": "Nubank", "role": "daily_spending"}).json()
    tx = tc.post(
        "/api/v1/transactions",
        json={"account_id": acc["id"], "occurred_at": "2026-12-03", "amount": -32.5, "description": "Compra no débito - PADARIA DOCE", "kind": "expense"},
    ).json()
    assert tx["is_manual"] is True
    tc.post("/api/v1/transactions", json={"account_id": acc["id"], "occurred_at": "2026-12-04", "amount": -12.0, "description": "PADARIA DOCE", "kind": "expense"})

    rule = tc.post("/api/v1/rules/from-transaction", json={"transaction_id": tx["id"], "target_category_id": cats["Alimentação"]}).json()
    assert rule["match_value"] == "PADARIA DOCE"
    items = tc.get("/api/v1/transactions?search=PADARIA").json()["items"]
    # O lançamento de origem segue a regra; o outro manual não é sobrescrito.
    by_amount = {i["amount"]: i for i in items}
    assert by_amount[-32.5]["category_id"] == cats["Alimentação"]
    assert by_amount[-12.0]["category_id"] is None

    assert tc.patch(f"/api/v1/rules/{rule['id']}", json={"match_operator": "regex", "match_value": "(["}).status_code == 422
    assert tc.patch(f"/api/v1/rules/{rule['id']}", json={"is_active": False}).json()["is_active"] is False
    assert tc.get("/api/v1/transactions?search=PADARIA&uncategorized=true").json()["total"] == 2
    assert tc.delete(f"/api/v1/rules/{rule['id']}").status_code == 204

    goal = tc.post("/api/v1/goals", json={"name": "Reserva", "target_amount": 10000, "account_id": acc["id"]}).json()
    assert tc.patch(f"/api/v1/goals/{goal['id']}", json={"current_amount": 2500}).json()["current_amount"] == 2500
    assert tc.delete(f"/api/v1/goals/{goal['id']}").status_code == 204

    assert tc.delete(f"/api/v1/transactions/{tx['id']}").status_code == 204
    assert tc.get("/api/v1/accounts").json()[0]["current_balance"] == -12.0
    assert tc.delete(f"/api/v1/accounts/{acc['id']}").status_code == 204
    assert tc.get("/api/v1/transactions").json()["total"] == 0  # cascade

    bad_alloc = tc.put("/api/v1/paycheck-allocations", json={"allocations": [
        {"label": "A", "allocation_type": "percentage", "value": 70},
        {"label": "B", "allocation_type": "percentage", "value": 40},
    ]})
    assert bad_alloc.status_code == 422


def test_cloud_jwt_auth_enforcement_and_isolation(client, monkeypatch):
    _, _, SessionLocal = client
    secret = "super-secret-cloud-jwt-key-with-32-bytes"
    monkeypatch.setenv("APP_MODE", "cloud")
    monkeypatch.setenv("SUPABASE_JWT_SECRET", secret)
    get_settings.cache_clear()

    def override_get_db():
        with SessionLocal() as db:
            yield db

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    def token(sub):
        return {"Authorization": "Bearer " + jwt.encode({"sub": sub, "email": f"{sub}@t.dev", "exp": 4102444800}, secret, algorithm="HS256")}

    alice, bob = token("11111111-1111-1111-1111-111111111111"), token("22222222-2222-2222-2222-222222222222")
    with TestClient(app) as tc:
        assert tc.get("/api/v1/profile").status_code == 401
        no_exp = jwt.encode({"sub": "x"}, secret, algorithm="HS256")
        assert tc.get("/api/v1/profile", headers={"Authorization": f"Bearer {no_exp}"}).status_code == 401

        assert tc.get("/api/v1/profile", headers=alice).json()["id"] == "11111111-1111-1111-1111-111111111111"
        acc = tc.post("/api/v1/accounts", headers=alice, json={"name": "A", "institution": "X", "role": "savings"}).json()
        # Bob não enxerga nem altera a conta da Alice.
        assert tc.get("/api/v1/accounts", headers=bob).json() == []
        assert tc.patch(f"/api/v1/accounts/{acc['id']}", headers=bob, json={"name": "hack"}).status_code == 404
        assert tc.delete(f"/api/v1/accounts/{acc['id']}", headers=bob).status_code == 404

    app.dependency_overrides.clear()
    get_settings.cache_clear()


def test_cloud_mode_rejects_weak_secret(monkeypatch):
    import pytest

    monkeypatch.setenv("APP_MODE", "cloud")
    monkeypatch.setenv("SUPABASE_JWT_SECRET", "change-me-in-cloud-mode")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError):
        create_app()
    get_settings.cache_clear()


def test_manual_mapping_overrides_account_preset(client):
    """Se o layout do banco mudar, o mapeamento manual usa o parser genérico mesmo numa conta BB."""
    tc, _, _ = client
    _, bb, _ = _setup_accounts(tc)
    csv = b"Data_Mov;Hist_Lancamento;Vlr_Doc\n06/12/2026;Padaria Central;-16,50\n"
    r = tc.post(
        "/api/v1/statements/parse-preview",
        data={"account_id": bb["id"], "custom_mapping": json.dumps(MAPPING)},
        files={"file": ("novo_layout.csv", csv, "text/csv")},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["requires_mapping"] is False and body["items"][0]["amount"] == -16.5
    # Conta com preset próprio não tem o mapeamento gravado.
    assert tc.get("/api/v1/accounts").json()[[a["id"] for a in tc.get("/api/v1/accounts").json()].index(bb["id"])]["custom_mapping_json"] is None
