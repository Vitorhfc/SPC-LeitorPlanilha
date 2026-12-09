import { $ } from './utils.js';

const OK_EXT = /\.(xlsx|xlsm|xls|csv|tsv|txt)$/i;

const TEXT = {
  idle: ['Solte a planilha aqui', 'Arquivos .xlsx, .xlsm, .xls ou .csv'],
  drag: ['Pode soltar!', 'Solte para começar a leitura'],
  loading: ['Lendo a planilha…', 'Separando clientes, boletos e histórico'],
  done: ['Planilha pronta', ''],
  error: ['Não deu certo', '']
};

// Tela inicial: recebe a planilha (arrastar, escolher ou colar) e some quando há clientes carregados.
export function initWelcome({ onFile, onPaste }) {
  const root = $('welcome');
  const page = document.querySelector('.page');
  const pins = $('pins');
  const pick = $('wPick');
  const input = $('wInput');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let open = true;
  let dismissed = false;
  let loading = false;
  let drag = 0;
  let doneTimer;

  function set(state, extra) {
    root.dataset.state = state;
    const [title, hint] = TEXT[state];
    $('wTitleTxt').textContent = state === 'loading' && extra ? `Lendo ${extra}…` : title;
    $('wHint').textContent = extra && (state === 'done' || state === 'error') ? extra : hint;
    pick.textContent = state === 'error' ? 'Escolher outro arquivo' : 'Escolher arquivo';
  }

  function lock(on) {
    page.inert = on;
    pins.inert = on;
    document.body.style.overflow = on ? 'hidden' : '';
  }

  function show() {
    clearTimeout(doneTimer);
    open = true;
    loading = false;
    root.hidden = false;
    root.classList.remove('is-leaving');
    lock(true);
    set('idle');
    pick.focus({ preventScroll: true });
  }

  function hide(animate) {
    open = false;
    lock(false);
    if (!animate || reduce) {
      root.hidden = true;
      return;
    }
    root.classList.add('is-leaving');
    setTimeout(() => {
      if (!open) root.hidden = true;
    }, 500);
  }

  function handle(file) {
    if (!file || loading) return;
    if (!OK_EXT.test(file.name)) {
      set('error', 'Formato não suportado. Use .xlsx, .xlsm, .xls ou .csv.');
      return;
    }
    loading = true;
    set('loading', file.name);
    onFile(file);
  }

  // Chamado pelo App depois de cada leitura com a quantidade de clientes encontrados.
  function sync(count) {
    if (count > 0) {
      if (!open) return;
      if (loading) {
        loading = false;
        set('done', `${count} ${count === 1 ? 'cliente encontrado' : 'clientes encontrados'}`);
        doneTimer = setTimeout(() => hide(true), reduce ? 200 : 1100);
      } else {
        hide(false);
      }
      return;
    }
    if (loading) {
      loading = false;
      set('error', 'Não encontrei clientes nessa planilha. Confira se é a planilha de inadimplência.');
    } else if (!open && !dismissed) {
      show();
    }
  }

  function fail(msg) {
    if (!open) return;
    loading = false;
    set('error', msg);
  }

  function reopen() {
    dismissed = false;
    show();
  }

  pick.addEventListener('click', (e) => {
    e.stopPropagation();
    input.click();
  });
  input.addEventListener('change', () => {
    handle(input.files[0]);
    input.value = '';
  });
  $('wDrop').addEventListener('click', (e) => {
    if (!e.target.closest('button')) input.click();
  });
  $('wTheme').addEventListener('click', () => $('btnTheme').click());
  $('wSkip').addEventListener('click', () => {
    dismissed = true;
    hide(true);
    onPaste();
  });

  // Arrastar: aceita soltar em qualquer ponto da tela
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  root.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    drag++;
    if (!loading) set('drag');
  });
  root.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  root.addEventListener('dragleave', () => {
    drag = Math.max(0, drag - 1);
    if (!drag && !loading && root.dataset.state === 'drag') set('idle');
  });
  root.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    drag = 0;
    if (loading) return;
    set('idle');
    handle(e.dataTransfer.files[0]);
  });

  // Inclinação sutil da pasta acompanhando o mouse
  const stage = $('wStage');
  const folder = $('wFolder');
  if (!reduce) {
    stage.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      folder.style.setProperty('--ry', `${(x * 6).toFixed(2)}deg`);
      folder.style.setProperty('--rx', `${(-y * 5).toFixed(2)}deg`);
    });
    stage.addEventListener('pointerleave', () => {
      folder.style.setProperty('--ry', '0deg');
      folder.style.setProperty('--rx', '0deg');
    });
  }

  lock(true);
  set('idle');
  return { sync, fail, reopen };
}
