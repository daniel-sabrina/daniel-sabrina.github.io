// Escolhe de onde vêm os dados: Supabase (site real) ou modo demonstração (navegador).
import { CONFIG } from './config.js?v=mxqcib4y';

const forcarDemo = new URLSearchParams(location.search).has('demo');
export const modoDemo = forcarDemo || !(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

const modulo = modoDemo ? await import('./backend-demo.js?v=mxqcib4y') : await import('./backend-supabase.js?v=mxqcib4y');
export const api = modulo.criar(CONFIG);
