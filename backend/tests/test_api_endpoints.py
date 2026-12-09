import io
import json
from datetime import date

import jwt
import openpyxl
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import get_db
from app.main import create_app


def test_end_to_end_local_workflow(client):
    tc, extracts_dir, _ = client

    # 1. Health & Profile
    r = tc.get("/health")
    assert r.status_code == 200
    assert r.json()["mode"] == "local"

    r = tc.get("/api/v1/profile")
    assert r.status_code == 200
    r = tc.put(
        "/api/v1/profile",
        json={
            "full_name": "Artur Silva",
            "cpf_partial": "***.456.789-**",
            "onboarding_completed": True,
        },
    )
    assert r.status_code == 200
    assert r.json()["full_name"] == "Artur Silva"

    # 2. Categories seeded
    cats = tc.get("/api/v1/categories").json()
    cat_by_name = {c["name"]: c for c in cats}
    assert "Alimentação" in cat_by_name
    assert "Lazer" in cat_by_name

    # 3. Create Accounts
    brb = tc.post(
        "/api/v1/accounts",
        json={
            "name": "BRB Salário",
            "institution": "BRB",
            "role": "income_hub",
            "parser_preset": "ofx",
            "current_balance": 0.0,
        },
    ).json()
    bb = tc.post(
        "/api/v1/accounts",
        json={
            "name": "BB Conta Giro",
            "institution": "Banco do Brasil",
            "role": "daily_spending",
            "parser_preset": "bb_csv",
            "current_balance": 128.80,
        },
    ).json()
    custom_acc = tc.post(
        "/api/v1/accounts",
        json={
            "name": "Banco Regional",
            "institution": "Regional",
            "role": "credit_card",
            "parser_preset": "dynamic_csv",
            "current_balance": 0.0,
        },
    ).json()

    # 4. Create Rule
    rule_resp = tc.post(
        "/api/v1/rules",
        json={
            "priority": 1,
            "match_field": "description",
            "match_operator": "contains",
            "match_value": "Restaurante",
            "target_category_id": cat_by_name["Lazer"]["id"],
            "target_kind": "expense",
            "apply_retroactively": True,
        },
    )
    assert rule_resp.status_code == 201

    # 5. Dynamic CSV requires mapping first
    unknown_csv = b"Data_Mov;Hist_Lancamento;Vlr_Doc\n06/12/2026;Jantar Restaurante Sabor;-180,00\n"
    prev_req = tc.post(
        "/api/v1/statements/parse-preview",
        data={"account_id": custom_acc["id"]},
        files={"file": ("regional.csv", unknown_csv, "text/csv")},
    )
    assert prev_req.status_code == 200
    assert prev_req.json()["requires_mapping"] is True
    assert prev_req.json()["headers"] == ["Data_Mov", "Hist_Lancamento", "Vlr_Doc"]

    # Provide custom_mapping -> parses + applies rule
    prev_ok = tc.post(
        "/api/v1/statements/parse-preview",
        data={
            "account_id": custom_acc["id"],
            "custom_mapping": json.dumps(
                {
                    "delimiter": ";",
                    "date_col": "Data_Mov",
                    "description_col": "Hist_Lancamento",
                    "amount_col": "Vlr_Doc",
                    "number_format": "BR",
                }
            ),
        },
        files={"file": ("regional.csv", unknown_csv, "text/csv")},
    )
    assert prev_ok.status_code == 200
    body = prev_ok.json()
    assert body["requires_mapping"] is False
    assert body["new_count"] == 1
    assert body["items"][0]["category_id"] == cat_by_name["Lazer"]["id"]

    # 6. Commit twice -> second commit skips duplicate
    c1 = tc.post(
        "/api/v1/statements/commit",
        json={"account_id": custom_acc["id"], "items": body["items"]},
    )
    assert c1.status_code == 200
    assert c1.json()["inserted_count"] == 1
    assert c1.json()["skipped_duplicates"] == 0

    c2 = tc.post(
        "/api/v1/statements/commit",
        json={"account_id": custom_acc["id"], "items": body["items"]},
    )
    assert c2.status_code == 200
    assert c2.json()["inserted_count"] == 0
    assert c2.json()["skipped_duplicates"] == 1

    # 7. Commit Salary & Pix Reimbursement, link split
    tx_list = tc.get("/api/v1/transactions?month=2026-12").json()["items"]
    dinner_tx = tx_list[0]

    tc.post(
        "/api/v1/statements/commit",
        json={
            "account_id": brb["id"],
            "items": [
                {
                    "external_id": "sal-dez-2026",
                    "occurred_at": "2026-12-01",
                    "amount": 1521.00,
                    "raw_description": "Salário Empresa",
                    "clean_description": "Salário Empresa",
                    "kind": "income",
                    "source_file": "manual",
                },
                {
                    "external_id": "pix-joao-2026",
                    "occurred_at": "2026-12-06",
                    "amount": 90.00,
                    "raw_description": "Pix Recebido João",
                    "clean_description": "Pix Recebido João",
                    "kind": "split_reimbursement",
                    "source_file": "bb.csv",
                },
            ],
        },
    )

    txs_after = tc.get("/api/v1/transactions?month=2026-12&search=Jo%C3%A3o").json()["items"]
    pix_tx = txs_after[0]
    patch_res = tc.patch(
        f"/api/v1/transactions/{pix_tx['id']}",
        json={"linked_transaction_id": dinner_tx["id"]},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["linked_transaction_id"] == dinner_tx["id"]

    # 8. Paycheck Allocations & Simulate
    put_alloc = tc.put(
        "/api/v1/paycheck-allocations",
        json={
            "allocations": [
                {"label": "Dízimo 10%", "allocation_type": "percentage", "value": 10, "priority_order": 1},
                {"label": "Conta Giro", "allocation_type": "fixed_amount", "value": 470, "target_account_id": bb["id"], "priority_order": 2},
                {"label": "Reserva", "allocation_type": "remainder", "value": 100, "priority_order": 3},
            ]
        },
    )
    assert put_alloc.status_code == 200
    sim = tc.post("/api/v1/paycheck-allocations/simulate", json={"income_amount": 1521.0}).json()
    assert sim["total_allocated"] == 1521.0

    # 9. Dashboard Summary verifies split reimbursement deduction (180 - 90 = 90)
    dash = tc.get("/api/v1/dashboard/summary?month=2026-12").json()
    assert dash["kpis"]["net_income"] == 1521.0
    assert dash["kpis"]["real_spend"] == 90.0
    assert dash["kpis"]["weekly_available"] == 128.80
    assert dash["kpis"]["daily_burn_rate"] == 18.40

    # 10. Sync local folder
    (extracts_dir / "bb_dez.csv").write_text(
        "Descrição;Valor;Data;Número do Documento;Descrição Complementar;Categoria;Sub-Categoria\n"
        "Padaria;--20.00;07/12/2026;111;CAFE;;\n",
        encoding="utf-8",
    )
    sync_res = tc.post("/api/v1/statements/sync-local-folder")
    assert sync_res.status_code == 200
    assert sync_res.json()["files_processed"] == 1
    assert sync_res.json()["total_inserted"] == 1

    # 11. Export Excel & Portable Backup
    xlsx_res = tc.get("/api/v1/export/excel?month=2026-12")
    assert xlsx_res.status_code == 200
    wb = openpyxl.load_workbook(io.BytesIO(xlsx_res.content))
    ws = wb.active
    assert ws.max_row >= 4

    backup_res = tc.get("/api/v1/export/portable-backup")
    assert backup_res.status_code == 200
    assert backup_res.json()["profile"]["full_name"] == "Artur Silva"


def test_cloud_jwt_auth_enforcement(client, monkeypatch):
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

    with TestClient(app) as cloud_tc:
        unauth = cloud_tc.get("/api/v1/profile")
        assert unauth.status_code == 401

        token = jwt.encode(
            {"sub": "11111111-2222-3333-4444-555555555555", "email": "cloud@test.dev"},
            secret,
            algorithm="HS256",
        )
        auth_ok = cloud_tc.get(
            "/api/v1/profile", headers={"Authorization": f"Bearer {token}"}
        )
        assert auth_ok.status_code == 200
        assert auth_ok.json()["id"] == "11111111-2222-3333-4444-555555555555"

    app.dependency_overrides.clear()
    get_settings.cache_clear()
