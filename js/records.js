import { copyQuiet, copyText } from './clipboard.js';
import { getLastContact } from './history.js';
import { resetRequestForms } from './requests.js';
import { getSheetsToken, getSheetsUrl, hasSheetsSync, sheetsAutoEnabled, state } from './state.js';
import { $, dateFromInput, isoToday, pad } from './utils.js';

const INTERNAL_TREATMENT_OBS = {
  '8 - SOLICITAÇÃO DE DESCONTO': 'SOLICITAÇÃO DE DESCONTO',
  '9 - SOLICITAÇÃO DE PARCELAMENTO': 'SOLICITAÇÃO DE PARCELAMENTO'
};

const SEND_TIMEOUT_MS = 20000;

let timeTouched = false;
let dateTouched = false;
// Último registro gerado (colunas B a F da aba Relatório); é o que o botão manual reenvia.
let lastPayload = null;
let sendSeq = 0;
let genSeq = 0;

// Botão manual só aparece com um link válido salvo.
export function updateSheetsSendUi() {
  const btn = $('sendToSheet');
  if (btn) btn.hidden = !hasSheetsSync();
}

// Invalida qualquer envio em andamento (ele não deve mais escrever no status) e libera o botão.
function dropPendingSend() {
  sendSeq++;
  genSeq++;
  const btn = $('sendToSheet');
  if (btn) btn.disabled = false;
}

export async function sendToSheet(payload = lastPayload, note = '') {
  // Sem link configurado: nenhuma requisição de rede.
  if (!hasSheetsSync()) return false;
  const status = $('recordStatus');
  if (!payload) {
    status.textContent = 'Gere os registros antes de enviar.';
    return false;
  }

  const seq = ++sendSeq;
  const token = getSheetsToken();
  const body = token ? { ...payload, token } : payload;
  const btn = $('sendToSheet');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SEND_TIMEOUT_MS);
  btn.disabled = true;
  status.textContent = '⏳ Enviando para a planilha...';
  try {
    // no-cors: a resposta é opaca, então só dá para saber que o pedido saiu (não o retorno do script).
    await fetch(getSheetsUrl(), {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    if (seq === sendSeq) status.textContent = `✅ Registro enviado para a aba Relatório!${note ? ` ${note}` : ''}`;
    return true;
  } catch {
    if (seq === sendSeq) {
      status.textContent = ctrl.signal.aborted
        ? '❌ A planilha não respondeu a tempo. Confira a aba Relatório antes de reenviar.'
        : '❌ Não foi possível enviar para a planilha. Verifique a conexão e o link configurado.';
    }
    return false;
  } finally {
    clearTimeout(timer);
    if (seq === sendSeq) btn.disabled = false;
  }
}

export function refreshTime() {
  // A página pode ficar aberta de um dia para o outro: data e hora seguem o relógio enquanto o operador não editar.
  if (!dateTouched) $('contactDate').value = isoToday();
  if (timeTouched) return;
  const d = new Date();
  $('contactTime').value = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function resetContact() {
  resetRequestForms();
  dateTouched = false;
  $('contactDate').value = isoToday();
  $('contactSuccess').value = 'NÃO';
  $('contactSituation').value = 'CONTATO NÃO EFETIVO';
  $('contactTreatment').value = '';
  $('contactObservation').value = 'CAIXA POSTAL';
  $('internalOutput').value = '';
  $('externalOutput').value = '';
  $('recordStatus').textContent = '';
  lastPayload = null;
  dropPendingSend();
}

export function generateRecords() {
  const c = state.clients[state.sel];
  if (!c) {
    $('recordStatus').textContent = 'Selecione um cliente antes de gerar.';
    return;
  }

  refreshTime();
  const date = dateFromInput($('contactDate').value);
  const time = $('contactTime').value.trim() || '--:--';
  const success = $('contactSuccess').value;
  // A coluna "pessoa de contato" da planilha interna usa o nome do atendente.
  const person = $('agent').value.trim().toLocaleUpperCase('pt-BR');
  const treatment = $('contactTreatment').value.trim();
  const situation = $('contactSituation').value;
  const observation = $('contactObservation').value.trim();
  // Controle interno: com tratativa, a observação vira "TRATATIVA (sem o número) + observação".
  const treatmentText = treatment.replace(/^\d+\s*-\s*/, '').replace(/\.\s*$/, '');
  const internalObservation = treatmentText
    ? [treatmentText, observation].filter(Boolean).join(' + ')
    : observation;

  const selected = c.boletos.filter((b) => b.include);
  if (!selected.length) {
    $('recordStatus').textContent = 'Marque ao menos um boleto na tabela acima.';
    return;
  }

  const internal = selected
    .map(() => [date, success, person, treatment, observation].join('\t'))
    .join('\n');
  const external = [c.social || c.name, date.slice(0, 5), time, situation, internalObservation].join('\t');

  $('internalOutput').value = internal;
  $('externalOutput').value = external;
  const payload = {
    empresa: c.social || c.name,
    data: date,
    hora: time,
    situacao: situation,
    observacao: internalObservation
  };
  lastPayload = payload;
  const auto = hasSheetsSync() && sheetsAutoEnabled();
  const gen = ++genSeq;
  const summary = `${selected.length} ${selected.length === 1 ? 'linha externa gerada' : 'linhas externas geradas'} e 1 registro interno.`;
  $('recordStatus').textContent = `${summary} Copie cada bloco e cole na primeira célula da respectiva área da planilha.`;

  // O controle externo (#internalOutput, labels invertidos) já vai direto para a área de transferência.
  copyQuiet(internal).then((ok) => {
    // Só a última geração segue (evita envio duplicado em cliques seguidos ou após trocar de cliente).
    if (gen !== genSeq) return;
    if (auto) {
      sendToSheet(payload, ok ? 'Controle externo já copiado.' : '');
      return;
    }
    $('recordStatus').textContent = ok
      ? `${summary} Controle externo já copiado: é só colar. O registro interno use o botão abaixo.`
      : `${summary} Não foi possível copiar o controle externo automaticamente; use o botão “Copiar linha(s) externa(s)”.`;
  });
}

function matchTreatment(treat) {
  const wanted = (treat || '').trim().toLocaleUpperCase('pt-BR');
  const prefix = wanted.match(/^\d+/);
  const options = Array.from($('contactTreatment').options);
  const found =
    options.find((o) => o.value.toLocaleUpperCase('pt-BR') === wanted) ||
    options.find((o) => prefix && o.value.indexOf(`${prefix[0]} -`) === 0);
  return found ? found.value : '';
}

function repeatLastContact(showRecordTab) {
  const c = state.clients[state.sel];
  const last = c && getLastContact(c);
  if (!last) return;

  dateTouched = false;
  refreshTime();
  $('contactSuccess').value = /^SIM/i.test(last.ok) ? 'SIM' : 'NÃO';
  $('contactSituation').value = $('contactSuccess').value === 'SIM' ? 'CONTATO EFETIVO' : 'CONTATO NÃO EFETIVO';
  $('contactTreatment').value = matchTreatment(last.treat);
  $('contactObservation').value = (last.obs || '').toLocaleUpperCase('pt-BR');
  $('recordPanel').open = true;
  generateRecords();
  // #recordPanel só aparece na aba "Registro": troca de aba antes de rolar até ele.
  showRecordTab();
  $('recordPanel').scrollIntoView({ block: 'start' });
}

export function initRecords(showRecordTab = () => {}) {
  $('contactDate').value = isoToday();
  refreshTime();

  $('contactDate').addEventListener('input', () => {
    dateTouched = $('contactDate').value !== '';
  });

  ['contactObservation'].forEach((id) => {
    const field = $(id);
    field.value = field.value.toLocaleUpperCase('pt-BR');
    field.addEventListener('input', () => {
      const { selectionStart, selectionEnd } = field;
      const upper = field.value.toLocaleUpperCase('pt-BR');
      if (field.value !== upper) {
        field.value = upper;
        field.setSelectionRange(selectionStart, selectionEnd);
      }
    });
  });

  $('contactTime').addEventListener('input', () => {
    timeTouched = $('contactTime').value.trim() !== '';
  });

  $('contactSuccess').addEventListener('change', () => {
    $('contactSituation').value =
      $('contactSuccess').value === 'SIM' ? 'CONTATO EFETIVO' : 'CONTATO NÃO EFETIVO';
  });

  $('contactSituation').addEventListener('change', () => {
    $('contactSuccess').value =
      $('contactSituation').value === 'CONTATO EFETIVO' ? 'SIM' : 'NÃO';
  });

  $('contactTreatment').addEventListener('change', () => {
    if (INTERNAL_TREATMENT_OBS[$('contactTreatment').value]) {
      $('contactObservation').value = 'ACEITE';
    }
  });

  $('generateRecords').addEventListener('click', generateRecords);
  $('sendToSheet').addEventListener('click', () => sendToSheet());
  updateSheetsSendUi();
  $('histRepeat').addEventListener('click', () => repeatLastContact(showRecordTab));

  $('copyInternal').addEventListener('click', () => {
    if (!$('internalOutput').value) {
      $('recordStatus').textContent = 'Gere os registros antes de copiar.';
      return;
    }
    copyText($('internalOutput').value, 'Linhas do controle externo', 'recordStatus');
  });

  $('copyExternal').addEventListener('click', () => {
    if (!$('externalOutput').value) {
      $('recordStatus').textContent = 'Gere os registros antes de copiar.';
      return;
    }
    copyText($('externalOutput').value, 'Registro do controle interno', 'recordStatus');
  });
}