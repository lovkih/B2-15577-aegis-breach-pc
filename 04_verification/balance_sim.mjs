import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const refDir = path.resolve(__dirname, '../03_reference_solution');
const simDir = path.join(refDir, 'src/sim');

// Bundle simulation module in-memory via esbuild from 03_reference_solution (works identically on Node 20 LTS / 22 / 24 / 26)
const requireFromRef = createRequire(path.join(refDir, 'package.json'));
const esbuild = requireFromRef('esbuild');

const entrySource = `
  export { TacticalWorld } from ${JSON.stringify(path.join(simDir, 'world.ts'))};
  export { computeBotInput } from ${JSON.stringify(path.join(simDir, 'botStrategy.ts'))};
  export { TACTICAL_CONFIG } from ${JSON.stringify(path.join(simDir, 'config.ts'))};
`;

const built = await esbuild.build({
  stdin: {
    contents: entrySource,
    resolveDir: simDir,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});

const codeB64 = Buffer.from(built.outputFiles[0].text, 'utf8').toString('base64');
const { TacticalWorld, computeBotInput, TACTICAL_CONFIG } = await import(
  `data:text/javascript;base64,${codeB64}`
);

function runProfile(seeds, profile, maxSteps = 9000) {
  const rows = [];
  for (const seed of seeds) {
    const w = new TacticalWorld(seed);
    w.startNewRun(seed);
    let step = 0;
    for (; step < maxSteps && w.mode === 'playing'; step++) {
      w.step(computeBotInput(w, profile, step));
    }
    rows.push({
      seed,
      mode: w.mode,
      elapsedSec: Number(w.elapsedSec.toFixed(1)),
      sector: w.sector,
      kills: w.kills,
      hp: Number(w.player.hp.toFixed(1)),
      bossPhase2: w.stats.bossPhase2Triggered,
      barrels: w.stats.barrelsDetonated,
      chains: w.stats.chainDetonations,
    });
  }
  const wins = rows.filter((r) => r.mode === 'victory');
  const winTimes = wins.map((r) => r.elapsedSec).sort((a, b) => a - b);
  const avgTime = winTimes.length ? Number((winTimes.reduce((a, b) => a + b, 0) / winTimes.length).toFixed(1)) : 0;
  const medianTime = winTimes.length ? winTimes[Math.floor(winTimes.length / 2)] : 0;
  const s1Deaths = rows.filter((r) => r.mode === 'gameover' && r.sector === 1).length;
  return {
    profile,
    count: rows.length,
    wins: wins.length,
    winRate: Number((wins.length / rows.length).toFixed(3)),
    avgWinSec: avgTime,
    medianWinSec: medianTime,
    sector1Deaths: s1Deaths,
    rows,
  };
}

const seeds10 = TACTICAL_CONFIG.balanceTargets.seeds;
const seeds20 = TACTICAL_CONFIG.balanceTargets.extendedSeeds;

const skilled10 = runProfile(seeds10, 'skilled');
const skilled20 = runProfile(seeds20, 'skilled');
const standstill10 = runProfile(seeds10, 'standstill');
const stationary10 = runProfile(seeds10, 'stationary_fire');
const noRoll10 = runProfile(seeds10, 'no_roll');

const checks = [
  {
    name: '10-seed skilled win rate in [60%, 85%]',
    pass: skilled10.winRate >= 0.6 && skilled10.winRate <= 0.85,
    actual: `${(skilled10.winRate * 100).toFixed(1)}% (${skilled10.wins}/${skilled10.count})`,
  },
  {
    name: '20-seed skilled win rate in [60%, 85%]',
    pass: skilled20.winRate >= 0.6 && skilled20.winRate <= 0.85,
    actual: `${(skilled20.winRate * 100).toFixed(1)}% (${skilled20.wins}/${skilled20.count})`,
  },
  {
    name: 'Standstill baseline win rate === 0%',
    pass: standstill10.winRate === 0,
    actual: `${(standstill10.winRate * 100).toFixed(1)}%`,
  },
  {
    name: 'Stationary-fire baseline win rate === 0%',
    pass: stationary10.winRate === 0,
    actual: `${(stationary10.winRate * 100).toFixed(1)}%`,
  },
  {
    name: 'No-roll baseline win rate <= 20% (rolls matter)',
    pass: noRoll10.winRate <= 0.2,
    actual: `${(noRoll10.winRate * 100).toFixed(1)}% (${noRoll10.wins}/${noRoll10.count})`,
  },
];

const report = {
  generatedAt: new Date().toISOString(),
  allPassed: checks.every((c) => c.pass),
  checks,
  summary: {
    skilled10: { ...skilled10, rows: undefined },
    skilled20: { ...skilled20, rows: undefined },
    standstill10: { ...standstill10, rows: undefined },
    stationary10: { ...stationary10, rows: undefined },
    noRoll10: { ...noRoll10, rows: undefined },
  },
  skilled20Rows: skilled20.rows,
};

console.log('=== AEGIS BREACH HARD-DIFFICULTY BALANCE SIMULATION ===');
for (const c of checks) {
  console.log(`  [${c.pass ? 'PASS' : 'FAIL'}] ${c.name} -> ${c.actual}`);
}
console.log(`  Skilled 20-seed avgWinSec=${skilled20.avgWinSec}s, medianWinSec=${skilled20.medianWinSec}s, sector1Deaths=${skilled20.sector1Deaths}`);
for (const r of skilled20.rows) {
  console.log(`    seed=${r.seed} mode=${r.mode.padEnd(8)} sec=${String(r.elapsedSec).padStart(5)}s sector=${r.sector} kills=${String(r.kills).padStart(2)} hp=${String(r.hp).padStart(5)} p2=${r.bossPhase2} barrels=${r.barrels} chains=${r.chains}`);
}

const outPath = path.join(__dirname, 'balance_report.json');
fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
process.exit(report.allPassed ? 0 : 1);
