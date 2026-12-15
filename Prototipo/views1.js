/* Módulos: Dashboard, Contas e carteiras, Cartões, Transações e extratos */

/* ================= DASHBOARD ================= */
const PER_OPTS = [['semana', 'Semana'], ['mes', 'Mês'], ['mespassado', 'Mês anterior'], ['trimestre', 'Trimestre'], ['ano', 'Ano'], ['custom', 'Personalizado']];
function periodCtl(u, act, chg) {
  return `<div class="row">${seg(act, u.per, PER_OPTS)}${u.per === 'custom' ? `<input type="date" name="cf" value="${u.cf || HOJE.slice(0, 8) + '01'}" data-chg="${chg}" aria-label="Início do período" style="width:auto;min-height:38px"><input type="date" name="ct" value="${u.ct || HOJE}" data-chg="${chg}" aria-label="Fim do período" style="width:auto;min-height:38px">` : ''}</div>`;
}
function goTx(f) { Object.assign(UI.tx, TXF0, { tab: 'lanc', lim: 60 }, f); UI.tx.sel.clear(); go('transacoes'); }

function vDash() {
  const u = UI.dash, P = period(u.per, u.cf, u.ct), ids = u.contas || contasDisp();
  const R = receitas(P.f, P.to), D = despesas(P.f, P.to), Rp = P.cmp ? receitas(P.pf, P.pt) : null, Dp = P.cmp ? despesas(P.pf, P.pt) : null;
  const res = R - D, resp = P.cmp ? Rp - Dp : null, tx = R ? res / R : NaN, txp = P.cmp && Rp ? resp / Rp : null;
  const nw = netWorthAt(P.to), nwp = P.cmp ? netWorthAt(P.pt) : null;
  const disp = saldoTotal(P.to, ids), dispp = P.cmp ? saldoTotal(P.pt, ids) : null;
  const inv = P.to >= HOJE ? invTotal() : invAt(P.to), invp = P.cmp ? invAt(P.pt) : null;
  const h = health();
  const mR = MONTHS.map(k => receitas(k + '-01', monthEnd(k))), mD = MONTHS.map(k => despesas(k + '-01', monthEnd(k)));
  const sp = {
    R: spark(mR), D: spark(mD, 'var(--p1)'), res: spark(mR.map((r, i) => r - mD[i])), tx: spark(mR.map((r, i) => r ? (r - mD[i]) / r : 0)),
    disp: spark(MONTHS.map(k => saldoTotal(monthEnd(k), ids))), inv: spark([...INV_HIST.mercado.slice(0, -1), invTotal()], 'var(--p3)'),
  };
  const cmpTxt = P.cmp ? `Comparado a ${P.plabel}${P.parcial ? ' (dados parciais: histórico desde 1 jul 2026)' : ''}` : 'Sem período anterior equivalente com dados para comparar';
  const kpi = (l, v, d, s, extra = '') => `<div class="kpi"><span class="l">${l}</span><span class="v">${v}</span><span class="d">${d}</span>${s || ''}${extra}</div>`;
  const nIds = ids.length, nAll = contasDisp().length;
  const k = [
    kpi('Saldo disponível', mb(disp), delta(disp, dispp), sp.disp, `<button class="btn link sm" data-act="dashContas" style="align-self:flex-start;white-space:normal;text-align:left;margin-top:4px">${nIds === nAll ? 'Todas as contas disponíveis' : `${nIds} de ${nAll} contas`} · alterar</button>`),
    kpi('Receitas do período', mb(R), delta(R, Rp), sp.R),
    kpi('Despesas do período', mb(D), delta(D, Dp, true), sp.D),
    kpi('Resultado do período', `<span class="${res >= 0 ? '' : 'down'}">${mb(res)}</span>`, delta(res, resp), sp.res),
    kpi('Taxa de poupança', pct(tx), txp == null ? '<span class="mut">sem dados para comparar</span>' : delta(tx * 100, txp * 100, false, v => num(v, 1) + ' p.p.', false), sp.tx),
    kpi('Investimentos a mercado', mb(inv), invp == null ? '<span class="mut">sem dados para comparar</span>' : delta(inv, invp), sp.inv),
    `<button class="kpi" data-act="health"><span class="l">Saúde financeira</span><span class="v">${h.score}<span class="mut" style="font-size:15px"> /100 · ${h.label}</span></span><span class="d">4 critérios, ${h.base}</span>${bar(h.score / 100, h.score >= 75 ? '' : h.score >= 50 ? 'warn' : 'err')}<span class="d" style="margin-top:6px;color:var(--acc)">Ver critérios</span></button>`,
  ];
  const cf = cashflow(P.f, P.to, P.bucket);
  CH.set('cf', el => bars(el, {
    labels: cf.ks.map(x => bucketLabel(x, P.bucket)), series: [{ name: 'Entradas', color: 'var(--p0)', vals: cf.ent }, { name: 'Saídas', color: 'var(--p1)', vals: cf.sai }],
    tips: i => { const [a, b] = bucketRange(cf.ks[i], P.bucket, P.f, P.to); const top = T.filter(t => ACTIVE(t) && t.conta && t.d >= a && t.d <= b && !OWN.includes(t.tipo)).sort((x, y) => Math.abs(tv(y)) - Math.abs(tv(x))).slice(0, 3); return `${bucketLabel(cf.ks[i], P.bucket)}\nEntradas: ${mb(cf.ent[i])}\nSaídas: ${mb(cf.sai[i])}${top.length ? '\n— ' + top.map(t => `${t.desc}: ${money(t.v, t.m)}`).join('\n— ') : ''}\nClique para ver as transações`; },
    onClick: i => { const [a, b] = bucketRange(cf.ks[i], P.bucket, P.f, P.to); goTx({ de: a, ate: b }); },
  }));
  const mode = u.cat, rows = {};
  for (const t of txIn(P.f, P.to, mode === 'despesa' ? isDesp : t => t.tipo === 'receita')) rows[t.cat] = (rows[t.cat] || 0) + (mode === 'despesa' ? -tv(t) : tv(t));
  const cats = Object.entries(rows).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]), ctot = sum(cats, x => x[1]);
  CH.set('catd', el => donut(el, { items: cats.map(([c, v]) => ({ label: catOf(c).nome, v, color: `var(--p${catOf(c).c})` })), onClick: i => goTx({ cat: cats[i][0], de: P.f, ate: P.to }) }));
  const obl = obligations().filter(o => ['vencida', 'a vencer', 'parcialmente paga'].includes(o.st)).slice(0, 5);
  const bi = budgetInfo(HOJE.slice(0, 7)), orcs = bi ? bi.rows.filter(r => r.p >= bi.b.alertas[0] / 100).sort((a, b) => b.p - a.p) : [];
  const goals = GOALS.filter(g => !g.arq).map(g => [g, goalInfo(g)]);
  const recent = T.filter(t => t.d <= HOJE).sort((a, b) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id)).slice(0, 8);
  const ctot2 = nw.contas + nw.inv;
  return `
  <div class="ph"><div><h1>Dashboard</h1><p>${esc(P.label)} · ${esc(cmpTxt)}</p></div>${periodCtl(u, 'dper', 'dcust')}</div>
  <div class="row" style="margin-bottom:18px">
    <button class="btn pri" data-act="newTx">${ic('plus', 18)} Adicionar transação</button>
    <button class="btn" data-act="newTrf">${ic('swap', 18)} Transferir entre contas</button>
    <button class="btn" data-act="newImp">${ic('up', 18)} Importar extrato</button>
    <button class="btn" data-act="newBill">${ic('pagar', 18)} Conta a pagar</button>
    <button class="btn" data-act="newGoal">${ic('metas', 18)} Criar meta</button>
    <button class="btn" data-act="nav" data-v="relatorios">${ic('rel', 18)} Relatórios</button>
  </div>
  <section class="hero">
    <div class="nw">
      <span class="l">Patrimônio financeiro líquido em ${fd(P.to)}</span>
      <span class="big">${mb(nw.total)}</span>
      <span style="font-size:14px">${nwp ? delta(nw.total, nwp.total) + ` em relação a ${fd(P.pt)}` : 'Sem dados do período anterior para comparar'}</span>
      <div class="comp">
        <div class="r"><span>Saldo em contas</span><b>${mb(nw.contas)}</b>${bar(nw.contas / ctot2, 'x')}</div>
        <div class="r"><span>Investimentos a mercado</span><b>${mb(nw.inv)}</b>${bar(nw.inv / ctot2, 'x')}</div>
        <div class="r"><span>Faturas e parcelas a pagar</span><b>− ${mb(nw.div)}</b>${bar(nw.div / ctot2, 'x')}</div>
      </div>
      <details><summary>Como o patrimônio é calculado</summary><p style="margin:6px 0 0">Soma o saldo de todas as contas ativas e o valor de mercado das posições, e subtrai faturas em aberto e parcelas futuras de cartões. Metas e carteiras não somam valor: só indicam a finalidade de um dinheiro já contado. Valores em dólar convertidos a ${num(FX.USD)} BRL/USD (${esc(FXINFO.fonte)}, ${fd(FXINFO.data)}).</p></details>
    </div>
    <div class="panel">
      <header><h2>Fluxo de caixa consolidado</h2><div class="legend" style="margin:0"><span>${sw(0)}Entradas</span><span>${sw(1)}Saídas</span></div></header>
      ${cf.ks.length ? chart('cf', CH.get('cf'), 230) : empty('Sem movimentações no período')}
      <div class="aux"><div>Saldo inicial<b>${mb(cf.ini)}</b></div><div>Entradas<b class="up">${mb(sum(cf.ent))}</b></div><div>Saídas<b class="down">${mb(sum(cf.sai))}</b></div><div>Saldo final<b>${mb(cf.fim)}</b></div></div>
      <p class="note" style="margin:10px 0 0">Movimentação das contas por ${P.bucket}. ${mb(cf.trf)} em transferências e aportes entre contas próprias ficaram fora de entradas e saídas. Compras no crédito entram quando a fatura é paga.</p>
    </div>
  </section>
  <div class="kpis gap">${k.join('')}</div>
  <div class="g2 gap">
    <section class="panel">
      <header><h2>${mode === 'despesa' ? 'Despesas' : 'Receitas'} por categoria</h2>${seg('dcat', mode, [['despesa', 'Despesas'], ['receita', 'Receitas']])}</header>
      ${cats.length ? `<div class="g2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));align-items:center">${chart('catd', CH.get('catd'), 210)}
      <div class="list">${cats.slice(0, 8).map(([c, v]) => `<button class="li" data-act="goCat" data-c="${c}"><span class="t">${sw(catOf(c).c)}${esc(catOf(c).nome)}</span><span class="n">${mb(v)} <span class="mut">${pct(v / ctot, 0)}</span></span></button>`).join('')}</div></div>` : empty('Nada registrado no período', 'Ajuste o período ou adicione transações.')}
    </section>
    <div style="display:grid;gap:16px;align-content:start">
      <section class="panel"><header><h2>Contas a vencer</h2><button class="btn link sm" data-act="nav" data-v="pagar">Ver todas</button></header>
        ${obl.length ? `<div class="list">${obl.map(o => `<button class="li" data-act="nav" data-v="pagar"><span><span class="t">${esc(o.nome)}</span><br><span class="s">${fd(o.venc)} · ${esc(accOf(o.conta)?.nome || '')}</span></span><span class="n">${mb(o.rest)}<br>${badge(o.st)}</span></button>`).join('')}</div>` : empty('Nenhum vencimento próximo')}
      </section>
      <section class="panel"><header><h2>Orçamentos de ${MESL[+HOJE.slice(5, 7) - 1]} em alerta</h2><button class="btn link sm" data-act="nav" data-v="orcamentos">Abrir</button></header>
        ${orcs.length ? orcs.map(r => `<div style="margin-bottom:12px"><div class="row sp" style="font-size:14px"><span>${sw(catOf(r.c).c)}${esc(catOf(r.c).nome)}</span><span class="n">${mb(r.g)} de ${mb(r.plan)} · <b class="${r.st === 'excedido' ? 'down' : 'warnc'}">${pct(r.p, 0)}</b></span></div>${bar(r.p)}</div>`).join('') : empty('Todas as categorias dentro do limite')}
      </section>
    </div>
  </div>
  <div class="g2 gap">
    <section class="panel"><header><h2>Transações recentes</h2><button class="btn link sm" data-act="nav" data-v="transacoes">Ver todas</button></header>
      <div class="tbl"><table class="stack"><thead><tr><th>Descrição</th><th>Categoria</th><th>Conta ou cartão</th><th>Data</th><th class="n">Valor</th><th>Status</th></tr></thead><tbody>
      ${recent.map(t => `<tr class="click" data-act="txOpen" data-id="${t.id}"><td>${esc(t.desc)}</td><td>${esc(catOf(t.cat).nome)}</td><td>${esc(srcName(t))}</td><td>${fdm(t.d)}</td><td class="n ${t.v > 0 ? 'up' : ''}">${money(t.v, t.m)}</td><td>${badge(t.st)}</td></tr>`).join('')}</tbody></table></div>
    </section>
    <div style="display:grid;gap:16px;align-content:start">
      <section class="panel"><header><h2>Metas</h2><button class="btn link sm" data-act="nav" data-v="metas">Abrir</button></header>
        ${goals.map(([g, i]) => `<div style="margin-bottom:12px"><div class="row sp" style="font-size:14px"><span>${esc(g.nome)} ${badge(i.st)}</span><span class="n">${mb(i.res)} de ${mb(g.alvo)}</span></div>${bar(i.p, i.st === 'em risco' || i.st === 'atrasada' ? 'warn' : 'x')}</div>`).join('')}
      </section>
      <section class="panel"><header><h2>Atividades recentes</h2><button class="btn link sm" data-act="cfgTab" data-v="seg">Registro completo</button></header>
        <div class="list">${AUDIT.slice(0, 6).map(a => `<div class="li"><span><span class="t">${esc(a.a)}</span><br><span class="s">${esc(a.r)}</span></span><span class="s n">${fdm(a.d)} ${a.h}</span></div>`).join('')}</div>
      </section>
    </div>
  </div>`;
}
function srcName(t) { const c = t.cartao && cardOf(t.cartao), a = t.conta && accOf(t.conta); return c && c.mod === 'credito' ? `${c.nome} ••${c.fim}` : c ? `${a ? a.nome : ''} (débito ••${c.fim})` : a ? a.nome : '—'; }
ACT.dper = d => { UI.dash.per = d.v; render(); };
ACT.dcust = (d, el) => { UI.dash[el.name] = el.value; render(); };
ACT.dcat = d => { UI.dash.cat = d.v; render(); };
ACT.goCat = d => { const u = UI.dash, P = period(u.per, u.cf, u.ct); goTx({ cat: d.c, de: P.f, ate: P.to }); };
ACT.nav = d => go(d.v);
ACT.health = () => {
  const h = health();
  modal({ title: `Saúde financeira: ${h.score}/100`, cancel: 'Fechar', body: `<p class="note" style="margin-top:0">Quatro critérios com o mesmo peso (25 pontos cada), calculados com a ${h.base}. A pontuação cresce linearmente até a meta de cada critério. Pesos e fórmulas definitivos ainda são um ponto em aberto da especificação.</p>
    <div class="tbl"><table class="stack"><thead><tr><th>Critério</th><th>Situação atual</th><th>Referência</th><th class="n">Pontos</th></tr></thead><tbody>
    ${h.crit.map(c => `<tr><td>${esc(c.n)}<span class="sub">${esc(c.det)}</span></td><td>${esc(c.v)}</td><td>${esc(c.meta)}</td><td class="n"><b>${num(c.pts, 1)}</b> / 25</td></tr>`).join('')}
    <tr><td colspan="3"><b>Total</b></td><td class="n"><b>${h.score}</b> / 100</td></tr></tbody></table></div>` });
};
ACT.dashContas = () => {
  const sel = UI.dash.contas || contasDisp();
  modal({ title: 'Contas no saldo disponível', okLabel: 'Aplicar', body: `<p class="note" style="margin-top:0">Escolha as contas somadas no saldo disponível. Limites de crédito nunca entram nesse valor.</p>${ACCOUNTS.filter(a => a.st === 'ativa').map(a => `<label class="ck"><input type="checkbox" name="c_${a.id}" ${sel.includes(a.id) ? 'checked' : ''}> ${esc(a.nome)} <span class="mut">· ${money(saldo(a.id), a.m)}${a.tipo === 'investimento' ? ' · conta de investimento' : ''}</span></label>`).join('')}`,
    ok: v => { const ids = Object.keys(v).filter(k => k.startsWith('c_')).map(k => k.slice(2)); if (!ids.length) return 'Selecione ao menos uma conta.'; UI.dash.contas = ids; } });
};

/* ================= CONTAS E CARTEIRAS ================= */
function vContas() {
  const u = UI.contas;
  const list = ACCOUNTS.filter(a => (!u.inst || a.inst === u.inst) && (!u.tipo || a.tipo === u.tipo) && (!u.m || a.m === u.m) && (!u.st || a.st === u.st));
  const ativos = ACCOUNTS.filter(a => a.st !== 'arquivada'), tot = saldoTotal(), k = HOJE.slice(0, 7);
  const flow = id => { let e = 0, s = 0; for (const t of txIn(k + '-01', HOJE, t => t.conta === id)) t.v > 0 ? e += t.v : s -= t.v; return [e, s]; };
  CH.set('accev', el => lines(el, { labels: MONTHS.map(fmes), series: [{ name: 'Saldo consolidado', color: 'var(--p0)', vals: MONTHS.map(m => saldoTotal(monthEnd(m) > HOJE ? HOJE : monthEnd(m))) }], zero: false }));
  const insts = [...new Set(ACCOUNTS.map(a => a.inst))];
  const multi = {}; WALLETS.forEach(w => w.contas.forEach(c => multi[c] = (multi[c] || 0) + 1));
  return `
  <div class="ph"><div><h1>Contas e carteiras</h1><p>Saldo consolidado de ${mb(tot)} em ${ativos.length} contas ativas.</p></div>
    <div class="row"><button class="btn pri" data-act="accEdit">${ic('plus', 18)} Nova conta</button><button class="btn" data-act="newTrf">${ic('swap', 18)} Transferir</button><button class="btn" data-act="newImp">${ic('up', 18)} Importar extrato</button></div></div>
  <div class="g2">
    <section class="panel"><header><h2>Saldo por conta</h2><span class="note">em ${SETTINGS.base}</span></header>
      ${ativos.map(a => { const v = conv(saldo(a.id), a.m); return `<div style="margin-bottom:12px"><div class="row sp" style="font-size:14px"><span>${esc(a.nome)} <span class="mut">· ${esc(a.inst)}</span></span><span class="n"><b>${mb(v)}</b>${a.m !== SETTINGS.base ? ` <span class="mut">(${money(saldo(a.id), a.m)})</span>` : ''}</span></div>${bar(v / tot, 'x')}</div>`; }).join('')}
      <p class="note" style="margin:4px 0 0">Conversão a ${num(FX.USD)} BRL/USD · ${esc(FXINFO.fonte)} · ${fd(FXINFO.data)}. Limites de cartão não entram no saldo.</p>
    </section>
    <section class="panel"><header><h2>Evolução do saldo consolidado</h2><span class="note">fim de cada mês</span></header>${chart('accev', CH.get('accev'), 250)}</section>
  </div>
  <section class="gap2">
    <div class="row sp" style="margin-bottom:10px"><h2 style="margin:0">Contas</h2></div>
    <div class="filters">
      <label>Instituição<select data-chg="accF" name="inst"><option value="">Todas</option>${insts.map(i => `<option ${u.inst === i ? 'selected' : ''}>${esc(i)}</option>`).join('')}</select></label>
      <label>Tipo<select data-chg="accF" name="tipo"><option value="">Todos</option>${Object.entries(ACC_TIPOS).map(([v, l]) => `<option value="${v}" ${u.tipo === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Moeda<select data-chg="accF" name="m"><option value="">Todas</option>${['BRL', 'USD', 'EUR'].map(m => `<option ${u.m === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <label>Status<select data-chg="accF" name="st"><option value="">Todos</option>${['ativa', 'inativa', 'arquivada'].map(m => `<option ${u.st === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    </div>
    ${list.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Conta</th><th>Tipo</th><th>Moeda</th><th class="n">Saldo atual</th><th class="n">Entradas no mês</th><th class="n">Saídas no mês</th><th>Status</th></tr></thead><tbody>
    ${list.map(a => { const [e, s] = flow(a.id); return `<tr class="click" data-act="accOpen" data-id="${a.id}"><td><b>${esc(a.nome)}</b><span class="sub">${esc(a.inst)}${a.ident ? ' · ' + esc(a.ident) : ''}</span></td><td>${ACC_TIPOS[a.tipo]}</td><td>${a.m}</td><td class="n"><b>${money(saldo(a.id), a.m)}</b></td><td class="n up">${money(e, a.m)}</td><td class="n">${money(s, a.m)}</td><td>${badge(a.st)}</td></tr>`; }).join('')}</tbody></table></div>` : empty('Nenhuma conta com esses filtros', 'Limpe os filtros para ver todas.')}
  </section>
  <section class="gap2">
    <div class="row sp" style="margin-bottom:6px"><h2 style="margin:0">Carteiras</h2><button class="btn" data-act="walletEdit">${ic('plus', 18)} Nova carteira</button></div>
    <p class="note" style="margin:0 0 12px">Carteiras agrupam contas para organização. O saldo vem das contas associadas e nunca é somado de novo ao patrimônio.</p>
    <div class="g3">${WALLETS.map(w => { const v = sum(w.contas, c => conv(saldo(c), accOf(c).m)); return `<button class="panel" style="text-align:left;border:0;cursor:pointer;display:flex;flex-direction:column;gap:6px" data-act="walletEdit" data-id="${w.id}">
      <span class="row" style="font-weight:600">${sw(w.c)}${esc(w.nome)}</span><span class="note">${esc(w.desc)}</span><span style="font:600 22px/1.2 var(--f)">${mb(v)}</span>
      <span class="chips">${w.contas.map(c => `<span class="chipx">${esc(accOf(c).nome)}${multi[c] > 1 ? ' · em ' + multi[c] + ' carteiras' : ''}</span>`).join('')}</span></button>`; }).join('')}</div>
  </section>`;
}
ACT.accF = (d, el) => { UI.contas[el.name] = el.value; render(); };
ACT.accOpen = d => accDrawer(d.id);
function accDrawer(id) {
  const a = accOf(id);
  drawer(a.nome, () => {
    const s = saldo(a.id), al = alocado(a.id);
    const L = T.filter(t => t.conta === a.id && t.st !== 'previsto').sort((x, y) => x.d.localeCompare(y.d) || x.id.localeCompare(y.id));
    let run = a.si; const rows = L.map(t => { if (ACTIVE(t)) run += t.v; return { t, run: r2(run) }; }).reverse().slice(0, 25);
    CH.set('accd', el => lines(el, { labels: MONTHS.map(fmes), series: [{ name: 'Saldo', color: 'var(--p0)', vals: MONTHS.map(m => saldo(a.id, monthEnd(m) > HOJE ? HOJE : monthEnd(m))) }], fmt: v => money(v, a.m), zero: false }));
    return `<div class="big">${money(s, a.m)}</div>${a.m !== SETTINGS.base ? `<p class="note">${mb(conv(s, a.m))} a ${num(FX[a.m])} BRL/${a.m} (${fd(FXINFO.data)})</p>` : ''}
    <div class="row" style="margin:14px 0 18px"><button class="btn sm" data-act="accEdit" data-id="${a.id}">Editar</button><button class="btn sm" data-act="accAdj" data-id="${a.id}">Ajustar saldo</button><button class="btn sm" data-act="newTrf" data-de="${a.id}">Transferir</button><button class="btn sm" data-act="newImp" data-conta="${a.id}">Importar extrato</button><button class="btn sm" data-act="accTx" data-id="${a.id}">Todas as transações</button><button class="btn sm ${a.st === 'arquivada' ? '' : 'danger'}" data-act="accArch" data-id="${a.id}">${a.st === 'arquivada' ? 'Reativar' : 'Arquivar'}</button></div>
    <dl class="kv"><dt>Instituição</dt><dd>${esc(a.inst)}</dd><dt>Tipo</dt><dd>${ACC_TIPOS[a.tipo]}</dd><dt>Moeda</dt><dd>${a.m}</dd><dt>Identificador</dt><dd>${esc(a.ident || '—')}</dd>
    <dt>Saldo inicial</dt><dd>${money(a.si, a.m)} em ${fd(a.ref)}</dd><dt>Alocado em metas</dt><dd>${money(al, a.m)} · livre ${money(s - al, a.m)}</dd><dt>Status</dt><dd>${badge(a.st)}</dd></dl>
    <h3 class="gap2">Evolução do saldo</h3>${chart('accd', CH.get('accd'), 180)}
    <h3 class="gap2">Extrato</h3>${rows.length ? `<div class="tbl"><table><thead><tr><th>Data</th><th>Descrição</th><th class="n">Valor</th><th class="n">Saldo</th></tr></thead><tbody>${rows.map(({ t, run }) => `<tr class="click ${ACTIVE(t) ? '' : 'canc'}" data-act="txOpen" data-id="${t.id}"><td>${fdm(t.d)}</td><td><span class="ds">${esc(t.desc)}</span>${ACTIVE(t) ? '' : ` <span class="sub">${t.st} — fora do saldo</span>`}</td><td class="n ${t.v > 0 ? 'up' : ''}">${money(t.v, t.m)}</td><td class="n">${money(run, a.m)}</td></tr>`).join('')}</tbody></table></div><p class="note">Mostrando os 25 lançamentos mais recentes. Saldo calculado a partir do saldo inicial e dos lançamentos confirmados.</p>` : empty('Sem lançamentos')}
    <h3 class="gap2">Histórico de saldo inicial e ajustes</h3>${a.ajustes.length ? `<div class="list">${a.ajustes.map(j => `<div class="li"><span><span class="t">${esc(j.tipo)}: ${money(j.v, a.m)}</span><br><span class="s">${esc(j.motivo)}</span></span><span class="s">${fd(j.d)}</span></div>`).join('')}</div>` : '<p class="note">Nenhum ajuste registrado.</p>'}`;
  });
}
ACT.accTx = d => { if (DR) DR.el.close(); goTx({ conta: d.id }); };
ACT.accEdit = d => {
  const a = d.id ? accOf(d.id) : null;
  modal({ title: a ? 'Editar conta' : 'Nova conta', body: `<div class="fields">${F('Nome ou apelido', 'nome', { val: a?.nome, req: true })}${F('Instituição financeira', 'inst', { val: a?.inst, req: true })}
    ${F('Tipo de conta', 'tipo', { val: a?.tipo || 'corrente', opts: Object.entries(ACC_TIPOS) })}${F('Moeda', 'm', { val: a?.m || 'BRL', opts: ['BRL', 'USD', 'EUR'], attrs: a ? 'disabled' : '' })}
    ${F('Saldo inicial', 'si', { type: 'number', val: a?.si ?? 0, req: true })}${F('Data de referência do saldo', 'ref', { type: 'date', val: a?.ref || HOJE, req: true })}
    ${F('Identificador (opcional)', 'ident', { val: '', hint: a?.ident ? `Atual: ${esc(a.ident)}. Deixe vazio para manter. Só os últimos dígitos são guardados.` : 'Só os últimos dígitos são guardados.' })}
    ${a ? F('Status', 'st', { val: a.st, opts: ['ativa', 'inativa', 'arquivada'] }) : ''}
    ${a ? F('Justificativa (obrigatória se mudar o saldo inicial)', 'motivo', { full: true }) : ''}</div>`,
    ok: v => {
      const si = nval(v.si); if (!v.nome.trim() || !v.inst.trim()) return 'Preencha nome e instituição.'; if (!isFinite(si)) return 'Informe um saldo inicial válido.';
      const ident = v.ident.trim() ? '••••' + v.ident.replace(/\s/g, '').slice(-4) : null;
      if (a) {
        if (Math.abs(si - a.si) > 0.005 || v.ref !== a.ref) { if (!v.motivo.trim()) return 'Informe a justificativa da mudança no saldo inicial.'; a.ajustes.unshift({ d: HOJE, tipo: 'Saldo inicial alterado', v: si, motivo: `${money(a.si, a.m)} → ${money(si, a.m)} · ${v.motivo}` }); log('Saldo inicial alterado', `${a.nome}: ${money(a.si, a.m)} → ${money(si, a.m)}`); }
        if (v.st === 'arquivada' && a.st !== 'arquivada' && Math.abs(saldo(a.id)) > 0.005) return 'Para arquivar, a conta precisa estar com saldo zero. Transfira o saldo antes.';
        Object.assign(a, { nome: v.nome.trim(), inst: v.inst.trim(), tipo: v.tipo, si, ref: v.ref, st: v.st, ident: ident || a.ident }); log('Edição', 'Conta ' + a.nome); toast('Conta atualizada.');
      } else { const n = { id: 'a' + (ACCOUNTS.length + 1) + Date.now() % 1000, nome: v.nome.trim(), inst: v.inst.trim(), tipo: v.tipo, m: v.m, si, ref: v.ref, ident: ident || '', st: 'ativa', ajustes: [] }; ACCOUNTS.push(n); log('Criação', 'Conta ' + n.nome); toast('Conta criada.'); }
    } });
};
ACT.accAdj = d => {
  const a = accOf(d.id), s = saldo(a.id);
  modal({ title: 'Ajustar saldo', okLabel: 'Registrar ajuste', body: `<p style="margin-top:0">Saldo calculado hoje: <b>${money(s, a.m)}</b>. Informe o saldo real; a diferença vira um lançamento de ajuste, com justificativa e trilha de auditoria.</p><div class="fields">${F('Saldo real', 'real', { type: 'number', val: s, req: true })}${F('Data', 'd', { type: 'date', val: HOJE, req: true })}${F('Justificativa', 'motivo', { req: true, full: true, type: 'textarea' })}</div>`,
    ok: v => { const real = nval(v.real); if (!isFinite(real)) return 'Informe o saldo real.'; if (!v.motivo.trim()) return 'A justificativa é obrigatória.'; const dif = r2(real - s); if (Math.abs(dif) < 0.005) return 'O saldo informado é igual ao calculado; nenhum ajuste é necessário.';
      addT({ d: v.d, desc: 'Ajuste de saldo', tipo: 'ajuste', v: dif, m: a.m, conta: a.id, cat: 'ajuste', obs: v.motivo.trim(), hist: [{ d: HOJE, h: hora(), a: 'Ajuste criado: ' + v.motivo.trim(), u: 'Você' }] });
      a.ajustes.unshift({ d: v.d, tipo: 'Ajuste', v: dif, motivo: v.motivo.trim() }); log('Ajuste de saldo', `${a.nome}: ${money(dif, a.m)} — ${v.motivo.trim()}`); toast('Ajuste registrado.'); } });
};
ACT.accArch = d => {
  const a = accOf(d.id);
  if (a.st === 'arquivada') { a.st = 'ativa'; log('Reativação', 'Conta ' + a.nome); toast('Conta reativada.'); commit(); return; }
  if (Math.abs(saldo(a.id)) > 0.005) { modal({ title: 'Não é possível arquivar', cancel: 'Entendi', body: `<p>${esc(a.nome)} ainda tem ${money(saldo(a.id), a.m)}. Transfira o saldo para outra conta antes de arquivar, para que o patrimônio continue correto.</p>` }); return; }
  modal({ title: 'Arquivar conta', okLabel: 'Arquivar', body: `<p>${esc(a.nome)} sai das listas e dos totais, mas o histórico de transações continua disponível.</p>`, ok: () => { a.st = 'arquivada'; log('Arquivamento', 'Conta ' + a.nome); toast('Conta arquivada.'); } });
};
ACT.walletEdit = d => {
  const w = d.id ? WALLETS.find(x => x.id === d.id) : null;
  modal({ title: w ? 'Editar carteira' : 'Nova carteira', body: `<div class="fields">${F('Nome', 'nome', { val: w?.nome, req: true })}${F('Cor', 'c', { val: w?.c ?? 4, opts: [[0, 'Verde-petróleo'], [1, 'Terracota'], [2, 'Violeta'], [3, 'Azul'], [4, 'Vermelho'], [5, 'Mostarda']] })}${F('Descrição', 'desc', { val: w?.desc, full: true })}</div>
    <h3 class="gap">Contas vinculadas</h3>${ACCOUNTS.filter(a => a.st === 'ativa').map(a => `<label class="ck"><input type="checkbox" name="c_${a.id}" ${w?.contas.includes(a.id) ? 'checked' : ''}> ${esc(a.nome)} <span class="mut">· ${money(saldo(a.id), a.m)}</span></label>`).join('')}
    <p class="note">Uma conta pode aparecer em mais de uma carteira para organização, mas seu saldo é contado uma única vez no patrimônio.</p>`,
    ok: v => { const contas = Object.keys(v).filter(k => k.startsWith('c_')).map(k => k.slice(2)); if (!v.nome.trim()) return 'Dê um nome à carteira.';
      if (w) Object.assign(w, { nome: v.nome.trim(), desc: v.desc, c: +v.c, contas }); else WALLETS.push({ id: 'w' + Date.now(), nome: v.nome.trim(), desc: v.desc, c: +v.c, contas }); log(w ? 'Edição' : 'Criação', 'Carteira ' + v.nome.trim()); } });
};

/* Transferência entre contas próprias */
ACT.newTrf = d => {
  modal({ title: 'Transferir entre contas próprias', okLabel: 'Transferir', body: `<div class="fields">${F('Conta de origem', 'de', { opts: accOpts(), val: d.de || 'a1' })}${F('Conta de destino', 'para', { opts: accOpts(), val: d.de === 'a2' ? 'a1' : 'a2' })}
    ${F('Valor enviado', 'v', { type: 'number', req: true, attrs: 'min="0.01"' })}${F('Data', 'd', { type: 'date', val: HOJE, req: true })}
    <div id="fxbox" class="fields full" style="grid-column:1/-1" hidden>${F('Cotação (destino por unidade de origem)', 'cot', { type: 'number', attrs: 'step="0.0001"' })}${F('Valor recebido no destino', 'vd', { type: 'number' })}</div>
    ${F('Tarifa (vira despesa)', 'taxa', { type: 'number', val: 0 })}${F('Descrição', 'desc', { val: 'Transferência entre contas', full: true })}</div>
    <p class="note">A transferência cria dois lançamentos vinculados pelo mesmo identificador. O valor não entra em receitas nem despesas.</p>`,
    onOpen: (dl, f) => {
      const upd = () => { const mo = accOf(f.de.value).m, md = accOf(f.para.value).m, box = $('#fxbox', dl); box.hidden = mo === md; if (mo !== md) { if (!f.cot.dataset.touched) f.cot.value = (FX[mo] / FX[md]).toFixed(4); const v = nval(f.v.value); if (isFinite(v) && !f.vd.dataset.touched) f.vd.value = r2(v * nval(f.cot.value)); } };
      f.addEventListener('input', e => { if (e.target.name === 'cot' || e.target.name === 'vd') e.target.dataset.touched = 1; if (e.target.name === 'cot') delete f.vd.dataset.touched; upd(); }); f.addEventListener('change', upd); upd();
    },
    ok: v => {
      const a = accOf(v.de), b = accOf(v.para), val = nval(v.v), taxa = nval(v.taxa) || 0;
      if (v.de === v.para) return 'Escolha contas de origem e destino diferentes.'; if (!(val > 0)) return 'Informe um valor maior que zero.';
      if (val + taxa > saldo(a.id) + 0.005) return `Saldo insuficiente em ${a.nome} (${money(saldo(a.id), a.m)}).`;
      let vd = val, obs = '';
      if (a.m !== b.m) { const cot = nval(v.cot); vd = nval(v.vd) || r2(val * cot); if (!(cot > 0) || !(vd > 0)) return 'Informe a cotação e o valor recebido.'; obs = `Cotação ${num(cot, 4)} ${b.m}/${a.m} · origem ${money(val, a.m)} · destino ${money(vd, b.m)}${taxa ? ' · tarifa ' + money(taxa, a.m) : ''}`; }
      const tid = 'TR-' + String(TRSEQ++).padStart(4, '0'), h = [{ d: HOJE, h: hora(), a: 'Transferência criada', u: 'Você' }];
      addT({ d: v.d, desc: v.desc, tipo: 'transferencia', v: -val, m: a.m, conta: a.id, cat: 'transf', tid, obs, hist: [...h] });
      addT({ d: v.d, desc: v.desc, tipo: 'transferencia', v: vd, m: b.m, conta: b.id, cat: 'transf', tid, obs, hist: [...h] });
      if (taxa > 0) addT({ d: v.d, desc: 'Tarifa — ' + v.desc, tipo: 'despesa', v: -taxa, m: a.m, conta: a.id, cat: 'tarifas', tid, hist: [...h] });
      log('Transferência', `${a.nome} → ${b.nome}: ${money(val, a.m)} (${tid})`); toast(`Transferência ${tid} registrada.`);
    } });
};

/* ================= CARTÕES ================= */
function vCartoes() {
  const u = UI.cartoes, c = cardOf(u.sel) || CARDS[0];
  return `<div class="ph"><div><h1>Cartões</h1><p>Instrumentos de pagamento, limites e faturas. Cartões não têm saldo próprio.</p></div><div class="row"><button class="btn pri" data-act="cardEdit">${ic('plus', 18)} Novo cartão</button></div></div>
  <div class="ccards">${CARDS.map(x => `<button class="ccard" style="--cc:${x.cor}" data-act="cardSel" data-id="${x.id}" aria-pressed="${x.id === c.id}" aria-label="${esc(x.nome)}, final ${x.fim}">
    <span class="top"><span>${esc(x.nome)}<br><span style="font-weight:400;opacity:.85">${esc(x.inst)}</span></span><span class="band">${esc(x.band)}</span></span><span class="chip"></span>
    <span class="num">•••• •••• •••• ${x.fim}</span><span class="bot"><span>${x.mod === 'credito' ? 'Crédito' : 'Débito'} · validade ${x.val}</span><span class="stt">${x.st}</span></span></button>`).join('')}</div>
  <p class="note" style="margin:10px 0 24px">Só os quatro últimos dígitos são guardados. CVV e número completo nunca são solicitados nem exibidos.</p>
  ${c.mod === 'credito' ? creditDetail(c) : debitDetail(c)}`;
}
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
  return `<div class="row sp" style="margin-bottom:14px"><h2 style="margin:0;font:400 28px/1.1 var(--fd)">${esc(c.nome)} ••${c.fim}</h2>
    <div class="row"><button class="btn pri" data-act="cardBuy" data-id="${c.id}" ${c.st !== 'ativo' ? 'disabled' : ''}>${ic('plus', 18)} Nova compra</button><button class="btn" data-act="cardPay" data-id="${c.id}">Pagar fatura</button><button class="btn" data-act="cardCfg" data-id="${c.id}">Limites e alertas</button><button class="btn" data-act="cardEdit" data-id="${c.id}">Editar</button></div></div>
  <div class="kpis"><div class="kpi"><span class="l">Limite total</span><span class="v">${mb(c.lim)}</span></div><div class="kpi"><span class="l">Comprometido</span><span class="v">${mb(u)}</span><span class="d">faturas em aberto e parcelas futuras</span></div>
    <div class="kpi"><span class="l">Disponível</span><span class="v ${disp < c.lim * 0.2 ? 'warnc' : ''}">${mb(disp)}</span></div><div class="kpi"><span class="l">Fatura atual (parcial)</span><span class="v">${atual ? mb(atual.total) : '—'}</span><span class="d">${atual ? `fecha ${fdm(atual.fech)} · vence ${fdm(atual.venc)}` : ''}</span></div>
    <div class="kpi"><span class="l">Compras no mês × teto planejado</span><span class="v">${mb(gastoMes)}</span><span class="d">${c.teto ? 'de ' + mb(c.teto) : 'sem teto definido'}</span>${c.teto ? bar(gastoMes / c.teto) : ''}</div></div>
  <div class="panel gap"><div class="row sp" style="font-size:14px;margin-bottom:6px"><span>Comprometimento do limite</span><b>${pct(p, 0)}</b></div><div class="bar lg">${`<i class="${p >= 1 ? 'err' : p >= c.alerta / 100 ? 'warn' : ''}" style="width:${Math.min(100, p * 100)}%"></i>`}<span class="mk" style="left:${c.alerta}%" title="Alerta em ${c.alerta}%"></span></div><p class="note" style="margin:6px 0 0">Marcador no alerta configurado em ${c.alerta}%.</p></div>
  ${alerts.length ? `<div style="display:grid;gap:8px" class="gap">${alerts.map(([t, m]) => `<div class="callout ${t}">${esc(m)}</div>`).join('')}</div>` : ''}
  <div class="g2 gap2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))">
    <section><h2>Faturas</h2>${fs.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Fatura</th><th>Fecha</th><th>Vence</th><th class="n">Valor</th><th class="n">Pago</th><th>Status</th></tr></thead><tbody>
      ${fs.map(f => `<tr class="click ${sel && f.k === sel.k ? 'sel' : ''}" data-act="fatSel" data-k="${f.k}"><td><b>${fmesL(f.k)}</b>${f.itens.every(t => t.st === 'previsto') ? '<span class="sub">só parcelas futuras</span>' : ''}</td><td>${fdm(f.fech)}</td><td>${fdm(f.venc)}</td><td class="n">${mb(f.total)}</td><td class="n">${mb(f.pago)}</td><td>${badge(f.st)}</td></tr>`).join('')}</tbody></table></div>` : empty('Nenhuma fatura')}</section>
    <section><div class="row sp"><h2 style="margin:0">${sel ? 'Compras da fatura de ' + fmesL(sel.k) : 'Compras'}</h2><label style="flex:0 1 200px"><span class="note">Categoria</span><select data-chg="fatCat"><option value="">Todas</option>${catOpts('despesa').map(([v, l]) => `<option value="${v}" ${UI.cartoes.cat === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
      ${itens.length ? `<div class="tbl gap"><table class="stack"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="n">Valor</th><th></th></tr></thead><tbody>
      ${itens.map(t => `<tr class="click ${t.st === 'cancelado' ? 'canc' : ''}" data-act="txOpen" data-id="${t.id}"><td>${fdm(t.d)}</td><td><span class="ds">${esc(t.desc)}</span>${t.parc ? `<span class="sub">parcela ${t.parc}${t.st === 'previsto' ? ' · prevista' : ''}</span>` : ''}${t.estornado ? '<span class="sub">estornada</span>' : ''}</td><td>${esc(catOf(t.cat).nome)}</td><td class="n ${t.v > 0 ? 'up' : ''}">${mb(t.v)}</td><td>${t.tipo === 'despesa' && !t.estornado && ACTIVE(t) && !t.parc ? `<button class="btn sm" data-act="estorno" data-id="${t.id}">Estornar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">Total da fatura: ${mb(sel.total)}. O pagamento liquida a fatura e não repete as compras como despesas.</p>` : empty('Nenhuma compra nesta fatura')}</section>
  </div>`;
}
function debitDetail(c) {
  const a = accOf(c.liq), k = HOJE.slice(0, 7), L = T.filter(t => t.cartao === c.id).sort((x, y) => y.d.localeCompare(x.d)), g = -sum(L.filter(t => t.d.slice(0, 7) === k && ACTIVE(t)), t => t.v);
  return `<div class="row sp" style="margin-bottom:14px"><h2 style="margin:0;font:400 28px/1.1 var(--fd)">${esc(c.nome)} ••${c.fim}</h2><div class="row"><button class="btn pri" data-act="cardBuy" data-id="${c.id}">${ic('plus', 18)} Nova compra</button><button class="btn" data-act="cardCfg" data-id="${c.id}">Teto de gastos</button><button class="btn" data-act="cardEdit" data-id="${c.id}">Editar</button></div></div>
  <div class="kpis"><div class="kpi"><span class="l">Conta de liquidação</span><span class="v" style="font-size:18px">${esc(a.nome)}</span><span class="d">Saldo da conta: ${money(saldo(a.id), a.m)}</span></div>
  <div class="kpi"><span class="l">Gasto no mês com o cartão</span><span class="v">${mb(g)}</span><span class="d">${c.teto ? 'teto de planejamento ' + mb(c.teto) : 'sem teto'}</span>${c.teto ? bar(g / c.teto) : ''}</div></div>
  <div class="callout gap">Compras no débito saem direto de ${esc(a.nome)}. O teto é uma ferramenta de planejamento, não crédito adicional, e o cartão não mantém saldo próprio.</div>
  <h2 class="gap2">Compras recentes</h2>${L.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="n">Valor</th><th>Status</th></tr></thead><tbody>${L.slice(0, 20).map(t => `<tr class="click" data-act="txOpen" data-id="${t.id}"><td>${fdm(t.d)}</td><td>${esc(t.desc)}</td><td>${esc(catOf(t.cat).nome)}</td><td class="n">${mb(t.v)}</td><td>${badge(t.st)}</td></tr>`).join('')}</tbody></table></div>` : empty('Sem compras')}`;
}
ACT.cardSel = d => { UI.cartoes.sel = d.id; UI.cartoes.fat = null; UI.cartoes.cat = ''; render(); };
ACT.fatSel = d => { UI.cartoes.fat = d.k; render(); };
ACT.fatCat = (d, el) => { UI.cartoes.cat = el.value; render(); };
ACT.cardBuy = d => txForm(null, { cartao: d.id });
ACT.cardPay = (d, el, e, fk) => {
  const c = cardOf(d.id), fs = invoices(c).filter(f => f.rest > 0 && f.itens.some(t => t.st !== 'previsto')).reverse();
  if (!fs.length) { modal({ title: 'Nada a pagar', cancel: 'Fechar', body: '<p>Não há faturas com saldo em aberto.</p>' }); return; }
  const def = fs.find(f => f.k === (d.k || '')) || fs.find(f => f.st !== 'aberta') || fs[0];
  modal({ title: 'Pagar fatura — ' + c.nome, okLabel: 'Registrar pagamento', body: `<div class="fields">${F('Fatura', 'k', { val: def.k, opts: fs.map(f => [f.k, `${fmesL(f.k)} · ${f.st} · ${mb(f.rest)} em aberto`]) })}${F('Conta pagadora', 'conta', { val: c.liq, opts: accOpts() })}
    ${F('Valor', 'v', { type: 'number', val: def.rest, req: true })}${F('Data do pagamento', 'd', { type: 'date', val: HOJE, req: true })}</div>
    <p class="note">Gera uma saída na conta pagadora e liquida a fatura. As compras já foram reconhecidas como despesas e não são repetidas.</p>`,
    ok: v => { const f = fs.find(x => x.k === v.k), val = nval(v.v), a = accOf(v.conta); if (!(val > 0)) return 'Informe o valor.'; if (val > f.rest + 0.005) return `O valor excede o saldo da fatura (${mb(f.rest)}).`; if (val > saldo(a.id) + 0.005) return `Saldo insuficiente em ${a.nome}.`;
      addT({ d: v.d, desc: `Pagamento fatura ${c.nome}`, tipo: 'pagamento_fatura', v: -val, conta: a.id, cartao: c.id, cat: 'fatura', fat: c.id + ':' + f.k, hist: [{ d: HOJE, h: hora(), a: 'Pagamento registrado', u: 'Você' }] });
      log('Pagamento de fatura', `${c.nome} ${fmes(f.k)} — ${mb(val)}`); toast(val < f.rest - 0.005 ? 'Pagamento parcial registrado.' : 'Fatura paga.'); } });
};
ACT.estorno = d => {
  const t = T.find(x => x.id === d.id);
  modal({ title: 'Estornar compra', okLabel: 'Registrar estorno', body: `<p style="margin-top:0">${esc(t.desc)} · ${fd(t.d)} · ${money(t.v, t.m)}</p><div class="fields">${F('Valor do estorno', 'v', { type: 'number', val: -t.v, req: true })}${F('Data', 'd', { type: 'date', val: HOJE })}</div><p class="note">O estorno fica vinculado à compra original e reduz as despesas e a fatura.</p>`,
    ok: v => { const val = nval(v.v); if (!(val > 0) || val > -t.v + 0.005) return 'O estorno deve ser maior que zero e até o valor da compra.';
      addT({ d: v.d, desc: 'Estorno — ' + t.desc, tipo: 'estorno', v: val, m: t.m, conta: t.conta, cartao: t.cartao, cat: t.cat, sub: t.sub, pai: t.id, hist: [{ d: HOJE, h: hora(), a: 'Estorno da compra ' + t.id, u: 'Você' }] });
      t.estornado = true; t.hist.push({ d: HOJE, h: hora(), a: `Estornada (${money(val, t.m)})`, u: 'Você' }); log('Estorno', `${t.desc} — ${money(val, t.m)}`); toast('Estorno registrado.'); } });
};
ACT.cardCfg = d => {
  const c = cardOf(d.id);
  modal({ title: 'Limites e alertas — ' + c.nome, body: `<div class="fields">${c.mod === 'credito' ? F('Limite de crédito', 'lim', { type: 'number', val: c.lim }) + F('Alertar ao atingir (%)', 'alerta', { type: 'number', val: c.alerta, attrs: 'min="1" max="100" step="1"' }) : ''}${F('Teto mensal de gastos (planejamento)', 'teto', { type: 'number', val: c.teto })}${F('Status', 'st', { val: c.st, opts: ['ativo', 'bloqueado', 'inativo'] })}</div>`,
    ok: v => { const old = `${c.lim}/${c.alerta}/${c.teto}/${c.st}`; if (c.mod === 'credito') { c.lim = nval(v.lim) || 0; c.alerta = Math.max(1, Math.min(100, nval(v.alerta) || 80)); } c.teto = nval(v.teto) || 0; c.st = v.st; log('Limite alterado', `${c.nome}: ${old} → ${c.lim}/${c.alerta}/${c.teto}/${c.st}`); toast('Configuração salva.'); } });
};
ACT.cardEdit = d => {
  const c = d.id ? cardOf(d.id) : null;
  modal({ title: c ? 'Editar cartão' : 'Novo cartão', body: `<div class="fields">${F('Apelido', 'nome', { val: c?.nome, req: true })}${F('Bandeira', 'band', { val: c?.band || 'Visa', opts: ['Visa', 'Mastercard', 'Elo', 'American Express', 'Hipercard', 'Outra'] })}
    ${F('Instituição emissora', 'inst', { val: c?.inst, req: true })}${F('Modalidade', 'mod', { val: c?.mod || 'credito', opts: [['credito', 'Crédito'], ['debito', 'Débito']], attrs: c ? 'disabled' : '' })}
    ${F('Últimos 4 dígitos', 'fim', { val: c?.fim, req: true, attrs: 'maxlength="4" inputmode="numeric" pattern="\\d{4}"' })}${F('Validade (MM/AA)', 'val', { val: c?.val, attrs: 'maxlength="5"' })}
    ${F('Conta de liquidação', 'liq', { val: c?.liq || 'a1', opts: accOpts() })}${F('Limite total (crédito)', 'lim', { type: 'number', val: c?.lim ?? 0 })}
    ${F('Dia de fechamento', 'fecha', { type: 'number', val: c?.fecha ?? 1, attrs: 'min="1" max="28" step="1"' })}${F('Dia de vencimento', 'venc', { type: 'number', val: c?.venc ?? 10, attrs: 'min="1" max="28" step="1"' })}</div>
    <p class="callout">Por segurança, o sistema não pede nem guarda CVV ou o número completo do cartão.</p>`,
    ok: v => { if (!/^\d{4}$/.test(v.fim || '')) return 'Informe exatamente os 4 últimos dígitos.'; if (v.val && !/^(0[1-9]|1[0-2])\/\d{2}$/.test(v.val)) return 'Validade no formato MM/AA.'; if (!v.nome.trim() || !v.inst.trim()) return 'Preencha apelido e emissora.';
      const o = { nome: v.nome.trim(), band: v.band, inst: v.inst.trim(), fim: v.fim, val: v.val, liq: v.liq, lim: nval(v.lim) || 0, fecha: +v.fecha || 1, venc: +v.venc || 10 };
      if (c) { Object.assign(c, o); log('Edição', 'Cartão ' + c.nome); } else { const n = { id: 'c' + Date.now(), ...o, mod: v.mod, st: 'ativo', alerta: 80, teto: 0, cor: '#2f6fb0' }; CARDS.push(n); UI.cartoes.sel = n.id; log('Criação', 'Cartão ' + n.nome); } toast('Cartão salvo.'); } });
};

/* ================= TRANSAÇÕES ================= */
function txFiltered() {
  const u = UI.tx, q = norm(u.q);
  const L = T.filter(t => (!q || norm(`${t.desc} ${t.obs || ''} ${catOf(t.cat).nome} ${t.ext || ''}`).includes(q)) && (!u.de || t.d >= u.de) && (!u.ate || t.d <= u.ate) && (!u.conta || t.conta === u.conta) && (!u.cartao || t.cartao === u.cartao) && (!u.cat || t.cat === u.cat) && (!u.tipo || t.tipo === u.tipo) && (!u.st || t.st === u.st) && (!u.og || t.og === u.og));
  const key = { d: t => t.d + t.id.padStart(8, '0'), desc: t => norm(t.desc), v: t => tv(t), cat: t => catOf(t.cat).nome }[u.sort];
  return L.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * u.dir; });
}
function concItems() {
  return T.filter(t => t.og === 'importacao' && t.st === 'pendente').map(i => {
    const cands = T.filter(t => t !== i && t.conta === i.conta && !t.ext && ACTIVE(t) && t.st !== 'conciliado' && Math.abs(t.v - i.v) < 0.005 && Math.abs(dDiff(t.d, i.d)) <= 3 && !(i.rej || []).includes(t.id))
      .map(t => ({ t, sc: 0.5 + (t.d === i.d ? 0.3 : 0.15) + 0.2 * sim(t.desc, i.desc) })).sort((a, b) => b.sc - a.sc);
    return { i, cands };
  });
}
function vTx() {
  const u = UI.tx, conc = concItems();
  const head = `<div class="ph"><div><h1>Transações e extratos</h1><p>Lançamentos manuais, importados e gerados pelo sistema, em um só lugar.</p></div><div class="row"><button class="btn pri" data-act="newTx">${ic('plus', 18)} Nova transação</button><button class="btn" data-act="newTrf">${ic('swap', 18)} Transferir</button><button class="btn" data-act="newImp">${ic('up', 18)} Importar extrato</button></div></div>
  ${tabs('txTab', u.tab, [['lanc', 'Lançamentos'], ['conc', 'Conciliação', conc.length], ['imp', 'Importações', IMPORTS.length]])}`;
  if (u.tab === 'conc') return head + vConc(conc);
  if (u.tab === 'imp') return head + vImports();
  const L = txFiltered(), act = L.filter(ACTIVE), R = sum(act.filter(t => t.tipo === 'receita'), tv), D = -sum(act.filter(isDesp), tv);
  const has = Object.keys(TXF0).some(k => u[k]);
  const opt = (name, opts, label) => `<label>${label}<select data-chg="txF" name="${name}"><option value="">Todos</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${u[name] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const th = (k, l, cls = '') => `<th class="${cls}"><button data-act="txSort" data-k="${k}">${l}${u.sort === k ? (u.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
  const vis = L.slice(0, u.lim), allSel = vis.length && vis.every(t => u.sel.has(t.id));
  return head + `<div class="filters">
    <label style="flex:2 1 220px;max-width:340px">Buscar<input type="search" id="txq" data-inp="txQ" value="${esc(u.q)}" placeholder="Descrição, categoria, identificador"></label>
    <label>De<input type="date" name="de" data-chg="txF" value="${u.de}"></label><label>Até<input type="date" name="ate" data-chg="txF" value="${u.ate}"></label>
    ${opt('conta', accOpts(true), 'Conta')}${opt('cartao', CARDS.map(c => [c.id, c.nome]), 'Cartão')}${opt('cat', catOpts(), 'Categoria')}${opt('tipo', Object.entries(TIPOS), 'Tipo')}${opt('st', STX.map(s => [s, s]), 'Status')}${opt('og', Object.entries(ORIG), 'Origem')}
    ${has ? '<button class="btn" data-act="txClear" style="align-self:flex-end">Limpar filtros</button>' : ''}</div>
  <p class="note" style="margin:0 0 10px">${L.length} lançamentos · receitas ${mb(R)} · despesas ${mb(D)} (só confirmados e conciliados; transferências, aportes e pagamentos de fatura não entram nesses totais)</p>
  ${L.length ? `<div class="tbl"><table class="stack"><thead><tr><th><input type="checkbox" data-chg="txAll" aria-label="Selecionar todos os visíveis" ${allSel ? 'checked' : ''}></th>${th('d', 'Data')}${th('desc', 'Descrição')}${th('cat', 'Categoria')}<th>Conta ou cartão</th><th>Tipo</th><th>Status</th>${th('v', 'Valor', 'n')}</tr></thead><tbody>
  ${vis.map(t => `<tr class="click ${u.sel.has(t.id) ? 'sel' : ''} ${t.st === 'cancelado' ? 'canc' : ''}" data-act="txOpen" data-id="${t.id}"><td><input type="checkbox" data-chg="txSel" data-id="${t.id}" aria-label="Selecionar ${esc(t.desc)}" ${u.sel.has(t.id) ? 'checked' : ''}></td><td>${fd(t.d)}</td>
    <td><span class="ds">${esc(t.desc)}</span><span class="sub">${ORIG[t.og]}${t.parc ? ' · parcela ' + t.parc : ''}${t.tid ? ' · ' + t.tid : ''}${t.ext ? ' · ' + esc(t.ext) : ''}</span></td><td>${sw(catOf(t.cat).c)}${esc(catOf(t.cat).nome)}${t.sub ? `<span class="sub">${esc(t.sub)}</span>` : ''}</td>
    <td>${esc(srcName(t))}</td><td>${TIPOS[t.tipo]}</td><td>${badge(t.st)}</td><td class="n ${t.v > 0 ? 'up' : ''}"><b>${money(t.v, t.m)}</b></td></tr>`).join('')}</tbody></table></div>
  ${L.length > u.lim ? `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn" data-act="txMore">Mostrar mais (${L.length - u.lim} restantes)</button></div>` : ''}` : empty('Nenhum lançamento encontrado', 'Ajuste a busca ou os filtros.')}
  ${u.sel.size ? `<div class="batch"><b>${u.sel.size} selecionados</b><select id="bcat" aria-label="Nova categoria">${catOpts().map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select><button class="btn sm" data-act="batchCat">Aplicar categoria</button><button class="btn sm" data-act="batchConf">Confirmar</button><button class="btn sm danger" data-act="batchCanc">Cancelar lançamentos</button><button class="btn sm" data-act="batchClear">Limpar seleção</button></div>` : ''}`;
}
ACT.txTab = d => { UI.tx.tab = d.v; render(); };
ACT.txF = (d, el) => { UI.tx[el.name] = el.value; UI.tx.lim = 60; render(); };
ACT.txQ = (d, el) => { UI.tx.q = el.value; UI.tx.lim = 60; keepFocus('txq', render); };
ACT.txClear = () => { Object.assign(UI.tx, TXF0); render(); };
ACT.txSort = d => { const u = UI.tx; if (u.sort === d.k) u.dir *= -1; else { u.sort = d.k; u.dir = d.k === 'desc' || d.k === 'cat' ? 1 : -1; } render(); };
ACT.txMore = () => { UI.tx.lim += 60; render(); };
ACT.txSel = (d, el) => { el.checked ? UI.tx.sel.add(d.id) : UI.tx.sel.delete(d.id); render(); };
ACT.txAll = (d, el) => { const vis = txFiltered().slice(0, UI.tx.lim); vis.forEach(t => el.checked ? UI.tx.sel.add(t.id) : UI.tx.sel.delete(t.id)); render(); };
ACT.batchClear = () => { UI.tx.sel.clear(); render(); };
ACT.batchCat = () => { const c = $('#bcat').value; let n = 0; for (const id of UI.tx.sel) { const t = T.find(x => x.id === id); if (t.cat !== c) { t.hist.push({ d: HOJE, h: hora(), a: `Categoria: ${catOf(t.cat).nome} → ${catOf(c).nome}`, u: 'Você' }); t.cat = c; t.sub = ''; n++; } } log('Edição em lote', `${n} lançamentos reclassificados para ${catOf(c).nome}`); UI.tx.sel.clear(); toast(`${n} lançamentos reclassificados.`); commit(); };
ACT.batchConf = () => { let n = 0; for (const id of UI.tx.sel) { const t = T.find(x => x.id === id); if (t.st === 'pendente' || t.st === 'previsto') { if (t.d > HOJE) continue; t.st = 'confirmado'; t.hist.push({ d: HOJE, h: hora(), a: 'Confirmado em lote', u: 'Você' }); n++; } } log('Confirmação em lote', `${n} lançamentos`); UI.tx.sel.clear(); toast(n ? `${n} lançamentos confirmados.` : 'Nenhum lançamento pendente ou previsto até hoje na seleção.'); commit(); };
ACT.batchCanc = () => {
  const n = UI.tx.sel.size;
  modal({ title: 'Cancelar lançamentos', okLabel: 'Cancelar lançamentos', danger: true, cancel: 'Voltar', body: `<p style="margin-top:0">${n} lançamentos deixarão de compor saldos e totais. Os registros continuam no histórico e podem ser consultados.</p>${F('Motivo', 'motivo', { req: true })}`,
    ok: v => { if (!v.motivo.trim()) return 'Informe o motivo.'; for (const id of UI.tx.sel) cancelTx(T.find(x => x.id === id), v.motivo.trim()); log('Cancelamento em lote', `${n} lançamentos — ${v.motivo.trim()}`); UI.tx.sel.clear(); toast('Lançamentos cancelados.'); } });
};
function cancelTx(t, motivo) { const grp = t.tid ? T.filter(x => x.tid === t.tid) : [t]; for (const x of grp) if (x.st !== 'cancelado') { x.st = 'cancelado'; x.hist.push({ d: HOJE, h: hora(), a: 'Cancelado: ' + motivo, u: 'Você' }); } }

ACT.txOpen = d => txDrawer(d.id);
function txRule(t) {
  return { transferencia: 'Transferência entre contas próprias: não é receita nem despesa.', aporte: 'Aporte em investimento: movimentação patrimonial, não é despesa de consumo.', resgate: 'Resgate: movimentação patrimonial; o rendimento é identificado à parte.', pagamento_fatura: 'Liquida a fatura do cartão. As compras já foram contadas como despesas e não se repetem.', compra_ativo: 'Compra de ativo: troca dinheiro por posição de investimento; não é despesa.', venda_ativo: 'Venda de ativo: retorno de recursos à conta.', ajuste: 'Ajuste de saldo com justificativa e trilha de auditoria.', estorno: 'Estorno vinculado à compra original; reduz as despesas.' }[t.tipo]
    || (t.parc ? 'Compra parcelada: cada parcela é reconhecida no seu mês, sem repetir o total.' : t.cartao && cardOf(t.cartao).mod === 'credito' ? 'Compra no crédito: despesa reconhecida na data da compra; o pagamento da fatura não a repete.' : '');
}
function txDrawer(id) {
  drawer('Transação', () => {
    const t = T.find(x => x.id === id); if (!t) return empty('Transação não encontrada');
    const c = t.cartao && cardOf(t.cartao), par = t.tid ? T.filter(x => x.tid === t.tid && x !== t) : [], pai = t.pai && T.find(x => x.id === t.pai), filhos = T.filter(x => x.pai === t.id), parcs = t.pai && t.parc ? T.filter(x => x.pai === t.pai) : [];
    const mesc = T.find(x => x.merged === t.id), vinc = t.merged && T.find(x => x.id === t.merged);
    const link = x => `<button class="btn link sm" data-act="txOpen" data-id="${x.id}">${esc(x.desc)} · ${fd(x.d)} · ${money(x.v, x.m)}</button>`;
    const rule = txRule(t);
    return `<h3 style="font:400 26px/1.15 var(--fd);margin:0 0 6px">${esc(t.desc)}</h3><div class="big ${t.v > 0 ? 'up' : ''}" style="font-size:38px">${money(t.v, t.m)}</div>
    ${t.m !== SETTINGS.base ? `<p class="note">${mb(tv(t))} em ${SETTINGS.base}, cotação ${num(FX[t.m] / FX[SETTINGS.base], 4)} (${esc(FXINFO.fonte)}, ${fd(FXINFO.data)}). O valor original é preservado.</p>` : ''}
    <div class="row" style="margin:10px 0 16px">${badge(t.st)} <span class="bd mut">${TIPOS[t.tipo]}</span> <span class="bd mut">${ORIG[t.og]}</span></div>
    ${rule ? `<div class="callout" style="margin-bottom:16px">${esc(rule)}</div>` : ''}
    <div class="row" style="margin-bottom:18px">${t.st !== 'cancelado' ? `<button class="btn sm" data-act="txEdit" data-id="${t.id}">Editar</button>` : ''}${(t.st === 'pendente' || t.st === 'previsto') && t.d <= HOJE ? `<button class="btn sm pri" data-act="txConf" data-id="${t.id}">Confirmar</button>` : ''}
      ${t.tipo === 'despesa' && c && !t.estornado && ACTIVE(t) && !t.parc ? `<button class="btn sm" data-act="estorno" data-id="${t.id}">Estornar compra</button>` : ''}${t.st === 'conciliado' && mesc ? `<button class="btn sm" data-act="unconc" data-id="${t.id}">Desfazer conciliação</button>` : ''}
      ${t.st !== 'cancelado' ? `<button class="btn sm danger" data-act="txCanc" data-id="${t.id}">${t.tid && OWN.includes(t.tipo) ? 'Estornar transferência' : 'Cancelar'}</button>` : ''}</div>
    <dl class="kv"><dt>Data efetiva</dt><dd>${fd(t.d)}</dd><dt>Competência</dt><dd>${fd(t.dc || t.d)}</dd><dt>Conta</dt><dd>${t.conta ? esc(accOf(t.conta).nome) : '—'}</dd><dt>Cartão</dt><dd>${c ? `${esc(c.nome)} ••${c.fim}${c.mod === 'credito' && t.tipo !== 'pagamento_fatura' ? ` · fatura de ${fmesL(invKey(c, t.d))}` : ''}` : '—'}</dd>
    <dt>Categoria</dt><dd>${sw(catOf(t.cat).c)}${esc(catOf(t.cat).nome)}${t.sub ? ' › ' + esc(t.sub) : ''}</dd>${t.parc ? `<dt>Parcela</dt><dd>${t.parc}</dd>` : ''}<dt>Identificador externo</dt><dd>${esc(t.ext || '—')}</dd>${t.arq ? `<dt>Arquivo de origem</dt><dd>${esc(t.arq)}${t.pos != null ? ` · registro ${t.pos}` : ''}</dd>` : ''}
    ${t.tid ? `<dt>Vínculo</dt><dd>${t.tid}</dd>` : ''}${t.fat ? `<dt>Fatura liquidada</dt><dd>${esc(cardOf(t.fat.split(':')[0]).nome)} · ${fmesL(t.fat.split(':')[1])}</dd>` : ''}<dt>Observação</dt><dd>${esc(t.obs || '—')}</dd><dt>Registro</dt><dd>${t.id}</dd></dl>
    ${par.length ? `<h3 class="gap2">Outro lado da transferência</h3>${par.map(link).join('<br>')}` : ''}
    ${pai ? `<h3 class="gap2">Compra original</h3>${link(pai)}` : ''}${filhos.length ? `<h3 class="gap2">Estornos vinculados</h3>${filhos.map(link).join('<br>')}` : ''}
    ${parcs.length ? `<h3 class="gap2">Parcelas da compra</h3><div class="list">${parcs.map(x => `<div class="li"><span>${x.parc} · ${fd(x.d)}</span><span>${mb(x.v)} ${badge(x.st)}</span></div>`).join('')}</div>` : ''}
    ${mesc ? `<h3 class="gap2">Lançamento importado conciliado</h3><p class="note" style="margin:0">${esc(mesc.desc)} · ${esc(mesc.ext)} — mantido no histórico como cancelado para não contar duas vezes.</p>` : ''}${vinc ? `<h3 class="gap2">Mesclado com</h3>${link(vinc)}` : ''}
    <h3 class="gap2">Histórico</h3><div class="list">${t.hist.map(h => `<div class="li"><span><span class="t">${esc(h.a)}</span><br><span class="s">${esc(h.u)}</span></span><span class="s">${fd(h.d)}${h.h ? ' ' + h.h : ''}</span></div>`).join('')}</div>`;
  });
}
ACT.txConf = d => { const t = T.find(x => x.id === d.id); t.st = 'confirmado'; t.hist.push({ d: HOJE, h: hora(), a: 'Confirmado', u: 'Você' }); log('Confirmação', t.desc); toast('Lançamento confirmado; saldos atualizados.'); commit(); };
ACT.txCanc = d => {
  const t = T.find(x => x.id === d.id), grp = t.tid ? T.filter(x => x.tid === t.tid) : [t];
  modal({ title: t.tid && OWN.includes(t.tipo) ? 'Estornar transferência' : 'Cancelar lançamento', okLabel: 'Confirmar', danger: true, cancel: 'Voltar', body: `<p style="margin-top:0">${grp.length > 1 ? `Os ${grp.length} registros vinculados (${t.tid}) serão revertidos juntos.` : 'O lançamento deixa de compor saldos e totais.'} O registro histórico é preservado.</p>${F('Motivo', 'motivo', { req: true })}`,
    ok: v => { if (!v.motivo.trim()) return 'Informe o motivo.'; cancelTx(t, v.motivo.trim()); log(grp.length > 1 ? 'Estorno de transferência' : 'Cancelamento', `${t.desc} — ${v.motivo.trim()}`); toast('Lançamento revertido.'); } });
};
ACT.txEdit = d => txForm(T.find(x => x.id === d.id));
ACT.newTx = () => txForm(null, {});
function txForm(t, pre = {}) {
  const isNew = !t, c0 = pre.cartao ? cardOf(pre.cartao) : null;
  const subs = [...new Set(CATS.flatMap(c => c.subs))];
  modal({ title: isNew ? (c0 ? 'Nova compra — ' + c0.nome : 'Nova transação') : 'Editar transação', body: `<div class="fields">${F('Descrição', 'desc', { val: t?.desc, req: true, full: true })}
    ${F('Tipo', 'tipo', { val: t?.tipo || 'despesa', opts: Object.entries(TIPOS).filter(([k]) => !isNew || ['receita', 'despesa', 'resgate', 'venda_ativo', 'compra_ativo', 'ajuste'].includes(k)) })}
    ${F('Valor', 'v', { type: 'number', val: t ? Math.abs(t.v) : '', req: true, attrs: 'min="0"', hint: 'Informe sem sinal; o tipo define se é entrada ou saída.' })}${F('Moeda', 'm', { val: t?.m || 'BRL', opts: ['BRL', 'USD', 'EUR'] })}
    ${F('Data efetiva', 'd', { type: 'date', val: t?.d || HOJE, req: true })}${F('Data de competência', 'dc', { type: 'date', val: t?.dc || '', hint: 'Só se for diferente da efetiva.' })}
    ${F('Conta', 'conta', { val: t?.conta || (c0 ? (c0.mod === 'debito' ? c0.liq : '') : 'a1'), opts: accOpts(false, true) })}${F('Cartão', 'cartao', { val: t?.cartao || pre.cartao || '', opts: cardOpts() })}
    ${F('Categoria', 'cat', { val: t?.cat || 'semcat', opts: catOpts() })}<label class="f" for="f-sub">Subcategoria<input id="f-sub" name="sub" list="subl" value="${esc(t?.sub || '')}"><datalist id="subl">${subs.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
    ${isNew ? F('Parcelas (crédito)', 'parc', { type: 'number', val: 1, attrs: 'min="1" max="24" step="1"' }) : ''}${F('Status', 'st', { val: t?.st || 'confirmado', opts: STX.filter(s => s !== 'cancelado').map(s => [s, s]) })}
    ${F('Observação', 'obs', { val: t?.obs, type: 'textarea', full: true })}</div>
    ${isNew ? '<label class="ck" id="distbox" hidden><input type="checkbox" name="distinto"> Confirmo que é um lançamento distinto do existente</label>' : `<p class="note">Origem (${ORIG[t.og]}${t.ext ? ', ' + esc(t.ext) : ''}) e histórico são preservados na edição.</p>`}`,
    ok: (v, f, dl) => {
      const val = nval(v.v), card = v.cartao && cardOf(v.cartao);
      if (!v.desc.trim()) return 'Preencha a descrição.'; if (!(val > 0)) return 'Informe um valor maior que zero.'; if (!v.d) return 'Informe a data efetiva.';
      if (!v.conta && !card) return 'Informe a conta ou o cartão.';
      if (card && card.mod === 'credito' && v.conta) return 'Compras no crédito não saem de uma conta: deixe a conta vazia. A conta é usada no pagamento da fatura.';
      if (card && card.mod === 'debito') v.conta = card.liq;
      if (card && card.st !== 'ativo' && isNew) return `O cartão está ${card.st}.`;
      if (v.st === 'confirmado' && v.d > HOJE) v.st = 'previsto';
      const sign = ['receita', 'resgate', 'venda_ativo', 'estorno'].includes(v.tipo) ? 1 : v.tipo === 'ajuste' && t ? Math.sign(t.v) || 1 : -1;
      const base = { desc: v.desc.trim(), tipo: v.tipo, m: v.m, d: v.d, dc: v.dc && v.dc !== v.d ? v.dc : undefined, conta: v.conta || undefined, cartao: v.cartao || undefined, cat: v.cat, sub: v.sub.trim(), st: v.st, obs: v.obs.trim() };
      if (!isNew) {
        const ch = Object.entries({ ...base, v: r2(sign * val) }).filter(([k, x]) => (t[k] ?? '') !== (x ?? '')).map(([k]) => k);
        Object.assign(t, base, { v: r2(sign * val) }); if (ch.length) { t.hist.push({ d: HOJE, h: hora(), a: 'Editado: ' + ch.join(', '), u: 'Você' }); log('Edição', `Transação "${t.desc}" — ${ch.join(', ')}`); } toast('Transação atualizada.'); return;
      }
      const dup = T.find(x => x.st !== 'cancelado' && Math.abs(x.v - sign * val) < 0.005 && x.d === v.d && ((v.conta && x.conta === v.conta) || (v.cartao && x.cartao === v.cartao)));
      if (dup && !v.distinto) { $('#distbox', dl).hidden = false; return `Já existe "${dup.desc}" com o mesmo valor, data e conta/cartão. Marque a confirmação abaixo se for outro lançamento.`; }
      const n = Math.max(1, Math.min(24, Math.round(nval(v.parc) || 1))), h = () => [{ d: HOJE, h: hora(), a: 'Lançamento criado', u: 'Você' }];
      if (n > 1) {
        if (!card || card.mod !== 'credito') return 'Parcelamento só se aplica a compras no cartão de crédito.';
        const pai = 'P-' + Date.now() % 100000, pv = r2(val / n);
        for (let i = 0; i < n; i++) { const d = addM(v.d, i), pval = i === n - 1 ? r2(val - pv * (n - 1)) : pv; addT({ ...base, d, dc: v.d, v: -pval, parc: `${i + 1}/${n}`, pai, st: i === 0 ? v.st : d <= HOJE ? 'confirmado' : 'previsto', obs: `Compra de ${money(val, v.m)} em ${n} parcelas` + (base.obs ? ' · ' + base.obs : ''), hist: h() }); }
        log('Compra parcelada', `${base.desc} — ${money(val, v.m)} em ${n}x`); toast(`Compra registrada em ${n} parcelas.`);
      } else { addT({ ...base, v: r2(sign * val), hist: h() }); log('Criação', `Transação "${base.desc}" — ${money(sign * val, v.m)}`); toast('Transação registrada.'); }
    } });
}

/* Conciliação bancária */
function vConc(items) {
  const conc = T.filter(t => t.st === 'conciliado').length, div = items.filter(x => !x.cands.length).length;
  return `<div class="kpis" style="margin-bottom:16px"><div class="kpi"><span class="l">Conciliados</span><span class="v">${conc}</span></div><div class="kpi"><span class="l">Pendentes</span><span class="v">${items.length}</span></div><div class="kpi"><span class="l">Sem correspondência</span><span class="v ${div ? 'warnc' : ''}">${div}</span></div>
    <button class="kpi" data-act="concReport"><span class="l">Relatório de conciliação</span><span class="v" style="font-size:16px;color:var(--acc)">${ic('copy', 16)} Copiar CSV</span></button></div>
  <p class="note" style="margin:0 0 14px">Lançamentos importados ficam pendentes e fora dos totais até serem conciliados com um lançamento existente ou aceitos como novos. Assim o mesmo gasto nunca conta duas vezes.</p>
  ${items.length ? items.map(({ i, cands }) => {
    const b = cands[0];
    const why = b ? [`Mesmo valor (${money(i.v, i.m)})`, 'Mesma conta', b.t.d === i.d ? 'Mesma data' : `Data com ${Math.abs(dDiff(b.t.d, i.d))} dia(s) de diferença`, sim(b.t.desc, i.desc) > 0.3 ? 'Descrição semelhante' : 'Descrição diferente'] : [];
    return `<section class="panel" style="margin-bottom:12px"><div class="g2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))">
      <div><span class="note">Extrato importado · ${esc(i.ext)}</span><div style="font-weight:600;margin-top:2px">${esc(i.desc)}</div><div>${fd(i.d)} · ${esc(accOf(i.conta).nome)} · <b>${money(i.v, i.m)}</b></div></div>
      <div>${b ? `<span class="note">Sugestão de correspondência · confiança ${pct(b.sc, 0)}</span><div style="font-weight:600;margin-top:2px">${esc(b.t.desc)}</div><div>${fd(b.t.d)} · ${esc(srcName(b.t))} · <b>${money(b.t.v, b.t.m)}</b> · ${ORIG[b.t.og]}</div>` : `<span class="note">Nenhum lançamento existente corresponde</span><div style="margin-top:2px">Verifique se é um gasto novo (por exemplo, tarifa bancária).</div>`}</div></div>
      ${why.length ? `<div class="chips gap">${why.map(w => `<span class="chipx">${esc(w)}</span>`).join('')}</div>` : ''}
      <div class="row gap">${b ? `<button class="btn sm pri" data-act="concOk" data-i="${i.id}" data-t="${b.t.id}">Confirmar correspondência</button>${cands.length > 1 ? `<select data-chg="concPick" data-i="${i.id}" style="width:auto;min-height:34px;font-size:14px"><option value="">Escolher outro…</option>${cands.slice(1).map(c => `<option value="${c.t.id}">${esc(c.t.desc)} · ${fd(c.t.d)}</option>`).join('')}</select>` : ''}<button class="btn sm" data-act="concRej" data-i="${i.id}" data-t="${b.t.id}">Rejeitar sugestão</button>` : ''}
      <button class="btn sm" data-act="concNew" data-i="${i.id}">Aceitar como novo lançamento</button><button class="btn sm danger" data-act="concDrop" data-i="${i.id}">Descartar</button></div></section>`;
  }).join('') : empty('Tudo conciliado', 'Não há lançamentos importados aguardando revisão.')}`;
}
function conciliar(i, t) {
  t.st = 'conciliado'; t.ext = i.ext; t.vinc = i.id; t.hist.push({ d: HOJE, h: hora(), a: `Conciliado com o extrato (${i.ext})`, u: 'Você' });
  i.st = 'cancelado'; i.merged = t.id; i.obs = 'Mesclado com o lançamento ' + t.id + ' na conciliação'; i.hist.push({ d: HOJE, h: hora(), a: 'Conciliado com ' + t.id + ' — não compõe totais', u: 'Você' });
  log('Conciliação', `${t.desc} ↔ ${i.desc}`);
}
ACT.concOk = d => { conciliar(T.find(x => x.id === d.i), T.find(x => x.id === d.t)); toast('Correspondência confirmada.'); commit(); };
ACT.concPick = (d, el) => { if (el.value) { conciliar(T.find(x => x.id === d.i), T.find(x => x.id === el.value)); toast('Correspondência confirmada.'); commit(); } };
ACT.concRej = d => { const i = T.find(x => x.id === d.i); (i.rej = i.rej || []).push(d.t); i.hist.push({ d: HOJE, h: hora(), a: 'Sugestão rejeitada: ' + d.t, u: 'Você' }); log('Sugestão rejeitada', i.desc); render(); };
ACT.concNew = d => { const i = T.find(x => x.id === d.i); i.st = 'confirmado'; i.hist.push({ d: HOJE, h: hora(), a: 'Aceito como lançamento novo e distinto', u: 'Você' }); log('Importado aceito', i.desc); toast('Lançamento confirmado.'); commit(); };
ACT.concDrop = d => { const i = T.find(x => x.id === d.i); i.st = 'cancelado'; i.hist.push({ d: HOJE, h: hora(), a: 'Descartado na conciliação', u: 'Você' }); log('Importado descartado', i.desc); toast('Lançamento descartado (mantido no histórico).'); commit(); };
ACT.unconc = d => { const t = T.find(x => x.id === d.id), i = T.find(x => x.merged === t.id); i.st = 'pendente'; delete i.merged; i.hist.push({ d: HOJE, h: hora(), a: 'Conciliação desfeita', u: 'Você' }); t.st = 'confirmado'; delete t.ext; delete t.vinc; t.hist.push({ d: HOJE, h: hora(), a: 'Conciliação desfeita', u: 'Você' }); log('Desconciliação', t.desc); toast('Conciliação desfeita.'); commit(); };
ACT.concReport = () => {
  const rows = [['situação', 'data', 'descrição', 'conta', 'valor', 'identificador']];
  T.filter(t => t.st === 'conciliado').forEach(t => rows.push(['conciliado', t.d, t.desc, t.conta ? accOf(t.conta).nome : '', t.v, t.ext || '']));
  concItems().forEach(({ i, cands }) => rows.push([cands.length ? 'pendente' : 'divergente', i.d, i.desc, accOf(i.conta).nome, i.v, i.ext]));
  copyText(toCSV(rows), 'Relatório de conciliação copiado em CSV.');
};

/* Importações e reprocessamento */
function vImports() {
  return `<p class="note" style="margin-top:0">Cada importação registra o arquivo de origem, a data e o resultado. Reprocessar um arquivo é seguro: lançamentos já importados são reconhecidos pelo identificador e não são duplicados.</p>
  <div class="tbl"><table class="stack"><thead><tr><th>Arquivo</th><th>Conta</th><th>Data</th><th class="n">Lidos</th><th class="n">Novos</th><th class="n">Duplicados</th><th class="n">Inválidos</th><th>Resultado</th><th></th></tr></thead><tbody>
  ${IMPORTS.map(m => `<tr><td><b>${esc(m.arq)}</b></td><td>${esc(accOf(m.conta).nome)}</td><td>${fd(m.d)} ${m.h}</td><td class="n">${m.lidos}</td><td class="n">${m.novos}</td><td class="n">${m.dup}</td><td class="n">${m.inv}</td><td>${esc(m.res)}</td><td><button class="btn sm" data-act="reproc" data-id="${m.id}">Reprocessar</button></td></tr>`).join('')}</tbody></table></div>`;
}
ACT.reproc = d => {
  const m = IMPORTS.find(x => x.id === d.id), ex = T.filter(t => t.arq === m.arq).length;
  IMPORTS.unshift({ id: 'im' + Date.now(), arq: m.arq, conta: m.conta, d: HOJE, h: hora(), lidos: m.lidos, novos: 0, dup: m.lidos - m.inv, rev: 0, inv: m.inv, res: 'Reprocessamento — nenhum lançamento novo' });
  log('Reprocessamento', `${m.arq}: 0 novos, ${m.lidos - m.inv} já existentes`); toast(`Reprocessado: ${m.lidos - m.inv} registros já existiam${ex ? ` (${ex} vinculados a este arquivo)` : ''}. Nada foi duplicado.`); commit();
};

/* Assistente de importação de extrato */
function parseNumBR(s) { s = String(s || '').trim().replace(/\s|R\$|US\$/g, ''); if (!/^-?[\d.,]+$/.test(s)) return NaN; if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, ''); return Number(s); }
function parseDate(s) { s = String(s || '').trim(); let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (m) return `${m[3]}-${m[2]}-${m[1]}`; m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`; return null; }
function parseCSV(txt) {
  const lines = txt.replace(/\r/g, '').split('\n').filter(l => l.trim()); if (!lines.length) return null;
  const dl = [';', '\t', ','].map(c => [c, lines[0].split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const split = l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === dl && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); };
  return { cab: split(lines[0]), linhas: lines.slice(1).map(split) };
}
function parseOFX(txt) {
  const out = []; const re = /<STMTTRN>([\s\S]*?)(<\/STMTTRN>|(?=<STMTTRN>)|$)/gi; let m;
  const tag = (b, n) => { const r = new RegExp('<' + n + '>([^<\\r\\n]*)', 'i').exec(b); return r ? r[1].trim() : ''; };
  while ((m = re.exec(txt))) { const b = m[1]; if (!/TRNAMT/i.test(b)) continue; out.push([tag(b, 'DTPOSTED').slice(0, 8), tag(b, 'MEMO') || tag(b, 'NAME'), tag(b, 'TRNAMT'), tag(b, 'FITID')]); }
  return out.length ? { cab: ['Data', 'Descrição', 'Valor', 'Identificador'], linhas: out } : null;
}
function suggestCat(desc, v) {
  const n = norm(desc), M = [['internet', 'casa', 'Internet'], ['energia', 'casa', 'Energia'], ['farmacia', 'saude', 'Farmácia'], ['clinica', 'saude', 'Consultas'], ['padaria', 'mercado', 'Padaria'], ['mercado', 'mercado', 'Supermercado'], ['restaurante', 'restaurantes', 'Restaurante'], ['tarifa', 'tarifas', ''], ['posto', 'transporte', 'Combustível'], ['uber', 'transporte', 'Aplicativo'], ['mobilidade', 'transporte', 'Aplicativo'], ['aluguel', 'moradia', 'Aluguel'], ['cond', 'moradia', 'Condomínio']];
  for (const [k, c, s] of M) if (n.includes(k)) return [c, s];
  return v > 0 ? ['outrasrec', ''] : ['semcat', ''];
}
function dedupe(conta, r, arq, batch) {
  if (r.ext) { const t = T.find(t => t.ext === r.ext && t.st !== 'cancelado') || T.find(t => t.ext === r.ext); if (t) return { st: 'duplicado', t, motivo: 'Identificador da instituição já importado' }; if (batch.some(x => x !== r && x.ext === r.ext && x.pos < r.pos)) return { st: 'duplicado', motivo: 'Identificador repetido no próprio arquivo' }; }
  const sameFile = T.find(t => t.arq === arq && t.pos === r.pos && Math.abs(t.v - r.v) < 0.005); if (sameFile) return { st: 'duplicado', t: sameFile, motivo: 'Mesmo arquivo e posição já importados' };
  const c = T.filter(t => t.conta === conta && t.st !== 'cancelado' && !t.ext && Math.abs(t.v - r.v) < 0.005 && Math.abs(dDiff(t.d, r.d)) <= 2).sort((a, b) => sim(b.desc, r.desc) - sim(a.desc, r.desc));
  if (c.length) return { st: 'revisar', t: c[0], motivo: `Pode ser "${c[0].desc}" de ${fd(c[0].d)} (mesmo valor e conta)` };
  return { st: 'novo' };
}
ACT.newImp = d => {
  const S = { step: 1, conta: d.conta || 'a3', arq: '', raw: null, map: { d: 0, desc: 1, v: 2, ext: 3 }, rows: [] };
  let dl;
  const body = () => {
    if (S.step === 1) return `<div class="fields">${F('Conta do extrato', 'conta', { val: S.conta, opts: accOpts() })}<label class="f full" for="f-file">Arquivo OFX ou CSV<input id="f-file" name="file" type="file" accept=".ofx,.csv,.txt"></label></div>
      <div class="drop gap"><span>Não tem um arquivo à mão?</span><button type="button" class="btn" id="usesample">Usar extrato de exemplo (${SAMPLE_CSV.arquivo})</button><span class="note">7 registros de dezembro da Conta digital, com casos de duplicidade e erro.</span></div>`;
    if (S.step === 2) return `<p style="margin-top:0">Indique qual coluna de <b>${esc(S.arq)}</b> corresponde a cada campo.</p><div class="mapping">${[['d', 'Data *'], ['desc', 'Descrição *'], ['v', 'Valor *'], ['ext', 'Identificador (opcional)']].map(([k, l]) => `<label class="f" for="map-${k}">${l}<select id="map-${k}" name="map_${k}">${k === 'ext' ? '<option value="-1">Nenhuma</option>' : ''}${S.raw.cab.map((c, i) => `<option value="${i}" ${S.map[k] === i ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`).join('')}</div>
      <h3 class="gap2">Primeiras linhas</h3><div class="tbl"><table><thead><tr>${S.raw.cab.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${S.raw.linhas.slice(0, 3).map(l => `<tr>${l.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    const R = S.rows, cnt = s => R.filter(r => r.res.st === s).length, ds_ = R.filter(r => r.d).map(r => r.d).sort();
    return `<div class="kpis" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr))"><div class="kpi"><span class="l">Registros</span><span class="v">${R.length}</span></div><div class="kpi"><span class="l">Novos</span><span class="v up">${cnt('novo')}</span></div><div class="kpi"><span class="l">Duplicados</span><span class="v">${cnt('duplicado')}</span></div><div class="kpi"><span class="l">Revisar</span><span class="v warnc">${cnt('revisar')}</span></div><div class="kpi"><span class="l">Inconsistências</span><span class="v down">${cnt('inválido')}</span></div></div>
      <p class="note">Conta: <b>${esc(accOf(S.conta).nome)}</b> · Período: ${ds_.length ? fd(ds_[0]) + ' a ' + fd(ds_.at(-1)) : '—'} · Arquivo: ${esc(S.arq)}. Revise categorias e descrições antes de confirmar.</p>
      <div class="tbl"><table class="stack"><thead><tr><th>#</th><th>Data</th><th>Descrição</th><th class="n">Valor</th><th>Categoria</th><th>Situação</th></tr></thead><tbody>
      ${R.map((r, i) => `<tr><td>${r.pos}</td><td>${r.d ? fd(r.d) : esc(r.rawD)}</td><td>${r.res.st === 'novo' || r.res.st === 'revisar' ? `<input name="desc_${i}" value="${esc(r.desc)}" style="min-height:36px;font-size:14px">` : esc(r.desc)}</td><td class="n">${isFinite(r.v) ? money(r.v, accOf(S.conta).m) : esc(r.rawV)}</td>
        <td>${r.res.st === 'novo' || r.res.st === 'revisar' ? `<select name="cat_${i}" style="min-height:36px;font-size:14px">${catOpts().map(([v, l]) => `<option value="${v}" ${r.cat === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : '—'}</td>
        <td>${badge(r.res.st)}<span class="sub">${esc(r.res.motivo || '')}</span>${r.res.st === 'revisar' ? `<select name="esc_${i}" style="min-height:36px;font-size:14px;margin-top:4px"><option value="conc">Conciliar com o existente</option><option value="novo">São distintos: importar</option></select>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  };
  const show = () => { dl.querySelector('.mbody').innerHTML = body(); dl.querySelector('footer .pri').textContent = S.step === 3 ? 'Confirmar importação' : 'Continuar'; dl.querySelector('.ferr').hidden = true; bindStep(); };
  const build = () => {
    S.rows = S.raw.linhas.map((l, i) => { const rawD = l[S.map.d], rawV = l[S.map.v], d0 = parseDate(rawD), v = parseNumBR(rawV), desc = l[S.map.desc] || '', ext = S.map.ext >= 0 ? (l[S.map.ext] || '').trim() : ''; const [cat, sub] = suggestCat(desc, v); return { pos: i + 1, d: d0, v, desc, ext, rawD, rawV, cat, sub }; });
    S.rows.forEach(r => { r.res = !r.d ? { st: 'inválido', motivo: 'Data inválida' } : !isFinite(r.v) ? { st: 'inválido', motivo: 'Valor inválido' } : !r.desc.trim() ? { st: 'inválido', motivo: 'Sem descrição' } : dedupe(S.conta, r, S.arq, S.rows); });
  };
  const load = (name, txt) => {
    const ext = name.split('.').pop().toLowerCase(); S.arq = name;
    if (!['ofx', 'csv', 'txt'].includes(ext)) { DOCS.unshift({ id: 'd' + Date.now(), nome: name, tipo: 'Extrato', env: HOJE, per: '—', st: 'formato não suportado', assoc: accOf(S.conta).nome, log: ['Formato .' + ext + ' não aceito. Use OFX ou CSV.'] }); log('Importação recusada', name + ' — formato não suportado'); return 'Formato não suportado. Envie um arquivo OFX ou CSV. A tentativa foi registrada em Documentos.'; }
    S.raw = ext === 'ofx' ? parseOFX(txt) : parseCSV(txt);
    if (!S.raw || !S.raw.linhas.length) return 'Não foi possível ler registros neste arquivo. Verifique se o conteúdo não está vazio ou corrompido.';
    if (ext === 'ofx') { S.map = { d: 0, desc: 1, v: 2, ext: 3 }; build(); S.step = 3; } else { const h = S.raw.cab.map(norm); const f = (...ks) => Math.max(0, h.findIndex(x => ks.some(k => x.includes(k)))); S.map = { d: f('data', 'date'), desc: f('hist', 'desc', 'memo'), v: f('valor', 'amount', 'value'), ext: h.findIndex(x => /ident|fitid|id$/.test(x)) }; S.step = 2; }
    show(); return null;
  };
  const bindStep = () => {
    if (S.step !== 1) return;
    $('#usesample', dl).onclick = () => { S.conta = SAMPLE_CSV.conta; dl.querySelector('[name=conta]').value = S.conta; S.raw = { cab: SAMPLE_CSV.cab, linhas: SAMPLE_CSV.linhas() }; S.arq = SAMPLE_CSV.arquivo; S.map = { d: 0, desc: 1, v: 2, ext: 3 }; S.step = 2; show(); };
    dl.querySelector('[name=file]').onchange = e => { const fl = e.target.files[0]; if (!fl) return; S.conta = dl.querySelector('[name=conta]').value; const rd = new FileReader(); rd.onload = () => { const err = load(fl.name, String(rd.result)); if (err) { const p = dl.querySelector('.ferr'); p.textContent = err; p.hidden = false; } }; rd.onerror = () => { const p = dl.querySelector('.ferr'); p.textContent = 'Falha de leitura do arquivo.'; p.hidden = false; }; rd.readAsText(fl, 'utf-8'); };
  };
  dl = modal({ title: 'Importar extrato', wide: true, okLabel: 'Continuar', body: '', onOpen: x => { dl = x; show(); if (d.pre) { const err = load(d.pre.nome, d.pre.txt); if (err) { const p = dl.querySelector('.ferr'); p.textContent = err; p.hidden = false; } } },
    ok: v => {
      if (S.step === 1) { S.conta = v.conta; return 'Escolha um arquivo OFX/CSV ou use o extrato de exemplo.'; }
      if (S.step === 2) { S.map = { d: +v.map_d, desc: +v.map_desc, v: +v.map_v, ext: +v.map_ext }; if (new Set([S.map.d, S.map.desc, S.map.v]).size < 3) return 'Data, descrição e valor precisam vir de colunas diferentes.'; build(); S.step = 3; show(); return true; }
      let novos = 0, conc = 0; const a = accOf(S.conta);
      S.rows.forEach((r, i) => {
        if (v['desc_' + i] != null) r.desc = v['desc_' + i]; if (v['cat_' + i]) r.cat = v['cat_' + i];
        const h = [{ d: HOJE, h: hora(), a: 'Importado de ' + S.arq, u: 'Sistema' }];
        const mk = () => { addT({ d: r.d, desc: r.desc, tipo: r.v > 0 ? 'receita' : 'despesa', v: r.v, m: a.m, conta: a.id, cat: r.cat, sub: r.sub, st: 'confirmado', og: 'importacao', ext: r.ext || undefined, arq: S.arq, pos: r.pos, hist: h }); novos++; };
        if (r.res.st === 'novo') mk();
        else if (r.res.st === 'revisar') { if (v['esc_' + i] === 'novo') mk(); else { const t = r.res.t; t.st = 'conciliado'; t.ext = r.ext || `${S.arq}#${r.pos}`; t.arq = S.arq; t.pos = r.pos; t.hist.push({ d: HOJE, h: hora(), a: 'Conciliado na importação de ' + S.arq, u: 'Você' }); conc++; } }
      });
      const dup = S.rows.filter(r => r.res.st === 'duplicado').length, inv = S.rows.filter(r => r.res.st === 'inválido').length;
      IMPORTS.unshift({ id: 'im' + Date.now(), arq: S.arq, conta: a.id, d: HOJE, h: hora(), lidos: S.rows.length, novos, dup, rev: conc, inv, res: inv ? 'Concluída com falhas' : 'Concluída' });
      if (!DOCS.some(x => x.nome === S.arq && !x.del)) DOCS.unshift({ id: 'd' + Date.now(), nome: S.arq, tipo: 'Extrato', env: HOJE, per: '—', st: inv ? 'com falhas' : 'processado', assoc: a.nome, log: [`${S.rows.length} registros lidos`, `${novos} lançamentos criados`, `${conc} conciliados com lançamentos existentes`, `${dup} duplicados ignorados`, ...(inv ? [`${inv} não processados: ` + S.rows.filter(r => r.res.st === 'inválido').map(r => `linha ${r.pos} (${r.res.motivo.toLowerCase()})`).join(', ')] : [])] });
      log('Importação', `${S.arq}: ${novos} novos, ${conc} conciliados, ${dup} duplicados, ${inv} inválidos`);
      toast(`Importação concluída: ${novos} novos, ${conc} conciliados, ${dup} duplicados ignorados${inv ? `, ${inv} com erro` : ''}.`);
    } });
};
