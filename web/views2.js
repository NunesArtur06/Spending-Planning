/* Módulos: Metas, Orçamentos, Investimentos, Contas a pagar, Relatórios, Documentos, Configurações + navegação global */

/* ================= METAS ================= */
function goalProj(g, i) { if (i.st === 'concluída' || i.rest <= 0) return null; if (i.ritmo <= 0) return 'sem aportes recentes'; return fd(addM(HOJE, Math.ceil(i.rest / i.ritmo))); }
ACT.goalOpen = d => {
  const g = GOALS.find(x => x.id === d.id);
  drawer(g.nome, () => {
    const i = goalInfo(g), disp = sum(Object.keys(g.aloc), c => conv(Math.max(0, livre(c)), accOf(c).m));
    const ms = [nextK(MONTHS[0], -1), ...MONTHS], cum = ms.map(k => sum(g.hist.filter(h => h.d.slice(0, 7) <= k && h.tipo !== 'parâmetro'), h => (h.tipo === 'retirada' ? -1 : 1) * conv(h.v, accOf(h.conta).m)));
    CH.set('gev', el => lines(el, { labels: ms.map(fmes), series: [{ name: 'Reservado', color: 'var(--hero)', vals: cum }, { name: 'Valor-alvo', color: 'var(--cmp)', vals: ms.map(() => g.alvo), dash: true }] }));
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
  if (!contas.length) { if (ap) needAcc(1, 'aportar em uma meta'); else modal({ title: 'Nada para retirar', cancel: 'Fechar', body: '<p>Esta meta não tem valor alocado.</p>' }); return; }
  const def = contas.some(c => c[0] === Object.keys(g.aloc)[0]) ? Object.keys(g.aloc)[0] : contas[0][0];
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
ACT.invF = (d, el) => { UI.inv[el.name] = el.value; render(); };
ACT.invB = (d, el) => { UI.inv.bench = el.checked; render(); };
ACT.invNew = () => modal({ title: 'Nova posição', body: `<div class="fields">${F('Nome do ativo', 'nome', { req: true })}${F('Ticker ou identificador', 'tk', { req: true })}${F('Classe', 'classe', { opts: ['Ações', 'ETFs', 'Renda fixa', 'Fundos imobiliários', 'Fundos', 'Títulos públicos', 'Moedas', 'Outra'] })}${F('Instituição ou corretora', 'inst', { val: ACCOUNTS.find(a => a.tipo === 'investimento' && a.st === 'ativa')?.inst || '' })}${F('Quantidade', 'qtd', { type: 'number', req: true })}${F('Preço médio de aquisição', 'pm', { type: 'number', req: true })}${F('Cotação atual', 'cot', { type: 'number' })}${F('Moeda', 'm', { opts: ['BRL', 'USD', 'EUR'] })}</div><p class="note">Para registrar uma posição já existente (sem movimentar dinheiro agora). Compras novas devem usar Registrar movimentação. Em RDB, CDB e parecidos, use quantidade 1, o total aplicado no preço médio e o valor de hoje na cotação.</p>`,
  ok: v => { const q = nval(v.qtd), pm = nval(v.pm); if (!v.nome.trim() || !v.tk.trim()) return 'Informe nome e ticker.'; if (!(q > 0 && pm > 0)) return 'Quantidade e preço médio devem ser maiores que zero.'; const a = { id: uid('i'), nome: v.nome.trim(), tk: v.tk.trim().toUpperCase(), classe: v.classe, inst: v.inst, qtd: q, pm, cot: nval(v.cot) || pm, m: v.m, dt: HOJE, vals: [] }; valPush(a, 'inicial'); ASSETS.push(a); log('Posição cadastrada', v.tk.toUpperCase()); toast('Posição cadastrada.'); } });
ACT.invMov = (d = {}) => {
  const cors = ACCOUNTS.filter(a => a.st === 'ativa' && a.tipo === 'investimento');
  if (!cors.length) { modal({ title: 'Cadastre a conta da corretora', cancel: 'Fechar', okLabel: 'Nova conta', body: '<p style="margin-top:0">Movimentações de investimento passam pela conta da corretora. Cadastre uma conta do tipo <b>Conta de investimento</b> e depois registre aportes, compras, vendas e rendimentos.</p>', ok: () => { setTimeout(() => ACT.accEdit({}), 0); } }); return; }
  modal({ title: 'Registrar movimentação', body: `<div class="fields">${F('Tipo', 'tipo', { val: d.ativo ? 'compra' : 'aporte', opts: [['aporte', 'Aporte (conta → corretora)'], ['compra', 'Compra de ativo'], ['venda', 'Venda de ativo'], ['resgate', 'Resgate (corretora → conta)'], ['rendimento', 'Rendimento recebido'], ['taxa', 'Taxa ou imposto']] })}${F('Ativo', 'ativo', { val: d.ativo || '', opts: [['', '—'], ...ASSETS.map(a => [a.id, `${a.tk} · ${a.nome}`])] })}${F('Quantidade', 'qtd', { type: 'number', hint: 'Para compra e venda. Em RDB, CDB e parecidos, deixe vazio.' })}${F('Valor total', 'v', { type: 'number', req: true })}${F('Conta da corretora', 'cor', { opts: cors.map(a => [a.id, `${a.nome} · ${a.inst}`]) })}${F('Conta de origem ou destino', 'conta', { val: defConta(), opts: accOpts(), hint: 'Só para aporte e resgate: a conta fora da corretora.' })}${F('Data', 'd', { type: 'date', val: HOJE })}</div>`,
  ok: v => {
    const val = nval(v.v), q = nval(v.qtd) || 0, a = ASSETS.find(x => x.id === v.ativo), cor = v.cor, h = () => [{ d: HOJE, h: hora(), a: 'Criado por movimentação de investimento', u: 'Você' }];
    if (!(val > 0)) return 'Informe o valor.'; if (['compra', 'venda', 'rendimento'].includes(v.tipo) && !a) return 'Escolha o ativo.'; const pv = a && porValor(a), m = a ? emMoeda(val, a) : 0; let custo; if (['compra', 'venda'].includes(v.tipo) && !pv && !(q > 0)) return 'Informe a quantidade.';
    if (v.tipo === 'aporte' || v.tipo === 'resgate') {
      const [de, para] = v.tipo === 'aporte' ? [v.conta, cor] : [cor, v.conta]; if (de === para) return 'Escolha uma conta diferente da conta da corretora.'; if (val > saldo(de) + 0.005) return `Saldo insuficiente em ${accOf(de).nome}.`;
      const tid = 'TR-' + String(TRSEQ++).padStart(4, '0'); addT({ d: v.d, desc: v.tipo === 'aporte' ? 'Aporte na corretora' : 'Resgate da corretora', tipo: v.tipo, v: -val, conta: de, cat: 'invest', tid, hist: h() }); addT({ d: v.d, desc: v.tipo === 'aporte' ? 'Aporte na corretora' : 'Resgate da corretora', tipo: v.tipo, v: val, conta: para, cat: 'invest', tid, hist: h() });
    } else if (v.tipo === 'compra') { if (val > saldo(cor) + 0.005) return `Saldo insuficiente na conta da corretora (${mb(saldo(cor))}). Faça um aporte antes.`; if (pv) { a.pm = r2(a.pm + m); a.cot = r2(a.cot + m); } else { a.pm = (a.qtd * a.pm + m) / (a.qtd + q); a.qtd += q; } valPush(a, 'movimento', m, v.d); addT({ d: v.d, desc: 'Compra ' + a.tk, tipo: 'compra_ativo', v: -val, conta: cor, cat: 'invest', hist: h() }); }
    else if (v.tipo === 'venda') { if (pv ? m > a.cot + 0.005 : q > a.qtd) return pv ? `O ativo tem ${money(a.cot, a.m)}. Atualize o valor antes.` : `A posição tem ${num(a.qtd, 2)} unidades.`; custo = r2(pv ? Math.min(a.pm, m) : q * a.pm); if (pv) { a.pm = r2(a.pm - custo); a.cot = r2(Math.max(0, a.cot - m)); } else a.qtd -= q; valPush(a, 'movimento', -m, v.d); addT({ d: v.d, desc: 'Venda ' + a.tk, tipo: 'venda_ativo', v: val, conta: cor, cat: 'invest', obs: `Resultado realizado ${mb(conv(m - custo, a.m))}`, hist: h() }); }
    else if (v.tipo === 'rendimento') addT({ d: v.d, desc: 'Rendimentos ' + a.tk, tipo: 'receita', v: val, conta: cor, cat: 'rend', sub: 'Proventos', hist: h() });
    else addT({ d: v.d, desc: 'Taxa de investimento' + (a ? ' — ' + a.tk : ''), tipo: 'despesa', v: -val, conta: cor, cat: 'tarifas', hist: h() });
    INV_MOVS.push({ id: uid('mv'), d: v.d, tipo: v.tipo, ativo: a && !['aporte', 'resgate'].includes(v.tipo) ? a.id : '', qtd: pv ? 0 : q, ...(custo == null ? {} : { custo }), v: ['compra', 'taxa'].includes(v.tipo) ? -val : val, conta: v.tipo === 'aporte' || v.tipo === 'resgate' ? v.conta : cor, obs: '' });
    log('Movimentação de investimento', `${v.tipo}${a ? ' ' + a.tk : ''} — ${mb(val)}`); toast('Movimentação registrada.');
  } });
};

/* ================= CONTAS A PAGAR ================= */
function vSeries() {
  const G = SER_DUP.grupos.map((g, i) => ({ ...g, i })).filter(g => g.series.filter(x => SERIES.some(s => s.id === x.id)).length > 1);
  const dup = G.length ? `<div class="callout warn" style="margin:0 0 12px"><b>${G.length === 1 ? 'Uma conta recorrente aparece' : G.length + ' contas recorrentes aparecem'} em mais de uma série.</b> Elas têm o mesmo estabelecimento, valor parecido e a mesma conta ou cartão. Ao juntar, os pagamentos já ligados passam para a série que fica.
    <div class="list" style="margin-top:8px">${G.map(g => `<div class="row sp"><span>${g.series.map(x => `<b>${esc(x.nome)}</b> (${money(x.valor, x.m)})`).join(' · ')}</span><button class="btn sm pri" data-act="serMerge" data-i="${g.i}">Juntar</button></div>`).join('')}</div></div>` : '';
  return `${dup}<p class="note" style="margin-top:0">Cada ciclo gera uma única ocorrência, identificada pela série e pela data. Editar a série altera as ocorrências futuras; as já pagas mantêm o histórico.</p>
  <div class="tbl"><table class="stack"><thead><tr><th>Série</th><th>Categoria</th><th class="n">Valor</th><th>Frequência</th><th>Conta</th><th>Vigência</th><th>Status</th><th></th></tr></thead><tbody>
  ${SERIES.map(s => `<tr><td><b>${esc(s.nome)}</b></td><td>${esc(catOf(s.cat).nome)}</td><td class="n">${money(s.valor, s.m)}</td><td>${s.freq}${s.freq === 'mensal' ? ', dia ' + s.dia : s.freq === 'anual' ? `, ${s.dia}/${pad(s.mesAnual)}` : ''}</td><td>${esc(accOf(s.conta).nome)}</td><td>${fd(s.inicio)} → ${s.fim ? fd(s.fim) : 'sem fim'}</td><td>${badge(s.st)}</td>
    <td><div class="row" style="flex-wrap:nowrap">${s.st !== 'encerrada' ? `<button class="btn sm" data-act="serEdit" data-id="${s.id}">Editar série</button><button class="btn sm" data-act="serPause" data-id="${s.id}">${s.st === 'pausada' ? 'Retomar' : 'Pausar'}</button><button class="btn sm danger" data-act="serEnd" data-id="${s.id}">Encerrar</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`;
}
/* ---------- Recorrências duplicadas (issue #7): detectadas no servidor, juntadas no servidor ---------- */
let SER_DUP = { key: null, grupos: [], busy: false };
const serDupKey = () => JSON.stringify(SERIES.map(s => [s.id, s.nome, s.match, s.alias, s.valor, s.m, s.conta, s.cartao, s.freq, s.st, s.cat]));
function serDupRefresh() {
  const k = serDupKey(); if (k === SER_DUP.key || SER_DUP.busy) return;
  SER_DUP.busy = true;
  settle().then(() => apiJSON('/series/duplicates'))
    .then(r => { const changed = JSON.stringify(r.grupos) !== JSON.stringify(SER_DUP.grupos); SER_DUP = { key: k, grupos: r.grupos, busy: false }; if (changed && route() === 'pagar') render(); })
    .catch(() => { SER_DUP = { ...SER_DUP, key: k, busy: false }; });
}
ACT.serMerge = d => {
  const g = SER_DUP.grupos[+d.i]; if (!g) return;
  const S = g.series.filter(x => SERIES.some(s => s.id === x.id));
  const onde = x => x.cartao ? 'cartão ' + (CARDS.find(c => c.id === x.cartao)?.nome || '') : accOf(x.conta).nome;
  modal({ title: 'Juntar recorrências duplicadas', okLabel: 'Juntar', wide: true,
    body: `<p style="margin-top:0">Escolha a série que fica. As outras são apagadas; os pagamentos ligados a elas e as alterações de ocorrências passam para a série que fica, e os lançamentos delas continuam sendo reconhecidos.</p>
      <div class="list">${S.map(x => `<label class="row" style="gap:10px;align-items:flex-start"><input type="radio" name="manter" value="${esc(x.id)}" ${x.id === g.manter ? 'checked' : ''}><span><b>${esc(x.nome)}</b> · ${money(x.valor, x.m)} · ${x.freq}${x.freq === 'mensal' ? ', dia ' + x.dia : ''}<span class="sub" style="display:block">${esc(onde(x))} · desde ${fd(x.inicio)} · ${x.pagamentos} ${x.pagamentos === 1 ? 'pagamento ligado' : 'pagamentos ligados'} · ${badge(x.st)}</span></span></label>`).join('')}</div>`,
    ok: (v, f, dl) => {
      const manter = v.manter; if (!manter) return 'Escolha a série que fica.';
      const juntar = S.map(x => x.id).filter(id => id !== manter);
      busyRun(dl, async () => {
        const r = await apiJSON('/series/merge', { method: 'POST', body: JSON.stringify({ manter, juntar }) });
        SER_DUP.key = null; await reload();
        log('Recorrências juntadas', `${r.nome}: ${juntar.length} ${juntar.length === 1 ? 'série duplicada juntada' : 'séries duplicadas juntadas'}`); commit();
        return `Recorrências juntadas em "${r.nome}".${r.pagamentos ? ` ${r.pagamentos} ${r.pagamentos === 1 ? 'pagamento passou' : 'pagamentos passaram'} para ela.` : ''}`;
      }, 'Juntando…');
      return true;
    } });
};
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
function relClassic() {
  const u = UI.rel, ms = relMonths(), gen = `${fd(HOJE)} às ${hora()}`;
  const mSel = n => `<select data-chg="relF" name="${n}">${MONTHS.map(k => `<option value="${k}" ${u[n] === k ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>`;
  let body = '', params = `${fmesL(ms[0])} a ${fmesL(ms.at(-1))}`, rows = [];
  const flt = t => (!u.conta || t.conta === u.conta) && (!u.cat || t.cat === u.cat);
  if (u.tab === 'rxd') {
    const G = relGroups(ms), R = G.map(([, f, t]) => sum(txIn(f, t, x => x.tipo === 'receita' && flt(x) && noGraf(x)), tv)), D = G.map(([, f, t]) => -sum(txIn(f, t, x => isDesp(x) && flt(x) && noGraf(x)), tv));
    const exc = sum(txIn(ms[0] + '-01', monthEnd(ms.at(-1)), x => (OWN.includes(x.tipo) || ['pagamento_fatura', 'compra_ativo', 'venda_ativo'].includes(x.tipo)) && x.v < 0 && flt(x)), x => -tv(x));
    CH.set('rel1', el => bars(el, { labels: G.map(g => g[0]), series: [{ name: 'Receitas', color: 'var(--hero)', vals: R }, { name: 'Despesas', color: 'var(--cmp)', vals: D }] }));
    rows = [['período', 'receitas', 'despesas', 'resultado'], ...G.map((g, i) => [g[0], r2(R[i]), r2(D[i]), r2(R[i] - D[i])])];
    params += ` · ${u.gran}${u.conta ? ' · conta ' + accOf(u.conta).nome : ''}${u.cat ? ' · categoria ' + catOf(u.cat).nome : ''}`;
    body = `<div class="filters"><label>Agrupar${`<select data-chg="relF" name="gran">${['mensal', 'trimestral', 'anual'].map(g => `<option ${u.gran === g ? 'selected' : ''}>${g}</option>`).join('')}</select>`}</label><label>Conta<select data-chg="relF" name="conta"><option value="">Todas</option>${accOpts(true).map(([v, l]) => `<option value="${v}" ${u.conta === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label>Categoria<select data-chg="relF" name="cat">${catOpts(null, true).map(([v, l]) => `<option value="${v}" ${u.cat === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
      <div class="kpis"><div class="kpi"><span class="l">Receitas</span><span class="v">${mb(sum(R))}</span></div><div class="kpi"><span class="l">Despesas</span><span class="v">${mb(sum(D))}</span></div><div class="kpi"><span class="l">Resultado líquido</span><span class="v ${sum(R) - sum(D) >= 0 ? 'up' : 'down'}">${mb(sum(R) - sum(D))}</span></div><div class="kpi"><span class="l">Fora do cálculo</span><span class="v" style="font-size:18px">${mb(exc)}</span><span class="d">transferências, aportes, compras de ativos e faturas</span></div></div>
      <section class="panel gap">${chart('rel1', CH.get('rel1'), 260)}<div class="legend"><span><span class="sw" style="background:var(--hero)"></span>Receitas</span><span><span class="sw" style="background:var(--cmp)"></span>Despesas</span></div></section>${relTable(rows)}`;
  } else if (u.tab === 'cat') {
    const A = u.ma, B = u.mb, cs = CATS.filter(c => c.tipo === 'despesa').map(c => ({ c, a: catG(A, c.id), b: catG(B, c.id) })).filter(x => x.a > 0.005 || x.b > 0.005).sort((x, y) => y.b - x.b), mx = Math.max(...cs.flatMap(x => [x.a, x.b]), 1), tb = sum(cs, x => x.b);
    rows = [['categoria', fmes(A), fmes(B), 'variação', '% de ' + fmes(B)], ...cs.map(x => [x.c.nome, r2(x.a), r2(x.b), r2(x.b - x.a), r2(x.b / tb * 100)])]; params = `${fmesL(A)} comparado a ${fmesL(B)}`;
    body = `<div class="filters"><label>Mês de referência${`<select data-chg="relF" name="ma">${MONTHS.map(k => `<option value="${k}" ${A === k ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>`}</label><label>Comparar com${`<select data-chg="relF" name="mb">${MONTHS.map(k => `<option value="${k}" ${B === k ? 'selected' : ''}>${fmesL(k)}</option>`).join('')}</select>`}</label></div>
      <section class="panel"><div class="legend" style="margin:0 0 12px"><span><span class="sw" style="background:var(--mut)"></span>${fmesL(A)}</span><span><span class="sw" style="background:var(--hero)"></span>${fmesL(B)}</span></div>
      ${cs.map(x => `<button class="li" style="grid-template-columns:minmax(110px,180px) minmax(0,1fr) auto;padding:8px 0" data-act="relCat" data-c="${x.c.id}"><span>${sw(x.c.c)}${esc(x.c.nome)}</span><span style="display:grid;gap:3px"><span class="bar"><i class="mut" style="width:${x.a / mx * 100}%"></i></span><span class="bar"><i style="width:${x.b / mx * 100}%"></i></span></span><span class="n" style="font-size:13px">${mb(x.b)} <span class="${x.b - x.a > 0 ? 'down' : 'up'}">${x.a ? (x.b >= x.a ? '+' : '') + pct((x.b - x.a) / x.a, 0) : 'novo'}</span><br><span class="mut">${pct(x.b / tb, 0)} do mês</span></span></button>`).join('')}
      <p class="note">Clique numa categoria para ver as transações de origem.</p></section>${relTable(rows)}`;
  } else if (u.tab === 'pat') {
    const P = ms.map(k => netWorthAt(monthEnd(k) > HOJE ? HOJE : monthEnd(k)));
    const apM = ms.map(k => sum(INV_MOVS.filter(m => m.tipo === 'aporte' && m.d.slice(0, 7) === k), m => m.v)), vend = ms.map(k => sum(INV_MOVS.filter(m => m.tipo === 'venda' && m.d.slice(0, 7) === k), m => m.v));
    const comp = ms.map(k => sum(INV_MOVS.filter(m => m.tipo === 'compra' && m.d.slice(0, 7) === k), m => -m.v));
    const varM = ms.map((k, i) => i ? P[i].inv - P[i - 1].inv - comp[i] + vend[i] : null);
    CH.set('rel1', el => lines(el, { labels: ms.map(fmes), series: [{ name: 'Patrimônio líquido', color: 'var(--hero)', vals: P.map(p => p.total) }, { name: 'Saldo em contas', color: 'var(--p6)', vals: P.map(p => p.contas) }, { name: 'Investimentos', color: 'var(--p2)', vals: P.map(p => p.inv) }, { name: 'Obrigações', color: 'var(--p5)', vals: P.map(p => p.div) }] }));
    rows = [['mês', 'contas', 'investimentos', 'obrigações', 'patrimônio líquido', 'aportes', 'variação de mercado'], ...ms.map((k, i) => [fmes(k), r2(P[i].contas), r2(P[i].inv), r2(P[i].div), r2(P[i].total), apM[i], varM[i] == null ? '' : r2(varM[i])])];
    body = `<section class="panel">${chart('rel1', CH.get('rel1'), 280)}<div class="legend"><span><span class="sw" style="background:var(--hero)"></span>Patrimônio líquido</span><span>${sw(6)}Saldo em contas</span><span>${sw(2)}Investimentos</span><span>${sw(5)}Obrigações</span></div></section>
      <p class="note">Patrimônio = contas + investimentos − obrigações. Carteiras e metas não entram, pois apenas agrupam ou dão finalidade a valores já contados nas contas. Aportes aparecem à parte porque movem dinheiro entre contas e investimentos sem criar patrimônio.</p>${relTable(rows)}`;
  } else if (u.tab === 'poup') {
    const R = ms.map(k => recG(k + '-01', monthEnd(k))), D = ms.map(k => despG(k + '-01', monthEnd(k))), tx = R.map((r, i) => r ? (r - D[i]) / r * 100 : null);
    CH.set('rel1', el => lines(el, { labels: ms.map(fmes), series: [{ name: 'Taxa de poupança', color: 'var(--hero)', vals: tx }, { name: 'Meta definida', color: 'var(--cmp)', vals: ms.map(() => u.metaPoup), dash: true }], fmt: v => num(v, 1) + '%' }));
    rows = [['mês', 'receitas', 'despesas', 'resultado', 'taxa de poupança %'], ...ms.map((k, i) => [fmes(k), r2(R[i]), r2(D[i]), r2(R[i] - D[i]), tx[i] == null ? '' : r2(tx[i])])]; params += ` · meta ${u.metaPoup}%`;
    body = `<div class="filters"><label>Meta de poupança (%)<input type="number" name="metaPoup" data-chg="relF" value="${u.metaPoup}" min="0" max="100" step="1"></label></div>
      <div class="callout" style="margin-bottom:14px"><b>Fórmula:</b> taxa de poupança = (receitas − despesas) ÷ receitas. Transferências entre contas próprias, aportes, compras de ativos e pagamentos de fatura não entram, para não distorcer o resultado.</div>
      <section class="panel">${chart('rel1', CH.get('rel1'), 260)}<div class="legend"><span><span class="sw" style="background:var(--hero)"></span>Taxa de poupança</span><span><span class="sw" style="background:var(--cmp)"></span>Meta de ${u.metaPoup}%</span></div></section>${relTable(rows)}`;
  } else if (u.tab === 'tend') {
    const f = { receitas: k => recG(k + '-01', monthEnd(k)), despesas: k => despG(k + '-01', monthEnd(k)), resultado: k => recG(k + '-01', monthEnd(k)) - despG(k + '-01', monthEnd(k)) }[u.metric];
    const v = ms.map(f), mm = v.map((_, i) => i >= 2 ? (v[i] + v[i - 1] + v[i - 2]) / 3 : null);
    const pk = ms.length > 1 ? ms.at(-2) : ms[0], ck = ms.at(-1);
    const varc = CATS.filter(c => c.tipo === 'despesa').map(c => ({ c, d: catG(ck, c.id) - catG(pk, c.id), a: catG(pk, c.id) })).filter(x => Math.abs(x.d) > 1).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 5);
    CH.set('rel1', el => lines(el, { labels: ms.map(fmes), series: [{ name: u.metric[0].toUpperCase() + u.metric.slice(1), color: 'var(--hero)', vals: v }, { name: 'Média móvel de 3 meses', color: 'var(--cmp)', vals: mm, dash: true }] }));
    rows = [['mês', u.metric, 'média móvel 3m'], ...ms.map((k, i) => [fmes(k), r2(v[i]), mm[i] == null ? '' : r2(mm[i])])]; params += ' · métrica ' + u.metric;
    body = `<div class="filters"><label>Métrica<select data-chg="relF" name="metric">${['receitas', 'despesas', 'resultado'].map(m => `<option ${u.metric === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
      <div class="g2"><section class="panel">${chart('rel1', CH.get('rel1'), 260)}<div class="legend"><span><span class="sw" style="background:var(--hero)"></span>${u.metric}</span><span><span class="sw" style="background:var(--cmp)"></span>Média móvel de 3 meses</span></div></section>
      <section class="panel"><h2>Maiores variações: ${fmes(pk)} → ${fmes(ck)}</h2>${varc.map(x => `<div class="li"><span>${sw(x.c.c)}${esc(x.c.nome)}</span><span class="n ${x.d > 0 ? 'down' : 'up'}">${x.d > 0 ? '+' : '−'}${mb(Math.abs(x.d))}${x.a ? ` (${pct(Math.abs(x.d) / x.a, 0)})` : ''}</span></div>`).join('')}
      <p class="note">O mês atual está em andamento (até ${fd(HOJE)}); compare com cautela.</p></section></div>${relTable(rows)}`;
  } else if (u.tab === 'orc') {
    const ks = Object.keys(BUDGETS).sort(), B = ks.map(budgetInfo);
    CH.set('rel1', el => bars(el, { labels: ks.map(fmes), series: [{ name: 'Planejado', color: 'var(--cmp)', vals: B.map(b => b.plan) }, { name: 'Realizado', color: 'var(--hero)', vals: B.map(b => b.gasto) }] }));
    rows = [['mês', 'categoria', 'planejado', 'realizado', 'status'], ...B.flatMap(b => b.rows.map(r => [fmes(b.k), catOf(r.c).nome, r2(r.plan), r2(r.g), r.st]))]; params = 'Todos os orçamentos cadastrados';
    body = `<section class="panel">${chart('rel1', CH.get('rel1'), 240)}<div class="legend"><span><span class="sw" style="background:var(--cmp)"></span>Planejado</span><span><span class="sw" style="background:var(--hero)"></span>Realizado</span></div></section>
      <div class="g3 gap">${B.map(b => { const out = b.rows.filter(r => r.st === 'excedido'); return `<section class="panel"><h2>${fmesL(b.k)}</h2><p style="margin:0">${mb(b.gasto)} de ${mb(b.plan)} · ${badge(b.st)}</p><p class="note">${b.rows.length - out.length} categorias dentro do limite, ${out.length} fora</p>${out.map(r => `<div class="li"><span>${esc(catOf(r.c).nome)}</span><span class="n down">${pct(r.p, 0)}</span></div>`).join('')}</section>`; }).join('')}</div>${relTable(rows)}`;
  } else {
    const AM = ASSETS.map(a => [a, atvMovs(a)]), fx = (k, s) => sum(AM, ([a, M]) => sum(M.filter(m => m.d.slice(0, 7) === k), m => Math.max(0, s * conv(fluxo(a, m), a.m))));
    const mk = MONTHS.map(k => cartEm(AM, monthEnd(k)).v), rd = MONTHS.map(k => sum(INV_MOVS.filter(m => m.tipo === 'rendimento' && m.d.slice(0, 7) === k), m => m.v));
    const cp = MONTHS.map(k => fx(k, 1)), vd = MONTHS.map(k => fx(k, -1));
    const vz = MONTHS.map((k, i) => i ? mk[i] - mk[i - 1] - cp[i] + vd[i] : null);
    CH.set('rel1', el => lines(el, { labels: MONTHS.map(fmes), series: [{ name: 'Valor da carteira', color: 'var(--hero)', vals: mk }], zero: false }));
    rows = [['mês', 'valor da carteira', 'aplicações e compras', 'resgates e vendas', 'rendimentos pagos', 'rendimento e valorização'], ...MONTHS.map((k, i) => [fmes(k), r2(mk[i]), r2(cp[i]), r2(vd[i]), r2(rd[i]), vz[i] == null ? '' : r2(vz[i])])]; params = `${fmesL(MONTHS[0])} a ${fmesL(MONTHS.at(-1))} · carteira completa`;
    const cls = {}; ASSETS.forEach(a => cls[a.classe] = (cls[a.classe] || 0) + invValue(a)); const tot = invTotal();
    body = `<div class="g2"><section class="panel"><h2>Evolução da carteira</h2>${chart('rel1', CH.get('rel1'), 240)}</section><section class="panel"><h2>Distribuição por classe</h2>${Object.entries(cls).sort((a, b) => b[1] - a[1]).map(([c, v], i) => `<div style="margin-bottom:10px"><div class="row sp" style="font-size:14px"><span>${sw(i)}${esc(c)}</span><b class="n">${pct(v / tot, 0)}</b></div><div class="bar"><i style="width:${v / tot * 100}%;background:var(--p${i})"></i></div></div>`).join('')}</section></div>${relTable(rows)}`;
  }
  const perG = u.tab === 'cat' ? [...new Set([u.ma, u.mb])].map(k => [k + '-01', monthEnd(k)]) : ['rxd', 'poup', 'tend'].includes(u.tab) ? [[ms[0] + '-01', monthEnd(ms.at(-1))]] : [];
  REL_DATA = { rows, params: params + foraParam(perG), gen, titulo: REL_TABS.find(t => t[0] === u.tab)[1] };
  return `<div class="ph"><div><h1>Relatórios</h1><p>Análises a partir dos registros dos módulos. Relatórios não criam nem alteram lançamentos.</p></div><div class="row">${relBtns()}</div></div>
  ${tabs('relTab', u.tab, [['geral', 'Visão geral'], ...REL_TABS])}
  ${['rxd', 'pat', 'poup', 'tend'].includes(u.tab) ? `<div class="filters"><label>De${mSel('ini')}</label><label>Até${mSel('fim')}</label></div>` : ''}
  <p class="note" style="margin:0 0 14px">Gerado em ${gen} · Parâmetros: ${esc(params)} · Valores em ${SETTINGS.base}</p>${foraNota(perG)}${body}`;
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
const DOC_OK = ['ofx', 'qfx', 'csv', 'txt', 'pdf', 'jpg', 'jpeg', 'png'], DOC_MAX = 10 * 1024 * 1024;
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
ACT.docUp = async (d, el) => {
  const files = [...el.files]; if (!files.length) return; let ok = 0;
  if (el.tagName === 'INPUT') el.value = '';
  toast(`Enviando ${files.length} arquivo(s)…`);
  for (const f of files) {
    const ext = f.name.split('.').pop().toLowerCase(), extrato = ['ofx', 'qfx', 'csv', 'txt'].includes(ext);
    const doc = { id: uid('d'), nome: f.name, tipo: extrato ? 'Extrato' : 'Comprovante', env: HOJE, per: '—', assoc: 'Não associado', log: [] };
    if (!DOC_OK.includes(ext)) { doc.st = 'formato não suportado'; doc.log.push(`Formato .${ext} não aceito. Use ${DOC_OK.join(', ').toUpperCase()}.`); }
    else if (f.size > DOC_MAX) { doc.st = 'com falhas'; doc.log.push(`Arquivo com ${num(f.size / 1048576, 1)} MB, acima do limite de 10 MB.`); }
    else {
      try { const up = await uploadFile(f); doc.file = up.id; doc.st = 'aguardando revisão'; doc.log.push(extrato ? 'Extrato recebido. Abra o documento para processar a importação.' : 'Arquivo recebido. Associe a um registro.'); ok++; }
      catch (e) { doc.st = 'com falhas'; doc.log.push('Falha no envio: ' + e.message); }
    }
    DOCS.unshift(doc); log('Documento enviado', f.name + ' — ' + doc.st);
  }
  toast(`${files.length} arquivo(s) recebido(s)${files.length - ok ? `, ${files.length - ok} com problema` : ''}.`); render();
};
ACT.docOpen = d => {
  drawer('Documento', () => {
    const doc = DOCS.find(x => x.id === d.id), extrato = doc.tipo === 'Extrato', txs = T.filter(t => t.arq === doc.nome);
    const cand = doc.ext ? T.find(t => ACTIVE(t) && Math.abs(-t.v - doc.ext.v) < 0.005 && t.d === doc.ext.d) : null;
    return `<h3 style="font:600 24px/1.2 var(--fd);letter-spacing:-.025em;margin:0 0 8px;overflow-wrap:anywhere">${esc(doc.nome)}</h3><div class="row" style="margin-bottom:14px">${badge(doc.del ? 'excluído' : doc.st)}<span class="bd mut">${esc(doc.tipo)}</span></div>
    ${doc.file && /\.(jpe?g|png)$/i.test(doc.nome) ? `<img src="${fileURL(doc.file)}" alt="Pré-visualização de ${esc(doc.nome)}" style="max-width:100%;border-radius:10px;margin-bottom:14px">` : ''}
    ${doc.file ? `<p style="margin:0 0 14px"><a class="btn sm" href="${fileURL(doc.file)}" target="_blank" rel="noopener">Abrir arquivo</a></p>` : ''}
    <dl class="kv"><dt>Enviado em</dt><dd>${fd(doc.env)}</dd><dt>Período</dt><dd>${esc(doc.per)}</dd><dt>Associado a</dt><dd>${esc(doc.assoc)}</dd><dt>Transações geradas</dt><dd>${txs.length}</dd></dl>
    <h3 class="gap2">Registro de processamento</h3><ul style="margin:0;padding-left:18px">${doc.log.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
    ${doc.st === 'com falhas' || doc.st === 'formato não suportado' ? `<div class="callout err gap">${doc.st === 'formato não suportado' ? 'O arquivo não pôde ser lido. Exporte do banco em OFX ou CSV e envie novamente.' : 'Alguns registros não foram processados. Corrija o arquivo e reprocesse: lançamentos já importados não serão duplicados.'}</div>` : ''}
    ${!doc.del && doc.st === 'aguardando revisão' && extrato && doc.file ? `<div class="gap"><button class="btn pri" data-act="docImp" data-id="${esc(doc.id)}">Processar importação deste extrato</button></div>` : ''}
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
  else { if (needAcc(1, 'criar a despesa a partir do comprovante')) return; const t = addT({ d: doc.ext.d, desc: doc.ext.desc, tipo: 'despesa', v: -doc.ext.v, conta: defConta(), cat: 'semcat', obs: 'Criada a partir de ' + doc.nome, hist: [{ d: HOJE, h: hora(), a: 'Criada a partir de comprovante revisado', u: 'Você' }] }); doc.log.push('Transação criada: ' + t.id); }
  doc.st = 'processado'; log('Documento revisado', doc.nome); toast('Dados confirmados.'); commit();
};
ACT.docImp = d => { const doc = DOCS.find(x => x.id === d.id); if (DR) DR.el.close(); ACT.newImp({ pre: { file: doc.file, nome: doc.nome } }); };

/* ================= CONFIGURAÇÕES ================= */
function vCfg() {
  const u = UI.cfg, S = SETTINGS;
  let body = '';
  if (u.tab === 'perfil') body = `<form id="cfgForm" class="panel plain" style="max-width:820px" novalidate>
    <div class="row" style="gap:16px;margin-bottom:18px"><span class="av" style="width:64px;height:64px;font-size:22px">${S.foto ? `<img src="${S.foto}" alt="Foto do perfil">` : esc(initials(S.nome))}</span><label class="btn" for="cfgfoto">Alterar foto<input id="cfgfoto" type="file" accept="image/*" data-chg="cfgFoto" style="position:absolute;left:-9999px"></label>${S.foto ? '<button type="button" class="btn link" data-act="cfgFotoDel">Remover</button>' : ''}</div>
    <div class="fields">${F('Nome', 'nome', { val: S.nome, req: true })}${F('E-mail', 'email', { type: 'email', val: S.email })}${F('Moeda-base', 'base', { val: S.base, opts: [['BRL', 'Real (BRL)'], ['USD', 'Dólar (USD)'], ['EUR', 'Euro (EUR)']], hint: 'Totais consolidados são convertidos para esta moeda.' })}
    ${F('Formato de data', 'fmtData', { val: S.fmtData, opts: [['br', 'dd/mm/aaaa'], ['iso', 'aaaa-mm-dd']] })}
    ${F('Formato de número', 'loc', { val: S.loc, opts: [['pt-BR', '1.234,56'], ['en-US', '1,234.56']] })}${F('Tema', 'tema', { val: S.tema, opts: [['sistema', 'Seguir o sistema'], ['claro', 'Claro'], ['escuro', 'Escuro']] })}</div>
    <div class="row gap"><button class="btn pri" data-act="cfgSave">Salvar preferências</button></div></form>`;
  else if (u.tab === 'regras') body = vRegras();
  else if (u.tab === 'cats') {
    const uso = id => T.filter(t => t.cat === id).length;
    body = `<div class="row sp" style="margin-bottom:12px"><p class="note" style="margin:0">Categorias com histórico não podem ser excluídas: arquive ou reclassifique os lançamentos.</p><button class="btn pri" data-act="catEdit">${ic('plus', 18)} Nova categoria</button></div>
    ${['receita', 'despesa', 'outro'].map(tp => `<h2 class="gap">${{ receita: 'Receitas', despesa: 'Despesas', outro: 'Outras classificações' }[tp]}</h2><div class="tbl"><table class="stack"><thead><tr><th>Categoria</th><th>Subcategorias</th><th class="n">Lançamentos</th><th>Status</th><th></th></tr></thead><tbody>
      ${CATS.filter(c => c.tipo === tp).map(c => { const n = uso(c.id); return `<tr><td>${sw(c.c)}<b>${esc(c.nome)}</b></td><td><span class="chips">${c.subs.map(s => `<span class="chipx">${esc(s)}</span>`).join('') || '<span class="mut">—</span>'}</span></td><td class="n">${n}</td><td>${badge(c.arq ? 'arquivada' : 'ativa')}</td>
      <td><div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-act="catEdit" data-id="${c.id}">Editar</button>${n ? `<button class="btn sm" data-act="catMove" data-id="${c.id}">Reclassificar</button>` : ''}<button class="btn sm" data-act="catArch" data-id="${c.id}">${c.arq ? 'Reativar' : 'Arquivar'}</button><button class="btn sm danger" data-act="catDelete" data-id="${c.id}" ${n ? `disabled title="Possui ${n} lançamentos"` : SYS_CATS.includes(c.id) ? 'disabled title="Categoria do sistema"' : ''}>Excluir</button></div></td></tr>`; }).join('')}</tbody></table></div>`).join('')}`;
  } else if (u.tab === 'notif') body = `<section class="panel plain" style="max-width:720px">${[['venc', 'Alertas de vencimento', 'Contas a pagar vencidas ou vencendo em até 7 dias'], ['orc', 'Alertas de orçamento', 'Ao atingir os percentuais definidos em cada orçamento'], ['cartao', 'Limites de cartão', 'Uso do limite acima do alerta configurado no cartão'], ['saldo', 'Saldo baixo', 'Conta disponível abaixo do valor mínimo abaixo'], ['metas', 'Metas em risco', 'Ritmo insuficiente ou prazo vencido'], ['imp', 'Falhas de importação e conciliação', 'Arquivos com erro e lançamentos aguardando conciliação']].map(([k, l, s]) => `<label class="ck" style="align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--rule)"><input type="checkbox" data-chg="cfgNotif" data-k="${k}" ${S.notif[k] ? 'checked' : ''} style="margin-top:3px"><span><b>${l}</b><br><span class="note">${s}</span></span></label>`).join('')}
    <div class="fields gap">${F('Saldo mínimo para alerta (' + S.base + ')', 'saldoMin', { type: 'number', val: S.saldoMin, attrs: 'data-chg="cfgMin"' })}</div><p class="note">Percentuais de orçamento ficam em Orçamentos; alertas de limite ficam em cada cartão.</p></section>`;
  else body = `<div class="g2"><section class="panel plain"><h2>Acesso</h2><p class="note">O app roda só no seu computador e não pede login.</p>
      <div class="list"><div class="li"><span><span class="t">Este navegador · esta sessão</span><br><span class="s">${esc(navigator.platform || 'Dispositivo atual')} · servidor ${esc(location.host)}</span></span><span class="s">${badge(SYNC.state === 'off' ? 'com falhas' : 'ativa')}</span></div></div></section>
    <section class="panel plain"><h2>Privacidade e dados</h2><ul style="margin:0 0 12px;padding-left:18px;font-size:14px"><li>CVV e número completo de cartão nunca são armazenados.</li><li>Identificadores de contas aparecem mascarados.</li><li>O app só registra e analisa: não faz pagamentos, transferências nem qualquer operação bancária.</li><li>Dados e documentos ficam no seu computador, na pasta <code>data</code> do projeto (banco SQLite e arquivos enviados).</li></ul>
      <div class="row"><button class="btn" data-act="dataExp">${ic('copy', 18)} Baixar backup (JSON)</button><label class="btn" for="restfile">Restaurar backup<input id="restfile" type="file" accept=".json,application/json" data-chg="dataRest" style="position:absolute;left:-9999px"></label></div>
      <div class="row gap"><button class="btn" data-act="dataDemo">Carregar dados de exemplo</button><button class="btn danger" data-act="dataDel">Apagar todos os dados</button></div>
      <p class="note">Os dados de exemplo são fictícios e substituem tudo o que está registrado. Baixe um backup antes se quiser guardar seus dados.</p></section></div>
    <section class="gap2"><div class="row sp"><h2 style="margin:0">Registro de atividades</h2><input type="search" id="audq" data-inp="audQ" value="${esc(u.aq || '')}" placeholder="Filtrar por ação ou registro" style="max-width:300px"></div>
    <div class="tbl gap"><table class="stack"><thead><tr><th>Data</th><th>Ação</th><th>Registro afetado</th><th>Responsável</th></tr></thead><tbody>${AUDIT.filter(a => !u.aq || norm(a.a + ' ' + a.r).includes(norm(u.aq))).map(a => `<tr><td>${fd(a.d)} ${a.h}</td><td>${esc(a.a)}</td><td>${esc(a.r)}</td><td>${esc(a.u)}</td></tr>`).join('')}</tbody></table></div></section>`;
  return `<div class="ph"><div><h1>Configurações</h1><p>Perfil, preferências, categorias, regras de categoria, notificações e segurança.</p></div></div>${tabs('cfgTab2', u.tab, [['perfil', 'Perfil e preferências'], ['cats', 'Categorias'], ['regras', 'Regras de categoria', RULES.length], ['notif', 'Notificações'], ['seg', 'Segurança e privacidade']])}${body}`;
}
const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');
ACT.cfgTab = d => { UI.cfg.tab = d.v; go('configuracoes'); };
ACT.cfgTab2 = d => { UI.cfg.tab = d.v; render(); };
ACT.cfgSave = () => {
  const v = Object.fromEntries(new FormData($('#cfgForm'))); if (!v.nome.trim()) { toast('Informe o nome.'); return; }
  const ch = ['base', 'fmtData', 'loc', 'tema'].filter(k => SETTINGS[k] !== v[k]);
  Object.assign(SETTINGS, { nome: v.nome.trim(), email: v.email, base: v.base, fmtData: v.fmtData, loc: v.loc, tema: v.tema });
  applyTheme(); profileUpd(); log('Preferências alteradas', ch.join(', ') || 'perfil'); toast('Preferências salvas.' + (ch.includes('base') ? ` Totais agora em ${v.base}.` : '')); render();
};
ACT.cfgFoto = (d, el) => {
  const f = el.files[0]; if (!f) return; el.value = '';
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => { const s = 256, k = Math.min(1, s / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); SETTINGS.foto = c.toDataURL('image/jpeg', 0.85); profileUpd(); render(); };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Não foi possível ler a imagem.'); };
  img.src = url;
};
ACT.cfgFotoDel = () => { SETTINGS.foto = ''; profileUpd(); render(); };
ACT.cfgNotif = (d, el) => { SETTINGS.notif[d.k] = el.checked; log('Notificações', `${d.k} ${el.checked ? 'ativado' : 'desativado'}`); badgeUpd(); };
ACT.cfgMin = (d, el) => { SETTINGS.saldoMin = nval(el.value) || 0; badgeUpd(); };
ACT.audQ = (d, el) => { UI.cfg.aq = el.value; keepFocus('audq', render); };
ACT.dataExp = async () => { try { await downloadBackup(); toast('Backup baixado.'); } catch (e) { toast('Não foi possível gerar o backup: ' + e.message); } };
/* Ações que trocam todos os dados: o modal só fecha quando o servidor confirma */
function dataModal({ title, okLabel, body, conf, run, done }) {
  modal({ title, okLabel, danger: true, cancel: 'Voltar', body: body + (conf ? F(`Digite ${conf} para confirmar`, 'conf', { req: true }) : ''),
    ok: (v, f, dl) => {
      if (conf && v.conf !== conf) return `Digite ${conf} em maiúsculas.`;
      const b = dl.querySelector('footer .pri'), p = dl.querySelector('.ferr'); b.disabled = true; b.textContent = 'Aguarde…'; p.hidden = true;
      run().then(() => { dl.close(); toast(done); }).catch(e => { b.disabled = false; b.textContent = okLabel; p.textContent = e.message; p.hidden = false; });
      return true;
    } });
}
ACT.dataDel = () => dataModal({ title: 'Apagar todos os dados', okLabel: 'Apagar tudo', conf: 'EXCLUIR', done: 'Todos os dados foram apagados.', run: deleteAll,
  body: `<p style="margin-top:0">Contas, cartões, transações, metas, orçamentos, investimentos, contas a pagar, documentos enviados e histórico serão apagados de forma definitiva. As preferências voltam ao padrão e as categorias básicas são recriadas.</p><div class="callout err">Não dá para desfazer. Se quiser guardar uma cópia, baixe o backup antes.</div>` });
ACT.dataDemo = () => dataModal({ title: 'Carregar dados de exemplo', okLabel: 'Substituir pelos dados de exemplo', conf: T.length || ACCOUNTS.length ? 'SUBSTITUIR' : '', done: 'Dados de exemplo carregados.', run: loadDemo,
  body: `<p style="margin-top:0">Carrega seis meses de movimentações fictícias (contas, cartões, metas, orçamentos, investimentos e contas a pagar) para conhecer o app.</p>${T.length || ACCOUNTS.length ? '<div class="callout err">Tudo o que está registrado agora será substituído. Baixe um backup antes se quiser guardar.</div>' : ''}` });
ACT.dataRest = (d, el) => {
  const f = el.files[0]; el.value = ''; if (!f) return;
  dataModal({ title: 'Restaurar backup', okLabel: 'Restaurar', done: 'Backup restaurado.', run: () => restoreBackup(f),
    body: `<p style="margin-top:0">Os dados atuais serão substituídos pelo conteúdo de <b>${esc(f.name)}</b>. Os arquivos de documentos não fazem parte do backup.</p>` });
};
ACT.catEdit = d => {
  const c = d.id ? CATS.find(x => x.id === d.id) : null;
  modal({ title: c ? 'Editar categoria' : 'Nova categoria', body: `<div class="fields">${F('Nome', 'nome', { val: c?.nome, req: true })}${F('Classificação', 'tipo', { val: c?.tipo || 'despesa', opts: [['receita', 'Receita'], ['despesa', 'Despesa'], ['outro', 'Outra (não entra em receitas/despesas)']] })}${F('Cor', 'c', { val: c?.c ?? 2, opts: Array.from({ length: 12 }, (_, i) => [i, 'Cor ' + (i + 1)]) })}${F('Subcategorias (separadas por vírgula)', 'subs', { val: c?.subs.join(', '), full: true })}</div>`,
    ok: v => { if (!v.nome.trim()) return 'Informe o nome.'; const o = { nome: v.nome.trim(), tipo: v.tipo, c: +v.c, subs: v.subs.split(',').map(s => s.trim()).filter(Boolean) };
      if (c) { if (c.tipo !== o.tipo && SYS_CATS.includes(c.id)) return 'Esta categoria é usada pelas regras do sistema e não pode mudar de classificação.'; if (c.tipo !== o.tipo && T.some(t => t.cat === c.id)) return 'Não é possível mudar a classificação de uma categoria com lançamentos. Crie outra e reclassifique.'; Object.assign(c, o); } else CATS.push({ id: uid('cat'), ...o }); log(c ? 'Categoria editada' : 'Categoria criada', o.nome); } });
};
ACT.catArch = d => { const c = CATS.find(x => x.id === d.id); c.arq = !c.arq; log(c.arq ? 'Categoria arquivada' : 'Categoria reativada', c.nome); render(); };
ACT.catDelete = d => { const c = CATS.find(x => x.id === d.id); if (T.some(t => t.cat === c.id) || SYS_CATS.includes(c.id)) return; CATS.splice(CATS.indexOf(c), 1); log('Categoria excluída', c.nome); toast('Categoria excluída.'); render(); };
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
  drawCharts(); $$('#nav a, #navmore a').forEach(a => a.getAttribute('href') === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#navmorebtn').classList.toggle('on', !NAV_MAIN.includes(id)); badgeUpd();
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
/* Menu lateral: módulos essenciais à vista; os demais ficam em "Mais" */
const NAV_MAIN = ['dashboard', 'transacoes', 'orcamentos', 'metas', 'investimentos'];
const NAV_SHORT = { transacoes: 'Transações', metas: 'Metas' };
function navMoreClose() { const m = $('#navmore'); if (m && !m.hidden) { m.hidden = true; $('#navmorebtn').setAttribute('aria-expanded', 'false'); } }
ACT.navMore = (d, btn) => {
  const m = $('#navmore'); if (!m.hidden) { navMoreClose(); return; }
  m.hidden = false; btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  if (innerWidth > 900) { m.style.left = (r.right + 14) + 'px'; m.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.top + r.height / 2 - h / 2)) + 'px'; }
  else { m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; m.style.top = (r.top - h - 12) + 'px'; }
  m.querySelector('a').focus();
};
ACT.profile = () => { UI.cfg.tab = 'perfil'; go('configuracoes'); };
ACT.help = () => modal({ title: 'Ajuda e suporte', cancel: 'Fechar', wide: true, body: `<div class="g2"><div><h3>Como os números são calculados</h3><ul style="padding-left:18px;margin:0 0 14px">
  <li><b>Entradas e saídas das contas</b>: tudo o que entra e sai das contas, inclusive transferências entre contas suas e pagamento de fatura; compras no cartão, aplicações e resgates ficam de fora. É a mesma regra do "Minhas Finanças" do Banco do Brasil.</li><li><b>Receitas e despesas</b>: o que você ganhou e gastou de verdade, por categoria. Transferências entre contas próprias não são receita nem despesa.</li><li>Compra no cartão de crédito é despesa na data da compra; o pagamento da fatura não a repete.</li><li>Aporte em investimento é movimentação patrimonial, não consumo.</li><li>Metas e carteiras não aumentam o patrimônio.</li><li>Lançamentos previstos e pendentes ficam fora dos saldos até a confirmação.</li><li>Importações não duplicam lançamentos: o identificador do banco e a conciliação evitam cópias.</li></ul>
  <h3>Atalhos</h3><p class="note" style="margin:0">Use Tab para navegar e Enter para abrir itens. Gráficos mostram valores ao passar o mouse ou focar com o teclado; clique em barras e categorias para ver as transações.</p></div>
  <div><h3>O que o app faz e o que não faz</h3><ul style="padding-left:18px;margin:0;font-size:14px">
  <li>Integração bancária: só importação de extratos (OFX ou CSV de qualquer banco). O app não faz operações bancárias.</li><li>Câmbio: cotação fixa de referência (USD 5,42), com data e fonte exibidas.</li><li>Cotações de ativos: informadas pelo usuário, com data.</li><li>Metas compartilhadas: participantes registrados por nome, sem permissões.</li><li>Saúde financeira: 4 critérios com pesos iguais.</li><li>Recorrências: apenas previstas, sem pagamento automático.</li><li>Documentos: OFX, CSV, PDF, JPG e PNG até 10 MB.</li><li>Backup: exportação e restauração em JSON em Configurações; a exclusão apaga tudo de verdade.</li><li>Tributação: taxas registradas como despesa; impostos não detalhados.</li><li>Parcelamentos: parcelas iguais, uma por fatura; estorno parcial permitido.</li></ul></div></div>` });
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
  CARDS.filter(c => has(c.nome + ' ' + c.inst + ' ' + c.fim)).forEach(c => R.push({ g: 'Cartões', l: `${c.nome}${digs(c)}`, s: c.inst, f: () => { UI.cartoes.sel = c.id; go('cartoes'); } }));
  GOALS.filter(g => has(g.nome)).forEach(g => R.push({ g: 'Metas', l: g.nome, s: `${mb(goalInfo(g).res)} de ${mb(g.alvo)}`, f: () => { go('metas'); ACT.goalOpen({ id: g.id }); } }));
  const bk = HOJE.slice(0, 7); Object.keys(BUDGETS[bk]?.cats || {}).filter(c => has(catOf(c).nome)).forEach(c => R.push({ g: 'Orçamentos', l: `${catOf(c).nome} — ${fmesL(bk)}`, s: `planejado ${mb(BUDGETS[bk].cats[c])}`, f: () => go('orcamentos') }));
  [...ASSETS.map(a => ({ g: 'Investimentos', l: `${a.tk} · ${a.nome}`, t: a.tk + a.nome, s: money(a.qtd * a.cot, a.m), id: a.id }))].filter(x => has(x.t)).forEach(x => R.push({ ...x, f: () => { go('investimentos'); if (x.id) ACT.atvOpen({ id: x.id }); } }));
  [...SERIES, ...BILLS].filter(b => has(b.nome)).forEach(b => R.push({ g: 'Contas a pagar', l: b.nome, s: money(b.valor, b.m), f: () => go('pagar') }));
  NOTES.filter(n => has(`${n.titulo} ${n.texto || ''} ${n.pessoa || ''}`)).forEach(n => R.push({ g: 'Notas', l: n.titulo, s: noteMeta(n) || (n.resolvida ? 'resolvida' : 'aberta'), f: () => { go('notas'); noteDrawer(n.id); } }));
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
let enterT; function enter() { const m = $('#main'); m.classList.add('enter'); clearTimeout(enterT); enterT = setTimeout(() => m.classList.remove('enter'), 1600); }
{
  $('#nav').innerHTML = NAV.filter(n => NAV_MAIN.includes(n[0])).map(([id, l, i]) => `<a href="#${id}">${ic(i)}<span>${esc(NAV_SHORT[id] || l)}</span></a>`).join('')
    + `<button type="button" class="nb" data-act="newImp">${ic('up')}<span>Importar extrato</span></button><i class="nsep" aria-hidden="true"></i>`
    + `<button type="button" class="nb" id="navmorebtn" data-act="navMore" aria-expanded="false" aria-controls="navmore">${ic('more')}<span>Mais</span></button>`;
  const nm = document.createElement('nav'); nm.id = 'navmore'; nm.hidden = true; nm.setAttribute('aria-label', 'Mais páginas');
  nm.innerHTML = NAV.filter(n => !NAV_MAIN.includes(n[0])).map(([id, l, i]) => `<a href="#${id}">${ic(i)}${esc(l)}</a>`).join(''); document.body.append(nm);
  nm.addEventListener('click', e => { if (e.target.closest('a')) navMoreClose(); });
  document.addEventListener('click', e => { if (!e.target.closest('#navmore') && !e.target.closest('#navmorebtn')) navMoreClose(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#navmore').hidden) { navMoreClose(); $('#navmorebtn').focus(); } });
  addEventListener('resize', navMoreClose); addEventListener('scroll', navMoreClose, true);
  $('#qico').innerHTML = ic('search', 18); $('#nico').innerHTML = ic('bell'); $('#hbtn').innerHTML = ic('help');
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
  window.addEventListener('hashchange', () => { $('#main').innerHTML = '<div class="skel" aria-busy="true"><i style="width:40%;height:40px"></i><i></i><i></i><i style="height:220px"></i></div>'; setTimeout(() => { enter(); render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); }, 120); });
  let lw = 0, tmr; const ro = new ResizeObserver(() => { const w = $('#main').clientWidth; if (w === lw) return; lw = w; clearTimeout(tmr); tmr = setTimeout(() => { drawCharts(); if (DR) drawCharts(DR.el); }, 120); }); ro.observe($('#main'));
  boot();
}
