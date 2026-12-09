import { say } from './clipboard.js';
import { calcSim } from './scriptBuilder.js';
import { state } from './state.js';
import { $, brl, fmt, getToday } from './utils.js';

// Paleta fixa (tema claro): a imagem sai igual independente do tema da tela.
const C = {
  bg: '#FFFFFF',
  card: '#F4F8F8',
  line: '#D3DFE0',
  ink: '#11262B',
  muted: '#587074',
  accent: '#0B7A75',
  soft: '#D9EFED',
  fillInk: '#07514D'
};
const DISPLAY = '"Space Grotesk", system-ui, sans-serif';
const BODY = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';

const W = 760;
const PAD = 32;
const GAP = 12;
const SCALE = 2;
const MSG = 'simPrintMsg';

const pctTxt = (p) => `${+Number(p).toFixed(2)}`.replace('.', ',') + '%';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Reduz a fonte até o texto caber na largura disponível.
function fitText(ctx, text, maxW, size, weight, family) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > 10) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${family}`;
  }
}

function drawCard(ctx, x, y, w, h, label, value, hi = false) {
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 10);
  ctx.fillStyle = hi ? C.soft : C.card;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = hi ? C.accent : C.line;
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = hi ? C.fillInk : C.muted;
  fitText(ctx, label, w - 32, hi ? 14 : 13, 400, BODY);
  ctx.fillText(label, x + 16, y + 28);

  ctx.fillStyle = hi ? C.fillInk : C.ink;
  fitText(ctx, value, w - 32, hi ? 34 : 22, 600, DISPLAY);
  ctx.fillText(value, x + 16, y + (hi ? 68 : 58));
}

function drawRow(ctx, y, cards) {
  const h = 76;
  const w = (W - PAD * 2 - GAP * (cards.length - 1)) / cards.length;
  cards.forEach((c, i) => drawCard(ctx, PAD + i * (w + GAP), y, w, h, c[0], c[1]));
  return y + h;
}

function dashed(ctx, y) {
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, y + 0.5);
  ctx.lineTo(W - PAD, y + 0.5);
  ctx.stroke();
  ctx.restore();
}

async function loadFonts() {
  try {
    await Promise.all([
      document.fonts.load(`600 22px ${DISPLAY}`),
      document.fonts.load(`700 22px ${DISPLAY}`),
      document.fonts.load(`400 13px ${BODY}`),
      document.fonts.load(`600 13px ${BODY}`)
    ]);
  } catch {}
}

function currentData() {
  const c = state.clients[state.sel];
  if (!c) return null;
  const r = calcSim(c.boletos.filter((b) => b.include));
  return { c, r };
}

async function renderCanvas() {
  const data = currentData();
  if (!data) return null;
  const { c, r } = data;
  await loadFonts();

  const hasDisc = r.pct > 0;
  const H = 560;

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // Faixa de topo
  ctx.fillStyle = C.accent;
  ctx.fillRect(0, 0, W, 8);

  // Cabeçalho
  let y = 56;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.accent;
  fitText(ctx, 'PARANÁ CLÍNICAS', W - PAD * 2, 13, 600, BODY);
  ctx.fillText('PARANÁ CLÍNICAS', PAD, y);
  y += 32;
  ctx.fillStyle = C.ink;
  fitText(ctx, 'Simulação de negociação', W - PAD * 2, 28, 700, DISPLAY);
  ctx.fillText('Simulação de negociação', PAD, y);
  y += 28;
  ctx.fillStyle = C.muted;
  const who = `${c.name} · ${fmt(getToday())}`;
  fitText(ctx, who, W - PAD * 2, 14, 400, BODY);
  ctx.fillText(who, PAD, y);

  // Valores originais
  y += 24;
  y = drawRow(ctx, y, [
    ['Total dos títulos (principal)', brl.format(r.tit)],
    ['Total de juros', brl.format(r.jur)],
    ['Valor total atualizado', brl.format(r.tot)]
  ]);

  y += 22;
  dashed(ctx, y);

  // Condição aplicada
  y += 34;
  ctx.fillStyle = C.ink;
  const cond = hasDisc
    ? `Desconto de ${pctTxt(r.pct)} sobre os juros`
    : 'Sem desconto sobre os juros';
  fitText(ctx, cond, W - PAD * 2, 16, 600, BODY);
  ctx.fillText(cond, PAD, y);
  ctx.fillStyle = C.muted;
  const parcTxt = r.n > 1 ? `Pagamento em ${r.n} parcelas` : 'Pagamento à vista';
  fitText(ctx, parcTxt, W - PAD * 2, 14, 400, BODY);
  ctx.fillText(parcTxt, PAD, y + 22);

  y += 22 + 20;
  y = drawRow(ctx, y, [
    ['Desconto concedido', brl.format(r.desc)],
    ['Juros finais', brl.format(r.jurFinal)],
    ['Valor total negociado', brl.format(r.totNeg)]
  ]);

  // Parcela em destaque
  y += GAP;
  const lbl = r.n > 1 ? `Valor de cada parcela (${r.n}x)` : 'Valor da parcela (à vista, 1x)';
  drawCard(ctx, PAD, y, W - PAD * 2, 96, lbl, brl.format(r.parcela), true);
  y += 96;

  // Rodapé
  ctx.fillStyle = C.muted;
  fitText(ctx, 'Valores sujeitos à confirmação e à data de pagamento.', W - PAD * 2, 12, 400, BODY);
  ctx.fillText('Valores sujeitos à confirmação e à data de pagamento.', PAD, y + 36);

  return canvas;
}

const toBlob = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png')
  );

function fileName() {
  const c = state.clients[state.sel];
  const slug = (c ? c.name : 'cliente')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `simulacao-${slug || 'cliente'}.png`;
}

async function downloadImage() {
  try {
    const canvas = await renderCanvas();
    if (!canvas) return say('Selecione um cliente primeiro.', MSG);
    const blob = await toBlob(canvas);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    say('Imagem baixada.', MSG);
  } catch {
    say('Não foi possível gerar a imagem.', MSG);
  }
}

async function copyImage() {
  if (!navigator.clipboard || !window.ClipboardItem) {
    return say('Este navegador não permite copiar imagem. Use o botão de baixar.', MSG);
  }
  try {
    // Promise dentro do ClipboardItem mantém o gesto do clique válido (exigido pelo Safari).
    const item = new ClipboardItem({
      'image/png': renderCanvas().then((canvas) => {
        if (!canvas) throw new Error('sem cliente');
        return toBlob(canvas);
      })
    });
    await navigator.clipboard.write([item]);
    say('Imagem copiada. Cole com Ctrl+V.', MSG);
  } catch {
    say('Não foi possível copiar a imagem (use https ou localhost). Tente baixar.', MSG);
  }
}

export function initPrintSim() {
  $('simPrintDownload').addEventListener('click', downloadImage);
  $('simPrintCopy').addEventListener('click', copyImage);
}
