import { state } from './state.js';
import { $, esc, fmt } from './utils.js';

function histItemHtml(e) {
  const chip = e.ok ? `<span class="chip ${/^SIM/i.test(e.ok) ? 'yes' : 'no'}">${esc(e.ok)}</span>` : '';
  const row = (label, val) =>
    `<div class="hist-f"><span class="lbl">${label}</span><span>${val ? esc(val) : '—'}</span></div>`;
  const times = e.ns.length > 1 ? `<span class="chip times">${e.ns.length} contatos iguais</span>` : '';

  return (
    `<div class="hist-item"><div class="hist-h"><b>${e.date ? fmt(e.date) : 'Sem data'}</b>${chip}${times}<span class="doc">ref. ${e.ns.join(', ')}</span></div>` +
    `<div class="hist-grid">${row('Pessoa', e.who)}${row('Tratativa', e.treat)}${row('Observação', e.obs)}</div></div>`
  );
}

function groupHist(list) {
  const byKey = {};
  const out = [];
  list.forEach((e) => {
    const k = [e.date ? fmt(e.date) : '', e.ok, e.who, e.treat, e.obs].join('\u0001');
    if (byKey[k]) {
      byKey[k].ns.push(e.n);
    } else {
      byKey[k] = { date: e.date, ok: e.ok, who: e.who, treat: e.treat, obs: e.obs, ns: [e.n] };
      out.push(byKey[k]);
    }
  });
  return out;
}

export function getLastContact(c) {
  const g = groupHist(c.hist);
  const dated = g.filter((e) => e.date);
  return dated.length ? dated[dated.length - 1] : g[g.length - 1];
}

export function renderHistory() {
  const c = state.clients[state.sel];
  $('histPanel').hidden = !c;
  if (!c) return;

  const h = c.hist;
  const g = groupHist(h);
  const last = getLastContact(c);

  $('histCount').textContent = h.length ? `${h.length} ${h.length === 1 ? 'contato' : 'contatos'}` : '';
  $('histLast').innerHTML = last
    ? `<p class="lbl hist-title">Último contato</p>${histItemHtml(last)}`
    : '<p class="empty">Sem histórico de contato para este cliente.</p>';

  $('histRepeat').hidden = !last;
  $('histToggle').hidden = g.length < 2;
  $('histToggle').textContent = state.histOpen
    ? 'Ocultar histórico completo'
    : `Ver todo o histórico (${h.length})`;
  $('histToggle').setAttribute('aria-expanded', String(state.histOpen));

  const showAll = state.histOpen && g.length > 1;
  $('histAll').hidden = !showAll;
  $('histAll').innerHTML = showAll
    ? `<p class="lbl hist-title">Histórico completo</p>${g.slice().reverse().map(histItemHtml).join('')}`
    : '';
}