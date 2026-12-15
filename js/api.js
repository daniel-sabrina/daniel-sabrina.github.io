// Escolhe de onde vêm os dados: Supabase (site real) ou modo demonstração (navegador).
import { CONFIG } from './config.js?v=mxo40jqg';

const forcarDemo = new URLSearchParams(location.search).has('demo');
export const modoDemo = forcarDemo || !(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

const modulo = modoDemo ? await import('./backend-demo.js?v=mxo40jqg') : await import('./backend-supabase.js?v=mxo40jqg');
export const api = modulo.criar(CONFIG);
