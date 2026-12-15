// Entrega ao programa "Ganhos" (no PC do dono) a lista de patrocínios pagos do site,
// para ele lançar sozinho. Só responde a quem mandar a chave certa no cabeçalho x-chave-ganhos.
// Segredo: GANHOS_CHAVE (a mesma chave fica guardada só no programa Ganhos, no PC).
// Publique com: supabase functions deploy exportar-ganhos --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';

function iguais(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

const json = (dados: unknown, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

Deno.serve(async (req) => {
  const chave = Deno.env.get('GANHOS_CHAVE') ?? '';
  if (!chave || !iguais(req.headers.get('x-chave-ganhos') ?? '', chave)) return json({ erro: 'chave inválida' }, 401);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: lista, error } = await sb.from('patrocinios')
    .select('id, user_id, nome_livre, categoria_nome, meta_id, quantidade, valor, titulo, capa_url, mensagem, data, periodo, temporada, ep_inicio, pago_em')
    .eq('status', 'pago')
    .order('pago_em', { ascending: true })
    .limit(10000);
  if (error) return json({ erro: error.message }, 500);

  const ids = [...new Set((lista ?? []).map((p) => p.user_id).filter(Boolean))];
  const metasIds = [...new Set((lista ?? []).map((p) => p.meta_id).filter(Boolean))];
  const [perfis, metas] = await Promise.all([
    ids.length ? sb.from('perfis').select('id, nome').in('id', ids) : Promise.resolve({ data: [] as any[] }),
    metasIds.length ? sb.from('metas').select('id, titulo, imagem_url').in('id', metasIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const nome = new Map((perfis.data ?? []).map((p: any) => [p.id, p.nome]));
  const meta = new Map((metas.data ?? []).map((m: any) => [m.id, m]));

  const itens = (lista ?? []).map((p) => {
    const m = p.meta_id ? meta.get(p.meta_id) : null;
    // dia do lançamento: o dia marcado na agenda; doação de meta usa o dia do pagamento (horário de Brasília)
    const dia = p.data ?? (p.pago_em ? new Date(new Date(p.pago_em).getTime() - 3 * 3600e3).toISOString().slice(0, 10) : null);
    return {
      id: p.id,
      data: dia,
      valor: Number(p.valor),
      patrocinador: (p.user_id ? nome.get(p.user_id) : null) || p.nome_livre || 'Sem nome',
      titulo: m ? m.titulo : p.titulo,
      categoria: m ? 'Meta' : p.categoria_nome,
      meta: !!m,
      quantidade: p.quantidade,
      temporada: p.temporada,
      ep_inicio: p.ep_inicio,
      periodo: p.periodo,
      capa: m ? m.imagem_url : p.capa_url,
      mensagem: p.mensagem,
    };
  });
  return json({ itens, gerado_em: new Date().toISOString() });
});
