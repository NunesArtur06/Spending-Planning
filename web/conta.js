/* Conta (sair, trocar senha, apagar conta), feedback de dentro do app e a faixa de versão de testes.
   ME vem de GET /api/v1/auth/me na inicialização (api.js). */
ICONS.fala = 'M4 4h16v12H9l-5 4zM8 9h8M8 12h5';
const FB = { lista: null, carregando: false, filtro: 'novos' };
const FB_TIPOS = [['problema', 'Algo deu errado'], ['sugestao', 'Sugestão'], ['duvida', 'Dúvida'], ['elogio', 'Elogio']];

function contaInit() {
  if (ME?.banner && !$('#banner')) {
    const b = document.createElement('div'); b.id = 'banner'; b.setAttribute('role', 'note');
    b.innerHTML = `<span>${esc(ME.banner)}</span><button type="button" class="btn sm" data-act="feedback">Enviar feedback</button>`;
    document.body.prepend(b);
  }
  if (!$('#fbbtn')) {
    const btn = document.createElement('button');
    btn.className = 'icon'; btn.id = 'fbbtn'; btn.dataset.act = 'feedback'; btn.setAttribute('aria-label', 'Enviar feedback'); btn.title = 'Enviar feedback';
    btn.innerHTML = ic('fala'); $('#hbtn').before(btn);
  }
}

/* ---------- Feedback ---------- */
function fbContexto() {
  return {
    tela: route(), endereco: location.hash || '#dashboard', largura: innerWidth, altura: innerHeight,
    navegador: navigator.userAgent.slice(0, 200), tema: document.documentElement.dataset.theme || 'sistema',
    salvamento: SYNC.state, quando: new Date().toISOString(),
  };
}
ACT.feedback = () => {
  const tela = (NAV.find(n => n[0] === route()) || [0, route()])[1];
  const dl = modal({
    title: 'Enviar feedback', okLabel: 'Enviar', body: `<p class="note" style="margin-top:0">Conte o que aconteceu, o que achou confuso ou o que faltou. Vale tudo: é assim que o app melhora.</p>
      <div class="fields">${F('Tipo', 'tipo', { opts: FB_TIPOS, val: 'problema' })}${F('Comentário', 'texto', { type: 'textarea', full: true, attrs: 'rows="5" maxlength="5000" required placeholder="Ex.: na tela de Cartões, a fatura de dezembro apareceu em novembro"' })}</div>
      <label class="ck gap"><input type="checkbox" name="ctx" checked> Incluir a tela atual (${esc(tela)}) e detalhes técnicos do navegador</label>`,
    ok: v => {
      if (!v.texto.trim()) return 'Escreva o seu comentário.';
      const b = dl.querySelector('footer .pri'); b.disabled = true; b.textContent = 'Enviando…';
      apiJSON('/feedback', { method: 'POST', body: JSON.stringify({ tipo: v.tipo, texto: v.texto, tela: v.ctx ? route() : '', contexto: v.ctx ? fbContexto() : {} }) })
        .then(() => { dl.close(); FB.lista = null; toast('Obrigado! Seu feedback foi enviado.'); })
        .catch(e => { b.disabled = false; b.textContent = 'Enviar'; const p = dl.querySelector('.ferr'); p.textContent = e.message; p.hidden = false; });
      return true;
    },
  });
};
function fbCarregar() {
  if (FB.carregando) return; FB.carregando = true;
  apiJSON('/feedback').then(l => { FB.lista = l; }).catch(e => { FB.lista = []; toast(e.message); }).finally(() => { FB.carregando = false; if (route() === 'configuracoes') render(); });
}
function fbNaoLidos() { return (FB.lista || []).filter(f => !f.lido).length; }
function vFeedbackAdmin() {
  if (FB.lista === null) { fbCarregar(); return `<section class="panel plain"><p class="note">Carregando os feedbacks…</p></section>`; }
  const tipo = Object.fromEntries(FB_TIPOS), dt = s => { const d = new Date(s); return `${fd(d.toISOString().slice(0, 10))} ${d.toTimeString().slice(0, 5)}`; };
  const lista = FB.lista.filter(f => FB.filtro === 'todos' || !f.lido);
  return `<div class="row sp" style="margin-bottom:12px"><p class="note" style="margin:0">Comentários enviados pelo botão de feedback. Só a conta administradora vê esta aba.</p>
    <span class="row" style="gap:8px">${seg('fbFiltro', FB.filtro, [['novos', `Não lidos (${fbNaoLidos()})`], ['todos', `Todos (${FB.lista.length})`]])}<button class="btn sm" data-act="fbAtualizar">Atualizar</button></span></div>
    ${lista.length ? `<div class="list">${lista.map(f => `<div class="li" style="align-items:flex-start"><span style="flex:1;min-width:0"><span class="t">${badge(tipo[f.tipo] || f.tipo)} ${esc(f.autor?.nome || '')} <span class="s">· ${esc(f.autor?.email || '')} · ${dt(f.data)}${f.tela ? ' · tela ' + esc(f.tela) : ''}</span></span>
      <p style="margin:6px 0 0;white-space:pre-wrap">${esc(f.texto)}</p>${f.contexto?.navegador ? `<details class="note" style="margin-top:4px"><summary>Detalhes técnicos</summary><code style="white-space:pre-wrap;font-size:12px">${esc(JSON.stringify(f.contexto, null, 1))}</code></details>` : ''}</span>
      <button class="btn sm" data-act="fbLido" data-id="${f.id}" data-v="${f.lido ? '' : '1'}">${f.lido ? 'Marcar como não lido' : 'Marcar como lido'}</button></div>`).join('')}</div>`
      : empty(FB.filtro === 'novos' ? 'Nenhum feedback novo' : 'Nenhum feedback ainda', 'Quando alguém usar o botão de feedback, aparece aqui.')}`;
}
ACT.fbFiltro = d => { FB.filtro = d.v; render(); };
ACT.fbAtualizar = () => { FB.lista = null; render(); };
ACT.fbLido = d => {
  apiJSON(`/feedback/${encodeURIComponent(d.id)}`, { method: 'PATCH', body: JSON.stringify({ lido: !!d.v }) })
    .then(f => { const i = FB.lista.findIndex(x => x.id === f.id); if (i >= 0) FB.lista[i] = { ...FB.lista[i], lido: f.lido }; render(); })
    .catch(e => toast(e.message));
};

/* ---------- Conta ---------- */
function vConta() {
  return `<section class="panel plain"><h2>Sua conta</h2>
    <div class="list"><div class="li"><span><span class="t">${esc(ME?.nome || '')}</span><br><span class="s">${esc(ME?.email || '')}${ME?.admin ? ' · administradora do app' : ''}</span></span><span class="s">${badge(SYNC.state === 'off' ? 'com falhas' : 'conectada')}</span></div></div>
    <div class="row gap"><button class="btn" data-act="sair">Sair</button><button class="btn" data-act="trocarSenha">Trocar senha</button><button class="btn danger" data-act="apagarConta">Apagar minha conta</button></div>
    <p class="note">Cada conta só vê os próprios dados. Ao trocar a senha, os outros aparelhos conectados precisam entrar de novo.</p></section>`;
}
ACT.sair = async () => {
  try { await settle(); } catch (e) { }
  SYNC.base = null;
  try { await api('/auth/logout', { method: 'POST' }); } catch (e) { }
  location.replace('entrar.html');
};
ACT.trocarSenha = () => {
  const dl = modal({
    title: 'Trocar senha', okLabel: 'Trocar senha', body: `<div class="fields">${F('Senha atual', 'atual', { type: 'password', full: true, attrs: 'autocomplete="current-password" required' })}${F('Nova senha', 'nova', { type: 'password', full: true, hint: 'Pelo menos 8 caracteres.', attrs: 'autocomplete="new-password" minlength="8" required' })}${F('Repita a nova senha', 'nova2', { type: 'password', full: true, attrs: 'autocomplete="new-password" required' })}</div>`,
    ok: v => {
      if (v.nova.length < 8) return 'A nova senha precisa ter pelo menos 8 caracteres.';
      if (v.nova !== v.nova2) return 'As duas senhas novas não são iguais.';
      apiJSON('/auth/password', { method: 'POST', body: JSON.stringify({ atual: v.atual, nova: v.nova }) })
        .then(() => { dl.close(); toast('Senha trocada.'); })
        .catch(e => { const p = dl.querySelector('.ferr'); p.textContent = e.message; p.hidden = false; });
      return true;
    },
  });
};
ACT.apagarConta = () => {
  const dl = modal({
    title: 'Apagar minha conta', okLabel: 'Apagar conta e dados', danger: true, body: `<p style="margin-top:0">Isto apaga para sempre a sua conta, todos os lançamentos, contas, cartões, metas e os arquivos enviados. <b>Não dá para desfazer.</b></p>
      <p class="note">Se quiser guardar uma cópia, baixe antes o backup em Segurança e privacidade.</p>
      <div class="fields">${F('Sua senha', 'senha', { type: 'password', full: true, attrs: 'autocomplete="current-password" required' })}${F('Digite APAGAR para confirmar', 'confirmacao', { full: true, attrs: 'autocomplete="off" required' })}</div>`,
    ok: v => {
      if (v.confirmacao.trim().toUpperCase() !== 'APAGAR') return 'Digite APAGAR para confirmar.';
      apiJSON('/auth/delete-account', { method: 'POST', body: JSON.stringify(v) })
        .then(() => { SYNC.base = null; clearTimeout(SYNC.timer); location.replace('entrar.html?apagada=1'); })
        .catch(e => { const p = dl.querySelector('.ferr'); p.textContent = e.message; p.hidden = false; });
      return true;
    },
  });
};
