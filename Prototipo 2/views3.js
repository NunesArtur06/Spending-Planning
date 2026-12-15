/* Layouts e visualizações inspirados nas telas de referência: gráficos, Dashboard, Contas, Cartões, Metas, Orçamentos, Investimentos, Contas a pagar e visão geral de Relatórios */

/* ================= GRÁFICOS ================= */
let GID = 0;
const rbar = (x, y, w, h, r, top) => { r = Math.min(r, h, w / 2); return top ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z` : `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`; };
const hov = (x, y, w, h, tip, i) => `<rect class="hov" fill="transparent" x="${x}" y="${y}" width="${w}" height="${h}" rx="10" data-tip="${esc(tip)}" data-i="${i}" tabindex="0" aria-label="${esc(tip)}"/>`;
function clickable(el, onClick) {
  el.onclick = onClick ? e => { const r = e.target.closest('[data-i]'); if (r) onClick(+r.dataset.i); } : null;
  el.onkeydown = onClick ? e => { const r = e.target.closest('[data-i]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick(+r.dataset.i); } } : null;
}
/* Barras divergentes: entradas para cima, saídas para baixo */
function dbars(el, { labels, a, b, names = ['Entradas', 'Saídas'], colors = ['var(--p0)', 'var(--lite)'], fmt = mb, onClick, tips }) {
  const W = el.clientWidth, H = el.clientHeight, pl = 48, pt = 8, pb = 24, iw = W - pl, ih = H - pt - pb;
  const m = niceMax(Math.max(1, ...a, ...b)), n = labels.length, gw = iw / n, bw = Math.max(3, Math.min(26, gw * 0.56)), y0 = pt + ih / 2, sc = ih / 2 / m;
  let s = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(names.join(' e '))} por período">`;
  for (let i = -2; i <= 2; i++) { const y = y0 - i * ih / 4; s += `<line x1="${pl}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--rule2)" ${i ? 'stroke-dasharray="3 5"' : ''}/><text x="${pl - 8}" y="${y + 4}" text-anchor="end">${esc(compact(i * m / 2))}</text>`; }
  labels.forEach((l, i) => {
    const x = pl + gw * i + (gw - bw) / 2, ha = a[i] * sc, hb = b[i] * sc;
    s += hov(pl + gw * i + 1, pt, gw - 2, ih, tips ? tips(i) : `${l}\n${names[0]}: ${fmt(a[i])}\n${names[1]}: ${fmt(b[i])}`, i);
    if (ha > 0.5) s += `<path d="${rbar(x, y0 - ha - 1, bw, ha, 6, true)}" fill="${colors[0]}" pointer-events="none"/>`;
    if (hb > 0.5) s += `<path d="${rbar(x, y0 + 1, bw, hb, 6, false)}" fill="${colors[1]}" pointer-events="none"/>`;
  });
  el.innerHTML = s + xlabels(labels, pl, gw, H - 6, iw) + '</svg>'; clickable(el, onClick);
}
/* Barras agrupadas ou empilhadas */
function sbars(el, { labels, series, fmt = mb, stacked = true, onClick, tips }) {
  const W = el.clientWidth, H = el.clientHeight, pl = 48, pt = 8, pb = 24, iw = W - pl, ih = H - pt - pb, n = labels.length, gw = iw / n;
  const tot = labels.map((_, i) => stacked ? sum(series, s => Math.max(0, s.vals[i])) : Math.max(...series.map(s => s.vals[i])));
  const hi = niceMax(Math.max(1, ...tot)), k = stacked ? 1 : series.length, bw = Math.max(3, Math.min(stacked ? 30 : 20, gw * 0.62 / k));
  let s = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(series.map(x => x.name).join(', '))}">${axes(W, H, pl, pt, pb, 0, hi)}`;
  labels.forEach((l, i) => {
    s += hov(pl + gw * i + 1, pt, gw - 2, ih, tips ? tips(i) : `${l}\n` + series.map(se => `${se.name}: ${fmt(se.vals[i])}`).join('\n') + (stacked ? `\nTotal: ${fmt(tot[i])}` : ''), i);
    let y = pt + ih; const x0 = pl + gw * i + (gw - bw * k - (k - 1) * 3) / 2;
    series.forEach((se, j) => {
      const h = ih * Math.max(0, se.vals[i]) / hi; if (h < 0.5) return;
      if (stacked) { s += `<rect x="${x0}" y="${y - h + 1.5}" width="${bw}" height="${Math.max(1, h - 1.5)}" rx="${Math.min(5, bw / 3)}" fill="${se.color}" pointer-events="none"/>`; y -= h; }
      else s += `<path d="${rbar(x0 + j * (bw + 3), pt + ih - h, bw, h, 5, true)}" fill="${se.color}" pointer-events="none"/>`;
    });
  });
  el.innerHTML = s + xlabels(labels, pl, gw, H - 6, iw) + '</svg>'; clickable(el, onClick);
}
/* Linhas: suaves, com área sob a primeira série, ou em degraus */
function lines(el, { labels, series, fmt = mb, zero = true, smooth = true, area = true, step = false }) {
  const W = el.clientWidth, H = el.clientHeight, pl = 52, pt = 10, pb = 24, iw = W - pl - 8, ih = H - pt - pb;
  const all = series.flatMap(s => s.vals).filter(v => v != null); let lo = zero ? Math.min(0, ...all) : Math.min(...all), hi = Math.max(...all);
  if (!zero) { const pad0 = (hi - lo) * 0.15 || 1; lo = Math.max(0, lo - pad0); }
  hi = lo + niceMax(hi - lo || 1); const n = labels.length, gw = iw / n, id = 'g' + (++GID);
  const X = i => pl + gw * i + gw / 2, Y = v => pt + ih - ih * (v - lo) / (hi - lo);
  const path = pts => { if (step) return pts.map((p, i) => i ? `H${p[0]}V${p[1]}` : `M${p[0]},${p[1]}`).join(''); if (!smooth || pts.length < 3) return 'M' + pts.map(p => p.join(',')).join('L');
    let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; d += `C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`; } return d; };
  let s = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(series.map(x => x.name).join(', '))}"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${series[0].color}" stop-opacity=".22"/><stop offset="1" stop-color="${series[0].color}" stop-opacity="0"/></linearGradient></defs>${axes(W, H, pl, pt, pb, lo, hi)}`;
  if (lo < 0) s += `<line x1="${pl}" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--mut)"/>`;
  labels.forEach((l, i) => { const tip = `${l}\n` + series.filter(se => se.vals[i] != null).map(se => `${se.name}: ${fmt(se.vals[i])}`).join('\n'); s += hov(pl + gw * i + 1, pt, gw - 2, ih, tip, i); });
  series.forEach((se, j) => {
    const pts = se.vals.map((v, i) => v == null ? null : [X(i), Y(v)]).filter(Boolean); if (!pts.length) return; const d = path(pts);
    if (j === 0 && area && !se.dash) s += `<path d="${d}V${pt + ih}H${pts[0][0]}Z" fill="url(#${id})" pointer-events="none"/>`;
    s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${j ? 2 : 2.6}" ${se.dash ? 'stroke-dasharray="6 5"' : ''} stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`;
    const last = pts.at(-1); if (!se.dash) s += `<circle cx="${last[0]}" cy="${last[1]}" r="4.5" fill="var(--solid)" stroke="${se.color}" stroke-width="2.4" pointer-events="none"/>`;
  });
  el.innerHTML = s + xlabels(labels, pl, gw, H - 6, iw) + '</svg>';
}
/* Rosca com arcos separados */
function donut(el, { items, fmt = mb, onClick, center = '', label = 'Total' }) {
  const W = el.clientWidth, H = el.clientHeight, R = Math.min(W, H) / 2 - 6, sw0 = Math.max(14, R * 0.24), r = R - sw0 / 2, C = 2 * Math.PI * r, tot = sum(items, x => x.v) || 1, gap = items.length > 1 ? 3 : 0;
  let off = 0, s = `<svg width="${W}" height="${H}" role="img" aria-label="Distribuição por categoria"><circle cx="${W / 2}" cy="${H / 2}" r="${r}" fill="none" stroke="var(--soft)" stroke-width="${sw0}"/>`;
  items.forEach((it, i) => { const len = C * it.v / tot, tip = `${it.label}\n${fmt(it.v)} · ${pct(it.v / tot)}`;
    s += `<circle class="seg" cx="${W / 2}" cy="${H / 2}" r="${r}" fill="none" stroke="${it.color}" stroke-width="${sw0}" stroke-dasharray="${Math.max(0.5, len - gap)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 ${W / 2} ${H / 2})" data-tip="${esc(tip)}" data-i="${i}" tabindex="0" aria-label="${esc(tip)}"/>`; off += len; });
  s += `<text x="${W / 2}" y="${H / 2 - 6}" text-anchor="middle" style="font-size:12px">${esc(label)}</text><text x="${W / 2}" y="${H / 2 + 18}" text-anchor="middle" style="font-size:${Math.max(15, Math.min(22, R / 4))}px;font-weight:700;fill:var(--ink)">${esc(center || fmt(tot))}</text></svg>`;
  el.innerHTML = s; clickable(el, onClick);
}
/* Anéis concêntricos: um anel por item, proporcional ao total */
function rings(el, { items, fmt = mb, onClick, total }) {
  const W = el.clientWidth, H = el.clientHeight, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 8, st = Math.max(10, R / (items.length * 1.9)), tot = total || sum(items, x => x.v) || 1;
  let s = `<svg width="${W}" height="${H}" role="img" aria-label="Distribuição em anéis">`;
  items.forEach((it, i) => { const r = R - st / 2 - i * st * 1.45, C = 2 * Math.PI * r, tip = `${it.label}\n${fmt(it.v)} · ${pct(it.v / tot)}`;
    s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--soft)" stroke-width="${st}"/><circle class="seg" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${it.color}" stroke-width="${st}" stroke-linecap="round" stroke-dasharray="${Math.max(0.1, C * it.v / tot)} ${C}" transform="rotate(-90 ${cx} ${cy})" data-tip="${esc(tip)}" data-i="${i}" tabindex="0" aria-label="${esc(tip)}"/>`; });
  el.innerHTML = s + '</svg>'; clickable(el, onClick);
}
/* Semicírculo segmentado */
function gauge(el, { items, fmt = mb, center = '', label = 'Total' }) {
  const W = el.clientWidth, H = el.clientHeight, R = Math.min(W / 2, H - 8) - 4, st = Math.max(16, R * 0.26), r = R - st / 2, cx = W / 2, cy = H - 4, tot = sum(items, x => x.v) || 1;
  let off = 0, s = `<svg width="${W}" height="${H}" role="img" aria-label="Distribuição em semicírculo">`;
  items.forEach((it, i) => { const len = 100 * it.v / tot, tip = `${it.label}\n${fmt(it.v)} · ${pct(it.v / tot)}`;
    s += `<path class="seg" d="M${cx - r},${cy}A${r},${r} 0 0 1 ${cx + r},${cy}" pathLength="100" fill="none" stroke="${it.color}" stroke-width="${st}" stroke-dasharray="${Math.max(0.2, len - (items.length > 1 ? 1.2 : 0))} 200" stroke-dashoffset="${-off}" data-tip="${esc(tip)}" data-i="${i}" tabindex="0" aria-label="${esc(tip)}"/>`; off += len; });
  s += `<text x="${cx}" y="${cy - r * 0.42}" text-anchor="middle" style="font-size:12px">${esc(label)}</text><text x="${cx}" y="${cy - r * 0.12}" text-anchor="middle" style="font-size:${Math.max(16, Math.min(24, r / 4))}px;font-weight:700;fill:var(--ink)">${esc(center || fmt(tot))}</text></svg>`;
  el.innerHTML = s;
}
/* Minigráficos para os cartões de indicador */
function sparkA(vals, color = 'var(--ink)') {
  const v = vals.filter(x => x != null); if (v.length < 2) return ''; const lo = Math.min(...v), hi = Math.max(...v), W = 120, H = 34, id = 'sa' + (++GID);
  const pts = vals.map((x, i) => [i / (vals.length - 1) * W, H - 3 - (hi === lo ? 0.5 : (x - lo) / (hi - lo)) * (H - 8)]);
  let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; d += `C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`; }
  return `<svg class="sp" width="100%" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".25"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${d}V${H}H0Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function minib(vals, color = 'currentColor') {
  const hi = Math.max(...vals.map(Math.abs), 1), n = vals.length, W = n * 10;
  return `<svg class="mb" width="${W}" height="30" viewBox="0 0 ${W} 30" aria-hidden="true">${vals.map((v, i) => { const h = Math.max(2, Math.abs(v) / hi * 28); return `<rect x="${i * 10 + 1}" y="${30 - h}" width="7" height="${h}" rx="2" fill="${color}" opacity="${i === n - 1 ? 1 : 0.32}"/>`; }).join('')}</svg>`;
}
/* Peças de interface reutilizadas */
const dp = (cur, prev, inv = false) => { if (prev == null || !isFinite(prev) || !prev) return ''; const d = cur - prev, g = inv ? d <= 0 : d >= 0; return `<span class="pill ${Math.abs(d) < 0.005 ? '' : g ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${pct(Math.abs(d / prev), 1)}</span>`; };
const kc = (icon, l, v, pill, sub, extra = '') => `<div class="kpi kc"><div class="kt"><span class="kico">${ic(icon, 18)}</span>${pill || ''}</div><span class="v">${v}</span><span class="l">${l}</span>${sub ? `<span class="d">${sub}</span>` : ''}${extra}</div>`;
const scale = p => `<div class="scale">${bar(p)}<span>0%</span><span>50%</span><span>100%</span></div>`;
const qa = (act, icon, l, extra = '') => `<button class="qab" data-act="${act}" ${extra}><span class="qi">${ic(icon, 18)}</span><span>${l}</span></button>`;
const dayLabel = d => d === HOJE ? 'Hoje' : d === addD(HOJE, -1) ? 'Ontem' : fd(d);

/* ================= DASHBOARD ================= */
function vDashAntigo() {
  const u = UI.dash, P = period(u.per, u.cf, u.ct), ids = u.contas || contasDisp();
  const R = receitas(P.f, P.to), D = despesas(P.f, P.to), Rp = P.cmp ? receitas(P.pf, P.pt) : null, Dp = P.cmp ? despesas(P.pf, P.pt) : null;
  const res = R - D, resp = P.cmp ? Rp - Dp : null, tx = R ? res / R : NaN, txp = P.cmp && Rp ? resp / Rp : null;
  const nw = netWorthAt(P.to), nwp = P.cmp ? netWorthAt(P.pt) : null;
  const disp = saldoTotal(P.to, ids), dispp = P.cmp ? saldoTotal(P.pt, ids) : null;
  const inv = P.to >= HOJE ? invTotal() : invAt(P.to), invp = P.cmp ? invAt(P.pt) : null;
  const h = health();
  const mR = MONTHS.map(k => receitas(k + '-01', monthEnd(k))), mD = MONTHS.map(k => despesas(k + '-01', monthEnd(k)));
  const cmpTxt = P.cmp ? `Comparado a ${P.plabel}${P.parcial ? ' (dados parciais: histórico desde 1 jul 2026)' : ''}` : 'Sem período anterior equivalente com dados para comparar';
  const vs = (c, p, inv0) => p == null ? 'sem dados para comparar' : `<b class="${(inv0 ? c <= p : c >= p) ? 'up' : 'down'}">${c - p >= 0 ? '+' : '−'}${mb(Math.abs(c - p))}</b> vs. período anterior`;
  const cf = cashflow(P.f, P.to, P.bucket);
  CH.set('cf', el => dbars(el, {
    labels: cf.ks.map(x => bucketLabel(x, P.bucket)), a: cf.ent, b: cf.sai,
    tips: i => { const [a, b] = bucketRange(cf.ks[i], P.bucket, P.f, P.to); const top = T.filter(t => ACTIVE(t) && t.conta && t.d >= a && t.d <= b && !OWN.includes(t.tipo)).sort((x, y) => Math.abs(tv(y)) - Math.abs(tv(x))).slice(0, 3); return `${bucketLabel(cf.ks[i], P.bucket)}\nEntradas: ${mb(cf.ent[i])}\nSaídas: ${mb(cf.sai[i])}${top.length ? '\n— ' + top.map(t => `${t.desc}: ${money(t.v, t.m)}`).join('\n— ') : ''}\nClique para ver as transações`; },
    onClick: i => { const [a, b] = bucketRange(cf.ks[i], P.bucket, P.f, P.to); goTx({ de: a, ate: b }); },
  }));
  const mode = u.cat, rows = {};
  for (const t of txIn(P.f, P.to, mode === 'despesa' ? isDesp : t => t.tipo === 'receita')) rows[t.cat] = (rows[t.cat] || 0) + (mode === 'despesa' ? -tv(t) : tv(t));
  const cats = Object.entries(rows).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]), ctot = sum(cats, x => x[1]);
  CH.set('catd', el => donut(el, { items: cats.map(([c, v]) => ({ label: catOf(c).nome, v, color: `var(--p${catOf(c).c})` })), label: mode === 'despesa' ? 'Total de despesas' : 'Total de receitas', onClick: i => goTx({ cat: cats[i][0], de: P.f, ate: P.to }) }));
  const obl = obligations().filter(o => ['vencida', 'a vencer', 'parcialmente paga'].includes(o.st)).slice(0, 5);
  const bi = budgetInfo(HOJE.slice(0, 7)), orcs = bi ? bi.rows.filter(r => r.p >= bi.b.alertas[0] / 100).sort((a, b) => b.p - a.p) : [];
  const goals = GOALS.filter(g => !g.arq).map(g => [g, goalInfo(g)]);
  const recent = T.filter(t => t.d <= HOJE).sort((a, b) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id)).slice(0, 7);
  const ctot2 = nw.contas + nw.inv, nIds = ids.length, nAll = contasDisp().length;
  const topAcc = ids.map(accOf).filter(Boolean).sort((a, b) => conv(saldo(b.id), b.m) - conv(saldo(a.id), a.m)).slice(0, 3);
  const acts = AUDIT.slice(0, 6); let lastDay = '';
  return `
  <div class="ph"><div><h1>Dashboard</h1><p>${esc(P.label)} · ${esc(cmpTxt)}</p></div>${periodCtl(u, 'dper', 'dcust')}</div>
  <div class="bento">
    <section class="nwc c4">
      <div class="row sp"><span class="lg2">${ic('dash', 18)}</span><button class="btn sm ghost" data-act="newImp">${ic('up', 16)} Importar extrato</button></div>
      <span class="l">Patrimônio financeiro líquido em ${fd(P.to)}</span>
      <span class="big">${mb(nw.total)}</span>
      <span class="dl">${nwp ? delta(nw.total, nwp.total) + ` em relação a ${fd(P.pt)}` : 'Sem dados do período anterior para comparar'}</span>
      <div class="comp">
        <div class="r"><span>Saldo em contas</span><b>${mb(nw.contas)}</b>${bar(nw.contas / ctot2, 'x')}</div>
        <div class="r"><span>Investimentos a mercado</span><b>${mb(nw.inv)}</b>${bar(nw.inv / ctot2, 'x')}</div>
        <div class="r"><span>Faturas e parcelas a pagar</span><b>− ${mb(nw.div)}</b>${bar(nw.div / ctot2, 'x')}</div>
      </div>
      <details><summary>Como o patrimônio é calculado</summary><p style="margin:6px 0 0">Soma o saldo de todas as contas ativas e o valor de mercado das posições, e subtrai faturas em aberto e parcelas futuras de cartões. Metas e carteiras não somam valor: só indicam a finalidade de um dinheiro já contado. Valores em dólar convertidos a ${num(FX.USD)} BRL/USD (${esc(FXINFO.fonte)}, ${fd(FXINFO.data)}).</p></details>
    </section>
    <div class="kpis k2 c8">
      ${kc('up', 'Receitas do período', mb(R), dp(R, Rp), vs(R, Rp), sparkA(mR))}
      ${kc('swap', 'Despesas do período', mb(D), dp(D, Dp, true), vs(D, Dp, true), sparkA(mD))}
      ${kc('rel', 'Resultado do período', `<span class="${res >= 0 ? '' : 'down'}">${mb(res)}</span>`, dp(res, resp), vs(res, resp), sparkA(mR.map((r, i) => r - mD[i])))}
      ${kc('metas', 'Taxa de poupança', pct(tx), txp == null ? '' : `<span class="pill ${tx >= txp ? 'up' : 'down'}">${tx >= txp ? '▲' : '▼'} ${num(Math.abs(tx - txp) * 100, 1)} p.p.</span>`, txp == null ? 'sem dados para comparar' : `${num(txp * 100, 1)}% no período anterior`, sparkA(mR.map((r, i) => r ? (r - mD[i]) / r : 0)))}
    </div>
    <section class="panel c8">
      <header><div><h2>Fluxo de caixa consolidado</h2><span class="note">Saldo final das contas</span><div class="big2">${mb(cf.fim)}</div></div><div class="legend" style="margin:0"><span>${'<span class="sw" style="background:var(--p0)"></span>'}Entradas</span><span><span class="sw" style="background:var(--lite)"></span>Saídas</span></div></header>
      ${cf.ks.length ? chart('cf', CH.get('cf'), 300) : empty('Sem movimentações no período')}
      <div class="aux"><div>Saldo inicial<b>${mb(cf.ini)}</b></div><div>Entradas<b class="up">${mb(sum(cf.ent))}</b></div><div>Saídas<b class="down">${mb(sum(cf.sai))}</b></div><div>Saldo final<b>${mb(cf.fim)}</b></div></div>
      <p class="note" style="margin:10px 0 0">Movimentação das contas por ${P.bucket}. ${mb(cf.trf)} em transferências e aportes entre contas próprias ficaram fora de entradas e saídas. Compras no crédito entram quando a fatura é paga.</p>
    </section>
    <section class="panel c4">
      <header><h2>Estatística</h2>${seg('dcat', mode, [['receita', 'Receitas'], ['despesa', 'Despesas']])}</header>
      ${cats.length ? `${chart('catd', CH.get('catd'), 200)}
      <div class="list gap">${cats.slice(0, 6).map(([c, v]) => `<button class="li cl" data-act="goCat" data-c="${c}"><span class="pc" style="--c:var(--p${catOf(c).c})">${pct(v / ctot, 0)}</span><span class="t">${esc(catOf(c).nome)}</span><span class="n">${mb(v)}</span></button>`).join('')}</div>` : empty('Nada registrado no período', 'Ajuste o período ou adicione transações.')}
    </section>
    <div class="col c4">
      <section class="panel"><header><h2>Ações rápidas</h2></header><div class="qa">
        ${qa('newImp', 'up', 'Importar extrato', 'data-pri="1"')}${qa('newTx', 'plus', 'Nova transação')}${qa('newTrf', 'swap', 'Transferir')}${qa('newBill', 'pagar', 'Conta a pagar')}${qa('newGoal', 'metas', 'Criar meta')}${qa('nav', 'rel', 'Relatórios', 'data-v="relatorios"')}</div></section>
      <button class="panel score" data-act="health"><header><h2>Saúde financeira</h2><span class="btn link sm">Ver critérios</span></header>
        <span class="note">4 critérios, ${esc(h.base)}</span><span class="row sp" style="align-items:baseline"><b class="big3">${esc(h.label)}</b><b class="big3">${h.score}<small>/100</small></b></span>${bar(h.score / 100, h.score >= 75 ? 'x' : h.score >= 50 ? 'warn' : 'err')}</button>
    </div>
    <section class="panel c4"><header><h2>Saldos</h2><button class="btn link sm" data-act="dashContas">${nIds === nAll ? 'Todas as contas' : `${nIds} de ${nAll} contas`} · alterar</button></header>
      <span class="note">Saldo disponível</span><div class="row" style="gap:10px"><span class="big2">${mb(disp)}</span>${dp(disp, dispp)}</div>
      <div class="accl">${topAcc.map(a => `<button class="acc" data-act="accOpen" data-id="${a.id}"><span class="aico">${ic('contas', 18)}</span><span><span class="t">${esc(a.nome)}</span><span class="s">${esc(a.inst)}${a.ident ? ' · ' + esc(a.ident) : ''}</span></span><b class="n">${money(saldo(a.id), a.m)}</b></button>`).join('')}</div>
      <div class="li" style="border:0;padding-bottom:0"><span><span class="t">Investimentos a mercado</span><br><span class="s">${invp == null ? 'sem dados para comparar' : 'variação no período'}</span></span><span class="n"><b>${mb(inv)}</b><br>${dp(inv, invp)}</span></div>
    </section>
    <section class="panel c4"><header><h2>Metas</h2><button class="btn link sm" data-act="newGoal">+ Nova meta</button></header>
      <span class="note">Total reservado</span><div class="big2">${mb(sum(goals, x => x[1].res))}</div>
      <div class="gl">${goals.map(([g, i]) => `<button class="gi" data-act="goalPick" data-id="${g.id}"><span class="row sp"><span class="t">${esc(g.nome)}</span>${badge(i.st)}</span>${bar(i.p, i.st === 'em risco' ? 'warn' : i.st === 'atrasada' ? 'err' : 'x')}<span class="row sp s"><span>${mb(i.res)} · ${pct(i.p, 0)}</span><span>alvo ${mb(g.alvo)}</span></span></button>`).join('')}</div>
    </section>
    <section class="panel c8"><header><h2>Transações recentes</h2><button class="btn link sm" data-act="nav" data-v="transacoes">Ver todas</button></header>
      <div class="tbl"><table class="stack"><thead><tr><th>Transação</th><th>Conta ou cartão</th><th>Data</th><th class="n">Valor</th><th>Status</th></tr></thead><tbody>
      ${recent.map(t => `<tr class="click" data-act="txOpen" data-id="${t.id}"><td><span class="txn"><span class="tico" style="--c:var(--p${catOf(t.cat).c})">${esc(catOf(t.cat).nome.slice(0, 1))}</span><span><b>${esc(t.desc)}</b><span class="sub">${esc(catOf(t.cat).nome)}</span></span></span></td><td>${esc(srcName(t))}</td><td>${fdm(t.d)}</td><td class="n ${t.v > 0 ? 'up' : ''}">${t.v > 0 ? '+' : ''}${money(t.v, t.m)}</td><td>${badge(t.st)}</td></tr>`).join('')}</tbody></table></div>
    </section>
    <section class="panel c4"><header><h2>Atividades recentes</h2><button class="btn link sm" data-act="cfgTab" data-v="seg">Registro completo</button></header>
      <div class="tl">${acts.map(a => { const hd = a.d !== lastDay ? `<span class="tld">${dayLabel(a.d)}</span>` : ''; lastDay = a.d; return `${hd}<div class="tli"><span class="tldot">${ic('bell', 14)}</span><span><span class="t">${esc(a.a)}</span><span class="s">${esc(a.r)}</span><span class="s">${a.h}</span></span></div>`; }).join('')}</div>
    </section>
    <section class="panel c6"><header><h2>Contas a vencer</h2><button class="btn link sm" data-act="nav" data-v="pagar">Ver todas</button></header>
      ${obl.length ? `<div class="list">${obl.map(o => `<button class="li" data-act="nav" data-v="pagar"><span><span class="t">${esc(o.nome)}</span><br><span class="s">${fd(o.venc)} · ${esc(accOf(o.conta)?.nome || '')}</span></span><span class="n">${mb(o.rest)}<br>${badge(o.st)}</span></button>`).join('')}</div>` : empty('Nenhum vencimento próximo')}
    </section>
    <section class="panel c6"><header><h2>Orçamentos de ${MESL[+HOJE.slice(5, 7) - 1]} em alerta</h2><button class="btn link sm" data-act="nav" data-v="orcamentos">Abrir</button></header>
      ${orcs.length ? orcs.map(r => `<div style="margin-bottom:12px"><div class="row sp" style="font-size:13.5px;margin-bottom:6px"><span>${sw(catOf(r.c).c)}${esc(catOf(r.c).nome)}</span><span class="n">${mb(r.g)} de ${mb(r.plan)} · <b class="${r.st === 'excedido' ? 'down' : 'warnc'}">${pct(r.p, 0)}</b></span></div>${bar(r.p)}</div>`).join('') : empty('Todas as categorias dentro do limite')}
    </section>
  </div>`;
}
ACT.goalPick = d => { UI.metas.sel = d.id; go('metas'); };

/* Dashboard em três colunas: cartão, saúde financeira e metas | indicadores, fluxo de caixa e transações | estatística e composição das despesas */
const GICON = { reserva: 'shield', viagem: 'plane', aquisicao: 'home', educacao: 'book' };
const DOTS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>';
const fsbar = (p, cls = '') => `<div class="fsbar ${cls}"><i style="width:calc(${Math.max(0, Math.min(100, p * 100))}% - 3px)"></i><i></i></div>`;
function catTotals(f, to, mode) { const rows = {}; for (const t of txIn(f, to, mode === 'despesa' ? isDesp : t => t.tipo === 'receita')) rows[t.cat] = (rows[t.cat] || 0) + (mode === 'despesa' ? -tv(t) : tv(t)); return Object.entries(rows).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]); }
const EB_OPTS = [['semana', 'Semana'], ['mes', 'Mês'], ['trimestre', 'Trimestre'], ['ano', 'Ano']];
ACT.debper = (d, el) => { UI.dash.eb = el.value; render(); };
ACT.goTipo = d => { const u = UI.dash, P = period(u.per, u.cf, u.ct); goTx({ tipo: d.t, de: P.f, ate: P.to }); };
ACT.goCatP = d => { const P = period(d.p || UI.dash.per, UI.dash.cf, UI.dash.ct); goTx({ cat: d.c, de: P.f, ate: P.to }); };
ACT.nwInfo = () => {
  const u = UI.dash, P = period(u.per, u.cf, u.ct), nw = netWorthAt(P.to);
  modal({ title: 'Patrimônio financeiro líquido', cancel: 'Fechar', body: `<dl class="kv"><dt>Saldo em contas</dt><dd>${mb(nw.contas)}</dd><dt>Investimentos a mercado</dt><dd>${mb(nw.inv)}</dd><dt>Faturas e parcelas a pagar</dt><dd>− ${mb(nw.div)}</dd><dt>Total em ${fd(P.to)}</dt><dd>${mb(nw.total)}</dd></dl>
    <p class="note">Soma o saldo de todas as contas ativas e o valor de mercado das posições, e subtrai faturas em aberto e parcelas futuras de cartões. Metas e carteiras não somam valor: só indicam a finalidade de um dinheiro já contado. Valores em dólar convertidos a ${num(FX.USD)} BRL/USD (${esc(FXINFO.fonte)}, ${fd(FXINFO.data)}).</p>` });
};
function vDash() {
  const u = UI.dash, P = period(u.per, u.cf, u.ct);
  const R = receitas(P.f, P.to), D = despesas(P.f, P.to), Rp = P.cmp ? receitas(P.pf, P.pt) : null, Dp = P.cmp ? despesas(P.pf, P.pt) : null;
  const nw = netWorthAt(P.to), nwp = P.cmp ? netWorthAt(P.pt) : null, nwVar = nwp && nwp.total ? (nw.total - nwp.total) / Math.abs(nwp.total) : null;
  const inv = P.to >= HOJE ? invTotal() : invAt(P.to), invp = P.cmp ? invAt(P.pt) : null;
  const h = health();
  const cmpTxt = P.cmp ? `Comparado a ${P.plabel}${P.parcial ? ' (dados parciais: histórico desde 1 jul 2026)' : ''}` : 'Sem período anterior equivalente com dados para comparar';
  const cf = cashflow(P.f, P.to, P.bucket);
  CH.set('cf', el => dbars(el, {
    labels: cf.ks.map(x => bucketLabel(x, P.bucket)), a: cf.ent, b: cf.sai,
    tips: i => { const [a, b] = bucketRange(cf.ks[i], P.bucket, P.f, P.to); const top = T.filter(t => ACTIVE(t) && t.conta && t.d >= a && t.d <= b && !OWN.includes(t.tipo)).sort((x, y) => Math.abs(tv(y)) - Math.abs(tv(x))).slice(0, 3); return `${bucketLabel(cf.ks[i], P.bucket)}\nEntradas: ${mb(cf.ent[i])}\nSaídas: ${mb(cf.sai[i])}${top.length ? '\n— ' + top.map(t => `${t.desc}: ${money(t.v, t.m)}`).join('\n— ') : ''}\nClique para ver as transações`; },
    onClick: i => { const [a, b] = bucketRange(cf.ks[i], P.bucket, P.f, P.to); goTx({ de: a, ate: b }); },
  }));
  const mode = u.cat, cats = catTotals(P.f, P.to, mode), ctot = sum(cats, x => x[1]);
  CH.set('catd', el => donut(el, { items: cats.map(([c, v]) => ({ label: catOf(c).nome, v, color: `var(--p${catOf(c).c})` })), label: mode === 'despesa' ? 'Total de despesas' : 'Total de receitas', onClick: i => goTx({ cat: cats[i][0], de: P.f, ate: P.to }) }));
  const ebk = u.eb || 'mes', EP = period(ebk), ecats = catTotals(EP.f, EP.to, 'despesa'), ED = despesas(EP.f, EP.to), EDp = EP.cmp ? despesas(EP.pf, EP.pt) : null, top = ecats.slice(0, 3);
  CH.set('ebr', el => rings(el, { items: top.map(([c, v]) => ({ label: catOf(c).nome, v, color: `var(--p${catOf(c).c})` })), total: ED, onClick: i => goTx({ cat: top[i][0], de: EP.f, ate: EP.to }) }));
  const goals = GOALS.filter(g => !g.arq).map(g => [g, goalInfo(g)]);
  const recent = T.filter(t => t.d <= HOJE).sort((a, b) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id)).slice(0, 5);
  const dk = (attrs, icon, pill, v, l) => `<button class="dk" ${attrs}><span class="top"><span class="kico">${ic(icon, 18)}</span><span class="more">${DOTS}</span></span>${pill || '<span class="pill">sem comparação</span>'}<span class="v">${v}</span><span class="l">${l}</span></button>`;
  return `
  <div class="ph"><div><h1>Dashboard</h1><p>${esc(P.label)} · ${esc(cmpTxt)}</p></div>${periodCtl(u, 'dper', 'dcust')}</div>
  <div class="dgrid">
    <div class="col dleft">
      <button class="pcard" data-act="nwInfo" aria-label="Patrimônio líquido de ${esc(mb(nw.total))}. Ver composição">
        <span class="hd"><span class="lg3"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4.5 3.5h15v4.2h-4.6v4.4h-4.4v4.4H6.6v4h-2.1z" fill="currentColor"/></svg></span>${ic('nfc', 24)}</span>
        <span class="nm">${esc(SETTINGS.nome)}</span>
        <span class="ft"><span><span class="l">Patrimônio líquido</span><span class="v">${mb(nw.total)}</span></span>
          <span class="mini"><span>Var.<b>${nwVar == null ? '—' : (nwVar >= 0 ? '+' : '−') + pct(Math.abs(nwVar))}</b></span><span>Ref.<b>${fdm(P.to)}</b></span></span></span>
      </button>
      <button class="panel fs" data-act="health" aria-label="Saúde financeira ${esc(h.label)}, ${h.score} de 100. Ver critérios"><header><h2>Saúde financeira</h2><span class="more">${DOTS}</span></header>
        <span class="note">Qualidade financeira</span>
        <span class="row sp" style="align-items:baseline"><b class="fsl">${esc(h.label)}</b><span class="fsp">${h.score}<small>/100</small></span></span>
        ${fsbar(h.score / 100)}</button>
      <section class="panel"><header><h2>Metas</h2><button class="btn link sm" data-act="newGoal">+ Nova meta</button></header>
        <span class="note">Total reservado</span><div class="big2">${mb(sum(goals, x => x[1].res))}</div>
        <div class="gpl">${goals.slice(0, 3).map(([g, i]) => `<button class="gp" data-act="goalPick" data-id="${g.id}"><span class="hd"><span class="kico">${ic(GICON[g.cat] || 'metas', 18)}</span><span class="t">${esc(g.nome)}</span><span class="more">${DOTS}</span></span>${fsbar(i.p, 'sm')}<span class="ft"><span><b>${mb(i.res)}</b> ${pct(i.p, 0)}</span><span>Alvo: <b>${mb(g.alvo)}</b></span></span></button>`).join('')}</div>
        ${goals.length > 3 ? `<button class="btn link sm" data-act="nav" data-v="metas" style="margin-top:10px">Ver todas as ${goals.length} metas</button>` : ''}
      </section>
    </div>
    <div class="col dmid">
      <div class="dk3">
        ${dk('data-act="goTipo" data-t="receita"', 'up', dp(R, Rp), mb(R), 'Receitas do período')}
        ${dk('data-act="goTipo" data-t="despesa"', 'swap', dp(D, Dp, true), mb(D), 'Despesas do período')}
        ${dk('data-act="nav" data-v="investimentos"', 'inv', dp(inv, invp), mb(inv), 'Investimentos a mercado')}
      </div>
      <section class="panel"><header><h2>Fluxo de caixa</h2><div class="legend" style="margin:0"><span><span class="sw" style="background:var(--p0)"></span>Entradas</span><span><span class="sw" style="background:var(--lite)"></span>Saídas</span></div></header>
        <span class="note">Saldo final das contas</span><div class="big2" style="margin-bottom:10px">${mb(cf.fim)}</div>
        ${cf.ks.length ? chart('cf', CH.get('cf'), 250) : empty('Sem movimentações no período')}
      </section>
      <section class="panel"><header><h2>Transações recentes</h2><button class="btn link sm" data-act="nav" data-v="transacoes">Ver todas</button></header>
        <div class="tbl"><table class="stack"><thead><tr><th>Transação</th><th>Data</th><th class="n">Valor</th><th>Conta ou cartão</th><th>Status</th></tr></thead><tbody>
        ${recent.map(t => `<tr class="click" data-act="txOpen" data-id="${t.id}"><td><b>${esc(t.desc)}</b><span class="sub">${esc(catOf(t.cat).nome)}</span></td><td>${fd(t.d)}</td><td class="n ${t.v > 0 ? 'up' : ''}">${t.v > 0 ? '+' : ''}${money(t.v, t.m)}</td><td class="mut">${esc(srcName(t))}</td><td>${badge(t.st)}</td></tr>`).join('')}</tbody></table></div>
      </section>
    </div>
    <div class="col dright">
      <section class="panel"><header><h2>Estatística</h2><span class="note">${esc(P.label)}</span></header>
        <div class="utabs" role="group" aria-label="Tipo">${[['receita', 'Receitas', R], ['despesa', 'Despesas', D]].map(([v, l, x]) => `<button type="button" data-act="dcat" data-v="${v}" aria-pressed="${mode === v}">${l}<small>${mb(x)}</small></button>`).join('')}</div>
        ${cats.length ? `${chart('catd', CH.get('catd'), 210)}<div class="list gap">${cats.slice(0, 5).map(([c, v]) => `<button class="li cl" data-act="goCatP" data-c="${c}"><span class="pc" style="--c:var(--p${catOf(c).c})">${pct(v / ctot, 0)}</span><span class="t">${esc(catOf(c).nome)}</span><span class="n">${mb(v)}</span></button>`).join('')}</div>` : empty('Nada registrado no período', 'Ajuste o período ou adicione transações.')}
      </section>
      <section class="panel"><header><h2>Composição das despesas</h2><select class="psel" data-chg="debper" aria-label="Período da composição das despesas">${EB_OPTS.map(([v, l]) => `<option value="${v}" ${v === ebk ? 'selected' : ''}>${l}</option>`).join('')}</select></header>
        ${top.length ? `${chart('ebr', CH.get('ebr'), 220)}
        <span class="note" style="display:block;margin-top:14px">Despesa total · ${esc(EP.label)}</span><div class="row" style="gap:10px"><span class="big2">${mb(ED)}</span>${dp(ED, EDp, true)}</div>
        <div class="ebl">${top.map(([c, v]) => `<button data-act="goCatP" data-c="${c}" data-p="${ebk}"><span class="sw" style="background:var(--p${catOf(c).c})"></span><span><span class="t">${esc(catOf(c).nome)}</span><span class="s">${mb(v)}</span></span><span class="pc" style="--c:var(--p${catOf(c).c})">${pct(v / ED, 0)}</span></button>`).join('')}</div>` : empty('Sem despesas no período')}
      </section>
    </div>
  </div>`;
}

/* ================= CONTAS E CARTEIRAS ================= */
function vContas() {
  const u = UI.contas;
  const list = ACCOUNTS.filter(a => (!u.inst || a.inst === u.inst) && (!u.tipo || a.tipo === u.tipo) && (!u.m || a.m === u.m) && (!u.st || a.st === u.st));
  const ativos = ACCOUNTS.filter(a => a.st !== 'arquivada'), tot = saldoTotal(), k = HOJE.slice(0, 7);
  const end = m => monthEnd(m) > HOJE ? HOJE : monthEnd(m);
  const flow = id => { let e = 0, s = 0; for (const t of txIn(k + '-01', HOJE, t => t.conta === id)) t.v > 0 ? e += t.v : s -= t.v; return [e, s]; };
  const ser = MONTHS.map(m => saldoTotal(end(m)));
  const ent = MONTHS.map(m => sum(txIn(m + '-01', end(m), t => t.conta && !OWN.includes(t.tipo) && t.v > 0), tv)), sai = MONTHS.map(m => -sum(txIn(m + '-01', end(m), t => t.conta && !OWN.includes(t.tipo) && t.v < 0), tv));
  const aloc = sum(ativos, a => conv(alocado(a.id), a.m));
  CH.set('accev', el => lines(el, { labels: MONTHS.map(fmes), series: [{ name: 'Saldo consolidado', color: 'var(--p0)', vals: ser }], zero: false }));
  const insts = [...new Set(ACCOUNTS.map(a => a.inst))];
  const multi = {}; WALLETS.forEach(w => w.contas.forEach(c => multi[c] = (multi[c] || 0) + 1));
  const byM = {}; ativos.forEach(a => byM[a.m] = (byM[a.m] || 0) + conv(saldo(a.id), a.m));
  return `
  <div class="ph"><div><h1>Contas e carteiras</h1><p>Saldo consolidado de ${mb(tot)} em ${ativos.length} contas ativas.</p></div>
    <div class="row"><button class="btn pri" data-act="newImp">${ic('up', 18)} Importar extrato</button><button class="btn" data-act="accEdit">${ic('plus', 18)} Nova conta</button><button class="btn" data-act="newTrf">${ic('swap', 18)} Transferir</button></div></div>
  <div class="kpis k4">
    ${kc('contas', 'Saldo consolidado', mb(tot), dp(ser.at(-1), ser.at(-2)), 'fim de cada mês', minib(ser))}
    ${kc('up', 'Entradas no mês', mb(ent.at(-1)), dp(ent.at(-1), ent.at(-2)), 'sem transferências próprias', minib(ent))}
    ${kc('swap', 'Saídas no mês', mb(sai.at(-1)), dp(sai.at(-1), sai.at(-2), true), 'inclui faturas pagas', minib(sai))}
    ${kc('metas', 'Alocado em metas', mb(aloc), '', `livre ${mb(tot - aloc)}`, bar(tot ? aloc / tot : 0, 'x'))}
  </div>
  <div class="bento gap">
    <div class="c8">
      <div class="row sp" style="margin-bottom:12px"><h2 style="margin:0">Suas contas</h2><span class="note">${list.length} de ${ACCOUNTS.length}</span></div>
      <div class="filters">
        <label>Instituição<select data-chg="accF" name="inst"><option value="">Todas</option>${insts.map(i => `<option ${u.inst === i ? 'selected' : ''}>${esc(i)}</option>`).join('')}</select></label>
        <label>Tipo<select data-chg="accF" name="tipo"><option value="">Todos</option>${Object.entries(ACC_TIPOS).map(([v, l]) => `<option value="${v}" ${u.tipo === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Moeda<select data-chg="accF" name="m"><option value="">Todas</option>${['BRL', 'USD', 'EUR'].map(m => `<option ${u.m === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <label>Status<select data-chg="accF" name="st"><option value="">Todos</option>${['ativa', 'inativa', 'arquivada'].map(m => `<option ${u.st === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      </div>
      ${list.length ? `<div class="acg">${list.map((a, i) => { const [e, s] = flow(a.id), sb = MONTHS.map(m => saldo(a.id, end(m))); return `<button class="accard" data-act="accOpen" data-id="${a.id}">
        <span class="ah"><span class="aico" style="--c:var(--p${[0, 3, 2, 4, 1, 7, 6][i % 7]})">${ic(a.tipo === 'investimento' ? 'inv' : 'contas', 18)}</span><span class="an"><b>${esc(a.nome)}</b><span class="s">${esc(a.inst)}${a.ident ? ' · ' + esc(a.ident) : ''}</span></span>${badge(a.st)}</span>
        <span class="ab"><span><span class="s">Saldo atual · ${ACC_TIPOS[a.tipo]} · ${a.m}</span><span class="v">${money(saldo(a.id), a.m)}</span>${a.m !== SETTINGS.base ? `<span class="s">${mb(conv(saldo(a.id), a.m))}</span>` : ''}</span>${minib(sb)}</span>
        <span class="io"><span>Entradas no mês<b class="up">${money(e, a.m)}</b></span><span>Saídas no mês<b>${money(s, a.m)}</b></span></span></button>`; }).join('')}</div>` : empty('Nenhuma conta com esses filtros', 'Limpe os filtros para ver todas.')}
    </div>
    <div class="col c4">
      <section class="panel"><header><h2>Carteiras</h2><button class="btn link sm" data-act="walletEdit">+ Nova carteira</button></header>
        <p class="note" style="margin:0 0 10px">Agrupam contas para organização. O saldo vem das contas e nunca é somado de novo ao patrimônio.</p>
        ${WALLETS.map(w => { const v = sum(w.contas, c => conv(saldo(c), accOf(c).m)); return `<button class="wal" data-act="walletEdit" data-id="${w.id}"><span class="row sp"><span class="t">${sw(w.c)}${esc(w.nome)}</span><b>${mb(v)}</b></span><span class="s">${esc(w.desc)}</span><span class="chips">${w.contas.map(c => `<span class="chipx">${esc(accOf(c).nome)}${multi[c] > 1 ? ' · em ' + multi[c] + ' carteiras' : ''}</span>`).join('')}</span></button>`; }).join('')}
      </section>
      <section class="panel"><header><h2>Saldo por moeda</h2><span class="note">em ${SETTINGS.base}</span></header>
        ${Object.entries(byM).sort((a, b) => b[1] - a[1]).map(([m, v]) => `<div style="margin-bottom:12px"><div class="row sp" style="font-size:13.5px;margin-bottom:6px"><b>${m}</b><span class="n"><b>${mb(v)}</b> <span class="mut">${pct(v / tot, 1)}</span></span></div>${bar(v / tot, 'x')}</div>`).join('')}
        <p class="note" style="margin:4px 0 0">Conversão a ${num(FX.USD)} BRL/USD · ${esc(FXINFO.fonte)} · ${fd(FXINFO.data)}. Limites de cartão não entram no saldo.</p></section>
      <section class="panel"><header><h2>Evolução do saldo</h2><span class="note">fim de cada mês</span></header>${chart('accev', CH.get('accev'), 190)}</section>
    </div>
  </div>`;
}

/* ================= CARTÕES ================= */
function vCartoes() {
  const u = UI.cartoes, c = cardOf(u.sel) || CARDS[0];
  return `<div class="ph"><div><h1>Cartões</h1><p>Instrumentos de pagamento, limites e faturas. Cartões não têm saldo próprio.</p></div><div class="row"><button class="btn pri" data-act="newImp">${ic('up', 18)} Importar extrato</button><button class="btn" data-act="cardEdit">${ic('plus', 18)} Novo cartão</button></div></div>
  <div class="bento">
    <aside class="panel c4 mycards"><header><h2>Meus cartões</h2><button class="btn link sm" data-act="cardEdit">+ Adicionar</button></header>
      <div class="cstack">${CARDS.map(x => `<button class="ccard" style="--cc:${x.cor}" data-act="cardSel" data-id="${x.id}" aria-pressed="${x.id === c.id}" aria-label="${esc(x.nome)}, final ${x.fim}">
        <span class="top"><span>${esc(x.nome)}<br><span style="font-weight:500;opacity:.8">${esc(x.inst)}</span></span><span class="band">${esc(x.band)}</span></span>
        <span class="mid"><span class="big4">${x.mod === 'credito' ? mb(x.lim - used(x)) : esc(accOf(x.liq)?.nome || '')}</span><span>${x.mod === 'credito' ? 'Crédito' : 'Débito'}</span></span>
        <span class="bot"><span>•••• ${x.fim}</span><span>validade ${x.val}</span><span class="stt">${x.st}</span></span></button>`).join('')}</div>
      <p class="note" style="margin:10px 0 0">No cartão de crédito, o valor em destaque é o limite disponível. Só os quatro últimos dígitos são guardados; CVV e número completo nunca são solicitados.</p>
    </aside>
    <div class="col c8">${c.mod === 'credito' ? creditDetail(c) : debitDetail(c)}</div>
  </div>`;
}
const cardInfo = (c, extra) => `<section class="panel"><div class="qa q4">${extra}</div>
  <dl class="cinfo"><div><dt>Cartão</dt><dd>${esc(c.nome)} •••• ${c.fim}</dd></div><div><dt>Bandeira</dt><dd>${esc(c.band)}</dd></div><div><dt>Validade</dt><dd>${c.val}</dd></div>${c.mod === 'credito' ? `<div><dt>Fecha / vence</dt><dd>dia ${c.fecha} / dia ${c.venc}</dd></div>` : ''}<div><dt>Conta de pagamento</dt><dd>${esc(accOf(c.liq)?.nome || '—')}</dd></div><div><dt>Status</dt><dd>${badge(c.st)}</dd></div></dl></section>`;
function creditDetail(c) {
  const fs = invoices(c), u = used(c), disp = c.lim - u, p = c.lim ? u / c.lim : 0, k = HOJE.slice(0, 7);
  const atual = [...fs].reverse().find(f => f.st === 'aberta'), sel = fs.find(f => f.k === UI.cartoes.fat) || atual || fs[0];
  const gastoMes = -sum(T.filter(t => t.cartao === c.id && t.d.slice(0, 7) === k && t.st !== 'cancelado' && isDesp(t)), t => t.v);
  const itens = sel ? sel.itens.filter(t => !UI.cartoes.cat || t.cat === UI.cartoes.cat).sort((a, b) => b.d.localeCompare(a.d)) : [];
  const alerts = [];
  if (p >= c.alerta / 100) alerts.push(['warn', `Uso do limite em ${pct(p, 0)} — acima do alerta de ${c.alerta}%.`]);
  if (c.teto && gastoMes > c.teto * 0.8) alerts.push([gastoMes > c.teto ? 'err' : 'warn', `Compras do mês: ${mb(gastoMes)} de um teto planejado de ${mb(c.teto)}.`]);
  for (const f of fs) if (['fechada', 'vencida', 'parcialmente paga'].includes(f.st)) alerts.push([f.st === 'vencida' ? 'err' : 'warn', `Fatura de ${fmes(f.k)} ${f.st}: ${mb(f.rest)} com vencimento em ${fd(f.venc)}.`]);
  if (atual && dDiff(HOJE, atual.venc) <= 20) alerts.push(['', `Fatura atual fecha em ${fd(atual.fech)} e vence em ${fd(atual.venc)}.`]);
  if (c.st !== 'ativo') alerts.unshift(['err', `Cartão ${c.st}: novas compras não podem ser registradas.`]);
  const fo = [...fs].sort((x, y) => x.k.localeCompare(y.k));
  CH.set('cfat', el => sbars(el, { labels: fo.map(f => fmes(f.k)), stacked: false, series: [{ name: 'Valor da fatura', color: 'var(--p0)', vals: fo.map(f => f.total) }, { name: 'Pago', color: 'var(--lite)', vals: fo.map(f => f.pago) }], onClick: i => ACT.fatSel({ k: fo[i].k }) }));
  return `<div class="row sp"><h2 class="h2b">${esc(c.nome)} ••${c.fim}</h2></div>
  <div class="g2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))">
    ${cardInfo(c, qa('cardBuy', 'plus', 'Nova compra', `data-id="${c.id}" ${c.st !== 'ativo' ? 'disabled' : ''}`) + qa('cardPay', 'pagar', 'Pagar fatura', `data-id="${c.id}"`) + qa('cardCfg', 'cfg', 'Limites e alertas', `data-id="${c.id}"`) + qa('cardEdit', 'copy', 'Editar', `data-id="${c.id}"`))}
    <section class="panel"><header><h2>Limite comprometido</h2><b>${pct(p, 0)}</b></header>
      <div class="lim"><div class="bar lg"><i class="${p >= 1 ? 'err' : p >= c.alerta / 100 ? 'warn' : ''}" style="width:${Math.min(100, p * 100)}%"></i><span class="mk" style="left:${c.alerta}%" title="Alerta em ${c.alerta}%"></span></div></div>
      <p style="margin:10px 0 2px"><b>${mb(u)}</b> <span class="mut">usados de ${mb(c.lim)}</span></p><p class="note" style="margin:0">Disponível ${mb(disp)} · marcador no alerta de ${c.alerta}%.</p>
      ${c.teto ? `<div class="gap"><div class="row sp" style="font-size:13px;margin-bottom:6px"><span>Compras no mês × teto planejado</span><b>${mb(gastoMes)} de ${mb(c.teto)}</b></div>${bar(gastoMes / c.teto)}</div>` : ''}</section>
  </div>
  <div class="kpis k4"><div class="kpi"><span class="l">Limite total</span><span class="v">${mb(c.lim)}</span></div><div class="kpi"><span class="l">Comprometido</span><span class="v">${mb(u)}</span><span class="d">faturas em aberto e parcelas futuras</span></div>
    <div class="kpi"><span class="l">Disponível</span><span class="v ${disp < c.lim * 0.2 ? 'warnc' : ''}">${mb(disp)}</span></div><div class="kpi"><span class="l">Fatura atual (parcial)</span><span class="v">${atual ? mb(atual.total) : '—'}</span><span class="d">${atual ? `fecha ${fdm(atual.fech)} · vence ${fdm(atual.venc)}` : ''}</span></div></div>
  ${alerts.length ? `<div style="display:grid;gap:8px">${alerts.map(([t, m]) => `<div class="callout ${t}">${esc(m)}</div>`).join('')}</div>` : ''}
  <section class="panel"><header><h2>Faturas por mês</h2><div class="legend" style="margin:0"><span>${sw(0)}Valor da fatura</span><span><span class="sw" style="background:var(--lite)"></span>Pago</span></div></header>${fs.length ? chart('cfat', CH.get('cfat'), 210) : empty('Nenhuma fatura')}</section>
  <section class="panel"><header><h2>Faturas</h2></header>${fs.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Fatura</th><th>Fecha</th><th>Vence</th><th class="n">Valor</th><th class="n">Pago</th><th>Status</th></tr></thead><tbody>
      ${fs.map(f => `<tr class="click ${sel && f.k === sel.k ? 'sel' : ''}" data-act="fatSel" data-k="${f.k}"><td><b>${fmesL(f.k)}</b>${f.itens.every(t => t.st === 'previsto') ? '<span class="sub">só parcelas futuras</span>' : ''}</td><td>${fdm(f.fech)}</td><td>${fdm(f.venc)}</td><td class="n">${mb(f.total)}</td><td class="n">${mb(f.pago)}</td><td>${badge(f.st)}</td></tr>`).join('')}</tbody></table></div>` : empty('Nenhuma fatura')}</section>
  <section class="panel"><header><h2>${sel ? 'Compras da fatura de ' + fmesL(sel.k) : 'Compras'}</h2><label style="flex:0 1 200px"><span class="sr-only">Categoria</span><select data-chg="fatCat"><option value="">Todas as categorias</option>${catOpts('despesa').map(([v, l]) => `<option value="${v}" ${UI.cartoes.cat === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></header>
    ${itens.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Compra</th><th>Data</th><th class="n">Valor</th><th></th></tr></thead><tbody>
    ${itens.map(t => `<tr class="click ${t.st === 'cancelado' ? 'canc' : ''}" data-act="txOpen" data-id="${t.id}"><td><span class="txn"><span class="tico" style="--c:var(--p${catOf(t.cat).c})">${esc(catOf(t.cat).nome.slice(0, 1))}</span><span><b class="ds">${esc(t.desc)}</b><span class="sub">${esc(catOf(t.cat).nome)}${t.parc ? ` · parcela ${t.parc}${t.st === 'previsto' ? ' · prevista' : ''}` : ''}${t.estornado ? ' · estornada' : ''}</span></span></span></td><td>${fdm(t.d)}</td><td class="n ${t.v > 0 ? 'up' : ''}">${mb(t.v)}</td><td>${t.tipo === 'despesa' && !t.estornado && ACTIVE(t) && !t.parc ? `<button class="btn sm" data-act="estorno" data-id="${t.id}">Estornar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">Total da fatura: ${mb(sel.total)}. O pagamento liquida a fatura e não repete as compras como despesas.</p>` : empty('Nenhuma compra nesta fatura')}</section>`;
}
function debitDetail(c) {
  const a = accOf(c.liq), k = HOJE.slice(0, 7), L = T.filter(t => t.cartao === c.id).sort((x, y) => y.d.localeCompare(x.d)), g = -sum(L.filter(t => t.d.slice(0, 7) === k && ACTIVE(t)), t => t.v);
  return `<div class="row sp"><h2 class="h2b">${esc(c.nome)} ••${c.fim}</h2></div>
  <div class="g2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))">
    ${cardInfo(c, qa('cardBuy', 'plus', 'Nova compra', `data-id="${c.id}"`) + qa('cardCfg', 'cfg', 'Teto de gastos', `data-id="${c.id}"`) + qa('cardEdit', 'copy', 'Editar', `data-id="${c.id}"`))}
    <section class="panel"><header><h2>Gasto no mês</h2><b>${c.teto ? pct(g / c.teto, 0) : ''}</b></header><p style="margin:0 0 8px"><b class="big2">${mb(g)}</b></p>${c.teto ? bar(g / c.teto) : ''}<p class="note">${c.teto ? 'teto de planejamento ' + mb(c.teto) : 'sem teto'} · conta de liquidação ${esc(a.nome)} (${money(saldo(a.id), a.m)})</p></section>
  </div>
  <div class="callout">Compras no débito saem direto de ${esc(a.nome)}. O teto é uma ferramenta de planejamento, não crédito adicional, e o cartão não mantém saldo próprio.</div>
  <section class="panel"><header><h2>Compras recentes</h2></header>${L.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Compra</th><th>Data</th><th class="n">Valor</th><th>Status</th></tr></thead><tbody>${L.slice(0, 20).map(t => `<tr class="click" data-act="txOpen" data-id="${t.id}"><td><span class="txn"><span class="tico" style="--c:var(--p${catOf(t.cat).c})">${esc(catOf(t.cat).nome.slice(0, 1))}</span><span><b>${esc(t.desc)}</b><span class="sub">${esc(catOf(t.cat).nome)}</span></span></span></td><td>${fdm(t.d)}</td><td class="n">${mb(t.v)}</td><td>${badge(t.st)}</td></tr>`).join('')}</tbody></table></div>` : empty('Sem compras')}</section>`;
}

/* ================= METAS ================= */
function vMetas() {
  const G = GOALS.filter(g => !g.arq), I = G.map(g => [g, goalInfo(g)]), arq = GOALS.filter(g => g.arq);
  const prox = G.filter(g => g.prazo >= HOJE).sort((a, b) => a.prazo.localeCompare(b.prazo))[0];
  const risco = I.filter(([, i]) => i.st === 'em risco' || i.st === 'atrasada'), conc = I.filter(([, i]) => i.st === 'concluída');
  const contas = [...new Set(GOALS.flatMap(g => Object.keys(g.aloc)))].map(accOf);
  const alvo = sum(G, g => g.alvo), res = sum(I, x => x[1].res);
  const prio = [...G].sort((a, b) => ['alta', 'média', 'baixa'].indexOf(a.prio) - ['alta', 'média', 'baixa'].indexOf(b.prio) || b.alvo - a.alvo)[0];
  const fast = [...I].sort((a, b) => b[1].ritmo - a[1].ritmo)[0];
  const cur = I.find(([g]) => g.id === UI.metas.sel) || I[0];
  let det = empty('Nenhuma meta ativa', 'Crie uma meta para começar.');
  if (cur) {
    const [g, i] = cur, pj = goalProj(g, i);
    const ms = ['2026-06', ...MONTHS], cum = ms.map(k => sum(g.hist.filter(h => h.d.slice(0, 7) <= k && h.tipo !== 'parâmetro'), h => (h.tipo === 'retirada' ? -1 : 1) * conv(h.v, accOf(h.conta).m)));
    CH.set('gev2', el => lines(el, { labels: ms.map(fmes), series: [{ name: 'Reservado', color: 'var(--p0)', vals: cum }, { name: 'Valor-alvo', color: 'var(--p1)', vals: ms.map(() => g.alvo), dash: true }] }));
    const byU = {}; g.hist.filter(h => h.tipo !== 'parâmetro').forEach(h => byU[h.u] = (byU[h.u] || 0) + (h.tipo === 'retirada' ? -1 : 1) * conv(h.v, accOf(h.conta).m));
    const mov = [...g.hist].filter(h => h.tipo !== 'parâmetro').reverse().slice(0, 6);
    det = `<div class="g2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))">
      <section class="panel gsel"><div class="row sp"><span class="row"><span class="aico">${ic('metas', 18)}</span><span><b style="font-size:17px">${esc(g.nome)}</b><span class="s">${GOAL_CATS[g.cat]} · prioridade ${esc(g.prio)}</span></span></span>${badge(i.st)}</div>
        <div class="big2" style="margin-top:14px">${mb(i.res)}<span class="mut" style="font-size:15px;font-weight:500"> / ${mb(g.alvo)}</span></div>
        <div class="bar xl">${`<i class="${i.st === 'em risco' ? 'warn' : i.st === 'atrasada' ? 'err' : ''}" style="width:${Math.min(100, i.p * 100)}%"></i>`}</div>
        <div class="row sp" style="margin-top:8px"><b>${esc(i.st[0].toUpperCase() + i.st.slice(1))}</b><b>${pct(i.p, 0)}</b></div>
        <dl class="kv gap"><dt>Participantes</dt><dd>${g.part.map(p => `<span class="who"><span class="av sm">${esc(initials(p))}</span>${esc(p)}${byU[p] != null ? ` <span class="mut">${mb(byU[p])}</span>` : ''}</span>`).join('')}</dd><dt>Prazo</dt><dd>${fd(g.prazo)}</dd><dt>Restante</dt><dd>${i.dias ? `${i.dias} dias · ${mb(i.rest)}` : 'prazo encerrado'}</dd></dl>
        <div class="row gap"><button class="btn sm pri" data-act="goalMove" data-id="${g.id}" data-t="aporte">Aportar</button><button class="btn sm" data-act="goalMove" data-id="${g.id}" data-t="retirada">Retirar</button><button class="btn sm" data-act="goalEdit" data-id="${g.id}">Editar</button><button class="btn sm" data-act="goalOpen" data-id="${g.id}">Histórico completo</button></div></section>
      <div class="col">
        <section class="panel"><header><h2>Plano para chegar lá</h2></header><ul class="tips">
          ${i.rest > 0 ? `<li><b>Missão:</b> guardar ${mb(i.porDia)} por dia${i.dias ? ` durante ${i.dias} dias` : ''} para atingir a meta.</li><li>Por semana: ${mb(i.porSem)} · por mês: ${mb(i.nec)}.</li>` : '<li><b>Meta atingida.</b> O valor reservado já cobre o alvo.</li>'}
          <li>Ritmo atual: ${mb(i.ritmo)}/mês ${i.ritmo < i.nec ? '— abaixo do necessário.' : '— suficiente.'}</li>${pj ? `<li>No ritmo atual, conclusão em ${pj}.</li>` : ''}</ul>
          ${i.st === 'em risco' ? `<div class="callout warn">No ritmo atual, a meta seria atingida em ${pj}, depois do prazo.</div>` : i.st === 'atrasada' ? `<div class="callout err">O prazo passou com ${mb(i.rest)} em falta. Ajuste o prazo ou o valor-alvo.</div>` : ''}</section>
        <section class="panel"><header><h2>Evolução do reservado</h2></header>${chart('gev2', CH.get('gev2'), 170)}</section>
      </div>
    </div>
    <section class="panel"><header><h2>Movimentações da meta</h2></header>${mov.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Movimento</th><th>Data</th><th class="n">Valor</th><th>Conta</th><th>Observação</th></tr></thead><tbody>${mov.map(h => `<tr><td><b>${esc(h.tipo[0].toUpperCase() + h.tipo.slice(1))}</b> <span class="mut">· ${esc(h.u)}</span></td><td>${fd(h.d)}</td><td class="n ${h.tipo === 'retirada' ? 'down' : 'up'}">${h.tipo === 'retirada' ? '−' : '+'}${money(h.v, accOf(h.conta).m)}</td><td>${esc(accOf(h.conta).nome)}</td><td>${esc(h.obs || '—')}</td></tr>`).join('')}</tbody></table></div>` : empty('Sem aportes ainda')}</section>`;
  }
  return `<div class="ph"><div><h1>Metas financeiras</h1><p>Metas dão finalidade a um dinheiro que já existe nas contas. Elas não aumentam o patrimônio.</p></div><button class="btn pri" data-act="newGoal">${ic('plus', 18)} Nova meta</button></div>
  <div class="bento">
    <section class="panel c8"><header><h2>Progresso geral</h2><b>${pct(alvo ? res / alvo : 0, 1)}</b></header><p class="note" style="margin:0 0 8px">${mb(res)} reservados de ${mb(alvo)}</p>${bar(alvo ? res / alvo : 0, 'x')}
      <div class="trio"><div><b>${G.length - conc.length}</b><span>Ativas</span></div><div><b>${conc.length}</b><span>Concluídas</span></div><div><b class="${risco.length ? 'warnc' : ''}">${risco.length}</b><span>Em risco ou atrasadas</span></div></div></section>
    <section class="panel c4"><header><h2>Destaques</h2></header><div class="list">
      ${prio ? `<div class="li"><span><span class="t">Maior prioridade</span><br><span class="s">${esc(prio.nome)}</span></span><span class="pill">${mb(prio.alvo)}</span></div>` : ''}
      ${prox ? `<div class="li"><span><span class="t">Próximo prazo</span><br><span class="s">${esc(prox.nome)}</span></span><span class="pill">${fdm(prox.prazo)}</span></div>` : ''}
      ${fast ? `<div class="li"><span><span class="t">Ritmo mais rápido</span><br><span class="s">${esc(fast[0].nome)}</span></span><span class="pill up">${mb(fast[1].ritmo)}/mês</span></div>` : ''}</div></section>
  </div>
  <div class="kpis k4 gap"><div class="kpi"><span class="l">Metas ativas</span><span class="v">${G.length}</span><span class="d">${conc.length} concluída(s)</span></div><div class="kpi"><span class="l">Soma dos valores-alvo</span><span class="v">${mb(alvo)}</span><span class="d">${mb(G.length ? alvo / G.length : 0)} em média por meta</span></div>
    <div class="kpi"><span class="l">Total reservado</span><span class="v">${mb(res)}</span>${bar(alvo ? res / alvo : 0)}<span class="d">${pct(alvo ? res / alvo : 0, 0)} do total</span></div>
    <div class="kpi"><span class="l">Próximo prazo</span><span class="v" style="font-size:20px">${prox ? fd(prox.prazo) : '—'}</span><span class="d">${prox ? esc(prox.nome) : ''}</span></div></div>
  <div class="bento gap">
    <section class="panel c4"><header><h2>Suas metas</h2></header>
      <div class="gl">${I.map(([g, i]) => `<button class="gi ${cur && cur[0].id === g.id ? 'on' : ''}" data-act="goalSel" data-id="${g.id}" aria-pressed="${cur && cur[0].id === g.id}"><span class="row sp"><span class="t">${esc(g.nome)}</span><b>${pct(i.p, 0)}</b></span><span class="row sp s"><span>${mb(i.res)} / ${mb(g.alvo)}</span><span>${esc(i.st)}</span></span>${bar(i.p, i.st === 'em risco' ? 'warn' : i.st === 'atrasada' ? 'err' : 'x')}</button>`).join('')}</div>
      <button class="btn pri" style="width:100%;margin-top:12px" data-act="newGoal">${ic('plus', 18)} Nova meta</button>
      ${arq.length ? `<details class="gap"><summary>${arq.length} metas arquivadas</summary>${arq.map(g => `<div class="li"><span>${esc(g.nome)}</span><button class="btn sm" data-act="goalArch" data-id="${g.id}">Reativar</button></div>`).join('')}</details>` : ''}</section>
    <div class="col c8">${det}</div>
  </div>
  <section class="panel gap"><header><h2>Alocação interna por conta</h2><span class="note">a soma alocada não pode passar do saldo</span></header>
    ${contas.map(a => { const s = saldo(a.id), al = alocado(a.id); return `<div style="margin-bottom:12px"><div class="row sp" style="font-size:13.5px;margin-bottom:6px"><span><b>${esc(a.nome)}</b> <span class="mut">saldo ${money(s, a.m)}</span></span><span>alocado ${money(al, a.m)} · <b>livre ${money(s - al, a.m)}</b></span></div>${bar(s ? al / s : 0, 'x')}</div>`; }).join('')}</section>
  <p class="note gap">Premissas: o aporte necessário divide o valor restante pelo tempo até o prazo, sem considerar rendimentos futuros. O ritmo atual é a média mensal de aportes menos retiradas dos últimos 6 meses.</p>`;
}
ACT.goalSel = d => { UI.metas.sel = d.id; render(); };

/* ================= ORÇAMENTOS ================= */
function vOrc() {
  const u = UI.orc, keys = Object.keys(BUDGETS).sort(), bi = budgetInfo(u.mes), last = keys.at(-1);
  const head = `<div class="ph"><div><h1>Orçamentos</h1><p>Limites planejados de despesas. Transferências, aportes e pagamentos de fatura não contam como gasto.</p></div>
    <div class="row"><label class="sr-only" for="orcmes">Mês</label><select id="orcmes" data-chg="orcMes" style="width:auto">${keys.map(k => `<option value="${k}" ${k === u.mes ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>
    <button class="btn" data-act="orcCopy">Criar ${fmesL(nextK(last))} a partir de ${fmes(last)}</button>${bi ? `<button class="btn pri" data-act="orcEdit">Editar orçamento</button>` : ''}</div></div>`;
  if (!bi) return head + empty('Sem orçamento neste mês', 'Copie a estrutura de um mês anterior para começar.');
  const nd = bi.nd, el = bi.el, k = u.mes, daily = Array.from({ length: nd }, (_, i) => despesas(k + '-' + pad(i + 1), k + '-' + pad(i + 1)));
  const cum = []; daily.reduce((s, v, i) => (cum[i] = s + v), 0);
  const avg = el ? cum[el - 1] / el : 0;
  CH.set('orcp', e => lines(e, { labels: daily.map((_, i) => String(i + 1)), series: [{ name: 'Gasto acumulado', color: 'var(--p0)', vals: cum.map((v, i) => i < (bi.cur ? el : nd) ? v : null) }, ...(bi.cur ? [{ name: 'Projeção', color: 'var(--p0)', dash: true, vals: cum.map((v, i) => i >= el - 1 ? cum[el - 1] + avg * (i - el + 1) : null) }] : []), { name: 'Orçamento (ritmo linear)', color: 'var(--p1)', dash: true, vals: daily.map((_, i) => bi.plan * (i + 1) / nd) }], smooth: false }));
  const others = Object.entries(T.filter(t => ACTIVE(t) && isDesp(t) && t.d.slice(0, 7) === k && !(t.cat in bi.b.cats)).reduce((o, t) => (o[t.cat] = (o[t.cat] || 0) - tv(t), o), {})).filter(([, v]) => v > 0.005);
  const prevKs = keys.filter(x => x <= k).slice(-3), cats = Object.keys(bi.b.cats);
  const saude = { 'dentro do limite': 'Bom', 'atenção': 'Atenção', excedido: 'Excedido' }[bi.st] || bi.st;
  return head + `
  <div class="kpis k4">
    ${kc('orc', 'Orçamento total', mb(bi.plan), '', `${bi.diasRest} de ${nd} dias restantes`, scale(bi.cur ? el / nd : 1))}
    ${kc('swap', 'Gasto até agora', mb(bi.gasto), '', `${pct(bi.p, 1)} do orçamento`, scale(bi.p))}
    ${kc('metas', 'Restante', `<span class="${bi.rest < 0 ? 'down' : ''}">${mb(bi.rest)}</span>`, '', bi.cur ? `projeção ${mb(bi.proj)} · ${mb(avg)}/dia` : 'período encerrado', scale(Math.max(0, bi.rest) / bi.plan))}
    ${kc('dash', 'Saúde do orçamento', `<span class="${bi.st === 'excedido' ? 'down' : bi.st === 'atenção' ? 'warnc' : 'up'}">${saude}</span>`, badge(bi.st), `com base no ritmo de gasto · alertas em ${bi.b.alertas.join('% e ')}%`, scale(Math.min(1, bi.p)))}
  </div>
  <section class="panel gap"><header><h2>Categorias orçadas</h2><span class="note">clique numa linha para ver as transações</span></header><div class="tbl"><table class="stack"><thead><tr><th>Categoria</th><th class="n">Planejado</th><th class="n">Gasto</th><th class="n">Restante</th><th>Utilizado</th><th>Status</th></tr></thead><tbody>
      ${bi.rows.map(r => `<tr class="click" data-act="orcCat" data-c="${r.c}"><td>${sw(catOf(r.c).c)}<b>${esc(catOf(r.c).nome)}</b>${r.carry ? `<span class="sub">inclui ${mb(r.carry)} do mês anterior</span>` : ''}</td><td class="n">${mb(r.plan)}</td><td class="n">${mb(r.g)}</td><td class="n ${r.rest < 0 ? 'down' : ''}">${mb(r.rest)}</td><td style="min-width:150px"><span class="pb">${bar(r.p)}<b>${pct(r.p || 0, 0)}</b></span></td><td>${badge(r.st)}</td></tr>
        ${r.subs.map(s => `<tr class="click" data-act="orcCat" data-c="${r.c}"><td style="padding-left:28px">↳ ${esc(s.sub)}</td><td class="n">${mb(s.plan)}</td><td class="n">${mb(s.g)}</td><td class="n ${s.rest < 0 ? 'down' : ''}">${mb(s.rest)}</td><td><span class="pb">${bar(s.p)}<b>${pct(s.p || 0, 0)}</b></span></td><td>${badge(s.st)}</td></tr>`).join('')}`).join('')}
      ${others.map(([c, v]) => `<tr class="click" data-act="orcCat" data-c="${c}"><td>${sw(catOf(c).c)}${esc(catOf(c).nome)}<span class="sub">sem orçamento definido</span></td><td class="n">—</td><td class="n">${mb(v)}</td><td class="n">—</td><td></td><td>${badge('atenção')}</td></tr>`).join('')}</tbody></table></div></section>
  <div class="bento gap">
    <section class="panel c7">${calHeat(u.cal)}</section>
    <div class="col c5">
      <section class="panel"><header><h2>Tendência de consumo</h2><span class="note">${fmesL(k)}</span></header>${chart('orcp', CH.get('orcp'), 220)}<div class="legend"><span>${sw(0)}Gasto acumulado${bi.cur ? ' (tracejado: projeção)' : ''}</span><span>${sw(1)}Orçamento em ritmo linear</span></div>
        <p class="note">${bi.cur ? `No ritmo atual o mês fecha em ${mb(bi.proj)}, ${bi.proj > bi.plan ? `${mb(bi.proj - bi.plan)} acima` : `${mb(bi.plan - bi.proj)} abaixo`} do orçamento.` : ''}</p></section>
      <section class="panel"><header><h2>Comparação com meses anteriores</h2></header>
        ${cats.map(c => { const vals = prevKs.map(x => gastoCat(x, c)), mx = Math.max(...vals, ...prevKs.map(x => BUDGETS[x].cats[c] || 0), 1); return `<div style="margin-bottom:12px"><div style="font-size:13.5px;font-weight:600;margin-bottom:4px">${sw(catOf(c).c)}${esc(catOf(c).nome)}</div>${prevKs.map((x, j) => `<div class="steps"><div class="s" style="grid-template-columns:56px minmax(0,1fr) 100px"><span class="note">${fmes(x)}</span><div class="bar"><i style="width:${vals[j] / mx * 100}%;${x === k ? '' : 'background:var(--lite)'}"></i><span class="mk" style="left:${(BUDGETS[x].cats[c] || 0) / mx * 100}%"></span></div><span class="n" style="font-size:12.5px">${mb(vals[j])}</span></div></div>`).join('')}</div>`; }).join('')}
        <p class="note">Barras: gasto do mês. Traço vertical: valor planejado naquele mês.</p>
        <label class="ck"><input type="checkbox" data-chg="orcRoll" ${bi.b.rollover ? 'checked' : ''}> Transferir o valor não utilizado para o mês seguinte</label></section>
    </div>
  </div>`;
}
function calHeat(k) {
  const f = k + '-01', to = monthEnd(k), nd = +to.slice(8), off = (pd(f).getDay() + 6) % 7, sel = UI.orc.dia;
  const days = Array.from({ length: nd }, (_, i) => { const d = k + '-' + pad(i + 1), L = txIn(d, d, isDesp); return { d, v: -sum(L, tv), n: L.length }; });
  const act = days.filter(x => x.n), avg = act.length ? sum(act, x => x.v) / act.length : 0, L = sel && sel.slice(0, 7) === k ? txIn(sel, sel, isDesp) : [];
  const lv = v => v > avg * 1.5 ? 'err' : v < avg * 0.5 ? 'ok' : 'info';
  return `<div class="row sp" style="margin-bottom:12px"><div><h2 style="margin:0">Calendário de gastos</h2><span class="note">Seus padrões de gasto por dia</span></div><div class="row"><button class="icon" data-act="calNav" data-n="-1" aria-label="Mês anterior">${ic('left')}</button><b style="min-width:120px;text-align:center">${fmesL(k)}</b><button class="icon" data-act="calNav" data-n="1" aria-label="Próximo mês">${ic('right')}</button></div></div>
  <div class="cal cal2">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(w => `<span class="wd">${w}</span>`).join('')}${'<span class="day out"></span>'.repeat(off)}
  ${days.map(x => `<button class="day ${x.d === HOJE ? 'today' : ''}" data-act="calDay" data-d="${x.d}" aria-pressed="${x.d === sel}" aria-label="${fd(x.d)}: ${mb(x.v)} em ${x.n} transações"><span class="row sp" style="width:100%"><span class="dn">${+x.d.slice(8)}</span>${x.n ? `<span class="txc ${lv(x.v)}">${x.n} tx</span>` : ''}</span>${x.n ? `<span class="amt ${lv(x.v)}">${compact(x.v)}</span>` : ''}</button>`).join('')}</div>
  <div class="row sp" style="margin-top:10px"><div class="legend" style="margin:0"><span><span class="sw" style="background:var(--neg)"></span>Alto</span><span><span class="sw" style="background:var(--info)"></span>Normal</span><span><span class="sw" style="background:var(--pos)"></span>Baixo</span></div><span class="note">Clique num dia para ver os detalhes</span></div>
  ${sel && sel.slice(0, 7) === k ? `<h3 class="gap">${fd(sel)}</h3>${L.length ? `<div class="list">${L.map(t => `<button class="li" data-act="txOpen" data-id="${t.id}"><span><span class="t">${esc(t.desc)}</span><br><span class="s">${esc(catOf(t.cat).nome)} · ${esc(srcName(t))}</span></span><span class="n">${money(t.v, t.m)}</span></button>`).join('')}</div>` : '<p class="note">Sem despesas neste dia.</p>'}` : ''}`;
}

/* ================= INVESTIMENTOS ================= */
function vInv() {
  const u = UI.inv, A = ASSETS.filter(a => (!u.inst || a.inst === u.inst) && (!u.classe || a.classe === u.classe)), filt = !!(u.inst || u.classe);
  const mkt = sum(A, invValue), cost = sum(A, invCost), unr = mkt - cost, ids = A.map(a => a.id);
  const movs = INV_MOVS.filter(m => !filt || ids.includes(m.ativo) || (!m.ativo && !filt)).sort((a, b) => b.d.localeCompare(a.d));
  const rend = sum(INV_MOVS.filter(m => m.tipo === 'rendimento' && (!filt || ids.includes(m.ativo))), m => conv(m.v, 'BRL'));
  const mk = [...INV_HIST.mercado.slice(0, -1), invTotal()], ap = [...INV_HIST.aportado.slice(0, -1), sum(ASSETS, invCost)];
  const compras = sum(INV_MOVS.filter(m => m.tipo === 'compra'), m => -m.v), vendas = sum(INV_MOVS.filter(m => m.tipo === 'venda'), m => m.v), valz = mk.at(-1) - mk[0] - compras + vendas;
  const rent = (mk.at(-1) - mk[0] - compras + vendas + rend) / (mk[0] + (compras - vendas) / 2);
  const bench = []; mk.forEach((_, i) => bench.push(i ? bench[i - 1] * 1.0089 + (ap[i] - ap[i - 1]) : mk[0]));
  CH.set('invev', el => lines(el, { labels: MONTHS.map(fmes), series: [{ name: 'Valor de mercado', color: 'var(--p0)', vals: mk }, { name: 'Total aportado', color: 'var(--p1)', vals: ap, dash: true }, ...(u.bench ? [{ name: 'Referência CDI (exemplo)', color: 'var(--p3)', vals: bench, dash: true }] : [])], zero: false, step: true }));
  const clsOf = m => ASSETS.find(a => a.id === m.ativo)?.classe || 'Outros';
  const rcls = [...new Set(INV_MOVS.filter(m => m.tipo === 'rendimento' && (!filt || ids.includes(m.ativo))).map(clsOf))];
  CH.set('invr', el => sbars(el, { labels: MONTHS.map(fmes), series: rcls.map((c, i) => ({ name: c, color: `var(--p${[0, 6, 3, 2, 4, 5][i % 6]})`, vals: MONTHS.map(k => sum(INV_MOVS.filter(m => m.tipo === 'rendimento' && m.d.slice(0, 7) === k && clsOf(m) === c && (!filt || ids.includes(m.ativo))), m => m.v)) })) }));
  const cls = {}; A.forEach(a => cls[a.classe] = (cls[a.classe] || 0) + invValue(a)); const clsL = Object.entries(cls).sort((a, b) => b[1] - a[1]), CC = [0, 6, 3, 2, 4, 5, 7, 1];
  CH.set('invg', el => gauge(el, { items: clsL.map(([c, v], i) => ({ label: c, v, color: `var(--p${CC[i]})` })), label: 'Total investido', center: compact(mkt) }));
  const opts = (k, arr) => `<option value="">Todas</option>${[...new Set(arr)].map(x => `<option ${u[k] === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;
  const stale = a => dDiff(a.dt, HOJE) > 7;
  const stp = [['Valor em 1 jul', mk[0], 'mut'], ['+ Compras de ativos', compras, ''], ['− Vendas e resgates', -vendas, 'err'], ['± Valorização de mercado', valz, valz >= 0 ? '' : 'err'], ['Valor em ' + fdm(HOJE), mk.at(-1), 'mut']], smax = Math.max(...stp.map(s => Math.abs(s[1])));
  const tk = a => `<span class="tko">${esc(a.tk.slice(0, 2))}</span>`;
  return `<div class="ph"><div><h1>Investimentos</h1><p>Posições a valor de mercado. Aportes, rendimentos e valorização aparecem separados.</p></div><div class="row"><button class="btn pri" data-act="invMov">${ic('plus', 18)} Registrar movimentação</button><button class="btn" data-act="invNew">Nova posição</button></div></div>
  <div class="filters"><label>Instituição<select data-chg="invF" name="inst">${opts('inst', ASSETS.map(a => a.inst))}</select></label><label>Classe<select data-chg="invF" name="classe">${opts('classe', ASSETS.map(a => a.classe))}</select></label>
    <label class="ck" style="flex:0 0 auto;max-width:none;align-self:flex-end"><input type="checkbox" data-chg="invB" ${u.bench ? 'checked' : ''}> Comparar com referência CDI</label></div>
  <div class="kpis"><div class="kpi"><span class="l">Patrimônio a mercado</span><span class="v">${mb(mkt)}</span><span class="d">${A.length} posições</span></div><div class="kpi"><span class="l">Total aportado (custo)</span><span class="v">${mb(cost)}</span></div>
    <div class="kpi"><span class="l">Resultado não realizado</span><span class="v ${unr >= 0 ? 'up' : 'down'}">${mb(unr)}</span><span class="d">${pct(unr / cost)}</span></div><div class="kpi"><span class="l">Rendimentos recebidos</span><span class="v">${mb(rend)}</span><span class="d">jul a dez/2026</span></div>
    ${filt ? '' : `<div class="kpi"><span class="l">Rentabilidade no período</span><span class="v">${pct(rent)}</span><span class="d">jul a dez, descontados aportes</span></div><div class="kpi"><span class="l">Variação do patrimônio</span><span class="v">${mb(mk.at(-1) - mk[0])}</span><span class="d">${pct((mk.at(-1) - mk[0]) / mk[0])} desde 1 jul</span></div>`}</div>
  <div class="bento gap">
    <section class="panel c7"><header><div><h2>Valor da carteira</h2><span class="note">carteira completa · aportes × valor de mercado</span><div class="row" style="gap:10px"><span class="big2">${mb(mk.at(-1))}</span>${dp(mk.at(-1), mk[0])}</div><span class="note">${mk.at(-1) - mk[0] >= 0 ? '+' : '−'}${mb(Math.abs(mk.at(-1) - mk[0]))} desde 1 jul</span></div></header>${chart('invev', CH.get('invev'), 230)}<div class="legend"><span>${sw(0)}Valor de mercado</span><span>${sw(1)}Total aportado</span>${u.bench ? `<span>${sw(3)}Referência CDI (0,89% a.m., exemplo)</span>` : ''}</div></section>
    <section class="panel c5"><header><div><h2>Rendimentos por mês</h2><span class="note">por classe de ativo</span><div class="row" style="gap:10px"><span class="big2">${mb(rend)}</span></div><span class="note">pagos em conta, jul a dez</span></div></header>${chart('invr', CH.get('invr'), 230)}<div class="legend">${rcls.map((c, i) => `<span>${sw([0, 6, 3, 2, 4, 5][i % 6])}${esc(c)}</span>`).join('')}</div></section>
    <section class="panel c4"><header><h2>Lista de observação</h2><button class="btn link sm" data-act="watchAdd">+ Adicionar</button></header><p class="note" style="margin:0 0 6px">Não fazem parte do patrimônio.</p>
      ${WATCH.length ? `<div class="list">${WATCH.map((w, i) => `<div class="li wl"><span class="row" style="flex-wrap:nowrap;gap:10px">${tk(w)}<span><span class="t">${esc(w.tk)}</span><br><span class="s">${esc(w.nome)}</span></span></span><span class="n"><b>${money(w.cot, w.m)}</b><br><span class="pill ${w.vr >= 0 ? 'up' : 'down'}">${w.vr >= 0 ? '+' : ''}${num(w.vr, 1)}%</span> <button class="btn link sm" data-act="watchDel" data-i="${i}" aria-label="Remover ${esc(w.tk)}">remover</button></span></div>`).join('')}</div><p class="note">Cotações de ${fd(WATCH[0].d)} · ${esc(WATCH[0].fonte)}</p>` : empty('Lista vazia')}</section>
    <section class="panel c4"><header><h2>Alocação</h2><span class="note">por classe</span></header>${chart('invg', CH.get('invg'), 160)}
      <div class="list gap">${clsL.map(([c, v], i) => `<div class="li"><span class="row" style="flex-wrap:nowrap;gap:10px"><span class="blk" style="background:var(--p${CC[i]})"></span><span class="t">${esc(c)}</span></span><span class="n"><b>${pct(v / mkt, 0)}</b><br><span class="s">${mb(v)}</span></span></div>`).join('')}</div></section>
    <section class="panel c4"><header><h2>De onde veio a variação</h2><span class="note">jul a dez/2026</span></header>
      ${filt ? '<p class="note">Disponível para a carteira completa. Limpe os filtros.</p>' : `<div class="steps">${stp.map(([l, v, c]) => `<div class="s"><span>${l}</span><div class="bar"><i class="${c}" style="width:${Math.abs(v) / smax * 100}%"></i></div><b class="n">${mb(v)}</b></div>`).join('')}</div>`}
      <dl class="kv gap" style="font-size:12.5px"><dt>Aporte</dt><dd>dinheiro enviado da conta para a corretora</dd><dt>Compra</dt><dd>aquisição de ativo com esse dinheiro</dd><dt>Rendimento</dt><dd>juros, dividendos e proventos (${mb(rend)}, pagos em conta)</dd><dt>Valorização</dt><dd>mudança no preço de mercado</dd><dt>Venda ou resgate</dt><dd>saída da posição e retorno à conta</dd></dl></section>
    <section class="panel c12"><header><h2>Minha carteira</h2><span class="note">${A.length} posições</span></header>
      <div class="tbl"><table class="stack"><thead><tr><th>Ativo</th><th class="n">Cotação</th><th class="n">Resultado</th><th class="n">Valor atual</th></tr></thead><tbody>
      ${A.map(a => { const v = a.qtd * a.cot, r = v - a.qtd * a.pm; return `<tr><td><span class="row" style="flex-wrap:nowrap;gap:10px">${tk(a)}<span><b>${esc(a.tk)}</b><span class="sub">${esc(a.classe)} · ${num(a.qtd, a.qtd % 1 ? 2 : 0)} × ${money(a.pm, a.m)}</span></span></span></td><td class="n">${money(a.cot, a.m)}<span class="sub ${stale(a) ? 'warnc' : ''}">${stale(a) ? 'desatualizada · ' : ''}${fdm(a.dt)}</span><button class="btn link sm" data-act="invCot" data-id="${a.id}">atualizar</button></td><td class="n ${r >= 0 ? 'up' : 'down'}">${r >= 0 ? '+' : ''}${money(r, a.m)}<span class="sub">${pct(r / (a.qtd * a.pm))}</span></td><td class="n"><b>${money(v, a.m)}</b>${a.m !== SETTINGS.base ? `<span class="sub">${mb(conv(v, a.m))}</span>` : ''}<span class="sub">${esc(a.inst)}</span></td></tr>`; }).join('')}</tbody></table></div></section>
    <section class="panel c12"><header><h2>Histórico de movimentações</h2></header><div class="tbl"><table class="stack"><thead><tr><th>Data</th><th>Tipo</th><th>Ativo</th><th class="n">Qtd.</th><th class="n">Valor</th></tr></thead><tbody>${movs.slice(0, 12).map(m => `<tr><td>${fd(m.d)}</td><td>${badge(m.tipo)}</td><td>${m.ativo ? esc(ASSETS.find(a => a.id === m.ativo)?.tk || '') : '—'}${m.obs ? `<span class="sub">${esc(m.obs)}</span>` : ''}</td><td class="n">${m.qtd ? num(m.qtd, m.qtd % 1 ? 2 : 0) : '—'}</td><td class="n ${m.v > 0 ? 'up' : ''}">${mb(m.v)}</td></tr>`).join('')}</tbody></table></div></section>
  </div>
  <p class="note">Cotações informadas manualmente com data da última atualização. A fonte automática de preços é um ponto em aberto da especificação.</p>`;
}

/* ================= CONTAS A PAGAR ================= */
function vPagar() {
  const u = UI.pagar, O = obligations(), k = HOJE.slice(0, 7), lim = addD(HOJE, u.jan);
  const aberto = o => !['paga', 'cancelada'].includes(o.st);
  const aVencer = O.filter(o => aberto(o) && o.venc >= HOJE && o.venc <= lim), venc = O.filter(o => aberto(o) && o.venc < HOJE);
  const recMes = sum(SERIES.filter(s => s.st === 'ativa' && !s.fim), s => conv(s.freq === 'mensal' ? s.valor : s.freq === 'semanal' ? s.valor * 52 / 12 : s.valor / 12, s.m));
  const pagoMes = sum(O.flatMap(o => o.pagos.filter(p => (p.d || o.venc).slice(0, 7) === k)), p => p.v);
  const prox = O.find(o => aberto(o) && o.venc >= HOJE);
  let L = u.tab === 'prox' ? O.filter(o => aberto(o) && o.venc >= HOJE) : u.tab === 'venc' ? venc : u.tab === 'pagas' ? O.filter(o => o.st === 'paga') : [];
  L = L.filter(o => (!u.cat || o.cat === u.cat) && (!u.st || o.st === u.st) && (!u.conta || o.conta === u.conta) && (!u.de || o.venc >= u.de) && (!u.ate || o.venc <= u.ate));
  L.sort(u.sort === 'valor' ? (a, b) => b.valor - a.valor : u.tab === 'pagas' ? (a, b) => b.venc.localeCompare(a.venc) : (a, b) => a.venc.localeCompare(b.venc));
  const ms = [...new Set(O.map(o => o.venc.slice(0, 7)))].sort(), cs = {};
  O.filter(o => o.st !== 'cancelada').forEach(o => cs[o.cat] = (cs[o.cat] || 0) + conv(o.valor, o.m));
  const top = Object.entries(cs).sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]), grp = o => top.includes(o.cat) ? o.cat : 'outras';
  const keysC = [...top, ...(Object.keys(cs).length > top.length ? ['outras'] : [])], cname = c => c === 'outras' ? 'Outras' : catOf(c).nome, ccol = (c, i) => c === 'outras' ? 'var(--p6)' : `var(--p${[0, 3, 2, 4, 1][i]})`;
  CH.set('pagm', el => sbars(el, { labels: ms.map(fmes), series: keysC.map((c, i) => ({ name: cname(c), color: ccol(c, i), vals: ms.map(m => sum(O.filter(o => o.st !== 'cancelada' && o.venc.slice(0, 7) === m && grp(o) === c), o => conv(o.valor, o.m))) })) }));
  const row = o => `<tr><td><span class="txn"><span class="tico" style="--c:var(--p${catOf(o.cat).c})">${esc(catOf(o.cat).nome.slice(0, 1))}</span><span><b>${esc(o.nome)}</b><span class="sub">${o.kind === 'serie' ? 'recorrente · ' + o.freq : o.kind === 'fatura' ? 'fatura de cartão' : 'única'}${o.anexos?.length ? ' · ' + o.anexos.length + ' anexo(s)' : ''}</span></span></span></td><td>${esc(catOf(o.cat).nome)}</td><td>${fd(o.venc)}</td><td class="n">${money(o.valor, o.m)}</td><td class="n">${o.pago ? money(o.pago, o.m) : '—'}${o.rest && o.pago ? `<span class="sub">resta ${money(o.rest, o.m)}</span>` : ''}</td><td>${esc(accOf(o.conta)?.nome || '—')}</td><td>${badge(o.st)}</td>
    <td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end">${aberto(o) ? `<button class="btn sm pri" data-act="oblPay" data-id="${esc(o.id)}">Registrar pagamento</button>` : ''}${o.kind !== 'fatura' && aberto(o) ? `<button class="btn sm" data-act="oblEdit" data-id="${esc(o.id)}">Editar</button>` : ''}${o.st === 'paga' && o.pagos[0]?.tx ? `<button class="btn sm" data-act="txOpen" data-id="${o.pagos[0].tx}">Ver pagamento</button>` : ''}</div></td></tr>`;
  const sel = (name, opts, all = 'Todos') => `<select data-chg="pagF" name="${name}"><option value="">${all}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${u[name] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const kl = (tab, l) => `<button class="btn link sm" data-act="pagTab" data-v="${tab}">${l} →</button>`;
  return `<div class="ph"><div><h1>Contas a pagar</h1><p>Obrigações, vencimentos e recorrências. Ocorrências futuras são previstas e só viram pagamento após a sua confirmação.</p></div><div class="row"><button class="btn pri" data-act="newBill">${ic('plus', 18)} Nova obrigação</button><button class="btn" data-act="pagExp">${ic('copy', 18)} Exportar CSV</button></div></div>
  <div class="kpis k4">
    ${kc('pagar', `A vencer nos próximos ${u.jan} dias`, mb(sum(aVencer, o => conv(o.rest, o.m))), `<span class="pill">${aVencer.length} contas</span>`, prox ? `próximo: ${esc(prox.nome)} em ${fdm(prox.venc)}` : '', `<div class="row sp" style="margin-top:8px">${seg('pagJan', u.jan, [[7, '7d'], [15, '15d'], [30, '30d']])}${kl('prox', 'Ver próximas')}</div>`)}
    ${kc('swap', 'Recorrentes por mês', mb(recMes), `<span class="pill">${SERIES.filter(s => s.st === 'ativa').length} séries</span>`, `${O.filter(aberto).length} pendentes até ${fd(OBL_FIM)}`, `<div style="margin-top:8px">${kl('rec', 'Ver recorrentes')}</div>`)}
    ${kc('up', `Pago em ${MESL[+k.slice(5) - 1]}`, mb(pagoMes), `<span class="pill up">${O.filter(o => o.st === 'paga').length} pagas</span>`, 'pagamentos registrados no mês', `<div style="margin-top:8px">${kl('pagas', 'Ver pagas')}</div>`)}
    ${kc('bell', 'Vencidas', `<span class="${venc.length ? 'down' : ''}">${venc.length}</span>`, venc.length ? `<span class="pill down">atenção</span>` : '', `${mb(sum(venc, o => conv(o.rest, o.m)))} em aberto`, `<div style="margin-top:8px">${kl('venc', 'Ver vencidas')}</div>`)}
  </div>
  <div class="bento gap">
    <section class="panel c8"><header><div><h2>Contas por mês</h2><span class="note">valor das obrigações por categoria e mês de vencimento</span></div></header>${chart('pagm', CH.get('pagm'), 300)}<div class="legend">${keysC.map((c, i) => `<span><span class="sw" style="background:${ccol(c, i)}"></span>${esc(cname(c))}</span>`).join('')}</div></section>
    <section class="panel c4 qf"><header><div><h2>Filtros rápidos</h2><span class="note">valem para as listas abaixo</span></div></header>
      <label>Categoria${sel('cat', catOpts('despesa').concat([['fatura', 'Pagamento de fatura']]), 'Todas as categorias')}</label><label>Status${sel('st', ['a vencer', 'prevista', 'parcialmente paga', 'vencida', 'paga', 'cancelada'].map(s => [s, s]), 'Todos os status')}</label><label>Conta${sel('conta', accOpts(), 'Todas as contas')}</label>
      <div class="row" style="flex-wrap:nowrap"><label>De<input type="date" name="de" data-chg="pagF" value="${u.de}"></label><label>Até<input type="date" name="ate" data-chg="pagF" value="${u.ate}"></label></div>
      <label>Ordenar por<select data-chg="pagF" name="sort"><option value="venc">Vencimento</option><option value="valor" ${u.sort === 'valor' ? 'selected' : ''}>Valor</option></select></label></section>
  </div>
  <div class="gap tabc">${tabs('pagTab', u.tab, [['prox', 'Próximas', O.filter(o => aberto(o) && o.venc >= HOJE).length], ['venc', 'Vencidas', venc.length], ['pagas', 'Pagas', O.filter(o => o.st === 'paga').length], ['rec', 'Recorrentes', SERIES.length], ['cal', 'Calendário']])}</div>
  <section class="panel">${u.tab === 'rec' ? `<header><h2>Recorrências</h2></header>${vSeries()}` : u.tab === 'cal' ? calVenc(O) : `<header><div><h2>${{ prox: 'Próximas contas', venc: 'Contas vencidas', pagas: 'Contas pagas' }[u.tab]}</h2><span class="note">${{ prox: 'Vencem a partir de hoje', venc: 'Venceram e ainda têm valor em aberto', pagas: 'Pagamentos já registrados' }[u.tab]}</span></div></header>
  ${L.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Conta</th><th>Categoria</th><th>Vencimento</th><th class="n">Valor</th><th class="n">Pago</th><th>Conta prevista</th><th>Status</th><th></th></tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>` : empty('Nada por aqui', u.tab === 'venc' ? 'Nenhuma obrigação vencida.' : 'Ajuste os filtros.')}`}</section>`;
}

/* ================= RELATÓRIOS: visão geral ================= */
function vRel() {
  if (UI.rel.tab !== 'geral') return relClassic();
  const u = UI.rel, ms = relMonths(), gen = `${fd(HOJE)} às ${hora()}`, gg = u.gg || 'mensal';
  const grpOf = g => { const s0 = u.gran; u.gran = g; const r = relGroups(ms); u.gran = s0; return r; };
  const GG = grpOf(gg), R = GG.map(([, f, t]) => receitas(f, t)), D = GG.map(([, f, t]) => despesas(f, t));
  CH.set('og1', el => sbars(el, { labels: GG.map(g => g[0]), stacked: false, series: [{ name: 'Receitas', color: 'var(--p0)', vals: R }, { name: 'Despesas', color: 'var(--p1)', vals: D }] }));
  const f0 = ms[0] + '-01', t0 = monthEnd(ms.at(-1)) > HOJE ? HOJE : monthEnd(ms.at(-1)), cr = {};
  txIn(f0, t0, isDesp).forEach(t => cr[t.cat] = (cr[t.cat] || 0) - tv(t)); const cats = Object.entries(cr).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]), ct = sum(cats, x => x[1]);
  CH.set('og2', el => donut(el, { items: cats.map(([c, v]) => ({ label: catOf(c).nome, v, color: `var(--p${catOf(c).c})` })), label: 'Despesas', onClick: i => goTx({ cat: cats[i][0], de: f0, ate: t0 }) }));
  const mR = ms.map(k => receitas(k + '-01', monthEnd(k))), mD = ms.map(k => despesas(k + '-01', monthEnd(k))), acc = []; mR.reduce((s, r, i) => (acc[i] = s + r - mD[i]), 0);
  const meta = ms.map((_, i) => sum(mR.slice(0, i + 1)) * u.metaPoup / 100);
  CH.set('og3', el => lines(el, { labels: ms.map(fmes), series: [{ name: 'Poupança acumulada', color: 'var(--p0)', vals: acc }, { name: `Meta de ${u.metaPoup}% das receitas`, color: 'var(--p1)', vals: meta, dash: true }] }));
  const gm = u.gm || 'todas', all = [{ k: 'receitas', name: 'Receitas', color: 'var(--p2)', vals: mR }, { k: 'despesas', name: 'Despesas', color: 'var(--p1)', vals: mD }, { k: 'resultado', name: 'Resultado', color: 'var(--p3)', vals: mR.map((r, i) => r - mD[i]) }];
  CH.set('og4', el => lines(el, { labels: ms.map(fmes), series: all.filter(s => gm === 'todas' || s.k === gm), area: gm !== 'todas' }));
  const sg = sum(mR) ? (sum(mR) - sum(mD)) / sum(mR) : 0;
  const rows = [['mês', 'receitas', 'despesas', 'resultado', 'poupança acumulada'], ...ms.map((k, i) => [fmes(k), r2(mR[i]), r2(mD[i]), r2(mR[i] - mD[i]), r2(acc[i])])];
  REL_DATA = { rows, params: `${fmesL(ms[0])} a ${fmesL(ms.at(-1))}`, gen, titulo: 'Visão geral' };
  const mSel = n => `<select data-chg="relF" name="${n}">${MONTHS.map(k => `<option value="${k}" ${u[n] === k ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>`;
  return `<div class="ph"><div><h1>Relatórios</h1><p>Análises a partir dos registros dos módulos. Relatórios não criam nem alteram lançamentos.</p></div><div class="row"><button class="btn" data-act="relCopy">${ic('copy', 18)} Copiar CSV</button><button class="btn" data-act="relShare">Compartilhar resumo</button></div></div>
  ${tabs('relTab', u.tab, [['geral', 'Visão geral'], ...REL_TABS])}
  <div class="filters"><label>De${mSel('ini')}</label><label>Até${mSel('fim')}</label><label>Meta de poupança (%)<input type="number" name="metaPoup" data-chg="relF" value="${u.metaPoup}" min="0" max="100" step="1"></label></div>
  <p class="note" style="margin:0 0 14px">Gerado em ${gen} · ${fmesL(ms[0])} a ${fmesL(ms.at(-1))} · Valores em ${SETTINGS.base}</p>
  <div class="bento">
    <section class="panel c6"><header><div><h2>Receitas × despesas</h2><span class="note">compare entradas e saídas ao longo do tempo</span></div></header>${seg('relGG', gg, [['mensal', 'Mensal'], ['trimestral', 'Trimestral'], ['anual', 'Anual']])}${chart('og1', CH.get('og1'), 230)}<div class="legend"><span>${sw(0)}Receitas</span><span>${sw(1)}Despesas</span></div></section>
    <section class="panel c6"><header><div><h2>Despesas por categoria</h2><span class="note">distribuição no período · clique para ver as transações</span></div></header>
      ${cats.length ? `<div class="dsplit">${chart('og2', CH.get('og2'), 220)}<div class="list">${cats.slice(0, 7).map(([c, v]) => `<button class="li cl" data-act="relCatAll" data-c="${c}"><span class="pc" style="--c:var(--p${catOf(c).c})">${pct(v / ct, 0)}</span><span class="t">${esc(catOf(c).nome)}</span><span class="n">${mb(v)}</span></button>`).join('')}</div></div>` : empty('Sem despesas no período')}</section>
    <section class="panel c6"><header><div><h2>Evolução da poupança <span class="pill ${sg >= u.metaPoup / 100 ? 'up' : 'down'}">${pct(sg, 1)}</span></h2><span class="note">resultado acumulado × meta de poupança</span></div></header>${chart('og3', CH.get('og3'), 230)}<div class="legend"><span>${sw(0)}Poupança acumulada</span><span>${sw(1)}Meta de ${u.metaPoup}% das receitas</span></div></section>
    <section class="panel c6"><header><div><h2>Tendências financeiras</h2><span class="note">padrões mês a mês</span></div></header>${seg('relGM', gm, [['todas', 'Todas'], ['receitas', 'Receitas'], ['despesas', 'Despesas'], ['resultado', 'Resultado']])}${chart('og4', CH.get('og4'), 230)}<div class="legend">${all.filter(s => gm === 'todas' || s.k === gm).map(s => `<span><span class="sw" style="background:${s.color}"></span>${s.name}</span>`).join('')}</div></section>
  </div>${relTable(rows)}`;
}
ACT.relCatAll = d => { const ms = relMonths(), t = monthEnd(ms.at(-1)); goTx({ cat: d.c, de: ms[0] + '-01', ate: t > HOJE ? HOJE : t }); };
ACT.relGG = d => { UI.rel.gg = d.v; render(); };
ACT.relGM = d => { UI.rel.gm = d.v; render(); };
