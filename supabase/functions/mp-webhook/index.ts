// Função de servidor que o Mercado Pago chama quando um pagamento muda de situação.
// Ela consulta o pagamento direto na API do Mercado Pago (não confia no aviso)
// e marca o patrocínio como pago ou cancelado.
// Segredos: MP_ACCESS_TOKEN e MP_WEBHOOK_SECRET (assinatura secreta do webhook).
// Publique com: supabase functions deploy mp-webhook --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';

const ok = (msg = 'ok') => new Response(msg, { status: 200 });

async function hmacHex(segredo: string, mensagem: string): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const assinatura = await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(mensagem));
  return [...new Uint8Array(assinatura)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

Deno.serve(async (req) => {
  try {
    const u = new URL(req.url);
    const corpo = await req.json().catch(() => ({} as Record<string, any>));
    const tipo = u.searchParams.get('type') ?? u.searchParams.get('topic') ?? corpo.type ?? corpo.topic;
    let idPagamento = String(u.searchParams.get('data.id') ?? corpo?.data?.id ?? u.searchParams.get('id') ?? '');
    if (tipo !== 'payment' || !idPagamento) return ok('ignorado');

    // Confere a assinatura do Mercado Pago quando ela vier (segredo configurado + cabeçalho presente).
    // Mesmo sem assinatura, nada é marcado como pago sem consultar o pagamento direto na API do Mercado Pago.
    const segredo = Deno.env.get('MP_WEBHOOK_SECRET');
    if (segredo && req.headers.get('x-signature')) {
      const partes = Object.fromEntries(
        (req.headers.get('x-signature') ?? '').split(',').map((p) => p.trim().split('=') as [string, string]),
      );
      const idQuery = u.searchParams.get('data.id') ?? idPagamento;
      const idManifesto = /^[a-z0-9]+$/i.test(idQuery) ? idQuery.toLowerCase() : idQuery;
      const manifesto = `id:${idManifesto};request-id:${req.headers.get('x-request-id') ?? ''};ts:${partes.ts ?? ''};`;
      const esperado = await hmacHex(segredo, manifesto);
      if (!partes.v1 || !iguais(esperado, partes.v1)) return new Response('assinatura inválida', { status: 401 });
    }

    const tokenMP = Deno.env.get('MP_ACCESS_TOKEN')!;
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(idPagamento)}`, {
      headers: { Authorization: `Bearer ${tokenMP}` },
    });
    if (!r.ok) return new Response('pagamento não encontrado', { status: 502 });
    const pg = await r.json();
    const referencia = pg.external_reference;
    if (!referencia) return ok('sem referência');

    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: registro } = await db.from('patrocinios').select('*').eq('id', referencia).maybeSingle();
    if (!registro) return ok('patrocínio não encontrado');
    idPagamento = String(pg.id);

    if (pg.status === 'approved') {
      if (registro.status === 'pago') return ok('já pago');
      // com saldo, o Mercado Pago cobra só o resto (valor - saldo_usado)
      const valorConfere = Math.abs(Number(pg.transaction_amount) - (Number(registro.valor) - (Number(registro.saldo_usado) || 0))) < 0.01;
      const campos = {
        status: valorConfere ? 'pago' : 'conflito',
        pago_em: new Date().toISOString(),
        mp_payment_id: idPagamento,
        metodo: pg.payment_type_id ?? null,
      };
      const { error } = await db.from('patrocinios').update(campos).eq('id', referencia);
      if (error) {
        // 23505 = outro patrocínio já foi pago neste horário: o dono resolve no painel (reembolso ou outro dia)
        await db.from('patrocinios').update({ ...campos, status: 'conflito' }).eq('id', referencia);
      }
    } else if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(pg.status)) {
      if (registro.status === 'pendente' || ['refunded', 'charged_back'].includes(pg.status)) {
        await db.from('patrocinios').update({ status: 'cancelado', mp_payment_id: idPagamento }).eq('id', referencia);
      }
      // dinheiro devolvido ou contestado: o saldo que esse patrocínio gerou (tirar da agenda, troca) sai junto
      if (['refunded', 'charged_back'].includes(pg.status)) {
        await db.from('saldo_creditos').delete().eq('patrocinio_id', referencia);
      }
    }
    return ok();
  } catch (e) {
    console.error(e);
    return new Response('erro', { status: 500 });
  }
});
