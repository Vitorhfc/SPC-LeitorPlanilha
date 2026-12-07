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
  const done = () => {
    say(`${label} copiado.`, target);
    return true;
  };
  const fail = () => {
    const ok = fallbackCopy(text);
    say(ok ? `${label} copiado.` : 'Não foi possível copiar. Selecione o texto e use Ctrl+C.', target);
    return ok;
  };

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(done, fail);
    }
    return Promise.resolve(fail());
  } catch {
    return Promise.resolve(fail());
  }
}
