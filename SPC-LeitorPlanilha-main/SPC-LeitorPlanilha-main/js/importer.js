import { $ } from './utils.js';
import { openDialog } from './dialogs.js';

function decodeBuffer(buf) {
  let txt = new TextDecoder('utf-8').decode(buf);
  if (txt.indexOf(String.fromCharCode(65533)) >= 0) {
    try {
      txt = new TextDecoder('windows-1252').decode(buf);
    } catch {}
  }
  return txt.charCodeAt(0) === 65279 ? txt.slice(1) : txt;
}

function detectDelimiter(text) {
  const counts = { '\t': 0, ';': 0, ',': 0 };
  let q = false;
  for (let i = 0; i < Math.min(text.length, 20000); i++) {
    const ch = text[i];
    if (ch === '"') q = !q;
    else if (!q && (ch === '\n' || ch === '\r')) break;
    else if (!q && counts[ch] !== undefined) counts[ch]++;
  }
  if (counts['\t'] >= counts[';'] && counts['\t'] >= counts[',']) return '\t';
  return counts[';'] >= counts[','] ? ';' : ',';
}

function parseDelimited(text, delim) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          q = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === '') {
      q = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function cellText(cell) {
  if (!cell || cell.v == null) return '';
  const { v } = cell;
  const z = cell.z || '';
  if (cell.t === 'n') {
    if (z && window.XLSX.SSF.is_date(z)) {
      const d = window.XLSX.SSF.parse_date_code(v);
      return d ? `${d.d}/${d.m}/${d.y}` : String(v);
    }
    if (z.indexOf('$') >= 0 || /0[.,]00/.test(z)) {
      return `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return Number.isInteger(v) ? String(v) : String(v).replace('.', ',');
  }
  if (cell.t === 'd') return `${v.getDate()}/${v.getMonth() + 1}/${v.getFullYear()}`;
  if (cell.t === 'b') return v ? 'TRUE' : 'FALSE';
  if (cell.t === 'e') return '';
  return String(v);
}

function sheetToRows(ws) {
  if (!ws || !ws['!ref']) return [];
  const range = window.XLSX.utils.decode_range(ws['!ref']);
  const rows = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      row.push(cellText(ws[window.XLSX.utils.encode_cell({ r, c })]));
    }
    rows.push(row);
  }
  return rows;
}

// Procura o cabeçalho do relatório (NOMESOCIAL ou VENCIMENTO) nas primeiras linhas da aba
function isReportSheet(ws) {
  if (!ws || !ws['!ref']) return false;
  const rg = window.XLSX.utils.decode_range(ws['!ref']);
  for (let r = rg.s.r; r <= Math.min(rg.e.r, rg.s.r + 20); r++) {
    for (let c = rg.s.c; c <= rg.e.c; c++) {
      const t = cellText(ws[window.XLSX.utils.encode_cell({ r, c })]).toUpperCase();
      if (t === 'NOMESOCIAL' || t === 'VENCIMENTO') return true;
    }
  }
  return false;
}

// Abas que têm algum conteúdo, com a informação usada pelo seletor
function listSheets(wb) {
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const hasData = !!(ws && ws['!ref']);
    const rg = hasData ? window.XLSX.utils.decode_range(ws['!ref']) : null;
    return {
      name,
      hasData,
      rows: hasData ? rg.e.r - rg.s.r + 1 : 0,
      isReport: isReportSheet(ws)
    };
  }).filter((s) => s.hasData);
}

// Abre o modal de escolha de aba. Resolve com o nome da aba ou null se o usuário cancelar.
function askSheet(fileName, sheets) {
  return new Promise((resolve) => {
    const dlg = $('sheetDlg');
    const list = $('sheetList');
    const btnOk = $('sheetOk');
    $('sheetFileName').textContent = fileName;
    list.replaceChildren();

    // A sugerida é a primeira que parece o relatório; senão, a primeira aba
    const suggested = (sheets.find((s) => s.isReport) || sheets[0]).name;

    sheets.forEach((s, i) => {
      const label = document.createElement('label');
      label.className = 'opt';
      label.htmlFor = `sheetOpt${i}`;

      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'sheetChoice';
      input.id = `sheetOpt${i}`;
      input.value = s.name;
      input.checked = s.name === suggested;

      const text = document.createElement('span');
      text.className = 'opt-t';
      text.append(s.name);
      const small = document.createElement('small');
      small.textContent = `${s.rows} ${s.rows === 1 ? 'linha' : 'linhas'}`;
      text.append(small);

      label.append(input, text);
      if (s.isReport) {
        const badge = document.createElement('span');
        badge.className = 'opt-badge';
        badge.textContent = 'Parece o relatório';
        label.append(badge);
      }
      list.append(label);
    });

    let chosen = null;
    const onOk = () => {
      const sel = list.querySelector('input[name="sheetChoice"]:checked');
      chosen = sel ? sel.value : null;
      dlg.close();
    };
    // Fechar por Esc, X, "Cancelar" ou clique no fundo cai aqui com chosen = null
    const onClose = () => {
      btnOk.removeEventListener('click', onOk);
      dlg.removeEventListener('close', onClose);
      resolve(chosen);
    };
    btnOk.addEventListener('click', onOk);
    dlg.addEventListener('close', onClose);

    openDialog('sheetDlg');
    const checked = list.querySelector('input:checked');
    if (checked) checked.focus();
  });
}

export function initImporter(onImported, onFail) {
  const fileInput = $('fileInput');
  $('btnImport').addEventListener('click', () => fileInput.click());

  const fail = (msg) => {
    $('status').textContent = msg;
    if (onFail) onFail(msg);
  };

  function importFile(f) {
    const reader = new FileReader();
    reader.onload = async () => {
      let rows;
      let where = '';
      if (/\.(xlsx|xlsm|xls)$/i.test(f.name)) {
        if (typeof window.XLSX === 'undefined') {
          fail('Não consegui carregar o leitor de Excel (precisa de internet). Tente de novo ou importe um .csv.');
          return;
        }
        let wb;
        try {
          wb = window.XLSX.read(reader.result, { type: 'array', cellNF: true });
        } catch {
          fail('Não consegui abrir esse arquivo Excel.');
          return;
        }

        const sheets = listSheets(wb);
        if (!sheets.length) {
          fail('Esse arquivo não tem nenhuma aba com dados.');
          return;
        }

        // Com mais de uma aba, quem escolhe é o usuário
        let picked = sheets[0].name;
        if (sheets.length > 1) {
          picked = await askSheet(f.name, sheets);
          if (!picked) {
            $('status').textContent = 'Importação cancelada.';
            return;
          }
        }
        rows = sheetToRows(wb.Sheets[picked]);
        where = ` (aba ${picked})`;
      } else {
        const text = decodeBuffer(reader.result);
        rows = parseDelimited(text, detectDelimiter(text));
      }

      const tsv = rows
        .map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, ' ')).join('\t'))
        .join('\n');

      onImported(tsv, f.name, where);
    };
    reader.onerror = () => fail('Não foi possível ler o arquivo.');
    reader.readAsArrayBuffer(f);
  }

  fileInput.addEventListener('change', () => {
    const f = fileInput.files[0];
    if (f) importFile(f);
    fileInput.value = '';
  });

  return { importFile };
}
