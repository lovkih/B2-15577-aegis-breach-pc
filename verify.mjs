import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = __dirname;
const skipCi = process.argv.includes('--skip-ci');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function stripAnsi(s) {
  return String(s || '').replace(/\x1B\[[0-9;]*[mK]/g, '');
}

function getNpmVersion(cwd) {
  let execCmd = npmCmd;
  let execArgs = ['-v'];
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(npmCmd)) {
    execCmd = process.env.ComSpec || 'cmd.exe';
    execArgs = ['/d', '/s', '/c', npmCmd, '-v'];
  }
  const res = spawnSync(execCmd, execArgs, { cwd, encoding: 'utf8', shell: false });
  return (res.stdout || '').trim() || 'unknown';
}

function sanitizeLog(s) {
  const clean = stripAnsi(s);
  const escapedRoot = repoRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const slashRoot = repoRoot.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let out = clean
    .replace(new RegExp(escapedRoot, 'gi'), '<REPO_ROOT>')
    .replace(new RegExp(slashRoot, 'gi'), '<REPO_ROOT>')
    .replace(/[A-Za-z]:\\Users\\[^\\\r\n]+/g, '<USER_HOME>')
    .replace(/\/Users\/[^/\r\n]+/g, '<USER_HOME>')
    .replace(/\/home\/[^/\r\n]+/g, '<USER_HOME>');
  try {
    const uname = os.userInfo().username;
    if (uname && uname.length >= 3) {
      const escapedUser = uname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escapedUser, 'gi'), '<USER>');
    }
  } catch {
    // ignore
  }
  return out;
}

function runStep(label, cmd, args, cwd, allowNonZero = false) {
  console.log(`\n>>> [STEP] ${label}`);
  let execCmd = cmd;
  let execArgs = args;
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)) {
    execCmd = process.env.ComSpec || 'cmd.exe';
    execArgs = ['/d', '/s', '/c', cmd, ...args];
  }
  const res = spawnSync(execCmd, execArgs, {
    cwd,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    encoding: 'utf8',
    shell: false,
  });
  const combined = `${res.stdout || ''}${res.stderr ? '\n' + res.stderr : ''}`.trim();
  if (combined) console.log(combined);
  if (!allowNonZero && res.status !== 0) {
    throw new Error(`Step failed (${res.status}): ${label}`);
  }
  return { status: res.status ?? 1, output: sanitizeLog(combined) };
}

function main() {
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor === 21 || nodeMajor < 20) {
    throw new Error(`Unsupported Node.js ${process.versions.node}. Use Node 20 LTS (>=20.11) or >=22.`);
  }

  const starterDir = path.join(repoRoot, '02_starter_and_assets', 'starter_template');
  const refDir = path.join(repoRoot, '03_reference_solution');
  const verDir = path.join(repoRoot, '04_verification');

  const npmVersion = getNpmVersion(repoRoot);
  const envLine = `Environment: Node ${process.versions.node} | npm ${npmVersion} | Platform ${process.platform} ${process.arch}`;

  const buildLogs = [];
  buildLogs.push(envLine);

  if (!skipCi) {
    buildLogs.push(runStep('Starter npm ci', npmCmd, ['ci', '--no-audit', '--no-fund'], starterDir).output);
    buildLogs.push(runStep('Reference npm ci', npmCmd, ['ci', '--no-audit', '--no-fund'], refDir).output);
    buildLogs.push(runStep('Verification npm ci', npmCmd, ['ci', '--no-audit', '--no-fund'], verDir).output);
  }

  // Ensure Playwright managed Chromium is installed
  const pwCheck = spawnSync(
    process.execPath,
    ['-e', "import('playwright').then(m => { const p = m.chromium.executablePath(); console.log(p); process.exit(require('node:fs').existsSync(p) ? 0 : 2); }).catch(() => process.exit(2))"],
    { cwd: verDir, encoding: 'utf8' },
  );
  if (pwCheck.status !== 0) {
    runStep('Install Playwright managed Chromium', npxCmd, ['playwright', 'install', 'chromium'], verDir);
  }

  buildLogs.push('--- Starter Template Typecheck & Build ---');
  buildLogs.push(runStep('Starter typecheck', npmCmd, ['run', 'typecheck'], starterDir).output);
  buildLogs.push(runStep('Starter build', npmCmd, ['run', 'build'], starterDir).output);

  const antiShell = runStep('Starter anti-shell guard (expected exit 1)', npmCmd, ['run', 'test:anti-shell'], starterDir, true);
  if (antiShell.status !== 1) {
    throw new Error(`Starter anti-shell guard expected exit 1, got ${antiShell.status}`);
  }
  buildLogs.push(`Anti-shell exit code: ${antiShell.status} (expected 1)\n${antiShell.output}`);

  buildLogs.push('--- Reference Solution Typecheck & Build ---');
  buildLogs.push(runStep('Reference typecheck', npmCmd, ['run', 'typecheck'], refDir).output);
  buildLogs.push(runStep('Reference build', npmCmd, ['run', 'build'], refDir).output);

  fs.writeFileSync(path.join(verDir, 'build.log'), buildLogs.join('\n\n') + '\n', 'utf8');

  const unitRes = runStep('Reference 30 unit tests (Vitest)', npmCmd, ['test'], refDir);
  const balRes = runStep('10/20-seed hard balance simulation', process.execPath, ['balance_sim.mjs'], verDir);
  fs.writeFileSync(
    path.join(verDir, 'unit_test.log'),
    `${envLine}\n\n${unitRes.output}\n\n${balRes.output}\n`,
    'utf8',
  );

  runStep('Playwright SwiftShader E2E (2 consecutive runs)', process.execPath, ['e2e_playtest.mjs', '--serve', '--runs', '2'], verDir);

  console.log('\n=== ALL VERIFICATION GATES PASSED 100% ===');
}

main();
