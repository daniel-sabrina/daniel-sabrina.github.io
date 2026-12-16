// Escolhe de onde vêm os dados: Supabase (site real) ou modo demonstração (navegador).
import { CONFIG } from './config.js?v=mxpg8ndz';

const forcarDemo = new URLSearchParams(location.search).has('demo');
export const modoDemo = forcarDemo || !(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

const modulo = modoDemo ? await import('./backend-demo.js?v=mxpg8ndz') : await import('./backend-supabase.js?v=mxpg8ndz');
export const api = modulo.criar(CONFIG);
