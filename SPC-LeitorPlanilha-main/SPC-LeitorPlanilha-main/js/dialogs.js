import { $ } from './utils.js';

// Abre um <dialog> como modal, fechando qualquer outro que esteja aberto
export function openDialog(id) {
  const dlg = $(id);
  if (!dlg || dlg.open) return;
  document.querySelectorAll('dialog.dlg[open]').forEach((o) => o.close());
  dlg.showModal();
}
