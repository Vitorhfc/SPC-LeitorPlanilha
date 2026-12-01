import { copyText, say } from './clipboard.js';
import { initCounters, registerClientProgress } from './counters.js';
import { renderHistory } from './history.js';
import { initImporter } from './importer.js';
import { parseSheetText } from './parser.js';
import {
  SORT_OPTIONS,
  SORTS,
  WORKED_OPTIONS,
  clearFilters,
  computeHidden,
  computeOrder,
  firstInOrder,
  nextIndex,
  prevIndex,
  renderClientList
} from './queue.js';
import { initRecords, refreshTime, resetContact, syncContactPerson } from './records.js';
import { initRequests } from './requests.js';
import { getScriptPlainText, initSim, renderScript } from './scriptBuilder.js';
import { getStorage, resetSim, setStorage, state } from './state.js';
import { $, brl, daysLate, esc, fmt, hasJuros, money, sumOf } from './utils.js';
import { buildView, initViewer, syncFilterForm } from './viewer.js';

function renderTotals() {
  const c = state.clients[state.sel];
  if (!c) return;
  const inc = c.boletos.filter((b) => b.include);
  if (!c.boletos.length) {
    $('totals').textContent = 'Nenhuma data de vencimento foi encontrada nas linhas deste cliente.';
    return;
  }
  const labelBoleto = c.boletos.length === 1 ? 'boleto' : 'boletos';
  const jurosTxt = hasJuros(inc)
    ? ` (título ${brl.format(sumOf(inc, 'titulo'))} + juros ${brl.format(sumOf(inc, 'juros'))})`
    : '';
  $('totals').textContent = `${inc.length} de ${c.boletos.length} ${labelBoleto} no roteiro · ${brl.format(sumOf(inc))} em aberto${jurosTxt}`;
}

function renderClient() {
  const hiddenByFilter = state.filterHidden.has(state.sel);
  const c = hiddenByFilter ? null : state.clients[state.sel];
  const empty = $('emptyState');
  if (!empty.dataset.def) empty.dataset.def = empty.textContent;
  empty.textContent = hiddenByFilter
    ? 'Todos os clientes estão ocultos pelos filtros ativos. Ajuste ou limpe os filtros.'
    : empty.dataset.def;
  $('histPanel').hidden = hiddenByFilter;
  empty.hidden = !!c;
  $('clientBody').hidden = !c;
  $('scriptPanel').hidden = !c;
  $('requestPanel').hidden = !c;
  renderHistory();

  const hasNext = nextIndex() >= 0;
  document.querySelectorAll('.js-next').forEach((b) => (b.disabled = !hasNext));
  document.querySelectorAll('.js-prev').forEach((b) => (b.disabled = prevIndex() < 0));
  if (!c) return;

  $('cWorked').hidden = !c.worked;
  $('cPos').textContent = `${state.ord.indexOf(state.sel) + 1} de ${state.ord.length}`;
  $('requestPreview').hidden = true;
  $('cName').textContent = c.name;
  $('cDoc').textContent = c.doc || `Sem CPF/CNPJ${c.code ? ` · cód. ${c.code}` : ''}`;
  $('nm').value = c.nm;
  $('em').value = c.email;
  $('ph').value = c.phone;

  $('boletos').innerHTML = c.boletos
    .map((b, i) => {
      const d = daysLate(b);
      let chip;
      if (d > 0) chip = `<span class="chip late">${d} ${d === 1 ? 'dia' : 'dias'} em atraso</span>`;
      else if (d === 0) chip = '<span class="chip soon">vence hoje</span>';
      else chip = `<span class="chip soon">vence em ${-d} ${d === -1 ? 'dia' : 'dias'}</span>`;

      return `<tr><td><input type="checkbox" data-i="${i}"${b.include ? ' checked' : ''} aria-label="Incluir boleto de ${fmt(b.venc)}"></td><td>${fmt(b.venc)}</td><td>${esc(b.tipo || '—')}</td><td class="mono">${esc(b.nota || '—')}</td><td class="num">${money(b.titulo)}</td><td class="num">${money(b.juros)}</td><td class="num">${money(b.valor)}</td><td>${chip}</td></tr>`;
    })
    .join('');

  renderTotals();
}

function selectClient(i) {
  state.sel = i;
  state.histOpen = false;
  computeOrder();
  refreshTime();
  resetContact();
  renderClientList();
  renderClient();
  resetSim();
  renderScript();
}

function nextClient() {
  const n = nextIndex();
  if (n < 0) return;
  const cur = state.clients[state.sel];
  cur.worked = true;
  registerClientProgress(cur.key);
  state.navHistory.push(state.sel);
  selectClient(n);
  $('clientPanel').open = true;
  $('clientPanel').scrollIntoView({ block: 'start' });
}

function prevClient() {
  const p = prevIndex();
  if (p < 0) return;
  if (state.navHistory.length) state.navHistory.pop();
  selectClient(p);
  $('clientPanel').open = true;
  $('clientPanel').scrollIntoView({ block: 'start' });
}

// Recalcula ocultos/fila após aplicar ou limpar filtros, preservando o cliente atual quando possível.
function onFiltersChanged() {
  const stats = computeHidden();
  state.navHistory = state.navHistory.filter((i) => !state.filterHidden.has(i));
  computeOrder();

  let moved = false;
  if (state.filterHidden.has(state.sel)) {
    state.sel = firstInOrder();
    computeOrder();
    state.histOpen = false;
    moved = true;
  }

  if (moved && state.ord.length) {
    selectClient(state.sel);
  } else {
    renderClientList();
    renderClient();
    renderScript();
  }
  syncFilterForm(stats);
  if (!$('viewer').hidden) buildView();
}

function doParse() {
  const prevKey = state.clients[state.sel] ? state.clients[state.sel].key : null;
  const res = parseSheetText($('paste').value);

  state.clients = res.clients;
  state.lastLines = res.lines;
  state.lastCols = res.maxCols;

  $('btnView').disabled = !state.lastLines.some((L) => L.st !== 'blank');
  $('clientSearch').disabled = state.clients.length === 0;
  if (!state.clients.length) $('clientSearch').value = '';

  const filterStats = computeHidden();
  const idx = state.clients.findIndex((c) => c.key === prevKey);
  state.navHistory = [];
  state.histOpen = false;

  if (idx >= 0 && !state.filterHidden.has(idx)) {
    state.sel = idx;
    computeOrder();
  } else {
    computeOrder(-1);
    state.sel = firstInOrder();
    computeOrder();
  }

  let s = `${res.used} ${res.used === 1 ? 'linha lida' : 'linhas lidas'} · ${state.clients.length} ${state.clients.length === 1 ? 'cliente' : 'clientes'}`;
  if (res.skipped) {
    s += ` · ${res.skipped} ${res.skipped === 1 ? 'linha ignorada' : 'linhas ignoradas'} (sem nome de cliente ou vencimento)`;
  }
  $('status').textContent = $('paste').value.trim() ? s : '';

  renderClientList();
  renderClient();
  renderScript();
  syncFilterForm(filterStats);
}

function withBusy(fn) {
  const sp = $('spinner');
  sp.hidden = false;
  $('status').textContent = 'Processando dados…';
  // Dois frames: garante que o spinner seja pintado antes do parse (síncrono) travar a thread.
  requestAnimationFrame(() =>
    setTimeout(() => {
      try {
        fn();
      } finally {
        sp.hidden = true;
      }
    }, 0)
  );
}

function initThemeAndCollapsibles() {
  const root = document.documentElement;
  const savedTheme = getStorage('rc-tema');
  if (savedTheme === 'dark' || savedTheme === 'light') {
    root.setAttribute('data-theme', savedTheme);
  }

  $('btnTheme').addEventListener('click', () => {
    const isDark =
      root.getAttribute('data-theme') === 'dark' ||
      (!root.hasAttribute('data-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const next = isDark ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    setStorage('rc-tema', next);
  });

  let closedGroups = [];
  try {
    closedGroups = JSON.parse(getStorage('rc-grupos-fechados')) || [];
  } catch {}

  document.querySelectorAll('details.collapsible').forEach((d) => {
    if (closedGroups.indexOf(d.id) >= 0) d.open = false;
    d.addEventListener('toggle', () => {
      const i = closedGroups.indexOf(d.id);
      if (d.open && i >= 0) closedGroups.splice(i, 1);
      else if (!d.open && i < 0) closedGroups.push(d.id);
      setStorage('rc-grupos-fechados', JSON.stringify(closedGroups));
    });
  });

  document.querySelectorAll('details.collapsible > summary').forEach((summary) => {
    summary.addEventListener('click', (e) => {
      if (e.target.closest('input')) e.preventDefault();
    });
    summary.addEventListener('keyup', (e) => {
      if (e.target !== summary) e.preventDefault();
    });
  });
}

function initSortControls() {
  const fillSelect = (selEl, pairs) => {
    selEl.innerHTML = pairs.map((p) => `<option value="${p[0]}">${p[1]}</option>`).join('');
  };

  document.querySelectorAll('.js-sort').forEach((s) => fillSelect(s, SORT_OPTIONS));
  document.querySelectorAll('.js-worked').forEach((s) => fillSelect(s, WORKED_OPTIONS));

  const syncSortControls = () => {
    document.querySelectorAll('.js-sort').forEach((s) => (s.value = state.sortBy));
    document.querySelectorAll('.js-worked').forEach((s) => (s.value = state.workedMode));
  };

  const savedSort = getStorage('rc-ordem');
  const savedWorked = getStorage('rc-trabalhados');
  if (savedSort && SORTS[savedSort]) state.sortBy = savedSort;
  if (savedWorked === 'last' || savedWorked === 'hide') state.workedMode = savedWorked;
  syncSortControls();

  document.querySelectorAll('.js-sort').forEach((s) => {
    s.addEventListener('change', () => {
      state.sortBy = s.value;
      syncSortControls();
      setStorage('rc-ordem', state.sortBy);
      if (state.clients.length) {
        state.navHistory = [];
        computeOrder(-1);
        selectClient(firstInOrder());
        $('clients').scrollTop = 0;
      }
      if (!$('viewer').hidden) buildView();
    });
  });

  document.querySelectorAll('.js-worked').forEach((s) => {
    s.addEventListener('change', () => {
      state.workedMode = s.value;
      syncSortControls();
      setStorage('rc-trabalhados', state.workedMode);
      computeOrder();
      renderClientList();
      renderClient();
      if (!$('viewer').hidden) buildView();
    });
  });
}

function phoneDigits() {
  const d = $('ph').value.replace(/\D/g, '');
  return d.length >= 12 && d.slice(0, 2) === '55' ? d.slice(2) : d;
}

function bindEvents() {
  $('paste').addEventListener('input', () => withBusy(doParse));
  $('btnClear').addEventListener('click', () => {
    $('paste').value = '';
    $('clientSearch').value = '';
    doParse();
    $('paste').focus();
  });

  $('clientSearch').addEventListener('input', renderClientList);
  $('filterClear').addEventListener('click', () => {
    clearFilters();
    onFiltersChanged();
  });
  $('clients').addEventListener('click', (e) => {
    const b = e.target.closest('.client');
    if (b) selectClient(+b.getAttribute('data-i'));
  });

  $('nm').addEventListener('input', () => {
    state.clients[state.sel].nm = $('nm').value;
    renderScript();
  });
  $('em').addEventListener('input', () => {
    state.clients[state.sel].email = $('em').value;
    renderScript();
  });
  $('ph').addEventListener('input', () => {
    state.clients[state.sel].phone = $('ph').value;
  });

  $('boletos').addEventListener('change', (e) => {
    const cb = e.target;
    if (!cb.matches('input[type="checkbox"]')) return;
    state.clients[state.sel].boletos[+cb.getAttribute('data-i')].include = cb.checked;
    renderTotals();
    renderScript();
  });

  $('withNF').addEventListener('change', renderScript);
  $('histToggle').addEventListener('click', () => {
    state.histOpen = !state.histOpen;
    renderHistory();
  });

  $('skipWorked').addEventListener('change', () => {
    setStorage('rc-pular-trabalhados', $('skipWorked').checked ? '1' : '0');
    renderClient();
  });

  $('agent').addEventListener('input', () => {
    setStorage('rc-agente', $('agent').value);
    syncContactPerson();
    renderScript();
  });

  $('copyAll').addEventListener('click', () => copyText(getScriptPlainText(false), 'Roteiro'));
  $('copyOpen').addEventListener('click', () => copyText(getScriptPlainText(true), 'Abertura'));

  $('copyPhoneDdd').addEventListener('click', () => {
    const d = phoneDigits();
    if (!d) {
      say('Telefone vazio.', 'phoneMsg');
      return;
    }
    copyText(d, 'Com DDD', 'phoneMsg');
  });

  $('copyPhone').addEventListener('click', () => {
    const d = phoneDigits();
    if (!d) {
      say('Telefone vazio.', 'phoneMsg');
      return;
    }
    copyText(d.length >= 10 ? d.slice(2) : d, 'Sem DDD', 'phoneMsg');
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('.js-next')) nextClient();
    else if (e.target.closest('.js-prev')) prevClient();
  });
}

function init() {
  initThemeAndCollapsibles();
  initSortControls();

  const savedAgent = getStorage('rc-agente');
  if (savedAgent) $('agent').value = savedAgent;
  $('skipWorked').checked = getStorage('rc-pular-trabalhados') === '1';

  initRecords();
  syncContactPerson();
  initRequests();
  initSim();
  initCounters();
  initViewer(onFiltersChanged);

  initImporter((tsv, fileName, where) => {
    $('paste').value = tsv;
    state.clients = [];
    state.sel = 0;
    $('clientSearch').value = '';
    withBusy(() => {
      doParse();
      resetContact();
      $('status').textContent = `Importado: ${fileName}${where} · ${$('status').textContent}`;
    });
  });

  bindEvents();
  doParse();
}

init();