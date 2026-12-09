import { copyQuiet, copyText } from './clipboard.js';
import { getLastContact } from './history.js';
import { resetRequestForms } from './requests.js';
import { state } from './state.js';
import { $, dateFromInput, isoToday, pad } from './utils.js';

const INTERNAL_TREATMENT_OBS = {
  '8 - SOLICITAÇÃO DE DESCONTO': 'SOLICITAÇÃO DE DESCONTO',
  '9 - SOLICITAÇÃO DE PARCELAMENTO': 'SOLICITAÇÃO DE PARCELAMENTO'
};

let timeTouched = false;
let dateTouched = false;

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
  const internalObservation = INTERNAL_TREATMENT_OBS[treatment] || observation;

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
  const summary = `${selected.length} ${selected.length === 1 ? 'linha externa gerada' : 'linhas externas geradas'} e 1 registro interno.`;
  $('recordStatus').textContent = `${summary} Copie cada bloco e cole na primeira célula da respectiva área da planilha.`;

  // O controle interno (#externalOutput, labels invertidos) já vai direto para a área de transferência.
  copyQuiet(external).then((ok) => {
    if ($('externalOutput').value !== external) return;
    $('recordStatus').textContent = ok
      ? `${summary} Controle interno já copiado: é só colar. As linhas externas use o botão abaixo.`
      : `${summary} Não foi possível copiar o controle interno automaticamente; use o botão “Copiar registro interno”.`;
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