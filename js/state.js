export const NEG_DEFAULTS = { discMin: 20, discMax: 50, maxParcelas: 6 };

export const state = {
  clients: [],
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
  // Cópias do telefone do cliente atual (só em memória; zera ao trocar de cliente)
  phoneCopies: { key: null, ddd: 0, plain: 0 },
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