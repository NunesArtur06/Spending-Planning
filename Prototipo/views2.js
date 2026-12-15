/* Módulos: Metas, Orçamentos, Investimentos, Contas a pagar, Relatórios, Documentos, Configurações + navegação global */

/* ================= METAS ================= */
function goalProj(g, i) { if (i.st === 'concluída' || i.rest <= 0) return null; if (i.ritmo <= 0) return 'sem aportes recentes'; return fd(addM(HOJE, Math.ceil(i.rest / i.ritmo))); }
function vMetas() {
  const G = GOALS.filter(g => !g.arq), I = G.map(g => [g, goalInfo(g)]), arq = GOALS.filter(g => g.arq);
  const prox = G.filter(g => g.prazo >= HOJE).sort((a, b) => a.prazo.localeCompare(b.prazo))[0];
  const risco = I.filter(([, i]) => i.st === 'em risco' || i.st === 'atrasada');
  const contas = [...new Set(GOALS.flatMap(g => Object.keys(g.aloc)))].map(accOf);
  return `<div class="ph"><div><h1>Metas financeiras</h1><p>Metas dão finalidade a um dinheiro que já existe nas contas. Elas não aumentam o patrimônio.</p></div><button class="btn pri" data-act="newGoal">${ic('plus', 18)} Nova meta</button></div>
  <div class="kpis"><div class="kpi"><span class="l">Metas ativas</span><span class="v">${G.length}</span></div><div class="kpi"><span class="l">Soma dos valores-alvo</span><span class="v">${mb(sum(G, g => g.alvo))}</span></div>
    <div class="kpi"><span class="l">Total reservado</span><span class="v">${mb(sum(I, x => x[1].res))}</span><span class="d">${pct(sum(I, x => x[1].res) / sum(G, g => g.alvo), 0)} do total</span></div>
    <div class="kpi"><span class="l">Próximo prazo</span><span class="v" style="font-size:18px">${prox ? esc(prox.nome) : '—'}</span><span class="d">${prox ? fd(prox.prazo) : ''}</span></div>
    <div class="kpi"><span class="l">Em risco ou atrasadas</span><span class="v ${risco.length ? 'warnc' : ''}">${risco.length}</span><span class="d">${risco.map(([g]) => esc(g.nome)).join(', ') || 'nenhuma'}</span></div></div>
  <section class="panel gap"><header><h2>Alocação interna por conta</h2><span class="note">a soma alocada não pode passar do saldo</span></header>
    ${contas.map(a => { const s = saldo(a.id), al = alocado(a.id); return `<div style="margin-bottom:12px"><div class="row sp" style="font-size:14px"><span><b>${esc(a.nome)}</b> <span class="mut">saldo ${money(s, a.m)}</span></span><span>alocado ${money(al, a.m)} · <b>livre ${money(s - al, a.m)}</b></span></div>${bar(s ? al / s : 0, 'x')}</div>`; }).join('')}</section>
  <div class="g3 gap">${I.map(([g, i]) => { const pj = goalProj(g, i); return `<section class="panel goal">
    <div class="hd"><div><div class="note">${GOAL_CATS[g.cat]} · prioridade ${esc(g.prio)}${g.part.length > 1 ? ' · compartilhada' : ''}</div><h3 style="font:400 23px/1.15 var(--fd);margin:2px 0 0">${esc(g.nome)}</h3></div>${badge(i.st)}</div>
    <div class="v">${mb(i.res)} <span class="mut" style="font-size:14px;font-weight:400">de ${mb(g.alvo)}</span></div>
    ${bar(i.p, i.st === 'em risco' ? 'warn' : i.st === 'atrasada' ? 'err' : 'x')}<div class="row sp note"><span>${pct(i.p, 0)} concluído</span><span>faltam ${mb(i.rest)}</span></div>
    ${i.rest > 0 ? `<div class="minis"><div>Por mês<b>${mb(i.nec)}</b></div><div>Por semana<b>${mb(i.porSem)}</b></div><div>Por dia<b>${mb(i.porDia)}</b></div></div>` : ''}
    <div class="note">Prazo ${fd(g.prazo)}${i.dias ? ` · ${Math.round(i.meses)} meses` : ' · prazo encerrado'} · ritmo atual ${mb(i.ritmo)}/mês</div>
    ${i.st === 'em risco' ? `<div class="callout warn">No ritmo atual, a meta seria atingida em ${pj}, depois do prazo.</div>` : i.st === 'atrasada' ? `<div class="callout err">O prazo passou com ${mb(i.rest)} em falta. Ajuste o prazo ou o valor-alvo.</div>` : ''}
    <div class="row"><button class="btn sm pri" data-act="goalMove" data-id="${g.id}" data-t="aporte">Aportar</button><button class="btn sm" data-act="goalMove" data-id="${g.id}" data-t="retirada">Retirar</button><button class="btn sm" data-act="goalOpen" data-id="${g.id}">Detalhes</button></div></section>`; }).join('')}</div>
  <p class="note gap">Premissas: o aporte necessário divide o valor restante pelo tempo até o prazo, sem considerar rendimentos futuros. O ritmo atual é a média mensal de aportes menos retiradas dos últimos 6 meses.</p>
  ${arq.length ? `<details class="gap"><summary>${arq.length} metas arquivadas</summary>${arq.map(g => `<div class="li"><span>${esc(g.nome)}</span><button class="btn sm" data-act="goalArch" data-id="${g.id}">Reativar</button></div>`).join('')}</details>` : ''}`;
}
ACT.goalOpen = d => {
  const g = GOALS.find(x => x.id === d.id);
  drawer(g.nome, () => {
    const i = goalInfo(g), disp = sum(Object.keys(g.aloc), c => conv(Math.max(0, livre(c)), accOf(c).m));
    const ms = ['2026-06', ...MONTHS], cum = ms.map(k => sum(g.hist.filter(h => h.d.slice(0, 7) <= k && h.tipo !== 'parâmetro'), h => (h.tipo === 'retirada' ? -1 : 1) * conv(h.v, accOf(h.conta).m)));
    CH.set('gev', el => lines(el, { labels: ms.map(fmes), series: [{ name: 'Reservado', color: 'var(--p0)', vals: cum }, { name: 'Valor-alvo', color: 'var(--p1)', vals: ms.map(() => g.alvo), dash: true }] }));
    const byU = {}; g.hist.filter(h => h.tipo !== 'parâmetro').forEach(h => byU[h.u] = (byU[h.u] || 0) + (h.tipo === 'retirada' ? -1 : 1) * conv(h.v, accOf(h.conta).m));
    return `<p style="margin-top:0">${esc(g.desc)}</p><div class="row" style="margin-bottom:16px">${badge(i.st)}<button class="btn sm pri" data-act="goalMove" data-id="${g.id}" data-t="aporte">Aportar</button><button class="btn sm" data-act="goalMove" data-id="${g.id}" data-t="retirada">Retirar</button><button class="btn sm" data-act="goalEdit" data-id="${g.id}">Editar parâmetros</button><button class="btn sm" data-act="goalArch" data-id="${g.id}">Arquivar</button></div>
    <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="kpi"><span class="l">Reservado</span><span class="v" style="font-size:18px">${mb(i.res)}</span></div><div class="kpi"><span class="l">Livre nas contas da meta</span><span class="v" style="font-size:18px">${mb(disp)}</span></div><div class="kpi"><span class="l">Ainda necessário</span><span class="v" style="font-size:18px">${mb(i.rest)}</span></div></div>
    <dl class="kv gap"><dt>Categoria</dt><dd>${GOAL_CATS[g.cat]}</dd><dt>Valor-alvo</dt><dd>${mb(g.alvo)}</dd><dt>Início e prazo</dt><dd>${fd(g.inicio)} → ${fd(g.prazo)}</dd><dt>Prioridade</dt><dd>${esc(g.prio)}</dd>
    <dt>Contas associadas</dt><dd>${Object.entries(g.aloc).map(([c, v]) => `${esc(accOf(c).nome)}: ${money(v, accOf(c).m)}`).join('<br>') || '—'}</dd><dt>Participantes</dt><dd>${g.part.map(p => `${esc(p)}${byU[p] != null ? ` (${mb(byU[p])})` : ''}`).join(', ')}</dd></dl>
    <h3 class="gap2">Evolução do valor reservado</h3>${chart('gev', CH.get('gev'), 180)}
    <div class="callout gap">Aporte por mês até o prazo: <b>${mb(i.nec)}</b>. Cálculo linear, sem prometer rendimento futuro. ${i.ritmo < i.nec ? `O ritmo atual (${mb(i.ritmo)}/mês) é insuficiente.` : 'O ritmo atual é suficiente.'}</div>
    <h3 class="gap2">Histórico</h3><div class="tbl"><table class="stack"><thead><tr><th>Data</th><th>Movimento</th><th class="n">Valor</th><th>Conta</th><th>Responsável</th><th>Observação</th></tr></thead><tbody>${[...g.hist].reverse().map(h => `<tr><td>${fd(h.d)}</td><td>${esc(h.tipo)}</td><td class="n">${h.tipo === 'parâmetro' ? '—' : money((h.tipo === 'retirada' ? -1 : 1) * h.v, accOf(h.conta).m)}</td><td>${h.conta ? esc(accOf(h.conta).nome) : '—'}</td><td>${esc(h.u)}</td><td>${esc(h.obs)}</td></tr>`).join('')}</tbody></table></div>`;
  });
};
ACT.goalMove = d => {
  const g = GOALS.find(x => x.id === d.id), ap = d.t === 'aporte';
  const contas = ap ? accOpts().filter(([id]) => accOf(id).tipo !== 'investimento' || g.aloc[id] != null) : Object.keys(g.aloc).filter(c => g.aloc[c] > 0).map(c => [c, `${accOf(c).nome} — ${money(g.aloc[c], accOf(c).m)} alocados`]);
  if (!contas.length) { modal({ title: 'Nada para retirar', cancel: 'Fechar', body: '<p>Esta meta não tem valor alocado.</p>' }); return; }
  const def = Object.keys(g.aloc)[0] || 'a2';
  modal({ title: (ap ? 'Aportar em ' : 'Retirar de ') + g.nome, okLabel: ap ? 'Registrar aporte' : 'Registrar retirada', body: `<div class="fields">${F('Conta', 'conta', { val: def, opts: contas })}${F('Valor (na moeda da conta)', 'v', { type: 'number', req: true })}${F('Data', 'd', { type: 'date', val: HOJE })}${F('Responsável', 'u', { opts: g.part })}${F('Observação', 'obs', { full: true })}</div>
    <p class="note" id="livreinfo"></p><p class="note">${ap ? 'O aporte reserva parte do saldo da conta para a meta. Não é uma receita e não altera o patrimônio.' : 'A retirada libera o valor reservado. Não gera receita.'}</p>`,
    onOpen: (dl, f) => { const upd = () => { const c = f.conta.value, a = accOf(c); $('#livreinfo', dl).textContent = ap ? `${a.nome}: saldo ${money(saldo(c), a.m)}, já alocado ${money(alocado(c), a.m)}, livre ${money(livre(c), a.m)}.` : `Alocado nesta conta: ${money(g.aloc[c] || 0, a.m)}.`; }; f.conta.onchange = upd; upd(); },
    ok: v => {
      const val = nval(v.v), a = accOf(v.conta); if (!(val > 0)) return 'Informe um valor maior que zero.';
      if (ap && val > livre(v.conta) + 0.005) return `A soma alocada passaria do saldo de ${a.nome}. Livre para alocar: ${money(livre(v.conta), a.m)}.`;
      if (!ap && val > (g.aloc[v.conta] || 0) + 0.005) return `Só há ${money(g.aloc[v.conta] || 0, a.m)} alocados nesta conta.`;
      g.aloc[v.conta] = r2((g.aloc[v.conta] || 0) + (ap ? val : -val)); g.hist.push({ d: v.d, tipo: ap ? 'aporte' : 'retirada', v: val, conta: v.conta, u: v.u, obs: v.obs });
      log(ap ? 'Aporte em meta' : 'Retirada de meta', `${g.nome} — ${money(val, a.m)}`); toast(ap ? 'Aporte registrado.' : 'Retirada registrada.');
    } });
};
ACT.goalEdit = d => {
  const g = GOALS.find(x => x.id === d.id);
  modal({ title: 'Editar parâmetros', body: `<div class="fields">${F('Nome', 'nome', { val: g.nome, req: true })}${F('Valor-alvo', 'alvo', { type: 'number', val: g.alvo, req: true })}${F('Prazo', 'prazo', { type: 'date', val: g.prazo, req: true })}${F('Prioridade', 'prio', { val: g.prio, opts: ['alta', 'média', 'baixa'] })}${F('Descrição', 'desc', { val: g.desc, full: true })}${F('Motivo da alteração', 'obs', { full: true })}</div><p class="note">Mudanças de prazo, valor-alvo e prioridade ficam no histórico da meta.</p>`,
    ok: v => { const alvo = nval(v.alvo); if (!(alvo > 0)) return 'Informe um valor-alvo válido.'; const ch = [];
      if (alvo !== g.alvo) ch.push(`valor-alvo ${mb(g.alvo)} → ${mb(alvo)}`); if (v.prazo !== g.prazo) ch.push(`prazo ${fd(g.prazo)} → ${fd(v.prazo)}`); if (v.prio !== g.prio) ch.push(`prioridade ${g.prio} → ${v.prio}`);
      Object.assign(g, { nome: v.nome.trim(), alvo, prazo: v.prazo, prio: v.prio, desc: v.desc }); if (ch.length) { g.hist.push({ d: HOJE, tipo: 'parâmetro', v: 0, conta: '', u: 'Você', obs: ch.join('; ') + (v.obs ? ' — ' + v.obs : '') }); log('Meta alterada', `${g.nome}: ${ch.join('; ')}`); } toast('Meta atualizada.'); } });
};
ACT.goalArch = d => { const g = GOALS.find(x => x.id === d.id); g.arq = !g.arq; if (g.arq && DR) DR.el.close(); log(g.arq ? 'Meta arquivada' : 'Meta reativada', g.nome); toast(g.arq ? 'Meta arquivada; a alocação foi liberada.' : 'Meta reativada.'); commit(); };
ACT.newGoal = () => modal({ title: 'Nova meta', body: `<div class="fields">${F('Nome', 'nome', { req: true })}${F('Categoria', 'cat', { opts: Object.entries(GOAL_CATS) })}${F('Valor-alvo', 'alvo', { type: 'number', req: true })}${F('Prioridade', 'prio', { val: 'média', opts: ['alta', 'média', 'baixa'] })}${F('Início', 'inicio', { type: 'date', val: HOJE })}${F('Prazo', 'prazo', { type: 'date', req: true, val: addM(HOJE, 12) })}${F('Participantes (separados por vírgula)', 'part', { val: 'Você', full: true })}${F('Descrição', 'desc', { full: true })}</div><p class="note">Depois de criada, faça aportes indicando de qual conta vem o dinheiro reservado.</p>`,
  ok: v => { const alvo = nval(v.alvo); if (!v.nome.trim()) return 'Dê um nome à meta.'; if (!(alvo > 0)) return 'Informe o valor-alvo.'; if (v.prazo <= v.inicio) return 'O prazo deve ser depois do início.';
    GOALS.push({ id: 'g' + Date.now(), nome: v.nome.trim(), desc: v.desc, cat: v.cat, alvo, inicio: v.inicio, prazo: v.prazo, prio: v.prio, aloc: {}, part: v.part.split(',').map(s => s.trim()).filter(Boolean), arq: false, hist: [{ d: HOJE, tipo: 'parâmetro', v: 0, conta: '', u: 'Você', obs: 'Meta criada' }] }); log('Meta criada', v.nome.trim()); toast('Meta criada.'); if (route() !== 'metas') go('metas'); } });

/* ================= ORÇAMENTOS ================= */
function vOrc() {
  const u = UI.orc, keys = Object.keys(BUDGETS).sort(), bi = budgetInfo(u.mes), last = keys.at(-1);
  const head = `<div class="ph"><div><h1>Orçamentos</h1><p>Limites planejados de despesas. Transferências, aportes e pagamentos de fatura não contam como gasto.</p></div>
    <div class="row"><label class="sr-only" for="orcmes" style="position:absolute;left:-9999px">Mês</label><select id="orcmes" data-chg="orcMes" style="width:auto">${keys.map(k => `<option value="${k}" ${k === u.mes ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>
    <button class="btn" data-act="orcCopy">Criar ${fmesL(nextK(last))} a partir de ${fmes(last)}</button>${bi ? `<button class="btn pri" data-act="orcEdit">Editar orçamento</button>` : ''}</div></div>`;
  if (!bi) return head + empty('Sem orçamento neste mês', 'Copie a estrutura de um mês anterior para começar.');
  const nd = bi.nd, el = bi.el, k = u.mes, daily = Array.from({ length: nd }, (_, i) => despesas(k + '-' + pad(i + 1), k + '-' + pad(i + 1)));
  const cum = []; daily.reduce((s, v, i) => (cum[i] = s + v), 0);
  const avg = el ? cum[el - 1] / el : 0;
  CH.set('orcp', e => lines(e, { labels: daily.map((_, i) => String(i + 1)), series: [{ name: 'Gasto acumulado', color: 'var(--p0)', vals: cum.map((v, i) => i < (bi.cur ? el : nd) ? v : null) }, ...(bi.cur ? [{ name: 'Projeção', color: 'var(--p0)', dash: true, vals: cum.map((v, i) => i >= el - 1 ? cum[el - 1] + avg * (i - el + 1) : null) }] : []), { name: 'Orçamento (ritmo linear)', color: 'var(--p1)', dash: true, vals: daily.map((_, i) => bi.plan * (i + 1) / nd) }] }));
  const others = Object.entries(T.filter(t => ACTIVE(t) && isDesp(t) && t.d.slice(0, 7) === k && !(t.cat in bi.b.cats)).reduce((o, t) => (o[t.cat] = (o[t.cat] || 0) - tv(t), o), {})).filter(([, v]) => v > 0.005);
  const prevKs = keys.filter(x => x <= k).slice(-3);
  const cats = Object.keys(bi.b.cats);
  return head + `
  <div class="kpis"><div class="kpi"><span class="l">Orçamento total</span><span class="v">${mb(bi.plan)}</span></div><div class="kpi"><span class="l">Total gasto</span><span class="v">${mb(bi.gasto)}</span>${bar(bi.p)}</div>
    <div class="kpi"><span class="l">Restante</span><span class="v ${bi.rest < 0 ? 'down' : ''}">${mb(bi.rest)}</span></div><div class="kpi"><span class="l">Consumido</span><span class="v">${pct(bi.p, 0)}</span></div>
    <div class="kpi"><span class="l">Dias restantes</span><span class="v">${bi.diasRest}</span><span class="d">de ${nd}</span></div><div class="kpi"><span class="l">Projeção até o fim do mês</span><span class="v">${mb(bi.proj)}</span><span class="d">${bi.cur ? 'ritmo médio de ' + mb(avg) + '/dia' : 'período encerrado'}</span></div>
    <div class="kpi"><span class="l">Situação</span><span class="v" style="font-size:16px">${badge(bi.st)}</span><span class="d">alertas em ${bi.b.alertas.join('% e ')}%</span></div></div>
  <div class="g2 gap" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr))">
    <section><h2>Categorias orçadas</h2><div class="tbl"><table class="stack"><thead><tr><th>Categoria</th><th class="n">Planejado</th><th class="n">Gasto</th><th class="n">Restante</th><th>Utilizado</th><th>Status</th></tr></thead><tbody>
      ${bi.rows.map(r => `<tr class="click" data-act="orcCat" data-c="${r.c}"><td>${sw(catOf(r.c).c)}<b>${esc(catOf(r.c).nome)}</b>${r.carry ? `<span class="sub">inclui ${mb(r.carry)} do mês anterior</span>` : ''}</td><td class="n">${mb(r.plan)}</td><td class="n">${mb(r.g)}</td><td class="n ${r.rest < 0 ? 'down' : ''}">${mb(r.rest)}</td><td style="min-width:110px">${bar(r.p)}<span class="sub">${pct(r.p, 0)}</span></td><td>${badge(r.st)}</td></tr>
        ${r.subs.map(s => `<tr class="click" data-act="orcCat" data-c="${r.c}"><td style="padding-left:28px">↳ ${esc(s.sub)}</td><td class="n">${mb(s.plan)}</td><td class="n">${mb(s.g)}</td><td class="n ${s.rest < 0 ? 'down' : ''}">${mb(s.rest)}</td><td>${bar(s.p)}<span class="sub">${pct(s.p, 0)}</span></td><td>${badge(s.st)}</td></tr>`).join('')}`).join('')}
      ${others.map(([c, v]) => `<tr class="click" data-act="orcCat" data-c="${c}"><td>${sw(catOf(c).c)}${esc(catOf(c).nome)}<span class="sub">sem orçamento definido</span></td><td class="n">—</td><td class="n">${mb(v)}</td><td class="n">—</td><td></td><td>${badge('atenção')}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="panel"><header><h2>Tendência de consumo</h2><span class="note">${fmesL(k)}</span></header>${chart('orcp', CH.get('orcp'), 260)}<div class="legend"><span>${sw(0)}Gasto acumulado${bi.cur ? ' (tracejado: projeção)' : ''}</span><span>${sw(1)}Orçamento em ritmo linear</span></div>
      <p class="note">${bi.cur ? `No ritmo atual o mês fecha em ${mb(bi.proj)}, ${bi.proj > bi.plan ? `${mb(bi.proj - bi.plan)} acima` : `${mb(bi.plan - bi.proj)} abaixo`} do orçamento.` : ''}</p></section>
  </div>
  <div class="g2 gap2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr))">
    <section>${calHeat(u.cal)}</section>
    <section><h2>Comparação com meses anteriores</h2>
      ${cats.map(c => { const vals = prevKs.map(x => gastoCat(x, c)), mx = Math.max(...vals, ...prevKs.map(x => BUDGETS[x].cats[c] || 0), 1); return `<div style="margin-bottom:12px"><div style="font-size:14px;font-weight:500">${sw(catOf(c).c)}${esc(catOf(c).nome)}</div>${prevKs.map((x, j) => `<div class="steps"><div class="s" style="grid-template-columns:56px minmax(0,1fr) 110px"><span class="note">${fmes(x)}</span><div class="bar"><i style="width:${vals[j] / mx * 100}%;${x === k ? '' : 'background:var(--mut)'}"></i><span class="mk" style="left:${(BUDGETS[x].cats[c] || 0) / mx * 100}%"></span></div><span class="n" style="font-size:13px">${mb(vals[j])}</span></div></div>`).join('')}</div>`; }).join('')}
      <p class="note">Barras: gasto do mês. Traço vertical: valor planejado naquele mês.</p>
      <h3 class="gap">Configurações do período</h3>
      <label class="ck"><input type="checkbox" data-chg="orcRoll" ${bi.b.rollover ? 'checked' : ''}> Transferir o valor não utilizado para o mês seguinte</label>
      <p class="note">Alertas de consumo em ${bi.b.alertas.join('% e ')}% — altere em Editar orçamento.</p></section>
  </div>`;
}
function calHeat(k) {
  const f = k + '-01', to = monthEnd(k), nd = +to.slice(8), off = (pd(f).getDay() + 6) % 7, sel = UI.orc.dia;
  const days = Array.from({ length: nd }, (_, i) => { const d = k + '-' + pad(i + 1), L = txIn(d, d, isDesp); return { d, v: -sum(L, tv), n: L.length }; });
  const mx = Math.max(...days.map(x => x.v), 1), L = sel && sel.slice(0, 7) === k ? txIn(sel, sel, isDesp) : [];
  return `<div class="row sp" style="margin-bottom:10px"><h2 style="margin:0">Calendário de gastos</h2><div class="row"><button class="icon" data-act="calNav" data-n="-1" aria-label="Mês anterior">${ic('left')}</button><b style="min-width:130px;text-align:center">${fmesL(k)}</b><button class="icon" data-act="calNav" data-n="1" aria-label="Próximo mês">${ic('right')}</button></div></div>
  <div class="cal">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(w => `<span class="wd">${w}</span>`).join('')}${'<span class="day out"></span>'.repeat(off)}
  ${days.map(x => { const i = Math.round(x.v / mx * 85); return `<button class="day ${i > 45 ? 'hi' : ''} ${x.d === HOJE ? 'today' : ''}" style="--i:${i}%" data-act="calDay" data-d="${x.d}" aria-pressed="${x.d === sel}" aria-label="${fd(x.d)}: ${mb(x.v)} em ${x.n} transações"><span class="dn">${+x.d.slice(8)}</span>${x.n ? `<small>${compact(x.v)}</small><small>${x.n} tx</small>` : ''}</button>`; }).join('')}</div>
  <p class="note">Cor mais intensa indica dias com mais gasto. Selecione um dia para ver as transações.</p>
  ${sel && sel.slice(0, 7) === k ? `<h3 class="gap">${fd(sel)}</h3>${L.length ? `<div class="list">${L.map(t => `<button class="li" data-act="txOpen" data-id="${t.id}"><span><span class="t">${esc(t.desc)}</span><br><span class="s">${esc(catOf(t.cat).nome)} · ${esc(srcName(t))}</span></span><span class="n">${money(t.v, t.m)}</span></button>`).join('')}</div>` : '<p class="note">Sem despesas neste dia.</p>'}` : ''}`;
}
ACT.orcMes = (d, el) => { UI.orc.mes = el.value; UI.orc.cal = el.value; UI.orc.dia = null; render(); };
ACT.calNav = d => { UI.orc.cal = nextK(UI.orc.cal, +d.n); UI.orc.dia = null; render(); };
ACT.calDay = d => { UI.orc.dia = UI.orc.dia === d.d ? null : d.d; render(); };
ACT.orcCat = d => goTx({ cat: d.c, de: UI.orc.mes + '-01', ate: monthEnd(UI.orc.mes) });
ACT.orcRoll = (d, el) => { const b = BUDGETS[UI.orc.mes]; b.rollover = el.checked; log('Orçamento alterado', `${fmesL(UI.orc.mes)}: transferência de saldo ${el.checked ? 'ativada' : 'desativada'}`); render(); };
ACT.orcCopy = () => {
  const keys = Object.keys(BUDGETS).sort(), last = keys.at(-1), nx = nextK(last);
  modal({ title: 'Criar orçamento de ' + fmesL(nx), okLabel: 'Criar', body: `<p style="margin-top:0">A estrutura de ${fmesL(last)} (categorias, subcategorias, limites e alertas) será copiada. Depois você pode ajustar os valores.</p>`,
    ok: () => { const b = BUDGETS[last]; BUDGETS[nx] = { cats: { ...b.cats }, subs: { ...b.subs }, rollover: b.rollover, alertas: [...b.alertas] }; UI.orc.mes = nx; UI.orc.cal = nx; log('Orçamento criado', `${fmesL(nx)} copiado de ${fmesL(last)}`); toast('Orçamento criado.'); } });
};
ACT.orcEdit = () => {
  const k = UI.orc.mes, b = BUDGETS[k];
  modal({ title: 'Orçamento de ' + fmesL(k), wide: true, body: `<p class="note" style="margin-top:0">Período mensal. Deixe 0 para tirar a categoria do orçamento.</p><div class="fields">${CATS.filter(c => c.tipo === 'despesa' && !c.arq).map(c => F(c.nome, 'c_' + c.id, { type: 'number', val: b.cats[c.id] || 0 })).join('')}</div>
    <h3 class="gap2">Limites por subcategoria</h3><div class="fields">${CATS.filter(c => c.tipo === 'despesa' && c.subs.length).flatMap(c => c.subs.map(s => [c, s])).filter(([c, s]) => b.subs[c.id + ':' + s] != null || ['Delivery', 'Farmácia', 'Combustível'].includes(s)).map(([c, s]) => F(`${c.nome} › ${s}`, 's_' + c.id + ':' + s, { type: 'number', val: b.subs[c.id + ':' + s] || 0 })).join('')}</div>
    <h3 class="gap2">Alertas</h3><div class="fields">${F('Primeiro alerta (%)', 'al1', { type: 'number', val: b.alertas[0], attrs: 'step="1" min="1" max="100"' })}${F('Segundo alerta (%)', 'al2', { type: 'number', val: b.alertas[1], attrs: 'step="1" min="1" max="200"' })}</div>`,
    ok: v => { const cats = {}, subs = {}; for (const [kk, x] of Object.entries(v)) { const n = nval(x); if (kk.startsWith('c_') && n > 0) cats[kk.slice(2)] = n; if (kk.startsWith('s_') && n > 0) subs[kk.slice(2)] = n; }
      if (!Object.keys(cats).length) return 'Defina ao menos uma categoria.'; const a1 = nval(v.al1), a2 = nval(v.al2); if (!(a1 > 0 && a2 >= a1)) return 'O segundo alerta deve ser maior ou igual ao primeiro.';
      const old = sum(Object.values(b.cats)); Object.assign(b, { cats, subs, alertas: [a1, a2] }); log('Orçamento alterado', `${fmesL(k)}: total ${mb(old)} → ${mb(sum(Object.values(cats)))}`); toast('Orçamento salvo.'); } });
};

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
  CH.set('invev', el => lines(el, { labels: MONTHS.map(fmes), series: [{ name: 'Valor de mercado', color: 'var(--p0)', vals: mk }, { name: 'Total aportado', color: 'var(--p1)', vals: ap }, ...(u.bench ? [{ name: 'Referência CDI (exemplo)', color: 'var(--p3)', vals: bench, dash: true }] : [])], zero: false }));
  const rm = MONTHS.map(k => sum(INV_MOVS.filter(m => m.tipo === 'rendimento' && m.d.slice(0, 7) === k && (!filt || ids.includes(m.ativo))), m => m.v));
  CH.set('invr', el => bars(el, { labels: MONTHS.map(fmes), series: [{ name: 'Rendimentos', color: 'var(--p6)', vals: rm }] }));
  const cls = {}; A.forEach(a => cls[a.classe] = (cls[a.classe] || 0) + invValue(a)); const clsL = Object.entries(cls).sort((a, b) => b[1] - a[1]);
  const opts = (k, arr) => `<option value="">Todas</option>${[...new Set(arr)].map(x => `<option ${u[k] === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;
  const stale = a => dDiff(a.dt, HOJE) > 7;
  const stp = [['Valor em 1 jul', mk[0], 'mut'], ['+ Compras de ativos', compras, ''], ['− Vendas e resgates', -vendas, 'err'], ['± Valorização de mercado', valz, valz >= 0 ? '' : 'err'], ['Valor em ' + fdm(HOJE), mk.at(-1), 'mut']], smax = Math.max(...stp.map(s => Math.abs(s[1])));
  return `<div class="ph"><div><h1>Investimentos</h1><p>Posições a valor de mercado. Aportes, rendimentos e valorização aparecem separados.</p></div><div class="row"><button class="btn pri" data-act="invMov">${ic('plus', 18)} Registrar movimentação</button><button class="btn" data-act="invNew">Nova posição</button></div></div>
  <div class="filters"><label>Instituição<select data-chg="invF" name="inst">${opts('inst', ASSETS.map(a => a.inst))}</select></label><label>Classe<select data-chg="invF" name="classe">${opts('classe', ASSETS.map(a => a.classe))}</select></label>
    <label class="ck" style="flex:0 0 auto;max-width:none;align-self:flex-end"><input type="checkbox" data-chg="invB" ${u.bench ? 'checked' : ''}> Comparar com referência CDI</label></div>
  <div class="kpis"><div class="kpi"><span class="l">Patrimônio a mercado</span><span class="v">${mb(mkt)}</span><span class="d">${A.length} posições</span></div><div class="kpi"><span class="l">Total aportado (custo)</span><span class="v">${mb(cost)}</span></div>
    <div class="kpi"><span class="l">Resultado não realizado</span><span class="v ${unr >= 0 ? 'up' : 'down'}">${mb(unr)}</span><span class="d">${pct(unr / cost)}</span></div><div class="kpi"><span class="l">Rendimentos recebidos</span><span class="v">${mb(rend)}</span><span class="d">jul a dez/2026</span></div>
    ${filt ? '' : `<div class="kpi"><span class="l">Rentabilidade no período</span><span class="v">${pct(rent)}</span><span class="d">jul a dez, descontados aportes</span></div><div class="kpi"><span class="l">Variação do patrimônio</span><span class="v">${mb(mk.at(-1) - mk[0])}</span><span class="d">${pct((mk.at(-1) - mk[0]) / mk[0])} desde 1 jul</span></div>`}</div>
  <div class="g2 gap">
    <section class="panel"><header><h2>Evolução: aportes × valor de mercado</h2><span class="note">carteira completa</span></header>${chart('invev', CH.get('invev'), 240)}<div class="legend"><span>${sw(0)}Valor de mercado</span><span>${sw(1)}Total aportado</span>${u.bench ? `<span>${sw(3)}Referência CDI (0,89% a.m., exemplo)</span>` : ''}</div></section>
    <section class="panel"><header><h2>De onde veio a variação</h2><span class="note">jul a dez/2026</span></header>
      ${filt ? '<p class="note">Disponível para a carteira completa. Limpe os filtros.</p>' : `<div class="steps">${stp.map(([l, v, c]) => `<div class="s"><span>${l}</span><div class="bar"><i class="${c}" style="width:${Math.abs(v) / smax * 100}%"></i></div><b class="n">${mb(v)}</b></div>`).join('')}</div>`}
      <dl class="kv gap" style="font-size:13px"><dt>Aporte</dt><dd>dinheiro enviado da conta para a corretora</dd><dt>Compra</dt><dd>aquisição de ativo com esse dinheiro</dd><dt>Rendimento</dt><dd>juros, dividendos e proventos (${mb(rend)}, pagos em conta)</dd><dt>Valorização</dt><dd>mudança no preço de mercado</dd><dt>Venda ou resgate</dt><dd>saída da posição e retorno à conta</dd></dl></section>
  </div>
  <div class="g2 gap">
    <section class="panel"><header><h2>Alocação por classe</h2></header>${clsL.map(([c, v], i) => `<div style="margin-bottom:10px"><div class="row sp" style="font-size:14px"><span>${sw(i)}${esc(c)}</span><span class="n">${mb(v)} · <b>${pct(v / mkt, 0)}</b></span></div><div class="bar"><i style="width:${v / mkt * 100}%;background:var(--p${i})"></i></div></div>`).join('')}</section>
    <section class="panel"><header><h2>Rendimentos por mês</h2></header>${chart('invr', CH.get('invr'), 200)}</section>
  </div>
  <h2 class="gap2">Posições</h2>
  <div class="tbl"><table class="stack"><thead><tr><th>Ativo</th><th class="n">Quantidade</th><th class="n">Preço médio</th><th class="n">Cotação</th><th class="n">Valor de mercado</th><th class="n">Resultado</th><th>Instituição</th><th></th></tr></thead><tbody>
  ${A.map(a => { const v = a.qtd * a.cot, r = v - a.qtd * a.pm; return `<tr><td><b>${esc(a.tk)}</b><span class="sub">${esc(a.nome)} · ${esc(a.classe)}</span></td><td class="n">${num(a.qtd, a.qtd % 1 ? 2 : 0)}</td><td class="n">${money(a.pm, a.m)}</td><td class="n">${money(a.cot, a.m)}<span class="sub ${stale(a) ? 'warnc' : ''}">${stale(a) ? 'desatualizada · ' : ''}${fd(a.dt)}</span></td><td class="n"><b>${money(v, a.m)}</b>${a.m !== SETTINGS.base ? `<span class="sub">${mb(conv(v, a.m))}</span>` : ''}</td><td class="n ${r >= 0 ? 'up' : 'down'}">${money(r, a.m)}<span class="sub">${pct(r / (a.qtd * a.pm))}</span></td><td>${esc(a.inst)}</td><td><button class="btn sm" data-act="invCot" data-id="${a.id}">Atualizar cotação</button></td></tr>`; }).join('')}</tbody></table></div>
  <p class="note">Cotações informadas manualmente com data da última atualização. A fonte automática de preços é um ponto em aberto da especificação.</p>
  <div class="g2 gap2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr))">
    <section><h2>Histórico de movimentações</h2><div class="tbl"><table class="stack"><thead><tr><th>Data</th><th>Tipo</th><th>Ativo</th><th class="n">Qtd.</th><th class="n">Valor</th></tr></thead><tbody>${movs.slice(0, 14).map(m => `<tr><td>${fd(m.d)}</td><td>${badge(m.tipo)}</td><td>${m.ativo ? esc(ASSETS.find(a => a.id === m.ativo)?.tk || '') : '—'}${m.obs ? `<span class="sub">${esc(m.obs)}</span>` : ''}</td><td class="n">${m.qtd ? num(m.qtd, m.qtd % 1 ? 2 : 0) : '—'}</td><td class="n ${m.v > 0 ? 'up' : ''}">${mb(m.v)}</td></tr>`).join('')}</tbody></table></div></section>
    <section><div class="row sp"><h2 style="margin:0">Lista de observação</h2><button class="btn sm" data-act="watchAdd">${ic('plus', 16)} Adicionar</button></div><p class="note">Ativos acompanhados. Não fazem parte do patrimônio.</p>
      ${WATCH.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Ativo</th><th class="n">Cotação</th><th class="n">Variação</th><th>Data e fonte</th><th></th></tr></thead><tbody>${WATCH.map((w, i) => `<tr><td><b>${esc(w.tk)}</b><span class="sub">${esc(w.nome)}</span></td><td class="n">${money(w.cot, w.m)}</td><td class="n ${w.vr >= 0 ? 'up' : 'down'}">${w.vr >= 0 ? '+' : ''}${num(w.vr, 1)}%</td><td>${fd(w.d)}<span class="sub">${esc(w.fonte)}</span></td><td><button class="btn sm" data-act="watchDel" data-i="${i}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : empty('Lista vazia')}</section>
  </div>`;
}
ACT.invF = (d, el) => { UI.inv[el.name] = el.value; render(); };
ACT.invB = (d, el) => { UI.inv.bench = el.checked; render(); };
ACT.invCot = d => { const a = ASSETS.find(x => x.id === d.id); modal({ title: 'Atualizar cotação — ' + a.tk, body: `<div class="fields">${F('Cotação', 'cot', { type: 'number', val: a.cot, req: true })}${F('Data da cotação', 'dt', { type: 'date', val: HOJE })}</div>`, ok: v => { const c = nval(v.cot); if (!(c > 0)) return 'Informe a cotação.'; log('Cotação atualizada', `${a.tk}: ${money(a.cot, a.m)} → ${money(c, a.m)}`); a.cot = c; a.dt = v.dt; toast('Cotação atualizada.'); } }); };
ACT.invNew = () => modal({ title: 'Nova posição', body: `<div class="fields">${F('Nome do ativo', 'nome', { req: true })}${F('Ticker ou identificador', 'tk', { req: true })}${F('Classe', 'classe', { opts: ['Ações', 'ETFs', 'Renda fixa', 'Fundos imobiliários', 'Fundos', 'Títulos públicos', 'Moedas', 'Outra'] })}${F('Instituição ou corretora', 'inst', { val: 'Corretora Atlas' })}${F('Quantidade', 'qtd', { type: 'number', req: true })}${F('Preço médio de aquisição', 'pm', { type: 'number', req: true })}${F('Cotação atual', 'cot', { type: 'number' })}${F('Moeda', 'm', { opts: ['BRL', 'USD', 'EUR'] })}</div><p class="note">Para registrar uma posição já existente (sem movimentar dinheiro agora). Compras novas devem usar Registrar movimentação.</p>`,
  ok: v => { const q = nval(v.qtd), pm = nval(v.pm); if (!v.nome.trim() || !v.tk.trim()) return 'Informe nome e ticker.'; if (!(q > 0 && pm > 0)) return 'Quantidade e preço médio devem ser maiores que zero.'; ASSETS.push({ id: 'i' + Date.now(), nome: v.nome.trim(), tk: v.tk.trim().toUpperCase(), classe: v.classe, inst: v.inst, qtd: q, pm, cot: nval(v.cot) || pm, m: v.m, dt: HOJE }); log('Posição cadastrada', v.tk.toUpperCase()); toast('Posição cadastrada.'); } });
ACT.invMov = () => modal({ title: 'Registrar movimentação', body: `<div class="fields">${F('Tipo', 'tipo', { opts: [['aporte', 'Aporte (conta → corretora)'], ['compra', 'Compra de ativo'], ['venda', 'Venda de ativo'], ['resgate', 'Resgate (corretora → conta)'], ['rendimento', 'Rendimento recebido'], ['taxa', 'Taxa ou imposto']] })}${F('Ativo', 'ativo', { opts: [['', '—'], ...ASSETS.map(a => [a.id, `${a.tk} · ${a.nome}`])] })}${F('Quantidade', 'qtd', { type: 'number' })}${F('Valor total', 'v', { type: 'number', req: true })}${F('Conta envolvida', 'conta', { val: 'a1', opts: accOpts(), hint: 'Aporte e resgate: conta fora da corretora. Demais: conta da corretora.' })}${F('Data', 'd', { type: 'date', val: HOJE })}</div>`,
  ok: v => {
    const val = nval(v.v), q = nval(v.qtd) || 0, a = ASSETS.find(x => x.id === v.ativo), cta = accOf(v.conta), cor = 'a6', h = () => [{ d: HOJE, h: hora(), a: 'Criado por movimentação de investimento', u: 'Você' }];
    if (!(val > 0)) return 'Informe o valor.'; if (['compra', 'venda', 'rendimento'].includes(v.tipo) && !a) return 'Escolha o ativo.'; if (['compra', 'venda'].includes(v.tipo) && !(q > 0)) return 'Informe a quantidade.';
    if (v.tipo === 'aporte' || v.tipo === 'resgate') {
      const [de, para] = v.tipo === 'aporte' ? [v.conta, cor] : [cor, v.conta]; if (de === para) return 'Escolha uma conta diferente da conta da corretora.'; if (val > saldo(de) + 0.005) return `Saldo insuficiente em ${accOf(de).nome}.`;
      const tid = 'TR-' + String(TRSEQ++).padStart(4, '0'); addT({ d: v.d, desc: v.tipo === 'aporte' ? 'Aporte na corretora' : 'Resgate da corretora', tipo: v.tipo, v: -val, conta: de, cat: 'invest', tid, hist: h() }); addT({ d: v.d, desc: v.tipo === 'aporte' ? 'Aporte na corretora' : 'Resgate da corretora', tipo: v.tipo, v: val, conta: para, cat: 'invest', tid, hist: h() });
    } else if (v.tipo === 'compra') { if (val > saldo(cor) + 0.005) return `Saldo insuficiente na conta da corretora (${mb(saldo(cor))}). Faça um aporte antes.`; a.pm = (a.qtd * a.pm + conv(val, 'BRL') / FX[a.m] * FX.BRL) / (a.qtd + q); a.qtd += q; addT({ d: v.d, desc: 'Compra ' + a.tk, tipo: 'compra_ativo', v: -val, conta: cor, cat: 'invest', hist: h() }); }
    else if (v.tipo === 'venda') { if (q > a.qtd) return `A posição tem ${num(a.qtd, 2)} unidades.`; a.qtd -= q; addT({ d: v.d, desc: 'Venda ' + a.tk, tipo: 'venda_ativo', v: val, conta: cor, cat: 'invest', obs: `Resultado realizado ${mb(val - q * a.pm)}`, hist: h() }); }
    else if (v.tipo === 'rendimento') addT({ d: v.d, desc: 'Rendimentos ' + a.tk, tipo: 'receita', v: val, conta: cor, cat: 'rend', sub: 'Proventos', hist: h() });
    else addT({ d: v.d, desc: 'Taxa de investimento' + (a ? ' — ' + a.tk : ''), tipo: 'despesa', v: -val, conta: cor, cat: 'tarifas', hist: h() });
    INV_MOVS.push({ d: v.d, tipo: v.tipo, ativo: a ? a.id : '', qtd: q, v: ['compra', 'taxa'].includes(v.tipo) ? -val : val, conta: v.tipo === 'aporte' || v.tipo === 'resgate' ? v.conta : cor, obs: '' });
    log('Movimentação de investimento', `${v.tipo}${a ? ' ' + a.tk : ''} — ${mb(val)}`); toast('Movimentação registrada.');
  } });
ACT.watchAdd = () => modal({ title: 'Adicionar à lista de observação', body: `<div class="fields">${F('Ticker', 'tk', { req: true })}${F('Nome', 'nome', { req: true })}${F('Cotação de referência', 'cot', { type: 'number', req: true })}${F('Moeda', 'm', { opts: ['BRL', 'USD', 'EUR'] })}${F('Fonte', 'fonte', { val: 'Informado manualmente' })}</div>`,
  ok: v => { if (!v.tk.trim() || !(nval(v.cot) > 0)) return 'Informe ticker e cotação.'; WATCH.push({ tk: v.tk.trim().toUpperCase(), nome: v.nome.trim(), cot: nval(v.cot), vr: 0, m: v.m, d: HOJE, fonte: v.fonte }); toast('Ativo adicionado à lista.'); } });
ACT.watchDel = d => { WATCH.splice(+d.i, 1); render(); };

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
  const row = o => `<tr><td><b>${esc(o.nome)}</b><span class="sub">${o.kind === 'serie' ? 'recorrente · ' + o.freq : o.kind === 'fatura' ? 'fatura de cartão' : 'única'}${o.anexos?.length ? ' · ' + o.anexos.length + ' anexo(s)' : ''}</span></td><td>${esc(catOf(o.cat).nome)}</td><td>${fd(o.venc)}</td><td class="n">${money(o.valor, o.m)}</td><td class="n">${o.pago ? money(o.pago, o.m) : '—'}${o.rest && o.pago ? `<span class="sub">resta ${money(o.rest, o.m)}</span>` : ''}</td><td>${esc(accOf(o.conta)?.nome || '—')}</td><td>${badge(o.st)}</td>
    <td><div class="row" style="flex-wrap:nowrap">${aberto(o) ? `<button class="btn sm pri" data-act="oblPay" data-id="${esc(o.id)}">Pagar</button>` : ''}${o.kind !== 'fatura' && aberto(o) ? `<button class="btn sm" data-act="oblEdit" data-id="${esc(o.id)}">Editar</button>` : ''}${o.st === 'paga' && o.pagos[0]?.tx ? `<button class="btn sm" data-act="txOpen" data-id="${o.pagos[0].tx}">Ver pagamento</button>` : ''}</div></td></tr>`;
  const sel = (name, opts) => `<select data-chg="pagF" name="${name}"><option value="">Todos</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${u[name] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="ph"><div><h1>Contas a pagar</h1><p>Obrigações, vencimentos e recorrências. Ocorrências futuras são previstas e só viram pagamento após a sua confirmação.</p></div><div class="row"><button class="btn pri" data-act="newBill">${ic('plus', 18)} Nova obrigação</button><button class="btn" data-act="pagExp">${ic('copy', 18)} Exportar CSV</button></div></div>
  <div class="kpis"><div class="kpi"><span class="l">A vencer nos próximos ${u.jan} dias</span><span class="v">${mb(sum(aVencer, o => conv(o.rest, o.m)))}</span><span class="d">${aVencer.length} obrigações</span><div style="margin-top:6px">${seg('pagJan', u.jan, [[7, '7 dias'], [15, '15 dias'], [30, '30 dias']])}</div></div>
    <div class="kpi"><span class="l">Pendentes</span><span class="v">${O.filter(aberto).length}</span><span class="d">até ${fd(OBL_FIM)}</span></div><div class="kpi"><span class="l">Recorrentes por mês</span><span class="v">${mb(recMes)}</span><span class="d">${SERIES.filter(s => s.st === 'ativa').length} séries ativas</span></div>
    <div class="kpi"><span class="l">Pago em ${MESL[+k.slice(5) - 1]}</span><span class="v">${mb(pagoMes)}</span></div><div class="kpi"><span class="l">Vencidas</span><span class="v ${venc.length ? 'down' : ''}">${venc.length}</span><span class="d">${mb(sum(venc, o => conv(o.rest, o.m)))} em aberto</span></div>
    <div class="kpi"><span class="l">Próximo vencimento</span><span class="v" style="font-size:17px">${prox ? esc(prox.nome) : '—'}</span><span class="d">${prox ? fd(prox.venc) + ' · ' + money(prox.rest, prox.m) : ''}</span></div></div>
  <div class="gap">${tabs('pagTab', u.tab, [['prox', 'Próximas', O.filter(o => aberto(o) && o.venc >= HOJE).length], ['venc', 'Vencidas', venc.length], ['pagas', 'Pagas', O.filter(o => o.st === 'paga').length], ['rec', 'Recorrentes', SERIES.length], ['cal', 'Calendário']])}</div>
  ${u.tab === 'rec' ? vSeries() : u.tab === 'cal' ? calVenc(O) : `<div class="filters"><label>Categoria${sel('cat', catOpts('despesa').concat([['fatura', 'Pagamento de fatura']]))}</label><label>Status${sel('st', ['a vencer', 'prevista', 'parcialmente paga', 'vencida', 'paga', 'cancelada'].map(s => [s, s]))}</label><label>Conta${sel('conta', accOpts())}</label><label>De<input type="date" name="de" data-chg="pagF" value="${u.de}"></label><label>Até<input type="date" name="ate" data-chg="pagF" value="${u.ate}"></label><label>Ordenar por<select data-chg="pagF" name="sort"><option value="venc">Vencimento</option><option value="valor" ${u.sort === 'valor' ? 'selected' : ''}>Valor</option></select></label></div>
  ${L.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Obrigação</th><th>Categoria</th><th>Vencimento</th><th class="n">Valor</th><th class="n">Pago</th><th>Conta prevista</th><th>Status</th><th></th></tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>` : empty('Nada por aqui', u.tab === 'venc' ? 'Nenhuma obrigação vencida.' : 'Ajuste os filtros.')}`}`;
}
function vSeries() {
  return `<p class="note" style="margin-top:0">Cada ciclo gera uma única ocorrência, identificada pela série e pela data. Editar a série altera as ocorrências futuras; as já pagas mantêm o histórico.</p>
  <div class="tbl"><table class="stack"><thead><tr><th>Série</th><th>Categoria</th><th class="n">Valor</th><th>Frequência</th><th>Conta</th><th>Vigência</th><th>Status</th><th></th></tr></thead><tbody>
  ${SERIES.map(s => `<tr><td><b>${esc(s.nome)}</b></td><td>${esc(catOf(s.cat).nome)}</td><td class="n">${money(s.valor, s.m)}</td><td>${s.freq}${s.freq === 'mensal' ? ', dia ' + s.dia : s.freq === 'anual' ? `, ${s.dia}/${pad(s.mesAnual)}` : ''}</td><td>${esc(accOf(s.conta).nome)}</td><td>${fd(s.inicio)} → ${s.fim ? fd(s.fim) : 'sem fim'}</td><td>${badge(s.st)}</td>
    <td><div class="row" style="flex-wrap:nowrap">${s.st !== 'encerrada' ? `<button class="btn sm" data-act="serEdit" data-id="${s.id}">Editar série</button><button class="btn sm" data-act="serPause" data-id="${s.id}">${s.st === 'pausada' ? 'Retomar' : 'Pausar'}</button><button class="btn sm danger" data-act="serEnd" data-id="${s.id}">Encerrar</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function calVenc(O) {
  const k = UI.pagar.cal, f = k + '-01', to = monthEnd(k), nd = +to.slice(8), off = (pd(f).getDay() + 6) % 7;
  const cls = { vencida: 'err', 'a vencer': 'warn', 'parcialmente paga': 'warn', paga: 'ok' };
  return `<div class="row sp" style="margin-bottom:10px"><h2 style="margin:0">Calendário de vencimentos</h2><div class="row"><button class="icon" data-act="pagCal" data-n="-1" aria-label="Mês anterior">${ic('left')}</button><b style="min-width:130px;text-align:center">${fmesL(k)}</b><button class="icon" data-act="pagCal" data-n="1" aria-label="Próximo mês">${ic('right')}</button></div></div>
  <div class="cal">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(w => `<span class="wd">${w}</span>`).join('')}${'<span class="day out"></span>'.repeat(off)}
  ${Array.from({ length: nd }, (_, i) => { const d = k + '-' + pad(i + 1), its = O.filter(o => o.venc === d && o.st !== 'cancelada'); return `<div class="day ${d === HOJE ? 'today' : ''}" style="cursor:default;min-height:84px"><span class="dn">${i + 1}</span>${its.map(o => `<button class="ev ${cls[o.st] || ''}" style="border:0;cursor:pointer;text-align:left" data-act="${o.st === 'paga' ? 'oblInfo' : 'oblPay'}" data-id="${esc(o.id)}" title="${esc(o.nome)} · ${money(o.valor, o.m)} · ${o.st}">${esc(o.nome)}</button>`).join('')}</div>`; }).join('')}</div>
  <div class="legend"><span>${badge('vencida')}</span><span>${badge('a vencer')}</span><span>${badge('prevista')}</span><span>${badge('paga')}</span></div>`;
}
ACT.pagTab = d => { UI.pagar.tab = d.v; render(); };
ACT.pagJan = d => { UI.pagar.jan = +d.v; render(); };
ACT.pagF = (d, el) => { UI.pagar[el.name] = el.value; render(); };
ACT.pagCal = d => { UI.pagar.cal = nextK(UI.pagar.cal, +d.n); render(); };
ACT.oblInfo = d => { const o = obligations().find(x => x.id === d.id); if (o?.pagos[0]?.tx) txDrawer(o.pagos[0].tx); };
ACT.pagExp = () => { const O = obligations(); copyText(toCSV([['obrigação', 'tipo', 'categoria', 'vencimento', 'valor', 'pago', 'restante', 'moeda', 'conta', 'status'], ...O.map(o => [o.nome, o.kind, catOf(o.cat).nome, o.venc, o.valor, o.pago, o.rest, o.m, accOf(o.conta)?.nome || '', o.st])]), `${O.length} obrigações copiadas em CSV.`); };
ACT.oblPay = d => {
  const o = obligations().find(x => x.id === d.id); if (!o) return;
  if (o.kind === 'fatura') { ACT.cardPay({ id: o.card, k: o.fk }); return; }
  const linked = new Set([...Object.values(LINKS).flat().map(l => l.tx), ...BILLS.flatMap(b => b.pagos.map(p => p.tx)), ...obligations().flatMap(x => x.pagos.map(p => p.tx))]);
  const cands = T.filter(t => ACTIVE(t) && isDesp(t) && !linked.has(t.id) && (t.cat === o.cat || sim(t.desc, o.nome) > 0.3) && Math.abs(-t.v - o.rest) <= Math.max(1, o.rest * 0.1) && Math.abs(dDiff(t.d, o.venc)) <= 15);
  modal({ title: 'Pagar: ' + o.nome, okLabel: 'Confirmar pagamento', body: `<p style="margin-top:0">Vencimento ${fd(o.venc)} · valor previsto ${money(o.valor, o.m)}${o.pago ? ` · já pago ${money(o.pago, o.m)}` : ''} · <b>em aberto ${money(o.rest, o.m)}</b></p>
    <div class="callout" style="margin-bottom:14px">Se o pagamento já está no extrato, vincule a transação existente: assim não se cria uma segunda despesa.</div>
    <label class="ck"><input type="radio" name="modo" value="manual" ${cands.length ? '' : 'checked'}> Registrar pagamento agora</label>
    <label class="ck"><input type="radio" name="modo" value="link" ${cands.length ? 'checked' : ''} ${cands.length ? '' : 'disabled'}> Vincular a uma transação existente ${cands.length ? `(${cands.length} compatível${cands.length > 1 ? 'is' : ''})` : '(nenhuma compatível)'}</label>
    <div class="fields gap">${cands.length ? F('Transação existente', 'tx', { opts: cands.map(t => [t.id, `${fd(t.d)} · ${t.desc} · ${money(t.v, t.m)} · ${srcName(t)}`]), full: true }) : ''}
      ${F('Conta pagadora', 'conta', { val: o.conta, opts: accOpts() })}${F('Valor pago', 'v', { type: 'number', val: o.rest })}${F('Data efetiva', 'd', { type: 'date', val: HOJE })}<label class="f" for="f-comp">Comprovante (opcional)<input id="f-comp" name="comp" type="file" accept=".pdf,.jpg,.jpeg,.png"></label></div>
    <p class="note">Pagamento parcial reduz o saldo pendente e mantém o histórico.</p>`,
    ok: (v, f) => {
      const comp = f.comp.files[0]?.name; let item;
      if (v.modo === 'link') { const t = T.find(x => x.id === v.tx); if (!t) return 'Escolha a transação.'; item = { tx: t.id, v: Math.min(-t.v, o.rest), d: t.d }; t.hist.push({ d: HOJE, h: hora(), a: 'Vinculada à obrigação ' + o.nome, u: 'Você' }); }
      else { const val = nval(v.v), a = accOf(v.conta); if (!(val > 0)) return 'Informe o valor pago.'; if (val > o.rest + 0.005) return `O valor excede o saldo em aberto (${money(o.rest, o.m)}).`; if (val > saldo(a.id) + 0.005) return `Saldo insuficiente em ${a.nome}.`;
        const t = addT({ d: v.d, desc: o.nome, tipo: 'despesa', v: -val, m: o.m, conta: a.id, cat: o.cat, obs: 'Pagamento de obrigação' + (comp ? ' · comprovante ' + comp : ''), hist: [{ d: HOJE, h: hora(), a: 'Pagamento registrado em Contas a pagar', u: 'Você' }] }); item = { tx: t.id, v: val, d: v.d }; }
      if (o.kind === 'unica') { const b = BILLS.find(x => x.id === o.id); b.pagos.push(item); if (comp) b.anexos.push(comp); } else { (LINKS[o.id] = LINKS[o.id] || []).push(item); if (comp) { OVR[o.id] = OVR[o.id] || {}; (OVR[o.id].anexos = OVR[o.id].anexos || []).push(comp); } }
      if (comp) DOCS.unshift({ id: 'd' + Date.now(), nome: comp, tipo: 'Comprovante', env: HOJE, per: fmes(o.venc.slice(0, 7)), st: 'processado', assoc: o.nome, log: ['Anexado no pagamento'] });
      log(v.modo === 'link' ? 'Pagamento vinculado' : item.v < o.rest - 0.005 ? 'Pagamento parcial' : 'Pagamento', `${o.nome} — ${money(item.v, o.m)}`); toast(item.v < o.rest - 0.005 ? 'Pagamento parcial registrado.' : 'Obrigação paga.');
    } });
};
ACT.oblEdit = d => {
  const o = obligations().find(x => x.id === d.id);
  modal({ title: 'Editar: ' + o.nome, body: `<div class="fields">${F('Valor previsto', 'valor', { type: 'number', val: o.valor, req: true })}${F('Vencimento', 'venc', { type: 'date', val: o.venc, req: true })}${F('Observação', 'obs', { val: o.obs, full: true })}</div>
    ${o.kind === 'serie' ? `<h3 class="gap">Aplicar a</h3><label class="ck"><input type="radio" name="esc" value="uma" checked> Somente esta ocorrência</label><label class="ck"><input type="radio" name="esc" value="serie"> Esta e as próximas da série</label>` : ''}
    <div class="row gap"><button type="button" class="btn danger" id="cancOcc">Cancelar ${o.kind === 'serie' ? 'esta ocorrência' : 'a obrigação'}</button></div>`,
    onOpen: (dl) => { $('#cancOcc', dl).onclick = () => { if (o.kind === 'unica') BILLS.find(x => x.id === o.id).canc = true; else { OVR[o.id] = { ...(OVR[o.id] || {}), canc: true }; } log('Obrigação cancelada', `${o.nome} ${fd(o.venc)}`); toast('Cancelada. O registro permanece no histórico.'); dl.close(); commit(); }; },
    ok: v => { const val = nval(v.valor); if (!(val > 0)) return 'Informe o valor.';
      if (o.kind === 'unica') Object.assign(BILLS.find(x => x.id === o.id), { valor: val, venc: v.venc, obs: v.obs });
      else if (v.esc === 'serie') { const s = SERIES.find(x => x.id === o.sid); s.valor = val; s.dia = +v.venc.slice(8); OVR[o.id] = { ...(OVR[o.id] || {}), valor: val, venc: v.venc, obs: v.obs }; }
      else OVR[o.id] = { ...(OVR[o.id] || {}), valor: val, venc: v.venc, obs: v.obs };
      log('Obrigação editada', `${o.nome}: ${money(o.valor, o.m)} → ${money(val, o.m)}${v.esc === 'serie' ? ' (série)' : ''}`); toast('Alteração salva.'); } });
};
ACT.serEdit = d => {
  const s = SERIES.find(x => x.id === d.id);
  modal({ title: 'Editar série: ' + s.nome, body: `<div class="fields">${F('Nome', 'nome', { val: s.nome, req: true })}${F('Valor', 'valor', { type: 'number', val: s.valor, req: true })}${F('Dia do vencimento', 'dia', { type: 'number', val: s.dia, attrs: 'min="1" max="31" step="1"' })}${F('Conta prevista', 'conta', { val: s.conta, opts: accOpts() })}${F('Fim (opcional)', 'fim', { type: 'date', val: s.fim })}</div><p class="note">As ocorrências já pagas não mudam.</p>`,
    ok: v => { const val = nval(v.valor); if (!(val > 0)) return 'Informe o valor.'; Object.assign(s, { nome: v.nome.trim(), valor: val, dia: Math.max(1, Math.min(31, +v.dia || s.dia)), conta: v.conta, fim: v.fim }); log('Série editada', s.nome); toast('Série atualizada.'); } });
};
ACT.serPause = d => { const s = SERIES.find(x => x.id === d.id); if (s.st === 'pausada') { s.st = 'ativa'; delete s.pausa; } else { s.st = 'pausada'; s.pausa = HOJE; } log(s.st === 'pausada' ? 'Série pausada' : 'Série retomada', s.nome); toast(s.st === 'pausada' ? 'Série pausada: novas ocorrências não serão geradas.' : 'Série retomada.'); commit(); };
ACT.serEnd = d => { const s = SERIES.find(x => x.id === d.id); modal({ title: 'Encerrar série', okLabel: 'Encerrar', danger: true, body: `<p style="margin-top:0">${esc(s.nome)} deixa de gerar ocorrências depois de hoje. O histórico de pagamentos é mantido.</p>`, ok: () => { s.fim = HOJE; s.st = 'encerrada'; log('Série encerrada', s.nome); toast('Série encerrada.'); } }); };
ACT.newBill = () => modal({ title: 'Nova obrigação', body: `<div class="fields">${F('Nome ou descrição', 'nome', { req: true, full: true })}${F('Categoria', 'cat', { opts: catOpts('despesa') })}${F('Valor previsto', 'valor', { type: 'number', req: true })}${F('Moeda', 'm', { opts: ['BRL', 'USD', 'EUR'] })}${F('Vencimento', 'venc', { type: 'date', val: addD(HOJE, 10), req: true })}${F('Frequência', 'freq', { opts: [['única', 'Única'], ['semanal', 'Semanal'], ['mensal', 'Mensal'], ['anual', 'Anual']] })}${F('Fim da recorrência (opcional)', 'fim', { type: 'date' })}${F('Conta prevista para pagamento', 'conta', { opts: accOpts() })}<label class="f" for="f-anx">Anexo (opcional)<input id="f-anx" name="anx" type="file"></label>${F('Observações', 'obs', { full: true })}</div><p class="note">Ocorrências futuras ficam como previstas. Nenhum pagamento é criado antes da sua confirmação.</p>`,
  ok: (v, f) => { const val = nval(v.valor); if (!v.nome.trim()) return 'Informe o nome.'; if (!(val > 0)) return 'Informe o valor.'; const anx = f.anx.files[0]?.name;
    if (v.freq === 'única') BILLS.push({ id: 'b' + Date.now(), nome: v.nome.trim(), cat: v.cat, valor: val, m: v.m, venc: v.venc, conta: v.conta, obs: v.obs, anexos: anx ? [anx] : [], pagos: [], canc: false });
    else SERIES.push({ id: 's' + Date.now(), nome: v.nome.trim(), cat: v.cat, valor: val, m: v.m, freq: v.freq, dia: +v.venc.slice(8), mesAnual: +v.venc.slice(5, 7), conta: v.conta, match: v.nome.trim(), inicio: v.venc, fim: v.fim, st: 'ativa' });
    log('Obrigação criada', `${v.nome.trim()} — ${money(val, v.m)} (${v.freq})`); toast('Obrigação cadastrada.'); if (route() !== 'pagar') go('pagar'); } });

/* ================= RELATÓRIOS ================= */
const REL_TABS = [['rxd', 'Receitas × despesas'], ['cat', 'Despesas por categoria'], ['pat', 'Evolução patrimonial'], ['poup', 'Poupança'], ['tend', 'Tendências'], ['orc', 'Orçamentos'], ['inv', 'Investimentos']];
let REL_DATA = null;
function relMonths() { const u = UI.rel; return monthsRange(u.ini <= u.fim ? u.ini : u.fim, u.ini <= u.fim ? u.fim : u.ini); }
function relGroups(ms) { const g = UI.rel.gran; if (g === 'mensal') return ms.map(k => [fmes(k), k + '-01', monthEnd(k)]); const m = {}; ms.forEach(k => { const key = g === 'anual' ? k.slice(0, 4) : `${Math.ceil(+k.slice(5) / 3)}º tri/${k.slice(2, 4)}`; (m[key] = m[key] || []).push(k); }); return Object.entries(m).map(([l, ks]) => [l, ks[0] + '-01', monthEnd(ks.at(-1))]); }
function vRel() {
  const u = UI.rel, ms = relMonths(), gen = `${fd(HOJE)} às ${hora()}`;
  const mSel = n => `<select data-chg="relF" name="${n}">${MONTHS.map(k => `<option value="${k}" ${u[n] === k ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>`;
  let body = '', params = `${fmesL(ms[0])} a ${fmesL(ms.at(-1))}`, rows = [];
  const flt = t => (!u.conta || t.conta === u.conta) && (!u.cat || t.cat === u.cat);
  if (u.tab === 'rxd') {
    const G = relGroups(ms), R = G.map(([, f, t]) => sum(txIn(f, t, x => x.tipo === 'receita' && flt(x)), tv)), D = G.map(([, f, t]) => -sum(txIn(f, t, x => isDesp(x) && flt(x)), tv));
    const exc = sum(txIn(ms[0] + '-01', monthEnd(ms.at(-1)), x => (OWN.includes(x.tipo) || ['pagamento_fatura', 'compra_ativo', 'venda_ativo'].includes(x.tipo)) && x.v < 0 && flt(x)), x => -tv(x));
    CH.set('rel1', el => bars(el, { labels: G.map(g => g[0]), series: [{ name: 'Receitas', color: 'var(--p0)', vals: R }, { name: 'Despesas', color: 'var(--p1)', vals: D }] }));
    rows = [['período', 'receitas', 'despesas', 'resultado'], ...G.map((g, i) => [g[0], r2(R[i]), r2(D[i]), r2(R[i] - D[i])])];
    params += ` · ${u.gran}${u.conta ? ' · conta ' + accOf(u.conta).nome : ''}${u.cat ? ' · categoria ' + catOf(u.cat).nome : ''}`;
    body = `<div class="filters"><label>Agrupar${`<select data-chg="relF" name="gran">${['mensal', 'trimestral', 'anual'].map(g => `<option ${u.gran === g ? 'selected' : ''}>${g}</option>`).join('')}</select>`}</label><label>Conta<select data-chg="relF" name="conta"><option value="">Todas</option>${accOpts(true).map(([v, l]) => `<option value="${v}" ${u.conta === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label>Categoria<select data-chg="relF" name="cat">${catOpts(null, true).map(([v, l]) => `<option value="${v}" ${u.cat === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
      <div class="kpis"><div class="kpi"><span class="l">Receitas</span><span class="v">${mb(sum(R))}</span></div><div class="kpi"><span class="l">Despesas</span><span class="v">${mb(sum(D))}</span></div><div class="kpi"><span class="l">Resultado líquido</span><span class="v ${sum(R) - sum(D) >= 0 ? 'up' : 'down'}">${mb(sum(R) - sum(D))}</span></div><div class="kpi"><span class="l">Fora do cálculo</span><span class="v" style="font-size:18px">${mb(exc)}</span><span class="d">transferências, aportes, compras de ativos e faturas</span></div></div>
      <section class="panel gap">${chart('rel1', CH.get('rel1'), 260)}<div class="legend"><span>${sw(0)}Receitas</span><span>${sw(1)}Despesas</span></div></section>${relTable(rows)}`;
  } else if (u.tab === 'cat') {
    const A = u.ma, B = u.mb, cs = CATS.filter(c => c.tipo === 'despesa').map(c => ({ c, a: gastoCat(A, c.id), b: gastoCat(B, c.id) })).filter(x => x.a > 0.005 || x.b > 0.005).sort((x, y) => y.b - x.b), mx = Math.max(...cs.flatMap(x => [x.a, x.b]), 1), tb = sum(cs, x => x.b);
    rows = [['categoria', fmes(A), fmes(B), 'variação', '% de ' + fmes(B)], ...cs.map(x => [x.c.nome, r2(x.a), r2(x.b), r2(x.b - x.a), r2(x.b / tb * 100)])]; params = `${fmesL(A)} comparado a ${fmesL(B)}`;
    body = `<div class="filters"><label>Mês de referência${`<select data-chg="relF" name="ma">${MONTHS.map(k => `<option value="${k}" ${A === k ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>`}</label><label>Comparar com${`<select data-chg="relF" name="mb">${MONTHS.map(k => `<option value="${k}" ${B === k ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>`}</label></div>
      <section class="panel"><div class="legend" style="margin:0 0 12px"><span><span class="sw" style="background:var(--mut)"></span>${fmesL(A)}</span><span>${sw(0)}${fmesL(B)}</span></div>
      ${cs.map(x => `<button class="li" style="grid-template-columns:minmax(110px,180px) minmax(0,1fr) auto;padding:8px 0" data-act="relCat" data-c="${x.c.id}"><span>${sw(x.c.c)}${esc(x.c.nome)}</span><span style="display:grid;gap:3px"><span class="bar"><i class="mut" style="width:${x.a / mx * 100}%"></i></span><span class="bar"><i style="width:${x.b / mx * 100}%"></i></span></span><span class="n" style="font-size:13px">${mb(x.b)} <span class="${x.b - x.a > 0 ? 'down' : 'up'}">${x.a ? (x.b >= x.a ? '+' : '') + pct((x.b - x.a) / x.a, 0) : 'novo'}</span><br><span class="mut">${pct(x.b / tb, 0)} do mês</span></span></button>`).join('')}
      <p class="note">Clique numa categoria para ver as transações de origem.</p></section>${relTable(rows)}`;
  } else if (u.tab === 'pat') {
    const P = ms.map(k => netWorthAt(monthEnd(k) > HOJE ? HOJE : monthEnd(k)));
    const apM = ms.map(k => sum(INV_MOVS.filter(m => m.tipo === 'aporte' && m.d.slice(0, 7) === k), m => m.v)), vend = ms.map(k => sum(INV_MOVS.filter(m => m.tipo === 'venda' && m.d.slice(0, 7) === k), m => m.v));
    const comp = ms.map(k => sum(INV_MOVS.filter(m => m.tipo === 'compra' && m.d.slice(0, 7) === k), m => -m.v));
    const varM = ms.map((k, i) => i ? P[i].inv - P[i - 1].inv - comp[i] + vend[i] : null);
    CH.set('rel1', el => lines(el, { labels: ms.map(fmes), series: [{ name: 'Patrimônio líquido', color: 'var(--p0)', vals: P.map(p => p.total) }, { name: 'Saldo em contas', color: 'var(--p3)', vals: P.map(p => p.contas) }, { name: 'Investimentos', color: 'var(--p1)', vals: P.map(p => p.inv) }, { name: 'Obrigações', color: 'var(--p4)', vals: P.map(p => p.div) }] }));
    rows = [['mês', 'contas', 'investimentos', 'obrigações', 'patrimônio líquido', 'aportes', 'variação de mercado'], ...ms.map((k, i) => [fmes(k), r2(P[i].contas), r2(P[i].inv), r2(P[i].div), r2(P[i].total), apM[i], varM[i] == null ? '' : r2(varM[i])])];
    body = `<section class="panel">${chart('rel1', CH.get('rel1'), 280)}<div class="legend"><span>${sw(0)}Patrimônio líquido</span><span>${sw(3)}Saldo em contas</span><span>${sw(1)}Investimentos</span><span>${sw(4)}Obrigações</span></div></section>
      <p class="note">Patrimônio = contas + investimentos − obrigações. Carteiras e metas não entram, pois apenas agrupam ou dão finalidade a valores já contados nas contas. Aportes aparecem à parte porque movem dinheiro entre contas e investimentos sem criar patrimônio.</p>${relTable(rows)}`;
  } else if (u.tab === 'poup') {
    const R = ms.map(k => receitas(k + '-01', monthEnd(k))), D = ms.map(k => despesas(k + '-01', monthEnd(k))), tx = R.map((r, i) => r ? (r - D[i]) / r * 100 : null);
    CH.set('rel1', el => lines(el, { labels: ms.map(fmes), series: [{ name: 'Taxa de poupança', color: 'var(--p0)', vals: tx }, { name: 'Meta definida', color: 'var(--p1)', vals: ms.map(() => u.metaPoup), dash: true }], fmt: v => num(v, 1) + '%' }));
    rows = [['mês', 'receitas', 'despesas', 'resultado', 'taxa de poupança %'], ...ms.map((k, i) => [fmes(k), r2(R[i]), r2(D[i]), r2(R[i] - D[i]), tx[i] == null ? '' : r2(tx[i])])]; params += ` · meta ${u.metaPoup}%`;
    body = `<div class="filters"><label>Meta de poupança (%)<input type="number" name="metaPoup" data-chg="relF" value="${u.metaPoup}" min="0" max="100" step="1"></label></div>
      <div class="callout" style="margin-bottom:14px"><b>Fórmula:</b> taxa de poupança = (receitas − despesas) ÷ receitas. Transferências entre contas próprias, aportes, compras de ativos e pagamentos de fatura não entram, para não distorcer o resultado.</div>
      <section class="panel">${chart('rel1', CH.get('rel1'), 260)}<div class="legend"><span>${sw(0)}Taxa de poupança</span><span>${sw(1)}Meta de ${u.metaPoup}%</span></div></section>${relTable(rows)}`;
  } else if (u.tab === 'tend') {
    const f = { receitas: k => receitas(k + '-01', monthEnd(k)), despesas: k => despesas(k + '-01', monthEnd(k)), resultado: k => receitas(k + '-01', monthEnd(k)) - despesas(k + '-01', monthEnd(k)) }[u.metric];
    const v = ms.map(f), mm = v.map((_, i) => i >= 2 ? (v[i] + v[i - 1] + v[i - 2]) / 3 : null);
    const pk = ms.length > 1 ? ms.at(-2) : ms[0], ck = ms.at(-1);
    const varc = CATS.filter(c => c.tipo === 'despesa').map(c => ({ c, d: gastoCat(ck, c.id) - gastoCat(pk, c.id), a: gastoCat(pk, c.id) })).filter(x => Math.abs(x.d) > 1).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 5);
    CH.set('rel1', el => lines(el, { labels: ms.map(fmes), series: [{ name: u.metric[0].toUpperCase() + u.metric.slice(1), color: 'var(--p0)', vals: v }, { name: 'Média móvel de 3 meses', color: 'var(--p1)', vals: mm, dash: true }] }));
    rows = [['mês', u.metric, 'média móvel 3m'], ...ms.map((k, i) => [fmes(k), r2(v[i]), mm[i] == null ? '' : r2(mm[i])])]; params += ' · métrica ' + u.metric;
    body = `<div class="filters"><label>Métrica<select data-chg="relF" name="metric">${['receitas', 'despesas', 'resultado'].map(m => `<option ${u.metric === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
      <div class="g2"><section class="panel">${chart('rel1', CH.get('rel1'), 260)}<div class="legend"><span>${sw(0)}${u.metric}</span><span>${sw(1)}Média móvel de 3 meses</span></div></section>
      <section class="panel"><h2>Maiores variações: ${fmes(pk)} → ${fmes(ck)}</h2>${varc.map(x => `<div class="li"><span>${sw(x.c.c)}${esc(x.c.nome)}</span><span class="n ${x.d > 0 ? 'down' : 'up'}">${x.d > 0 ? '+' : '−'}${mb(Math.abs(x.d))}${x.a ? ` (${pct(Math.abs(x.d) / x.a, 0)})` : ''}</span></div>`).join('')}
      <p class="note">O mês atual está em andamento (até ${fd(HOJE)}); compare com cautela.</p></section></div>${relTable(rows)}`;
  } else if (u.tab === 'orc') {
    const ks = Object.keys(BUDGETS).sort(), B = ks.map(budgetInfo);
    CH.set('rel1', el => bars(el, { labels: ks.map(fmes), series: [{ name: 'Planejado', color: 'var(--p9)', vals: B.map(b => b.plan) }, { name: 'Realizado', color: 'var(--p0)', vals: B.map(b => b.gasto) }] }));
    rows = [['mês', 'categoria', 'planejado', 'realizado', 'status'], ...B.flatMap(b => b.rows.map(r => [fmes(b.k), catOf(r.c).nome, r2(r.plan), r2(r.g), r.st]))]; params = 'Todos os orçamentos cadastrados';
    body = `<section class="panel">${chart('rel1', CH.get('rel1'), 240)}<div class="legend"><span>${sw(9)}Planejado</span><span>${sw(0)}Realizado</span></div></section>
      <div class="g3 gap">${B.map(b => { const out = b.rows.filter(r => r.st === 'excedido'); return `<section class="panel"><h2>${fmesL(b.k)}</h2><p style="margin:0">${mb(b.gasto)} de ${mb(b.plan)} · ${badge(b.st)}</p><p class="note">${b.rows.length - out.length} categorias dentro do limite, ${out.length} fora</p>${out.map(r => `<div class="li"><span>${esc(catOf(r.c).nome)}</span><span class="n down">${pct(r.p, 0)}</span></div>`).join('')}</section>`; }).join('')}</div>${relTable(rows)}`;
  } else {
    const mk = [...INV_HIST.mercado.slice(0, -1), invTotal()], rd = MONTHS.map(k => sum(INV_MOVS.filter(m => m.tipo === 'rendimento' && m.d.slice(0, 7) === k), m => m.v));
    const cp = MONTHS.map(k => sum(INV_MOVS.filter(m => m.tipo === 'compra' && m.d.slice(0, 7) === k), m => -m.v)), vd = MONTHS.map(k => sum(INV_MOVS.filter(m => m.tipo === 'venda' && m.d.slice(0, 7) === k), m => m.v));
    const vz = MONTHS.map((k, i) => i ? mk[i] - mk[i - 1] - cp[i] + vd[i] : null);
    CH.set('rel1', el => lines(el, { labels: MONTHS.map(fmes), series: [{ name: 'Valor de mercado', color: 'var(--p0)', vals: mk }], zero: false }));
    rows = [['mês', 'valor de mercado', 'compras', 'vendas', 'rendimentos', 'valorização'], ...MONTHS.map((k, i) => [fmes(k), r2(mk[i]), r2(cp[i]), r2(vd[i]), r2(rd[i]), vz[i] == null ? '' : r2(vz[i])])]; params = 'jul a dez/2026 · carteira completa';
    const cls = {}; ASSETS.forEach(a => cls[a.classe] = (cls[a.classe] || 0) + invValue(a)); const tot = invTotal();
    body = `<div class="g2"><section class="panel"><h2>Valor de mercado</h2>${chart('rel1', CH.get('rel1'), 240)}</section><section class="panel"><h2>Distribuição por classe</h2>${Object.entries(cls).sort((a, b) => b[1] - a[1]).map(([c, v], i) => `<div style="margin-bottom:10px"><div class="row sp" style="font-size:14px"><span>${sw(i)}${esc(c)}</span><b class="n">${pct(v / tot, 0)}</b></div><div class="bar"><i style="width:${v / tot * 100}%;background:var(--p${i})"></i></div></div>`).join('')}</section></div>${relTable(rows)}`;
  }
  REL_DATA = { rows, params, gen, titulo: REL_TABS.find(t => t[0] === u.tab)[1] };
  return `<div class="ph"><div><h1>Relatórios</h1><p>Análises a partir dos registros dos módulos. Relatórios não criam nem alteram lançamentos.</p></div><div class="row"><button class="btn" data-act="relCopy">${ic('copy', 18)} Copiar CSV</button><button class="btn" data-act="relShare">Compartilhar resumo</button></div></div>
  ${tabs('relTab', u.tab, REL_TABS)}
  ${['rxd', 'pat', 'poup', 'tend'].includes(u.tab) ? `<div class="filters"><label>De${mSel('ini')}</label><label>Até${mSel('fim')}</label></div>` : ''}
  <p class="note" style="margin:0 0 14px">Gerado em ${gen} · Parâmetros: ${esc(params)} · Valores em ${SETTINGS.base}</p>${body}`;
}
function relTable(rows) { return `<details class="gap"><summary style="cursor:pointer;min-height:40px;display:flex;align-items:center">Ver dados da tabela (${rows.length - 1} linhas)</summary><div class="tbl"><table><thead><tr>${rows[0].map((h, i) => `<th class="${i ? 'n' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'n' : ''}">${typeof c === 'number' ? num(c) : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`; }
ACT.relTab = d => { UI.rel.tab = d.v; render(); };
ACT.relF = (d, el) => { UI.rel[el.name] = el.type === 'number' ? (nval(el.value) || 0) : el.value; render(); };
ACT.relCat = d => goTx({ cat: d.c, de: UI.rel.mb + '-01', ate: monthEnd(UI.rel.mb) });
ACT.relCopy = () => { const R = REL_DATA; copyText(`# ${R.titulo}\n# Gerado em ${R.gen}\n# Parâmetros: ${R.params}\n` + toCSV(R.rows), 'Relatório copiado em CSV (com data de geração e parâmetros).'); };
ACT.relShare = () => {
  const R = REL_DATA;
  const make = hide => { const tot = {}; R.rows.slice(1).forEach(r => r.forEach((c, i) => { if (i && typeof c === 'number') tot[R.rows[0][i]] = (tot[R.rows[0][i]] || 0) + c; })); return `${R.titulo} — ${R.params}\nGerado em ${R.gen}\n` + R.rows.slice(1).map(r => r.map((c, i) => !i || typeof c !== 'number' ? c : hide ? (tot[R.rows[0][i]] ? pct(c / tot[R.rows[0][i]], 0) : '—') : mb(c)).join(' · ')).join('\n') + '\n(Sem nomes de contas, identificadores ou números de cartão.)'; };
  modal({ title: 'Compartilhar resumo', cancel: 'Fechar', okLabel: 'Copiar texto', body: `<label class="ck"><input type="checkbox" id="shide" checked> Ocultar valores absolutos (mostrar só percentuais do total)</label><textarea id="stxt" rows="12" readonly style="font-size:13px"></textarea><p class="note">O resumo omite identificadores sensíveis. Quem recebe não ganha acesso aos seus dados.</p>`,
    onOpen: dl => { const upd = () => { $('#stxt', dl).value = make($('#shide', dl).checked); }; $('#shide', dl).onchange = upd; upd(); },
    ok: (v, f, dl) => { copyText($('#stxt', dl).value, 'Resumo copiado.'); } });
};

/* ================= DOCUMENTOS ================= */
const DOC_OK = ['ofx', 'csv', 'pdf', 'jpg', 'jpeg', 'png'], DOC_MAX = 10 * 1024 * 1024;
function vDocs() {
  const u = UI.docs, q = norm(u.q);
  const L = DOCS.filter(d => (u.del || !d.del) && (!q || norm(d.nome + ' ' + d.assoc).includes(q)) && (!u.tipo || d.tipo === u.tipo) && (!u.st || d.st === u.st));
  return `<div class="ph"><div><h1>Documentos</h1><p>Extratos, faturas e comprovantes ligados a contas, transações e obrigações.</p></div><button class="btn pri" data-act="newImp">${ic('up', 18)} Importar extrato</button></div>
  <label class="drop" id="dropz" for="docfile"><b>Arraste arquivos aqui ou clique para escolher</b><span class="note">OFX e CSV (extratos), PDF, JPG e PNG (faturas e comprovantes) · até 10 MB por arquivo</span><input id="docfile" type="file" multiple data-chg="docUp" style="position:absolute;left:-9999px"></label>
  <div class="filters gap"><label style="flex:2 1 220px;max-width:340px">Buscar<input type="search" id="docq" data-inp="docQ" value="${esc(u.q)}" placeholder="Nome ou associação"></label>
    <label>Tipo<select data-chg="docF" name="tipo"><option value="">Todos</option>${['Extrato', 'Fatura', 'Comprovante'].map(t => `<option ${u.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Status<select data-chg="docF" name="st"><option value="">Todos</option>${['processado', 'aguardando revisão', 'com falhas', 'formato não suportado', 'excluído'].map(t => `<option ${u.st === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="ck" style="flex:0 0 auto;max-width:none;align-self:flex-end"><input type="checkbox" data-chg="docDel" ${u.del ? 'checked' : ''}> Mostrar excluídos</label></div>
  ${L.length ? `<div class="tbl"><table class="stack"><thead><tr><th>Nome</th><th>Tipo</th><th>Enviado em</th><th>Período</th><th>Associado a</th><th>Status</th><th></th></tr></thead><tbody>
  ${L.map(d => `<tr class="click ${d.del ? 'canc' : ''}" data-act="docOpen" data-id="${esc(d.id)}"><td><b class="ds">${esc(d.nome)}</b></td><td>${esc(d.tipo)}</td><td>${fd(d.env)}</td><td>${esc(d.per)}</td><td>${esc(d.assoc)}</td><td>${badge(d.del ? 'excluído' : d.st)}</td><td><div class="row" style="flex-wrap:nowrap">${d.st === 'aguardando revisão' && !d.del ? `<button class="btn sm pri" data-act="docOpen" data-id="${esc(d.id)}">Revisar</button>` : ''}${!d.del ? `<button class="btn sm danger" data-act="docDel" data-id="${esc(d.id)}">Excluir</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : empty('Nenhum documento encontrado')}
  <h2 class="gap2">Histórico de importação e processamento</h2>${vImports()}`;
}
ACT.docF = (d, el) => { UI.docs[el.name] = el.value; render(); };
ACT.docQ = (d, el) => { UI.docs.q = el.value; keepFocus('docq', render); };
ACT.docDel = (d, el, e) => {
  if (el.type === 'checkbox') { UI.docs.del = el.checked; render(); return; }
  const doc = DOCS.find(x => x.id === d.id), n = T.filter(t => t.arq === doc.nome && ACTIVE(t)).length;
  modal({ title: 'Excluir documento', okLabel: 'Excluir', danger: true, cancel: 'Voltar', body: `<p style="margin-top:0">${esc(doc.nome)} será marcado como excluído e deixará de aparecer na lista.</p>${n ? `<div class="callout">${n} transações confirmadas a partir deste arquivo continuam registradas. Excluir o documento não apaga lançamentos.</div>` : ''}`,
    ok: () => { doc.del = true; log('Documento excluído', doc.nome + (n ? ` (${n} transações mantidas)` : '')); toast('Documento excluído.'); } });
};
ACT.docUp = (d, el) => {
  const files = [...el.files]; let ok = 0;
  for (const f of files) {
    const ext = f.name.split('.').pop().toLowerCase(), extrato = ['ofx', 'csv'].includes(ext);
    const doc = { id: 'd' + Date.now() + Math.random().toString(36).slice(2, 6), nome: f.name, tipo: extrato ? 'Extrato' : 'Comprovante', env: HOJE, per: '—', assoc: 'Não associado', log: [] };
    if (!DOC_OK.includes(ext)) { doc.st = 'formato não suportado'; doc.log.push(`Formato .${ext} não aceito. Use ${DOC_OK.join(', ').toUpperCase()}.`); }
    else if (f.size > DOC_MAX) { doc.st = 'com falhas'; doc.log.push(`Arquivo com ${num(f.size / 1048576, 1)} MB, acima do limite de 10 MB.`); }
    else { doc.st = 'aguardando revisão'; doc.log.push(extrato ? 'Extrato recebido. Abra o documento para processar a importação.' : 'Arquivo recebido. Associe a um registro.'); ok++;
      const rd = new FileReader(); rd.onload = () => { doc.data = rd.result; }; if (extrato) rd.readAsText(f, 'utf-8'); else if (ext !== 'pdf') rd.readAsDataURL(f); }
    DOCS.unshift(doc); log('Documento enviado', f.name + ' — ' + doc.st);
  }
  toast(`${files.length} arquivo(s) recebido(s)${files.length - ok ? `, ${files.length - ok} com problema` : ''}.`); render();
};
ACT.docOpen = d => {
  drawer('Documento', () => {
    const doc = DOCS.find(x => x.id === d.id), extrato = doc.tipo === 'Extrato', txs = T.filter(t => t.arq === doc.nome);
    const cand = doc.ext ? T.find(t => ACTIVE(t) && Math.abs(-t.v - doc.ext.v) < 0.005 && t.d === doc.ext.d) : null;
    return `<h3 style="font:400 24px/1.2 var(--fd);margin:0 0 8px;overflow-wrap:anywhere">${esc(doc.nome)}</h3><div class="row" style="margin-bottom:14px">${badge(doc.del ? 'excluído' : doc.st)}<span class="bd mut">${esc(doc.tipo)}</span></div>
    ${doc.data && String(doc.data).startsWith('data:image') ? `<img src="${doc.data}" alt="Pré-visualização de ${esc(doc.nome)}" style="max-width:100%;border-radius:10px;margin-bottom:14px">` : ''}
    <dl class="kv"><dt>Enviado em</dt><dd>${fd(doc.env)}</dd><dt>Período</dt><dd>${esc(doc.per)}</dd><dt>Associado a</dt><dd>${esc(doc.assoc)}</dd><dt>Transações geradas</dt><dd>${txs.length}</dd></dl>
    <h3 class="gap2">Registro de processamento</h3><ul style="margin:0;padding-left:18px">${doc.log.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
    ${doc.st === 'com falhas' || doc.st === 'formato não suportado' ? `<div class="callout err gap">${doc.st === 'formato não suportado' ? 'O arquivo não pôde ser lido. Exporte do banco em OFX ou CSV e envie novamente.' : 'Alguns registros não foram processados. Corrija o arquivo e reprocesse: lançamentos já importados não serão duplicados.'}</div>` : ''}
    ${!doc.del && doc.st === 'aguardando revisão' && extrato && doc.data ? `<div class="gap"><button class="btn pri" data-act="docImp" data-id="${esc(doc.id)}">Processar importação deste extrato</button></div>` : ''}
    ${!doc.del && doc.st === 'aguardando revisão' && doc.ext ? `<h3 class="gap2">Dados extraídos automaticamente</h3><p class="note">Revise antes de confirmar.</p><dl class="kv"><dt>Data</dt><dd>${fd(doc.ext.d)}</dd><dt>Descrição</dt><dd>${esc(doc.ext.desc)}</dd><dt>Valor</dt><dd>${mb(doc.ext.v)}</dd></dl>
      ${cand ? `<div class="callout gap">Corresponde à transação "${esc(cand.desc)}" de ${fd(cand.d)}. Confirmar vincula o comprovante sem criar outra despesa.</div><div class="row gap"><button class="btn pri" data-act="docLink" data-id="${esc(doc.id)}" data-t="${cand.id}">Confirmar e vincular</button></div>` : `<div class="row gap"><button class="btn pri" data-act="docLink" data-id="${esc(doc.id)}">Confirmar e criar despesa</button></div>`}` : ''}
    ${!doc.del && doc.st === 'aguardando revisão' && !extrato && !doc.ext ? `<h3 class="gap2">Associar</h3><div class="row"><select id="docassoc" style="flex:1">${[...ACCOUNTS.filter(a => a.st === 'ativa').map(a => 'Conta: ' + a.nome), ...obligations().filter(o => o.st !== 'paga').slice(0, 15).map(o => 'Conta a pagar: ' + o.nome + ' ' + fd(o.venc)), ...T.filter(t => ACTIVE(t)).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 15).map(t => `Transação: ${t.desc} ${fd(t.d)}`)].map(o => `<option>${esc(o)}</option>`).join('')}</select><button class="btn pri" data-act="docAssoc" data-id="${esc(doc.id)}">Associar</button></div>` : ''}
    ${txs.length ? `<h3 class="gap2">Lançamentos deste arquivo</h3><div class="list">${txs.map(t => `<button class="li" data-act="txOpen" data-id="${t.id}"><span>${esc(t.desc)}<br><span class="s">${fd(t.d)} · ${t.st}</span></span><span class="n">${money(t.v, t.m)}</span></button>`).join('')}</div>` : ''}`;
  });
};
ACT.docAssoc = d => { const doc = DOCS.find(x => x.id === d.id); doc.assoc = $('#docassoc').value.replace(/^[^:]+: /, ''); doc.st = 'processado'; doc.log.push('Associado a ' + doc.assoc); log('Documento associado', doc.nome + ' → ' + doc.assoc); toast('Documento associado.'); commit(); };
ACT.docLink = d => {
  const doc = DOCS.find(x => x.id === d.id);
  if (d.t) { const t = T.find(x => x.id === d.t); t.hist.push({ d: HOJE, h: hora(), a: 'Comprovante vinculado: ' + doc.nome, u: 'Você' }); doc.log.push('Vinculado à transação ' + t.id); doc.assoc = t.desc; }
  else { const t = addT({ d: doc.ext.d, desc: doc.ext.desc, tipo: 'despesa', v: -doc.ext.v, conta: 'a3', cat: 'semcat', obs: 'Criada a partir de ' + doc.nome, hist: [{ d: HOJE, h: hora(), a: 'Criada a partir de comprovante revisado', u: 'Você' }] }); doc.log.push('Transação criada: ' + t.id); }
  doc.st = 'processado'; log('Documento revisado', doc.nome); toast('Dados confirmados.'); commit();
};
ACT.docImp = d => { const doc = DOCS.find(x => x.id === d.id); if (DR) DR.el.close(); doc.st = 'processado'; doc.log.push('Enviado para importação'); ACT.newImp({ pre: { nome: doc.nome, txt: doc.data } }); };

/* ================= CONFIGURAÇÕES ================= */
function vCfg() {
  const u = UI.cfg, S = SETTINGS;
  let body = '';
  if (u.tab === 'perfil') body = `<form id="cfgForm" class="panel plain" style="max-width:820px" novalidate>
    <div class="row" style="gap:16px;margin-bottom:18px"><span class="av" style="width:64px;height:64px;font-size:22px">${S.foto ? `<img src="${S.foto}" alt="Foto do perfil">` : esc(initials(S.nome))}</span><label class="btn" for="cfgfoto">Alterar foto<input id="cfgfoto" type="file" accept="image/*" data-chg="cfgFoto" style="position:absolute;left:-9999px"></label>${S.foto ? '<button type="button" class="btn link" data-act="cfgFotoDel">Remover</button>' : ''}</div>
    <div class="fields">${F('Nome', 'nome', { val: S.nome, req: true })}${F('E-mail', 'email', { type: 'email', val: S.email })}${F('Idioma', 'idioma', { val: S.idioma, opts: [['pt-BR', 'Português (Brasil)']] })}${F('Moeda-base', 'base', { val: S.base, opts: [['BRL', 'Real (BRL)'], ['USD', 'Dólar (USD)'], ['EUR', 'Euro (EUR)']], hint: 'Totais consolidados são convertidos para esta moeda.' })}
    ${F('Fuso horário', 'fuso', { val: S.fuso, opts: [['America/Sao_Paulo', 'Brasília (UTC−3)'], ['America/Manaus', 'Manaus (UTC−4)'], ['America/Noronha', 'Fernando de Noronha (UTC−2)'], ['Europe/Lisbon', 'Lisboa']] })}${F('Formato de data', 'fmtData', { val: S.fmtData, opts: [['br', 'dd/mm/aaaa'], ['iso', 'aaaa-mm-dd']] })}
    ${F('Formato de número', 'loc', { val: S.loc, opts: [['pt-BR', '1.234,56'], ['en-US', '1,234.56']] })}${F('Tema', 'tema', { val: S.tema, opts: [['sistema', 'Seguir o sistema'], ['claro', 'Claro'], ['escuro', 'Escuro']] })}</div>
    <div class="row gap"><button class="btn pri" data-act="cfgSave">Salvar preferências</button></div></form>`;
  else if (u.tab === 'cats') {
    const uso = id => T.filter(t => t.cat === id).length;
    body = `<div class="row sp" style="margin-bottom:12px"><p class="note" style="margin:0">Categorias com histórico não podem ser excluídas: arquive ou reclassifique os lançamentos.</p><button class="btn pri" data-act="catEdit">${ic('plus', 18)} Nova categoria</button></div>
    ${['receita', 'despesa', 'outro'].map(tp => `<h2 class="gap">${{ receita: 'Receitas', despesa: 'Despesas', outro: 'Outras classificações' }[tp]}</h2><div class="tbl"><table class="stack"><thead><tr><th>Categoria</th><th>Subcategorias</th><th class="n">Lançamentos</th><th>Status</th><th></th></tr></thead><tbody>
      ${CATS.filter(c => c.tipo === tp).map(c => { const n = uso(c.id); return `<tr><td>${sw(c.c)}<b>${esc(c.nome)}</b></td><td><span class="chips">${c.subs.map(s => `<span class="chipx">${esc(s)}</span>`).join('') || '<span class="mut">—</span>'}</span></td><td class="n">${n}</td><td>${badge(c.arq ? 'arquivada' : 'ativa')}</td>
      <td><div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-act="catEdit" data-id="${c.id}">Editar</button>${n ? `<button class="btn sm" data-act="catMove" data-id="${c.id}">Reclassificar</button>` : ''}<button class="btn sm" data-act="catArch" data-id="${c.id}">${c.arq ? 'Reativar' : 'Arquivar'}</button><button class="btn sm danger" data-act="catDelete" data-id="${c.id}" ${n ? `disabled title="Possui ${n} lançamentos"` : ''}>Excluir</button></div></td></tr>`; }).join('')}</tbody></table></div>`).join('')}`;
  } else if (u.tab === 'notif') body = `<section class="panel plain" style="max-width:720px">${[['venc', 'Alertas de vencimento', 'Contas a pagar vencidas ou vencendo em até 7 dias'], ['orc', 'Alertas de orçamento', 'Ao atingir os percentuais definidos em cada orçamento'], ['cartao', 'Limites de cartão', 'Uso do limite acima do alerta configurado no cartão'], ['saldo', 'Saldo baixo', 'Conta disponível abaixo do valor mínimo abaixo'], ['metas', 'Metas em risco', 'Ritmo insuficiente ou prazo vencido'], ['imp', 'Falhas de importação e conciliação', 'Arquivos com erro e lançamentos aguardando conciliação']].map(([k, l, s]) => `<label class="ck" style="align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--rule)"><input type="checkbox" data-chg="cfgNotif" data-k="${k}" ${S.notif[k] ? 'checked' : ''} style="margin-top:3px"><span><b>${l}</b><br><span class="note">${s}</span></span></label>`).join('')}
    <div class="fields gap">${F('Saldo mínimo para alerta (' + S.base + ')', 'saldoMin', { type: 'number', val: S.saldoMin, attrs: 'data-chg="cfgMin"' })}</div><p class="note">Percentuais de orçamento ficam em Orçamentos; alertas de limite ficam em cada cartão.</p></section>`;
  else body = `<div class="g2"><section class="panel plain"><h2>Autenticação e sessões</h2><label class="ck"><input type="checkbox" data-chg="cfg2fa" ${S.twofa ? 'checked' : ''}> Verificação em duas etapas</label><p class="note">Login e senha são gerenciados pelo provedor de autenticação (a definir na arquitetura).</p>
      <div class="list">${SESSIONS.map(s => `<div class="li"><span><span class="t">${esc(s.disp)}${s.atual ? ' · esta sessão' : ''}</span><br><span class="s">${esc(s.local)} · ${esc(s.ult)}</span></span>${s.atual ? '' : `<button class="btn sm danger" data-act="sesEnd" data-id="${s.id}">Encerrar</button>`}</div>`).join('')}</div></section>
    <section class="panel plain"><h2>Privacidade e dados</h2><ul style="margin:0 0 12px;padding-left:18px;font-size:14px"><li>CVV e número completo de cartão nunca são armazenados.</li><li>Identificadores de contas aparecem mascarados.</li><li>Só você acessa os dados; participantes de metas compartilhadas veem apenas a meta.</li><li>Documentos ficam protegidos e associados à sua conta.</li></ul>
      <div class="row"><button class="btn" data-act="dataExp">${ic('copy', 18)} Exportar meus dados (JSON)</button><button class="btn danger" data-act="dataDel">Solicitar exclusão dos dados</button></div></section></div>
    <section class="gap2"><div class="row sp"><h2 style="margin:0">Registro de atividades</h2><input type="search" id="audq" data-inp="audQ" value="${esc(u.aq || '')}" placeholder="Filtrar por ação ou registro" style="max-width:300px"></div>
    <div class="tbl gap"><table class="stack"><thead><tr><th>Data</th><th>Ação</th><th>Registro afetado</th><th>Responsável</th></tr></thead><tbody>${AUDIT.filter(a => !u.aq || norm(a.a + ' ' + a.r).includes(norm(u.aq))).map(a => `<tr><td>${fd(a.d)} ${a.h}</td><td>${esc(a.a)}</td><td>${esc(a.r)}</td><td>${esc(a.u)}</td></tr>`).join('')}</tbody></table></div></section>`;
  return `<div class="ph"><div><h1>Configurações</h1><p>Perfil, preferências, categorias, notificações e segurança.</p></div></div>${tabs('cfgTab2', u.tab, [['perfil', 'Perfil e preferências'], ['cats', 'Categorias'], ['notif', 'Notificações'], ['seg', 'Segurança e privacidade']])}${body}`;
}
const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');
ACT.cfgTab = d => { UI.cfg.tab = d.v; go('configuracoes'); };
ACT.cfgTab2 = d => { UI.cfg.tab = d.v; render(); };
ACT.cfgSave = () => {
  const v = Object.fromEntries(new FormData($('#cfgForm'))); if (!v.nome.trim()) { toast('Informe o nome.'); return; }
  const ch = ['base', 'fmtData', 'loc', 'tema', 'fuso'].filter(k => SETTINGS[k] !== v[k]);
  Object.assign(SETTINGS, { nome: v.nome.trim(), email: v.email, idioma: v.idioma, base: v.base, fuso: v.fuso, fmtData: v.fmtData, loc: v.loc, tema: v.tema });
  applyTheme(); profileUpd(); log('Preferências alteradas', ch.join(', ') || 'perfil'); toast('Preferências salvas.' + (ch.includes('base') ? ` Totais agora em ${v.base}.` : '')); render();
};
ACT.cfgFoto = (d, el) => { const f = el.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { SETTINGS.foto = rd.result; profileUpd(); render(); }; rd.readAsDataURL(f); };
ACT.cfgFotoDel = () => { SETTINGS.foto = ''; profileUpd(); render(); };
ACT.cfgNotif = (d, el) => { SETTINGS.notif[d.k] = el.checked; log('Notificações', `${d.k} ${el.checked ? 'ativado' : 'desativado'}`); badgeUpd(); };
ACT.cfgMin = (d, el) => { SETTINGS.saldoMin = nval(el.value) || 0; badgeUpd(); };
ACT.cfg2fa = (d, el) => { SETTINGS.twofa = el.checked; log('Segurança', 'Verificação em duas etapas ' + (el.checked ? 'ativada' : 'desativada')); toast(el.checked ? 'Verificação em duas etapas ativada.' : 'Verificação em duas etapas desativada.'); };
ACT.audQ = (d, el) => { UI.cfg.aq = el.value; keepFocus('audq', render); };
ACT.sesEnd = d => { const i = SESSIONS.findIndex(s => s.id === d.id); log('Sessão encerrada', SESSIONS[i].disp); SESSIONS.splice(i, 1); toast('Sessão encerrada.'); render(); };
ACT.dataExp = () => copyText(JSON.stringify({ geradoEm: HOJE, moedaBase: SETTINGS.base, contas: ACCOUNTS.map(({ ajustes, ...a }) => a), cartoes: CARDS.map(({ id, nome, band, mod, fim, st }) => ({ id, nome, band, mod, fim, st })), transacoes: T.map(({ hist, ...t }) => t), metas: GOALS, orcamentos: BUDGETS }, null, 1), 'Dados exportados para a área de transferência (JSON).');
ACT.dataDel = () => modal({ title: 'Solicitar exclusão dos dados', okLabel: 'Solicitar exclusão', danger: true, cancel: 'Voltar', body: `<p style="margin-top:0">A solicitação segue a política de retenção do sistema (ponto em aberto da especificação). Neste protótipo nada é apagado.</p>${F('Digite EXCLUIR para confirmar', 'conf', { req: true })}`, ok: v => { if (v.conf !== 'EXCLUIR') return 'Digite EXCLUIR em maiúsculas.'; log('Exclusão de dados solicitada', 'Conta do usuário'); toast('Solicitação registrada (simulação).'); } });
ACT.catEdit = d => {
  const c = d.id ? CATS.find(x => x.id === d.id) : null;
  modal({ title: c ? 'Editar categoria' : 'Nova categoria', body: `<div class="fields">${F('Nome', 'nome', { val: c?.nome, req: true })}${F('Classificação', 'tipo', { val: c?.tipo || 'despesa', opts: [['receita', 'Receita'], ['despesa', 'Despesa'], ['outro', 'Outra (não entra em receitas/despesas)']] })}${F('Cor', 'c', { val: c?.c ?? 2, opts: Array.from({ length: 12 }, (_, i) => [i, 'Cor ' + (i + 1)]) })}${F('Subcategorias (separadas por vírgula)', 'subs', { val: c?.subs.join(', '), full: true })}</div>`,
    ok: v => { if (!v.nome.trim()) return 'Informe o nome.'; const o = { nome: v.nome.trim(), tipo: v.tipo, c: +v.c, subs: v.subs.split(',').map(s => s.trim()).filter(Boolean) };
      if (c) { if (c.tipo !== o.tipo && T.some(t => t.cat === c.id)) return 'Não é possível mudar a classificação de uma categoria com lançamentos. Crie outra e reclassifique.'; Object.assign(c, o); } else CATS.push({ id: 'cat' + Date.now(), ...o }); log(c ? 'Categoria editada' : 'Categoria criada', o.nome); } });
};
ACT.catArch = d => { const c = CATS.find(x => x.id === d.id); c.arq = !c.arq; log(c.arq ? 'Categoria arquivada' : 'Categoria reativada', c.nome); render(); };
ACT.catDelete = d => { const c = CATS.find(x => x.id === d.id); if (T.some(t => t.cat === c.id)) return; CATS.splice(CATS.indexOf(c), 1); log('Categoria excluída', c.nome); toast('Categoria excluída.'); render(); };
ACT.catMove = d => {
  const c = CATS.find(x => x.id === d.id), n = T.filter(t => t.cat === c.id).length;
  modal({ title: 'Reclassificar ' + c.nome, okLabel: 'Reclassificar', body: `<p style="margin-top:0">${n} lançamentos serão movidos. Cada um registra a mudança no histórico.</p>${F('Nova categoria', 'para', { opts: CATS.filter(x => x.id !== c.id && x.tipo === c.tipo && !x.arq).map(x => [x.id, x.nome]) })}`,
    ok: v => { for (const t of T.filter(t => t.cat === c.id)) { t.hist.push({ d: HOJE, h: hora(), a: `Reclassificado: ${c.nome} → ${catOf(v.para).nome}`, u: 'Você' }); t.cat = v.para; } log('Reclassificação', `${n} lançamentos de ${c.nome} para ${catOf(v.para).nome}`); toast('Lançamentos reclassificados.'); } });
};

/* ================= NAVEGAÇÃO GLOBAL ================= */
function render() {
  const id = route(), n = NAV.find(x => x[0] === id); CH.clear();
  const main = $('#main');
  try { main.innerHTML = window[n[3]](); }
  catch (e) { console.error(e); main.innerHTML = `<div class="errbox"><b>Não foi possível carregar ${esc(n[1])}.</b><p>${esc(e.message)}</p><button class="btn" data-act="retry">Tentar novamente</button></div>`; }
  drawCharts(); $$('#nav a').forEach(a => a.getAttribute('href') === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); badgeUpd();
}
ACT.retry = () => render();
function badgeUpd() { const n = notifications(); $('#nbadge').textContent = n.length || ''; if (!$('#npanel').hidden) notifPanel(); }
function notifPanel() {
  const N = notifications(), p = $('#npanel');
  p.innerHTML = `<header><h2>Notificações</h2><button class="btn link sm" data-act="cfgTab" data-v="notif">Configurar</button></header>${N.length ? N.map((x, i) => `<button class="nitem" data-act="nGo" data-i="${i}"><span class="dot ${x.t}"></span><span>${esc(x.m)}</span></button>`).join('') : empty('Nenhuma notificação', 'Tudo em dia.')}`;
  p._n = N;
}
ACT.notif = () => { const p = $('#npanel'); p.hidden = !p.hidden; $('#nbtn').setAttribute('aria-expanded', String(!p.hidden)); if (!p.hidden) notifPanel(); };
ACT.nGo = d => { const x = $('#npanel')._n[+d.i]; $('#npanel').hidden = true; if (x.tab) UI.tx.tab = x.tab; go(x.go); };
ACT.menu = () => $('#side').classList.toggle('open');
ACT.profile = () => { UI.cfg.tab = 'perfil'; go('configuracoes'); };
ACT.help = () => modal({ title: 'Ajuda e suporte', cancel: 'Fechar', wide: true, body: `<div class="g2"><div><h3>Como os números são calculados</h3><ul style="padding-left:18px;margin:0 0 14px">
  <li>Transferências entre contas próprias não são receita nem despesa.</li><li>Compra no cartão de crédito é despesa na data da compra; o pagamento da fatura não a repete.</li><li>Aporte em investimento é movimentação patrimonial, não consumo.</li><li>Metas e carteiras não aumentam o patrimônio.</li><li>Lançamentos previstos e pendentes ficam fora dos saldos até a confirmação.</li><li>Importações não duplicam lançamentos: o identificador do banco e a conciliação evitam cópias.</li></ul>
  <h3>Atalhos</h3><p class="note" style="margin:0">Use Tab para navegar e Enter para abrir itens. Gráficos mostram valores ao passar o mouse ou focar com o teclado; clique em barras e categorias para ver as transações.</p>
  <h3 class="gap">Atendimento</h3><p style="margin:0">E-mail: suporte@exemplo.com<br>Horário: dias úteis, 9h às 18h</p></div>
  <div><h3>Pontos em aberto da especificação e o que o protótipo supõe</h3><ol style="padding-left:18px;margin:0;font-size:14px">
  <li>Integração bancária: só importação manual de OFX/CSV.</li><li>Câmbio: cotação fixa de exemplo (USD 5,42), com data e fonte exibidas.</li><li>Cotações de ativos: informadas pelo usuário, com data.</li><li>Metas compartilhadas: participantes registrados por nome, sem permissões.</li><li>Saúde financeira: 4 critérios com pesos iguais.</li><li>Recorrências: apenas previstas, sem pagamento automático.</li><li>Documentos: OFX, CSV, PDF, JPG e PNG até 10 MB.</li><li>Backup e retenção: exportação em JSON; exclusão só simulada.</li><li>Tributação: taxas registradas como despesa; impostos não detalhados.</li><li>Parcelamentos: parcelas iguais, uma por fatura; estorno parcial permitido.</li></ol></div></div>` });
ACT.theme = () => { const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches); SETTINGS.tema = dark ? 'claro' : 'escuro'; applyTheme(); log('Tema alterado', SETTINGS.tema); if (route() === 'configuracoes') render(); };
function applyTheme() {
  const r = document.documentElement; if (SETTINGS.tema === 'claro') r.dataset.theme = 'light'; else if (SETTINGS.tema === 'escuro') r.dataset.theme = 'dark'; else delete r.dataset.theme;
  try { localStorage.setItem('fin-tema', SETTINGS.tema); } catch (e) { }
  const dark = r.dataset.theme === 'dark' || (!r.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches); $('#tbtn').innerHTML = ic(dark ? 'sun' : 'moon'); $('#tbtn').title = dark ? 'Mudar para tema claro' : 'Mudar para tema escuro';
  requestAnimationFrame(() => drawCharts());
}
function profileUpd() { $('#pav').innerHTML = SETTINGS.foto ? `<img src="${SETTINGS.foto}" alt="">` : esc(initials(SETTINGS.nome)); $('#pnm').textContent = SETTINGS.nome; }

/* Busca global */
let QR = [];
function searchAll(q) {
  const n = norm(q); if (n.length < 2) return [];
  const has = s => norm(s).includes(n), R = [];
  ACCOUNTS.filter(a => has(a.nome + ' ' + a.inst)).forEach(a => R.push({ g: 'Contas', l: a.nome, s: `${a.inst} · ${money(saldo(a.id), a.m)}`, f: () => { go('contas'); accDrawer(a.id); } }));
  CARDS.filter(c => has(c.nome + ' ' + c.inst + ' ' + c.fim)).forEach(c => R.push({ g: 'Cartões', l: `${c.nome} ••${c.fim}`, s: c.inst, f: () => { UI.cartoes.sel = c.id; go('cartoes'); } }));
  GOALS.filter(g => has(g.nome)).forEach(g => R.push({ g: 'Metas', l: g.nome, s: `${mb(goalInfo(g).res)} de ${mb(g.alvo)}`, f: () => { go('metas'); ACT.goalOpen({ id: g.id }); } }));
  const bk = HOJE.slice(0, 7); Object.keys(BUDGETS[bk]?.cats || {}).filter(c => has(catOf(c).nome)).forEach(c => R.push({ g: 'Orçamentos', l: `${catOf(c).nome} — ${fmesL(bk)}`, s: `planejado ${mb(BUDGETS[bk].cats[c])}`, f: () => go('orcamentos') }));
  [...ASSETS.map(a => ({ g: 'Investimentos', l: `${a.tk} · ${a.nome}`, t: a.tk + a.nome, s: money(a.qtd * a.cot, a.m) })), ...WATCH.map(w => ({ g: 'Investimentos', l: `${w.tk} · ${w.nome}`, t: w.tk + w.nome, s: 'lista de observação' }))].filter(x => has(x.t)).forEach(x => R.push({ ...x, f: () => go('investimentos') }));
  [...SERIES, ...BILLS].filter(b => has(b.nome)).forEach(b => R.push({ g: 'Contas a pagar', l: b.nome, s: money(b.valor, b.m), f: () => go('pagar') }));
  DOCS.filter(d => !d.del && has(d.nome + ' ' + d.assoc)).forEach(d => R.push({ g: 'Documentos', l: d.nome, s: d.st, f: () => { go('documentos'); ACT.docOpen({ id: d.id }); } }));
  T.filter(t => has(t.desc + ' ' + (t.ext || ''))).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 8).forEach(t => R.push({ g: 'Transações', l: t.desc, s: `${fd(t.d)} · ${money(t.v, t.m)}`, f: () => txDrawer(t.id) }));
  const tm = T.filter(t => has(t.desc)).length; if (tm > 8) R.push({ g: 'Transações', l: `Ver todas as ${tm} transações com "${q}"`, s: '', f: () => goTx({ q }) });
  return R.slice(0, 30);
}
function showResults() {
  const box = $('#qres'), q = $('#q').value; QR = searchAll(q);
  if (norm(q).length < 2) { box.hidden = true; return; }
  let g = ''; box.innerHTML = QR.length ? QR.map((r, i) => { const h = r.g !== g ? `<div class="grp">${esc(r.g)}</div>` : ''; g = r.g; return h + `<button data-act="qGo" data-i="${i}"><span>${esc(r.l)}<br><span class="note">${esc(r.s)}</span></span></button>`; }).join('') : `<div class="empty"><b>Nada encontrado</b>Tente outro termo.</div>`;
  box.hidden = false;
}
ACT.qGo = d => { const r = QR[+d.i]; $('#qres').hidden = true; $('#q').value = ''; r.f(); };

/* Inicialização */
{
  $('#nav').innerHTML = NAV.map(([id, l, i]) => `<a href="#${id}">${ic(i)}<span>${esc(l)}</span></a>`).join('');
  $('#menuBtn').innerHTML = ic('menu'); $('#qico').innerHTML = ic('search', 18); $('#nico').innerHTML = ic('bell'); $('#hbtn').innerHTML = ic('help');
  try { const t = localStorage.getItem('fin-tema'); if (t) SETTINGS.tema = t; } catch (e) { }
  applyTheme(); profileUpd();
  $('#nav').addEventListener('click', () => $('#side').classList.remove('open'));
  const q = $('#q'); q.addEventListener('input', showResults); q.addEventListener('focus', showResults);
  q.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#qres').hidden = true; q.blur(); } if (e.key === 'ArrowDown') { const b = $('#qres button'); if (b) { e.preventDefault(); b.focus(); } } if (e.key === 'Enter') { const b = $('#qres button'); if (b) { e.preventDefault(); b.click(); } } });
  $('#qres').addEventListener('keydown', e => { const bs = $$('#qres button'), i = bs.indexOf(document.activeElement); if (e.key === 'ArrowDown' && i < bs.length - 1) { e.preventDefault(); bs[i + 1].focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); i > 0 ? bs[i - 1].focus() : q.focus(); } if (e.key === 'Escape') { $('#qres').hidden = true; q.focus(); } });
  document.addEventListener('click', e => { if (!e.target.closest('.search')) $('#qres').hidden = true; if (!e.target.closest('#npanel') && !e.target.closest('#nbtn')) { $('#npanel').hidden = true; $('#nbtn').setAttribute('aria-expanded', 'false'); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#npanel').hidden) { $('#npanel').hidden = true; $('#nbtn').focus(); } });
  const dz = () => $('#dropz');
  document.addEventListener('dragover', e => { if (e.target.closest && e.target.closest('#dropz')) { e.preventDefault(); dz().classList.add('over'); } });
  document.addEventListener('dragleave', e => { if (e.target.closest && e.target.closest('#dropz')) dz().classList.remove('over'); });
  document.addEventListener('drop', e => { if (e.target.closest && e.target.closest('#dropz')) { e.preventDefault(); ACT.docUp({}, { files: e.dataTransfer.files }); } });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());
  new MutationObserver(() => { if (SETTINGS.tema === 'sistema') { const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches); $('#tbtn').innerHTML = ic(dark ? 'sun' : 'moon'); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.addEventListener('hashchange', () => { $('#main').innerHTML = '<div class="skel" aria-busy="true"><i style="width:40%;height:40px"></i><i></i><i></i><i style="height:220px"></i></div>'; setTimeout(() => { render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); }, 120); });
  let lw = 0, tmr; const ro = new ResizeObserver(() => { const w = $('#main').clientWidth; if (w === lw) return; lw = w; clearTimeout(tmr); tmr = setTimeout(() => { drawCharts(); if (DR) drawCharts(DR.el); }, 120); }); ro.observe($('#main'));
  render();
}
