import { $ } from './utils.js';

let msgTimer;

export function say(msg, target = 'copyMsg') {
  const el = $(target);
  if (!el) return;
  el.textContent = msg;
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => {
    el.textContent = '';
  }, 3500);
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

export function copyText(text, label, target = 'copyMsg') {
  const done = () => say(`${label} copiado.`, target);
  const fail = () =>
    say(
      fallbackCopy(text) ? `${label} copiado.` : 'Não foi possível copiar. Selecione o texto e use Ctrl+C.',
      target
    );

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fail);
    } else {
      fail();
    }
  } catch {
    fail();
  }
}