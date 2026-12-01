import { state } from './state.js';
import { $, M, V, brl, esc, fmt, hasJuros, listJoin, sumOf, todayObj, toHtml, toPlain } from './utils.js';

const TAG = { say: 'Fala', do: 'Registrar', hint: 'Se pedir', rule: 'Regra' };

export function buildScript() {
  const c = state.clients[state.sel];
  if (!c) return [];

  const inc = c.boletos.filter((b) => b.include);
  const nome = c.nm.trim();
  const ag = $('agent').value.trim();
  const email = c.email.trim();

  const N = nome ? V(nome) : M('nome do cliente');
  const A = ag ? V(ag) : M('atendente');
  const dates = inc.map((b) => fmt(b.venc));
  const plural = dates.length > 1;
  const D = dates.length ? V(listJoin(dates)) : M('datas de vencimento');
  const E = email ? V(email) : M('e-mail não encontrado na base');
  const AG = M('data combinada com o cliente');
  const hoje = V(fmt(todayObj));

  const open = [
    {
      k: 'say',
      t: `Olá, ${N}, tudo bem? Meu nome é ${A}, falo em nome da Paraná Clínicas. O motivo do meu contato hoje é bem rápido e bem importante.`
    },
    {
      k: 'say',
      t: plural
        ? `Identificamos que os boletos referentes às mensalidades com vencimento em ${D} ainda constam em aberto no nosso sistema. Como sabemos que a rotina é super corrida, liguei para entender se houve alguma divergência no recebimento dos boletos ou se você precisa que eu envie a segunda via agora mesmo por e-mail.`
        : `Identificamos que o boleto referente à mensalidade com vencimento em ${D} ainda consta em aberto no nosso sistema. Como sabemos que a rotina é super corrida, liguei para entender se houve alguma divergência no recebimento do boleto ou se você precisa que eu envie a segunda via agora mesmo por e-mail.`
    }
  ];

  const comNota = inc.filter((b) => b.nota);
  if ($('withNF').checked && comNota.length) {
    open.push({
      k: 'hint',
      t: comNota.map((b) => `${fmt(b.venc)} → nota ${V(b.nota)}`).join(' · ')
    });
  }

  const negotiation = [
    {
      k: 'rule',
      t: 'Desconto de 20% a 50% somente sobre os juros, nunca sobre o valor do título. Parcelamento em até 6x sobre o valor total negociado, com pagamento via depósito em conta.'
    }
  ];

  if (hasJuros(inc)) {
    const tit = sumOf(inc, 'titulo');
    const jur = sumOf(inc, 'juros');
    const tot = sumOf(inc);
    const d20 = jur * 0.2;
    const d50 = jur * 0.5;
    negotiation.push({
      k: 'rule',
      t: `Título ${V(brl.format(tit))} + juros ${V(brl.format(jur))} = ${V(brl.format(tot))}. Desconto de 20%: ${V(brl.format(d20))} (total ${V(brl.format(tot - d20))}). Desconto de 50%: ${V(brl.format(d50))} (total ${V(brl.format(tot - d50))}). Em 6x: ${V(brl.format(tot / 6))} sem desconto ou ${V(brl.format((tot - d50) / 6))} com 50% de desconto.`
    });
  }

  negotiation.push(
    {
      k: 'say',
      t: `Compreendo perfeitamente, ${N}. Consigo te ajudar com uma condição especial: um desconto sobre os juros e, se preferir, o parcelamento em até 6 vezes, com pagamento por depósito em conta. Qual dessas opções fica melhor para você?`
    },
    {
      k: 'do',
      t: 'Se o cliente aceitar: colocar na planilha como aceite de parcelamento/desconto e enviar no WhatsApp. A equipe trata com ele a assinatura do termo de Concessão de Dívida e as orientações para o depósito.'
    },
    {
      k: 'do',
      t: 'Se pedir outra condição (desconto sobre o título, mais de 6x ou qualquer coisa fora dessas regras): não negociar. Passar o caso no WhatsApp para análise caso a caso.'
    }
  );

  return [
    { title: 'Abertura', items: open },
    {
      title: 'Se o cliente disser “Não recebi”',
      items: [
        { k: 'say', t: `Perfeito, ${N}. Você precisa que eu mande um boleto atualizado por e-mail? Qual seria esse e-mail?` },
        { k: 'do', t: `Confirmar o e-mail que está na base: ${E}. Registrar a tratativa “reenvio do boleto atualizado” e mandar o pedido no WhatsApp.` }
      ]
    },
    {
      title: 'Se o cliente disser “Vou pagar hoje”',
      items: [
        { k: 'do', t: `Anotar a tratativa e, no campo observação, colocar a data do pagamento: ${hoje}.` }
      ]
    },
    {
      title: 'Se o cliente pedir um prazo',
      items: [
        {
          k: 'say',
          t: `Compreendo perfeitamente, ${N}. Vou deixar registrado no sistema que o pagamento será realizado até ${AG}. Lembrando que manter o plano em dia garante que nenhum colaborador tenha o atendimento suspenso em caso de emergência, combinado? Posso te reenviar o boleto atualizado com essa nova data?`
        },
        {
          k: 'do',
          t: `Se ele aceitar: confirmar o e-mail que está na base (${E}), registrar a tratativa “reenvio do boleto atualizado” e mandar o pedido no WhatsApp.`
        }
      ]
    },
    { title: 'Se o cliente pedir desconto ou parcelamento', items: negotiation }
  ];
}

export function renderScript() {
  const secs = buildScript();
  $('scriptBody').innerHTML = secs
    .map(
      (s) =>
        `<div class="blk"><h3>${esc(s.title)}</h3>${s.items
          .map(
            (it) =>
              `<div class="line"><span class="tag ${it.k}">${TAG[it.k]}</span><p class="txt ${it.k}">${toHtml(it.t)}</p></div>`
          )
          .join('')}</div>`
    )
    .join('');
}

export function getScriptPlainText(onlyOpen) {
  let secs = buildScript();
  if (onlyOpen) secs = secs.slice(0, 1);
  return secs
    .map(
      (s) =>
        (onlyOpen ? '' : `${s.title.toUpperCase()}\n`) +
        s.items
          .map((it) => {
            const t = toPlain(it.t);
            if (it.k === 'say') return `Atendente: ${t}`;
            if (it.k === 'do') return `[Registrar] ${t}`;
            if (it.k === 'rule') return `[Regra] ${t}`;
            return `[Se pedir a nota fiscal] ${t}`;
          })
          .join('\n')
    )
    .join('\n\n');
}