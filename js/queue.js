import { state } from './state.js';
import { $, brl, dateNum, esc, fmt, hasJuros, normSearch, sumOf } from './utils.js';

export const SORT_OPTIONS = [
  ['sheet', 'Ordem da planilha'],
  ['oldest', 'Vencimento mais antigo'],
  ['newest', 'Vencimento mais recente'],
  ['valueDesc', 'Maior valor em aberto'],
  ['valueAsc', 'Menor valor em aberto'],
  ['jurosDesc', 'Maior juros'],
  ['countDesc', 'Mais boletos'],
  ['nameAsc', 'Nome (A–Z)'],
  ['nameDesc', 'Nome (Z–A)'],
  ['codeAsc', 'Código do cliente']
];

export const WORKED_OPTIONS = [
  ['mixed', 'Manter na ordem'],
  ['last', 'Mandar para o fim'],
  ['hide', 'Ocultar da lista']
];

export const SORTS = {
  sheet: { key: null },
  oldest: { dir: 1, key: (c) => (c.boletos.length ? dateNum(c.boletos[0]) : null) },
  newest: { dir: -1, key: (c) => (c.boletos.length ? dateNum(c.boletos[c.boletos.length - 1]) : null) },
  valueDesc: { dir: -1, key: (c) => (c.boletos.length ? sumOf(c.boletos) : null) },
  valueAsc: { dir: 1, key: (c) => (c.boletos.length ? sumOf(c.boletos) : null) },
  jurosDesc: { dir: -1, key: (c) => (hasJuros(c.boletos) ? sumOf(c.boletos, 'juros') : null) },
  countDesc: { dir: -1, key: (c) => c.boletos.length },
  nameAsc: { dir: 1, key: (c) => c.name },
  nameDesc: { dir: -1, key: (c) => c.name },
  codeAsc: { dir: 1, key: (c) => (c.code ? Number(c.code) : null) }
};

function cmpKeys(x, y, dir) {
  if (x == null && y == null) return 0;
  if (x == null) return 1;
  if (y == null) return -1;
  if (typeof x === 'string') {
    return dir * x.localeCompare(y, 'pt-BR', { numeric: true, sensitivity: 'base' });
  }
  return dir * (x - y);
}

export function computeOrder(keep = state.sel) {
  const s = SORTS[state.sortBy] || SORTS.sheet;
  let idx = state.clients.map((_, i) => i);

  if (s.key) {
    idx.sort((a, b) => cmpKeys(s.key(state.clients[a]), s.key(state.clients[b]), s.dir) || a - b);
  }
  if (state.workedMode === 'last') {
    idx = idx
      .filter((i) => !state.clients[i].worked)
      .concat(idx.filter((i) => state.clients[i].worked));
  } else if (state.workedMode === 'hide') {
    idx = idx.filter((i) => !state.clients[i].worked || i === keep);
  }
  state.ord = idx;
}

export function firstInOrder() {
  const skip = $('skipWorked').checked || state.workedMode !== 'mixed';
  for (let k = 0; k < state.ord.length; k++) {
    if (!skip || !state.clients[state.ord[k]].worked) return state.ord[k];
  }
  return state.ord.length ? state.ord[0] : 0;
}

export function nextIndex() {
  const skip = $('skipWorked').checked;
  for (let k = state.ord.indexOf(state.sel) + 1; k < state.ord.length; k++) {
    if (!skip || !state.clients[state.ord[k]].worked) return state.ord[k];
  }
  return -1;
}

export function prevIndex() {
  if (state.navHistory.length) return state.navHistory[state.navHistory.length - 1];
  const p = state.ord.indexOf(state.sel);
  return p > 0 ? state.ord[p - 1] : -1;
}

function clientMatches(c, q) {
  if (!q) return true;
  const hay = normSearch([c.name, c.social, c.doc, c.code, c.email, c.phone].join(' '));
  const digitsQ = q.replace(/\D/g, '');
  if (hay.indexOf(q) >= 0) return true;
  if (digitsQ && [c.doc, c.code, c.phone].join(' ').replace(/\D/g, '').indexOf(digitsQ) >= 0) return true;
  return false;
}

export function renderClientList() {
  const q = normSearch($('clientSearch').value.trim());
  const items = [];

  state.ord.forEach((i) => {
    const c = state.clients[i];
    if (!clientMatches(c, q)) return;
    const open = sumOf(c.boletos);
    const first = c.boletos[0] ? ` · desde ${fmt(c.boletos[0].venc)}` : '';
    const labelBoletos = c.boletos.length === 1 ? 'boleto' : 'boletos';
    items.push(
      `<li><button type="button" class="client${c.worked ? ' worked' : ''}" data-i="${i}" aria-current="${i === state.sel}"><span class="n">${esc(c.name)}</span><span class="m">${c.boletos.length} ${labelBoletos} · ${brl.format(open)}${first}</span></button></li>`
    );
  });

  $('clients').innerHTML = items.join('');
  $('clientSearchEmpty').hidden = !(state.clients.length > 0 && items.length === 0);

  const hiddenN = state.workedMode === 'hide' ? state.clients.length - state.ord.length : 0;
  $('hiddenInfo').hidden = hiddenN === 0;
  if (hiddenN) {
    $('hiddenInfo').textContent = `${hiddenN} ${hiddenN === 1 ? 'cliente já trabalhado oculto da lista.' : 'clientes já trabalhados ocultos da lista.'}`;
  }
}