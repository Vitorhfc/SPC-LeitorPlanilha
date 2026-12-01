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
  pinned: { clients: false, calls: false }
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