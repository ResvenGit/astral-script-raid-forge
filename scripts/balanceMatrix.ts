// ─────────────────────────────────────────────────────────────
// CLI 자동 밸런스 매트릭스 러너 (`npm run balance`)
// 전체 19체 보스 × 표준 벤치마크 파티(1~4단계 상성 우위/무속성) 자동 시뮬레이션 표 출력
// ─────────────────────────────────────────────────────────────

import {
  auditBoss,
  buildBenchmarkParty,
  getCounterElementForBoss,
  runBatchSimulation,
  type BenchmarkGearTier,
} from '../src/core/balanceAudit';
import { BOSSES } from '../src/core/data/gameData';

const TRIALS = Number(process.env.TRIALS ?? 40);

interface BenchmarkPreset {
  label: string;
  level: number;
  gear: BenchmarkGearTier;
  mode: 'advantage' | 'neutral';
}

const PRESETS: BenchmarkPreset[] = [
  { label: 'Lv10+1단계(상성)', level: 10, gear: 'low', mode: 'advantage' },
  { label: 'Lv10+2단계(상성)', level: 10, gear: 'mid', mode: 'advantage' },
  { label: 'Lv10+3단계(상성)', level: 10, gear: 'high', mode: 'advantage' },
  { label: 'Lv10+4단계(상성)', level: 10, gear: 'epic', mode: 'advantage' },
  { label: 'Lv10+4단계(중립)', level: 10, gear: 'epic', mode: 'neutral' },
];

console.log(`\n═══════════════════════════════════════════════════════════════════════════════`);
console.log(`  아스트라 기공단: 전술각인 — 시즌 1 밸런스 매트릭스 (보스당 ${TRIALS}시드 시뮬레이션)`);
console.log(`═══════════════════════════════════════════════════════════════════════════════\n`);

const rows: Array<Record<string, string | number>> = [];

for (const boss of BOSSES) {
  if (boss.stageGroup === 'leveling') {
    // 육성 보스는 권장 레벨 + 무장비/1단계 기준으로 확인
    const el = getCounterElementForBoss(boss.element, 'advantage');
    const p1 = buildBenchmarkParty(boss.recommendedLevel, 'none', 'none');
    const p2 = buildBenchmarkParty(boss.recommendedLevel, 'low', el);
    const s1 = runBatchSimulation(boss, p1.party, p1.equipments, p1.craftedSkills, TRIALS);
    const s2 = runBatchSimulation(boss, p2.party, p2.equipments, p2.craftedSkills, TRIALS);
    const audit = auditBoss(boss, p2.party, p2.equipments);
    rows.push({
      구간: boss.stageGroup,
      보스: `${boss.name}(${boss.element})`,
      'HP/ATK/DEF': `${boss.hp}/${boss.atk}/${boss.def}`,
      '권장Lv무장비': `${s1.winRatePct}% (${s1.avgDurationSec}s)`,
      '권장Lv1단계': `${s2.winRatePct}% (${s2.avgDurationSec}s)`,
      '1단계(상성)': '-',
      '2단계(상성)': '-',
      '3단계(상성)': '-',
      '4단계(상성)': '-',
      '감사(원샷/유지)': `${audit.oneShotRatio}/${audit.sustainRatio} ${audit.severity.toUpperCase()}`,
    });
    continue;
  }

  const row: Record<string, string | number> = {
    구간: boss.stageGroup,
    보스: `${boss.name}(${boss.element})`,
    'HP/ATK/DEF': `${boss.hp}/${boss.atk}/${boss.def}`,
    '권장Lv무장비': '-',
    '권장Lv1단계': '-',
  };

  let auditStr = '';
  for (const preset of PRESETS) {
    const el = getCounterElementForBoss(boss.element, preset.mode);
    const { party, equipments, craftedSkills } = buildBenchmarkParty(preset.level, preset.gear, el);
    const sim = runBatchSimulation(boss, party, equipments, craftedSkills, TRIALS);
    if (preset.label !== 'Lv10+4단계(중립)') {
      const colName = preset.label.replace('Lv10+', '');
      row[colName] = `${sim.winRatePct}% (${sim.avgDurationSec}s)`;
    }
    // 각 구간 적정 장비 기준 정적 감사 표시
    const isRefTier =
      (boss.stageGroup === 'endgame_special' && preset.gear === 'low') ||
      (boss.stageGroup === 'endgame_t2' && preset.gear === 'mid') ||
      (boss.stageGroup === 'endgame_t3' && preset.gear === 'high') ||
      ((boss.stageGroup === 'endgame_t4' || boss.stageGroup === 'endgame_final') &&
        preset.gear === 'epic' &&
        preset.mode === 'advantage');
    if (isRefTier) {
      const audit = auditBoss(boss, party, equipments);
      auditStr = `${audit.oneShotRatio}/${audit.sustainRatio} ${audit.severity.toUpperCase()}`;
    }
  }
  row['감사(원샷/유지)'] = auditStr;
  rows.push(row);
}

console.table(rows);
