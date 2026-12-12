// Vite에 내장된 esbuild로 scripts/balanceMatrix.ts를 메모리 번들 후 즉시 실행
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempDir = mkdtempSync(join(tmpdir(), 'asrf-balance-'));
const outFile = join(tempDir, 'balanceMatrix.mjs');

try {
  await build({
    entryPoints: ['scripts/balanceMatrix.ts'],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
  });
  execFileSync(process.execPath, [outFile], { stdio: 'inherit' });
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
