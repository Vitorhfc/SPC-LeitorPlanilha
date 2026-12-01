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
  // Filtros aplicados (dateFrom/dateTo = AAAAMMDD ou null; list = itens normalizados)
  filters: { dateFrom: null, dateTo: null, list: [], listCol: 'name', listMode: 'remove' },
  // Índices de state.clients ocultos pelos filtros (recalculado em computeHidden())
  filterHidden: new Set()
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