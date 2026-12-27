/* Núcleo: formatação, regras de cálculo e componentes de interface comuns */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = {};
function money(v, m = SETTINGS.base) { const k = SETTINGS.loc + m; if (!NF[k]) NF[k] = new Intl.NumberFormat(SETTINGS.loc, { style: 'currency', currency: m }); return NF[k].format(Math.abs(v) < 0.005 ? 0 : v); }
const conv = (v, from) => v * FX[from] / FX[SETTINGS.base];
const mb = v => money(v);
const num = (v, d = 2) => new Intl.NumberFormat(SETTINGS.loc, { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
const compact = v => new Intl.NumberFormat(SETTINGS.loc, { notation: 'compact', maximumFractionDigits: 1 }).format(v);
const pct = (v, d = 1) => isFinite(v) ? num(v * 100, d) + '%' : '—';
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function fd(s) { if (!s) return '—'; const [y, m, d] = s.split('-'); return SETTINGS.fmtData === 'iso' ? s : `${d}/${m}/${y}`; }
const fdm = s => { const [, m, d] = s.split('-'); return `${+d} ${MES[m - 1]}`; };
const fmes = k => { const [y, m] = k.split('-'); return `${MES[m - 1]}/${y.slice(2)}`; };
const fmesL = k => { const [y, m] = k.split('-'); return `${MESL[m - 1]} de ${y}`; };
const hora = () => { const t = new Date(); return pad(t.getHours()) + ':' + pad(t.getMinutes()); };
const monthEnd = k => { const [y, m] = k.split('-').map(Number); return ds(y, m + 1, 0); };
const nextK = (k, n = 1) => addM(k + '-01', n).slice(0, 7);
function monthsRange(a, b) { const r = []; let k = a; while (k <= b) { r.push(k); k = nextK(k); } return r; }
function rangeLabel(f, t) { const [y1] = f.split('-'), [y2] = t.split('-'); return y1 === y2 ? `${fdm(f)} – ${fdm(t)} ${y2}` : `${fdm(f)} ${y1} – ${fdm(t)} ${y2}`; }
function weekStart(s) { const t = pd(s); const w = (t.getDay() + 6) % 7; return addD(s, -w); }
const MONTHS = []; // janela de meses dos gráficos (api.js → recalcData)
const sum = (a, f = x => x) => a.reduce((s, x) => s + f(x), 0);
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function sim(a, b) { const A = new Set(norm(a).split(' ').filter(w => w.length > 2)), B = new Set(norm(b).split(' ').filter(w => w.length > 2)); if (!A.size || !B.size) return 0; let i = 0; for (const w of A) if (B.has(w)) i++; return i / Math.min(A.size, B.size); }

const ACTIVE = t => t.st === 'confirmado' || t.st === 'conciliado';
const accOf = id => ACCOUNTS.find(a => a.id === id);
const cardOf = id => CARDS.find(c => c.id === id);
const catOf = id => CATS.find(c => c.id === id) || { id: '', nome: '—', c: 11, tipo: 'outro', subs: [] };
const TIPOS = { receita: 'Receita', despesa: 'Despesa', transferencia: 'Transferência', aporte: 'Aporte', resgate: 'Resgate', compra_ativo: 'Compra de ativo', venda_ativo: 'Venda de ativo', pagamento_fatura: 'Pagamento de fatura', ajuste: 'Ajuste', estorno: 'Estorno' };
const ORIG = { manual: 'Manual', importacao: 'Importação', recorrencia: 'Recorrência', integracao: 'Integração' };
const STX = ['previsto', 'pendente', 'confirmado', 'conciliado', 'cancelado'];
const ACC_TIPOS = { corrente: 'Conta corrente', poupanca: 'Conta poupança', pagamento: 'Conta de pagamento', investimento: 'Conta de investimento', especie: 'Dinheiro em espécie', outra: 'Outra' };
const OWN = ['transferencia', 'aporte', 'resgate'];
const isDesp = t => t.tipo === 'despesa' || t.tipo === 'estorno';
const tv = t => conv(t.v, t.m);
const sw = c => `<span class="sw" style="background:var(--p${c})"></span>`;

/* ---------- Cálculos derivados (sempre a partir dos registros) ---------- */
function saldo(id, ate = HOJE) { const a = accOf(id); let s = a.si; for (const t of T) if (t.conta === id && ACTIVE(t) && t.d <= ate) s += t.v; return r2(s); }
function saldoTotal(ate = HOJE, ids) { return sum(ACCOUNTS.filter(a => ids ? ids.includes(a.id) : a.st !== 'arquivada'), a => conv(saldo(a.id, ate), a.m)); }
function txIn(f, to, fn) { return T.filter(t => ACTIVE(t) && t.d >= f && t.d <= to && fn(t)); }
const receitas = (f, to) => sum(txIn(f, to, t => t.tipo === 'receita'), tv);
const despesas = (f, to) => -sum(txIn(f, to, isDesp), tv);
/* Regras com "Mostrar nos gráficos" desligado: os lançamentos delas (os que a regra já alterou e os que batem com a
   condição) saem dos gráficos e dos totais de receita e despesa por categoria do Dashboard e dos Relatórios.
   Saldos, faturas, orçamentos, contas a pagar, saúde financeira e a lista de Transações continuam com tudo. */
function ruleHits(r, t) {
  const alvo = norm(r.texto); if (!alvo) return false;
  const op = r.op || 'contem', a = Math.abs(t.v);
  if (![norm(t.desc), norm(t.banco)].some(x => x && (op === 'contem' ? x.includes(alvo) : op === 'comeca' ? x.startsWith(alvo) : x === alvo))) return false;
  if ((r.sentido === 'entrada' && t.v <= 0) || (r.sentido === 'saida' && t.v >= 0)) return false;
  if (r.valor_modo === 'exato' && Math.abs(a - r.valor) >= 0.005) return false;
  if (r.valor_modo === 'faixa' && (a < r.valor_min - 0.005 || a > r.valor_max + 0.005)) return false;
  return (!r.conta || t.conta === r.conta) && (!r.cartao || t.cartao === r.cartao);
}
let FORA = null; // lançamento → regra que o deixa fora dos gráficos (refeito a cada recalcData)
function foraGraf() {
  if (FORA) return FORA;
  FORA = new Map(); const R = RULES.filter(r => r.graf === false);
  if (R.length) for (const t of T) if (isDesp(t) || t.tipo === 'receita') { const r = R.find(r => t.regra === r.id || (r.ativo !== false && !r.sugerir && ruleHits(r, t))); if (r) FORA.set(t.id, r); }
  return FORA;
}
const noGraf = t => UI.tudoG || !foraGraf().has(t.id);
const recG = (f, to) => sum(txIn(f, to, t => t.tipo === 'receita' && noGraf(t)), tv);
const despG = (f, to) => -sum(txIn(f, to, t => isDesp(t) && noGraf(t)), tv);
const catG = (k, cat) => -sum(txIn(k + '-01', monthEnd(k), t => isDesp(t) && t.cat === cat && noGraf(t)), tv);
/* Quanto as regras deixam fora nos períodos [[de, até], …] */
function foraSoma(per) {
  let desp = 0, rec = 0, n = 0;
  const F = foraGraf(); if (F.size) for (const t of T) { if (!F.has(t.id) || !ACTIVE(t) || !per.some(([f, to]) => t.d >= f && t.d <= to)) continue; n++; if (isDesp(t)) desp -= tv(t); else rec += tv(t); }
  return { desp: r2(desp), rec: r2(rec), n };
}
const foraTxt = s => [Math.abs(s.desp) > 0.005 ? `${mb(s.desp)} em despesas` : '', s.rec > 0.005 ? `${mb(s.rec)} em receitas` : ''].filter(Boolean).join(' e ');
function foraNota(per) {
  const s = foraSoma(per); if (!s.n) return '';
  return `<p class="note foran" role="note">${UI.tudoG ? `Mostrando também ${foraTxt(s) || s.n + ' lançamentos'} que suas regras deixam fora dos gráficos.` : `<b>${foraTxt(s) || s.n + ' lançamentos'}</b> fora dos gráficos por regras.`} <button class="btn link sm" data-act="grafTudo">${UI.tudoG ? 'Voltar a esconder' : 'Mostrar tudo'}</button></p>`;
}
/* O mesmo aviso em texto, para os parâmetros do relatório exportado */
const foraParam = per => { const s = foraSoma(per); return !s.n ? '' : UI.tudoG ? ' · inclui o que as regras deixam fora dos gráficos' : ` · ${foraTxt(s) || s.n + ' lançamentos'} fora por regras`; };
// Entradas e saídas das contas, pela mesma regra do "Minhas Finanças" do BB: todo dinheiro que entra ou sai de uma conta,
// inclusive transferências entre contas suas e pagamento de fatura. Compras no cartão, aplicações e resgates ficam de fora.
const MOV_FORA = ['aporte', 'resgate', 'compra_ativo', 'venda_ativo', 'ajuste'];
const isMov = t => !!t.conta && !MOV_FORA.includes(t.tipo);
function movs(f, to) {
  const on = new Set(ACCOUNTS.filter(a => a.st !== 'arquivada').map(a => a.id)); let ent = 0, sai = 0;
  for (const t of txIn(f, to, t => isMov(t) && on.has(t.conta))) t.v > 0 ? ent += tv(t) : sai -= tv(t);
  return { ent: r2(ent), sai: r2(sai), res: r2(ent - sai) };
}
const DISP_TIPOS = ['corrente', 'poupanca', 'pagamento', 'especie'];

function invoices(c) {
  const map = {}; const g = k => (map[k] = map[k] || { k, itens: [], total: 0, pago: 0 });
  for (const t of T) { if (t.cartao !== c.id || t.st === 'cancelado' || t.tipo === 'pagamento_fatura' || c.mod !== 'credito') continue; const f = g(t.fat && t.fat.startsWith(c.id + ':') ? t.fat.split(':')[1] : invKey(c, t.d)); f.itens.push(t); f.total -= t.v; }
  for (const t of T) if (t.tipo === 'pagamento_fatura' && t.fat && t.fat.startsWith(c.id + ':') && ACTIVE(t)) g(t.fat.split(':')[1]).pago -= t.v;
  return Object.values(map).map(f => {
    f.total = r2(f.total); f.pago = r2(f.pago); Object.assign(f, invDates(c, f.k)); f.rest = r2(Math.max(0, f.total - f.pago));
    f.st = (f.total > 0 || f.pago > 0) && f.pago >= f.total - 0.005 ? 'paga' : f.pago > 0 ? 'parcialmente paga' : HOJE > f.venc ? 'vencida' : HOJE > f.fech ? 'fechada' : 'aberta';
    return f;
  }).sort((a, b) => b.k.localeCompare(a.k));
}
// Total informado pelo usuário × compras registradas. Compras depois do dia em que o total foi visto ficam de fora da comparação; parcelas entram desde a abertura da fatura
function invCheck(c, f) {
  const inf = c.fats && c.fats[f.k]; if (!inf) return null;
  const its = f.itens.filter(t => t.d <= inf.d || t.parc), calc = r2(-sum(its, t => t.v)), dif = r2(inf.v - calc);
  return { ...inf, calc, dif, ok: Math.abs(dif) < 0.005, iguais: dif < 0 ? its.filter(t => Math.abs(t.v - dif) < 0.005) : [], iof: dif > 0 && its.some(t => /\biof\b.*(internac|exterior)/.test(norm(t.desc))) };
}
function used(c) { return c.mod === 'credito' ? r2(sum(invoices(c), f => f.rest)) : 0; }
function cardDebt() { return sum(CARDS.filter(c => c.mod === 'credito'), c => conv(used(c), 'BRL')); }
// Dívida dos cartões no dia d, fatura por fatura: o que foi pago a mais numa (ex.: compras anteriores ao arquivo importado) não abate as outras
function debtAt(d) {
  const inv = {};
  for (const t of T) {
    const c = t.cartao && cardOf(t.cartao); if (!c || c.mod !== 'credito' || t.st === 'cancelado') continue;
    const pag = t.tipo === 'pagamento_fatura'; if (pag ? !ACTIVE(t) || t.d > d : (t.dc || t.d) > d) continue;
    const k = t.fat && t.fat.startsWith(c.id + ':') ? t.fat : pag ? null : c.id + ':' + invKey(c, t.d); if (!k) continue;
    inv[k] = (inv[k] || 0) + (pag ? t.v : -t.v);
  }
  return conv(r2(sum(Object.values(inv), v => Math.max(0, v))), 'BRL');
}
const invValue = a => conv(a.qtd * a.cot, a.m);
const invCost = a => conv(a.qtd * a.pm, a.m);
const invTotal = () => sum(ASSETS, invValue);
function invAt(d) { if (d >= HOJE.slice(0, 7)) return invTotal(); const i = INV_HIST.meses.indexOf(d.slice(0, 7)); return i < 0 ? null : (INV_HIST.mercado[i] ?? invTotal()); }
function netWorthAt(d) { const inv = d >= HOJE ? invTotal() : invAt(d); if (inv == null) return null; const contas = saldoTotal(d), div = debtAt(d); return { contas, inv, div, total: contas + inv - div }; }

function alocado(conta) { return sum(GOALS.filter(g => !g.arq), g => g.aloc[conta] || 0); }
function livre(conta) { return r2(saldo(conta) - alocado(conta)); }
function goalInfo(g) {
  const res = sum(Object.entries(g.aloc), ([c, v]) => conv(v, accOf(c).m));
  const rest = Math.max(0, g.alvo - res), p = res / g.alvo;
  const dias = Math.max(0, dDiff(HOJE, g.prazo)), meses = dias / 30.44;
  const nec = meses > 0 ? rest / meses : rest;
  const ini = addM(HOJE, -6);
  const ritmo = sum(g.hist.filter(h => h.d > ini && (h.tipo === 'aporte' || h.tipo === 'retirada')), h => (h.tipo === 'retirada' ? -1 : 1) * conv(h.v, accOf(h.conta).m)) / 6;
  let st = g.arq ? 'arquivada' : res >= g.alvo ? 'concluída' : res <= 0 ? 'não iniciada' : g.prazo < HOJE ? 'atrasada' : ritmo < nec * 0.6 ? 'em risco' : 'em andamento';
  return { res, rest, p, dias, meses, nec, ritmo, st, porDia: dias ? rest / dias : rest, porSem: dias ? rest / (dias / 7) : rest };
}

function gastoCat(k, cat, sub) { return -sum(txIn(k + '-01', monthEnd(k), t => isDesp(t) && t.cat === cat && (!sub || t.sub === sub)), tv); }
function stOrc(p, al) { return p > 1.0001 ? 'excedido' : p >= al[0] / 100 ? 'atenção' : 'dentro do limite'; }
function budgetInfo(k) {
  const b = BUDGETS[k]; if (!b) return null;
  const prev = BUDGETS[nextK(k, -1)];
  const rows = Object.entries(b.cats).map(([c, v]) => {
    const carry = prev && prev.rollover ? Math.max(0, (prev.cats[c] || 0) - gastoCat(nextK(k, -1), c)) : 0;
    const plan = v + carry, g = gastoCat(k, c), p = plan ? g / plan : (g > 0 ? 1 : 0);
    const subs = Object.entries(b.subs || {}).filter(([s]) => s.startsWith(c + ':')).map(([s, sv]) => { const sn = s.split(':')[1], sg = gastoCat(k, c, sn), sp = sv ? sg / sv : 0; return { sub: sn, plan: sv, g: sg, rest: sv - sg, p: sp, st: stOrc(sp, b.alertas) }; });
    return { c, plan, carry, g, rest: plan - g, p, st: stOrc(p, b.alertas), subs };
  });
  const plan = sum(rows, r => r.plan), f = k + '-01', to = monthEnd(k), tot = despesas(f, HOJE < to ? HOJE : to);
  const nd = +to.slice(8), cur = HOJE.slice(0, 7) === k, past = k < HOJE.slice(0, 7);
  const el = cur ? +HOJE.slice(8) : past ? nd : 0;
  const proj = cur ? tot / el * nd : tot;
  return { b, k, rows, plan, gasto: tot, rest: plan - tot, p: plan ? tot / plan : 0, diasRest: cur ? nd - el : past ? 0 : nd, nd, el, proj, st: stOrc(proj / plan, b.alertas), cur, past };
}

function health() {
  /* Média dos três últimos meses completos */
  const cur = HOJE.slice(0, 7), m1 = nextK(cur, -3), m3 = nextK(cur, -1), f = m1 + '-01', to = monthEnd(m3), n = 3;
  const R = receitas(f, to) / n, D = despesas(f, to) / n;
  const fix = -sum(txIn(f, to, t => isDesp(t) && ['moradia', 'casa', 'seguros', 'educacao'].includes(t.cat)), tv) / n;
  /* Reserva: valor alocado em metas do tipo reserva; sem essas metas, o saldo das contas poupança */
  const rg = GOALS.filter(g => !g.arq && g.cat === 'reserva');
  const reserva = rg.length ? sum(rg, g => goalInfo(g).res) : sum(ACCOUNTS.filter(a => a.st === 'ativa' && a.tipo === 'poupanca'), a => conv(saldo(a.id), a.m));
  const resTxt = rg.length ? 'em metas de reserva' : 'em contas poupança';
  const div = cardDebt();
  const lin = (v, z, full) => isFinite(v) ? 25 * Math.max(0, Math.min(1, (v - z) / (full - z))) : 0;
  const base = `média de ${fmes(m1)} a ${fmes(m3)}`;
  if (!(R > 0)) return { score: 0, crit: [
    { n: 'Comprometimento da renda com despesas fixas', v: '—', meta: 'até 30% da renda', pts: 0, det: 'sem receitas registradas no período' },
    { n: 'Reserva de emergência', v: D > 0 ? num(reserva / D, 1) + ' meses' : '—', meta: '6 meses de despesas ou mais', pts: D > 0 ? lin(reserva / D, 0, 6) : 0, det: `${mb(reserva)} ${resTxt}` },
    { n: 'Endividamento no cartão', v: '—', meta: 'até 30% da renda mensal', pts: 0, det: `${mb(div)} em faturas e parcelas a pagar` },
    { n: 'Regularidade da poupança', v: '—', meta: '20% da renda ou mais', pts: 0, det: 'sem receitas registradas no período' },
  ], label: 'Sem dados', base, vazio: true };
  const crit = [
    { n: 'Comprometimento da renda com despesas fixas', v: pct(fix / R), meta: 'até 30% da renda', pts: lin(fix / R, 0.6, 0.3), det: `${mb(fix)} fixas por mês ÷ ${mb(R)} de renda média` },
    { n: 'Reserva de emergência', v: D > 0 ? num(reserva / D, 1) + ' meses' : '—', meta: '6 meses de despesas ou mais', pts: D > 0 ? lin(reserva / D, 0, 6) : 25, det: `${mb(reserva)} ${resTxt} ÷ ${mb(D)} de despesa média` },
    { n: 'Endividamento no cartão', v: pct(div / R), meta: 'até 30% da renda mensal', pts: lin(div / R, 1, 0.3), det: `${mb(div)} em faturas e parcelas a pagar ÷ ${mb(R)}` },
    { n: 'Regularidade da poupança', v: pct((R - D) / R), meta: '20% da renda ou mais', pts: lin((R - D) / R, 0, 0.2), det: `(${mb(R)} − ${mb(D)}) ÷ ${mb(R)}` },
  ];
  const score = Math.round(sum(crit, c => c.pts));
  return { score, crit, label: score >= 75 ? 'Boa' : score >= 50 ? 'Regular' : 'Atenção', base };
}

function period(k, cf, ct) {
  let f, to = HOJE;
  if (k === 'semana') f = addD(HOJE, -6);
  else if (k === 'mes') f = HOJE.slice(0, 8) + '01';
  else if (k === 'mespassado') { f = nextK(HOJE.slice(0, 7), -1) + '-01'; to = monthEnd(f.slice(0, 7)); }
  else if (k === 'trimestre') f = addD(addM(HOJE, -3), 1);
  else if (k === 'ano') f = HOJE.slice(0, 4) + '-01-01';
  else { f = cf || HOJE.slice(0, 8) + '01'; to = ct || HOJE; if (f > to) [f, to] = [to, f]; }
  let pf, pt;
  if (k === 'mes') { pf = addM(f, -1); pt = addM(to, -1); }
  else if (k === 'mespassado') { pf = nextK(f.slice(0, 7), -1) + '-01'; pt = monthEnd(pf.slice(0, 7)); }
  else if (k === 'ano') { pf = addM(f, -12); pt = addM(to, -12); }
  else { const n = dDiff(f, to) + 1; pt = addD(f, -1); pf = addD(pt, -(n - 1)); }
  const n = dDiff(f, to) + 1;
  return { f, to, pf, pt, label: rangeLabel(f, to), plabel: rangeLabel(pf, pt), cmp: pt >= DATA_INI, parcial: pf < DATA_INI && pt >= DATA_INI, bucket: n <= 31 ? 'dia' : n <= 120 ? 'semana' : 'mes' };
}
function bucketKeys(f, to, b) {
  const ks = []; if (b === 'dia') { for (let d = f; d <= to; d = addD(d, 1)) ks.push(d); }
  else if (b === 'semana') { for (let d = weekStart(f); d <= to; d = addD(d, 7)) ks.push(d); }
  else { for (let k = f.slice(0, 7); k <= to.slice(0, 7); k = nextK(k)) ks.push(k); }
  return ks;
}
const bucketOf = (d, b) => b === 'dia' ? d : b === 'semana' ? weekStart(d) : d.slice(0, 7);
const bucketLabel = (k, b) => b === 'dia' ? fdm(k) : b === 'semana' ? 'sem. ' + fdm(k) : fmes(k);
function bucketRange(k, b, f, to) { if (b === 'dia') return [k, k]; if (b === 'semana') return [k < f ? f : k, addD(k, 6) > to ? to : addD(k, 6)]; const e = monthEnd(k); return [k + '-01' < f ? f : k + '-01', e > to ? to : e]; }
function cashflow(f, to, b, ids) {
  const ks = bucketKeys(f, to, b), ent = {}, sai = {}; ks.forEach(k => { ent[k] = 0; sai[k] = 0; });
  const set = ids || ACCOUNTS.filter(a => a.st !== 'arquivada').map(a => a.id);
  for (const t of T) {
    const semConta = !ACCOUNTS.length && !t.conta && t.tipo === 'pagamento_fatura'; // só a fatura foi importada
    if (!(semConta || (t.conta && set.includes(t.conta))) || !ACTIVE(t) || t.d < f || t.d > to) continue;
    if (MOV_FORA.includes(t.tipo)) continue;
    const k = bucketOf(t.d, b); if (!(k in ent)) continue;
    if (t.v > 0) ent[k] += tv(t); else sai[k] -= tv(t);
  }
  return { ks, ent: ks.map(k => ent[k]), sai: ks.map(k => sai[k]), ini: saldoTotal(addD(f, -1), set), fim: saldoTotal(to, set) };
}

/* ---------- Contas a pagar ---------- */
let OBL_INI = HOJE.slice(0, 8) + '01', OBL_FIM = HOJE; // janela de obrigações (api.js → recalcData)
function mkOcc(o) {
  o.pago = r2(sum(o.pagos, p => p.v)); o.rest = r2(Math.max(0, o.valor - o.pago));
  o.st = o.canc ? 'cancelada' : o.rest <= 0.005 ? 'paga' : o.pago > 0 ? 'parcialmente paga' : o.venc < HOJE ? 'vencida' : o.venc <= addD(HOJE, 30) ? 'a vencer' : 'prevista';
  return o;
}
function seriesDates(s) {
  const out = [];
  if (s.freq === 'semanal') { for (let d = s.inicio; d <= OBL_FIM; d = addD(d, 7)) if (d >= OBL_INI) out.push(d); }
  else for (const k of monthsRange(OBL_INI.slice(0, 7), OBL_FIM.slice(0, 7))) {
    if (s.freq === 'anual' && +k.slice(5) !== s.mesAnual) continue;
    const [y, m] = k.split('-').map(Number); out.push(ds(y, m, Math.min(s.dia, new Date(y, m, 0).getDate())));
  }
  return out.filter(d => d >= s.inicio && (!s.fim || d <= s.fim) && !(s.st === 'pausada' && s.pausa && d > s.pausa));
}
/* Lançamento reconhecido pela série: pelo texto `match` ou por um dos apelidos (séries duplicadas que foram juntadas a ela) */
const serMatches = (s, desc) => [s.match || s.nome, ...(s.alias || [])].some(m => m && norm(desc).includes(norm(m)));
function obligations() {
  const out = [];
  for (const s of SERIES) for (const venc0 of seriesDates(s)) {
    const id = s.id + '@' + venc0; const o = OVR[id] || {};
    const auto = T.filter(t => ACTIVE(t) && (s.cartao ? t.cartao === s.cartao : t.conta === s.conta) && isDesp(t) && serMatches(s, t.desc) && t.d.slice(0, 7) === venc0.slice(0, 7) && !Object.values(LINKS).flat().some(l => l.tx === t.id)).map(t => ({ tx: t.id, v: -t.v, d: t.d }));
    out.push(mkOcc({ id, sid: s.id, kind: 'serie', nome: s.nome, cat: s.cat, valor: o.valor ?? (auto.length ? r2(sum(auto, p => p.v)) : s.valor), m: s.m, venc: o.venc ?? venc0, conta: s.conta, freq: s.freq, pagos: [...auto, ...(LINKS[id] || [])], canc: !!o.canc, obs: o.obs || '', anexos: o.anexos || [] }));
  }
  for (const b of BILLS) out.push(mkOcc({ ...b, kind: 'unica', freq: 'única', pagos: [...b.pagos] }));
  for (const c of CARDS.filter(c => c.mod === 'credito' && c.st !== 'inativo')) for (const f of invoices(c)) {
    if (f.venc < OBL_INI || f.venc > OBL_FIM || f.total <= 0) continue;
    out.push(mkOcc({ id: 'fat@' + c.id + ':' + f.k, kind: 'fatura', card: c.id, fk: f.k, nome: 'Fatura ' + c.nome, cat: 'fatura', valor: f.total, m: 'BRL', venc: f.venc, conta: c.liq, freq: 'mensal', pagos: f.pago > 0 ? [{ v: f.pago }] : [], canc: false, obs: '', anexos: [] }));
  }
  return out.sort((a, b) => a.venc.localeCompare(b.venc));
}

/* ---------- Notificações e auditoria ---------- */
function notifications() {
  const N = [], s = SETTINGS.notif;
  if (s.venc) for (const o of obligations()) {
    if (o.st === 'vencida' || (o.st === 'parcialmente paga' && o.venc < HOJE)) N.push({ t: 'err', m: `${o.nome} venceu em ${fd(o.venc)} — ${mb(o.rest)} em aberto`, go: 'pagar' });
    else if ((o.st === 'a vencer' || o.st === 'parcialmente paga') && o.venc <= addD(HOJE, 7)) N.push({ t: 'warn', m: `${o.nome} vence em ${fd(o.venc)} — ${mb(o.rest)}`, go: 'pagar' });
  }
  if (s.cartao) for (const c of CARDS.filter(c => c.mod === 'credito' && c.st === 'ativo')) { if (!(c.lim > 0)) continue; const u = used(c) / c.lim; if (u >= c.alerta / 100) N.push({ t: 'warn', m: `${c.nome}: ${pct(u, 0)} do limite comprometido`, go: 'cartoes' }); }
  if (s.orc) { const bi = budgetInfo(HOJE.slice(0, 7)); if (bi) for (const r of bi.rows) if (r.st !== 'dentro do limite') N.push({ t: r.st === 'excedido' ? 'err' : 'warn', m: `Orçamento de ${catOf(r.c).nome} ${r.st === 'excedido' ? 'excedido' : 'em ' + pct(r.p, 0)}`, go: 'orcamentos' }); }
  if (s.saldo) for (const a of ACCOUNTS.filter(a => a.st === 'ativa' && DISP_TIPOS.includes(a.tipo))) { const v = conv(saldo(a.id), a.m); if (v < SETTINGS.saldoMin) N.push({ t: 'warn', m: `Saldo baixo em ${a.nome}: ${money(saldo(a.id), a.m)}`, go: 'contas' }); }
  if (s.metas) for (const g of GOALS) { const i = goalInfo(g); if (i.st === 'em risco' || i.st === 'atrasada') N.push({ t: i.st === 'atrasada' ? 'err' : 'warn', m: `Meta "${g.nome}" ${i.st}`, go: 'metas' }); }
  if (s.imp) {
    for (const d of DOCS.filter(d => !d.del && ['com falhas', 'formato não suportado'].includes(d.st))) N.push({ t: 'err', m: `Falha na importação: ${d.nome} (${d.st})`, go: 'documentos' });
    const pend = T.filter(t => t.og === 'importacao' && t.st === 'pendente').length; if (pend) N.push({ t: 'info', m: `${pend} lançamentos importados aguardando conciliação`, go: 'transacoes', tab: 'conc' });
  }
  return N;
}
function log(a, r) { AUDIT.unshift({ id: uid('au'), d: HOJE, h: hora(), a, r, u: 'Você' }); }

/* ---------- Interface comum ---------- */
const ICONS = {
  dash: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z', contas: 'M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18M12 3l9 5H3z', cartoes: 'M2 6h20v13H2zM2 10.5h20M6 15h4',
  tx: 'M7 20V4M3.5 7.5 7 4l3.5 3.5M17 4v16M13.5 16.5 17 20l3.5-3.5', metas: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01', orc: 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5A9 9 0 0 1 20.5 9H15z',
  inv: 'M3 17l6-6 4 4 8-8M15 7h6v6', pagar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h3', rel: 'M5 20V11M11 20V5M17 20v-6M3 20h18', docs: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h6',
  cfg: 'M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h11M19 18h1M17 16v4', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20.5 20.5 16 16', bell: 'M6 9a6 6 0 1 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9M10 20.5a2 2 0 0 0 4 0',
  help: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM9.2 9.2a2.9 2.9 0 0 1 5.6.9c0 1.9-2.8 2.6-2.8 2.6M12 16.8v.1', moon: 'M20.5 14A8.5 8.5 0 1 1 10 3.5a6.6 6.6 0 0 0 10.5 10.5z',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4', x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14', up: 'M12 16V4M7 9l5-5 5 5M4 20h16', swap: 'M4 8h14l-3.5-3.5M20 16H6l3.5 3.5', left: 'M15 18l-6-6 6-6', right: 'M9 18l6-6-6-6', copy: 'M8 8h12v12H8zM4 16V4h12',
  shield: 'M12 3l8 3v6c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V6z', plane: 'M21 4 3 11l7 2.5L12.5 21zM10 13.5 21 4', home: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5', nfc: 'M8 9a4.5 4.5 0 0 1 0 6M11.5 6.5a8 8 0 0 1 0 11M15 4a11.5 11.5 0 0 1 0 16', go: 'M7 17 17 7M8.5 7H17v8.5', down: 'M12 4v11M7 10l5 5 5-5M4 20h16', print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  notas: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3', pin: 'M9 3h6l-1 6 4 4H6l4-4zM12 13v8', clip: 'M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
};
const ic = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const NAV = [['dashboard', 'Dashboard', 'dash', 'vDash'], ['contas', 'Contas e carteiras', 'contas', 'vContas'], ['cartoes', 'Cartões', 'cartoes', 'vCartoes'], ['transacoes', 'Transações e extratos', 'tx', 'vTx'], ['metas', 'Metas financeiras', 'metas', 'vMetas'], ['orcamentos', 'Orçamentos', 'orc', 'vOrc'], ['investimentos', 'Investimentos', 'inv', 'vInv'], ['pagar', 'Contas a pagar', 'pagar', 'vPagar'], ['relatorios', 'Relatórios', 'rel', 'vRel'], ['documentos', 'Documentos', 'docs', 'vDocs'], ['notas', 'Notas', 'notas', 'vNotas'], ['configuracoes', 'Configurações', 'cfg', 'vCfg']];

const BADGE = { confirmado: 'ok', conciliado: 'ok', paga: 'ok', ativa: 'ok', ativo: 'ok', processado: 'ok', 'dentro do limite': 'ok', 'em andamento': 'ok', 'concluída': 'ok', novo: 'ok',
  pendente: 'warn', 'a vencer': 'warn', fechada: 'warn', 'parcialmente paga': 'warn', 'atenção': 'warn', 'em risco': 'warn', 'aguardando revisão': 'warn', revisar: 'warn', pausada: 'warn',
  vencida: 'err', excedido: 'err', atrasada: 'err', 'com falhas': 'err', 'formato não suportado': 'err', bloqueado: 'err', 'inválido': 'err',
  aberta: 'info', previsto: 'info', prevista: 'info', 'não iniciada': 'mut', cancelado: 'mut', cancelada: 'mut', arquivada: 'mut', inativa: 'mut', inativo: 'mut', duplicado: 'mut', encerrada: 'mut', 'excluído': 'mut' };
const badge = s => `<span class="bd ${BADGE[s] || 'mut'}">${esc(s)}</span>`;
const bar = (p, cls = '', mk) => `<div class="bar"><i class="${cls || (p >= 1 ? 'err' : p >= 0.8 ? 'warn' : '')}" style="width:${Math.max(0, Math.min(100, p * 100))}%"></i>${mk != null ? `<span class="mk" style="left:${mk * 100}%"></span>` : ''}</div>`;
const empty = (t, s = '') => `<div class="empty"><b>${esc(t)}</b>${esc(s)}</div>`;

function F(label, name, o = {}) {
  const { type = 'text', val = '', opts = null, req = false, attrs = '', hint = '', full = false } = o; const id = 'f-' + name; let inp;
  if (opts) inp = `<select id="${id}" name="${name}" ${req ? 'required' : ''} ${attrs}>${opts.map(x => { const [v, l, grp] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
  else if (type === 'textarea') inp = `<textarea id="${id}" name="${name}" rows="3" ${attrs}>${esc(val)}</textarea>`;
  else inp = `<input id="${id}" name="${name}" type="${type}" value="${esc(val)}" ${req ? 'required' : ''} ${type === 'number' ? 'step="0.01" inputmode="decimal"' : ''} ${attrs}>`;
  return `<label class="f${full ? ' full' : ''}" for="${id}">${esc(label)}${req ? ' *' : ''}${inp}${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
}
const accOpts = (all = false, empty = false) => [...(empty ? [['', '—']] : []), ...ACCOUNTS.filter(a => all || a.st === 'ativa').map(a => [a.id, `${a.nome} · ${a.inst} (${a.m})`])];
/* Cartão criado pela importação sem os 4 dígitos guarda '0000' até o usuário informar */
const digs = c => c && c.fim && c.fim !== '0000' ? ' ••' + c.fim : '';
const fim4 = c => c && c.fim && c.fim !== '0000' ? '•••• ' + c.fim : 'final não informado';
const cardOpts = (empty = true) => [...(empty ? [['', '—']] : []), ...CARDS.filter(c => c.st === 'ativo').map(c => [c.id, `${c.nome}${digs(c)} (${c.mod === 'credito' ? 'crédito' : 'débito'})`])];
const catOpts = (tipo, empty = false) => [...(empty ? [['', 'Todas']] : []), ...CATS.filter(c => !c.arq && (!tipo || c.tipo === tipo)).map(c => [c.id, c.nome])];
const nval = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : NaN; };

let DR = null;
function modal({ title, body, wide = false, ok = null, okLabel = 'Salvar', cancel = 'Cancelar', onOpen = null, danger = false }) {
  const d = document.createElement('dialog'); d.className = 'modal' + (wide ? ' wide' : '');
  d.innerHTML = `<form novalidate><header class="dh"><h2>${esc(title)}</h2><button type="button" class="icon" aria-label="Fechar" data-close>${ic('x')}</button></header><div class="mbody">${body}</div><p class="ferr" role="alert" hidden></p><footer>${cancel ? `<button type="button" class="btn" data-close>${cancel}</button>` : ''}${ok ? `<button type="submit" class="btn pri${danger ? ' danger' : ''}">${esc(okLabel)}</button>` : ''}</footer></form>`;
  document.body.append(d);
  d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => d.remove());
  const f = d.querySelector('form');
  f.addEventListener('submit', e => {
    e.preventDefault(); if (!ok) { d.close(); return; }
    const err = ok(Object.fromEntries(new FormData(f)), f, d);
    if (err === true) return;
    if (err) { const p = d.querySelector('.ferr'); p.textContent = err; p.hidden = false; return; }
    d.close(); commit();
  });
  d.showModal(); if (onOpen) onOpen(d, f); return d;
}
function drawer(title, fn) {
  if (DR) DR.el.close();
  const d = document.createElement('dialog'); d.className = 'drawer';
  d.innerHTML = `<div class="dwrap"><header class="dh"><h2>${esc(title)}</h2><button type="button" class="icon" aria-label="Fechar" data-close>${ic('x')}</button></header><div class="mbody">${fn()}</div></div>`;
  document.body.append(d); d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => { d.remove(); if (DR && DR.el === d) DR = null; });
  DR = { el: d, fn }; d.showModal(); drawCharts(d);
}
function refreshDrawer() { if (DR && DR.el.isConnected) { DR.el.querySelector('.mbody').innerHTML = DR.fn(); drawCharts(DR.el); } }
function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; $('#toasts').append(t); setTimeout(() => t.remove(), 4200); }
function commit() { render(); refreshDrawer(); }
async function copyText(txt, msg = 'Copiado para a área de transferência') { try { await navigator.clipboard.writeText(txt); toast(msg); } catch (e) { modal({ title: 'Copiar manualmente', body: `<p class="note">O navegador bloqueou a cópia automática. Selecione o texto abaixo e copie.</p><textarea rows="10" readonly style="font:13px monospace">${esc(txt)}</textarea>`, cancel: 'Fechar' }); } }
const toCSV = rows => rows.map(r => r.map(c => { const s = String(c ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\n');

/* ---------- Gráficos (SVG desenhado na largura do contêiner) ---------- */
const CH = new Map();
function chart(id, fn, h = 240) { CH.set(id, fn); return `<div class="chart" id="${id}" style="height:${h}px"></div>`; }
function drawCharts(root = document) { for (const [id, fn] of CH) { const el = root.querySelector('#' + id); if (el && el.clientWidth) { try { fn(el, el.clientWidth, el.clientHeight); } catch (e) { el.innerHTML = `<div class="errbox">Não foi possível desenhar o gráfico.</div>`; console.error(e); } } } }
function niceMax(v) { if (v <= 0) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; }
function axes(W, H, pl, pt, pb, lo, hi, fmt = compact) {
  let s = ''; const ih = H - pt - pb;
  /* Faixa pequena demais para o formato curto (1,1 mil · 1,1 mil): mostra o número inteiro */
  if (fmt === compact && lo > 0 && hi < 1e4) fmt = v => num(v, hi - lo < 8 ? 2 : 0);
  else if (fmt === compact && new Set([0, 1, 2, 3, 4].map(i => compact(lo + (hi - lo) * i / 4))).size < 5) fmt = v => num(v, hi - lo < 8 ? 2 : 0);
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, y = pt + ih - ih * i / 4; s += `<line x1="${pl}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--rule2)" stroke-dasharray="3 5"/><text x="${pl - 8}" y="${y + 4}" text-anchor="end">${esc(fmt(v))}</text>`; }
  return s;
}
function xlabels(labels, x0, gw, y, W) { const step = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(W / 64)))); return labels.map((l, i) => i % step ? '' : `<text x="${x0 + gw * i + gw / 2}" y="${y}" text-anchor="middle">${esc(l)}</text>`).join(''); }
function bars(el, { labels, series, fmt = mb, onClick, tips }) {
  const W = el.clientWidth, H = el.clientHeight, pl = 52, pt = 8, pb = 24, iw = W - pl, ih = H - pt - pb;
  const hi = niceMax(Math.max(0, ...series.flatMap(s => s.vals))), n = labels.length, gw = iw / n, bw = Math.max(2, Math.min(26, gw * 0.78 / series.length));
  let s = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(series.map(x => x.name).join(' e '))} por período">${axes(W, H, pl, pt, pb, 0, hi)}`;
  labels.forEach((l, i) => {
    const x0 = pl + gw * i + (gw - bw * series.length) / 2;
    const tip = tips ? tips(i) : `${l}\n` + series.map(se => `${se.name}: ${fmt(se.vals[i])}`).join('\n');
    s += `<rect x="${pl + gw * i}" y="${pt}" width="${gw}" height="${ih}" fill="transparent" data-tip="${esc(tip)}" data-i="${i}" tabindex="0" aria-label="${esc(tip)}"/>`;
    series.forEach((se, j) => { const v = Math.max(0, se.vals[i]), h = ih * v / hi; s += `<rect x="${x0 + j * bw}" y="${pt + ih - h}" width="${Math.max(1, bw - 2)}" height="${h}" rx="${Math.min(6, Math.max(1, bw - 2) / 2)}" fill="${se.color}" pointer-events="none"/>`; });
  });
  s += xlabels(labels, pl, gw, H - 6, iw) + '</svg>';
  el.innerHTML = s; el.onclick = onClick ? e => { const r = e.target.closest('[data-i]'); if (r) onClick(+r.dataset.i); } : null;
  el.onkeydown = onClick ? e => { const r = e.target.closest('[data-i]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick(+r.dataset.i); } } : null;
}

/* ---------- Tooltip ---------- */
{
  const tip = $('#tip');
  const place = (x, y) => { const r = tip.getBoundingClientRect(); tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px'; tip.style.top = Math.max(8, y - r.height - 12) + 'px'; };
  document.addEventListener('mousemove', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false; place(e.clientX, e.clientY); });
  document.addEventListener('focusin', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) { tip.hidden = true; return; } const r = t.getBoundingClientRect(); tip.textContent = t.dataset.tip; tip.hidden = false; place(r.left + r.width / 2, r.top); });
  document.addEventListener('scroll', () => { tip.hidden = true; }, true);
}

/* ---------- Estado da interface ---------- */
const TXF0 = { q: '', de: '', ate: '', conta: '', cartao: '', cat: '', tipo: '', mov: '', st: '', og: '', tag: '', tagm: '' };
const UI = {
  dash: { per: 'mes', cf: '', ct: '', cat: 'despesa' },
  tx: { tab: 'lanc', ...TXF0, sort: 'd', dir: -1, sel: new Set(), lim: 60, adv: false, perC: false },
  contas: { inst: '', tipo: '', m: '', st: 'ativa' },
  cartoes: { sel: null, fat: null, cat: '' },
  orc: { mes: HOJE.slice(0, 7), cal: HOJE.slice(0, 7), dia: null },
  inv: { inst: '', classe: '', bench: false, per: 'tudo' },
  pagar: { tab: 'prox', jan: 30, cat: '', st: '', conta: '', de: '', ate: '', sort: 'venc', cal: HOJE.slice(0, 7) },
  metas: { sel: null },
  rel: { tab: 'geral', gg: 'mensal', gm: 'todas', ini: HOJE.slice(0, 7), fim: HOJE.slice(0, 7), gran: 'mensal', conta: '', cat: '', ma: HOJE.slice(0, 7), mb: HOJE.slice(0, 7), metric: 'despesas', metaPoup: 20 },
  docs: { q: '', tipo: '', st: '', del: false },
  cfg: { tab: 'perfil' },
  tudoG: false, // mostrar nos gráficos também o que as regras deixam fora
};
const ACT = {};
ACT.grafTudo = () => { UI.tudoG = !UI.tudoG; render(); };
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const ctl = e.target.closest('input,select,textarea,label,a[href]'); if (ctl && ctl !== a && a.contains(ctl)) return;
  const f = ACT[a.dataset.act]; if (f) { if (a.tagName !== 'INPUT') e.preventDefault(); f(a.dataset, a, e); } });
document.addEventListener('change', e => { const a = e.target.closest('[data-chg]'); if (a && ACT[a.dataset.chg]) ACT[a.dataset.chg](a.dataset, a, e); });
document.addEventListener('input', e => { const a = e.target.closest('[data-inp]'); if (a && ACT[a.dataset.inp]) ACT[a.dataset.inp](a.dataset, a, e); });
function keepFocus(id, fn) { const el = document.getElementById(id); const pos = el && el.selectionStart; fn(); const n = document.getElementById(id); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } } }
const route = () => { const h = location.hash.slice(1); return NAV.some(n => n[0] === h) ? h : 'dashboard'; };
function go(name, opts) { if (opts) Object.assign(opts.target, opts.vals); if (route() === name && location.hash) { render(); scrollTo(0, 0); } else location.hash = name; }
function seg(act, cur, items, extra = '') { return `<div class="seg" role="group">${items.map(([v, l]) => `<button type="button" data-act="${act}" data-v="${v}" ${extra} aria-pressed="${String(v) === String(cur)}">${esc(l)}</button>`).join('')}</div>`; }
function tabs(act, cur, items) { return `<div class="tabs" role="tablist">${items.map(([v, l, c]) => `<button type="button" role="tab" data-act="${act}" data-v="${v}" aria-selected="${v === cur}">${esc(l)}${c != null ? `<span class="cnt">${c}</span>` : ''}</button>`).join('')}</div>`; }
