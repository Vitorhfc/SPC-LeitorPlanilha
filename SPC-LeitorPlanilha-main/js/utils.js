export const $ = (id) => document.getElementById(id);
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

// "Hoje" é recalculado a cada uso: a página pode ficar aberta de um dia para o outro.
export const getToday = () => {
  const now = new Date();
  return { d: now.getDate(), m: now.getMonth() + 1, y: now.getFullYear() };
};
const todayMid = () => {
  const t = getToday();
  return new Date(t.y, t.m - 1, t.d);
};

export const daysLate = (b) => Math.round((todayMid() - new Date(b.venc.y, b.venc.m - 1, b.venc.d)) / 864e5);
export const sumOf = (list, field = 'valor') => list.reduce((s, b) => s + (b[field] || 0), 0);
export const hasJuros = (list) => list.length > 0 && list.every((b) => b.juros != null);
export const dateNum = (b) => new Date(b.venc.y, b.venc.m - 1, b.venc.d).getTime();

export const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const dateFromInput = (value) => {
  if (!value) return fmt(getToday());
  const p = value.split('-');
  return `${p[2]}/${p[1]}/${p[0]}`;
};

// Datas vindas de CSV podem estar em DD/MM/AAAA ou MM/DD/AAAA (ex.: exportação com locale dos EUA).
// Um valor com parte > 12 é inequívoco; os ambíguos (ambas <= 12) seguem o formato predominante do arquivo.
export function detectDateOrder(strs) {
  let dmy = 0;
  let mdy = 0;
  strs.forEach((s) => {
    const m = DATE_RE.exec(s);
    if (!m) return;
    const a = +m[1];
    const b = +m[2];
    if (a > 12 && b <= 12) dmy++;
    else if (b > 12 && a <= 12) mdy++;
  });
  return { order: mdy > dmy ? 'mdy' : 'dmy', dmy, mdy };
}

export function parseDate(s, order = 'dmy') {
  const m = DATE_RE.exec(s);
  if (!m) return null;
  const a = +m[1];
  const b = +m[2];
  let d;
  let mo;
  if (a > 12 && b <= 12) [d, mo] = [a, b];
  else if (b > 12 && a <= 12) [d, mo] = [b, a];
  else if (order === 'mdy') [d, mo] = [b, a];
  else [d, mo] = [a, b];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { d, m: mo, y: +m[3] };
}
