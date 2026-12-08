// Último passo do `npm run build`: derruba o build se o dist/_headers sumir ou perder um
// cabeçalho obrigatório (assim a Cloudflare não publica o site sem eles).
import { existsSync, readFileSync } from 'node:fs';
import { headersProblems } from './security-headers.mjs';

const headersFile = 'dist/_headers';
if (!existsSync(headersFile)) {
  console.error(`✖ ${headersFile} não existe.`);
  process.exit(1);
}
const problems = headersProblems(
  readFileSync(headersFile, 'utf8'),
  readFileSync('dist/index.html', 'utf8'),
);
if (problems.length > 0) {
  console.error(`✖ ${headersFile}:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log(`✔ ${headersFile}: cabeçalhos de segurança presentes.`);
