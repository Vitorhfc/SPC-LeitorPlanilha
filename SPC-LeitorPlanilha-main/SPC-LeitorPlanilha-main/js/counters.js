import { getStorage, setStorage, state } from './state.js';
import { openDialog } from './dialogs.js';
import { $ } from './utils.js';

function renderPins(enabled) {
  const values = { clients: state.counterN, calls: state.callsN };
  document.querySelectorAll('[data-bubble]').forEach((bubble) => {
    const key = bubble.dataset.bubble;
    bubble.hidden = !(state.pinned[key] && enabled[key]);
    bubble.querySelector('b').textContent = values[key];
  });
  document.querySelectorAll('[data-pin]').forEach((btn) => {
    const key = btn.dataset.pin;
    btn.disabled = !enabled[key];
    btn.setAttribute('aria-pressed', String(state.pinned[key]));
    btn.querySelector('span').textContent = state.pinned[key] ? 'Fixado' : 'Fixar';
  });
}

function savePins() {
  setStorage('rc-fixados', JSON.stringify(state.pinned));
}

function goToCounters() {
  openDialog('counterDlg');
}

export function saveCounter() {
  setStorage('rc-contador-on', $('useCounter').checked ? '1' : '0');
  setStorage('rc-contador-n', String(state.counterN));
  setStorage('rc-ligacoes-on', $('useCalls').checked ? '1' : '0');
  setStorage('rc-ligacoes-n', String(state.callsN));
}

export function renderCounter() {
  const c = $('useCounter').checked;
  const l = $('useCalls').checked;

  $('clientsBody').hidden = !c;
  $('clientsOff').hidden = c;
  $('cntClients').classList.toggle('off', !c);

  $('callsBody').hidden = !l;
  $('callsOff').hidden = l;
  $('cntCalls').classList.toggle('off', !l);

  $('counterVal').textContent = state.counterN;
  $('callsVal').textContent = state.callsN;
  renderPins({ clients: c, calls: l });
}

export function registerClientProgress(clientKey) {
  const cOn = $('useCounter').checked;
  const lOn = $('useCalls').checked;
  if ((cOn || lOn) && !state.counted[clientKey]) {
    state.counted[clientKey] = true;
    if (cOn) state.counterN++;
    if (lOn) state.callsN++;
    saveCounter();
    renderCounter();
  }
}

function armReset(btn, fn) {
  let t;
  const label = btn.textContent;
  btn.addEventListener('click', () => {
    if (btn.dataset.armed) {
      clearTimeout(t);
      delete btn.dataset.armed;
      btn.textContent = label;
      fn();
      return;
    }
    btn.dataset.armed = '1';
    btn.textContent = 'Confirmar?';
    t = setTimeout(() => {
      delete btn.dataset.armed;
      btn.textContent = label;
    }, 3000);
  });
}

export function initCounters() {
  try {
    const savedPins = JSON.parse(getStorage('rc-fixados'));
    if (savedPins) Object.assign(state.pinned, savedPins);
  } catch {}

  $('useCounter').checked = getStorage('rc-contador-on') === '1';
  state.counterN = parseInt(getStorage('rc-contador-n', '0'), 10) || 0;
  $('useCalls').checked = getStorage('rc-ligacoes-on') === '1';
  state.callsN = parseInt(getStorage('rc-ligacoes-n', '0'), 10) || 0;

  $('useCounter').addEventListener('change', () => {
    saveCounter();
    renderCounter();
  });
  $('useCalls').addEventListener('change', () => {
    saveCounter();
    renderCounter();
  });

  armReset($('counterReset'), () => {
    state.counterN = 0;
    state.counted = {};
    saveCounter();
    renderCounter();
  });
  armReset($('callsReset'), () => {
    state.callsN = 0;
    saveCounter();
    renderCounter();
  });
  armReset($('resetAll'), () => {
    state.counterN = 0;
    state.callsN = 0;
    state.counted = {};
    saveCounter();
    renderCounter();
  });

  $('clientAdd').addEventListener('click', () => {
    state.counterN++;
    saveCounter();
    renderCounter();
  });
  $('clientSub').addEventListener('click', () => {
    if (state.counterN > 0) state.counterN--;
    saveCounter();
    renderCounter();
  });
  $('callAdd').addEventListener('click', () => {
    state.callsN++;
    saveCounter();
    renderCounter();
  });
  $('callSub').addEventListener('click', () => {
    if (state.callsN > 0) state.callsN--;
    saveCounter();
    renderCounter();
  });

  document.querySelectorAll('[data-pin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { pin } = btn.dataset;
      state.pinned[pin] = !state.pinned[pin];
      savePins();
      renderCounter();
    });
  });

  document.querySelectorAll('[data-bubble]').forEach((bubble) => {
    bubble.addEventListener('click', goToCounters);
  });

  renderCounter();
}