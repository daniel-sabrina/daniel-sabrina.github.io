// Marca todos os arquivos com a versão atual (?v=...), para o navegador nunca usar cópia velha.
// Rode antes de publicar:  node versao.js
const fs = require('fs');
const v = Date.now().toString(36);
const arquivos = [...fs.readdirSync('.').filter((f) => f.endsWith('.html')), ...fs.readdirSync('js').map((f) => 'js/' + f)];
for (const f of arquivos) {
  let s = fs.readFileSync(f, 'utf8');
  const novo = s
    .replace(/((?:src|href)="(?:css|js)\/[\w-]+\.(?:css|js))(\?v=\w+)?"/g, `$1?v=${v}"`)
    .replace(/(from '\.\/[\w-]+\.js)(\?v=\w+)?'/g, `$1?v=${v}'`)
    .replace(/(import\('\.\/[\w-]+\.js)(\?v=\w+)?'\)/g, `$1?v=${v}')`);
  if (novo !== s) fs.writeFileSync(f, novo);
}
console.log('versão', v);
