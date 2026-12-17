// Escolhe de onde vêm os dados: Supabase (site real) ou modo demonstração (navegador).
import { CONFIG } from './config.js?v=mxrkswqm';

const forcarDemo = new URLSearchParams(location.search).has('demo');
export const modoDemo = forcarDemo || !(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

const modulo = modoDemo ? await import('./backend-demo.js?v=mxrkswqm') : await import('./backend-supabase.js?v=mxrkswqm');
export const api = modulo.criar(CONFIG);
