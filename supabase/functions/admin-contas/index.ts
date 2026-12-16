// Função de servidor: o dono do site vê e cuida das contas (Google e usuário e senha).
// Só funciona para quem está na tabela admins. A chave secreta fica só aqui no servidor.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// contas com nome de usuário usam um "e-mail" interno neste domínio (ninguém recebe nada nele)
const DOMINIO = 'usuarios.daniel-sabrina.github.io';
const usuarioValido = (u: string) => /^[a-z0-9_.]{3,20}$/.test(u);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await comoUsuario.auth.getUser();
    if (!user) return resposta({ erro: 'Entre com sua conta.' }, 401);
    const { data: dono } = await comoUsuario.rpc('sou_dono');
    if (!dono) return resposta({ erro: 'Só o dono do site pode fazer isso.' }, 403);

    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const corpo = await req.json().catch(() => ({}));
    const { acao, id } = corpo;

    if (acao === 'listar') {
      const contas: any[] = [];
      for (let pagina = 1; pagina <= 20; pagina++) {
        const { data, error } = await db.auth.admin.listUsers({ page: pagina, perPage: 1000 });
        if (error) throw error;
        contas.push(...data.users);
        if (data.users.length < 1000) break;
      }
      const [{ data: perfis }, { data: pagos }, { data: admins }] = await Promise.all([
        db.from('perfis').select('id, nome, foto_url, confirmado'),
        db.from('patrocinios').select('user_id, valor').eq('status', 'pago').not('user_id', 'is', null),
        db.from('admins').select('user_id'),
      ]);
      const perfil = new Map((perfis || []).map((p: any) => [p.id, p]));
      const soma = new Map<string, { n: number; total: number }>();
      (pagos || []).forEach((p: any) => {
        const s = soma.get(p.user_id) || { n: 0, total: 0 };
        s.n++; s.total += Number(p.valor) || 0;
        soma.set(p.user_id, s);
      });
      const donos = new Set((admins || []).map((a: any) => a.user_id));
      const lista = contas.map((u: any) => {
        const email = String(u.email || '');
        const porUsuario = email.endsWith('@' + DOMINIO);
        const pf: any = perfil.get(u.id) || {};
        const s = soma.get(u.id) || { n: 0, total: 0 };
        return {
          id: u.id,
          tipo: porUsuario ? 'usuario' : (u.app_metadata?.provider === 'google' ? 'google' : 'email'),
          usuario: porUsuario ? email.split('@')[0] : null,
          email: porUsuario ? null : email,
          nome: pf.nome || '',
          foto_url: pf.foto_url || null,
          confirmado: !!pf.confirmado,
          criado_em: u.created_at,
          ultimo_login: u.last_sign_in_at || null,
          bloqueado: !!(u.banned_until && new Date(u.banned_until) > new Date()),
          dono: donos.has(u.id),
          patrocinios: s.n,
          total: Math.round(s.total * 100) / 100,
        };
      }).sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
      return resposta({ contas: lista });
    }

    if (!id) return resposta({ erro: 'Conta não informada.' }, 400);
    if (id === user.id && acao === 'bloquear') return resposta({ erro: 'Você não pode bloquear a sua própria conta.' }, 400);

    if (acao === 'perfil') {
      const campos: Record<string, unknown> = {};
      if (typeof corpo.nome === 'string') {
        const nome = corpo.nome.trim().slice(0, 40);
        if (nome.length < 2) return resposta({ erro: 'O nome precisa ter pelo menos 2 letras.' }, 400);
        campos.nome = nome;
      }
      if ('foto_url' in corpo) campos.foto_url = corpo.foto_url || null;
      if (corpo.confirmado === true) campos.confirmado = true;
      const { error } = await db.from('perfis').update(campos).eq('id', id);
      if (error) throw error;
      return resposta({ ok: true });
    }

    if (acao === 'senha') {
      const senha = String(corpo.senha || '');
      if (senha.length < 6) return resposta({ erro: 'A senha precisa ter pelo menos 6 caracteres.' }, 400);
      const { error } = await db.auth.admin.updateUserById(id, { password: senha });
      if (error) throw error;
      return resposta({ ok: true });
    }

    if (acao === 'usuario') {
      const novo = String(corpo.usuario || '').trim().toLowerCase().replace(/^@/, '');
      if (!usuarioValido(novo)) return resposta({ erro: 'O nome de usuário precisa ter de 3 a 20 letras ou números (pode _ e ponto).' }, 400);
      const { data: alvo } = await db.auth.admin.getUserById(id);
      if (!String(alvo?.user?.email || '').endsWith('@' + DOMINIO)) return resposta({ erro: 'Essa conta entra pelo Google: não tem nome de usuário.' }, 400);
      const { error } = await db.auth.admin.updateUserById(id, { email: `${novo}@${DOMINIO}`, email_confirm: true });
      if (error) {
        const m = String(error.message || '').toLowerCase();
        if (m.includes('already') || m.includes('exists')) return resposta({ erro: 'Esse nome de usuário já existe.' }, 400);
        throw error;
      }
      return resposta({ ok: true });
    }

    if (acao === 'bloquear') {
      const { error } = await db.auth.admin.updateUserById(id, { ban_duration: corpo.bloquear ? '876000h' : 'none' });
      if (error) throw error;
      return resposta({ ok: true });
    }

    return resposta({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    console.error(e);
    return resposta({ erro: 'Erro ao cuidar das contas.' }, 500);
  }
});
