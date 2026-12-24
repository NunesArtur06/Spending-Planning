/* Estado do app e utilitários de data. Os registros vêm do backend (api.js) ao abrir o site. */
const pad = n => String(n).padStart(2, '0');
function ds(y, m, d) { const t = new Date(y, m - 1, d); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); }
function pd(s) { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); }
function addD(s, n) { const t = pd(s); t.setDate(t.getDate() + n); return ds(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
function addM(s, n) { const [y, m, d] = s.split('-').map(Number); const last = new Date(y, m - 1 + n + 1, 0).getDate(); return ds(y, m + n, Math.min(d, last)); }
function dDiff(a, b) { return Math.round((pd(b) - pd(a)) / 864e5); }
const r2 = n => Math.round(n * 100) / 100;
const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* Data de hoje no fuso do navegador */
const HOJE = (() => { const t = new Date(); return ds(t.getFullYear(), t.getMonth() + 1, t.getDate()); })();
/* Início do histórico: recalculado a partir dos registros (api.js → recalc) */
let DATA_INI = HOJE.slice(0, 8) + '01';

/* Câmbio: valor de 1 unidade da moeda em BRL. Cotação fixa. */
const FX = { BRL: 1, USD: 5.42, EUR: 5.87 };
const FXINFO = { data: '2026-12-12', fonte: 'Tabela de câmbio de referência' };

const DEFAULT_SETTINGS = {
  nome: 'Você', email: '', foto: '', base: 'BRL',
  fmtData: 'br', loc: 'pt-BR', tema: 'sistema', saldoMin: 300,
  notif: { venc: true, orc: true, cartao: true, saldo: true, metas: true, imp: true },
};
const SETTINGS = structuredClone(DEFAULT_SETTINGS);

/* Categorias padrão (as mesmas que o backend cria para um usuário novo) */
const DEFAULT_CATS = [
  { id: 'salario', nome: 'Salário', tipo: 'receita', c: 0, subs: [] },
  { id: 'freela', nome: 'Freelance', tipo: 'receita', c: 3, subs: [] },
  { id: 'rend', nome: 'Rendimentos', tipo: 'receita', c: 6, subs: ['Poupança', 'Proventos', 'Juros'] },
  { id: 'outrasrec', nome: 'Outras receitas', tipo: 'receita', c: 5, subs: [] },
  { id: 'moradia', nome: 'Moradia', tipo: 'despesa', c: 0, subs: ['Aluguel', 'Condomínio', 'IPTU'] },
  { id: 'casa', nome: 'Contas da casa', tipo: 'despesa', c: 3, subs: ['Energia', 'Internet', 'Água'] },
  { id: 'mercado', nome: 'Mercado', tipo: 'despesa', c: 1, subs: ['Supermercado', 'Feira', 'Padaria'] },
  { id: 'restaurantes', nome: 'Restaurantes', tipo: 'despesa', c: 2, subs: ['Delivery', 'Restaurante', 'Café'] },
  { id: 'transporte', nome: 'Transporte', tipo: 'despesa', c: 6, subs: ['Aplicativo', 'Combustível', 'Manutenção'] },
  { id: 'saude', nome: 'Saúde', tipo: 'despesa', c: 4, subs: ['Farmácia', 'Consultas', 'Academia'] },
  { id: 'lazer', nome: 'Lazer', tipo: 'despesa', c: 5, subs: ['Streaming', 'Cinema', 'Viagens'] },
  { id: 'educacao', nome: 'Educação', tipo: 'despesa', c: 7, subs: ['Cursos', 'Livros'] },
  { id: 'compras', nome: 'Compras', tipo: 'despesa', c: 8, subs: ['Eletrônicos', 'Vestuário'] },
  { id: 'seguros', nome: 'Seguros', tipo: 'despesa', c: 9, subs: [] },
  { id: 'tarifas', nome: 'Tarifas e encargos', tipo: 'despesa', c: 10, subs: [] },
  { id: 'semcat', nome: 'A classificar', tipo: 'despesa', c: 11, subs: [] },
  { id: 'transf', nome: 'Transferência interna', tipo: 'outro', c: 9, subs: [] },
  { id: 'invest', nome: 'Investimentos', tipo: 'outro', c: 3, subs: [] },
  { id: 'fatura', nome: 'Pagamento de fatura', tipo: 'outro', c: 9, subs: [] },
  { id: 'ajuste', nome: 'Ajuste de saldo', tipo: 'outro', c: 9, subs: [] },
];
/* Categorias usadas pelas regras do sistema: não podem ser excluídas nem mudar de classificação */
const SYS_CATS = ['transf', 'invest', 'fatura', 'ajuste', 'semcat'];

/* Coleções (preenchidas pelo backend; sempre alteradas no lugar, nunca reatribuídas) */
const CATS = [], ACCOUNTS = [], WALLETS = [], CARDS = [], T = [], IMPORTS = [], GOALS = [];
const ASSETS = [], INV_MOVS = [], WATCH = [], SERIES = [], BILLS = [], DOCS = [], AUDIT = [];
const RULES = [];  // regras de categoria criadas pelo usuário
const NOTES = [];  // bloco de notas
const BUDGETS = {};  // mês (AAAA-MM) → orçamento
const LINKS = {};    // vínculos manuais ocorrência → transação
const OVR = {};      // alterações de ocorrências específicas
const INV_SNAP = {}; // mês → { aportado, mercado } da carteira de investimentos
/* Série mensal da carteira usada nos gráficos (derivada de INV_SNAP em recalc) */
const INV_HIST = { meses: [], aportado: [], mercado: [] };
const GOAL_CATS = { reserva: 'Reserva', viagem: 'Viagem', aquisicao: 'Aquisição', educacao: 'Educação', aposentadoria: 'Aposentadoria', personalizada: 'Personalizada' };

/* Coleções sincronizadas com o backend: nome no backend → [valor, 'lista' | 'mapa'] */
const STORE = {
  accounts: [ACCOUNTS, 'lista'], wallets: [WALLETS, 'lista'], cards: [CARDS, 'lista'], categories: [CATS, 'lista'],
  transactions: [T, 'lista'], imports: [IMPORTS, 'lista'], goals: [GOALS, 'lista'], assets: [ASSETS, 'lista'],
  inv_movs: [INV_MOVS, 'lista'], watch: [WATCH, 'lista'], series: [SERIES, 'lista'], bills: [BILLS, 'lista'],
  docs: [DOCS, 'lista'], audit: [AUDIT, 'lista'], rules: [RULES, 'lista'], notes: [NOTES, 'lista'],
  budgets: [BUDGETS, 'mapa'], links: [LINKS, 'mapa'], overrides: [OVR, 'mapa'], inv_hist: [INV_SNAP, 'mapa'],
};
function resetState() {
  for (const [v, tipo] of Object.values(STORE)) { if (tipo === 'lista') v.length = 0; else for (const k of Object.keys(v)) delete v[k]; }
  for (const k of Object.keys(SETTINGS)) delete SETTINGS[k];
  Object.assign(SETTINGS, structuredClone(DEFAULT_SETTINGS));
  SEQ = 1; TRSEQ = 1;
}

/* ---------- Transações ---------- */
let SEQ = 1, TRSEQ = 1;
function addT(o) {
  o.id = o.id || 't' + (SEQ++); o.m = o.m || 'BRL'; o.st = o.st || 'confirmado'; o.og = o.og || 'manual';
  o.hist = o.hist || [{ d: o.d, h: '09:00', a: o.og === 'importacao' ? 'Importado de extrato' : 'Lançamento criado', u: o.og === 'manual' ? 'Você' : 'Sistema' }];
  T.push(o); return o;
}
function trf(d, de, para, v, desc, tipo = 'transferencia', vd = v, taxa = 0, obs = '') {
  const tid = 'TR-' + String(TRSEQ++).padStart(4, '0'); const cat = tipo === 'aporte' ? 'invest' : 'transf';
  addT({ d, desc, tipo, v: -v, conta: de, cat, tid, obs });
  addT({ d, desc, tipo, v: vd, conta: para, cat, tid, obs, m: accById(para).m });
  if (taxa) addT({ d, desc: 'Tarifa — ' + desc, tipo: 'despesa', v: -taxa, conta: de, cat: 'tarifas', tid });
  return tid;
}
function accById(id) { return ACCOUNTS.find(a => a.id === id); }
/* Mês da fatura em que cai uma compra no cartão de crédito */
/* Fatura identificada pelo mês de vencimento. A compra depois do fechamento vai para a fatura seguinte; quando o
   vencimento cai antes do dia de fechamento (ex.: fecha dia 30, vence dia 6), ele é no mês seguinte ao fechamento. */
function invKey(c, d) {
  const [y, m, dd] = d.split('-').map(Number), last = new Date(y, m, 0).getDate();
  let k = dd > Math.min(c.fecha, last) ? 1 : 0;
  if (c.venc <= c.fecha) k += 1;
  return ds(y, m + k, 1).slice(0, 7);
}
const dayIn = (k, d) => { const [y, m] = k.split('-').map(Number); return ds(y, m, Math.min(d, new Date(y, m, 0).getDate())); };
/* Datas de fechamento e vencimento da fatura do mês k */
function invDates(c, k) { const kf = c.venc <= c.fecha ? ds(+k.slice(0, 4), +k.slice(5, 7) - 1, 1).slice(0, 7) : k; return { fech: dayIn(kf, c.fecha), venc: dayIn(k, c.venc) }; }
/* Conta usada como padrão nos formulários: a primeira conta ativa que não é de investimento */
function defConta() { const a = ACCOUNTS.find(a => a.st === 'ativa' && a.tipo !== 'investimento') || ACCOUNTS.find(a => a.st === 'ativa'); return a ? a.id : ''; }
