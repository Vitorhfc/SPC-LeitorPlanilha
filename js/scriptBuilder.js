import { clampPct, resetSim, sanitizeNegotiation, saveNegotiation, loadNegotiation, state } from './state.js';
import { $, M, V, brl, esc, fmt, hasJuros, listJoin, sumOf, getToday, toHtml, toPlain } from './utils.js';

const TAG = { say: 'Fala', do: 'Registrar', hint: 'Se pedir', rule: 'Regra' };

const round2 = (n) => Math.round(n * 100) / 100;
const pctTxt = (p) => `${+Number(p).toFixed(2)}`.replace('.', ',') + '%';

/* ---------- Simulação ---------- */

function currentInc() {
  const c = state.clients[state.sel];
  return c ? c.boletos.filter((b) => b.include) : [];
}

// Zera a simulação sempre que o cliente em tela mudar (inclusive via doParse).
function ensureSimClient() {
  const c = state.clients[state.sel];
  if (c && state.sim.key !== c.key) {
    resetSim();
    state.sim.key = c.key;
  }
}

// Desconto incide SOMENTE sobre os juros. Total negociado = títulos + juros com desconto.
export function calcSim(inc) {
  const jur = sumOf(inc, 'juros');
  const soma = sumOf(inc, 'titulo') + jur;
  const tot = soma > 0 ? soma : sumOf(inc);
  const tit = round2(tot - jur);
  const s = state.sim;
  const pct = s.discOn && jur > 0 ? clampPct(s.discPct) : 0;
  const desc = round2((jur * pct) / 100);
  const jurFinal = round2(jur - desc);
  const totNeg = round2(tit + jurFinal);
  const n = Math.min(Math.max(1, Math.floor(s.parcelas) || 1), state.negotiation.maxParcelas);
  return { tit, jur, tot, pct, desc, jurFinal, totNeg, n, parcela: totNeg / n };
}

function syncSimControls(r) {
  const s = state.sim;
  const { discMin, discMax, maxParcelas } = state.negotiation;
  const noJuros = r.jur <= 0;
  const on = s.discOn && !noJuros;
  const pct = clampPct(s.discPct);

  $('simDiscOn').checked = on;
  $('simDiscOn').disabled = noJuros;

  const range = $('simDiscRange');
  range.min = discMin;
  range.max = discMax;
  range.value = pct;
  range.disabled = !on;

  const num = $('simDiscNum');
  num.min = discMin;
  num.max = discMax;
  num.disabled = !on;
  if (document.activeElement !== num) num.value = pct;

  const sel = $('simParcelas');
  if (sel.options.length !== maxParcelas) {
    sel.innerHTML = Array.from({ length: maxParcelas }, (_, i) => `<option value="${i + 1}">${i + 1}x</option>`).join('');
  }
  sel.value = String(r.n);

  $('simHint').textContent = noJuros
    ? 'Sem juros nos boletos marcados: não há desconto a aplicar.'
    : `Desconto permitido: ${pctTxt(discMin)} a ${pctTxt(discMax)}, somente sobre os juros.`;
}

export function renderSim() {
  const c = state.clients[state.sel];
  if (!c) return;
  ensureSimClient();
  const r = calcSim(currentInc());
  $('simTit').textContent = brl.format(r.tit);
  $('simJur').textContent = brl.format(r.jur);
  $('simTot').textContent = brl.format(r.tot);
  $('simDesc').textContent = brl.format(r.desc);
  $('simJurFinal').textContent = brl.format(r.jurFinal);
  $('simTotNeg').textContent = brl.format(r.totNeg);
  $('simParc').textContent = brl.format(r.parcela);
  $('simParcLbl').textContent = r.n > 1 ? `Valor de cada parcela (${r.n}x)` : 'Valor da parcela (à vista, 1x)';
  syncSimControls(r);
}

/* ---------- Limites nos formulários de Pedido ao setor ---------- */

const REQ_FIELDS = {
  PARCELAMENTO: { disc: 'reqParcelamentoDesconto', par: 'reqParcelamentoParcelas' },
  DESCONTO: { disc: 'reqDescontoValor', par: 'reqDescontoParcelas' }
};

export function applyRequestLimits() {
  const { discMin, discMax, maxParcelas } = state.negotiation;
  Object.values(REQ_FIELDS).forEach((f) => {
    const d = $(f.disc);
    const p = $(f.par);
    if (d) {
      d.min = discMin;
      d.max = discMax;
    }
    if (p) {
      p.min = 1;
      p.max = maxParcelas;
    }
  });
}

function setField(id, val) {
  const el = $(id);
  if (!el) return;
  el.value = String(val);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

// Só pré-preenche se o operador mexeu no simulador para este cliente.
export function prefillRequest(type) {
  const f = REQ_FIELDS[type];
  if (!f || !state.clients[state.sel]) return;
  ensureSimClient();
  if (!state.sim.touched) return;
  const r = calcSim(currentInc());
  if (r.pct > 0) setField(f.disc, r.pct);
  setField(f.par, r.n);
}

/* ---------- Inicialização e eventos ---------- */

export function initSim(onChange = renderScript) {
  loadNegotiation();
  const cfg = () => {
    $('cfgDiscMin').value = state.negotiation.discMin;
    $('cfgDiscMax').value = state.negotiation.discMax;
    $('cfgMaxParc').value = state.negotiation.maxParcelas;
  };
  cfg();
  applyRequestLimits();

  const onCfg = () => {
    state.negotiation = sanitizeNegotiation({
      discMin: $('cfgDiscMin').value,
      discMax: $('cfgDiscMax').value,
      maxParcelas: $('cfgMaxParc').value
    });
    saveNegotiation();
    cfg();
    state.sim.discPct = clampPct(state.sim.discPct);
    state.sim.parcelas = Math.min(state.sim.parcelas, state.negotiation.maxParcelas);
    applyRequestLimits();
    onChange();
  };
  ['cfgDiscMin', 'cfgDiscMax', 'cfgMaxParc'].forEach((id) => $(id).addEventListener('change', onCfg));

  const touch = () => {
    state.sim.touched = true;
    onChange();
  };

  $('simDiscOn').addEventListener('change', () => {
    state.sim.discOn = $('simDiscOn').checked;
    state.sim.discPct = clampPct(state.sim.discPct);
    touch();
  });
  $('simDiscRange').addEventListener('input', () => {
    state.sim.discPct = clampPct($('simDiscRange').value);
    touch();
  });
  $('simDiscNum').addEventListener('input', () => {
    const v = parseFloat($('simDiscNum').value.replace(',', '.'));
    if (Number.isFinite(v)) {
      state.sim.discPct = clampPct(v);
      touch();
    }
  });
  $('simDiscNum').addEventListener('change', () => {
    $('simDiscNum').value = clampPct(state.sim.discPct);
  });
  $('simParcelas').addEventListener('change', () => {
    state.sim.parcelas = +$('simParcelas').value || 1;
    touch();
  });
  $('simReset').addEventListener('click', () => {
    resetSim();
    onChange();
  });
}

/* ---------- Roteiro ---------- */

export function buildScript() {
  const c = state.clients[state.sel];
  if (!c) return [];
  ensureSimClient();

  const inc = c.boletos.filter((b) => b.include);
  const nome = c.nm.trim();
  const ag = $('agent').value.trim();
  const email = c.email.trim();

  const N = nome ? V(nome) : M('nome do cliente');
  const A = ag ? V(ag) : M('atendente');
  const dates = inc.map((b) => fmt(b.venc));
  const plural = dates.length > 1;
  const D = dates.length ? V(listJoin(dates)) : M('datas de vencimento');
  const E = email ? V(email) : M('e-mail não encontrado na base');
  const AG = M('data combinada com o cliente');
  const hoje = V(fmt(getToday()));

  const open = [
    {
      k: 'say',
      t: `Olá, ${N}, tudo bem? Meu nome é ${A}, falo em nome da Paraná Clínicas. O motivo do meu contato hoje é bem rápido e bem importante.`
    },
    {
      k: 'say',
      t: plural
        ? `Identificamos que os boletos referentes às mensalidades com vencimento em ${D} ainda constam em aberto no nosso sistema. Como sabemos que a rotina é super corrida, liguei para entender se houve alguma divergência no recebimento dos boletos ou se você precisa que eu envie a segunda via agora mesmo por e-mail.`
        : `Identificamos que o boleto referente à mensalidade com vencimento em ${D} ainda consta em aberto no nosso sistema. Como sabemos que a rotina é super corrida, liguei para entender se houve alguma divergência no recebimento do boleto ou se você precisa que eu envie a segunda via agora mesmo por e-mail.`
    }
  ];

  const comNota = inc.filter((b) => b.nota);
  if ($('withNF').checked && comNota.length) {
    open.push({
      k: 'hint',
      t: comNota.map((b) => `${fmt(b.venc)} → nota ${V(b.nota)}`).join(' · ')
    });
  }

  const neg = state.negotiation;
  const maxP = neg.maxParcelas;
  const dMin = pctTxt(neg.discMin);
  const dMax = pctTxt(neg.discMax);
  const r = calcSim(inc);
  const simActive = r.pct > 0 || r.n > 1;

  const negotiation = [
    {
      k: 'rule',
      t: `Desconto de ${dMin} a ${dMax} somente sobre os juros, nunca sobre o valor do título. Parcelamento em até ${maxP}x sobre o valor total negociado, com pagamento via depósito em conta.`
    }
  ];

  if (hasJuros(inc)) {
    const dMinV = round2((r.jur * neg.discMin) / 100);
    const dMaxV = round2((r.jur * neg.discMax) / 100);
    negotiation.push({
      k: 'rule',
      t: `Título ${V(brl.format(r.tit))} + juros ${V(brl.format(r.jur))} = ${V(brl.format(r.tot))}. Desconto de ${dMin}: ${V(brl.format(dMinV))} (total ${V(brl.format(r.tot - dMinV))}). Desconto de ${dMax}: ${V(brl.format(dMaxV))} (total ${V(brl.format(r.tot - dMaxV))}). Em ${maxP}x: ${V(brl.format(r.tot / maxP))} sem desconto ou ${V(brl.format((r.tot - dMaxV) / maxP))} com ${dMax} de desconto.`
    });
  }

  if (simActive) {
    negotiation.push({
      k: 'rule',
      t: `Simulação atual: desconto de ${V(pctTxt(r.pct))} (${V(brl.format(r.desc))}) → juros finais ${V(brl.format(r.jurFinal))}; total negociado ${V(brl.format(r.totNeg))}, ${r.n > 1 ? `em ${V(r.n + 'x')} de ${V(brl.format(r.parcela))}` : `em parcela única de ${V(brl.format(r.parcela))}`}.`
    });
  }

  negotiation.push({
    k: 'say',
    t: `Compreendo perfeitamente, ${N}. Consigo te ajudar com uma condição especial: um desconto sobre os juros e, se preferir, o parcelamento em até ${maxP} vezes, com pagamento por depósito em conta. Qual dessas opções fica melhor para você?`
  });

  if (simActive) {
    negotiation.push({
      k: 'say',
      t: `Posso fechar o valor total em ${V(brl.format(r.totNeg))}${r.pct > 0 ? `, já com ${V(pctTxt(r.pct))} de desconto sobre os juros` : ''}, ${r.n > 1 ? `em ${V(r.n + ' parcelas')} de ${V(brl.format(r.parcela))}` : 'em parcela única'}, com pagamento por depósito em conta. Fica bom para você?`
    });
  }

  negotiation.push(
    {
      k: 'do',
      t: 'Se o cliente aceitar: colocar na planilha como aceite de parcelamento/desconto e enviar no WhatsApp. A equipe trata com ele a assinatura do termo de Concessão de Dívida e as orientações para o depósito.'
    },
    {
      k: 'do',
      t: `Se pedir outra condição (desconto sobre o título, mais de ${maxP}x ou qualquer coisa fora dessas regras): não negociar. Passar o caso no WhatsApp para análise caso a caso.`
    }
  );

  return [
    { title: 'Abertura', items: open },
    {
      title: 'Se o cliente disser “Não recebi”',
      items: [
        { k: 'say', t: `Perfeito, ${N}. Você precisa que eu mande um boleto atualizado por e-mail? Qual seria esse e-mail?` },
        { k: 'do', t: `Confirmar o e-mail que está na base: ${E}. Registrar a tratativa “reenvio do boleto atualizado” e mandar o pedido no WhatsApp.` }
      ]
    },
    {
      title: 'Se o cliente disser “Vou pagar hoje”',
      items: [
        { k: 'do', t: `Anotar a tratativa e, no campo observação, colocar a data do pagamento: ${hoje}.` }
      ]
    },
    {
      title: 'Se o cliente pedir um prazo',
      items: [
        {
          k: 'say',
          t: `Compreendo perfeitamente, ${N}. Vou deixar registrado no sistema que o pagamento será realizado até ${AG}. Lembrando que manter o plano em dia garante que nenhum colaborador tenha o atendimento suspenso em caso de emergência, combinado? Posso te reenviar o boleto atualizado com essa nova data?`
        },
        {
          k: 'do',
          t: `Se ele aceitar: confirmar o e-mail que está na base (${E}), registrar a tratativa “reenvio do boleto atualizado” e mandar o pedido no WhatsApp.`
        }
      ]
    },
    { title: 'Se o cliente pedir desconto ou parcelamento', items: negotiation }
  ];
}

export function renderScript() {
  renderSim();
  const secs = buildScript();
  $('scriptBody').innerHTML = secs
    .map(
      (s) =>
        `<div class="blk"><h3>${esc(s.title)}</h3>${s.items
          .map(
            (it) =>
              `<div class="line"><span class="tag ${it.k}">${TAG[it.k]}</span><p class="txt ${it.k}">${toHtml(it.t)}</p></div>`
          )
          .join('')}</div>`
    )
    .join('');
}

export function getScriptPlainText(onlyOpen) {
  let secs = buildScript();
  if (onlyOpen) secs = secs.slice(0, 1);
  return secs
    .map(
      (s) =>
        (onlyOpen ? '' : `${s.title.toUpperCase()}\n`) +
        s.items
          .map((it) => {
            const t = toPlain(it.t);
            if (it.k === 'say') return `Atendente: ${t}`;
            if (it.k === 'do') return `[Registrar] ${t}`;
            if (it.k === 'rule') return `[Regra] ${t}`;
            return `[Se pedir a nota fiscal] ${t}`;
          })
          .join('\n')
    )
    .join('\n\n');
}