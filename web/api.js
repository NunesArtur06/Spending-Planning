/* Comunicação com o backend: carga inicial, salvamento automático das alterações e operações de dados.
   O site continua calculando tudo a partir dos registros em memória; depois de cada ação, as diferenças
   em relação ao último estado salvo são enviadas ao backend (POST /api/v1/changes). */
const API = '/api/v1';
const SYNC = { base: null, timer: null, busy: false, again: false, fails: 0, state: 'loading' };
let ME = null; // conta logada (GET /auth/me)
/* Sem sessão (nunca entrou, saiu em outro aparelho ou a sessão venceu): vai para a tela de entrada e volta para a mesma tela depois */
function goLogin() { SYNC.base = null; location.replace('entrar.html' + (location.hash.length > 1 ? '?volta=' + encodeURIComponent(location.hash) : '')); }

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (typeof opts.body === 'string') headers['Content-Type'] = 'application/json';
  let r;
  try { r = await fetch(API + path, { ...opts, headers }); }
  catch (e) { const err = new Error('Sem conexão com o servidor. Verifique se o backend está rodando.'); err.offline = true; throw err; }
  if (r.status === 401 && !path.startsWith('/auth/')) { goLogin(); const err = new Error('Sua sessão terminou. Entre de novo.'); err.status = 401; throw err; }
  if (!r.ok) {
    let msg = `Erro ${r.status} no servidor.`;
    try { const j = await r.json(); if (j.detail) msg = typeof j.detail === 'string' ? j.detail : j.detail.map(d => d.msg).join('; '); } catch (e) { }
    const err = new Error(msg); err.status = r.status; throw err;
  }
  return r;
}
const apiJSON = async (path, opts) => (await api(path, opts)).json();
const fileURL = id => `${API}/files/${encodeURIComponent(id)}`;
async function uploadFile(file) { const fd = new FormData(); fd.append('file', file); return apiJSON('/files', { method: 'POST', body: fd }); }
/* Importação: análise do extrato no servidor, reanálise com as escolhas da prévia e confirmação */
async function analyzeUpload(file, opcoes) { const fd = new FormData(); fd.append('file', file); fd.append('opcoes', JSON.stringify(opcoes || {})); return apiJSON('/imports/analyze', { method: 'POST', body: fd }); }
const analyzeStored = (id, opcoes) => apiJSON(`/imports/${encodeURIComponent(id)}/analyze`, { method: 'POST', body: JSON.stringify({ opcoes }) });
const commitImport = (id, opcoes, edicoes) => apiJSON(`/imports/${encodeURIComponent(id)}/commit`, { method: 'POST', body: JSON.stringify({ opcoes, edicoes }) });
/* Desfazer uma importação: prévia do que sai, do que volta ao estado anterior e do que fica; depois a confirmação */
const undoPreview = id => apiJSON(`/imports/${encodeURIComponent(id)}/undo`);
const undoImport = id => apiJSON(`/imports/${encodeURIComponent(id)}/undo`, { method: 'POST' });

/* ---------- Estado derivado do conjunto de registros ---------- */
function recalcData() {
  FORA = null;
  const cur = HOJE.slice(0, 7);
  let ini = HOJE.slice(0, 8) + '01';
  for (const a of ACCOUNTS) { const d = addD(a.ref, 1); if (d < ini) ini = d; }
  for (const t of T) if (t.d < ini) ini = t.d;
  DATA_INI = ini;
  const span = (+cur.slice(0, 4) - +ini.slice(0, 4)) * 12 + (+cur.slice(5) - +ini.slice(5, 7)) + 1;
  const n = Math.max(6, Math.min(12, span)), ms = monthsRange(nextK(cur, -(n - 1)), cur);
  if (ms.join() !== MONTHS.join()) { MONTHS.length = 0; MONTHS.push(...ms); }
  INV_HIST.meses = MONTHS; INV_HIST.aportado = MONTHS.map(k => INV_SNAP[k]?.aportado ?? null); INV_HIST.mercado = MONTHS.map(k => INV_SNAP[k]?.mercado ?? null);
  OBL_INI = nextK(cur, -2) + '-01'; OBL_FIM = monthEnd(nextK(cur, 2));
}
function resetUI() {
  const cur = HOJE.slice(0, 7);
  Object.assign(UI.rel, { ini: MONTHS[0], fim: cur, ma: nextK(cur, -1), mb: cur });
  Object.assign(UI.cartoes, { sel: CARDS[0]?.id || null, fat: null, cat: '' });
  Object.assign(UI.orc, { mes: cur, cal: cur, dia: null });
  UI.metas.sel = null; UI.tx.sel.clear();
}
/* Fotografia mensal da carteira, para o histórico de investimentos */
function updateInvSnap() {
  const k = HOJE.slice(0, 7);
  if (!ASSETS.length && !INV_SNAP[k]) return;
  const v = { aportado: r2(sum(ASSETS, invCost)), mercado: r2(invTotal()) };
  if (JSON.stringify(INV_SNAP[k]) !== JSON.stringify(v)) INV_SNAP[k] = v;
}

/* ---------- Carga ---------- */
function fillState(settings, cols) {
  resetState();
  Object.assign(SETTINGS, settings || {});
  for (const [kind, [v, tipo]] of Object.entries(STORE)) {
    const x = cols?.[kind]; if (!x) continue;
    if (tipo === 'lista') v.push(...x); else Object.assign(v, x);
  }
  /* Ativo sem histórico de valores (cadastrado antes de ele existir): o valor atual vira a primeira linha */
  for (const a of ASSETS) if (!a.vals?.length) a.vals = [{ id: a.id + '-v0', d: [a.dt, ...INV_MOVS.filter(m => m.ativo === a.id).map(m => m.d)].sort().at(-1), v: r2(a.qtd * a.cot), cot: a.cot, qtd: a.qtd, net: 0, og: 'inicial' }];
  /* Listas em que o item mais novo fica no topo */
  const desc = (arr, key) => arr.sort((a, b) => key(b).localeCompare(key(a)));
  desc(AUDIT, a => a.d + ' ' + (a.h || '')); desc(IMPORTS, m => m.d + ' ' + (m.h || '')); desc(DOCS, d => d.env || '');
  SEQ = 1 + Math.max(0, ...T.map(t => +(/^t(\d+)$/.exec(t.id) || [0, 0])[1]));
  TRSEQ = 1 + Math.max(0, ...T.map(t => +(/^TR-(\d+)$/.exec(t.tid || '') || [0, 0])[1]));
}
async function loadState() {
  const s = await apiJSON('/state');
  fillState(s.settings, s.collections);
  recalcData(); resetUI();
  SYNC.base = snapshot();
  updateInvSnap(); scheduleSave();
}
async function reload() {
  clearTimeout(SYNC.timer); if (DR) DR.el.close();
  await loadState(); applyTheme(); profileUpd(); render();
}

/* ---------- Salvamento automático ---------- */
function ensureIds() { for (const [kind, [v, tipo]] of Object.entries(STORE)) if (tipo === 'lista') for (const r of v) if (!r.id) r.id = uid(kind.slice(0, 2)); }
function snapshot() {
  ensureIds();
  const cols = {};
  for (const [kind, [v, tipo]] of Object.entries(STORE)) {
    const m = new Map();
    if (tipo === 'lista') for (const r of v) m.set(r.id, JSON.stringify(r)); else for (const [k, x] of Object.entries(v)) m.set(k, JSON.stringify(x));
    cols[kind] = m;
  }
  return { cols, settings: JSON.stringify(SETTINGS) };
}
function diffSnap(a, b) {
  const upserts = {}, deletes = {}; let n = 0;
  for (const [kind, m] of Object.entries(b.cols)) {
    const old = a.cols[kind], mapa = STORE[kind][1] === 'mapa';
    for (const [id, js] of m) if (old.get(id) !== js) { (upserts[kind] = upserts[kind] || []).push(mapa ? { id, value: JSON.parse(js) } : JSON.parse(js)); n++; }
    for (const id of old.keys()) if (!m.has(id)) { (deletes[kind] = deletes[kind] || []).push(id); n++; }
  }
  const body = { upserts, deletes };
  if (a.settings !== b.settings) { body.settings = JSON.parse(b.settings); n++; }
  return { n, body };
}
function scheduleSave(delay = 400) { if (!SYNC.base) return; clearTimeout(SYNC.timer); SYNC.timer = setTimeout(flush, delay); }
async function flush() {
  if (!SYNC.base) return;
  if (SYNC.busy) { SYNC.again = true; return; }
  updateInvSnap();
  const cur = snapshot(), ch = diffSnap(SYNC.base, cur);
  if (!ch.n) { if (SYNC.state !== 'ok') setStatus('ok'); return; }
  SYNC.busy = true; setStatus('saving');
  try {
    await apiJSON('/changes', { method: 'POST', body: JSON.stringify(ch.body) });
    SYNC.base = cur; SYNC.fails = 0; setStatus('ok');
  } catch (e) {
    if (e.status === 422) {
      /* O backend recusou os dados: volta ao último estado salvo para não ficar inconsistente */
      toast('A última alteração não foi salva: ' + e.message);
      SYNC.busy = false; await reload().catch(() => setStatus('off')); return;
    }
    SYNC.fails++; setStatus('off', e.message);
    if (SYNC.fails === 1) toast('Não foi possível salvar agora. As alterações ficam guardadas nesta aba e serão enviadas assim que o servidor responder.');
    clearTimeout(SYNC.timer); SYNC.timer = setTimeout(flush, Math.min(30000, 2000 * SYNC.fails));
  } finally {
    SYNC.busy = false;
    if (SYNC.again) { SYNC.again = false; scheduleSave(50); }
  }
}
/* Espera o salvamento em andamento e envia o que faltar: para usar antes de chamadas que leem os dados no servidor */
async function settle() { for (let i = 0; i < 200 && SYNC.busy; i++) await new Promise(r => setTimeout(r, 50)); await flush(); }
function pending() { return SYNC.base ? diffSnap(SYNC.base, snapshot()).n > 0 : false; }
function setStatus(st, msg = '') {
  SYNC.state = st; const el = $('#live'); if (!el) return;
  const txt = { loading: 'Carregando…', ok: 'Tudo salvo', saving: 'Salvando…', off: 'Sem conexão — tentando de novo' }[st] || st;
  el.className = 'live ' + st; el.title = msg || txt; el.querySelector('span').textContent = txt;
}
/* Ao sair da página, envia o que faltar (o navegador permite um envio pequeno em segundo plano) */
function flushOnExit() {
  if (!SYNC.base || SYNC.busy) return;
  const cur = snapshot(), ch = diffSnap(SYNC.base, cur); if (!ch.n) return;
  const body = JSON.stringify(ch.body); if (body.length > 60000) return;
  const headers = { 'Content-Type': 'application/json' };
  fetch(API + '/changes', { method: 'POST', body, headers, keepalive: true }).then(r => { if (r.ok) SYNC.base = cur; }).catch(() => { });
}

/* ---------- Operações de dados (Configurações) ---------- */
function collect() { const c = {}; for (const [k, [v]] of Object.entries(STORE)) c[k] = v; return { settings: SETTINGS, collections: c }; }
async function loadDemo() {
  demoGenerate();
  const ref = DEMO_HOJE.slice(0, 7), cur = HOJE.slice(0, 7);
  const n = (+cur.slice(0, 4) - +ref.slice(0, 4)) * 12 + (+cur.slice(5) - +ref.slice(5));
  if (n) {
    /* Desloca todas as datas para que o exemplo termine no mês atual */
    const js = JSON.stringify(collect()).replace(/(?<!\d)(\d{4})-(\d{2})(?:-(\d{2}))?(?!\d)/g, (m, y, mo, d) => { const r = addM(`${y}-${mo}-${d || '01'}`, n); return d ? r : r.slice(0, 7); });
    const o = JSON.parse(js); fillState(o.settings, o.collections);
  }
  for (const t of T) if (t.d > HOJE && ['confirmado', 'conciliado', 'pendente'].includes(t.st)) t.st = 'previsto';
  SETTINGS.demoShift = n;
  ensureIds();
  await apiJSON('/state', { method: 'PUT', body: JSON.stringify(collect()) });
  await reload();
}
async function deleteAll() { await api('/state', { method: 'DELETE' }); await reload(); }
async function restoreBackup(file) {
  let o; try { o = JSON.parse(await file.text()); } catch (e) { throw new Error('O arquivo não é um JSON válido.'); }
  if (!o || typeof o !== 'object' || !o.collections) throw new Error('O arquivo não parece um backup deste app (falta a seção "collections").');
  await apiJSON('/state', { method: 'PUT', body: JSON.stringify({ settings: o.settings, collections: o.collections }) });
  await reload();
}
async function downloadBackup() {
  await flush();
  const r = await api('/export'), blob = await r.blob();
  const name = (/filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '') || [0, 'financas-backup.json'])[1];
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- Inicialização ---------- */
async function boot() {
  const r0 = render;
  render = function () { if (!SYNC.base) return; recalcData(); r0(); scheduleSave(); };
  for (const ev of ['click', 'change', 'input', 'submit']) document.addEventListener(ev, () => scheduleSave(), true);
  addEventListener('pagehide', flushOnExit);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushOnExit(); });
  addEventListener('beforeunload', e => { if (SYNC.state === 'off' && pending()) { e.preventDefault(); e.returnValue = ''; } });
  setStatus('loading');
  try {
    try { ME = await apiJSON('/auth/me'); }
    catch (e) { if (e.status === 401) { goLogin(); return; } throw e; }
    contaInit();
    await loadState();
  }
  catch (e) {
    if (e.status === 401) return;
    setStatus('off', e.message);
    $('#main').innerHTML = `<div class="errbox" style="max-width:640px"><b>Não foi possível carregar seus dados.</b><p>${esc(e.message)}</p><p class="note">Inicie o backend (pasta <code>backend</code>) e abra o site pelo endereço dele, normalmente <code>http://localhost:8000</code>. Veja o README para os comandos.</p><button class="btn" onclick="location.reload()">Tentar novamente</button></div>`;
    return;
  }
  setStatus('ok'); applyTheme(); profileUpd(); enter(); render();
}
