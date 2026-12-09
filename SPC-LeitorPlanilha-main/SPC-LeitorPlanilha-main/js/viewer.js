import { clearFilters, dateInputNum, filtersActive, parseFilterList } from './queue.js';
import { state } from './state.js';
import { $, esc } from './utils.js';

const ROW_H = 28;
const LN_W = 58;
const WHO_W = 230;
const COL_W = 130;

let view = [];
let headNames = [];
let lastFocus = null;
let vTick = false;
let vpos = {};
let onFiltersChange = () => {};
let onPickClient = () => {};
let searchTimer = null;

const hueOf = (ci) => Math.round((ci * 137.508) % 360);

function findHeader(lines) {
  for (let i = 0; i < Math.min(lines.length, 60); i++) {
    const hit = lines[i].cells.some((c) => {
      const u = c.toUpperCase();
      return u === 'NOMESOCIAL' || u === 'VENCIMENTO';
    });
    if (hit) return lines[i].cells;
  }
  return [];
}

function whyKey(key) {
  if (key.indexOf('cod:') === 0) return `código ${key.slice(4)}`;
  if (key.indexOf('nome:') === 0) return 'nome';
  return `CPF/CNPJ ${key}`;
}

function rowHtml(L, prev) {
  const brk = prev && (prev.st !== L.st || prev.ci !== L.ci) ? ' brk' : '';
  const style = L.st === 'ok' ? ` style="--h:${hueOf(L.ci)}"` : '';
  let who;
  let whoTitle;

  if (L.st === 'ok') {
    const wk = state.clients[L.ci].worked;
    const pos = vpos[L.ci] != null ? vpos[L.ci] : L.ci;
    who = `${wk ? '✓ ' : ''}#${pos + 1} ${state.clients[L.ci].name}`;
    whoTitle = `Agrupado por ${whyKey(L.key)}${wk ? ' · já trabalhado' : ''}`;
  } else if (L.st === 'ign') {
    who = `IGNORADA · ${L.why}`;
    whoTitle = who;
  } else {
    who = 'linha vazia';
    whoTitle = who;
  }

  const cur = L.st === 'ok' && L.ci === state.sel ? ' cur' : '';
  const dci = L.st === 'ok' ? ` data-ci="${L.ci}"` : '';
  let html = `<div class="vrow ${L.st}${brk}${cur}"${style}${dci}><div class="vc ln">${L.n}</div><div class="vc who" title="${esc(whoTitle)}">${esc(who)}</div>`;
  for (let i = 0; i < L.cells.length; i++) {
    const c = L.cells[i];
    const cls = `vc${i === L.nameIdx ? ' k' : ''}${i === L.dateIdx ? ' d' : ''}`;
    html += `<div class="${cls}"${c ? ` title="${esc(c)}"` : ''}>${esc(c)}</div>`;
  }
  return `${html}</div>`;
}

function renderViewer() {
  const g = $('vgrid');
  if (!view.length) {
    $('vrows').innerHTML = '<div class="vempty">Nenhuma linha para mostrar com esse filtro.</div>';
    return;
  }
  const start = Math.max(0, Math.floor(g.scrollTop / ROW_H) - 8);
  const end = Math.min(view.length, start + Math.ceil(g.clientHeight / ROW_H) + 18);
  let html = '';
  for (let i = start; i < end; i++) {
    html += rowHtml(view[i], i > 0 ? view[i - 1] : null);
  }
  $('vrows').style.top = `${start * ROW_H}px`;
  $('vrows').innerHTML = html;
}

const nf = (n) => n.toLocaleString('pt-BR');
const chip = (n, label, cls = '') => `<span class="vchip${cls ? ` ${cls}` : ''}"><b>${nf(n)}</b>${label}</span>`;
const plural = (n, one, many) => (n === 1 ? one : many);

function updateViewerSummary() {
  let ok = 0;
  let ign = 0;
  let blank = 0;
  state.lastLines.forEach((L) => {
    if (L.st === 'ok') ok++;
    else if (L.st === 'ign') ign++;
    else blank++;
  });
  const byFilter = state.filterHidden.size;
  const hiddenN =
    state.workedMode === 'hide' ? Math.max(0, state.clients.length - byFilter - state.ord.length) : 0;

  const parts = [
    ...(state.sheetRestored ? [chip(1, 'planilha restaurada do navegador', 'accent')] : []),
    chip(view.length, `de ${nf(state.lastLines.length)} ${plural(state.lastLines.length, 'linha', 'linhas')} exibidas`),
    chip(state.clients.length, plural(state.clients.length, 'cliente', 'clientes')),
    chip(ok, plural(ok, 'linha lida', 'linhas lidas'))
  ];
  if (ign) parts.push(chip(ign, plural(ign, 'ignorada', 'ignoradas'), 'warn'));
  if (blank) parts.push(chip(blank, plural(blank, 'vazia', 'vazias')));
  if (hiddenN) parts.push(chip(hiddenN, plural(hiddenN, 'trabalhado oculto', 'trabalhados ocultos'), 'accent'));
  if (byFilter) parts.push(chip(byFilter, `${plural(byFilter, 'oculto', 'ocultos')} por filtro`, 'accent'));
  $('viewerSummary').innerHTML = parts.join('');
}

// Busca: um cliente que bate (nome/doc/código/razão) mostra todas as suas linhas; senão compara o texto da linha.
function matchesQuery(L, q, memo) {
  if (L.st === 'blank') return false;
  if (L.st === 'ok') {
    let hit = memo[L.ci];
    if (hit === undefined) {
      const c = state.clients[L.ci];
      hit = `${c.name || ''} ${c.doc || ''} ${c.code || ''} ${c.social || ''}`.toLowerCase().includes(q);
      memo[L.ci] = hit;
    }
    if (hit) return true;
  }
  if (L._s === undefined) L._s = L.cells.join(' ').toLowerCase();
  return L._s.includes(q);
}

export function buildView() {
  const onlyIgn = $('vOnlyIgn').checked;
  const showBlank = $('vShowBlank').checked;

  vpos = {};
  state.ord.forEach((ci, k) => {
    vpos[ci] = k;
  });

  let src = state.lastLines;
  if (state.sortBy === 'sheet' && state.workedMode === 'mixed') {
    if (state.filterHidden.size) {
      src = src.filter((L) => L.st !== 'ok' || !state.filterHidden.has(L.ci));
    }
  } else {
    const oks = [];
    const rest = [];
    state.lastLines.forEach((L) => {
      if (L.st !== 'ok') rest.push(L);
      else if (vpos[L.ci] != null) oks.push(L);
    });
    oks.sort((x, y) => vpos[x.ci] - vpos[y.ci] || x.n - y.n);
    src = oks.concat(rest);
  }

  view = src.filter((L) => {
    if (L.st === 'blank') return showBlank && !onlyIgn;
    return onlyIgn ? L.st === 'ign' : true;
  });

  const q = $('vSearch').value.trim().toLowerCase();
  if (q) {
    const memo = {};
    view = view.filter((L) => matchesQuery(L, q, memo));
  }

  updateViewerSummary();

  const totalW = LN_W + WHO_W + state.lastCols * COL_W;
  $('vspace').style.height = `${Math.max(view.length * ROW_H, 80)}px`;
  $('vspace').style.width = `${totalW}px`;
  $('vrows').style.width = `${totalW}px`;
  $('vhead').style.width = `${totalW}px`;

  let h = '<div class="vc ln">Linha</div><div class="vc who">Cliente</div>';
  for (let i = 0; i < state.lastCols; i++) {
    h += `<div class="vc" title="${esc(headNames[i] || '')}">${esc(headNames[i] || `Coluna ${i + 1}`)}</div>`;
  }
  $('vhead').innerHTML = h;
  $('vgrid').scrollTop = 0;
  renderViewer();
}

// Reflete state.filters/estatísticas no painel de filtros (botão, campos e mensagem).
export function syncFilterForm(stats = null) {
  const active = filtersActive();
  const f = state.filters;
  const kinds = (f.dateFrom != null || f.dateTo != null ? 1 : 0) + (f.list && f.list.length ? 1 : 0);
  const tgl = $('vFiltersToggle');
  tgl.innerHTML = active && kinds ? `Filtros <span class="vbadge">${kinds}</span>` : 'Filtros';
  tgl.classList.toggle('is-on', active);
  if (!active) {
    $('vDateFrom').value = '';
    $('vDateTo').value = '';
    $('vList').value = '';
    $('vListCol').value = 'name';
    $('vListMode').value = 'remove';
    $('vFilterMsg').textContent = '';
    return;
  }
  const n = state.filterHidden.size;
  const parts = [`${n} de ${state.clients.length} ${state.clients.length === 1 ? 'cliente oculto' : 'clientes ocultos'}`];
  if (stats && state.filters.list.length) {
    if (stats.noGroup) {
      parts.push('nenhum cliente tem GRUPO CLIENTE (inclua o cabeçalho ao colar a planilha)');
    } else if (stats.unmatched) {
      parts.push(`${stats.unmatched} ${stats.unmatched === 1 ? 'item da lista não encontrou' : 'itens da lista não encontraram'} cliente`);
    }
  }
  $('vFilterMsg').textContent = parts.join(' · ');
}

function applyFilterForm() {
  const from = dateInputNum($('vDateFrom').value);
  const to = dateInputNum($('vDateTo').value);
  if (from != null && to != null && from > to) {
    $('vFilterMsg').textContent = 'A data "De" é posterior à data "Até".';
    return;
  }
  state.filters = {
    dateFrom: from,
    dateTo: to,
    list: parseFilterList($('vList').value),
    listCol: $('vListCol').value,
    listMode: $('vListMode').value
  };
  onFiltersChange();
}

function goToCurrent() {
  const i = view.findIndex((L) => L.st === 'ok' && L.ci === state.sel);
  if (i < 0) return false;
  $('vgrid').scrollTop = Math.max(0, i * ROW_H - ROW_H * 3);
  renderViewer();
  return true;
}

function openViewer() {
  if (!state.lastLines.length) return;
  lastFocus = document.activeElement;
  headNames = findHeader(state.lastLines);
  $('viewer').hidden = false;
  $('vSearch').value = '';
  buildView();
  goToCurrent();
  $('viewerClose').focus();
}

function closeViewer() {
  $('viewer').hidden = true;
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

export function initViewer(onChange, onPick) {
  if (onChange) onFiltersChange = onChange;
  if (onPick) onPickClient = onPick;
  $('btnView').addEventListener('click', openViewer);
  $('vFiltersToggle').addEventListener('click', () => {
    const open = $('vFilters').hidden;
    $('vFilters').hidden = !open;
    $('vFiltersToggle').setAttribute('aria-expanded', String(open));
    renderViewer();
  });
  $('vFiltersClose').addEventListener('click', () => {
    $('vFilters').hidden = true;
    $('vFiltersToggle').setAttribute('aria-expanded', 'false');
    $('vFiltersToggle').focus();
    renderViewer();
  });
  $('vFilterApply').addEventListener('click', applyFilterForm);
  $('vFilterClear').addEventListener('click', () => {
    clearFilters();
    onFiltersChange();
  });
  $('viewerClose').addEventListener('click', closeViewer);
  $('viewer').addEventListener('click', (e) => {
    if (e.target === $('viewer')) closeViewer();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('viewer').hidden) closeViewer();
  });
  $('vSearch').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(buildView, 150);
  });
  $('vGoCur').addEventListener('click', goToCurrent);
  $('vrows').addEventListener('dblclick', (e) => {
    const row = e.target.closest('.vrow[data-ci]');
    if (!row) return;
    const ci = +row.getAttribute('data-ci');
    closeViewer();
    onPickClient(ci);
  });
  $('vOnlyIgn').addEventListener('change', buildView);
  $('vShowBlank').addEventListener('change', buildView);
  $('vgrid').addEventListener('scroll', () => {
    if (vTick) return;
    vTick = true;
    requestAnimationFrame(() => {
      vTick = false;
      renderViewer();
    });
  });
  window.addEventListener('resize', () => {
    if (!$('viewer').hidden) renderViewer();
  });
}