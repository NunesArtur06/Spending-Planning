/* ================= ATIVOS: histórico de valores e detalhe ================= */
/* O histórico fica no próprio ativo (a.vals), uma linha por atualização e em ordem de data:
   v = valor total, cot e qtd = cotação e quantidade, net = aplicações menos resgates feitos junto com a atualização.
   Assim, entre duas linhas: rendimento = diferença de valor − net. Valores na moeda do ativo. */
UI.atv = { tipo: '', de: '', ate: '' };
const VAL_OG = { inicial: 'primeiro valor guardado', manual: 'informado por você', importacao: 'importação', movimento: 'movimentação' };
const ATV_TIPOS = { aporte: 'Aplicação', compra: 'Compra', resgate: 'Resgate', venda: 'Venda', rendimento: 'Rendimento', taxa: 'Taxa ou imposto' };
const atvOf = id => ASSETS.find(a => a.id === id);
/* Ativo acompanhado pelo valor total (RDB, CDB, caixinha), sem cotação por unidade */
const porValor = a => a.qtd === 1 && (a.auto === 'importacao' || a.classe === 'Renda fixa');
const ganho = a => porValor(a) ? 'rendimento' : 'valorização';
const comSinal = (v, m) => (v > 0.005 ? '+' : '') + money(v, m);
const emMoeda = (v, a) => v / FX[a.m]; // movimentações são guardadas em reais

function valPush(a, og, net = 0, d = HOJE) {
  const u = a.vals.at(-1); a.dt = d > a.dt ? d : a.dt;
  a.vals.push({ id: uid('vl'), d: u && u.d > d ? u.d : d, h: hora(), v: r2(a.qtd * a.cot), cot: a.cot, qtd: a.qtd, net: r2(net), og });
}
/* Depois de corrigir ou excluir: a última linha é o valor atual do ativo */
function valSync(a) { const u = a.vals.at(-1); a.cot = u.cot; a.dt = u.d; }
function valChange(a, i = a.vals.length - 1) {
  if (i < 1) return null;
  const p = a.vals[i - 1], x = a.vals[i], dif = r2(x.v - p.v), net = r2(x.net || 0);
  return { de: p.v, para: x.v, dif, pct: p.v ? dif / p.v : null, net, rend: r2(dif - net), d: x.d, dAnt: p.d };
}
/* A cor fala do rendimento: resgate não é perda e aplicação não é ganho */
const valCor = c => c.rend > 0.005 ? 'up' : c.rend < -0.005 ? 'down' : '';
function valPartes(a, c) { return Math.abs(c.net) < 0.005 ? '' : `${money(Math.abs(c.net), a.m)} de ${c.net > 0 ? 'aplicação' : 'resgate'} · ${comSinal(c.rend, a.m)} de ${ganho(a)}`; }
function valCell(a) {
  const c = valChange(a); if (!c) return '<span class="sub">sem atualização ainda</span>';
  const p = valPartes(a, c);
  return `<span class="valc"><b class="${valCor(c)}">${comSinal(c.dif, a.m)}${c.pct == null ? '' : ` (${c.dif > 0 ? '+' : ''}${pct(c.pct)})`}</b><span class="sub">de ${money(c.de, a.m)} para ${money(c.para, a.m)}</span>${p ? `<span class="sub">${p}</span>` : ''}</span>`;
}

/* ---------- Atualizar, corrigir e excluir valores ---------- */
ACT.invCot = d => {
  const a = atvOf(d.id), pv = porValor(a), u = a.vals.at(-1);
  modal({ title: (pv ? 'Atualizar valor — ' : 'Atualizar cotação — ') + a.tk, okLabel: 'Atualizar', body: `<div class="fields">${F(pv ? 'Valor atual' : 'Cotação', 'cot', { type: 'number', val: a.cot, req: true, attrs: 'min="0"' })}${F('Data', 'dt', { type: 'date', val: HOJE, attrs: `max="${HOJE}"`, hint: 'Com uma data antiga, o valor entra só no histórico.' })}</div>
    <p class="note">Última atualização: <b>${money(u.v, a.m)}</b> em ${fd(u.d)}. <span id="cotd" role="status"></span></p>${pv ? '<p class="note">Informe o total que aparece no app do banco. Dinheiro novo entra por “Registrar movimentação”, para não contar como rendimento.</p>' : ''}`,
    onOpen: (dl, f) => {
      const upd = () => { const c = nval(f.elements.cot.value), dt = f.elements.dt.value, x = c >= 0 ? r2(c * a.qtd - u.v) : 0; $('#cotd', dl).textContent = !(c >= 0) ? '' : dt && dt < u.d ? 'O valor atual não muda.' : `Mudança: ${comSinal(x, a.m)}${u.v ? ` (${x > 0 ? '+' : ''}${pct(x / u.v)})` : ''}.`; };
      f.addEventListener('input', upd); upd();
    },
    ok: v => {
      const c = nval(v.cot); if (!(c > 0 || (pv && c === 0))) return pv ? 'Informe o valor atual.' : 'Informe a cotação.';
      if (!v.dt) return 'Informe a data.'; if (v.dt > HOJE) return 'A data não pode ser no futuro.';
      if (v.dt < u.d) {
        const i = a.vals.findIndex(x => x.d > v.dt), q = (a.vals[i - 1] || a.vals[i]).qtd;
        a.vals.splice(i, 0, { id: uid('vl'), d: v.dt, h: hora(), v: r2(q * c), cot: c, qtd: q, net: 0, og: 'manual' });
        log('Valor antigo registrado', `${a.tk}: ${money(q * c, a.m)} em ${fd(v.dt)}`); toast('Valor incluído no histórico. O valor atual não mudou.'); return;
      }
      log('Cotação atualizada', `${a.tk}: ${money(a.cot, a.m)} → ${money(c, a.m)}`); a.cot = c; valPush(a, 'manual', 0, v.dt); toast(pv ? 'Valor atualizado.' : 'Cotação atualizada.');
    } });
};
ACT.valEdit = d => {
  const a = atvOf(d.id), i = a.vals.findIndex(x => x.id === d.v), x = a.vals[i]; if (!x) return; const um = x.qtd === 1;
  modal({ title: 'Corrigir atualização', body: `<p style="margin-top:0">${esc(a.nome)} · ${VAL_OG[x.og] || ''} em ${fd(x.d)}</p><div class="fields">${F(um ? 'Valor' : 'Cotação', 'cot', { type: 'number', val: x.cot, req: true, attrs: 'min="0"' })}${F('Data', 'dt', { type: 'date', val: x.d, attrs: `max="${HOJE}"` })}</div>${i === a.vals.length - 1 ? '<p class="note">É a atualização mais recente: o valor atual do ativo muda junto.</p>' : ''}`,
    ok: v => {
      const c = nval(v.cot), p = a.vals[i - 1], n = a.vals[i + 1]; if (!(c >= 0)) return 'Informe o valor.'; if (!v.dt || v.dt > HOJE) return 'Informe uma data até hoje.';
      if ((p && v.dt < p.d) || (n && v.dt > n.d)) return `A data precisa ficar ${p && n ? `entre ${fd(p.d)} e ${fd(n.d)}` : p ? `a partir de ${fd(p.d)}` : `até ${fd(n.d)}`}, para não trocar a ordem do histórico.`;
      log('Valor corrigido', `${a.tk} em ${fd(x.d)}: ${money(x.v, a.m)} → ${money(c * x.qtd, a.m)}`);
      Object.assign(x, { cot: c, v: r2(c * x.qtd), d: v.dt }); valSync(a); toast('Atualização corrigida.');
    } });
};
const valDelOk = (a, x) => a.vals.length > 1 && (x.og === 'manual' || x.og === 'inicial');
ACT.valDel = d => {
  const a = atvOf(d.id), x = a.vals.find(y => y.id === d.v); if (!x || !valDelOk(a, x)) return; const ult = x === a.vals.at(-1), p = a.vals.at(-2);
  modal({ title: 'Excluir atualização', okLabel: 'Excluir', danger: true, cancel: 'Voltar', body: `<p style="margin-top:0">Excluir o valor de <b>${money(x.v, a.m)}</b> de ${fd(x.d)} do histórico de ${esc(a.nome)}?${ult ? ` O valor atual volta para <b>${money(p.v, a.m)}</b>.` : ' O valor atual não muda.'}</p>`,
    ok: () => { a.vals.splice(a.vals.indexOf(x), 1); valSync(a); log('Valor excluído', `${a.tk}: ${money(x.v, a.m)} em ${fd(x.d)}`); toast('Atualização excluída.'); } });
};

/* ---------- Movimentações de um ativo ---------- */
const atvMovs = a => INV_MOVS.filter(m => m.ativo === a.id).sort((x, y) => y.d.localeCompare(x.d));
/* Quanto a movimentação muda no total aplicado; na venda sai o custo das unidades, não o preço */
const movCusto = (a, m) => ['aporte', 'compra'].includes(m.tipo) ? emMoeda(Math.abs(m.v), a) : m.tipo === 'resgate' ? -emMoeda(Math.abs(m.v), a) : m.tipo === 'venda' ? -(m.custo ?? (m.qtd || 0) * a.pm) : 0;
function atvResumo(a) {
  const M = atvMovs(a), custo = r2(a.qtd * a.pm), apl = r2(sum(M, m => Math.max(0, movCusto(a, m)))), res = r2(-sum(M, m => Math.min(0, movCusto(a, m))));
  return { M, custo, apl, res, ini: r2(custo - apl + res), rec: sum(M.filter(m => m.tipo === 'rendimento'), m => Math.abs(m.v)), valor: r2(a.qtd * a.cot) };
}
/* Valor e total aplicado de um ativo no fim do dia d, em reais/moeda base.
   Com valores guardados: o último até d, mais o que foi aplicado ou resgatado depois dele.
   Antes do primeiro valor guardado é estimativa: o aplicado na época mais o rendimento que o ativo já tinha, repartido pelo
   dinheiro aplicado e pelo tempo. Se a posição é anterior às movimentações, não dá para repartir: o rendimento fica constante. */
const x0 = v => Math.max(0, r2(v));
const fluxo = (a, m) => ['aporte', 'compra'].includes(m.tipo) ? emMoeda(Math.abs(m.v), a) : ['resgate', 'venda'].includes(m.tipo) ? -emMoeda(Math.abs(m.v), a) : 0;
function atvEm(a, d, M = atvMovs(a)) {
  const custo = a.qtd * a.pm, ini = M.at(-1), aplEm = x => a.auto === 'importacao' && ini?.tipo === 'aporte' && x < ini.d ? 0 : Math.max(0, custo - sum(M.filter(m => m.d > x), m => movCusto(a, m)));
  const apl = aplEm(d); if (d >= HOJE) return { v: a.qtd * a.cot, apl };
  const u = a.vals.filter(x => x.d <= d).at(-1); if (u) return { v: r2(Math.max(0, u.v + sum(M.filter(m => m.d > u.d && m.d <= d), m => fluxo(a, m)))), apl };
  const p = a.vals[0], G = p.v - aplEm(p.d); if (!ini || aplEm(addD(ini.d, -1)) > 0.005) return { v: x0(apl + G), apl };
  const ate = x => { const D = [...new Set(M.map(m => m.d))].filter(y => y < x).sort(); return sum(D, (y, i) => aplEm(y) * dDiff(y, D[i + 1] || x)); }, tot = ate(p.d);
  return { v: x0(apl + G * (d < ini.d ? 0 : tot ? ate(d) / tot : 1)), apl };
}
const passo = (f, to) => { const n = dDiff(f, to); return n <= 45 ? 'dia' : n <= 125 ? 'semana' : 'mes'; };
const atvIni = (a, M) => [a.vals[0].d, ...M.map(m => m.d)].sort()[0];
function atvSerie(a, R) {
  const ini = atvIni(a, R.M), b = passo(ini, HOJE), ks = bucketKeys(ini, HOJE, b), P = ks.map(k => atvEm(a, bucketRange(k, b, ini, HOJE)[1], R.M));
  return { labels: ks.map(k => bucketLabel(k, b)), valor: P.map(p => r2(p.v)), apl: P.map(p => r2(p.apl)) };
}

/* ---------- Evolução da carteira ---------- */
const CART_PER = [['1m', '1 mês'], ['3m', '3 meses'], ['6m', '6 meses'], ['1a', '1 ano'], ['tudo', 'Tudo']];
ACT.invPer = d => { UI.inv.per = d.v; render(); };
function cartEm(A, d) { let v = 0, apl = 0; for (const [a, M] of A) { const x = atvEm(a, d, M); v += conv(x.v, a.m); apl += conv(x.apl, a.m); } return { v: r2(v), apl: r2(apl) }; }
/* Série do gráfico e a conta do período: valor no início + aplicado − resgatado + rendimento = valor de hoje */
function carteira(L, per) {
  const A = L.map(a => [a, atvMovs(a)]), prim = A.map(([a, M]) => atvIni(a, M)).sort()[0] || HOJE;
  const n = { '1m': 1, '3m': 3, '6m': 6, '1a': 12 }[per], f0 = n ? addM(HOJE, -n) : '', tudo = f0 <= prim, f = tudo ? addD(prim, -1) : f0, i0 = cartEm(A, f), ini = tudo && i0.v < 0.005 ? prim : f;
  const b = passo(ini, HOJE), ks = bucketKeys(ini, HOJE, b), P = ks.map(k => ({ ...cartEm(A, bucketRange(k, b, ini, HOJE)[1]), d: bucketRange(k, b, ini, HOJE)[1] }));
  const F = A.flatMap(([a, M]) => M.filter(m => m.d > f).map(m => ({ d: m.d, v: conv(fluxo(a, m), a.m) }))), fim = cartEm(A, HOJE);
  const ent = r2(sum(F, x => Math.max(0, x.v))), sai = r2(-sum(F, x => Math.min(0, x.v))), dif = r2(fim.v - i0.v), rend = r2(dif - ent + sai), dias = dDiff(f, HOJE) || 1;
  const pagos = r2(sum(A, ([, M]) => sum(M.filter(m => m.tipo === 'rendimento' && m.d > f), m => conv(Math.abs(m.v), 'BRL'))));
  /* Rentabilidade: cada aplicação pesa pelo tempo em que ficou investida */
  const base = i0.v + sum(F, x => x.v * dDiff(x.d, HOJE) / dias);
  const cdi = []; P.forEach((p, i) => { const de = i ? P[i - 1].d : f; cdi.push(r2((i ? cdi[i - 1] : i0.v) * 1.0089 ** (dDiff(de, p.d) / 30.4) + sum(F.filter(x => x.d > de && x.d <= p.d), x => x.v))); });
  const est = L.map(a => a.vals[0].d).sort().at(-1);
  return { f, de: ini, labels: ks.map(k => bucketLabel(k, b)), valor: P.map(p => p.v), apl: P.map(p => p.apl), cdi, v0: i0.v, v1: fim.v, ent, sai, dif, rend, pagos, rent: base > 0.005 ? (rend + pagos) / base : null, est: est > ini ? est : '' };
}
ACT.atvMov = d => { const a = atvOf(d.id); if (porValor(a)) movValor(a); else ACT.invMov({ ativo: a.id }); };
/* Aplicação e resgate de RDB, CDB e parecidos: o dinheiro sai de uma conta (ou volta para ela) e muda o valor do ativo */
function movValor(a) {
  if (needAcc(1, 'registrar uma movimentação')) return;
  modal({ title: 'Registrar movimentação — ' + a.tk, okLabel: 'Registrar', body: `<div class="fields">${F('Tipo', 'tipo', { opts: [['aporte', 'Aplicação (sai da conta)'], ['resgate', 'Resgate (volta para a conta)'], ['rendimento', 'Rendimento pago na conta'], ['taxa', 'Taxa ou imposto']] })}${F('Valor', 'v', { type: 'number', req: true, attrs: 'min="0"' })}${F('Conta', 'conta', { val: defConta(), opts: accOpts() })}${F('Data', 'd', { type: 'date', val: HOJE, attrs: `max="${HOJE}"` })}</div>
    <p class="note">${esc(a.nome)} tem hoje ${money(a.cot, a.m)}. Se este movimento está num extrato que você vai importar, deixe a importação registrar.</p>`,
    ok: v => {
      const val = r2(nval(v.v)), m = emMoeda(val, a), h = [{ d: HOJE, h: hora(), a: 'Criado por movimentação de investimento', u: 'Você' }];
      if (!(val > 0)) return 'Informe o valor.'; if (!v.conta) return 'Escolha a conta.'; if (!v.d || v.d > HOJE) return 'Informe uma data até hoje.';
      if (v.tipo === 'aporte' && val > saldo(v.conta) + 0.005) return `Saldo insuficiente em ${accOf(v.conta).nome}.`;
      if (v.tipo === 'resgate' && m > a.cot + 0.005) return `O ativo tem ${money(a.cot, a.m)}. Atualize o valor antes de registrar um resgate maior.`;
      const t = { aporte: ['Aplicação em ', 'aporte', -val, 'invest'], resgate: ['Resgate de ', 'resgate', val, 'invest'], rendimento: ['Rendimentos ', 'receita', val, 'rend'], taxa: ['Taxa de investimento — ', 'despesa', -val, 'tarifas'] }[v.tipo];
      addT({ d: v.d, desc: t[0] + a.nome, tipo: t[1], v: t[2], conta: v.conta, cat: t[3], sub: v.tipo === 'rendimento' ? 'Juros' : '', hist: h });
      INV_MOVS.push({ id: uid('mv'), d: v.d, tipo: v.tipo, ativo: a.id, qtd: 0, v: v.tipo === 'taxa' ? -val : val, conta: v.conta, obs: '' });
      if (v.tipo === 'aporte') { a.pm = r2(a.pm + m); a.cot = r2(a.cot + m); valPush(a, 'movimento', m, v.d); }
      if (v.tipo === 'resgate') { a.pm = r2(Math.max(0, a.pm - m)); a.cot = r2(Math.max(0, a.cot - m)); valPush(a, 'movimento', -m, v.d); }
      log('Movimentação de investimento', `${ATV_TIPOS[v.tipo]} ${a.tk} — ${mb(val)}`); toast('Movimentação registrada.');
    } });
}

/* ---------- Detalhe ---------- */
ACT.atvOpen = d => { UI.atv = { tipo: '', de: '', ate: '' }; atvDrawer(d.id); };
ACT.atvF = (d, el) => { if (el.type === 'date' && el.value && el.value < '1900') return; UI.atv[el.name] = el.value; keepFocus(el.id, refreshDrawer); };
function atvDrawer(id) {
  drawer('Investimento', () => {
    const a = atvOf(id); if (!a) return empty('Investimento não encontrado');
    const R = atvResumo(a), u = UI.atv, dif = r2(R.valor - R.custo), c = valChange(a), S = atvSerie(a, R), m = v => money(v, a.m), pv = porValor(a);
    const L = R.M.filter(x => (!u.tipo || x.tipo === u.tipo) && (!u.de || x.d >= u.de) && (!u.ate || x.d <= u.ate)), tipos = [...new Set(R.M.map(x => x.tipo))];
    CH.set('atvev', el => lines(el, { labels: S.labels, series: [{ name: 'Valor', color: 'var(--hero)', vals: S.valor }, { name: 'Total aplicado', color: 'var(--cmp)', vals: S.apl, dash: true }], fmt: m, step: true, zero: false }));
    const sinal = x => ['resgate', 'venda', 'taxa'].includes(x.tipo) ? -Math.abs(x.v) : Math.abs(x.v);
    return `<h3 style="font:600 26px/1.15 var(--fd);letter-spacing:-.025em;margin:0 0 4px">${esc(a.nome)}</h3><p class="note" style="margin:0 0 8px">${esc([a.tk, a.classe, a.inst].filter(Boolean).join(' · '))}</p>
    <div class="big" style="font-size:38px">${m(R.valor)}</div>${a.m !== SETTINGS.base ? `<p class="note">${mb(conv(R.valor, a.m))} em ${SETTINGS.base}</p>` : ''}
    <div class="row" style="margin:12px 0 16px"><button class="btn sm pri" data-act="invCot" data-id="${esc(a.id)}">${pv ? 'Atualizar valor' : 'Atualizar cotação'}</button><button class="btn sm" data-act="atvMov" data-id="${esc(a.id)}">Registrar movimentação</button></div>
    <div class="callout" style="margin-bottom:16px">${c ? `Da última vez, em ${fd(c.d)}, foi de <b>${m(c.de)}</b> para <b>${m(c.para)}</b>: ${comSinal(c.dif, a.m)}${c.pct == null ? '' : ` (${c.dif > 0 ? '+' : ''}${pct(c.pct)})`}.${valPartes(a, c) ? ` Disso, ${valPartes(a, c).replace(' · ', ' e ')}.` : ''}` : `Primeiro valor guardado: <b>${m(a.vals[0].v)}</b> em ${fd(a.vals[0].d)}. A partir da próxima atualização, aparece aqui quanto mudou.`}</div>
    <dl class="kv"><dt>Total aplicado</dt><dd>${m(R.custo)}</dd><dt>Resultado</dt><dd class="${dif > 0.005 ? 'up' : dif < -0.005 ? 'down' : ''}">${comSinal(dif, a.m)}${R.custo ? ` (${dif > 0 ? '+' : ''}${pct(dif / R.custo)})` : ''}</dd><dt>Rendimentos recebidos</dt><dd>${mb(conv(R.rec, 'BRL'))} <span class="note">pagos em conta</span></dd>
      ${pv ? '' : `<dt>Quantidade</dt><dd>${num(a.qtd, a.qtd % 1 ? 2 : 0)} × ${m(a.cot)} <span class="note">preço médio ${m(a.pm)}</span></dd>`}<dt>Instituição</dt><dd>${esc(a.inst || '—')}</dd><dt>Última atualização</dt><dd>${fd(a.dt)}</dd></dl>
    <h3 class="gap2">Evolução</h3>${chart('atvev', CH.get('atvev'), 200)}<div class="legend"><span><span class="sw" style="background:var(--hero)"></span>Valor</span><span><span class="sw" style="background:var(--cmp)"></span>Total aplicado</span></div>
    ${a.vals.length < 2 ? '<p class="note">O gráfico ganha um ponto a cada atualização de valor.</p>' : ''}
    <h3 class="gap2">Movimentações</h3>
    ${R.M.length ? `<div class="filters"><label>Tipo<select id="atv-tipo" name="tipo" data-chg="atvF"><option value="">Todos</option>${tipos.map(t => `<option value="${t}" ${u.tipo === t ? 'selected' : ''}>${ATV_TIPOS[t]}</option>`).join('')}</select></label><label>De<input type="date" id="atv-de" name="de" data-chg="atvF" value="${u.de}"></label><label>Até<input type="date" id="atv-ate" name="ate" data-chg="atvF" value="${u.ate}"></label></div>
      <p class="note" style="margin:0 0 6px">${L.length} de ${R.M.length} ${R.M.length === 1 ? 'movimentação' : 'movimentações'}${tipos.filter(t => L.some(x => x.tipo === t)).map(t => ` · ${ATV_TIPOS[t].toLowerCase()}: ${mb(conv(sum(L.filter(x => x.tipo === t), x => Math.abs(x.v)), 'BRL'))}`).join('')}</p>
      ${L.length ? `<div class="list">${L.map(x => `<div class="li"><span><span class="t">${ATV_TIPOS[x.tipo]}</span><br><span class="s">${fd(x.d)}${x.qtd ? ' · ' + num(x.qtd, x.qtd % 1 ? 2 : 0) + ' un.' : ''}${x.conta && accOf(x.conta) ? ' · ' + esc(accOf(x.conta).nome) : ''}${x.obs ? ' · ' + esc(x.obs) : ''}</span></span><span class="n">${mb(conv(sinal(x), 'BRL'))}</span></div>`).join('')}</div>` : empty('Nenhuma movimentação com esses filtros')}
      <h3 class="gap2">De onde vem o total aplicado</h3><dl class="kv">${Math.abs(R.ini) > 0.005 ? `<dt>${R.ini < 0 ? 'Ajuste' : R.res > R.apl ? 'Rendimento já resgatado ou posição anterior ao histórico' : 'Posição inicial, antes do histórico'}</dt><dd>${m(R.ini)}</dd>` : ''}<dt>Aplicações e compras</dt><dd>${m(R.apl)}</dd><dt>Resgates e vendas${pv ? '' : ' (pelo custo)'}</dt><dd>${R.res ? '− ' : ''}${m(R.res)}</dd><dt>Total aplicado</dt><dd>${m(R.custo)}</dd></dl>`
      : '<p class="note">Nenhuma movimentação deste ativo ainda. Aplicações e resgates entram pela importação do extrato ou por “Registrar movimentação”.</p>'}
    <h3 class="gap2">Atualizações de valor</h3><div class="list">${a.vals.map((x, i) => [x, valChange(a, i)]).reverse().map(([x, k]) => `<div class="li"><span><span class="t">${m(x.v)}</span>${k ? ` <span class="${valCor(k)}">${comSinal(k.dif, a.m)}</span>` : ''}<br><span class="s">${fd(x.d)} · ${VAL_OG[x.og] || ''}${x.arq ? ' de ' + esc(x.arq) : ''}${k && valPartes(a, k) ? ' · ' + valPartes(a, k) : ''}</span></span><span class="row" style="flex-wrap:nowrap"><button class="btn link sm" data-act="valEdit" data-id="${esc(a.id)}" data-v="${esc(x.id)}" aria-label="Corrigir o valor de ${fd(x.d)}">corrigir</button>${valDelOk(a, x) ? `<button class="btn link sm" data-act="valDel" data-id="${esc(a.id)}" data-v="${esc(x.id)}" aria-label="Excluir o valor de ${fd(x.d)}">excluir</button>` : ''}</span></div>`).join('')}</div>
    ${a.vals.some(x => ['importacao', 'movimento'].includes(x.og)) ? '<p class="note">Valores que vieram de uma importação ou movimentação podem ser corrigidos. Para tirar uma importação inteira, use Desfazer em Transações → Importações.</p>' : ''}`;
  });
}
