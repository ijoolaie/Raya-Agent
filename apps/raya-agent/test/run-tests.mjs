import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const testDirectory = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(testDirectory)
  .filter(name => name.endsWith('.test.mjs'))
  .sort();

if (files.length === 0) {
  throw new Error('No test files found');
}

for (const file of files) {
  const result = spawnSync(process.execPath, ['--test', join(testDirectory, file)], {
    cwd: process.cwd(),
    env: process.env,
    stdio: 'inherit'
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
    break;
  }
}