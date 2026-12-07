import {
  DATE_RE,
  DOC_RE,
  MAIL_RE,
  MONEY_RE,
  NAME_RE,
  PHONE_RE,
  TIPO_RE,
  fmt,
  normSearch,
  titleCase
} from './utils.js';

function findCode(cells, from) {
  for (let i = from - 1; i >= 0; i--) {
    if (/^\d{3,7}$/.test(cells[i])) return cells[i];
  }
  return '';
}

function findWithoutDoc(cells, limit) {
  const nextFilled = (from) => {
    for (let j = from; j < limit; j++) if (cells[j]) return j;
    return -1;
  };
  for (let i = limit - 1; i >= 0; i--) {
    if (!/^\d{3,7}$/.test(cells[i])) continue;
    const j = nextFilled(i + 1);
    if (j >= 0 && NAME_RE.test(cells[j])) return { doc: '', code: cells[i], name: cells[j], idx: j };
  }
  let name = '';
  let idx = -1;
  for (let k = 0; k < limit; k++) {
    if (NAME_RE.test(cells[k]) && cells[k].length > name.length) {
      name = cells[k];
      idx = k;
    }
  }
  return idx >= 0 ? { doc: '', code: '', name, idx } : null;
}

function findContactCols(rawLines) {
  for (let i = 0; i < Math.min(rawLines.length, 60); i++) {
    const cs = rawLines[i].split('\t').map((c) => normSearch(c.trim().replace(/^"|"$/g, '')).toUpperCase());
    if (!cs.some((c) => c === 'NOMESOCIAL' || c === 'VENCIMENTO')) continue;
    const s = cs.findIndex((c) => /^SUCESSO/.test(c));
    const p = cs.findIndex((c) => /^PESSOA/.test(c));
    return s >= 0 && p >= 0 ? { s, p } : null;
  }
  return null;
}

function findHistCols(rawLines) {
  for (let i = 0; i < Math.min(rawLines.length, 60); i++) {
    const cs = rawLines[i].split('\t').map((c) => normSearch(c.trim().replace(/^"|"$/g, '')).toUpperCase());
    if (!cs.some((c) => c === 'NOMESOCIAL' || c === 'VENCIMENTO')) continue;
    const f = (re) => cs.findIndex((c) => re.test(c));
    const hc = {
      date: f(/^DATA CONTATO HISTORICO/),
      ok: f(/^HISTORICO SUCESSO/),
      who: f(/^HISTORICO PESSOA/),
      treat: f(/^HISTORICO TRATATIVA/),
      obs: f(/^HISTORICO OBSERVACAO/)
    };
    return hc.date >= 0 || hc.ok >= 0 || hc.who >= 0 || hc.treat >= 0 || hc.obs >= 0 ? hc : null;
  }
  return null;
}

function findGroupCol(rawLines) {
  for (let i = 0; i < Math.min(rawLines.length, 60); i++) {
    const cs = rawLines[i]
      .split('\t')
      .map((c) => normSearch(c.trim().replace(/^"|"$/g, '')).toUpperCase().replace(/[_\s]+/g, ' '));
    if (!cs.some((c) => c === 'NOMESOCIAL' || c === 'VENCIMENTO')) continue;
    const exact = cs.findIndex((c) => c === 'GRUPO CLIENTE');
    return exact >= 0 ? exact : cs.findIndex((c) => /^GRUPO\b/.test(c));
  }
  return -1;
}

function splitHist(str) {
  const m = {};
  if (!str) return m;
  str.split(/\s*\|\s*(?=\d+\)\s)/).forEach((part) => {
    const r = part.match(/^\s*(\d+)\)\s*([\s\S]*)$/);
    if (r) m[+r[1]] = r[2].trim();
  });
  return m;
}

function histDate(s) {
  if (!s) return null;
  if (/^\d{5}$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 864e5);
    return { d: d.getUTCDate(), m: d.getUTCMonth() + 1, y: d.getUTCFullYear() };
  }
  const m = s.match(DATE_RE);
  return m ? { d: +m[1], m: +m[2], y: +m[3] } : null;
}

function buildHist(cells, hc) {
  const col = (i) => (i >= 0 ? splitHist(cells[i]) : {});
  const maps = {
    date: col(hc.date),
    ok: col(hc.ok),
    who: col(hc.who),
    treat: col(hc.treat),
    obs: col(hc.obs)
  };
  const keys = {};
  Object.keys(maps).forEach((f) => Object.keys(maps[f]).forEach((k) => (keys[k] = true)));
  return Object.keys(keys)
    .map(Number)
    .sort((a, b) => a - b)
    .map((n) => ({
      n,
      date: histDate(maps.date[n]),
      ok: maps.ok[n] || '',
      who: maps.who[n] || '',
      treat: maps.treat[n] || '',
      obs: maps.obs[n] || ''
    }));
}

const cleanCells = (line) => line.split('\t').map((c) => c.trim().replace(/^"|"$/g, '').trim());

const DATE_TOKEN_RE = /(\d{1,2})\/(\d{1,2})\/(\d{4})/g;

// O CSV exporta algumas datas como MM/DD/AAAA (ex.: 10/15/2026). Descobre, por coluna, se a coluna
// tem evidência de MM/DD (mês > 12) e/ou de DD/MM (dia > 12) para decidir o que fazer com datas ambíguas.
function buildDateFixer(rawLines, histDateCol) {
  const stats = new Map();
  const isDateCol = (c, col) => DATE_RE.test(c) || col === histDateCol;

  rawLines.forEach((line) => {
    cleanCells(line).forEach((c, col) => {
      if (!isDateCol(c, col)) return;
      for (const m of c.matchAll(DATE_TOKEN_RE)) {
        const a = +m[1];
        const b = +m[2];
        const st = stats.get(col) || { dmy: 0, mdy: 0 };
        if (a <= 12 && b > 12) st.mdy++;
        else if (a > 12 && b <= 12) st.dmy++;
        stats.set(col, st);
      }
    });
  });

  return function fix(c, col) {
    const res = { text: c, fixed: false, ambiguous: false };
    if (!isDateCol(c, col)) return res;
    const st = stats.get(col) || { dmy: 0, mdy: 0 };
    const mdyCol = st.mdy > st.dmy;
    const mixed = st.mdy > 0 && st.dmy > 0;

    res.text = c.replace(DATE_TOKEN_RE, (tok, x, y, yr) => {
      const a = +x;
      const b = +y;
      let swap = false;
      if (a <= 12 && b > 12) {
        swap = true; // impossível como DD/MM
      } else if (a <= 12 && b <= 12 && a !== b) {
        if (mdyCol) swap = true;
        if (mixed) res.ambiguous = true;
      }
      if (!swap) return tok;
      res.fixed = true;
      return `${y}/${x}/${yr}`;
    });
    return res;
  };
}

export function parseSheetText(text) {
  const map = new Map();
  const order = [];
  const lines = [];
  let used = 0;
  let skipped = 0;
  let maxCols = 0;
  let datesFixed = 0;
  let datesAmbiguous = 0;

  const rawLines = text.split(/\r?\n/);
  const contactCols = findContactCols(rawLines);
  const histCols = findHistCols(rawLines);
  const groupCol = findGroupCol(rawLines);
  const fixDate = buildDateFixer(rawLines, histCols ? histCols.date : -1);

  rawLines.forEach((line, ln) => {
    const cells = cleanCells(line);
    let last = cells.length;
    while (last > 0 && !cells[last - 1]) last--;
    if (last === 0) {
      lines.push({ n: ln + 1, cells: [], st: 'blank' });
      return;
    }
    cells.length = last;
    if (last > maxCols) maxCols = last;

    let lineFixed = false;
    let lineAmbiguous = false;
    cells.forEach((c, i) => {
      const r = fixDate(c, i);
      cells[i] = r.text;
      if (r.fixed) lineFixed = true;
      if (r.ambiguous) lineAmbiguous = true;
    });
    if (lineFixed) datesFixed++;
    if (lineAmbiguous) datesAmbiguous++;

    const di = cells.findIndex((c) => DATE_RE.test(c));
    let notaIdx = -1;
    let tipo = '';
    let nota = '';

    if (di >= 0) {
      const p1 = cells[di - 1];
      const p2 = cells[di - 2];
      if (p1 && /^\d{4,10}$/.test(p1)) {
        nota = p1;
        notaIdx = di - 1;
      } else if (p1 && TIPO_RE.test(p1)) {
        tipo = p1;
        if (p2 && /^\d{4,10}$/.test(p2)) {
          nota = p2;
          notaIdx = di - 2;
        }
      }
    }

    let best = null;
    cells.forEach((c, i) => {
      const m = c.match(DOC_RE);
      if (m && (!best || m[2].length >= best.name.length)) {
        best = { doc: m[1], name: m[2].trim(), idx: i };
      }
    });

    if (best) {
      best.code = findCode(cells, best.idx);
    } else if (di >= 0) {
      best = findWithoutDoc(cells, notaIdx >= 0 ? notaIdx : tipo ? di - 1 : di);
    }

    if (!best) {
      skipped++;
      lines.push({
        n: ln + 1,
        cells,
        st: 'ign',
        why: di >= 0 ? 'sem nome de cliente' : 'sem CPF/CNPJ e sem vencimento'
      });
      return;
    }

    used++;
    const key = best.doc
      ? best.doc.replace(/\/.*$/, '')
      : best.code
        ? `cod:${best.code}`
        : `nome:${best.name.toUpperCase()}`;

    let cl = map.get(key);
    if (!cl) {
      cl = {
        key,
        doc: best.doc,
        name: titleCase(best.name),
        social: cells[best.idx],
        code: '',
        group: '',
        phone: '',
        email: '',
        boletos: [],
        nm: '',
        worked: false,
        hist: []
      };
      map.set(key, cl);
      order.push(cl);
      cl.i = order.length - 1;
    } else if (best.name.length > cl.name.length) {
      cl.name = titleCase(best.name);
      cl.doc = best.doc;
      cl.social = cells[best.idx];
    }

    if (!cl.code) cl.code = best.code;
    if (!cl.group && groupCol >= 0 && cells[groupCol]) cl.group = cells[groupCol];
    if (contactCols && di >= 0 && cells[contactCols.s] && cells[contactCols.p]) {
      cl.worked = true;
    }
    if (histCols && di >= 0 && !cl.hist.length) {
      cl.hist = buildHist(cells, histCols);
    }

    lines.push({ n: ln + 1, cells, st: 'ok', ci: cl.i, key, nameIdx: best.idx, dateIdx: di });

    cells.forEach((c, i) => {
      if (i === notaIdx) return;
      if (!cl.email && MAIL_RE.test(c)) cl.email = c.toLowerCase();
      if (!cl.phone && PHONE_RE.test(c)) cl.phone = c;
    });

    if (di >= 0) {
      const dm = cells[di].match(DATE_RE);
      const venc = { d: +dm[1], m: +dm[2], y: +dm[3] };
      const vals = cells
        .filter((c) => MONEY_RE.test(c))
        .map((c) => (/\d/.test(c) ? Number(c.replace(/[R$\s.]/g, '').replace(',', '.')) : 0));

      let titulo = null;
      let juros = null;
      let valor = null;
      if (vals.length >= 3) {
        [titulo, juros, valor] = vals;
      } else if (vals.length === 2) {
        [titulo, valor] = vals;
        juros = Math.round((valor - titulo) * 100) / 100;
      } else if (vals.length === 1) {
        [valor] = vals;
      }

      const dupKey = `${fmt(venc)}|${nota}|${valor}`;
      if (!cl.boletos.some((b) => b.k === dupKey)) {
        cl.boletos.push({
          k: dupKey,
          venc,
          tipo: titleCase(tipo),
          nota,
          titulo,
          juros,
          valor,
          include: true
        });
      }
    }
  });

  order.forEach((cl) => {
    cl.boletos.sort(
      (a, b) => new Date(a.venc.y, a.venc.m - 1, a.venc.d) - new Date(b.venc.y, b.venc.m - 1, b.venc.d)
    );
    cl.nm = titleCase(cl.name.split(' ')[0] || '');
  });

  return { clients: order, used, skipped, lines, maxCols, datesFixed, datesAmbiguous };
}