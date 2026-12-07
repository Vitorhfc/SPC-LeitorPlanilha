export const $ = (id) => document.getElementById(id);
export function setTab(name) {
  document.querySelector('.main').dataset.tab = name;
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
}
export const pad = (n) => String(n).padStart(2, '0');
export const fmt = (o) => `${pad(o.d)}/${pad(o.m)}/${o.y}`;

export const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const V = (x) => `\u0001${x}\u0002`;
export const M = (x) => `\u0003[${x}]\u0004`;

export const toHtml = (s) =>
  esc(s)
    .replace(/\u0001(.*?)\u0002/g, '<span class="v">$1</span>')
    .replace(/\u0003(.*?)\u0004/g, '<span class="v miss">$1</span>');

export const toPlain = (s) => s.replace(/[\u0001\u0002\u0003\u0004]/g, '');

export const titleCase = (s) =>
  s.toLocaleLowerCase('pt-BR').replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toLocaleUpperCase('pt-BR'));

export const normSearch = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const money = (v) => (v == null ? '—' : brl.format(v));

export const listJoin = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`);

export const DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
export const DOC_RE = /^(\d{2}\.\d{3}\.\d{3}(?:\/\d{4}-\d{2})?|\d{3}\.\d{3}\.\d{3}-\d{2})\s+(\S.*)$/;
export const PHONE_RE = /^\(?[1-9]\d\)?\s?9?\d{4}-?\d{4}$/;
export const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MONEY_RE = /^R\$\s*(?:[\d.]+,\d{2}|-)$/;
export const TIPO_RE = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .\/-]*$/;
export const NAME_RE = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .,&'\/()-]*$/;

const now = new Date();
export const todayObj = { d: now.getDate(), m: now.getMonth() + 1, y: now.getFullYear() };
export const todayMid = new Date(todayObj.y, todayObj.m - 1, todayObj.d);

export const daysLate = (b) => Math.round((todayMid - new Date(b.venc.y, b.venc.m - 1, b.venc.d)) / 864e5);
export const sumOf = (list, field = 'valor') => list.reduce((s, b) => s + (b[field] || 0), 0);
export const hasJuros = (list) => list.length > 0 && list.every((b) => b.juros != null);
export const dateNum = (b) => new Date(b.venc.y, b.venc.m - 1, b.venc.d).getTime();

export const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const dateFromInput = (value) => {
  if (!value) return fmt(todayObj);
  const p = value.split('-');
  return `${p[2]}/${p[1]}/${p[0]}`;
};