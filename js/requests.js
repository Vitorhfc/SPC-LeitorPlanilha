import { copyText } from './clipboard.js';
import { state } from './state.js';
import { prefillRequest } from './scriptBuilder.js';
import { $, DOC_RE, brl, hasJuros, sumOf } from './utils.js';

const onlyDigits = (v) => v.replace(/\D/g, '');

function maskCpf(v) {
  const d = onlyDigits(v).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1-$2');
}

function maskCnpj(v) {
  const d = onlyDigits(v).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

const MASKS = {
  cpf: maskCpf,
  // campo "CNPJ" também recebe CPF (pessoa física): alterna pelo nº de dígitos
  doc: (v) => (onlyDigits(v).length <= 11 ? maskCpf(v) : maskCnpj(v))
};

function applyMask(field) {
  const fn = MASKS[field.getAttribute('data-mask')];
  if (fn) field.value = fn(field.value);
}

function jurosTotal() {
  const c = state.clients[state.sel];
  return c ? sumOf(c.boletos.filter((b) => b.include), 'juros') : 0;
}

function updateDiscountHint(field) {
  const hint = field.closest('.field')?.querySelector('[data-discount-hint]');
  if (!hint) return;
  const jur = jurosTotal();
  const pct = parseFloat(String(field.value).replace(',', '.'));
  if (!jur) {
    hint.textContent = '';
  } else if (Number.isFinite(pct) && pct > 0) {
    hint.textContent = `= ${brl.format((jur * pct) / 100)} sobre ${brl.format(jur)} de juros`;
  } else {
    const { discMin, discMax } = state.negotiation;
    const p = (n) => String(n).replace('.', ',');
    hint.textContent = `${p(discMin)}% a ${p(discMax)}% = ${brl.format((jur * discMin) / 100)} a ${brl.format((jur * discMax) / 100)}`;
  }
}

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
      if (field.getAttribute('data-fill') === 'desconto' && value) {
        const pct = parseFloat(value.replace(',', '.'));
        const jur = jurosTotal();
        if (Number.isFinite(pct)) {
          value = jur ? `${pct}% (${brl.format((jur * pct) / 100)})` : `${pct}%`;
        }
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
    if (f.hasAttribute('data-mask')) applyMask(f);
  });

  const inc = c.boletos.filter((b) => b.include);
  const d = form.querySelector('[data-fill="desconto"]');
  if (d) {
    d.placeholder = hasJuros(inc) ? `${state.negotiation.discMin} a ${state.negotiation.discMax}` : '';
    updateDiscountHint(d);
  }
}

export function resetRequestForms() {
  document.querySelectorAll('[data-request-form]').forEach((form) => {
    delete form.dataset.filled;
    form.hidden = true;
    form.querySelectorAll('input').forEach((field) => {
      field.value = '';
    });
    form.querySelectorAll('[data-discount-hint]').forEach((h) => {
      h.textContent = '';
    });
  });
  document.querySelectorAll('[data-request]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  $('requestPreview').textContent = '';
  $('requestPreview').hidden = true;
  $('quickMsg').textContent = '';
}

export function initRequests() {
  $('requestPanel').addEventListener('input', (e) => {
    const f = e.target;
    if (f.hasAttribute('data-mask')) applyMask(f);
    if (f.getAttribute('data-fill') === 'desconto') updateDiscountHint(f);
  });

  $('requestPanel').addEventListener('click', (e) => {
    const requestButton = e.target.closest('[data-request]');
    if (requestButton) {
      const kind = requestButton.getAttribute('data-request');
      document.querySelectorAll('[data-request]').forEach((b) => b.setAttribute('aria-pressed', String(b === requestButton)));
      document.querySelectorAll('[data-request-form]').forEach((form) => {
        form.hidden = form.getAttribute('data-request-form') !== kind;
      });
      const activeForm = document.querySelector(`[data-request-form="${kind}"]`);
      if (activeForm) fillRequestForm(activeForm);
      prefillRequest(kind);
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