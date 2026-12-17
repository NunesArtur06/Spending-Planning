"""Registros que todo usuário novo recebe: preferências padrão e categorias básicas."""

DEFAULT_SETTINGS: dict = {
    "nome": "Você",
    "email": "",
    "foto": "",
    "idioma": "pt-BR",
    "base": "BRL",
    "fuso": "America/Sao_Paulo",
    "fmtData": "br",
    "loc": "pt-BR",
    "tema": "sistema",
    "saldoMin": 300,
    "twofa": False,
    "notif": {"venc": True, "orc": True, "cartao": True, "saldo": True, "metas": True, "imp": True},
}

# As categorias do tipo "outro" e "A classificar" são usadas pelas regras do site
# (transferências, aportes, faturas, ajustes, importações) e não podem ser excluídas.
SYSTEM_CATEGORY_IDS = {"transf", "invest", "fatura", "ajuste", "semcat"}

DEFAULT_CATEGORIES: list[dict] = [
    {"id": "salario", "nome": "Salário", "tipo": "receita", "c": 0, "subs": []},
    {"id": "freela", "nome": "Freelance", "tipo": "receita", "c": 3, "subs": []},
    {"id": "rend", "nome": "Rendimentos", "tipo": "receita", "c": 6, "subs": ["Poupança", "Proventos", "Juros"]},
    {"id": "outrasrec", "nome": "Outras receitas", "tipo": "receita", "c": 5, "subs": []},
    {"id": "moradia", "nome": "Moradia", "tipo": "despesa", "c": 0, "subs": ["Aluguel", "Condomínio", "IPTU"]},
    {"id": "casa", "nome": "Contas da casa", "tipo": "despesa", "c": 3, "subs": ["Energia", "Internet", "Água"]},
    {"id": "mercado", "nome": "Mercado", "tipo": "despesa", "c": 1, "subs": ["Supermercado", "Feira", "Padaria"]},
    {"id": "restaurantes", "nome": "Restaurantes", "tipo": "despesa", "c": 2, "subs": ["Delivery", "Restaurante", "Café"]},
    {"id": "transporte", "nome": "Transporte", "tipo": "despesa", "c": 6, "subs": ["Aplicativo", "Combustível", "Manutenção"]},
    {"id": "saude", "nome": "Saúde", "tipo": "despesa", "c": 4, "subs": ["Farmácia", "Consultas", "Academia"]},
    {"id": "lazer", "nome": "Lazer", "tipo": "despesa", "c": 5, "subs": ["Streaming", "Cinema", "Viagens"]},
    {"id": "educacao", "nome": "Educação", "tipo": "despesa", "c": 7, "subs": ["Cursos", "Livros"]},
    {"id": "compras", "nome": "Compras", "tipo": "despesa", "c": 8, "subs": ["Eletrônicos", "Vestuário"]},
    {"id": "seguros", "nome": "Seguros", "tipo": "despesa", "c": 9, "subs": []},
    {"id": "tarifas", "nome": "Tarifas e encargos", "tipo": "despesa", "c": 10, "subs": []},
    {"id": "semcat", "nome": "A classificar", "tipo": "despesa", "c": 11, "subs": []},
    {"id": "transf", "nome": "Transferência interna", "tipo": "outro", "c": 9, "subs": []},
    {"id": "invest", "nome": "Investimentos", "tipo": "outro", "c": 3, "subs": []},
    {"id": "fatura", "nome": "Pagamento de fatura", "tipo": "outro", "c": 9, "subs": []},
    {"id": "ajuste", "nome": "Ajuste de saldo", "tipo": "outro", "c": 9, "subs": []},
]
