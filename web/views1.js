/* Módulos: Dashboard, Contas e carteiras, Cartões, Transações e extratos */

/* ================= DASHBOARD ================= */
const PER_OPTS = [['semana', 'Semana'], ['mes', 'Mês'], ['mespassado', 'Mês anterior'], ['trimestre', 'Trimestre'], ['ano', 'Ano'], ['custom', 'Personalizado']];
function periodCtl(u, act, chg) {
  return `<div class="row">${seg(act, u.per, PER_OPTS)}${u.per === 'custom' ? `<input type="date" name="cf" value="${u.cf || HOJE.slice(0, 8) + '01'}" data-chg="${chg}" aria-label="Início do período" style="width:auto;min-height:38px"><input type="date" name="ct" value="${u.ct || HOJE}" data-chg="${chg}" aria-label="Fim do período" style="width:auto;min-height:38px">` : ''}</div>`;
}
function goTx(f) { Object.assign(UI.tx, TXF0, { tab: 'lanc', lim: 60, perC: false }, f); UI.tx.sel.clear(); go('transacoes'); }

function srcName(t) { const c = t.cartao && cardOf(t.cartao), a = t.conta && accOf(t.conta); return c && c.mod === 'credito' ? `${c.nome}${digs(c)}` : c ? `${a ? a.nome : ''} (débito${digs(c)})` : a ? a.nome : '—'; }
ACT.dper = d => { UI.dash.per = d.v; render(); };
ACT.dcust = (d, el) => { UI.dash[el.name] = el.value; render(); };
ACT.dcat = d => { UI.dash.cat = d.v; render(); };
ACT.nav = d => go(d.v);
ACT.health = () => {
  const h = health();
  modal({ title: `Saúde financeira: ${h.score}/100`, cancel: 'Fechar', body: `<p class="note" style="margin-top:0">Quatro critérios com o mesmo peso (25 pontos cada), calculados com a ${h.base}. A pontuação cresce linearmente até a meta de cada critério.</p>
    <div class="tbl"><table class="stack"><thead><tr><th>Critério</th><th>Situação atual</th><th>Referência</th><th class="n">Pontos</th></tr></thead><tbody>
    ${h.crit.map(c => `<tr><td>${esc(c.n)}<span class="sub">${esc(c.det)}</span></td><td>${esc(c.v)}</td><td>${esc(c.meta)}</td><td class="n"><b>${num(c.pts, 1)}</b> / 25</td></tr>`).join('')}
    <tr><td colspan="3"><b>Total</b></td><td class="n"><b>${h.score}</b> / 100</td></tr></tbody></table></div>` });
};

/* ================= CONTAS E CARTEIRAS ================= */
ACT.accF = (d, el) => { UI.contas[el.name] = el.value; render(); };
ACT.accOpen = d => accDrawer(d.id);
function accDrawer(id) {
  const a = accOf(id);
  drawer(a.nome, () => {
    const s = saldo(a.id), al = alocado(a.id);
    const L = T.filter(t => t.conta === a.id && t.st !== 'previsto').sort((x, y) => x.d.localeCompare(y.d) || x.id.localeCompare(y.id));
    let run = a.si; const rows = L.map(t => { if (ACTIVE(t)) run += t.v; return { t, run: r2(run) }; }).reverse().slice(0, 25);
    CH.set('accd', el => lines(el, { labels: MONTHS.map(fmes), series: [{ name: 'Saldo', color: 'var(--hero)', vals: MONTHS.map(m => saldo(a.id, monthEnd(m) > HOJE ? HOJE : monthEnd(m))) }], fmt: v => money(v, a.m), zero: false }));
    return `<div class="big">${money(s, a.m)}</div>${a.m !== SETTINGS.base ? `<p class="note">${mb(conv(s, a.m))} a ${num(FX[a.m])} BRL/${a.m} (${fd(FXINFO.data)})</p>` : ''}
    <div class="row" style="margin:14px 0 18px"><button class="btn sm" data-act="accEdit" data-id="${a.id}">Editar</button><button class="btn sm" data-act="accAdj" data-id="${a.id}">Ajustar saldo</button><button class="btn sm" data-act="newTrf" data-de="${a.id}">Transferir</button><button class="btn sm" data-act="newImp" data-conta="${a.id}">Importar extrato</button><button class="btn sm" data-act="accTx" data-id="${a.id}">Todas as transações</button><button class="btn sm ${a.st === 'arquivada' ? '' : 'danger'}" data-act="accArch" data-id="${a.id}">${a.st === 'arquivada' ? 'Reativar' : 'Arquivar'}</button></div>
    <dl class="kv"><dt>Instituição</dt><dd>${esc(a.inst)}</dd><dt>Tipo</dt><dd>${ACC_TIPOS[a.tipo]}</dd><dt>Moeda</dt><dd>${a.m}</dd><dt>Identificador</dt><dd>${esc(a.ident || '—')}</dd>
    <dt>Saldo inicial</dt><dd>${money(a.si, a.m)} em ${fd(a.ref)}${a.si_est ? ' (estimado) · <button class="btn link sm" data-act="accSaldos">informar o saldo real</button>' : ''}</dd><dt>Alocado em metas</dt><dd>${money(al, a.m)} · livre ${money(s - al, a.m)}</dd><dt>Status</dt><dd>${badge(a.st)}</dd></dl>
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
        if (Math.abs(si - a.si) > 0.005 || v.ref !== a.ref) { if (!v.motivo.trim()) return 'Informe a justificativa da mudança no saldo inicial.'; delete a.si_est; a.ajustes.unshift({ d: HOJE, tipo: 'Saldo inicial alterado', v: si, motivo: `${money(a.si, a.m)} → ${money(si, a.m)} · ${v.motivo}` }); log('Saldo inicial alterado', `${a.nome}: ${money(a.si, a.m)} → ${money(si, a.m)}`); }
        if (v.st === 'arquivada' && a.st !== 'arquivada' && Math.abs(saldo(a.id)) > 0.005) return 'Para arquivar, a conta precisa estar com saldo zero. Transfira o saldo antes.';
        Object.assign(a, { nome: v.nome.trim(), inst: v.inst.trim(), tipo: v.tipo, si, ref: v.ref, st: v.st, ident: ident || a.ident }); log('Edição', 'Conta ' + a.nome); toast('Conta atualizada.');
      } else { const n = { id: 'a' + (ACCOUNTS.length + 1) + Date.now() % 1000, nome: v.nome.trim(), inst: v.inst.trim(), tipo: v.tipo, m: v.m, si, ref: v.ref, ident: ident || '', st: 'ativa', ajustes: [] }; ACCOUNTS.push(n); log('Criação', 'Conta ' + n.nome); toast('Conta criada.'); }
    } });
};
// Contas criadas de um arquivo sem saldo: o saldo real informado acerta o saldo inicial, sem criar lançamento
ACT.accSaldos = () => {
  const L = ACCOUNTS.filter(a => a.si_est && a.st !== 'arquivada'); if (!L.length) return;
  const ids = new Set(L.map(a => a.id)), ult = T.reduce((m, t) => ids.has(t.conta) && ACTIVE(t) && t.d <= HOJE && t.d > m ? t.d : m, '') || HOJE;
  modal({ title: 'Informar o saldo das contas', okLabel: 'Salvar saldos', body: `<p style="margin-top:0">O arquivo importado traz as movimentações, mas não o saldo. Por enquanto o app usa o menor saldo inicial que não deixa a conta negativa. Copie do app do banco o saldo de cada conta no fim do dia escolhido; deixe em branco a que não souber.</p>
    <div class="fields">${F('Saldo no fim do dia', 'd', { type: 'date', val: ult, req: true, full: true })}${L.map((a, i) => F(`${a.nome} (estimado: ${money(saldo(a.id, ult), a.m)})`, 's' + i, { type: 'number', val: '' })).join('')}</div>`,
    ok: v => {
      if (!v.d || v.d > HOJE) return 'Escolha uma data até hoje.';
      const novos = L.map((a, i) => [a, String(v['s' + i] ?? '').trim()]).filter(x => x[1] !== '').map(([a, x]) => [a, nval(x)]);
      if (!novos.length) return 'Informe o saldo de pelo menos uma conta.'; if (novos.some(x => !isFinite(x[1]))) return 'Informe um saldo válido.';
      for (const [a, real] of novos) { const si = r2(a.si + real - saldo(a.id, v.d)); a.ajustes.unshift({ d: HOJE, tipo: 'Saldo inicial alterado', v: si, motivo: `${money(a.si, a.m)} → ${money(si, a.m)} · saldo de ${money(real, a.m)} informado em ${fd(v.d)}` }); log('Saldo inicial alterado', `${a.nome}: ${money(a.si, a.m)} → ${money(si, a.m)}`); a.si = si; delete a.si_est; }
      toast('Saldos atualizados.');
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
function needAcc(n = 1, what = 'continuar') {
  if (ACCOUNTS.filter(a => a.st === 'ativa').length >= n) return false;
  modal({ title: n > 1 ? 'Cadastre mais uma conta' : 'Cadastre uma conta', cancel: 'Fechar', okLabel: 'Nova conta', body: `<p style="margin-top:0">Para ${what}, é preciso ter ${n > 1 ? `pelo menos ${n} contas ativas` : 'uma conta ativa'}.</p>`, ok: () => { setTimeout(() => ACT.accEdit({}), 0); } });
  return true;
}
ACT.newTrf = d => {
  if (needAcc(2, 'transferir entre contas próprias')) return;
  const de = d.de && accOf(d.de) ? d.de : defConta(), para = (ACCOUNTS.find(a => a.st === 'ativa' && a.id !== de) || {}).id;
  modal({ title: 'Transferir entre contas próprias', okLabel: 'Transferir', body: `<div class="fields">${F('Conta de origem', 'de', { opts: accOpts(), val: de })}${F('Conta de destino', 'para', { opts: accOpts(), val: para })}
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
ACT.cardSel = d => { UI.cartoes.sel = d.id; UI.cartoes.fat = null; UI.cartoes.cat = ''; render(); };
ACT.fatSel = d => { UI.cartoes.fat = d.k; render(); };
ACT.fatCat = (d, el) => { UI.cartoes.cat = el.value; render(); };
ACT.cardBuy = d => txForm(null, { cartao: d.id, v: d.v, d: d.d });
// Confere a fatura com o app do banco: guarda o total e o dia em que foi visto, sem criar nem mudar lançamentos
ACT.fatTotal = d => {
  const c = cardOf(d.id), inf = (c.fats || {})[d.k];
  modal({ title: 'Conferir a fatura de ' + fmesL(d.k), okLabel: 'Conferir', body: `<p style="margin-top:0">Copie o total desta fatura do app do banco. O app compara com as compras registradas e mostra se falta ou sobra algo. Nenhum lançamento é alterado.</p>
    <div class="fields">${F('Total da fatura no banco', 'v', { type: 'number', val: inf?.v ?? '', hint: inf ? 'Deixe em branco para remover.' : '' })}${F('Visto no dia', 'd', { type: 'date', val: HOJE, req: true, hint: 'Compras depois desse dia não entram na comparação.' })}</div>`,
    ok: v => {
      const fats = { ...(c.fats || {}) }, txt = String(v.v ?? '').trim();
      if (!txt) { if (!inf) return 'Informe o total da fatura.'; delete fats[d.k]; c.fats = fats; log('Conferência de fatura', `${c.nome} ${fmes(d.k)}: total removido`); toast('Total removido.'); return; }
      const val = nval(txt); if (!isFinite(val)) return 'Informe um valor válido.'; if (!v.d || v.d > HOJE) return 'Escolha uma data até hoje.';
      fats[d.k] = { v: r2(val), d: v.d }; c.fats = fats; log('Conferência de fatura', `${c.nome} ${fmes(d.k)}: ${mb(val)} em ${fd(v.d)}`);
      const f = invoices(c).find(x => x.k === d.k), q = f && invCheck(c, f); toast(q && q.ok ? 'A fatura confere com o banco.' : 'Há diferença entre a fatura e o banco.');
    } });
};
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
  if (!c && needAcc(1, 'cadastrar um cartão (ele precisa de uma conta de pagamento)')) return;
  modal({ title: c ? 'Editar cartão' : 'Novo cartão', body: `<div class="fields">${F('Apelido', 'nome', { val: c?.nome, req: true })}${F('Bandeira', 'band', { val: c?.band || 'Visa', opts: ['Visa', 'Mastercard', 'Elo', 'American Express', 'Hipercard', 'Outra'] })}
    ${F('Instituição emissora', 'inst', { val: c?.inst, req: true })}${F('Modalidade', 'mod', { val: c?.mod || 'credito', opts: [['credito', 'Crédito'], ['debito', 'Débito']], attrs: c ? 'disabled' : '' })}
    ${F('Últimos 4 dígitos', 'fim', { val: c?.fim === '0000' ? '' : c?.fim, req: true, attrs: 'maxlength="4" inputmode="numeric" pattern="\\d{4}"' })}${F('Validade (MM/AA)', 'val', { val: c?.val, attrs: 'maxlength="5"' })}
    ${F('Conta de liquidação', 'liq', { val: c?.liq || defConta(), opts: accOpts() })}${F('Limite total (crédito)', 'lim', { type: 'number', val: c?.lim ?? 0 })}
    ${F('Dia de fechamento', 'fecha', { type: 'number', val: c?.fecha ?? 1, attrs: 'min="1" max="31" step="1"' })}${F('Dia de vencimento', 'venc', { type: 'number', val: c?.venc ?? 10, attrs: 'min="1" max="31" step="1"' })}</div>
    <p class="callout">Por segurança, o sistema não pede nem guarda CVV ou o número completo do cartão.</p>`,
    ok: v => { if (!/^\d{4}$/.test(v.fim || '')) return 'Informe exatamente os 4 últimos dígitos.'; if (v.val && !/^(0[1-9]|1[0-2])\/\d{2}$/.test(v.val)) return 'Validade no formato MM/AA.'; if (!v.nome.trim() || !v.inst.trim()) return 'Preencha apelido e emissora.';
      const o = { nome: v.nome.trim(), band: v.band, inst: v.inst.trim(), fim: v.fim, val: v.val, liq: v.liq, lim: nval(v.lim) || 0, fecha: +v.fecha || 1, venc: +v.venc || 10 };
      if (c) { Object.assign(c, o); log('Edição', 'Cartão ' + c.nome); } else { const n = { id: 'c' + Date.now(), ...o, mod: v.mod, st: 'ativo', alerta: 80, teto: 0, cor: '#2f6fb0' }; CARDS.push(n); UI.cartoes.sel = n.id; log('Criação', 'Cartão ' + n.nome); } toast('Cartão salvo.'); } });
};

/* ================= TRANSAÇÕES ================= */
/* Valor digitado na busca: "45,90", "45.90", "R$ 45,90" e "1.234,56" acham o valor exato; inteiro acha todos os centavos
   ("45" vai de 45,00 a 45,99). Em centavos; sinal 0 = entradas e saídas. A exportação usa a mesma regra (value_query). */
function valorBusca(q) {
  const m = /^([+\-−]?)\s*(?:r\$)?\s*([+\-−]?)\s*([0-9.,]+)$/i.exec(String(q || '').trim()); if (!m) return null;
  const s = m[3], g = m[1] || m[2], sinal = !g ? 0 : g === '+' ? 1 : -1;
  if (/^([0-9]+|[0-9]{1,3}(\.[0-9]{3})+)$/.test(s)) { const n = +s.replace(/\./g, '') * 100; return [n, n + 99, sinal]; }
  const d = /^([0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+),([0-9]{1,2})$/.exec(s) || /^([0-9]+)\.([0-9]{1,2})$/.exec(s); if (!d) return null;
  const n = +d[1].replace(/\./g, '') * 100 + +d[2].padEnd(2, '0'); return [n, n, sinal];
}
const bateValor = (v, f) => { if (!f) return false; const c = Math.floor(Math.abs(v) * 100 + 0.5); return c >= f[0] && c <= f[1] && (!f[2] || v * f[2] > 0); };
const txTags = u => u.tag ? u.tag.split('\n') : [];
const allTags = () => [...new Set(T.flatMap(t => t.tags || []))].sort((a, b) => a.localeCompare(b));
/* Períodos prontos dos filtros e da exportação */
const TXPER = [['', 'Todo o período'], ['mes', 'Este mês'], ['mesant', 'Mês anterior'], ['tri', 'Últimos 3 meses'], ['ano', 'Este ano'], ['custom', 'Personalizado']];
function perRange(k) {
  const cur = HOJE.slice(0, 7), ant = nextK(cur, -1);
  return { mes: [cur + '-01', monthEnd(cur)], mesant: [ant + '-01', monthEnd(ant)], tri: [nextK(cur, -2) + '-01', monthEnd(cur)], ano: [cur.slice(0, 4) + '-01-01', cur.slice(0, 4) + '-12-31'] }[k] || ['', ''];
}
const perKey = (de, ate) => !de && !ate ? '' : ['mes', 'mesant', 'tri', 'ano'].find(k => perRange(k).join() === [de, ate].join()) || 'custom';
/* Lista com os filtros da tela; `troca` substitui alguns deles sem mexer na tela (ex.: o período da exportação) */
function txFiltered(troca) {
  const u = { ...UI.tx, ...troca }, q = norm(u.q), vq = valorBusca(u.q), tg = txTags(u);
  const L = T.filter(t => (!q || norm(`${t.desc} ${t.obs || ''} ${catOf(t.cat).nome} ${t.ext || ''}`).includes(q) || bateValor(t.v, vq)) && (!tg.length || (u.tagm === 'todas' ? tg.every(g => (t.tags || []).includes(g)) : tg.some(g => (t.tags || []).includes(g)))) && (!u.de || t.d >= u.de) && (!u.ate || t.d <= u.ate) && (!u.conta || t.conta === u.conta) && (!u.cartao || t.cartao === u.cartao) && (!u.cat || t.cat === u.cat) && (!u.tipo || t.tipo === u.tipo) && (!u.mov || (ACTIVE(t) && isMov(t) && (u.mov === 'ent' ? t.v > 0 : t.v < 0))) && (!u.st || t.st === u.st) && (!u.og || t.og === u.og));
  const key = { d: t => t.d + t.id.padStart(8, '0'), desc: t => norm(t.desc), v: t => tv(t), cat: t => catOf(t.cat).nome }[u.sort];
  return L.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * u.dir; });
}
function concItems() {
  return T.filter(t => t.og === 'importacao' && t.st === 'pendente').map(i => {
    const cands = T.filter(t => t !== i && (i.conta ? t.conta === i.conta : t.cartao === i.cartao) && !t.ext && ACTIVE(t) && t.st !== 'conciliado' && Math.abs(t.v - i.v) < 0.005 && Math.abs(dDiff(t.d, i.d)) <= 3 && !(i.rej || []).includes(t.id))
      .map(t => ({ t, sc: 0.5 + (t.d === i.d ? 0.3 : 0.15) + 0.2 * sim(t.desc, i.desc) })).sort((a, b) => b.sc - a.sc);
    return { i, cands };
  });
}
function vTx() {
  const u = UI.tx, conc = concItems();
  const head = `<div class="ph"><div><h1>Transações e extratos</h1><p>Lançamentos manuais, importados e gerados pelo sistema, em um só lugar.</p></div><div class="row"><button class="btn pri" data-act="newTx">${ic('plus', 18)} Nova transação</button><button class="btn" data-act="newTrf">${ic('swap', 18)} Transferir</button><button class="btn" data-act="newImp">${ic('up', 18)} Importar extrato</button><button class="btn" data-act="txExport">${ic('down', 18)} Exportar</button></div></div>
  ${tabs('txTab', u.tab, [['lanc', 'Lançamentos'], ['conc', 'Conciliação', conc.length], ['imp', 'Importações', IMPORTS.length]])}`;
  if (u.tab === 'conc') return head + vConc(conc);
  if (u.tab === 'imp') return head + vImports();
  const L = txFiltered(), act = L.filter(ACTIVE), R = sum(act.filter(t => t.tipo === 'receita'), tv), D = -sum(act.filter(isDesp), tv), mv = act.filter(isMov), E = sum(mv.filter(t => t.v > 0), tv), S = -sum(mv.filter(t => t.v < 0), tv);
  const opt = (name, opts, label, todos = 'Todos') => `<label>${label}<select data-chg="txF" id="txf-${name}" name="${name}"><option value="">${todos}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${u[name] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const th = (k, l, cls = '') => `<th class="${cls}"><button data-act="txSort" data-k="${k}">${l}${u.sort === k ? (u.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
  const per = u.perC ? 'custom' : perKey(u.de, u.ate), sel = txTags(u), tags = [...new Set([...allTags(), ...sel])], chips = txChips(u), nAdv = ['tipo', 'mov', 'st', 'og'].filter(k => u[k]).length + sel.length;
  const vis = L.slice(0, u.lim), allSel = vis.length && vis.every(t => u.sel.has(t.id));
  return head + `<div class="filters">
    <label class="fq">Buscar<input type="search" id="txq" data-inp="txQ" value="${esc(u.q)}" placeholder="Nome ou valor, ex.: 45,90"></label>
    <label>Período<select data-chg="txPer" id="txf-per">${TXPER.map(([v, l]) => `<option value="${v}" ${per === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${per === 'custom' ? `<label class="fd">De<input type="date" id="txf-de" name="de" data-chg="txF" value="${u.de}"></label><label class="fd">Até<input type="date" id="txf-ate" name="ate" data-chg="txF" value="${u.ate}"></label>` : ''}
    ${opt('cat', catOpts(), 'Categoria', 'Todas')}
    <label>Conta ou cartão<select data-chg="txOrg" id="txf-org"><option value="">Todos</option>${ACCOUNTS.length ? `<optgroup label="Contas">${accOpts(true).map(([v, l]) => `<option value="a:${esc(v)}" ${u.conta === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</optgroup>` : ''}${CARDS.length ? `<optgroup label="Cartões">${CARDS.map(c => `<option value="k:${esc(c.id)}" ${u.cartao === c.id && !u.conta ? 'selected' : ''}>${esc(c.nome + digs(c))}</option>`).join('')}</optgroup>` : ''}</select></label>
    <button class="btn" id="txadv" data-act="txAdv" aria-expanded="${!!u.adv}" aria-controls="txadvp">${ic('cfg', 18)} Filtros avançados${nAdv ? ` <span class="cnt" aria-label="${nAdv} ativos">${nAdv}</span>` : ''}</button></div>
  ${u.adv ? `<div class="filters fadv" id="txadvp" role="group" aria-label="Filtros avançados">
    ${opt('tipo', Object.entries(TIPOS), 'Tipo')}${opt('mov', [['ent', 'Entradas'], ['sai', 'Saídas']], 'Movimento nas contas')}${opt('st', STX.map(s => [s, s]), 'Status')}${opt('og', Object.entries(ORIG), 'Origem', 'Todas')}
    <div class="ftags" role="group" aria-label="Tags"><span class="l">Tags</span>${tags.length ? `<div class="chips">${tags.map((g, i) => `<button type="button" class="chipb" id="txtag-${i}" data-act="txTag" data-g="${esc(g)}" aria-pressed="${sel.includes(g)}">${esc(g)}</button>`).join('')}</div>${sel.length > 1 ? seg('txTagM', u.tagm || 'qualquer', [['qualquer', 'Qualquer uma'], ['todas', 'Todas']]) : ''}` : '<span class="note">Nenhum lançamento tem tag ainda. Uma regra de categoria pode pôr tags sozinha.</span>'}</div></div>` : ''}
  ${chips.length ? `<div class="chips fchips" role="group" aria-label="Filtros ativos">${chips.map(([k, l]) => `<button type="button" class="chipb on" data-act="txDrop" data-k="${esc(k)}" aria-label="Remover filtro: ${esc(l)}">${esc(l)} ${ic('x', 13)}</button>`).join('')}<button class="btn link sm" data-act="txClear">Limpar filtros</button></div>` : ''}
  <p class="note" style="margin:0 0 10px">${L.length} lançamentos · nas contas: entradas ${mb(E)}, saídas ${mb(S)} · por categoria: receitas ${mb(R)}, despesas ${mb(D)} (só confirmados e conciliados; receitas e despesas não contam transferências, aportes e pagamentos de fatura)</p>
  ${L.length ? `<div class="tbl"><table class="stack"><thead><tr><th><input type="checkbox" data-chg="txAll" aria-label="Selecionar todos os visíveis" ${allSel ? 'checked' : ''}></th>${th('d', 'Data')}${th('desc', 'Descrição')}${th('cat', 'Categoria')}<th>Conta ou cartão</th><th>Tipo</th><th>Status</th>${th('v', 'Valor', 'n')}</tr></thead><tbody>
  ${vis.map(t => `<tr class="click ${u.sel.has(t.id) ? 'sel' : ''} ${t.st === 'cancelado' ? 'canc' : ''}" data-act="txOpen" data-id="${t.id}"><td><input type="checkbox" data-chg="txSel" data-id="${t.id}" aria-label="Selecionar ${esc(t.desc)}" ${u.sel.has(t.id) ? 'checked' : ''}></td><td>${fd(t.d)}</td>
    <td><span class="ds">${esc(t.desc)}</span>${(t.tags || []).map(g => ` <span class="pill">${esc(g)}</span>`).join('')}${foraGraf().has(t.id) ? ' <span class="pill">fora dos gráficos</span>' : ''}<span class="sub">${ORIG[t.og]}${t.parc ? ' · parcela ' + t.parc : ''}${t.tid ? ' · ' + t.tid : ''}${t.ext ? ' · ' + esc(t.ext) : ''}</span></td><td>${sw(catOf(t.cat).c)}${esc(catOf(t.cat).nome)}${t.sub ? `<span class="sub">${esc(t.sub)}</span>` : ''}</td>
    <td>${esc(srcName(t))}</td><td>${TIPOS[t.tipo]}</td><td>${badge(t.st)}</td><td class="n ${t.v > 0 ? 'up' : ''}"><b>${money(t.v, t.m)}</b></td></tr>`).join('')}</tbody></table></div>
  ${L.length > u.lim ? `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn" data-act="txMore">Mostrar mais (${L.length - u.lim} restantes)</button></div>` : ''}` : empty('Nenhum lançamento encontrado', 'Ajuste a busca ou os filtros.')}
  ${u.sel.size ? `<div class="batch"><b>${u.sel.size} selecionados</b><select id="bcat" aria-label="Nova categoria">${catOpts().map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select><button class="btn sm" data-act="batchCat">Aplicar categoria</button><button class="btn sm" data-act="batchConf">Confirmar</button><button class="btn sm danger" data-act="batchCanc">Cancelar lançamentos</button><button class="btn sm" data-act="batchClear">Limpar seleção</button></div>` : ''}`;
}
ACT.txTab = d => { UI.tx.tab = d.v; render(); };
/* Filtros ativos, um por etiqueta: [chave para remover, texto] */
function txChips(u) {
  const c = [];
  if (u.q) c.push(['q', `${valorBusca(u.q) ? 'nome ou valor' : 'busca'} “${u.q}”`]);
  if (u.de || u.ate) c.push(['per', { mes: 'este mês', mesant: 'mês anterior', tri: 'últimos 3 meses', ano: 'este ano' }[perKey(u.de, u.ate)] || (u.de && u.ate ? `${fd(u.de)} a ${fd(u.ate)}` : u.de ? `a partir de ${fd(u.de)}` : `até ${fd(u.ate)}`)]);
  if (u.conta) c.push(['conta', 'conta ' + (accOf(u.conta)?.nome || '')]);
  if (u.cartao) c.push(['cartao', 'cartão ' + (cardOf(u.cartao)?.nome || '')]);
  if (u.cat) c.push(['cat', 'categoria ' + catOf(u.cat).nome]);
  if (u.tipo) c.push(['tipo', 'tipo ' + TIPOS[u.tipo]]);
  if (u.mov) c.push(['mov', u.mov === 'ent' ? 'entradas nas contas' : 'saídas das contas']);
  if (u.st) c.push(['st', 'status ' + u.st]);
  if (u.og) c.push(['og', 'origem ' + ORIG[u.og]]);
  const tg = txTags(u); tg.forEach(g => c.push(['tag:' + g, 'tag ' + g + (tg.length > 1 && u.tagm === 'todas' ? ' (todas)' : '')]));
  return c;
}
const txSet = (o, foco) => { Object.assign(UI.tx, o, { lim: 60 }); foco ? keepFocus(foco, render) : render(); };
ACT.txF = (d, el) => { if (el.type === 'date' && el.value && el.value < '1900') return; txSet({ [el.name]: el.value }, el.id); };
ACT.txPer = (d, el) => { if (el.value === 'custom') { txSet({ perC: true }, el.id); return; } const [de, ate] = perRange(el.value); txSet({ de, ate, perC: false }, el.id); };
ACT.txOrg = (d, el) => { const [k, ...id] = el.value.split(':'), v = id.join(':'); txSet({ conta: k === 'a' ? v : '', cartao: k === 'k' ? v : '' }, el.id); };
ACT.txAdv = () => txSet({ adv: !UI.tx.adv }, 'txadv');
ACT.txTag = (d, el) => { const L = txTags(UI.tx), i = L.indexOf(d.g); i < 0 ? L.push(d.g) : L.splice(i, 1); txSet({ tag: L.join('\n'), tagm: L.length > 1 ? UI.tx.tagm : '' }, el.id); };
ACT.txTagM = d => txSet({ tagm: d.v === 'todas' ? 'todas' : '' });
ACT.txDrop = d => { if (d.k === 'per') txSet({ de: '', ate: '', perC: false }, 'txf-per'); else if (d.k.startsWith('tag:')) { const L = txTags(UI.tx).filter(g => g !== d.k.slice(4)); txSet({ tag: L.join('\n'), tagm: L.length > 1 ? UI.tx.tagm : '' }, 'txq'); } else txSet({ [d.k]: '' }, 'txq'); };
ACT.txQ = (d, el) => { UI.tx.q = el.value; UI.tx.lim = 60; keepFocus('txq', render); };
ACT.txClear = () => txSet({ ...TXF0, perC: false }, 'txq');
ACT.txSort = d => { const u = UI.tx; if (u.sort === d.k) u.dir *= -1; else { u.sort = d.k; u.dir = d.k === 'desc' || d.k === 'cat' ? 1 : -1; } render(); };
ACT.txMore = () => { UI.tx.lim += 60; render(); };
ACT.txSel = (d, el) => { el.checked ? UI.tx.sel.add(d.id) : UI.tx.sel.delete(d.id); render(); };
ACT.txAll = (d, el) => { const vis = txFiltered().slice(0, UI.tx.lim); vis.forEach(t => el.checked ? UI.tx.sel.add(t.id) : UI.tx.sel.delete(t.id)); render(); };
ACT.batchClear = () => { UI.tx.sel.clear(); render(); };
ACT.batchCat = () => { const c = $('#bcat').value; let n = 0; for (const id of UI.tx.sel) { const t = T.find(x => x.id === id); if (t.cat !== c) { t.hist.push({ d: HOJE, h: hora(), a: `Categoria: ${catOf(t.cat).nome} → ${catOf(c).nome}`, u: 'Você' }); t.cat = c; t.sub = ''; t.catManual = true; n++; } } log('Edição em lote', `${n} lançamentos reclassificados para ${catOf(c).nome}`);
  const sel = T.filter(t => UI.tx.sel.has(t.id)); UI.tx.sel.clear(); if (!(n && offerRule(sel, c))) toast(`${n} lançamentos reclassificados.`); commit(); };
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
    return `<h3 style="font:600 26px/1.15 var(--fd);letter-spacing:-.025em;margin:0 0 6px">${esc(t.desc)}</h3><div class="big ${t.v > 0 ? 'up' : ''}" style="font-size:38px">${money(t.v, t.m)}</div>
    ${t.m !== SETTINGS.base ? `<p class="note">${mb(tv(t))} em ${SETTINGS.base}, cotação ${num(FX[t.m] / FX[SETTINGS.base], 4)} (${esc(FXINFO.fonte)}, ${fd(FXINFO.data)}). O valor original é preservado.</p>` : ''}
    <div class="row" style="margin:10px 0 16px">${badge(t.st)} <span class="bd mut">${TIPOS[t.tipo]}</span> <span class="bd mut">${ORIG[t.og]}</span></div>
    ${rule ? `<div class="callout" style="margin-bottom:16px">${esc(rule)}</div>` : ''}
    <div class="row" style="margin-bottom:18px">${t.st !== 'cancelado' ? `<button class="btn sm" data-act="txEdit" data-id="${t.id}">Editar</button><button class="btn sm" data-act="ruleFromTx" data-id="${t.id}">Criar regra</button>` : ''}${(t.st === 'pendente' || t.st === 'previsto') && t.d <= HOJE ? `<button class="btn sm pri" data-act="txConf" data-id="${t.id}">Confirmar</button>` : ''}
      ${t.tipo === 'despesa' && c && !t.estornado && ACTIVE(t) && !t.parc ? `<button class="btn sm" data-act="estorno" data-id="${t.id}">Estornar compra</button>` : ''}${t.st === 'conciliado' && mesc ? `<button class="btn sm" data-act="unconc" data-id="${t.id}">Desfazer conciliação</button>` : ''}
      ${t.st !== 'cancelado' ? `<button class="btn sm danger" data-act="txCanc" data-id="${t.id}">${t.tid && OWN.includes(t.tipo) ? 'Estornar transferência' : 'Cancelar'}</button>` : ''}</div>
    <dl class="kv"><dt>Data efetiva</dt><dd>${fd(t.d)}</dd><dt>Competência</dt><dd>${fd(t.dc || t.d)}</dd><dt>Conta</dt><dd>${t.conta ? esc(accOf(t.conta).nome) : '—'}</dd><dt>Cartão</dt><dd>${c ? `${esc(c.nome)}${digs(c)}${c.mod === 'credito' && t.tipo !== 'pagamento_fatura' ? ` · fatura de ${fmesL(invKey(c, t.d))}` : ''}` : '—'}</dd>
    <dt>Categoria</dt><dd>${sw(catOf(t.cat).c)}${esc(catOf(t.cat).nome)}${t.sub ? ' › ' + esc(t.sub) : ''}${t.catManual ? ' <span class="note">(escolhida por você)</span>' : ''}</dd>${(t.tags || []).length ? `<dt>Tags</dt><dd>${t.tags.map(g => `<span class="pill">${esc(g)}</span>`).join(' ')}</dd>` : ''}${t.regra ? `<dt>Regra</dt><dd>${esc(RULES.find(r => r.id === t.regra) ? ruleName(RULES.find(r => r.id === t.regra)) : 'regra excluída')}</dd>` : ''}${foraGraf().has(t.id) ? `<dt>Gráficos</dt><dd>fora dos gráficos pela regra ${esc(ruleName(foraGraf().get(t.id)))}</dd>` : ''}${t.parc ? `<dt>Parcela</dt><dd>${t.parc}</dd>` : ''}<dt>Identificador externo</dt><dd>${esc(t.ext || '—')}</dd>${t.arq ? `<dt>Arquivo de origem</dt><dd>${esc(t.arq)}${t.pos != null ? ` · registro ${t.pos}` : ''}</dd>` : ''}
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
  if (isNew && !c0 && !CARDS.some(c => c.st === 'ativo') && needAcc(1, 'registrar uma transação')) return;
  const subs = [...new Set(CATS.flatMap(c => c.subs))];
  modal({ title: pre.titulo || (isNew ? (c0 ? 'Nova compra — ' + c0.nome : 'Nova transação') : 'Editar transação'), body: `<div class="fields">${F('Descrição', 'desc', { val: t?.desc ?? pre.desc, req: true, full: true })}
    ${F('Tipo', 'tipo', { val: t?.tipo || pre.tipo || 'despesa', opts: Object.entries(TIPOS).filter(([k]) => !isNew || ['receita', 'despesa', 'resgate', 'venda_ativo', 'compra_ativo', 'ajuste'].includes(k)) })}
    ${F('Valor', 'v', { type: 'number', val: t ? Math.abs(t.v) : pre.v || '', req: true, attrs: 'min="0"', hint: 'Informe sem sinal; o tipo define se é entrada ou saída.' })}${F('Moeda', 'm', { val: t?.m || 'BRL', opts: ['BRL', 'USD', 'EUR'] })}
    ${F('Data efetiva', 'd', { type: 'date', val: t?.d || pre.d || HOJE, req: true })}${F('Data de competência', 'dc', { type: 'date', val: t?.dc || '', hint: 'Só se for diferente da efetiva.' })}
    ${F('Conta', 'conta', { val: t ? (t.conta || '') : c0 ? (c0.mod === 'debito' ? c0.liq : '') : defConta(), opts: accOpts(false, true) })}${F('Cartão', 'cartao', { val: t?.cartao || pre.cartao || '', opts: cardOpts() })}
    ${F('Categoria', 'cat', { val: t?.cat || pre.cat || 'semcat', opts: catOpts() })}<label class="f" for="f-sub">Subcategoria<input id="f-sub" name="sub" list="subl" value="${esc(t?.sub || '')}"><datalist id="subl">${subs.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
    ${isNew ? F('Parcelas (crédito)', 'parc', { type: 'number', val: 1, attrs: 'min="1" max="24" step="1"' }) : ''}${F('Status', 'st', { val: t?.st || 'confirmado', opts: STX.filter(s => s !== 'cancelado').map(s => [s, s]) })}
    ${F('Observação', 'obs', { val: t?.obs ?? pre.obs, type: 'textarea', full: true })}</div>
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
        Object.assign(t, base, { v: r2(sign * val) }); if (ch.length) { t.hist.push({ d: HOJE, h: hora(), a: 'Editado: ' + ch.join(', '), u: 'Você' }); log('Edição', `Transação "${t.desc}" — ${ch.join(', ')}`); }
        if (ch.includes('cat') || ch.includes('sub')) { t.catManual = true; if (offerRule(t, t.cat, t.sub)) return; } toast('Transação atualizada.'); return;
      }
      const dup = T.find(x => x.st !== 'cancelado' && Math.abs(x.v - sign * val) < 0.005 && x.d === v.d && ((v.conta && x.conta === v.conta) || (v.cartao && x.cartao === v.cartao)));
      if (dup && !v.distinto) { $('#distbox', dl).hidden = false; return `Já existe "${dup.desc}" com o mesmo valor, data e conta/cartão. Marque a confirmação abaixo se for outro lançamento.`; }
      const n = Math.max(1, Math.min(24, Math.round(nval(v.parc) || 1))), h = () => [{ d: HOJE, h: hora(), a: 'Lançamento criado', u: 'Você' }];
      if (n > 1) {
        if (!card || card.mod !== 'credito') return 'Parcelamento só se aplica a compras no cartão de crédito.';
        const pai = 'P-' + Date.now() % 100000, pv = r2(val / n);
        for (let i = 0; i < n; i++) { const d = addM(v.d, i), pval = i === n - 1 ? r2(val - pv * (n - 1)) : pv; addT({ ...base, d, dc: v.d, v: -pval, parc: `${i + 1}/${n}`, pai, st: i === 0 ? v.st : d <= HOJE ? 'confirmado' : 'previsto', obs: `Compra de ${money(val, v.m)} em ${n} parcelas` + (base.obs ? ' · ' + base.obs : ''), hist: h() }); }
        log('Compra parcelada', `${base.desc} — ${money(val, v.m)} em ${n}x`); toast(`Compra registrada em ${n} parcelas.`);
        if (pre.onSave) pre.onSave(T.find(x => x.pai === pai));
      } else { const nt = addT({ ...base, v: r2(sign * val), hist: h() }); log('Criação', `Transação "${base.desc}" — ${money(sign * val, v.m)}`); toast('Transação registrada.'); if (pre.onSave) pre.onSave(nt); }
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
      <div><span class="note">Extrato importado · ${esc(i.ext)}</span><div style="font-weight:600;margin-top:2px">${esc(i.desc)}</div><div>${fd(i.d)} · ${esc(srcName(i))} · <b>${money(i.v, i.m)}</b></div></div>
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
  concItems().forEach(({ i, cands }) => rows.push([cands.length ? 'pendente' : 'divergente', i.d, i.desc, srcName(i), i.v, i.ext]));
  copyText(toCSV(rows), 'Relatório de conciliação copiado em CSV.');
};

/* Importações e reprocessamento */
function vImports() {
  return `<p class="note" style="margin-top:0">Cada importação registra o arquivo de origem, a data e o resultado. Reprocessar um arquivo é seguro: lançamentos já importados são reconhecidos pelo identificador e não são duplicados. Se uma importação saiu errada, use <b>Desfazer</b>: o app mostra antes o que será removido e o que volta a ser como era.</p>
  <div class="tbl"><table class="stack"><thead><tr><th>Arquivo</th><th>Conta</th><th>Data</th><th class="n">Lidos</th><th class="n">Novos</th><th class="n">Duplicados</th><th class="n">Inválidos</th><th>Resultado</th><th></th></tr></thead><tbody>
  ${IMPORTS.map(m => `<tr><td><b>${esc(m.arq)}</b></td><td>${esc(alvoNome(m.conta))}</td><td>${fd(m.d)} ${m.h}</td><td class="n">${m.lidos}</td><td class="n">${m.novos}</td><td class="n">${m.dup}</td><td class="n">${m.inv}</td><td>${esc(m.res)}</td><td><span style="display:inline-flex;gap:6px"><button class="btn sm" data-act="reproc" data-id="${m.id}">Reprocessar</button>${m.desfazer ? `<button class="btn sm" data-act="undoImp" data-id="${m.id}">Desfazer</button>` : ''}</span></td></tr>`).join('')}</tbody></table></div>`;
}
const alvoNome = id => accOf(id)?.nome || (cardOf(id) ? `${cardOf(id).nome}${digs(cardOf(id))}` : '—');
ACT.reproc = d => {
  const m = IMPORTS.find(x => x.id === d.id), ex = T.filter(t => t.arq === m.arq).length;
  if (m.file) { ACT.newImp({ conta: m.conta, pre: { file: m.file, nome: m.arq } }); return; }
  IMPORTS.unshift({ id: 'im' + Date.now(), arq: m.arq, conta: m.conta, d: HOJE, h: hora(), lidos: m.lidos, novos: 0, dup: m.lidos - m.inv, rev: 0, inv: m.inv, res: 'Reprocessamento — nenhum lançamento novo' });
  log('Reprocessamento', `${m.arq}: 0 novos, ${m.lidos - m.inv} já existentes`); toast(`Reprocessado: ${m.lidos - m.inv} registros já existiam${ex ? ` (${ex} vinculados a este arquivo)` : ''}. Nada foi duplicado.`); commit();
};

/* Desfazer uma importação: o backend guardou como cada registro estava antes dela.
   O que ela criou é removido (a menos que algo lançado depois dependa disso); o que ela alterou
   (lançamentos conciliados, cartões, aplicações) volta ao estado anterior, mantendo edições feitas depois. */
ACT.undoImp = async d => {
  const m = IMPORTS.find(x => x.id === d.id);
  if (!m) return;
  let p;
  try { await flush(); p = await undoPreview(m.id); }
  catch (e) { modal({ title: 'Não é possível desfazer', body: `<p style="margin-top:0">${esc(e.message)}</p>`, cancel: 'Fechar' }); return; }
  const frase = lst => lst.map(r => `${r.n} ${r.nome}`).join(', ');
  const itens = (lst, fn) => `<ul class="note" style="margin:6px 0 0;padding-left:18px">${lst.slice(0, 50).map(x => `<li>${fn(x)}</li>`).join('')}${lst.length > 50 ? `<li>e mais ${lst.length - 50}</li>` : ''}</ul>`;
  const nomeKind = k => ({ transactions: 'Lançamento', accounts: 'Conta', cards: 'Cartão', categories: 'Categoria', series: 'Recorrência', assets: 'Aplicação', inv_movs: 'Movimentação', docs: 'Documento', imports: 'Importação', settings: 'Preferências' })[k] || k;
  const sec = (titulo, lst, resumo, fn) => lst.length ? `<details class="gap"${lst.length <= 8 ? ' open' : ''}><summary><b>${titulo}</b>: ${esc(resumo)}</summary>${itens(lst, fn)}</details>` : '';
  const editados = p.editados_depois;
  const body = `<p style="margin-top:0">Desfazer a importação de <b>${esc(m.arq)}</b> (${fd(m.d)} ${esc(m.h || '')}) deixa seus dados como estavam antes dela.</p>
    ${sec('Será removido', p.remover, frase(p.resumo.remover), x => `${nomeKind(x.kind)} · ${esc(x.label)}${x.editado ? ' <span class="bd warn">editado depois</span>' : ''}`)}
    ${sec('Volta ao estado anterior', p.restaurar, frase(p.resumo.restaurar), x => `${nomeKind(x.kind)} · ${esc(x.label)}${x.campos_mantidos.length ? ` <span class="bd warn">sua edição em ${esc(x.campos_mantidos.join(', '))} fica</span>` : ''}`)}
    ${sec('Fica como está', p.manter, frase(p.resumo.manter), x => `${nomeKind(x.kind)} · ${esc(x.label)} <span class="note">(${esc(x.motivo)})</span>`)}
    ${editados ? `<div class="callout warn gap">${editados === 1 ? '1 registro foi alterado' : `${editados} registros foram alterados`} depois da importação. Lançamentos editados que a importação criou também saem; nos que já existiam, só o que a importação mudou é desfeito.</div>` : ''}
    ${!p.remover.length && !p.restaurar.length ? '<p class="note">Nada para desfazer: o que essa importação gravou já foi alterado ou excluído.</p>' : ''}
    <p class="note gap">A ação fica registrada no histórico de atividades. Para trazer o extrato de volta, é só importar o arquivo de novo.</p>`;
  const dl = modal({ title: 'Desfazer importação', wide: true, body, okLabel: 'Desfazer importação', danger: true, ok: () => {
    const b = dl.querySelector('footer .pri'); b.disabled = true; b.textContent = 'Desfazendo…';
    undoImport(m.id).then(async r => {
      dl.close(); await reload();
      const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
      toast(`Importação desfeita: ${pl(r.lancamentos_removidos, 'lançamento removido', 'lançamentos removidos')}${r.restaurados ? `, ${pl(r.restaurados, 'registro restaurado', 'registros restaurados')}` : ''}${r.mantidos ? `, ${pl(r.mantidos, 'mantido por estar em uso', 'mantidos por estarem em uso')}` : ''}.`);
    }).catch(e => { b.disabled = false; b.textContent = 'Desfazer importação'; const pe = dl.querySelector('.ferr'); pe.textContent = e.message; pe.hidden = false; });
    return true;
  } });
};

/* Assistente de importação de extrato.
   O backend lê o arquivo, classifica cada lançamento (transferência entre contas suas, pagamento de fatura,
   estorno, reembolso, parcela, assinatura, aplicação, resgate…) e sugere as configurações que faltam
   (conta, cartões, recorrências, aplicações). O site mostra a prévia; nada é gravado antes da confirmação. */
const alvoOpts = () => [...accOpts().map(([v, l]) => [v, 'Conta · ' + l]), ...CARDS.filter(c => c.mod === 'credito' && c.st !== 'inativo').map(c => ['c:' + c.id, `Cartão de crédito · ${c.nome}${digs(c)}`])];
const IMP_OK = ['ofx', 'qfx', 'csv', 'txt'];
const IMP_TIPOS = ['despesa', 'receita', 'estorno', 'transferencia', 'pagamento_fatura', 'aporte', 'resgate'];
ACT.newImp = d => {
  const pre0 = d.conta ? (cardOf(d.conta) ? 'c:' + d.conta : d.conta) : '';
  const S = { step: 1, alvo: pre0, file: null, opts: { recusadas: [], ajustes: {} }, res: null, edits: {}, busy: false, seq: 0 };
  const sample = accOf(SAMPLE_CSV.conta) && SETTINGS.demoShift != null;
  let dl;
  const R = () => S.res, rows = () => R().linhas || [], props = () => R().propostas || [];
  const ed = (r, k) => (S.edits[r.pos] || {})[k] ?? r[k];
  const entName = id => accOf(id)?.nome || cardOf(id)?.nome || props().find(p => p.id.endsWith(':' + id))?.nome || '—';
  const accChoices = () => [['', '—'], ...ACCOUNTS.filter(a => a.st === 'ativa').map(a => [a.id, a.nome]), ...props().filter(p => p.tipo === 'conta' && p.marcado).map(p => [p.id.slice(6), (p.nome || p.titulo) + ' (nova)'])];

  const step1 = () => `<div class="fields">${F('Importar para', 'alvo', { val: S.alvo, opts: [['', 'Identificar pelo arquivo (recomendado)'], ...alvoOpts(), ['nova', 'Uma conta nova']], full: true, hint: 'O app reconhece o banco, a conta ou o cartão pelo próprio arquivo e cria o que faltar.' })}
      <label class="f full" for="f-file">Arquivo do extrato ou da fatura<input id="f-file" name="file" type="file" accept=".ofx,.qfx,.csv,.txt"></label></div>
    <p class="note">OFX/QFX e CSV de qualquer banco, inclusive arquivos com várias contas e cartões (como a exportação do "Minhas Finanças" do BB). O app acha sozinho as colunas de data, descrição e valor; só pede ajuda quando o arquivo é ambíguo. Até 10 MB.</p>
    <div class="callout">Ao importar, o app identifica transferências entre contas suas, pagamentos de fatura, estornos e reembolsos, parcelas, Pix agendados e contas recorrentes, assinaturas e aplicações, e sugere as configurações para você confirmar de uma vez.</div>
    ${sample ? `<div class="drop gap"><span>Não tem um arquivo à mão?</span><button type="button" class="btn" id="usesample">Usar extrato de exemplo (${SAMPLE_CSV.arquivo})</button></div>` : ''}`;

  const step2 = () => {
    const r = R();
    if (r.mapeado) return `<p style="margin-top:0">Não foi possível identificar de qual conta ou cartão é <b>${esc(S.file.nome)}</b>. Escolha o destino.</p><div class="fields">${F('Importar para', 'alvo2', { val: S.opts.alvo || 'nova', opts: [...alvoOpts(), ['nova', 'Uma conta nova']], full: true })}</div>`;
    const m = S.opts.map || r.sugestao_map || { d: 0, desc: 1, v: 2, ext: -1 };
    const sel = (k, l, none) => `<label class="f" for="map-${k}">${l}<select id="map-${k}" name="map_${k}">${none ? '<option value="-1">Nenhuma</option>' : ''}${r.cab.map((c, i) => `<option value="${i}" ${+m[k] === i ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
    return `<p style="margin-top:0">Confira as colunas de <b>${esc(S.file.nome)}</b> (${r.total} linhas): o app não teve certeza de tudo.</p>
      ${(r.avisos || []).length ? `<ul class="note" style="margin:0 0 10px;padding-left:18px">${r.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
      <div class="mapping">${sel('d', 'Data *')}${sel('desc', 'Descrição *')}${sel('v', 'Valor *')}${sel('ext', 'Identificador (opcional)', true)}</div>
      <label class="ck gap"><input type="checkbox" name="inverter" ${S.opts.map?.inverter ? 'checked' : ''}> Valores positivos são gastos (comum em faturas de cartão)</label>
      <div class="fields gap">${F('Importar para', 'alvo2', { val: S.opts.alvo || 'nova', opts: [...alvoOpts(), ['nova', 'Uma conta nova']], full: true })}</div>
      <h3 class="gap2">Primeiras linhas</h3><div class="tbl"><table><thead><tr>${r.cab.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${r.amostra.slice(0, 4).map(l => `<tr>${l.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  };

  const campo = (p, c) => {
    const nm = `aj__${p.id}__${c.k}`, dis = p.marcado ? '' : 'disabled';
    if (c.tipo === 'conta') return `<label class="f" style="min-width:150px">${esc(c.label)}<select name="${esc(nm)}" data-aj="1" ${dis}>${accChoices().map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(c.valor ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    return `<label class="f" style="min-width:${c.tipo === 'number' ? 110 : 160}px;max-width:220px">${esc(c.label)}<input name="${esc(nm)}" data-aj="1" ${c.tipo === 'number' ? 'inputmode="decimal"' : ''} value="${esc(c.valor ?? '')}" ${dis} style="min-height:36px;font-size:14px"></label>`;
  };
  const propList = () => {
    const P = props(); if (!P.length) return '';
    return `<section class="gap"><h3 style="margin:0 0 6px">Configurações automáticas <span class="note">(${P.filter(p => p.marcado).length} de ${P.length} marcadas)</span></h3>
      <div class="list">${P.map(p => `<div class="li" style="display:block"><label class="ck" style="margin:0"><input type="checkbox" data-prop="${esc(p.id)}" ${p.marcado ? 'checked' : ''} ${p.fixo ? 'disabled' : ''}> <b>${esc(p.titulo)}</b>${p.fixo ? ' <span class="pill">obrigatório</span>' : ''}</label>
        <div class="s" style="margin:2px 0 0 28px">${esc(p.detalhe)}</div>${p.campos.length ? `<div class="row" style="margin:6px 0 0 28px;gap:8px;align-items:flex-end">${p.campos.map(c => campo(p, c)).join('')}</div>` : ''}</div>`).join('')}</div></section>`;
  };
  const tipoSel = r => `<select name="tipo_${r.pos}" style="min-height:34px;font-size:13px">${IMP_TIPOS.filter(t => t !== 'pagamento_fatura' || r.tipo === 'pagamento_fatura').map(t => `<option value="${t}" ${ed(r, 'tipo') === t ? 'selected' : ''}>${TIPOS[t]}</option>`).join('')}</select>`;
  const catSel = r => `<select name="cat_${r.pos}" style="min-height:34px;font-size:13px">${[...catOpts(), ...(props().some(p => p.id === 'categoria:assinaturas' && p.marcado) && !catOf('assinaturas').id ? [['assinaturas', 'Assinaturas e apps (nova)']] : [])].map(([v, l]) => `<option value="${v}" ${ed(r, 'cat') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const acaoSel = r => { const o = r.provavel ? [['ignorar', 'Ignorar (já existe)'], ['criar', 'São distintos: importar']] : r.situacao === 'revisar' || r.situacao === 'previsto' ? [['conciliar', r.situacao === 'previsto' ? 'Confirmar a parcela prevista' : 'Conciliar com o existente'], ['criar', 'São distintos: importar'], ['ignorar', 'Ignorar']] : r.situacao === 'novo' ? [['criar', 'Importar'], ['ignorar', 'Ignorar']] : null;
    return o ? `<select name="acao_${r.pos}" style="min-height:34px;font-size:13px;margin-top:4px">${o.map(([v, l]) => `<option value="${v}" ${ed(r, 'acao') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''; };

  const sugTxt = a => a.ignorar ? 'ignorar' : [a.cat && catOf(a.cat).nome + (a.sub ? ' › ' + a.sub : ''), a.desc && `nome “${a.desc}”`, a.tag && 'tag ' + a.tag].filter(Boolean).join(', ');
  const sugBox = x => !x.sugestao ? '' : ed(x, 'aceitar') ? `<span class="sub">Sugestão da regra ${esc(x.sugestao.nome)} aceita</span>` : `<div class="sugr">Regra ${esc(x.sugestao.nome)} sugere: ${esc(sugTxt(x.sugestao.acoes))} <button type="button" class="btn sm" data-sug="${x.pos}">Aceitar</button></div>`;
  const step3 = () => {
    const r = R(), s = r.resumo, L = rows(), cnt = k => L.filter(x => x.situacao === k).length, per = s.periodo || [];
    const alvo = r.alvo ? entName(r.alvo.id) : '—', parties = r.titular && (r.titular.candidatos || []).length, multi = (r.alvos || []).length > 1;
    const origens = multi ? r.alvos.map(a => `${a.tipo === 'cartao' ? 'Cartão' : 'Conta'} <b>${esc(entName(a.id))}</b>${a.novo ? ' (nova)' : ''}: ${a.linhas}`).join(' · ') : '';
    return `<div class="kpis" style="grid-template-columns:repeat(auto-fill,minmax(120px,1fr))"><div class="kpi"><span class="l">Registros</span><span class="v">${s.lidos}</span></div><div class="kpi"><span class="l">Novos</span><span class="v up">${cnt('novo')}</span></div><div class="kpi"><span class="l">Duplicados</span><span class="v">${cnt('duplicado')}</span></div><div class="kpi"><span class="l">Revisar</span><span class="v warnc">${cnt('revisar') + cnt('previsto')}</span></div><div class="kpi"><span class="l">Inválidos</span><span class="v down">${cnt('inválido')}</span></div></div>
      <p class="note">${multi ? `Arquivo com ${r.alvos.length} origens: ${origens}` : `${r.alvo?.tipo === 'cartao' ? 'Fatura do cartão' : 'Extrato da conta'} <b>${esc(alvo)}</b>${r.alvo?.novo ? ' (nova)' : ''}`} · ${per[0] ? fd(per[0]) + ' a ' + fd(per[1]) : '—'} · ${esc(S.file.nome)} · ${esc(r.rotulo || '')}</p>
      ${(r.avisos || []).length ? `<ul class="note" style="margin:0 0 10px;padding-left:18px">${r.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
      ${(r.alertas || []).map(a => `<div class="callout warn" style="margin:0 0 10px">${esc(a)}</div>`).join('')}
      ${r.alvos?.some(a => a.tipo === 'conta') && parties ? `<div class="row" style="align-items:flex-end;gap:10px"><label class="f" style="flex:1;max-width:380px" for="f-titular">Seu nome como aparece nas transferências<input id="f-titular" name="titular" list="tit-list" value="${esc((S.opts.titular ?? (r.titular.nomes || []).join('; ')))}" placeholder="Ex.: Maria da Silva"><datalist id="tit-list">${r.titular.candidatos.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
        <span class="note" style="flex:1">${r.titular.inferido ? `Identificado pelo arquivo: ${esc(r.titular.motivo || '')}. ` : (r.titular.nomes || []).length ? '' : 'Não deu para ter certeza de quem é o titular: escolha o seu nome na lista, se aparecer. '}Transferências para o mesmo nome contam como movimentação entre contas suas, não como receita ou despesa.</span></div>` : ''}
      ${propList()}
      <div class="row sp gap2" style="margin-bottom:6px"><h3 style="margin:0">Lançamentos</h3>${L.some(x => x.sugestao && !ed(x, 'aceitar')) ? `<button type="button" class="btn sm" data-sug="all">Aceitar todas as sugestões de regra (${L.filter(x => x.sugestao && !ed(x, 'aceitar')).length})</button>` : ''}</div>
      <div class="tbl"><table class="stack"><thead><tr><th>#</th><th>Data</th><th>Descrição</th><th class="n">Valor</th><th>Tipo e categoria</th><th>Situação</th></tr></thead><tbody>
      ${L.map(x => { const edit = ed(x, 'acao') === 'criar'; return `<tr><td>${x.pos}</td><td>${x.d ? fd(x.d) : esc(x.raw_d || '')}${x.dc && x.dc !== x.d ? `<span class="sub">compra ${fd(x.dc)}</span>` : ''}</td>
        <td>${edit ? `<input name="desc_${x.pos}" value="${esc(ed(x, 'desc'))}" style="min-height:34px;font-size:14px">` : esc(x.desc)}<span class="sub" title="${esc(x.banco)}">${esc(x.banco !== x.desc ? x.banco : '')}</span></td>
        <td class="n">${x.v != null ? money(x.v, 'BRL') : esc(x.raw_v || '')}</td>
        <td>${edit ? `${tipoSel(x)}<div style="margin-top:4px">${catSel(x)}</div>` : x.tipo ? `${TIPOS[x.tipo] || x.tipo}<span class="sub">${esc(catOf(x.cat).nome)}${x.sub ? ' › ' + esc(x.sub) : ''}</span>` : '—'}</td>
        <td>${badge(x.situacao)}${(x.tags || []).map(t => ` <span class="pill" style="margin-top:3px">${esc(t)}</span>`).join('')}<span class="sub">${esc(x.motivo || x.explic || '')}${(x.notas || []).length ? ' · ' + esc(x.notas.join(' · ')) : ''}</span>${sugBox(x)}${acaoSel(x)}</td></tr>`; }).join('')}</tbody></table></div>`;
  };

  const err = m => { const p = dl.querySelector('.ferr'); p.textContent = m || ''; p.hidden = !m; };
  const btnTxt = () => S.step === 3 ? 'Confirmar importação' : 'Continuar';
  const busy = (on, txt = 'Analisando o arquivo…') => { S.busy = on; const b = dl.querySelector('footer .pri'); b.disabled = on; b.textContent = on ? txt : btnTxt(); dl.querySelectorAll('.mbody input,.mbody select').forEach(i => { if (on) { i.dataset.dis = i.disabled ? '1' : ''; i.disabled = true; } else if (i.dataset.dis !== '1') i.disabled = false; }); };
  const keepEdits = () => {
    if (S.step !== 3 || !dl) return;
    const f = dl.querySelector('form');
    for (const x of rows()) {
      const e = { ...(S.edits[x.pos] || {}) };
      for (const k of ['desc', 'tipo', 'cat', 'acao']) { const el = f.elements[`${k}_${x.pos}`]; if (el && String(el.value) !== String(x[k] ?? '')) e[k] = el.value; else if (el) delete e[k]; }
      if (Object.keys(e).length) S.edits[x.pos] = e; else delete S.edits[x.pos];
    }
  };
  const show = () => {
    keepEdits();
    dl.querySelector('.mbody').innerHTML = S.step === 1 ? step1() : S.step === 2 ? step2() : step3();
    dl.querySelector('footer .pri').textContent = btnTxt(); err(''); bind();
  };
  const use = res => {
    S.res = res; S.file = res.arquivo ? { id: res.arquivo.id, nome: res.arquivo.nome } : S.file;
    if (!res.mapeado) { S.step = 2; S.opts.map = null; }
    else if (res.precisa_alvo) S.step = 2;
    else { S.step = 3; for (const k of Object.keys(S.edits)) if (!rows().some(x => String(x.pos) === k)) delete S.edits[k]; }
    show();
  };
  const run = async fn => {
    const my = ++S.seq; busy(true); err('');
    try { await flush(); const res = await fn(); if (my === S.seq) use(res); }
    catch (e) { if (my === S.seq) err(e.message); }
    finally { if (my === S.seq) busy(false); }
  };
  const reanalyze = () => { keepEdits(); run(() => analyzeStored(S.file.id, S.opts)); };
  const start = (file) => {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!IMP_OK.includes(ext)) {
      DOCS.unshift({ id: uid('d'), nome: file.name, tipo: 'Extrato', env: HOJE, per: '—', st: 'formato não suportado', assoc: '—', log: ['Formato .' + ext + ' não aceito. Use OFX ou CSV.'] });
      log('Importação recusada', file.name + ' — formato não suportado'); scheduleSave();
      err('Formato não suportado. Envie um arquivo OFX ou CSV. A tentativa foi registrada em Documentos.'); return;
    }
    S.opts = { recusadas: [], ajustes: {}, ...(S.alvo ? { alvo: S.alvo } : {}) }; S.edits = {};
    run(() => analyzeUpload(file, S.opts));
  };
  const bind = () => {
    const f = dl.querySelector('form');
    if (S.step === 1) {
      const sb = $('#usesample', dl);
      if (sb) sb.onclick = () => { const L = SAMPLE_CSV.linhas(); const csv = [SAMPLE_CSV.cab, ...L].map(l => l.map(c => /[;"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(';')).join('\n'); S.alvo = SAMPLE_CSV.conta; start(new File([csv], SAMPLE_CSV.arquivo, { type: 'text/csv' })); };
      f.elements.file.onchange = e => { const fl = e.target.files[0]; if (!fl) return; S.alvo = f.elements.alvo.value; start(fl); };
      return;
    }
    if (S.step !== 3) return;
    const accept = x => { const a = x.sugestao.acoes, f2 = dl.querySelector('form'), setv = (k, v) => { const el = f2.elements[`${k}_${x.pos}`]; if (el && v != null && [...(el.options || [{ value: v }])].some(o => o.value === v)) el.value = v; };
      if (a.cat) setv('cat', a.cat); if (a.desc) setv('desc', a.desc); if (a.ignorar) setv('acao', 'ignorar');
      S.edits[x.pos] = { ...(S.edits[x.pos] || {}), aceitar: true }; };
    dl.querySelectorAll('[data-sug]').forEach(b => b.onclick = () => { keepEdits(); rows().filter(x => x.sugestao && !ed(x, 'aceitar') && (b.dataset.sug === 'all' || String(x.pos) === b.dataset.sug)).forEach(accept); show(); });
    dl.querySelectorAll('[data-prop]').forEach(ch => ch.onchange = () => {
      const id = ch.dataset.prop, rec = new Set(S.opts.recusadas); ch.checked ? rec.delete(id) : rec.add(id); S.opts.recusadas = [...rec]; reanalyze();
    });
    dl.querySelectorAll('[data-aj]').forEach(inp => inp.onchange = () => {
      const [, pid, k] = inp.name.split('__'); const v = inp.value.trim();
      S.opts.ajustes[pid] = { ...(S.opts.ajustes[pid] || {}), [k]: inp.inputMode === 'decimal' && v ? String(nval(v)) : v }; reanalyze();
    });
    const tit = f.elements.titular; if (tit) tit.onchange = () => { S.opts.titular = tit.value.trim(); reanalyze(); };
    dl.querySelectorAll('[name^=acao_]').forEach(s => s.onchange = () => { keepEdits(); show(); });
  };
  dl = modal({ title: 'Importar extrato', wide: true, okLabel: 'Continuar', body: '', onOpen: x => { dl = x; show(); if (d.pre) { S.file = { id: d.pre.file, nome: d.pre.nome }; S.opts = { recusadas: [], ajustes: {}, ...(pre0 ? { alvo: pre0 } : {}) }; run(() => analyzeStored(d.pre.file, S.opts)); } },
    ok: v => {
      if (S.busy) return true;
      if (S.step === 1) return 'Escolha um arquivo OFX ou CSV.';
      if (S.step === 2) {
        if (v.map_d != null) {
          const map = { d: +v.map_d, desc: +v.map_desc, v: +v.map_v, ext: +v.map_ext, inverter: !!v.inverter };
          if (new Set([map.d, map.desc, map.v]).size < 3) return 'Data, descrição e valor precisam vir de colunas diferentes.';
          S.opts.map = map;
        }
        if (v.alvo2) S.opts.alvo = v.alvo2;
        run(() => analyzeStored(S.file.id, S.opts)); return true;
      }
      keepEdits();
      const novos = rows().filter(x => ed(x, 'acao') === 'criar').length, conc = rows().filter(x => ed(x, 'acao') === 'conciliar').length;
      if (!novos && !conc && !props().some(p => p.marcado && !p.fixo)) return 'Nada para importar: todos os registros já existem, são inválidos ou foram ignorados.';
      busy(true, 'Importando…');
      commitImport(S.file.id, S.opts, S.edits).then(async res => {
        dl.close(); await reload();
        toast(`Importação concluída: ${res.novos} novos, ${res.conciliados} conciliados, ${res.duplicados} duplicados ignorados${res.invalidos ? `, ${res.invalidos} com erro` : ''}${res.configuracoes.length ? ` · ${res.configuracoes.length} configurações criadas` : ''}.`);
      }).catch(e => { busy(false); err(e.message); });
      return true;
    } });
};
