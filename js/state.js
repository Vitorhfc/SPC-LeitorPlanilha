export const NEG_DEFAULTS = { discMin: 20, discMax: 50, maxParcelas: 6 };

export const state = {
  clients: [],
  sheetRestored: false,
  sel: 0,
  lastLines: [],
  lastCols: 0,
  ord: [],
  sortBy: 'sheet',
  workedMode: 'mixed',
  navHistory: [],
  histOpen: false,
  counted: {},
  counterN: 0,
  callsN: 0,
  pinned: { clients: false, calls: false },
  // Filtros aplicados (dateFrom/dateTo = AAAAMMDD ou null; list = itens normalizados)
  filters: { dateFrom: null, dateTo: null, list: [], listCol: 'name', listMode: 'remove' },
  // Índices de state.clients ocultos pelos filtros (recalculado em computeHidden())
  filterHidden: new Set(),
  // Regras vigentes de negociação (persistidas em rc-desc-min, rc-desc-max, rc-parcelas-max)
  negotiation: { ...NEG_DEFAULTS },
  // Simulação do cliente atual (só em memória; resetada ao trocar de cliente)
  sim: { key: null, discOn: false, discPct: NEG_DEFAULTS.discMin, parcelas: 1, touched: false }
};

export function getStorage(key, fallback = null) {
  try {
    const val = localStorage.getItem(key);
    return val !== null ? val : fallback;
  } catch {
    return fallback;
  }
}

export function setStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function removeStorage(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

// Valida e normaliza as regras: inválido cai no padrão; máx. de desconto nunca fica abaixo do mínimo.
export function sanitizeNegotiation(raw = {}) {
  const num = (v, def) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) ? n : def;
  };
  const min = Math.min(100, Math.max(0, num(raw.discMin, NEG_DEFAULTS.discMin)));
  const max = Math.min(100, Math.max(min, num(raw.discMax, NEG_DEFAULTS.discMax)));
  const parc = Math.min(60, Math.max(1, Math.floor(num(raw.maxParcelas, NEG_DEFAULTS.maxParcelas))));
  return { discMin: min, discMax: max, maxParcelas: parc };
}

export function loadNegotiation() {
  state.negotiation = sanitizeNegotiation({
    discMin: getStorage('rc-desc-min'),
    discMax: getStorage('rc-desc-max'),
    maxParcelas: getStorage('rc-parcelas-max')
  });
}

export function saveNegotiation() {
  setStorage('rc-desc-min', String(state.negotiation.discMin));
  setStorage('rc-desc-max', String(state.negotiation.discMax));
  setStorage('rc-parcelas-max', String(state.negotiation.maxParcelas));
}

export function clampPct(p) {
  const { discMin, discMax } = state.negotiation;
  const n = Number.isFinite(+p) ? +p : discMin;
  return Math.min(discMax, Math.max(discMin, n));
}

export function resetSim() {
  state.sim = { key: null, discOn: false, discPct: state.negotiation.discMin, parcelas: 1, touched: false };
}

/* #region Integração opcional com Google Apps Script (planilha Relatório) */
export const SHEETS_URL_KEY = 'rc-sheets-url';
export const SHEETS_AUTO_KEY = 'rc-sheets-auto';
export const SHEETS_TOKEN_KEY = 'rc-sheets-token';

// Aceita apenas links https do domínio script.google.com com algum caminho (ex.: /macros/s/.../exec).
export function isValidSheetsUrl(value) {
  try {
    const u = new URL(String(value ?? '').trim());
    return u.protocol === 'https:' && u.hostname === 'script.google.com' && u.pathname.length > 1;
  } catch {
    return false;
  }
}

export function getSheetsUrl() {
  return getStorage(SHEETS_URL_KEY, '').trim();
}

// Sem link válido salvo a integração fica desligada e nenhum envio de rede acontece.
export function hasSheetsSync() {
  return isValidSheetsUrl(getSheetsUrl());
}

// Envio automático ao gerar os registros (padrão: ligado).
export function sheetsAutoEnabled() {
  return getStorage(SHEETS_AUTO_KEY, '1') !== '0';
}

// Token opcional, enviado no corpo do POST para o Apps Script conferir (vazio = não envia).
export function getSheetsToken() {
  return getStorage(SHEETS_TOKEN_KEY, '').trim();
}

export function saveSheetsSync(url, auto, token = '') {
  setStorage(SHEETS_URL_KEY, String(url).trim());
  setStorage(SHEETS_AUTO_KEY, auto ? '1' : '0');
  const t = String(token).trim();
  if (t) setStorage(SHEETS_TOKEN_KEY, t);
  else removeStorage(SHEETS_TOKEN_KEY);
}

// Remover a integração apaga também o token (segredo não deve ficar para trás).
export function clearSheetsSync() {
  removeStorage(SHEETS_URL_KEY);
  removeStorage(SHEETS_TOKEN_KEY);
}
/* #endregion */
