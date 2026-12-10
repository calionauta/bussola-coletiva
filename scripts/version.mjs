import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

let version = 'dev';
try {
  version = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim() || 'dev';
} catch {
  version = 'dev';
}
writeFileSync('src/version.ts', `// Gerado no build. Não editar.\nexport const APP_VERSION = ${JSON.stringify(version)};\n`);
console.log(`APP_VERSION=${version}`);
