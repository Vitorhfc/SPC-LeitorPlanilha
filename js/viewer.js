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

  let html = `<div class="vrow ${L.st}${brk}"${style}><div class="vc ln">${L.n}</div><div class="vc who" title="${esc(whoTitle)}">${esc(who)}</div>`;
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
  const hiddenMsg = hiddenN
    ? ` · ${hiddenN} ${hiddenN === 1 ? 'cliente trabalhado oculto' : 'clientes trabalhados ocultos'}`
    : '';
  const filterMsg = byFilter
    ? ` · ${byFilter} ${byFilter === 1 ? 'cliente oculto' : 'clientes ocultos'} por filtro`
    : '';
  $('viewerSummary').textContent = `${state.lastLines.length} linhas no total · ${ok} lidas em ${state.clients.length} clientes · ${ign} ignoradas · ${blank} vazias${hiddenMsg}${filterMsg}`;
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
  $('vFiltersToggle').textContent = active ? 'Filtros (ativos)' : 'Filtros';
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

function openViewer() {
  if (!state.lastLines.length) return;
  lastFocus = document.activeElement;
  headNames = findHeader(state.lastLines);
  $('viewer').hidden = false;
  buildView();
  $('viewerClose').focus();
}

function closeViewer() {
  $('viewer').hidden = true;
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

export function initViewer(onChange) {
  if (onChange) onFiltersChange = onChange;
  $('btnView').addEventListener('click', openViewer);
  $('vFiltersToggle').addEventListener('click', () => {
    const open = $('vFilters').hidden;
    $('vFilters').hidden = !open;
    $('vFiltersToggle').setAttribute('aria-expanded', String(open));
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