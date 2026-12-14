// Configuração pública do site.
//
// Estes dois valores PODEM ficar no código: a "anon public key" do Supabase é feita
// para ficar no navegador (quem protege os dados são as regras RLS do banco).
//
// NUNCA coloque aqui: a "service_role key" do Supabase, o Access Token do Mercado Pago
// ou a chave do TMDB. Esses ficam só nos segredos do Supabase (ou no seu navegador, no caso do TMDB).
//
// Com os campos vazios, o site roda em MODO DEMONSTRAÇÃO (dados de exemplo salvos no navegador).
export const CONFIG = {
  supabaseUrl: 'https://heodbrtnasuuwrlxckie.supabase.co',
  supabaseAnonKey: 'sb_publishable_aMMVPV47ES5ZREkCjNDiIg_WDVQJzRl', // chave pública (publishable)
};
