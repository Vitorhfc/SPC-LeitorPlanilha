import { copyText } from './clipboard.js';
import { state } from './state.js';
import { $, DOC_RE, brl, hasJuros, sumOf } from './utils.js';

const REQUEST_TEXT = {
  PARCELAMENTO: 'Pedido de PARCELAMENTO',
  DESCONTO: 'Pedido de DESCONTO',
  REENVIO: 'Solicitou o reenvio do boleto atualizado'
};

function buildRequest(kind) {
  const c = state.clients[state.sel];
  const form = document.querySelector(`[data-request-form="${kind}"]`);
  const fields = form ? Array.from(form.querySelectorAll('[data-request-field]')) : [];
  const details = fields
    .map((field) => {
      let value = field.value.trim();
      if (field.type === 'date' && value) {
        const parts = value.split('-');
        value = `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return value ? `${field.getAttribute('data-request-field')}: ${value}` : '';
    })
    .filter(Boolean);

  return [
    c.social || c.name,
    c.code || '[código do cliente]',
    c.phone.trim() || '[telefone da empresa]',
    c.email.trim() || '[e-mail NF]',
    '',
    REQUEST_TEXT[kind],
    '',
    details.join('\n')
  ].join('\n');
}

function fillRequestForm(form) {
  const c = state.clients[state.sel];
  if (!c || form.dataset.filled) return;
  form.dataset.filled = '1';

  const isCpf = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(c.doc);
  const vals = {
    empresa: c.doc ? c.social.replace(DOC_RE, '$2') : c.social,
    doc: c.doc,
    respNome: isCpf ? c.name : '',
    respEmail: c.email.trim(),
    respCpf: isCpf ? c.doc : ''
  };

  form.querySelectorAll('[data-fill]').forEach((f) => {
    const v = vals[f.getAttribute('data-fill')];
    if (v) f.value = v;
  });

  const inc = c.boletos.filter((b) => b.include);
  const d = form.querySelector('[data-fill="desconto"]');
  if (d) {
    const jur = sumOf(inc, 'juros');
    d.placeholder = hasJuros(inc) ? `${brl.format(jur * 0.2)} a ${brl.format(jur * 0.5)}` : '';
  }
}

export function resetRequestForms() {
  document.querySelectorAll('[data-request-form]').forEach((form) => {
    delete form.dataset.filled;
    form.hidden = true;
    form.querySelectorAll('input').forEach((field) => {
      field.value = '';
    });
  });
  $('requestPreview').textContent = '';
  $('requestPreview').hidden = true;
  $('quickMsg').textContent = '';
}

export function initRequests() {
  $('requestPanel').addEventListener('click', (e) => {
    const requestButton = e.target.closest('[data-request]');
    if (requestButton) {
      const kind = requestButton.getAttribute('data-request');
      document.querySelectorAll('[data-request-form]').forEach((form) => {
        form.hidden = form.getAttribute('data-request-form') !== kind;
      });
      const activeForm = document.querySelector(`[data-request-form="${kind}"]`);
      if (activeForm) fillRequestForm(activeForm);
      $('requestPreview').hidden = true;
      $('quickMsg').textContent = '';
      return;
    }

    const generateButton = e.target.closest('[data-generate-request]');
    if (!generateButton) return;

    const kind = generateButton.getAttribute('data-generate-request');
    const form = document.querySelector(`[data-request-form="${kind}"]`);
    if (!form) return;

    const invalidField = form.querySelector(':invalid');
    if (invalidField) {
      invalidField.reportValidity();
      invalidField.focus();
      return;
    }

    const text = buildRequest(kind);
    $('requestPreview').textContent = text;
    $('requestPreview').hidden = false;
    copyText(text, REQUEST_TEXT[kind], 'quickMsg');
  });
}