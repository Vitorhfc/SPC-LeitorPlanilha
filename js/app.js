import { copyText, say } from './clipboard.js';
import { initCounters, registerClientProgress } from './counters.js';
import { openDialog } from './dialogs.js';
import { renderHistory } from './history.js';
import { initImporter } from './importer.js';
import { initWelcome } from './welcome.js';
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
import { initRecords, refreshTime, resetContact, updateSheetsSendUi } from './records.js';
import { initPrintSim } from './printSim.js';
import { initRequests } from './requests.js';
import { getScriptPlainText, initSim, renderScript } from './scriptBuilder.js';
import {
  SHEETS_URL_KEY,
  clearSheetsSync,
  getSheetsToken,
  getSheetsUrl,
  getStorage,
  hasSheetsSync,
  isValidSheetsUrl,
  removeStorage,
  resetSim,
  saveSheetsSync,
  setStorage,
  sheetsAutoEnabled,
  state
} from './state.js';
import { $, brl, daysLate, esc, fmt, hasJuros, money, sumOf } from './utils.js';
import { buildView, initViewer, syncFilterForm } from './viewer.js';

let welcome;

function setTab(name) {
  document.querySelector('.main').dataset.tab = name;
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
}

function collapseSheetIfLoaded() {
  if (state.clients.length) $('sheetPanel').open = false;
}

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
  $('rotTab').hidden = !c;
  $('wbName').hidden = !c;
  $('wbName').textContent = c ? c.name : '';
  $('wbName').title = c ? c.name : '';
  renderHistory();

  const hasNext = nextIndex() >= 0;
  document.querySelectorAll('.js-next').forEach((b) => (b.disabled = !hasNext));
  document.querySelectorAll('.js-prev').forEach((b) => (b.disabled = prevIndex() < 0));
  if (!c) {
    const tab = document.querySelector('.main').dataset.tab;
    if (tab === 'roteiro') setTab('cliente');
    return;
  }

  $('cWorked').hidden = !c.worked;
  $('cPos').textContent = `${state.ord.indexOf(state.sel) + 1} de ${state.ord.length}`;
  $('requestPreview').hidden = true;
  $('cName').textContent = c.name;
  $('cDoc').textContent = c.doc || `Sem CPF/CNPJ${c.code ? ` · cód. ${c.code}` : ''}`;
  $('nm').value = c.nm;
  $('em').value = c.email;
  $('ph').value = c.phone;

  // Coluna Tipo só ocupa espaço quando algum boleto traz esse dado
  $('boletos').closest('table').classList.toggle('no-tipo', !c.boletos.some((b) => b.tipo));
  $('boletos').innerHTML = c.boletos
    .map((b, i) => {
      const d = daysLate(b);
      let chip;
      if (d > 0) chip = `<span class="chip late">${d} ${d === 1 ? 'dia' : 'dias'} em atraso</span>`;
      else if (d === 0) chip = '<span class="chip soon">vence hoje</span>';
      else chip = `<span class="chip soon">vence em ${-d} ${d === -1 ? 'dia' : 'dias'}</span>`;

      return `<tr><td class="c-inc"><input type="checkbox" data-i="${i}"${b.include ? ' checked' : ''} aria-label="Incluir boleto de ${fmt(b.venc)}"></td><td data-l="Vencimento">${fmt(b.venc)}</td><td data-l="Tipo">${esc(b.tipo || '—')}</td><td class="mono" data-l="Nota">${esc(b.nota || '—')}</td><td class="num" data-l="Título">${money(b.titulo)}</td><td class="num" data-l="Juros">${money(b.juros)}</td><td class="num" data-l="Atualizado">${money(b.valor)}</td><td class="c-sit">${chip}</td></tr>`;
    })
    .join('');

  renderTotals();
}

function selectClient(i) {
  state.sel = i;
  state.histOpen = false;
  resetPhoneClicks();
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
  showClientPanel();
  copyPhoneLocal();
}

function showClientPanel() {
  setTab('cliente');
  $('clientPanel').open = true;
  $('clientPanel').scrollIntoView({ block: 'start' });
}

// Abre um cliente escolhido na modal "Ver tabela" (duplo clique), mantendo o "Cliente anterior" funcional.
function pickClient(ci) {
  if (ci !== state.sel) state.navHistory.push(state.sel);
  selectClient(ci);
  showClientPanel();
}

function prevClient() {
  const p = prevIndex();
  if (p < 0) return;
  if (state.navHistory.length) state.navHistory.pop();
  selectClient(p);
  showClientPanel();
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
  state.sheetRestored = false;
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

  $('status').textContent = '';

  renderClientList();
  renderClient();
  renderScript();
  syncFilterForm(filterStats);
  if (!state.clients.length) $('sheetPanel').open = true;
  persistSheet();
  syncPastePanel();
  welcome.sync(state.clients.length);
}

const SHEET_KEY = 'rc-planilha';
const KEEP_SHEET_KEY = 'rc-manter-planilha';
const SHEET_SRC_KEY = 'rc-planilha-origem';
const HIDE_PASTE_KEY = 'rc-ocultar-colar';
const ZERO_DDD_KEY = 'rc-zero-ddd';

// 'import' quando os dados vieram de um arquivo; 'paste' quando foram colados (ou não há dados).
let sheetSource = 'paste';

function setSheetSource(src) {
  sheetSource = src;
  if ($('keepSheet').checked) setStorage(SHEET_SRC_KEY, src);
}

// Puramente visual: o <textarea> continua existindo e sendo usado pelo importador.
function syncPastePanel() {
  const hide = $('hidePaste').checked && sheetSource === 'import' && state.clients.length > 0;
  $('sheetPanel').hidden = hide;
}

// Grava (ou apaga) a planilha colada/importada no localStorage, conforme a opção das preferências.
function persistSheet() {
  if (!$('keepSheet').checked) return;
  const txt = $('paste').value;
  if (!txt.trim()) {
    removeStorage(SHEET_KEY);
    removeStorage(SHEET_SRC_KEY);
    return;
  }
  try {
    localStorage.setItem(SHEET_KEY, txt);
    setStorage(SHEET_SRC_KEY, sheetSource);
  } catch {
    $('status').textContent += ' · Planilha grande demais para salvar no navegador.';
  }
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

function initDialogs() {
  // Modais nativos (<dialog>): centralizados, com fundo escurecido, foco preso e Esc para fechar
  document.querySelectorAll('[data-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => openDialog(btn.dataset.dialog));
  });
  document.querySelectorAll('dialog.dlg').forEach((dlg) => {
    dlg.querySelectorAll('[data-dialog-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
    // Clique no fundo escurecido (fora do cartão) fecha
    dlg.addEventListener('mousedown', (e) => {
      if (e.target === dlg) dlg.close();
    });
  });
}

// Indicador do botão no topo + botão manual da aba Registro refletem se há link salvo.
function refreshSheetsUi() {
  const on = hasSheetsSync();
  const btn = $('btnSheetsSync');
  const label = `Integração com a planilha (${on ? 'ativa' : 'desativada'})`;
  btn.classList.toggle('is-on', on);
  btn.title = label;
  btn.setAttribute('aria-label', label);
  updateSheetsSendUi();
}

function initSheetsSync() {
  const dlg = $('sheetsSyncDlg');
  const urlEl = $('sheetsWebhookUrl');
  const autoEl = $('sheetsAutoSend');
  const tokenEl = $('sheetsToken');
  const msg = $('sheetsMsg');

  const showMsg = (text, isError = false) => {
    msg.textContent = text;
    msg.classList.toggle('is-error', isError);
  };

  // Reabrir a modal sempre mostra o que está realmente salvo (descarta digitação não salva).
  $('btnSheetsSync').addEventListener('click', () => {
    urlEl.value = getSheetsUrl();
    autoEl.checked = sheetsAutoEnabled();
    tokenEl.value = getSheetsToken();
    showMsg('');
  });

  const save = () => {
    const url = urlEl.value.trim();
    if (!url) {
      showMsg('Cole o link do Web App ou use “Remover / Desativar”.', true);
      urlEl.focus();
      return;
    }
    if (!isValidSheetsUrl(url)) {
      showMsg('Link inválido. Use o endereço https://script.google.com/macros/s/.../exec.', true);
      urlEl.focus();
      return;
    }
    saveSheetsSync(url, autoEl.checked, tokenEl.value);
    refreshSheetsUi();
    dlg.close();
  };

  $('sheetsSaveUrl').addEventListener('click', save);
  [urlEl, tokenEl].forEach((el) =>
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        save();
      }
    })
  );
  $('sheetsClearUrl').addEventListener('click', () => {
    clearSheetsSync();
    urlEl.value = '';
    tokenEl.value = '';
    refreshSheetsUi();
    dlg.close();
  });

  // Alteração feita em outra aba do navegador
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === SHEETS_URL_KEY) refreshSheetsUi();
  });

  refreshSheetsUi();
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
  let d = $('ph').value.replace(/\D/g, '');
  if (d.length >= 12 && d.slice(0, 2) === '55') d = d.slice(2);
  // Remove um zero de discagem que já venha na planilha, para o DDD ficar sempre nas 2 primeiras posições.
  if (d.length >= 11 && d[0] === '0') d = d.slice(1);
  return d;
}

// Copia o telefone sem DDD (usado pelo botão e ao avançar para o próximo cliente).
function copyPhoneLocal() {
  const d = phoneDigits();
  if (!d) {
    say('Telefone vazio.', 'phoneMsg');
    return;
  }
  copyText(d.length >= 10 ? d.slice(2) : d, 'Sem DDD', 'phoneMsg');
  bumpPhone('local');
}

// Contador de cliques nos botões de telefone (por cliente; zera ao trocar de cliente).
const PHONE_BTNS = { ddd: 'copyPhoneDdd', local: 'copyPhone' };
const phoneClicks = { ddd: 0, local: 0 };

function bumpPhone(kind) {
  phoneClicks[kind] += 1;
  const btn = $(PHONE_BTNS[kind]);
  const badge = btn.querySelector('.ph-count');
  badge.textContent = phoneClicks[kind];
  badge.hidden = false;
  btn.classList.add('is-used');
  // Reinicia a animação de "pulso" a cada clique
  btn.classList.remove('is-hit');
  void btn.offsetWidth;
  btn.classList.add('is-hit');
}

function resetPhoneClicks() {
  Object.keys(PHONE_BTNS).forEach((kind) => {
    phoneClicks[kind] = 0;
    const btn = $(PHONE_BTNS[kind]);
    btn.classList.remove('is-used', 'is-hit');
    btn.querySelector('.ph-count').hidden = true;
  });
}

function bindEvents() {
  $('paste').addEventListener('input', () => {
    setSheetSource('paste');
    withBusy(() => {
      doParse();
      collapseSheetIfLoaded();
    });
  });
  document.querySelector('.tabs').addEventListener('click', (e) => {
    const t = e.target.closest('.tab');
    if (t) setTab(t.dataset.tab);
  });
  $('btnClear').addEventListener('click', () => {
    const hadData = state.clients.length > 0;
    $('paste').value = '';
    $('clientSearch').value = '';
    setSheetSource('paste');
    if (hadData) welcome.reopen();
    doParse();
    if (!hadData) $('paste').focus();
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

  $('keepSheet').addEventListener('change', () => {
    const on = $('keepSheet').checked;
    setStorage(KEEP_SHEET_KEY, on ? '1' : '0');
    if (on) persistSheet();
    else {
      removeStorage(SHEET_KEY);
      removeStorage(SHEET_SRC_KEY);
    }
  });

  $('zeroDdd').addEventListener('change', () => setStorage(ZERO_DDD_KEY, $('zeroDdd').checked ? '1' : '0'));

  $('hidePaste').addEventListener('change', () => {
    setStorage(HIDE_PASTE_KEY, $('hidePaste').checked ? '1' : '0');
    syncPastePanel();
  });

  $('agent').addEventListener('input', () => {
    setStorage('rc-agente', $('agent').value);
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
    const withZero = $('zeroDdd').checked && d.length >= 10 ? `0${d}` : d;
    copyText(withZero, 'Com DDD', 'phoneMsg');
    bumpPhone('ddd');
  });

  $('copyPhone').addEventListener('click', copyPhoneLocal);

  document.addEventListener('click', (e) => {
    if (e.target.closest('.js-next')) nextClient();
    else if (e.target.closest('.js-prev')) prevClient();
  });
}

function init() {
  initThemeAndCollapsibles();
  initDialogs();
  initSortControls();

  const savedAgent = getStorage('rc-agente');
  if (savedAgent) $('agent').value = savedAgent;
  $('skipWorked').checked = getStorage('rc-pular-trabalhados') === '1';
  $('keepSheet').checked = getStorage(KEEP_SHEET_KEY) === '1';
  $('zeroDdd').checked = getStorage(ZERO_DDD_KEY) === '1';
  $('hidePaste').checked = getStorage(HIDE_PASTE_KEY, '1') === '1';
  const savedSheet = $('keepSheet').checked ? getStorage(SHEET_KEY) : null;
  if (savedSheet) {
    $('paste').value = savedSheet;
    sheetSource = getStorage(SHEET_SRC_KEY) === 'import' ? 'import' : 'paste';
  }

  initRecords(() => setTab('registro'));
  initSheetsSync();
  initRequests();
  initSim();
  initPrintSim();
  initCounters();
  initViewer(onFiltersChanged, pickClient);

  let importer;
  welcome = initWelcome({
    onFile: (f) => importer.importFile(f),
    onPaste: () => {
      setSheetSource('paste');
      syncPastePanel();
      $('sheetPanel').open = true;
      $('paste').focus();
    }
  });

  importer = initImporter((tsv, fileName, where) => {
    $('paste').value = tsv;
    setSheetSource('import');
    state.clients = [];
    state.sel = 0;
    $('clientSearch').value = '';
    withBusy(() => {
      doParse();
      resetContact();
      collapseSheetIfLoaded();
    });
  }, (msg) => welcome.fail(msg));

  bindEvents();
  doParse();
  if (savedSheet) {
    collapseSheetIfLoaded();
    state.sheetRestored = true;
  }
}

init();
