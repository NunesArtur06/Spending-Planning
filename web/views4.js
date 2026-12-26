/* ================= EXPORTAÇÃO, REGRAS DE CATEGORIA E NOTAS ================= */

/* Aviso com um botão de ação (ex.: "Desfazer", "Sempre categorizar assim") */
function toastAct(msg, label, fn) {
  const t = document.createElement('div'); t.className = 'toast act'; t.textContent = msg;
  const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { t.remove(); fn(); };
  t.append(b); $('#toasts').append(t); setTimeout(() => t.remove(), 9000);
}
/* Executa uma ação demorada de um modal: trava o botão, mostra o erro no próprio modal e fecha ao terminar */
async function busyRun(dl, fn, label = 'Aguarde…') {
  const b = dl.querySelector('footer .pri'), bs = dl.querySelectorAll('footer .btn:not([data-close])'), p = dl.querySelector('.ferr'), t0 = b.textContent;
  bs.forEach(x => { x.disabled = true; }); b.textContent = label; p.hidden = true;
  try { await settle(); const msg = await fn(); dl.close(); if (msg) toast(msg); }
  catch (e) { p.textContent = e.message; p.hidden = false; bs.forEach(x => { x.disabled = false; }); b.textContent = t0; }
}

/* ---------- 01 · Exportar para planilha ---------- */
async function downloadPost(path, body) {
  const r = await api(path, { method: 'POST', body: JSON.stringify(body) }), blob = await r.blob();
  const name = (/filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '') || [0, 'planilha'])[1];
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return { name, n: +(r.headers.get('X-Linhas') || 0) };
}
const fmtPick = copy => `<div class="fmtp" role="radiogroup" aria-label="Formato">
  <label class="ck"><input type="radio" name="fmt" value="xlsx" checked><span><b>Planilha do Excel (.xlsx)</b><br><span class="note">Datas e valores já vêm como data e número: dá para somar e filtrar direto.</span></span></label>
  <label class="ck"><input type="radio" name="fmt" value="csv"><span><b>CSV</b><br><span class="note">Separado por ponto e vírgula, com vírgula nos decimais. Abre no Excel e no Google Planilhas.</span></span></label>
  ${copy ? `<label class="ck"><input type="radio" name="fmt" value="copy"><span><b>Copiar como CSV</b><br><span class="note">Para colar numa planilha que já está aberta.</span></span></label>` : ''}</div>`;

ACT.txExport = () => {
  const u = UI.tx;
  if (!T.length) { modal({ title: 'Nada para exportar', cancel: 'Fechar', body: '<p style="margin-top:0">Ainda não há lançamentos registrados.</p>' }); return; }
  const outros = txChips({ ...u, de: '', ate: '' }).map(x => x[1]).join(' · ');
  const range = v => v.per === 'custom' ? [v.de, v.ate] : perRange(v.per);
  const erro = v => { const [de, ate] = range(v); return v.per === 'custom' && !de && !ate ? 'Informe a data inicial ou a final.' : de && ate && de > ate ? 'A data inicial é maior que a final.' : ''; };
  modal({ title: 'Exportar transações', okLabel: 'Baixar', body: `<div class="fields">${F('Período', 'per', { val: perKey(u.de, u.ate), opts: TXPER })}${F('De', 'de', { type: 'date', val: u.de })}${F('Até', 'ate', { type: 'date', val: u.ate })}</div>
    <p style="margin:12px 0 4px" role="status"><b id="expn"></b> <span id="expp"></span></p>
    <p class="note" style="margin-top:0">${outros ? `Valem também os outros filtros da tela: ${esc(outros)}. ` : ''}O período escolhido aqui não muda a lista. A ordem é a da tela.</p>${fmtPick(false)}
    <p class="note">Colunas: data, descrição, valor, moeda, tipo, categoria, subcategoria, conta ou cartão, status, parcela e observações.</p>`,
    onOpen: (dl, f) => {
      const lab = n => f.elements[n].closest('label');
      const upd = () => {
        const v = Object.fromEntries(new FormData(f)), e = erro(v), [de, ate] = range(v), n = e ? 0 : txFiltered({ de, ate }).length;
        lab('de').hidden = lab('ate').hidden = v.per !== 'custom';
        $('#expn', dl).textContent = e || (n ? `${n} ${n === 1 ? 'lançamento' : 'lançamentos'}` : 'Nenhum lançamento nesse período');
        $('#expp', dl).textContent = e || !(de || ate) ? '' : '· ' + (de && ate ? `${fd(de)} a ${fd(ate)}` : de ? `a partir de ${fd(de)}` : `até ${fd(ate)}`);
        dl.querySelector('.ferr').hidden = true;
      };
      f.addEventListener('input', upd); upd();
    },
    ok: (v, f, dl) => {
      const e = erro(v); if (e) return e;
      const [de, ate] = range(v); if (!txFiltered({ de, ate }).length) return 'Nenhum lançamento nesse período com os filtros da tela. Escolha outro período ou limpe os filtros.';
      const filtros = { ...Object.fromEntries(Object.keys(TXF0).map(k => [k, u[k]])), de, ate };
      busyRun(dl, async () => { const r = await downloadPost('/export/transacoes', { formato: v.fmt, filtros, ordem: { sort: u.sort, dir: u.dir } }); return `Arquivo ${r.name} baixado com ${r.n} ${r.n === 1 ? 'lançamento' : 'lançamentos'}.`; }, 'Gerando…'); return true;
    } });
};

/* Tabela já montada pela tela (primeira linha = cabeçalho) → planilha */
function colTypes(rows) {
  return rows[0].map((h, i) => {
    const vals = rows.slice(1).map(r => r[i]).filter(x => x !== '' && x != null);
    if (vals.length && vals.every(x => typeof x === 'number')) return 'numero';
    if (vals.length && vals.every(x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x))) return 'data';
    return 'texto';
  });
}
function exportTable({ nome, titulo, meta = [], rows, copy }) {
  const tipos = colTypes(rows), colunas = rows[0].map((h, i) => ({ nome: String(h).charAt(0).toUpperCase() + String(h).slice(1), tipo: tipos[i] }));
  modal({ title: 'Exportar · ' + titulo, okLabel: 'Baixar', body: `<p style="margin-top:0"><b>${rows.length - 1} linhas</b>${meta.length ? ' · ' + esc(meta.map(m => m.join(': ')).join(' · ')) : ''}</p>
    <p class="note">O título, a data de geração e os parâmetros vão no topo do arquivo.</p>${fmtPick(!!copy)}`,
    ok: (v, f, dl) => {
      if (v.fmt === 'copy') { copy(); return; }
      busyRun(dl, async () => { const r = await downloadPost('/export/tabela', { formato: v.fmt, nome, titulo, meta, colunas, linhas: rows.slice(1) }); return `Arquivo ${r.name} baixado.`; }, 'Gerando…');
      return true;
    } });
}
const relBtns = () => `<button class="btn" data-act="relExport">${ic('down', 18)} Exportar</button><button class="btn" data-act="relPdf">${ic('print', 18)} PDF</button><button class="btn" data-act="relShare">Compartilhar resumo</button>`;
ACT.relExport = () => {
  const R = REL_DATA; if (!R || R.rows.length < 2) { toast('Este relatório não tem linhas para exportar.'); return; }
  exportTable({ nome: `relatorio_${norm(R.titulo).replace(/ /g, '_')}_${HOJE}`, titulo: R.titulo, meta: [['Gerado em', R.gen], ['Parâmetros', R.params], ['Valores em', SETTINGS.base]], rows: R.rows, copy: () => ACT.relCopy() });
};
function pagRows() {
  const O = obligations();
  return [['obrigação', 'tipo', 'categoria', 'vencimento', 'valor', 'pago', 'restante', 'moeda', 'conta', 'status'], ...O.map(o => [o.nome, { serie: 'recorrente', fatura: 'fatura de cartão' }[o.kind] || 'única', catOf(o.cat).nome, o.venc, r2(o.valor), r2(o.pago || 0), r2(o.rest || 0), o.m, accOf(o.conta)?.nome || '', o.st])];
}
ACT.pagExp = () => {
  const rows = pagRows(); if (rows.length < 2) { toast('Nenhuma obrigação para exportar.'); return; }
  exportTable({ nome: `contas_a_pagar_${HOJE}`, titulo: 'Contas a pagar', meta: [['Gerado em', `${fd(HOJE)} às ${hora()}`], ['Parâmetros', `todas as obrigações até ${fd(OBL_FIM)}`]], rows, copy: () => copyText(toCSV(rows), `${rows.length - 1} obrigações copiadas em CSV.`) });
};

/* PDF do relatório: impressão do navegador ("Salvar como PDF"), com layout próprio para papel */
ACT.relPdf = () => {
  const R = REL_DATA, p = document.createElement('div'); p.className = 'print-only prt';
  p.innerHTML = `<b>${esc(R ? R.titulo : 'Relatório')}</b><span>Gerado em ${esc(R ? R.gen : fd(HOJE))}${R ? ' · ' + esc(R.params) : ''} · valores em ${esc(SETTINGS.base)}</span>`;
  $$('.prt').forEach(x => x.remove()); $('#main').prepend(p); window.print();
};
addEventListener('beforeprint', () => {
  const r = document.documentElement; r.dataset.ptheme = r.dataset.theme || ''; r.dataset.theme = 'light';
  document.body.classList.add('printing');
  $$('#main details').forEach(d => { if (!d.open) { d.open = true; d.dataset.popen = '1'; } });
  drawCharts();
});
addEventListener('afterprint', () => {
  const r = document.documentElement; if (r.dataset.ptheme) r.dataset.theme = r.dataset.ptheme; else delete r.dataset.theme; delete r.dataset.ptheme;
  document.body.classList.remove('printing'); $$('.prt').forEach(x => x.remove());
  $$('#main details[data-popen]').forEach(d => { d.open = false; delete d.dataset.popen; });
  drawCharts();
});

/* ---------- 02 · Regras de categoria ---------- */
const RULE_OPS = [['contem', 'contém'], ['comeca', 'começa com'], ['igual', 'é igual a']];
const rulesSorted = () => [...RULES].sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
const ruleName = r => (r.nome || '').trim() || `“${r.texto}”`;
function ruleCond(r) {
  const p = [`descrição ${RULE_OPS.find(o => o[0] === (r.op || 'contem'))[1]} “${r.texto}”`];
  if (r.valor_modo === 'exato') p.push(`valor de ${mb(r.valor)}`);
  if (r.valor_modo === 'faixa') p.push(`valor entre ${mb(r.valor_min)} e ${mb(r.valor_max)}`);
  if (r.sentido === 'entrada') p.push('só entradas'); else if (r.sentido === 'saida') p.push('só saídas');
  if (r.conta) p.push('na conta ' + (accOf(r.conta)?.nome || 'excluída'));
  if (r.cartao) p.push('no cartão ' + (cardOf(r.cartao)?.nome || 'excluído'));
  return p.join(' · ');
}
function ruleActs(r) {
  if (r.ignorar) return 'não importar (ignorar)';
  const p = [];
  if (r.cat) p.push('categoria ' + catOf(r.cat).nome + (r.sub ? ' › ' + r.sub : ''));
  if ((r.nome_padrao || '').trim()) p.push(`renomear para “${r.nome_padrao.trim()}”`);
  if ((r.tag || '').trim()) p.push('tag ' + r.tag.trim());
  if (r.graf === false) p.push('fora dos gráficos');
  return p.join(' · ');
}
function vRegras() {
  const L = rulesSorted(), fora = {}; for (const r of foraGraf().values()) fora[r.id] = (fora[r.id] || 0) + 1;
  return `<div class="row sp" style="margin-bottom:12px;align-items:flex-start"><div class="callout" style="flex:1 1 420px;max-width:760px">As regras valem <b>na ordem da lista</b>: a primeira regra ativa que bater decide. Elas agem na importação (na prévia você ainda pode mudar cada linha). Para os lançamentos que já existem, use <b>Aplicar aos existentes</b>, que mostra antes o que vai mudar e pode ser desfeito.</div>
    <button class="btn pri" data-act="ruleNew">${ic('plus', 18)} Nova regra</button></div>
  ${L.length ? `<div class="rules" role="list">${L.map((r, i) => `<div class="rule ${r.ativo === false ? 'off' : ''}" role="listitem" draggable="true" data-rule="${esc(r.id)}">
    <span class="grip" title="Arraste para mudar a ordem" aria-hidden="true">${ic('grip', 18)}</span><span class="rn">${i + 1}</span>
    <div class="rb"><span><b>${esc(ruleName(r))}</b> ${r.sugerir ? '<span class="pill">só sugere</span>' : ''}${r.ativo === false ? ' <span class="pill">desativada</span>' : ''}</span>
      <span class="s">Se ${esc(ruleCond(r))}</span><span class="s">→ ${esc(ruleActs(r))}</span>
      <span class="s">Usada ${r.usos || 0} ${r.usos === 1 ? 'vez' : 'vezes'}${r.ultimo_uso ? ' · última na importação de ' + fd(r.ultimo_uso) : ''}${r.ultima ? ` · aplicada a ${r.ultima.n} lançamentos em ${fd(r.ultima.d)}` : ''}${r.graf === false && !r.ignorar ? ` · ${fora[r.id] || 0} ${fora[r.id] === 1 ? 'lançamento' : 'lançamentos'} fora dos gráficos` : ''}</span></div>
    <div class="row ra"><label class="ck" style="min-height:32px"><input type="checkbox" data-chg="ruleOn" data-id="${esc(r.id)}" ${r.ativo === false ? '' : 'checked'}> Ativa</label>${r.ignorar ? '' : `<label class="ck" style="min-height:32px"><input type="checkbox" data-chg="ruleGraf" data-id="${esc(r.id)}" ${r.graf === false ? '' : 'checked'}> Nos gráficos</label>`}
      <button class="btn sm" data-act="ruleMove" data-id="${esc(r.id)}" data-d="-1" aria-label="Subir a regra ${esc(ruleName(r))}" ${i ? '' : 'disabled'}>↑</button><button class="btn sm" data-act="ruleMove" data-id="${esc(r.id)}" data-d="1" aria-label="Descer a regra ${esc(ruleName(r))}" ${i < L.length - 1 ? '' : 'disabled'}>↓</button>
      <button class="btn sm" data-act="ruleEdit" data-id="${esc(r.id)}">Editar</button><button class="btn sm" data-act="ruleApply" data-id="${esc(r.id)}">Aplicar aos existentes</button>
      ${r.ultima ? `<button class="btn sm" data-act="ruleUndo" data-id="${esc(r.id)}">Desfazer</button>` : ''}<button class="btn sm danger" data-act="ruleDel" data-id="${esc(r.id)}">Excluir</button></div></div>`).join('')}</div>`
    : empty('Nenhuma regra ainda', 'Crie uma regra aqui ou, ao trocar a categoria de um lançamento, clique em “Sempre categorizar assim”.')}`;
}
/* Texto de regra a partir de uma descrição: um trecho contínuo dela (a regra procura o trecho inteiro),
   sem as palavras genéricas do começo e parando em datas, parcelas, códigos e números */
const RULE_STOP = new Set(['compra', 'no', 'na', 'debito', 'credito', 'pix', 'pagamento', 'transferencia', 'enviada', 'recebida', 'pelo', 'de', 'do', 'da', 'dos', 'das', 'com', 'cartao', 'para', 'em', 'parcela', 'ltda', 'sa', 'me', 'env', 'deb', 'aut']);
function ruleTextFrom(s) {
  const w = norm(String(s || '').replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, ' 0 ').replace(/parcela\s*\d+\s*(de|\/)\s*\d+/gi, ' 0 ')).split(' ');
  const out = []; let fortes = 0;
  for (const x of w) {
    if (/\d/.test(x) || x.length < 2) { if (fortes) break; continue; }
    if (!fortes && RULE_STOP.has(x)) continue;
    out.push(x); if (!RULE_STOP.has(x) && ++fortes === 3) break;
  }
  while (out.length && RULE_STOP.has(out.at(-1))) out.pop();
  return out.join(' ');
}
function ruleFrom(v) {
  const num2 = x => { const n = nval(x); return isFinite(n) ? r2(Math.abs(n)) : null; };
  const [ot, oid] = (v.origem || ':').split(':');
  return { nome: v.nome.trim(), op: v.op, texto: v.texto.trim(), valor_modo: v.valor_modo, valor: v.valor_modo === 'exato' ? num2(v.valor) : null,
    valor_min: v.valor_modo === 'faixa' ? num2(v.valor_min) : null, valor_max: v.valor_modo === 'faixa' ? num2(v.valor_max) : null,
    conta: ot === 'a' ? oid : '', cartao: ot === 'k' ? oid : '', sentido: v.sentido, ignorar: !!v.ignorar,
    cat: v.ignorar ? '' : v.cat, sub: v.ignorar || !v.cat ? '' : v.sub.trim(), nome_padrao: v.ignorar ? '' : v.nome_padrao.trim(), tag: v.ignorar ? '' : v.tag.trim(),
    sugerir: !!v.sugerir, ativo: !!v.ativo, graf: !!v.ignorar || !!v.graf };
}
function ruleErr(o) {
  if (norm(o.texto).length < 2) return 'Informe o texto da descrição (pelo menos 2 letras ou números).';
  if (o.valor_modo === 'exato' && !(o.valor > 0)) return 'Informe o valor exato.';
  if (o.valor_modo === 'faixa' && (o.valor_min == null || o.valor_max == null)) return 'Informe o valor mínimo e o máximo.';
  if (o.valor_modo === 'faixa' && o.valor_min > o.valor_max) return 'O valor mínimo é maior que o máximo.';
  if (!o.ignorar && !o.cat && !o.nome_padrao && !o.tag && o.graf) return 'Escolha pelo menos uma ação: categoria, nome padrão, tag, ignorar ou tirar dos gráficos.';
  return '';
}
function ruleForm(r, pre = {}) {
  const x = { op: 'contem', sentido: 'ambos', valor_modo: '', ativo: true, ...pre, ...(r || {}) };
  const origem = x.conta ? 'a:' + x.conta : x.cartao ? 'k:' + x.cartao : '';
  const subs = [...new Set(CATS.flatMap(c => c.subs || []))];
  let feita = r ? r.id : null; // depois de criada, tentar de novo não cria outra
  const salvar = o => {
    const at = feita && RULES.find(x => x.id === feita);
    if (at) { Object.assign(at, o); log('Regra editada', `${ruleName(at)} → ${ruleActs(at)}`); return at.id; }
    const nr = { id: uid('rg'), ...o, ordem: Math.max(0, ...RULES.map(x => x.ordem || 0)) + 1, usos: 0 };
    RULES.push(nr); log('Regra criada', `${ruleName(nr)} → ${ruleActs(nr)}`); return feita = nr.id;
  };
  modal({ title: r ? 'Editar regra' : 'Nova regra', wide: true, okLabel: r ? 'Salvar regra' : 'Criar regra', body: `<h3 style="margin:0 0 8px">Quando</h3><div class="fields">
    ${F('A descrição', 'op', { val: x.op, opts: RULE_OPS })}${F('Texto', 'texto', { val: x.texto || '', req: true, hint: 'Maiúsculas, acentos e pontuação não importam. Vale o nome do lançamento e o texto original do banco.' })}
    ${F('Valor', 'valor_modo', { val: x.valor_modo || '', opts: [['', 'Qualquer valor'], ['exato', 'Valor exato'], ['faixa', 'Entre dois valores']] })}${F('Valor exato', 'valor', { type: 'number', val: x.valor ?? '', attrs: 'min="0"' })}${F('De', 'valor_min', { type: 'number', val: x.valor_min ?? '', attrs: 'min="0"' })}${F('Até', 'valor_max', { type: 'number', val: x.valor_max ?? '', attrs: 'min="0"' })}
    ${F('Entrada ou saída', 'sentido', { val: x.sentido, opts: [['ambos', 'As duas'], ['saida', 'Só saídas (gastos)'], ['entrada', 'Só entradas']] })}
    ${F('Conta ou cartão', 'origem', { val: origem, opts: [['', 'Qualquer conta ou cartão'], ...ACCOUNTS.filter(a => a.st !== 'arquivada').map(a => ['a:' + a.id, 'Conta ' + a.nome]), ...CARDS.map(c => ['k:' + c.id, `Cartão ${c.nome}${digs(c)}`])] })}</div>
    <h3 style="margin:16px 0 8px">Então</h3>
    <label class="ck"><input type="checkbox" name="ignorar" ${x.ignorar ? 'checked' : ''}> Ignorar: não importar estes lançamentos</label>
    <div class="fields" id="racts">${F('Categoria', 'cat', { val: x.cat || '', opts: [['', 'Não mudar a categoria'], ...catOpts()] })}<label class="f" for="f-sub">Subcategoria<input id="f-sub" name="sub" list="rsubl" value="${esc(x.sub || '')}"><datalist id="rsubl">${subs.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
      ${F('Nome padrão (opcional)', 'nome_padrao', { val: x.nome_padrao || '', hint: 'Troca a descrição. Ex.: “UBER *TRIP 1234” vira “Uber”.' })}${F('Tag (opcional)', 'tag', { val: x.tag || '', hint: 'Uma palavra para agrupar, ex.: trabalho.' })}</div>
    <p class="note" style="margin:4px 0 0">A categoria só vale para receitas, despesas e estornos: transferências entre contas suas, pagamentos de fatura e aplicações continuam como o sistema identificou.</p>
    <h3 style="margin:16px 0 8px">Opções</h3><div class="fields">${F('Nome da regra (opcional)', 'nome', { val: x.nome || '' })}</div>
    <label class="ck"><input type="checkbox" name="sugerir" ${x.sugerir ? 'checked' : ''}> Só sugerir na prévia da importação (você aceita linha a linha)</label>
    <label class="ck"><input type="checkbox" name="ativo" ${x.ativo !== false ? 'checked' : ''}> Regra ativa</label>
    <label class="ck"><input type="checkbox" name="graf" ${x.graf !== false ? 'checked' : ''}><span>Mostrar nos gráficos<br><span class="note">Desligado, os lançamentos que batem com a regra saem dos gráficos e totais de receita e despesa por categoria do Dashboard e dos Relatórios. Saldos, faturas e orçamentos não mudam.</span></span></label>
    <h3 style="margin:16px 0 4px">Lançamentos que já existem</h3>
    <div class="row" style="align-items:center"><button type="button" class="btn sm" id="rtest">Testar</button><span class="note" id="rtres" role="status">Preencha a regra para ver o que ela mudaria.</span></div><div id="rtlist"></div>`,
    onOpen: (dl, f) => {
      const lab = n => f.elements[n].closest('label'), out = $('#rtres', dl), list = $('#rtlist', dl);
      const upd = () => { const m = f.elements.valor_modo.value; lab('valor').hidden = m !== 'exato'; lab('valor_min').hidden = lab('valor_max').hidden = m !== 'faixa'; $('#racts', dl).hidden = lab('graf').hidden = f.elements.ignorar.checked; };
      const read = () => ruleFrom(Object.fromEntries(new FormData(f)));
      const chave = o => JSON.stringify({ ...o, nome: '', ativo: 1, sugerir: 0 });
      const erro = m => { const p = dl.querySelector('.ferr'); p.textContent = m; p.hidden = !m; };
      let feito = null, seq = 0, timer; // feito: a condição e as ações que a lista abaixo mostra
      const bt = document.createElement('button'), txt = r ? 'Salvar e aplicar' : 'Criar e aplicar';
      bt.type = 'button'; bt.className = 'btn'; bt.id = 'rapply'; dl.querySelector('footer .pri').before(bt);
      const conta = () => { const n = feito ? ruleIds(list).length : 0; bt.textContent = txt + (n ? ` a ${n}` : ''); };
      const testar = async () => {
        clearTimeout(timer); const my = ++seq, o = read(), e = ruleErr(o); feito = null;
        if (e) { out.textContent = e; list.innerHTML = ''; conta(); return; }
        out.textContent = 'Testando…';
        try {
          await settle(); const p = await ruleTest(o); if (my !== seq) return;
          const M = p.itens.filter(x => x.muda), J = p.itens.filter(x => !x.muda);
          out.textContent = !p.pegaria ? 'Nenhum lançamento registrado bate com esta regra. Confira o texto.' : `Pega ${p.pegaria} ${p.pegaria === 1 ? 'lançamento' : 'lançamentos'}; ${M.length ? `${M.length} ${M.length === 1 ? 'mudaria' : 'mudariam'}. Desmarque o que não quer mudar.` : 'todos já estão como a regra deixaria.'}`;
          list.innerHTML = (M.length ? rulePick(M) : '') + (J.length ? `<details class="gap"><summary class="note" style="cursor:pointer">${J.length} já ${J.length === 1 ? 'está' : 'estão'} assim</summary><div class="list rtl">${J.slice(0, 50).map(ruleItemLine).join('')}</div></details>` : '');
          feito = { chave: chave(o), M }; conta();
        } catch (err) { if (my === seq) { out.textContent = err.message; list.innerHTML = ''; conta(); } }
      };
      f.addEventListener('change', upd); upd(); conta();
      f.addEventListener('input', e => { if (e.target.closest('#rtlist')) return; erro(''); clearTimeout(timer); timer = setTimeout(() => { if (dl.isConnected && !(feito && feito.chave === chave(read()))) testar(); }, 500); });
      list.addEventListener('change', e => { rulePickAll(list, e.target); conta(); });
      $('#rtest', dl).onclick = testar;
      bt.onclick = async () => {
        const o = read(), e = ruleErr(o); if (e) { erro(e); return; }
        if (!feito || feito.chave !== chave(o)) { await testar(); if (feito && feito.M.length) erro(`Confira acima o que vai mudar e clique de novo em “${txt}”.`); if (feito && feito.M.length) list.scrollIntoView({ block: 'nearest' }); if (!feito || feito.M.length) return; }
        const ids = ruleIds(list);
        if (!feito.M.length) { erro(`Nenhum lançamento que já existe precisa mudar. Use “${r ? 'Salvar regra' : 'Criar regra'}”${o.graf ? '' : ': os gráficos já deixam de contar os que batem com ela'}.`); return; }
        if (!ids.length) { erro('Marque pelo menos um lançamento, ou use só “' + (r ? 'Salvar regra' : 'Criar regra') + '”.'); return; }
        const id = salvar(o); busyRun(dl, () => ruleApplyIds(id, ids), 'Aplicando…');
      };
      if (r || pre.autoTest) testar();
    },
    ok: v => {
      const o = ruleFrom(v), e = ruleErr(o); if (e) return e;
      const id = salvar(o);
      if (r) { toast('Regra salva.'); return; }
      toastAct('Regra criada. Ela vale nas próximas importações.', 'Aplicar aos existentes', () => ACT.ruleApply({ id }));
    } });
}
const ruleTest = regra => apiJSON('/rules/test', { method: 'POST', body: JSON.stringify({ regra, incluir_manuais: true }) });
/* Lista de lançamentos que a regra muda, para marcar e desmarcar; categoria escolhida à mão começa desmarcada */
function rulePick(M) {
  const nm = M.filter(x => x.manual).length;
  return `${nm ? `<label class="ck"><input type="checkbox" data-incl> Incluir também ${nm === 1 ? 'o lançamento' : `os ${nm} lançamentos`} em que você escolheu a categoria à mão</label>` : ''}
    <div class="list rtl">${M.map(x => `<label class="li ck" style="display:grid;grid-template-columns:auto minmax(0,1fr) auto"><input type="checkbox" name="rid" value="${esc(x.id)}" ${x.manual ? 'data-man="1"' : 'checked'}><span><span class="t">${esc(x.desc)}</span><br><span class="s">${fd(x.d)} · ${esc(ruleChange(x))}${x.manual ? ' · categoria escolhida à mão' : ''}</span></span><span class="n">${money(x.v, x.m)}</span></label>`).join('')}</div>`;
}
const rulePickAll = (root, el) => { if (el.dataset.incl != null) root.querySelectorAll('input[data-man]').forEach(i => { i.checked = el.checked; }); };
const ruleIds = root => [...root.querySelectorAll('input[name=rid]:checked')].map(i => i.value);
async function ruleApplyIds(id, ids) {
  const res = await apiJSON(`/rules/${encodeURIComponent(id)}/apply`, { method: 'POST', body: JSON.stringify({ incluir_manuais: true, ids }) });
  await reload();
  toastAct(`${res.alterados} ${res.alterados === 1 ? 'lançamento alterado' : 'lançamentos alterados'} pela regra.`, 'Desfazer', () => ACT.ruleUndo({ id }, null, null, true));
}
function ruleChange(x) {
  const a = x.antes, d = x.depois, p = [];
  if (d.st !== a.st) p.push('vira cancelado');
  if (d.cat !== a.cat || (d.sub || '') !== (a.sub || '')) p.push(`${catOf(a.cat).nome}${a.sub ? ' › ' + a.sub : ''} → ${catOf(d.cat).nome}${d.sub ? ' › ' + d.sub : ''}`);
  if (d.desc !== a.desc) p.push(`nome → “${d.desc}”`);
  if (JSON.stringify(d.tags || []) !== JSON.stringify(a.tags || [])) p.push('tag ' + (d.tags || []).filter(t => !(a.tags || []).includes(t)).join(', '));
  return p.join(' · ') || 'já está assim';
}
const ruleItemLine = x => `<div class="li"><span><span class="t">${esc(x.desc)}</span><br><span class="s">${fd(x.d)} · ${esc(ruleChange(x))}${x.manual ? ' · categoria escolhida à mão' : ''}</span></span><span class="n">${money(x.v, x.m)}</span></div>`;

ACT.ruleNew = () => ruleForm(null);
ACT.ruleEdit = d => ruleForm(RULES.find(r => r.id === d.id));
ACT.ruleOn = (d, el) => { const r = RULES.find(x => x.id === d.id); r.ativo = el.checked; log(el.checked ? 'Regra ativada' : 'Regra desativada', ruleName(r)); commit(); };
ACT.ruleGraf = (d, el) => { const r = RULES.find(x => x.id === d.id); r.graf = el.checked; log(el.checked ? 'Regra volta aos gráficos' : 'Regra fora dos gráficos', ruleName(r)); commit(); };
function ruleRenumber(L) { L.forEach((r, i) => { r.ordem = i + 1; }); }
ACT.ruleMove = d => { const L = rulesSorted(), i = L.findIndex(r => r.id === d.id), j = i + +d.d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; ruleRenumber(L); log('Ordem das regras', `${ruleName(L[j])} agora é a ${j + 1}ª`); commit(); };
function ruleReorder(from, to) {
  if (from === to) return; const L = rulesSorted(), i = L.findIndex(r => r.id === from), j = L.findIndex(r => r.id === to); if (i < 0 || j < 0) return;
  const [r] = L.splice(i, 1); L.splice(j, 0, r); ruleRenumber(L); log('Ordem das regras', `${ruleName(r)} agora é a ${j + 1}ª`); commit();
}
let DRAG_RULE = null;
document.addEventListener('dragstart', e => { const r = e.target.closest && e.target.closest('[data-rule]'); if (!r) return; DRAG_RULE = r.dataset.rule; r.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', DRAG_RULE); });
document.addEventListener('dragover', e => { const r = DRAG_RULE && e.target.closest && e.target.closest('[data-rule]'); if (!r) return; e.preventDefault(); $$('[data-rule].over').forEach(x => x !== r && x.classList.remove('over')); r.classList.add('over'); });
document.addEventListener('drop', e => { const r = DRAG_RULE && e.target.closest && e.target.closest('[data-rule]'); if (!r) return; e.preventDefault(); const from = DRAG_RULE; DRAG_RULE = null; ruleReorder(from, r.dataset.rule); });
document.addEventListener('dragend', () => { DRAG_RULE = null; $$('[data-rule]').forEach(x => x.classList.remove('drag', 'over')); });

ACT.ruleDel = d => {
  const r = RULES.find(x => x.id === d.id);
  modal({ title: 'Excluir regra', okLabel: 'Excluir', danger: true, cancel: 'Voltar', body: `<p style="margin-top:0">Excluir a regra <b>${esc(ruleName(r))}</b>? Os lançamentos que ela já alterou continuam como estão${r.ultima ? ' (e não será mais possível desfazer a última aplicação)' : ''}.</p>`,
    ok: () => { RULES.splice(RULES.indexOf(r), 1); ruleRenumber(rulesSorted()); log('Regra excluída', ruleName(r)); toast('Regra excluída.'); } });
};
ACT.ruleApply = async d => {
  const r = RULES.find(x => x.id === d.id); if (!r) return;
  let p;
  try { await settle(); p = await ruleTest(r); }
  catch (e) { toast(e.message); return; }
  const M = p.itens.filter(x => x.muda);
  if (!M.length) { modal({ title: 'Aplicar aos existentes', cancel: 'Fechar', body: `<p style="margin-top:0">${p.pegaria ? `A regra pega ${p.pegaria} lançamentos, mas todos já estão como ela deixaria.` : 'Nenhum lançamento registrado bate com esta regra.'}</p>` }); return; }
  modal({ title: 'Aplicar aos existentes · ' + ruleName(r), wide: true, okLabel: 'Aplicar', body: `<p style="margin-top:0">Se ${esc(ruleCond(r))} → ${esc(ruleActs(r))}.</p>
    <p><b>${M.length}</b> ${M.length === 1 ? 'lançamento mudaria' : 'lançamentos mudariam'}${p.pegaria > M.length ? ` (outros ${p.pegaria - M.length} já estão assim)` : ''}. Desmarque os que não quer mudar. Depois dá para desfazer.</p>${rulePick(M)}`,
    onOpen: (dl, f) => f.addEventListener('change', e => rulePickAll(f, e.target)),
    ok: (v, f, dl) => {
      const ids = ruleIds(f); if (!ids.length) return 'Marque pelo menos um lançamento.';
      busyRun(dl, () => ruleApplyIds(r.id, ids), 'Aplicando…'); return true;
    } });
};
ACT.ruleUndo = (d, el, e, direto) => {
  const r = RULES.find(x => x.id === d.id); if (!r || !r.ultima) return;
  const run = async () => { await settle(); const res = await apiJSON(`/rules/${encodeURIComponent(r.id)}/undo`, { method: 'POST' }); await reload(); return `${res.restaurados} lançamentos voltaram ao que eram.`; };
  if (direto) { run().then(toast, err => toast(err.message)); return; }
  modal({ title: 'Desfazer a regra', okLabel: 'Desfazer', cancel: 'Voltar', body: `<p style="margin-top:0">Os ${r.ultima.n} lançamentos alterados por <b>${esc(ruleName(r))}</b> em ${fd(r.ultima.d)}${r.ultima.h ? ' às ' + esc(r.ultima.h) : ''} voltam ao que eram antes (categoria, nome, tags e status).</p>`,
    ok: (v, f, dl) => { busyRun(dl, run, 'Desfazendo…'); return true; } });
};
/* "Sempre categorizar assim": regra a partir de um lançamento recategorizado */
function offerRule(txs, cat, sub = '') {
  const L = Array.isArray(txs) ? txs : [txs];
  const texts = [...new Set(L.map(t => ruleTextFrom(t.desc) || ruleTextFrom(t.banco)))];
  if (texts.length !== 1 || !texts[0] || !['receita', 'despesa', 'estorno'].includes(L[0].tipo)) return false;
  const pos = L.every(t => t.v > 0), neg = L.every(t => t.v < 0);
  toastAct(L.length > 1 ? `${L.length} lançamentos reclassificados.` : 'Categoria alterada.', 'Sempre categorizar assim', () => ruleForm(null, { texto: texts[0], cat, sub, sentido: neg ? 'saida' : pos ? 'entrada' : 'ambos', autoTest: true }));
  return true;
}
ACT.ruleFromTx = d => { const t = T.find(x => x.id === d.id); ruleForm(null, { texto: ruleTextFrom(t.desc) || ruleTextFrom(t.banco), cat: ['receita', 'despesa', 'estorno'].includes(t.tipo) ? t.cat : '', sub: t.sub || '', sentido: t.v < 0 ? 'saida' : 'entrada', autoTest: true }); };

/* ---------- 03 · Notas ---------- */
UI.notas = { f: 'abertas', q: '' };
const NOTE_IMG = ['jpg', 'jpeg', 'png'];
const plN = n => `${n} ${n === 1 ? 'nota aberta' : 'notas abertas'}`;
const noteDone = n => (n.itens || []).filter(i => i.ok).length;
function noteMeta(n) {
  const p = [];
  if (n.sentido) p.push(`${n.sentido === 'cobrar' ? 'a cobrar' : 'a pagar'}${n.pessoa ? (n.sentido === 'cobrar' ? ' de ' : ' a ') + n.pessoa : ''}`); else if (n.pessoa) p.push(n.pessoa);
  if (n.prazo) p.push((n.prazo < HOJE && !n.resolvida ? 'venceu em ' : 'até ') + fd(n.prazo));
  if ((n.itens || []).length) p.push(`${noteDone(n)} de ${n.itens.length} itens`);
  return p.join(' · ');
}
function vNotas() {
  const u = UI.notas, q = norm(u.q), ab = NOTES.filter(n => !n.resolvida);
  const cob = ab.filter(n => n.sentido === 'cobrar'), pag = ab.filter(n => n.sentido === 'pagar'), venc = ab.filter(n => n.prazo && n.prazo < HOJE);
  const F0 = { todas: () => true, abertas: n => !n.resolvida, cobrar: n => !n.resolvida && n.sentido === 'cobrar', pagar: n => !n.resolvida && n.sentido === 'pagar', concluidas: n => n.resolvida };
  const L = NOTES.filter(n => F0[u.f](n) && (!q || norm(`${n.titulo} ${n.texto || ''} ${n.pessoa || ''} ${(n.itens || []).map(i => i.t).join(' ')}`).includes(q)))
    .sort((a, b) => (b.fixada ? 1 : 0) - (a.fixada ? 1 : 0) || (a.resolvida ? 1 : 0) - (b.resolvida ? 1 : 0) || (b.d + b.id).localeCompare(a.d + a.id));
  const card = n => { const it = n.itens || [], nx = (n.anexos || []).length;
    return `<button class="ncard ${n.resolvida ? 'done' : ''}" data-act="noteOpen" data-id="${esc(n.id)}"><span class="hd"><b>${esc(n.titulo)}</b>${n.fixada ? `<span class="pin" title="Fixada no Dashboard">${ic('pin', 16)}</span>` : ''}</span>
      ${n.sentido ? `<span class="nv ${n.sentido}">${n.sentido === 'cobrar' ? '+' : '−'}${mb(n.valor)}</span>` : ''}
      ${n.texto ? `<span class="tx">${esc(n.texto)}</span>` : ''}
      ${it.length ? `<span class="nck">${it.slice(0, 3).map(i => `<span class="${i.ok ? 'done' : ''}">${i.ok ? '☑' : '☐'} ${esc(i.t)}</span>`).join('')}${it.length > 3 ? `<span class="note">+ ${it.length - 3} itens</span>` : ''}</span>` : ''}
      <span class="ft">${n.resolvida ? badge('concluída') : n.prazo && n.prazo < HOJE ? badge('vencida') : ''}<span>${esc(noteMeta(n))}</span>${nx ? `<span>${ic('clip', 14)} ${nx}</span>` : ''}</span></button>`; };
  return `<div class="ph"><div><h1>Notas</h1><p>Valores a cobrar ou a pagar, lembretes e listas. Notas não mexem nos saldos: quando o dinheiro passar de mão, transforme a nota em lançamento ou em conta a pagar.</p></div><div class="row"><button class="btn pri" data-act="noteNew">${ic('plus', 18)} Nova nota</button></div></div>
  <div class="kpis" style="margin-bottom:18px"><div class="kpi"><span class="l">A cobrar de outras pessoas</span><span class="v">${mb(sum(cob, n => n.valor || 0))}</span><span class="d">${plN(cob.length)}</span></div>
    <div class="kpi"><span class="l">A pagar a outras pessoas</span><span class="v">${mb(sum(pag, n => n.valor || 0))}</span><span class="d">${plN(pag.length)}</span></div>
    <div class="kpi"><span class="l">Com prazo vencido</span><span class="v ${venc.length ? 'down' : ''}">${venc.length}</span><span class="d">${venc.length === 1 ? 'nota aberta' : 'notas abertas'}</span></div>
    <div class="kpi"><span class="l">Fixadas no Dashboard</span><span class="v">${ab.filter(n => n.fixada).length}</span><span class="d">de ${plN(ab.length)}</span></div></div>
  <div class="filters"><label style="flex:2 1 220px;max-width:360px">Buscar<input type="search" id="notaq" data-inp="noteQ" value="${esc(u.q)}" placeholder="Título, texto, pessoa ou item"></label></div>
  ${tabs('noteF', u.f, [['abertas', 'Abertas', ab.length], ['cobrar', 'A cobrar', cob.length], ['pagar', 'A pagar', pag.length], ['concluidas', 'Concluídas', NOTES.length - ab.length], ['todas', 'Todas', NOTES.length]])}
  ${L.length ? `<div class="notes">${L.map(card).join('')}</div>` : NOTES.length ? empty('Nenhuma nota aqui', 'Mude o filtro ou a busca.') : empty('Nenhuma nota ainda', 'Anote quem te deve, o que você deve ou uma lista de coisas a fazer.')}`;
}
ACT.noteF = d => { UI.notas.f = d.v; render(); };
ACT.noteQ = (d, el) => { UI.notas.q = el.value; keepFocus('notaq', render); };
ACT.noteOpen = d => noteDrawer(d.id);
ACT.noteNew = () => noteForm(null);
ACT.noteEdit = d => noteForm(NOTES.find(n => n.id === d.id));
function noteDrawer(id) {
  drawer('Nota', () => {
    const n = NOTES.find(x => x.id === id); if (!n) return empty('Nota não encontrada', 'Ela pode ter sido excluída.');
    const it = n.itens || [], vt = n.vinculo && n.vinculo.tipo === 'tx' && T.find(t => t.id === n.vinculo.id), vb = n.vinculo && n.vinculo.tipo === 'bill' && BILLS.find(b => b.id === n.vinculo.id);
    return `<h3 style="font:600 24px/1.2 var(--fd);letter-spacing:-.02em;margin:0 0 8px">${esc(n.titulo)}</h3>
    ${n.sentido ? `<div class="big ${n.sentido === 'cobrar' ? 'up' : ''}" style="font-size:32px">${n.sentido === 'cobrar' ? '+' : '−'}${mb(n.valor)}</div>` : ''}
    <div class="row" style="margin:8px 0 14px">${n.resolvida ? badge('concluída') : badge('aberta')}${n.fixada ? ' <span class="pill">fixada no Dashboard</span>' : ''}${n.prazo ? ' ' + (n.prazo < HOJE && !n.resolvida ? badge('vencida') : `<span class="bd mut">até ${fd(n.prazo)}</span>`) : ''}</div>
    <div class="row" style="margin-bottom:16px"><button class="btn sm" data-act="noteEdit" data-id="${esc(n.id)}">Editar</button><button class="btn sm" data-act="notePin" data-id="${esc(n.id)}">${n.fixada ? 'Desafixar' : 'Fixar no Dashboard'}</button>
      <button class="btn sm" data-act="noteDoneT" data-id="${esc(n.id)}">${n.resolvida ? 'Reabrir' : 'Marcar como resolvida'}</button>
      ${!n.resolvida ? `<button class="btn sm" data-act="noteTx" data-id="${esc(n.id)}">Virar lançamento</button>${n.sentido !== 'cobrar' ? `<button class="btn sm" data-act="noteBill" data-id="${esc(n.id)}">Virar conta a pagar</button>` : ''}` : ''}
      <button class="btn sm danger" data-act="noteDel" data-id="${esc(n.id)}">Excluir</button></div>
    ${n.texto ? `<p class="ntext">${esc(n.texto)}</p>` : ''}
    ${it.length ? `<h3 class="gap2">Lista <span class="note">${noteDone(n)} de ${it.length}</span></h3><div class="nck">${it.map((x, i) => `<label class="ck"><input type="checkbox" data-chg="noteItem" data-id="${esc(n.id)}" data-i="${i}" ${x.ok ? 'checked' : ''}><span class="${x.ok ? 'done' : ''}">${esc(x.t)}</span></label>`).join('')}</div>` : ''}
    <dl class="kv gap"><dt>Pessoa</dt><dd>${esc(n.pessoa || '—')}</dd><dt>Criada em</dt><dd>${fd(n.d)}</dd>
      ${vt ? `<dt>Virou o lançamento</dt><dd><button class="btn link sm" data-act="txOpen" data-id="${esc(vt.id)}">${esc(vt.desc)} · ${fd(vt.d)} · ${money(vt.v, vt.m)}</button></dd>` : ''}
      ${vb ? `<dt>Virou a conta a pagar</dt><dd><button class="btn link sm" data-act="nav" data-v="pagar">${esc(vb.nome)} · vence ${fd(vb.venc)}</button></dd>` : ''}</dl>
    ${(n.anexos || []).length ? `<h3 class="gap2">Anexos</h3><div class="thumbs">${n.anexos.map(a => `<a href="${fileURL(a.file)}" target="_blank" rel="noopener">${NOTE_IMG.includes(a.tipo) ? `<img src="${fileURL(a.file)}" alt="${esc(a.nome)}" loading="lazy">` : `<span class="fi">${ic('docs', 28)}</span>`}<span>${esc(a.nome)}</span></a>`).join('')}</div>` : ''}`;
  });
}
ACT.noteItem = (d, el) => { const n = NOTES.find(x => x.id === d.id); n.itens[+d.i].ok = el.checked; commit(); };
ACT.notePin = d => { const n = NOTES.find(x => x.id === d.id); n.fixada = !n.fixada; toast(n.fixada ? 'Nota fixada no Dashboard.' : 'Nota desafixada.'); commit(); };
ACT.noteDoneT = d => { const n = NOTES.find(x => x.id === d.id); n.resolvida = !n.resolvida; log(n.resolvida ? 'Nota resolvida' : 'Nota reaberta', n.titulo); toast(n.resolvida ? 'Nota marcada como resolvida.' : 'Nota reaberta.'); commit(); };
const dropFiles = list => { for (const a of list) api(`/files/${encodeURIComponent(a.file)}`, { method: 'DELETE' }).catch(() => { }); };
ACT.noteDel = d => {
  const n = NOTES.find(x => x.id === d.id);
  modal({ title: 'Excluir nota', okLabel: 'Excluir', danger: true, cancel: 'Voltar', body: `<p style="margin-top:0">Excluir a nota <b>${esc(n.titulo)}</b>${(n.anexos || []).length ? ` e os ${n.anexos.length} anexos` : ''}? Não dá para desfazer.</p>`,
    ok: () => { NOTES.splice(NOTES.indexOf(n), 1); dropFiles(n.anexos || []); log('Nota excluída', n.titulo); if (DR) DR.el.close(); toast('Nota excluída.'); } });
};
const noteItemRow = (x = { t: '', ok: false }) => `<div class="nit"><input type="checkbox" ${x.ok ? 'checked' : ''} aria-label="Feito"><input type="text" value="${esc(x.t)}" maxlength="300" placeholder="Item da lista" aria-label="Item da lista"><button type="button" class="btn sm" data-rm aria-label="Remover item">${ic('x', 16)}</button></div>`;
function noteForm(n) {
  const x = n || { titulo: '', texto: '', itens: [], pessoa: '', sentido: '', valor: null, prazo: '', fixada: false, anexos: [] };
  modal({ title: n ? 'Editar nota' : 'Nova nota', wide: true, okLabel: n ? 'Salvar nota' : 'Criar nota', body: `<div class="fields">${F('Título', 'titulo', { val: x.titulo, req: true, full: true, attrs: 'maxlength="200"' })}
    ${F('Texto', 'texto', { type: 'textarea', val: x.texto || '', full: true, attrs: 'rows="5" maxlength="10000"' })}</div>
    <h3 style="margin:14px 0 8px">Lista</h3><div id="nitens">${(x.itens || []).map(noteItemRow).join('')}</div><button type="button" class="btn sm" id="nadd">${ic('plus', 16)} Adicionar item</button>
    <h3 style="margin:16px 0 8px">Valor e prazo</h3><div class="fields">${F('Tipo', 'sentido', { val: x.sentido || '', opts: [['', 'Só anotação'], ['cobrar', 'Alguém me deve (a cobrar)'], ['pagar', 'Eu devo (a pagar)']] })}
    ${F('Valor', 'valor', { type: 'number', val: x.valor ?? '', attrs: 'min="0"' })}${F('Pessoa', 'pessoa', { val: x.pessoa || '' })}${F('Prazo', 'prazo', { type: 'date', val: x.prazo || '' })}</div>
    <label class="ck"><input type="checkbox" name="fixada" ${x.fixada ? 'checked' : ''}> Fixar no Dashboard</label>
    <h3 style="margin:14px 0 8px">Anexos</h3>${(x.anexos || []).length ? `<div class="list">${x.anexos.map((a, i) => `<label class="ck"><input type="checkbox" name="keep_${i}" checked> ${esc(a.nome)}</label>`).join('')}</div><p class="note" style="margin:0 0 6px">Desmarque para remover.</p>` : ''}
    <label class="f" for="f-nanx">Adicionar foto ou documento (JPG, PNG ou PDF, até 10 MB cada)<input id="f-nanx" name="anx" type="file" multiple accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"></label>`,
    onOpen: (dl, f) => {
      const box = $('#nitens', dl), add = (focus = true) => { box.insertAdjacentHTML('beforeend', noteItemRow()); if (focus) box.lastElementChild.querySelector('input[type=text]').focus(); };
      $('#nadd', dl).onclick = () => add();
      box.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) b.closest('.nit').remove(); });
      box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.type === 'text') { e.preventDefault(); add(); } });
      if (!n) f.elements.titulo.focus();
    },
    ok: (v, f, dl) => {
      const val = nval(v.valor), titulo = v.titulo.trim();
      if (!titulo) return 'Dê um título à nota.';
      if (v.sentido && !(val > 0)) return 'Informe o valor a cobrar ou a pagar.';
      if (v.valor !== '' && !(val >= 0)) return 'O valor não pode ser negativo.';
      const files = [...f.anx.files], big = files.find(fl => fl.size > 10 * 1024 * 1024), bad = files.find(fl => !['jpg', 'jpeg', 'png', 'pdf'].includes(fl.name.split('.').pop().toLowerCase()));
      if (big) return `${big.name} passa de 10 MB.`; if (bad) return `${bad.name}: só JPG, PNG ou PDF.`;
      const itens = [...$('#nitens', dl).querySelectorAll('.nit')].map(r => ({ t: r.querySelector('input[type=text]').value.trim().slice(0, 300), ok: r.querySelector('input[type=checkbox]').checked })).filter(i => i.t);
      const kept = (x.anexos || []).filter((a, i) => v['keep_' + i]), removed = (x.anexos || []).filter((a, i) => !v['keep_' + i]);
      const o = { titulo, texto: v.texto.trim(), itens, pessoa: v.pessoa.trim(), sentido: v.sentido, valor: v.valor === '' ? null : r2(val), prazo: v.prazo || '', fixada: !!v.fixada };
      const save = novos => {
        if (n) { Object.assign(n, o, { anexos: [...kept, ...novos] }); log('Nota editada', titulo); }
        else NOTES.push({ id: uid('nt'), d: HOJE, resolvida: false, vinculo: null, ...o, anexos: novos });
        if (!n) log('Nota criada', titulo);
        dropFiles(removed);
      };
      if (!files.length) { save([]); toast(n ? 'Nota salva.' : 'Nota criada.'); return; }
      busyRun(dl, async () => {
        const novos = [];
        for (const fl of files) { const r = await uploadFile(fl); novos.push({ file: r.id, nome: fl.name, tipo: fl.name.split('.').pop().toLowerCase() }); }
        save(novos); commit(); return `${n ? 'Nota salva' : 'Nota criada'} com ${novos.length} anexo(s).`;
      }, 'Enviando anexos…');
      return true;
    } });
}
/* 03.5 · A nota vira lançamento ou conta a pagar, fica vinculada a ele e é marcada como resolvida */
ACT.noteTx = d => {
  const n = NOTES.find(x => x.id === d.id);
  txForm(null, { desc: n.titulo, v: n.valor || '', tipo: n.sentido === 'cobrar' ? 'receita' : 'despesa', obs: [n.pessoa, n.texto].filter(Boolean).join(' · ').slice(0, 500), titulo: 'Lançamento a partir da nota',
    onSave: t => { n.vinculo = { tipo: 'tx', id: t.id }; n.resolvida = true; n.fixada = false; log('Nota virou lançamento', `${n.titulo} → ${t.desc}`); } });
};
ACT.noteBill = d => {
  const n = NOTES.find(x => x.id === d.id);
  modal({ title: 'Conta a pagar a partir da nota', okLabel: 'Criar conta a pagar', body: `<div class="fields">${F('Nome ou descrição', 'nome', { val: n.titulo, req: true, full: true })}${F('Valor', 'valor', { type: 'number', val: n.valor || '', req: true, attrs: 'min="0"' })}
    ${F('Vencimento', 'venc', { type: 'date', val: n.prazo || addD(HOJE, 10), req: true })}${F('Categoria', 'cat', { val: 'semcat', opts: [['semcat', 'Sem categoria'], ...catOpts('despesa')] })}${F('Conta prevista para pagamento', 'conta', { opts: accOpts(false, true) })}
    ${F('Observações', 'obs', { val: [n.pessoa, n.texto].filter(Boolean).join(' · ').slice(0, 500), full: true })}</div><p class="note">A nota fica vinculada à conta a pagar e é marcada como resolvida. Nenhum pagamento é feito: ele só é registrado quando você confirmar em Contas a pagar.</p>`,
    ok: v => {
      const val = nval(v.valor); if (!v.nome.trim()) return 'Informe o nome.'; if (!(val > 0)) return 'Informe o valor.'; if (!v.venc) return 'Informe o vencimento.';
      const b = { id: 'b' + Date.now(), nome: v.nome.trim(), cat: v.cat, valor: r2(val), m: 'BRL', venc: v.venc, conta: v.conta, obs: v.obs.trim(), anexos: (n.anexos || []).map(a => a.nome), pagos: [], canc: false, nota: n.id };
      BILLS.push(b); n.vinculo = { tipo: 'bill', id: b.id }; n.resolvida = true; n.fixada = false;
      log('Nota virou conta a pagar', `${n.titulo} — ${money(val, 'BRL')} em ${fd(v.venc)}`); toast('Conta a pagar criada e nota marcada como resolvida.');
    } });
};
/* Notas fixadas no Dashboard */
function dashNotes() {
  const P = NOTES.filter(n => n.fixada && !n.resolvida).sort((a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999') || b.d.localeCompare(a.d));
  if (!P.length) return '';
  return `<section class="panel" style="--o:9"><header><h2>Notas fixadas</h2><button class="btn link sm" data-act="nav" data-v="notas">Ver notas</button></header>
    <div class="list">${P.slice(0, 5).map(n => `<button class="li cl" data-act="noteOpen" data-id="${esc(n.id)}"><span><span class="t">${esc(n.titulo)}</span><br><span class="s">${esc(noteMeta(n) || (n.texto || '').slice(0, 80))}</span></span><span class="n ${n.sentido === 'cobrar' ? 'up' : ''}">${n.sentido ? (n.sentido === 'cobrar' ? '+' : '−') + mb(n.valor) : n.prazo && n.prazo < HOJE ? badge('vencida') : ''}</span></button>`).join('')}</div>
    ${P.length > 5 ? `<button class="btn link sm" data-act="nav" data-v="notas" style="margin-top:6px">+ ${P.length - 5} notas fixadas</button>` : ''}</section>`;
}
