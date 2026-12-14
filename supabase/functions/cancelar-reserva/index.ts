// Função de servidor: quem desistiu de pagar libera o horário na hora
// (só a própria reserva, e só se ainda estiver pendente).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await comoUsuario.auth.getUser();
    if (!user) return resposta({ erro: 'Entre com sua conta.' }, 401);
    const { id } = await req.json().catch(() => ({}));
    if (!id) return resposta({ erro: 'Reserva não informada.' }, 400);
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data } = await db.from('patrocinios').update({ status: 'cancelado' })
      .eq('id', id).eq('user_id', user.id).eq('status', 'pendente').select('id');
    return resposta({ ok: true, cancelado: !!data?.length });
  } catch (e) {
    console.error(e);
    return resposta({ erro: 'Erro ao liberar o horário.' }, 500);
  }
});
