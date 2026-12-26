/* Dados de exemplo para conhecer o app. Todos os nomes, valores e instituições são fictícios.
   São gerados como se hoje fosse 14/12/2026 e depois deslocados para o mês atual (api.js → loadDemo). */
const DEMO_HOJE = '2026-12-14';
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function demoGenerate() {
  resetState();
  const HOJE = DEMO_HOJE, RND = rng(20261214);
  const rv = (a, b) => r2(a + RND() * (b - a)), pick = a => a[Math.floor(RND() * a.length)];

  Object.assign(SETTINGS, { nome: 'Alex Silva', email: 'alex@exemplo.com' });
  CATS.push(...DEFAULT_CATS.map(c => ({ ...c, subs: [...c.subs] })));

  ACCOUNTS.push(
    { id: 'a1', nome: 'Conta principal', inst: 'Banco Aurora', tipo: 'corrente', m: 'BRL', si: 4200, ref: '2026-06-30', ident: 'Ag. 0412 · CC ••••-7', st: 'ativa', ajustes: [] },
    { id: 'a2', nome: 'Poupança reserva', inst: 'Banco Aurora', tipo: 'poupanca', m: 'BRL', si: 15000, ref: '2026-06-30', ident: 'Ag. 0412 · CP ••••-3', st: 'ativa', ajustes: [] },
    { id: 'a3', nome: 'Conta digital', inst: 'Banco Horizonte', tipo: 'pagamento', m: 'BRL', si: 1800, ref: '2026-06-30', ident: 'Conta ••••91-0', st: 'ativa', ajustes: [] },
    { id: 'a4', nome: 'Conta global', inst: 'Banco Horizonte', tipo: 'corrente', m: 'USD', si: 1200, ref: '2026-06-30', ident: 'Account ••••5521', st: 'ativa', ajustes: [] },
    { id: 'a5', nome: 'Dinheiro em espécie', inst: 'Carteira física', tipo: 'especie', m: 'BRL', si: 350, ref: '2026-06-30', ident: '', st: 'ativa', ajustes: [] },
    { id: 'a6', nome: 'Conta da corretora', inst: 'Corretora Atlas', tipo: 'investimento', m: 'BRL', si: 2000, ref: '2026-06-30', ident: 'Conta ••••208', st: 'ativa', ajustes: [] },
    { id: 'a7', nome: 'Conta antiga', inst: 'Cooperativa Vale', tipo: 'corrente', m: 'BRL', si: 0, ref: '2026-06-30', ident: 'CC ••••12-4', st: 'arquivada', ajustes: [] },
  );
  WALLETS.push(
    { id: 'w1', nome: 'Despesas pessoais', desc: 'Dia a dia da casa e gastos pessoais.', c: 0, contas: ['a1', 'a3', 'a5'] },
    { id: 'w2', nome: 'Reserva de emergência', desc: 'Dinheiro guardado para imprevistos.', c: 1, contas: ['a2'] },
    { id: 'w3', nome: 'Viagem', desc: 'Recursos em dólar separados para a viagem.', c: 2, contas: ['a4'] },
    { id: 'w4', nome: 'Caixa de investimentos', desc: 'Saldo livre na corretora, ainda não aplicado.', c: 3, contas: ['a6'] },
  );
  CARDS.push(
    { id: 'c1', nome: 'Aurora Platinum', band: 'Visa', inst: 'Banco Aurora', mod: 'credito', fim: '4821', val: '08/30', liq: 'a1', lim: 12000, fecha: 3, venc: 10, st: 'ativo', alerta: 80, teto: 3500, cor: '#1d2a30' },
    { id: 'c2', nome: 'Horizonte Gold', band: 'Mastercard', inst: 'Banco Horizonte', mod: 'credito', fim: '7710', val: '03/29', liq: 'a3', lim: 2500, fecha: 20, venc: 27, st: 'ativo', alerta: 80, teto: 1200, cor: '#6b4f8a' },
    { id: 'c3', nome: 'Aurora Débito', band: 'Visa', inst: 'Banco Aurora', mod: 'debito', fim: '3390', val: '08/30', liq: 'a1', lim: 0, st: 'ativo', alerta: 0, teto: 600, cor: '#0b5d63' },
    { id: 'c4', nome: 'Cartão adicional', band: 'Elo', inst: 'Cooperativa Vale', mod: 'credito', fim: '0057', val: '01/27', liq: 'a7', lim: 1000, fecha: 15, venc: 22, st: 'bloqueado', alerta: 80, teto: 0, cor: '#59636d' },
  );

  for (let m = 7; m <= 12; m++) {
    const D = d => ds(2026, m, d), ok = d => D(d) <= HOJE, mm = pad(m);
    if (ok(5)) addT({ d: D(5), dc: ds(2026, m, 0), desc: 'Salário — Lumen Tecnologia', tipo: 'receita', v: 9800, conta: 'a1', cat: 'salario', og: 'importacao', ext: `AU-2026${mm}05-0001`, st: 'conciliado' });
    if ([8, 10, 11].includes(m)) addT({ d: D(18), desc: 'Projeto freelance — identidade visual', tipo: 'receita', v: rv(1500, 2600), conta: 'a3', cat: 'freela' });
    if (m < 12) addT({ d: D(28), desc: 'Rendimento da poupança', tipo: 'receita', v: rv(88, 104), conta: 'a2', cat: 'rend', sub: 'Poupança', og: 'importacao', ext: `AU-2026${mm}28-0090`, st: 'conciliado' });
    if (m < 12) addT({ d: D(15), desc: 'Rendimentos LOGP11', tipo: 'receita', v: 73.8, conta: 'a6', cat: 'rend', sub: 'Proventos', og: 'importacao', ext: `AT-2026${mm}15-0007`, st: 'conciliado' });
    if (ok(6)) trf(D(6), 'a1', 'a2', 1000, 'Reserva mensal');
    if (ok(7)) trf(D(7), 'a1', 'a6', 1500, 'Aporte mensal na corretora', 'aporte');
    if (ok(9)) addT({ d: D(9), desc: 'Compra de ativos — ordem executada', tipo: 'compra_ativo', v: -1400, conta: 'a6', cat: 'invest' });
    if (ok(8)) addT({ d: D(8), desc: 'Aluguel', tipo: 'despesa', v: -2600, conta: 'a1', cat: 'moradia', sub: 'Aluguel' });
    if (ok(10)) addT({ d: D(10), desc: 'Condomínio', tipo: 'despesa', v: -680, conta: 'a1', cat: 'moradia', sub: 'Condomínio' });
    if (m < 12) addT({ d: D(15), desc: 'Energia elétrica', tipo: 'despesa', v: -rv(205, 290), conta: 'a1', cat: 'casa', sub: 'Energia' });
    if (ok(12)) addT({ d: D(12), desc: 'Internet fibra', tipo: 'despesa', v: -119.9, conta: 'a3', cat: 'casa', sub: 'Internet' });
    if (m < 12) addT({ d: D(5), desc: 'Academia — mensalidade', tipo: 'despesa', v: -129.9, conta: 'a1', cartao: 'c3', cat: 'saude', sub: 'Academia' });
    if (ok(14)) addT({ d: D(14), desc: 'Streaming de vídeo', tipo: 'despesa', v: -55.9, cartao: 'c2', cat: 'lazer', sub: 'Streaming' });
    if (ok(4)) addT({ d: D(4), desc: 'Curso online — assinatura', tipo: 'despesa', v: -129, cartao: 'c1', cat: 'educacao', sub: 'Cursos' });
    for (const d of [2, 9, 16, 23, 29]) if (ok(d)) addT({ d: D(d), desc: pick(['Supermercado Bom Preço', 'Mercado Central', 'Atacado do Bairro', 'Hortifruti Vila']), tipo: 'despesa', v: -rv(140, 420), cartao: 'c1', cat: 'mercado', sub: 'Supermercado' });
    for (const d of [3, 11, 19, 25]) if (ok(d)) {
      const s = pick(['Delivery', 'Restaurante', 'Café']);
      addT({ d: D(d), desc: { Delivery: 'Delivery — app de comida', Restaurante: 'Restaurante Sabor da Casa', Café: 'Café da Praça' }[s], tipo: 'despesa', v: -(s === 'Café' ? rv(18, 40) : rv(45, 150)), cartao: 'c2', cat: 'restaurantes', sub: s });
    }
    for (const d of [2, 6, 13, 17, 21, 26]) if (ok(d) && !(m === 12 && d === 13)) addT({ d: D(d), desc: 'Corrida por aplicativo', tipo: 'despesa', v: -rv(18, 62), conta: 'a1', cartao: 'c3', cat: 'transporte', sub: 'Aplicativo' });
    if (ok(20)) addT({ d: D(20), desc: 'Posto Avenida — combustível', tipo: 'despesa', v: -rv(180, 250), cartao: 'c1', cat: 'transporte', sub: 'Combustível' });
    if (ok(13)) addT({ d: D(13), desc: 'Farmácia do Centro', tipo: 'despesa', v: -rv(30, 110), cartao: 'c1', cat: 'saude', sub: 'Farmácia' });
    if (ok(21)) addT({ d: D(21), desc: 'Feira de sábado', tipo: 'despesa', v: -rv(25, 48), conta: 'a5', cat: 'mercado', sub: 'Feira' });
    if (m % 2 === 0 && ok(24)) addT({ d: D(24), desc: 'Cinema', tipo: 'despesa', v: -rv(48, 90), cartao: 'c2', cat: 'lazer', sub: 'Cinema' });
  }
  trf('2026-08-15', 'a1', 'a5', 200, 'Saque para dinheiro em espécie');
  trf('2026-11-03', 'a1', 'a5', 200, 'Saque para dinheiro em espécie');
  trf('2026-09-10', 'a1', 'a4', 1084, 'Câmbio para conta global', 'transferencia', 200, 12.5, 'Cotação 5,42 BRL/USD · origem R$ 1.084,00 · destino US$ 200,00 · tarifa R$ 12,50');
  trf('2026-11-10', 'a1', 'a4', 542, 'Câmbio para conta global', 'transferencia', 100, 6.5, 'Cotação 5,42 BRL/USD · origem R$ 542,00 · destino US$ 100,00 · tarifa R$ 6,50');
  addT({ d: '2026-11-30', desc: 'Juros da conta global', tipo: 'receita', v: 2.1, m: 'USD', conta: 'a4', cat: 'rend', sub: 'Juros', og: 'importacao', ext: 'HZG-20261130-0003', st: 'conciliado' });

  /* Compra parcelada: cada parcela é reconhecida no seu mês, sem repetir o total */
  for (let i = 0; i < 6; i++) {
    const d = addM('2026-10-12', i);
    addT({ d, dc: '2026-10-12', desc: 'Notebook — Loja Digital', tipo: 'despesa', v: -800, cartao: 'c1', cat: 'compras', sub: 'Eletrônicos', parc: `${i + 1}/6`, pai: 'P-0001', st: d <= HOJE ? 'confirmado' : 'previsto', obs: 'Compra de R$ 4.800,00 em 6 parcelas sem juros' });
  }
  const COMPRA_EST = addT({ d: '2026-11-08', desc: 'Loja Vestuário Centro', tipo: 'despesa', v: -289.9, cartao: 'c2', cat: 'compras', sub: 'Vestuário', estornado: true });
  addT({ d: '2026-11-12', desc: 'Estorno — Loja Vestuário Centro', tipo: 'estorno', v: 289.9, cartao: 'c2', cat: 'compras', sub: 'Vestuário', pai: COMPRA_EST.id, og: 'importacao', ext: 'HZC-20261112-0011' });
  addT({ d: '2026-12-02', desc: 'Passagens aéreas — Cia Aérea Sul', tipo: 'despesa', v: -1890, cartao: 'c2', cat: 'lazer', sub: 'Viagens' });
  const T_REV = addT({ d: '2026-11-28', desc: 'Oficina Mecânica — revisão', tipo: 'despesa', v: -780, conta: 'a1', cat: 'transporte', sub: 'Manutenção' });
  const T_DENT = addT({ d: '2026-12-11', desc: 'Clínica Sorriso — 1ª parte do tratamento', tipo: 'despesa', v: -300, conta: 'a3', cat: 'saude', sub: 'Consultas' });
  addT({ d: '2026-12-13', desc: 'Corrida por aplicativo', tipo: 'despesa', v: -27.5, conta: 'a1', cartao: 'c3', cat: 'transporte', sub: 'Aplicativo' });

  /* Pagamentos de fatura: liquidam a obrigação do cartão, sem repetir as compras */
  for (const c of CARDS.filter(c => c.mod === 'credito' && c.st === 'ativo')) {
    const due = {};
    for (const t of T) if (t.cartao === c.id && t.st !== 'previsto' && t.st !== 'cancelado') { const k = invKey(c, t.d); due[k] = (due[k] || 0) - t.v; }
    for (const k of Object.keys(due).sort()) {
      const vd = invDates(c, k).venc;
      if (vd <= HOJE && due[k] > 0) addT({ d: vd, desc: `Pagamento fatura ${c.nome}`, tipo: 'pagamento_fatura', v: -r2(due[k]), conta: c.liq, cartao: c.id, cat: 'fatura', fat: c.id + ':' + k, st: 'conciliado', og: 'importacao', ext: `${c.id === 'c1' ? 'AU' : 'HZ'}-${k.replace('-', '')}${pad(c.venc)}-00${c.id === 'c1' ? '50' : '20'}` });
    }
  }

  /* Lançamentos importados aguardando conciliação */
  const ARQ_DEZ = 'extrato_aurora_dez_parcial.ofx';
  addT({ d: '2026-12-13', desc: 'APP MOBILIDADE *VIAGEM', tipo: 'despesa', v: -27.5, conta: 'a1', cat: 'transporte', sub: 'Aplicativo', st: 'pendente', og: 'importacao', ext: 'AU-20261213-0077', arq: ARQ_DEZ, pos: 11 });
  addT({ d: '2026-12-10', desc: 'PIX ENV COND RES JARDINS', tipo: 'despesa', v: -680, conta: 'a1', cat: 'moradia', sub: 'Condomínio', st: 'pendente', og: 'importacao', ext: 'AU-20261210-0031', arq: ARQ_DEZ, pos: 8 });
  addT({ d: '2026-12-01', desc: 'TARIFA PACOTE SERVICOS', tipo: 'despesa', v: -34.9, conta: 'a1', cat: 'tarifas', st: 'pendente', og: 'importacao', ext: 'AU-20261201-0002', arq: ARQ_DEZ, pos: 1 });

  IMPORTS.push(
    { id: 'im3', arq: ARQ_DEZ, conta: 'a1', d: '2026-12-14', h: '08:02', lidos: 12, novos: 3, dup: 9, rev: 0, inv: 0, res: 'Concluída — 3 aguardando conciliação' },
    { id: 'im2', arq: 'extrato_horizonte_nov.csv', conta: 'a3', d: '2026-12-03', h: '18:40', lidos: 31, novos: 28, dup: 0, rev: 0, inv: 3, res: 'Concluída com falhas' },
    { id: 'im1', arq: 'extrato_aurora_nov2026.ofx', conta: 'a1', d: '2026-12-02', h: '09:14', lidos: 42, novos: 39, dup: 3, rev: 0, inv: 0, res: 'Concluída' },
  );

  /* ---------- Metas ---------- */
  GOALS.push(
    { id: 'g1', nome: 'Reserva de emergência', desc: 'Seis meses de despesas essenciais guardados.', cat: 'reserva', alvo: 30000, inicio: '2025-03-01', prazo: '2027-06-30', prio: 'alta', aloc: { a2: 17000 }, part: ['Você'], arq: false,
      hist: [{ d: '2026-06-30', tipo: 'saldo inicial', v: 11000, conta: 'a2', u: 'Você', obs: 'Alocação registrada na migração' }, ...[7, 8, 9, 10, 11, 12].map(m => ({ d: ds(2026, m, 6), tipo: 'aporte', v: 1000, conta: 'a2', u: 'Você', obs: 'Reserva mensal' }))] },
    { id: 'g2', nome: 'Viagem ao Japão', desc: 'Passagens, hospedagem e passeios para duas pessoas.', cat: 'viagem', alvo: 12000, inicio: '2026-02-01', prazo: '2027-10-15', prio: 'média', aloc: { a4: 1500 }, part: ['Você', 'Sam'], arq: false,
      hist: [{ d: '2026-06-30', tipo: 'saldo inicial', v: 1200, conta: 'a4', u: 'Você', obs: '' }, { d: '2026-09-10', tipo: 'aporte', v: 200, conta: 'a4', u: 'Você', obs: 'Câmbio de R$ 1.084,00' }, { d: '2026-11-10', tipo: 'aporte', v: 100, conta: 'a4', u: 'Sam', obs: 'Câmbio de R$ 542,00' }] },
    { id: 'g3', nome: 'Curso de especialização', desc: 'Mensalidades do primeiro semestre.', cat: 'educacao', alvo: 6000, inicio: '2026-06-01', prazo: '2026-12-01', prio: 'média', aloc: { a2: 1500 }, part: ['Você'], arq: false,
      hist: [{ d: '2026-07-20', tipo: 'aporte', v: 500, conta: 'a2', u: 'Você', obs: '' }, { d: '2026-08-20', tipo: 'aporte', v: 500, conta: 'a2', u: 'Você', obs: '' }, { d: '2026-09-20', tipo: 'aporte', v: 500, conta: 'a2', u: 'Você', obs: '' }] },
    { id: 'g4', nome: 'Entrada do apartamento', desc: 'Valor de entrada para financiamento.', cat: 'aquisicao', alvo: 50000, inicio: '2026-10-01', prazo: '2034-12-31', prio: 'baixa', aloc: { a2: 2000 }, part: ['Você', 'Sam'], arq: false,
      hist: [{ d: '2026-10-06', tipo: 'aporte', v: 1000, conta: 'a2', u: 'Você', obs: '' }, { d: '2026-11-06', tipo: 'aporte', v: 1000, conta: 'a2', u: 'Sam', obs: '' }] },
  );

  /* ---------- Orçamentos ---------- */
  const BASE_ORC = { moradia: 3280, casa: 420, mercado: 1600, restaurantes: 550, transporte: 450, saude: 350, lazer: 300, educacao: 200, compras: 1000, tarifas: 50 };
  Object.assign(BUDGETS, {
    '2026-10': { cats: { ...BASE_ORC }, subs: { 'restaurantes:Delivery': 250 }, rollover: false, alertas: [80, 100] },
    '2026-11': { cats: { ...BASE_ORC, transporte: 900 }, subs: { 'restaurantes:Delivery': 250 }, rollover: false, alertas: [80, 100] },
    '2026-12': { cats: { ...BASE_ORC, restaurantes: 600, saude: 450, lazer: 400, compras: 900, seguros: 1850 }, subs: { 'restaurantes:Delivery': 250, 'saude:Farmácia': 120 }, rollover: false, alertas: [80, 100] },
  });

  /* ---------- Investimentos ---------- */
  ASSETS.push(
    { id: 'i1', nome: 'Tesouro Selic 2029', tk: 'SELIC 2029', classe: 'Títulos públicos', inst: 'Corretora Atlas', qtd: 1.85, pm: 14980, cot: 15842.3, m: 'BRL', dt: '2026-12-12' },
    { id: 'i2', nome: 'CDB Horizonte 110% do CDI', tk: 'CDB-HZ-2027', classe: 'Renda fixa', inst: 'Banco Horizonte', qtd: 1, pm: 12000, cot: 13214.6, m: 'BRL', dt: '2026-12-12' },
    { id: 'i3', nome: 'Energia Sul S.A.', tk: 'ENSL3', classe: 'Ações', inst: 'Corretora Atlas', qtd: 300, pm: 38.4, cot: 41.15, m: 'BRL', dt: '2026-12-12' },
    { id: 'i4', nome: 'Metalúrgica Litoral PN', tk: 'MTLR4', classe: 'Ações', inst: 'Corretora Atlas', qtd: 500, pm: 12.8, cot: 11.42, m: 'BRL', dt: '2026-12-12' },
    { id: 'i5', nome: 'ETF Índice Brasil', tk: 'BRIX11', classe: 'ETFs', inst: 'Corretora Atlas', qtd: 120, pm: 118.5, cot: 126.3, m: 'BRL', dt: '2026-12-12' },
    { id: 'i6', nome: 'FII Logística Prime', tk: 'LOGP11', classe: 'Fundos imobiliários', inst: 'Corretora Atlas', qtd: 90, pm: 96.2, cot: 99.8, m: 'BRL', dt: '2026-12-12' },
    { id: 'i7', nome: 'ETF Mercados Globais', tk: 'WRLD', classe: 'ETFs', inst: 'Corretora Global', qtd: 14, pm: 98.4, cot: 112.6, m: 'USD', dt: '2026-12-11' },
    { id: 'i8', nome: 'Fundo Multimercado Atlas', tk: 'ATLAS MM', classe: 'Fundos', inst: 'Corretora Atlas', qtd: 2350, pm: 2.1, cot: 2.19, m: 'BRL', dt: '2026-11-28' },
  );
  [7, 8, 9, 10, 11, 12].forEach((m, i) => {
    INV_MOVS.push({ d: ds(2026, m, 7), tipo: 'aporte', ativo: '', qtd: 0, v: 1500, conta: 'a6', obs: 'Transferência da conta principal' });
    const a = ['i5', 'i3', 'i1', 'i6', 'i5', 'i8'][i]; const as = ASSETS.find(x => x.id === a);
    const q = a === 'i1' ? 0.09 : a === 'i8' ? 640 : Math.round(1400 / as.pm);
    INV_MOVS.push({ d: ds(2026, m, 9), tipo: 'compra', ativo: a, qtd: q, v: -1400, conta: 'a6', obs: '' });
    if (m < 12) INV_MOVS.push({ d: ds(2026, m, 15), tipo: 'rendimento', ativo: 'i6', qtd: 0, v: 73.8, conta: 'a6', obs: 'Rendimento mensal do FII' });
  });
  INV_MOVS.push({ d: '2026-08-21', tipo: 'venda', ativo: 'i4', qtd: 100, v: 1310, conta: 'a6', obs: 'Venda parcial — resultado realizado R$ 30,00' });
  INV_MOVS.push({ d: '2026-09-25', tipo: 'rendimento', ativo: 'i3', qtd: 0, v: 186, conta: 'a6', obs: 'Dividendos' });
  INV_MOVS.push({ d: '2026-10-31', tipo: 'taxa', ativo: 'i1', qtd: 0, v: -9.8, conta: 'a6', obs: 'Taxa de custódia' });
  INV_MOVS.forEach((m, i) => m.id = 'mv' + (i + 1));
  /* Histórico de valores: uma atualização por mês, com as compras e vendas do mês separadas do rendimento */
  for (const a of ASSETS) {
    const mv = INV_MOVS.filter(m => m.ativo === a.id && ['compra', 'venda'].includes(m.tipo)), sg = m => m.tipo === 'compra' ? 1 : -1;
    let q = a.qtd - sum(mv, m => sg(m) * m.qtd), de = ''; a.vals = [];
    const add = (d, cot, og) => { const L = mv.filter(m => m.d > de && m.d <= d); q = r2(q + sum(L, m => sg(m) * m.qtd)); a.vals.push({ id: `${a.id}-v${a.vals.length}`, d, v: r2(q * cot), cot, qtd: q, net: a.vals.length ? r2(sum(L, m => sg(m) * Math.abs(m.v)) / FX[a.m]) : 0, og }); de = d; };
    [7, 8, 9, 10, 11].forEach((m, i) => { const d = ds(2026, m, 28); if (d < a.dt) add(d, r2(a.pm + (a.cot - a.pm) * (i + 1 + (i % 2 ? 0.4 : 0)) / 6.5), i ? 'manual' : 'inicial'); });
    add(a.dt, a.cot, 'manual'); if (mv.some(m => m.d > a.dt)) add(mv.map(m => m.d).sort().at(-1), a.cot, 'movimento');
  }
  const A = ASSETS.map(a => [a, atvMovs(a)]);
  ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].forEach(k => { const x = cartEm(A, monthEnd(k)); INV_SNAP[k] = { aportado: x.apl, mercado: x.v }; });

  /* ---------- Contas a pagar ---------- */
  SERIES.push(
    { id: 's1', nome: 'Aluguel', cat: 'moradia', valor: 2600, m: 'BRL', freq: 'mensal', dia: 8, conta: 'a1', match: 'Aluguel', inicio: '2026-01-08', fim: '', st: 'ativa' },
    { id: 's2', nome: 'Condomínio', cat: 'moradia', valor: 680, m: 'BRL', freq: 'mensal', dia: 10, conta: 'a1', match: 'Condomínio', inicio: '2026-01-10', fim: '', st: 'ativa' },
    { id: 's3', nome: 'Energia elétrica', cat: 'casa', valor: 260, m: 'BRL', freq: 'mensal', dia: 15, conta: 'a1', match: 'Energia', inicio: '2026-01-15', fim: '', st: 'ativa' },
    { id: 's4', nome: 'Internet fibra', cat: 'casa', valor: 119.9, m: 'BRL', freq: 'mensal', dia: 12, conta: 'a3', match: 'Internet', inicio: '2026-01-12', fim: '', st: 'ativa' },
    { id: 's5', nome: 'Academia', cat: 'saude', valor: 129.9, m: 'BRL', freq: 'mensal', dia: 5, conta: 'a1', match: 'Academia', inicio: '2026-03-05', fim: '', st: 'ativa' },
    { id: 's6', nome: 'Seguro residencial', cat: 'seguros', valor: 420, m: 'BRL', freq: 'anual', dia: 22, mesAnual: 1, conta: 'a1', match: 'Seguro residencial', inicio: '2025-01-22', fim: '', st: 'ativa' },
  );
  BILLS.push(
    { id: 'b1', nome: 'Seguro do carro — renovação', cat: 'seguros', valor: 1850, m: 'BRL', venc: '2026-12-20', conta: 'a1', obs: 'Pagamento único com desconto', anexos: [], pagos: [], canc: false },
    { id: 'b2', nome: 'Tratamento dentário', cat: 'saude', valor: 600, m: 'BRL', venc: '2026-12-11', conta: 'a3', obs: 'Dividido em duas partes', anexos: ['orcamento_clinica.pdf'], pagos: [{ tx: T_DENT.id, v: 300, d: '2026-12-11' }], canc: false },
    { id: 'b3', nome: 'IPTU 2027 — cota única', cat: 'moradia', valor: 1420, m: 'BRL', venc: '2027-01-25', conta: 'a1', obs: '', anexos: [], pagos: [], canc: false },
    { id: 'b4', nome: 'Revisão do carro', cat: 'transporte', valor: 780, m: 'BRL', venc: '2026-11-28', conta: 'a1', obs: '', anexos: ['nota_oficina.pdf'], pagos: [{ tx: T_REV.id, v: 780, d: '2026-11-28' }], canc: false },
  );

  /* ---------- Documentos ---------- */
  DOCS.push(
    { id: 'd1', nome: 'extrato_aurora_nov2026.ofx', tipo: 'Extrato', env: '2026-12-02', per: '01/11 a 30/11/2026', st: 'processado', assoc: 'Conta principal', log: ['42 registros lidos', '39 lançamentos criados', '3 duplicados ignorados (identificador já existente)'] },
    { id: 'd2', nome: 'fatura_aurora_platinum_dez.pdf', tipo: 'Fatura', env: '2026-12-04', per: '04/11 a 03/12/2026', st: 'processado', assoc: 'Aurora Platinum — fatura dez/26', log: ['Fatura reconhecida', 'Total conferido com as compras registradas'] },
    { id: 'd3', nome: 'extrato_horizonte_nov.csv', tipo: 'Extrato', env: '2026-12-03', per: '01/11 a 30/11/2026', st: 'com falhas', assoc: 'Conta digital', log: ['31 registros lidos', '28 lançamentos criados', 'Linhas 12, 19 e 27 não processadas: data em formato inválido'] },
    { id: 'd4', nome: 'comprovante_aluguel_dez.pdf', tipo: 'Comprovante', env: '2026-12-08', per: 'dez/2026', st: 'processado', assoc: 'Aluguel — dez/26', log: ['Vinculado à transação "Aluguel" de 08/12/2026'] },
    { id: 'd5', nome: 'recibo_clinica_sorriso.jpg', tipo: 'Comprovante', env: '2026-12-11', per: 'dez/2026', st: 'aguardando revisão', assoc: 'Tratamento dentário', log: ['Dados extraídos automaticamente — confirme antes de usar'], ext: { d: '2026-12-11', desc: 'Clínica Sorriso — recibo', v: 300 } },
    { id: 'd6', nome: 'extrato_global_usd.xls', tipo: 'Extrato', env: '2026-12-09', per: '—', st: 'formato não suportado', assoc: 'Conta global', log: ['Formato .xls não é aceito. Exporte como CSV ou OFX.'] },
    { id: 'd7', nome: ARQ_DEZ, tipo: 'Extrato', env: '2026-12-14', per: '01/12 a 13/12/2026', st: 'processado', assoc: 'Conta principal', log: ['12 registros lidos', '9 já existiam (identificador da instituição)', '3 lançamentos aguardando conciliação'] },
  );

  /* ---------- Auditoria ---------- */
  AUDIT.push(...[
    { d: '2026-12-14', h: '08:02', a: 'Importação', r: ARQ_DEZ + ' — 3 lançamentos aguardando conciliação', u: 'Você' },
    { d: '2026-12-12', h: '19:31', a: 'Edição', r: 'Transação "Internet fibra" — categoria alterada', u: 'Você' },
    { d: '2026-12-11', h: '14:05', a: 'Pagamento parcial', r: 'Tratamento dentário — R$ 300,00', u: 'Você' },
    { d: '2026-12-10', h: '07:58', a: 'Conciliação', r: 'Pagamento fatura Aurora Platinum', u: 'Sistema' },
    { d: '2026-12-06', h: '10:12', a: 'Aporte em meta', r: 'Reserva de emergência — R$ 1.000,00', u: 'Você' },
    { d: '2026-12-04', h: '21:47', a: 'Documento enviado', r: 'fatura_aurora_platinum_dez.pdf', u: 'Você' },
    { d: '2026-12-03', h: '18:40', a: 'Importação com falhas', r: 'extrato_horizonte_nov.csv — 3 registros não processados', u: 'Sistema' },
    { d: '2026-12-01', h: '09:00', a: 'Orçamento criado', r: 'Dezembro/2026 copiado de novembro', u: 'Você' },
    { d: '2026-11-20', h: '16:22', a: 'Limite alterado', r: 'Horizonte Gold — alerta em 80%', u: 'Você' },
    { d: '2026-11-12', h: '11:09', a: 'Estorno', r: 'Loja Vestuário Centro — R$ 289,90', u: 'Sistema' },
  ].map((a, i) => ({ id: 'au' + (i + 1), ...a })));
}

/* Extrato de exemplo para demonstrar a importação (disponível com os dados de exemplo carregados) */
const SAMPLE_CSV = {
  arquivo: 'extrato_horizonte_dez.csv', conta: 'a3',
  cab: ['Data', 'Histórico', 'Valor', 'Identificador'],
  linhas: () => {
    const n = SETTINGS.demoShift || 0, br = iso => { const [y, m, d] = addM(iso, n).split('-'); return `${d}/${m}/${y}`; };
    const pg = T.find(t => t.fat === 'c2:' + addM('2026-11-01', n).slice(0, 7));
    return [
      [br('2026-12-12'), 'DEB AUT INTERNET FIBRA', '-119,90', ''],
      [br('2026-12-11'), 'PIX RECEBIDO CLIENTE LUMEN', '1800,00', 'HZ-20261211-0039'],
      [br('2026-12-09'), 'FARMACIA SAO JORGE', '-64,30', 'HZ-20261209-0035'],
      [br('2026-12-08'), 'PADARIA BELA VISTA', '-18,50', 'HZ-20261208-0033'],
      [br('2026-12-11'), 'PIX ENV CLINICA SORRISO', '-300,00', 'HZ-20261211-0040'],
      [br('2026-11-27'), 'PAGAMENTO FATURA HORIZONTE', String(pg ? pg.v : -500).replace('.', ','), 'HZ-20261127-0020'],
      [br('2026-12-13'), 'TRANSF ENTRE CONTAS', 'abc', 'HZ-20261213-0044'],
    ];
  },
};
