"""
Esquemas de validação dos registros do site.

Cada tipo de registro (kind) tem um modelo Pydantic que confere os campos essenciais
(tipos, datas, valores permitidos). Campos extras são aceitos e preservados, para que a
interface possa evoluir sem migração de banco. Os nomes de campo seguem o frontend (web/).
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, RootModel, StringConstraints, model_validator

DateStr = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]
MonthStr = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}$")]
Currency = Literal["BRL", "USD", "EUR"]
Id = Annotated[str, StringConstraints(min_length=1, max_length=160)]
Text = Annotated[str, StringConstraints(max_length=500)]
Name = Annotated[str, StringConstraints(min_length=1, max_length=200)]

TX_TYPES = (
    "receita", "despesa", "transferencia", "aporte", "resgate", "compra_ativo",
    "venda_ativo", "pagamento_fatura", "ajuste", "estorno",
)
TX_STATUS = ("previsto", "pendente", "confirmado", "conciliado", "cancelado")


class Rec(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: Id


class Account(Rec):
    nome: Name
    inst: Name
    tipo: Literal["corrente", "poupanca", "pagamento", "investimento", "especie", "outra"]
    m: Currency
    si: float
    ref: DateStr
    st: Literal["ativa", "inativa", "arquivada"]
    ident: Text = ""
    ajustes: list[dict[str, Any]] = []


class Wallet(Rec):
    nome: Name
    desc: Text = ""
    c: int = 0
    contas: list[Id] = []


class InvoiceTotal(BaseModel):
    """Total da fatura visto no app do banco e o dia em que foi visto."""

    v: float
    d: DateStr


class Card(Rec):
    nome: Name
    band: Text = ""
    inst: Text = ""
    mod: Literal["credito", "debito"]
    fim: Annotated[str, StringConstraints(pattern=r"^\d{4}$")]
    val: Text = ""
    liq: str = ""
    lim: float = 0
    fecha: int | None = Field(default=None, ge=1, le=31)
    venc: int | None = Field(default=None, ge=1, le=31)
    st: Literal["ativo", "bloqueado", "inativo"]
    alerta: float = 80
    teto: float = 0
    fats: dict[MonthStr, InvoiceTotal] = {}

    @model_validator(mode="after")
    def _credit_days(self):
        if self.mod == "credito" and (self.fecha is None or self.venc is None):
            raise ValueError("cartão de crédito precisa de dia de fechamento e de vencimento")
        return self


class Category(Rec):
    nome: Name
    tipo: Literal["receita", "despesa", "outro"]
    c: int = 0
    subs: list[Text] = []


class Transaction(Rec):
    d: DateStr
    dc: DateStr | None = None
    desc: Annotated[str, StringConstraints(max_length=500)]
    tipo: Literal[TX_TYPES]  # type: ignore[valid-type]
    v: float
    m: Currency = "BRL"
    st: Literal[TX_STATUS]  # type: ignore[valid-type]
    og: Literal["manual", "importacao", "recorrencia", "integracao"] = "manual"
    conta: str | None = None
    cartao: str | None = None
    cat: str = "semcat"
    hist: list[dict[str, Any]] = []

    @model_validator(mode="after")
    def _source(self):
        if not self.conta and not self.cartao:
            raise ValueError("a transação precisa de uma conta ou de um cartão")
        return self


class Import(Rec):
    arq: Text
    conta: str
    d: DateStr
    lidos: int = 0
    novos: int = 0
    dup: int = 0
    inv: int = 0


class Goal(Rec):
    nome: Name
    alvo: float = Field(gt=0)
    inicio: DateStr
    prazo: DateStr
    aloc: dict[str, float] = {}
    part: list[Text] = []
    hist: list[dict[str, Any]] = []
    arq: bool = False


class AssetValue(BaseModel):
    """Uma atualização de valor do ativo. `net` = aplicações menos resgates feitos junto com ela (o resto é rendimento)."""

    model_config = ConfigDict(extra="allow")
    id: Id
    d: DateStr
    v: float = Field(ge=0)
    cot: float = Field(ge=0)
    qtd: float = Field(default=1, ge=0)
    net: float = 0
    og: Literal["inicial", "manual", "importacao", "movimento"] = "manual"


class Asset(Rec):
    nome: Name
    tk: Name
    classe: Text = ""
    qtd: float = Field(ge=0)
    pm: float = Field(ge=0)
    cot: float = Field(ge=0)
    m: Currency = "BRL"
    dt: DateStr
    vals: list[AssetValue] = Field(default=[], max_length=5000)  # histórico de valores, do mais antigo ao mais novo


class InvMov(Rec):
    d: DateStr
    tipo: Literal["aporte", "compra", "venda", "resgate", "rendimento", "taxa"]
    v: float
    qtd: float = 0
    ativo: str = ""


class Watch(Rec):
    tk: Name
    nome: Text = ""
    cot: float = Field(ge=0)
    m: Currency = "BRL"


class Series(Rec):
    nome: Name
    cat: str
    valor: float = Field(ge=0)
    m: Currency = "BRL"
    freq: Literal["semanal", "mensal", "anual"]
    dia: int = Field(ge=1, le=31)
    conta: str = ""
    inicio: DateStr
    fim: DateStr | Literal[""] | None = ""
    st: Literal["ativa", "pausada", "encerrada"]


class Bill(Rec):
    nome: Name
    cat: str
    valor: float = Field(ge=0)
    m: Currency = "BRL"
    venc: DateStr
    conta: str = ""
    pagos: list[dict[str, Any]] = []
    anexos: list[Any] = []
    canc: bool = False


class Doc(Rec):
    nome: Name
    tipo: Text
    env: DateStr
    st: Text
    assoc: Text = ""
    log: list[Annotated[str, StringConstraints(max_length=2000)]] = []
    file: str | None = None


class Audit(Rec):
    d: DateStr
    h: Text = ""
    a: Text
    r: Annotated[str, StringConstraints(max_length=2000)] = ""
    u: Text = ""


class Rule(Rec):
    """Regra de categoria criada pelo usuário. Vale a primeira regra ativa que bater, pela ordem."""

    nome: Text = ""
    ativo: bool = True
    ordem: float = 0
    op: Literal["contem", "comeca", "igual"] = "contem"
    texto: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    valor_modo: Literal["", "exato", "faixa"] = ""
    valor: float | None = Field(default=None, ge=0)
    valor_min: float | None = Field(default=None, ge=0)
    valor_max: float | None = Field(default=None, ge=0)
    conta: str = ""
    cartao: str = ""
    sentido: Literal["ambos", "entrada", "saida"] = "ambos"
    cat: str = ""
    sub: Text = ""
    nome_padrao: Text = ""
    tag: Annotated[str, StringConstraints(max_length=60)] = ""
    ignorar: bool = False
    sugerir: bool = False
    graf: bool = True  # False: os lançamentos da regra ficam fora dos gráficos e totais por categoria
    usos: int = Field(default=0, ge=0)
    ultima: dict[str, Any] | None = None

    @model_validator(mode="after")
    def _check(self):
        if not self.texto.strip():
            raise ValueError("informe o texto da descrição")
        if self.valor_modo == "exato" and not self.valor:
            raise ValueError("informe o valor exato")
        if self.valor_modo == "faixa":
            if self.valor_min is None or self.valor_max is None:
                raise ValueError("informe o valor mínimo e o máximo")
            if self.valor_min > self.valor_max:
                raise ValueError("o valor mínimo é maior que o máximo")
        if self.conta and self.cartao:
            raise ValueError("escolha uma conta ou um cartão, não os dois")
        if not (self.cat or self.nome_padrao.strip() or self.tag.strip() or self.ignorar or not self.graf):
            raise ValueError("a regra precisa de pelo menos uma ação")
        return self


class NoteItem(BaseModel):
    model_config = ConfigDict(extra="allow")
    t: Annotated[str, StringConstraints(max_length=300)]
    ok: bool = False


class Note(Rec):
    """Nota livre: valores a cobrar ou a pagar, lembretes e checklists."""

    titulo: Name
    texto: Annotated[str, StringConstraints(max_length=10_000)] = ""
    d: DateStr
    fixada: bool = False
    itens: list[NoteItem] = Field(default=[], max_length=200)
    pessoa: Text = ""
    valor: float | None = Field(default=None, ge=0)
    sentido: Literal["", "cobrar", "pagar"] = ""
    prazo: DateStr | Literal[""] | None = ""
    resolvida: bool = False
    anexos: list[dict[str, Any]] = Field(default=[], max_length=20)
    vinculo: dict[str, Any] | None = None

    @model_validator(mode="after")
    def _check(self):
        if self.sentido and not self.valor:
            raise ValueError("informe o valor a cobrar ou a pagar")
        return self


class Budget(BaseModel):
    model_config = ConfigDict(extra="allow")
    cats: dict[str, float] = {}
    subs: dict[str, float] = {}
    rollover: bool = False
    alertas: list[float] = Field(default_factory=lambda: [80, 100], min_length=2, max_length=2)


class LinkItem(BaseModel):
    model_config = ConfigDict(extra="allow")
    tx: str | None = None
    v: float
    d: DateStr | None = None


class LinkList(RootModel[list[LinkItem]]):
    pass


class Override(BaseModel):
    model_config = ConfigDict(extra="allow")
    valor: float | None = None
    venc: DateStr | None = None
    canc: bool | None = None


class InvSnapshot(BaseModel):
    model_config = ConfigDict(extra="allow")
    aportado: float | None = None
    mercado: float | None = None


class UserSettings(BaseModel):
    model_config = ConfigDict(extra="allow")
    nome: Annotated[str, StringConstraints(max_length=120)] = "Você"
    email: Annotated[str, StringConstraints(max_length=255)] = ""
    foto: Annotated[str, StringConstraints(max_length=2_000_000)] = ""
    base: Currency = "BRL"
    fmtData: Literal["br", "iso"] = "br"
    loc: Literal["pt-BR", "en-US"] = "pt-BR"
    tema: Literal["sistema", "claro", "escuro"] = "sistema"
    saldoMin: float = 300
    notif: dict[str, bool] = Field(
        default_factory=lambda: {"venc": True, "orc": True, "cartao": True, "saldo": True, "metas": True, "imp": True}
    )


# Coleções em lista: cada item tem `id`. Coleções em mapa: chave → valor.
LIST_KINDS: dict[str, type[BaseModel]] = {
    "accounts": Account,
    "wallets": Wallet,
    "cards": Card,
    "categories": Category,
    "transactions": Transaction,
    "imports": Import,
    "goals": Goal,
    "assets": Asset,
    "inv_movs": InvMov,
    "watch": Watch,
    "series": Series,
    "bills": Bill,
    "docs": Doc,
    "audit": Audit,
    "rules": Rule,
    "notes": Note,
}
MAP_KINDS: dict[str, type[BaseModel]] = {
    "budgets": Budget,
    "links": LinkList,
    "overrides": Override,
    "inv_hist": InvSnapshot,
}
MONTH_KEYED = {"budgets", "inv_hist"}
SETTINGS_KIND = "settings"
SETTINGS_ID = "main"
ALL_KINDS = [*LIST_KINDS, *MAP_KINDS]


class ChangesIn(BaseModel):
    """Alterações incrementais enviadas pelo site depois de cada ação do usuário."""

    settings: dict[str, Any] | None = None
    upserts: dict[str, list[dict[str, Any]]] = {}
    deletes: dict[str, list[Id]] = {}


class StateIn(BaseModel):
    """Estado completo, usado para carregar dados de exemplo e restaurar backups."""

    model_config = ConfigDict(extra="ignore")
    settings: dict[str, Any] | None = None
    collections: dict[str, Any] = {}
