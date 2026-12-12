// ─────────────────────────────────────────────────────────────
// 밸런싱 코어 유틸 — 표준 벤치마크 파티 생성 · 정적 보스 감사기 · N회 배치 시뮬레이터
// (CLI 툴과 GUI 밸런스 페이지가 공용으로 사용)
// ─────────────────────────────────────────────────────────────

import { runCombatSimulation } from './combatEngine';
import { craftEquipment } from './crafting';
import { createInitialRoster, DEF_CONSTANT_K, EQUIPMENT_RECIPES } from './data/gameData';
import { getElementIncomingMultiplier } from './elements';
import { SeededRNG } from './rng';
import { computeCharacterStats } from './stats';
import type {
  BossDef,
  CharacterConfig,
  CraftedEquipment,
  ElementType,
  MaterialGrade,
  SkillDef,
} from './types';

export type BenchmarkGearTier = 'none' | MaterialGrade;
export type BenchmarkElementMode = 'advantage' | 'neutral' | 'disadvantage';

/** 특정 보스 속성에 대해 유리/불리한 공격 속성 반환 */
export function getCounterElementForBoss(bossElement: ElementType, mode: BenchmarkElementMode): ElementType {
  if (mode === 'neutral' || bossElement === 'none') return 'fire'; // 공·방 동조(+10%) 활용용 단일 속성
  // 불 ▶ 바람 ▶ 땅 ▶ 물 ▶ 불
  const advantageMap: Record<Exclude<ElementType, 'none'>, ElementType> = {
    fire: 'water',
    wind: 'fire',
    earth: 'wind',
    water: 'earth',
  };
  const disadvantageMap: Record<Exclude<ElementType, 'none'>, ElementType> = {
    fire: 'wind',
    wind: 'earth',
    earth: 'water',
    water: 'fire',
  };
  return mode === 'advantage' ? advantageMap[bossElement] : disadvantageMap[bossElement];
}

/** 레벨 + 장비 단계 + 속성 기준으로 표준 최적화 4인 파티 생성 */
export function buildBenchmarkParty(
  level: number,
  gearTier: BenchmarkGearTier,
  element: ElementType
): { party: CharacterConfig[]; equipments: CraftedEquipment[]; craftedSkills: SkillDef[] } {
  const roster = createInitialRoster();
  const extraPts = Math.max(0, level - 1) * 5;
  const equipments: CraftedEquipment[] = [];
  const el: ElementType = element === 'none' ? 'fire' : element;

  const makeItem = (recipeId: string, idSuffix: string): CraftedEquipment => {
    const recipe = EQUIPMENT_RECIPES.find((r) => r.id === recipeId)!;
    const grade: MaterialGrade = gearTier === 'none' ? 'low' : gearTier;
    const ingredients: Array<{ category: (typeof recipe.requirements)[number]['category']; element: ElementType; grade: MaterialGrade }> = [];
    for (const req of recipe.requirements) {
      for (let i = 0; i < req.count; i++) {
        ingredients.push({ category: req.category, element: el, grade });
      }
    }
    const crafted = craftEquipment(recipeId, ingredients, new SeededRNG(42));
    crafted.id = `bench_${recipeId}_${idSuffix}`;
    return crafted;
  };

  for (const c of roster) {
    c.level = level;
    c.pendingPoints = 0;

    // 역할별 표준 Lv.10 스탯 분배 + 최적화 스크립트
    if (c.id === 'bron') {
      // 선봉 탱커: HP·DEF 중심 + 약간의 쿨감
      c.allocatedPoints.hp += Math.round(extraPts * 0.45);
      c.allocatedPoints.def += Math.round(extraPts * 0.35);
      c.allocatedPoints.cdr += extraPts - Math.round(extraPts * 0.45) - Math.round(extraPts * 0.35);
      c.equippedSkillIds = ['taunt_roar', 'aegis_barrier', 'power_strike'];
      c.script = [
        { id: 'b1', condition: { type: 'self_not_top_aggro' }, skillId: 'taunt_roar' },
        { id: 'b2', condition: { type: 'boss_charging' }, skillId: 'aegis_barrier' },
        { id: 'b3', condition: { type: 'self_hp_below', threshold: 70 }, skillId: 'aegis_barrier' },
        { id: 'b4', condition: { type: 'always' }, skillId: 'power_strike' },
      ];
      if (gearTier !== 'none') {
        const w = makeItem('greatsword', 'bron_w');
        const a = makeItem('plate_armor', 'bron_a');
        const ac = makeItem('guardian_charm', 'bron_ac');
        equipments.push(w, a, ac);
        c.equipment = { weapon: w.id, armor: a.id, accessory: ac.id };
      }
    } else if (c.id === 'iris') {
      // 메인 힐러: mAtk·쿨감·체력 균형
      c.allocatedPoints.mAtk += Math.round(extraPts * 0.45);
      c.allocatedPoints.cdr += Math.round(extraPts * 0.35);
      c.allocatedPoints.hp += extraPts - Math.round(extraPts * 0.45) - Math.round(extraPts * 0.35);
      c.equippedSkillIds = ['healing_light', 'group_heal', 'purify_breath'];
      c.script = [
        { id: 'i1', condition: { type: 'ally_silenced' }, skillId: 'purify_breath' },
        { id: 'i2', condition: { type: 'ally_has_dot' }, skillId: 'purify_breath' },
        { id: 'i3', condition: { type: 'ally_hp_below', threshold: 62 }, skillId: 'healing_light' },
        { id: 'i4', condition: { type: 'ally_hp_below', threshold: 84 }, skillId: 'group_heal' },
      ];
      if (gearTier !== 'none') {
        const w = makeItem('staff', 'iris_w');
        const a = makeItem('mage_robe', 'iris_a');
        const ac = makeItem('hourglass', 'iris_ac');
        equipments.push(w, a, ac);
        c.equipment = { weapon: w.id, armor: a.id, accessory: ac.id };
      }
    } else if (c.id === 'kael') {
      // 메인 물리 딜러 + 인터럽트: pAtk·치명·쿨감
      c.allocatedPoints.pAtk += Math.round(extraPts * 0.5);
      c.allocatedPoints.crit += Math.round(extraPts * 0.3);
      c.allocatedPoints.cdr += extraPts - Math.round(extraPts * 0.5) - Math.round(extraPts * 0.3);
      c.equippedSkillIds = ['power_strike', 'arcane_nova', 'disrupt_pulse'];
      c.script = [
        { id: 'k1', condition: { type: 'adds_alive' }, skillId: 'arcane_nova' },
        { id: 'k2', condition: { type: 'boss_charging' }, skillId: 'disrupt_pulse' },
        { id: 'k3', condition: { type: 'always' }, skillId: 'power_strike' },
      ];
      if (gearTier !== 'none') {
        const w = makeItem('greatsword', 'kael_w');
        const a = makeItem('leather_coat', 'kael_a');
        const ac = makeItem('fury_seal', 'kael_ac');
        equipments.push(w, a, ac);
        c.equipment = { weapon: w.id, armor: a.id, accessory: ac.id };
      }
    } else if (c.id === 'sera') {
      // 서브 서포터(부활·광역방벽·광역마법): mAtk·쿨감·체력
      c.allocatedPoints.mAtk += Math.round(extraPts * 0.45);
      c.allocatedPoints.cdr += Math.round(extraPts * 0.35);
      c.allocatedPoints.hp += extraPts - Math.round(extraPts * 0.45) - Math.round(extraPts * 0.35);
      c.equippedSkillIds = ['revive_light', 'ward_dome', 'arcane_nova'];
      c.script = [
        { id: 's1', condition: { type: 'ally_dead' }, skillId: 'revive_light' },
        { id: 's2', condition: { type: 'boss_charging' }, skillId: 'ward_dome' },
        { id: 's3', condition: { type: 'adds_alive' }, skillId: 'arcane_nova' },
        { id: 's4', condition: { type: 'always' }, skillId: 'arcane_nova' },
      ];
      if (gearTier !== 'none') {
        const w = makeItem('staff', 'sera_w');
        const a = makeItem('mage_robe', 'sera_a');
        const ac = makeItem('element_ring', 'sera_ac');
        equipments.push(w, a, ac);
        c.equipment = { weapon: w.id, armor: a.id, accessory: ac.id };
      }
    }
  }

  return { party: roster, equipments, craftedSkills: [] };
}

export interface BossAuditReport {
  tankMaxHp: number;
  tankExpectedShield: number;
  maxBusterDamage: number;
  oneShotRatio: number;         // 버스터 피해 ÷ (탱커 HP + 예상 방벽), 0.9 이상이면 위험
  bossDtps: number;             // 보스 초당 예상 총 피해량
  partyEhps: number;            // 파티(힐러+서포터) 초당 예상 치유/방벽량
  sustainRatio: number;         // DTPS ÷ EHPS (1.0 초과 시 장기전 붕괴 위험)
  severity: 'ok' | 'warn' | 'danger';
  warnings: string[];
}

/** 정적 수학 기반 보스 감사기 (시뮬레이션 전 원샷 절벽·유지력 붕괴 사전 진단) */
export function auditBoss(
  boss: BossDef,
  party: CharacterConfig[],
  equipments: CraftedEquipment[]
): BossAuditReport {
  const computed = party.map((c) => ({ char: c, ...computeCharacterStats(c, equipments) }));
  // 탱커(HP+DEF 최대 캐릭터) 기준 계산
  const tank = [...computed].sort((a, b) => b.stats.hp + b.stats.def * 10 - (a.stats.hp + a.stats.def * 10))[0];
  const defMult = DEF_CONSTANT_K / (DEF_CONSTANT_K + tank.stats.def);
  const elMult = getElementIncomingMultiplier(tank.defenseElement, boss.element);

  const busterPatterns = boss.patterns.filter((p) => p.category === 'single_buster');
  const maxBusterMult = busterPatterns.reduce((m, p) => Math.max(m, p.powerMult), 1.0);
  const maxBusterDamage = Math.round(boss.atk * maxBusterMult * defMult * elMult);

  // 탱커 예상 방벽 (수호의 방벽 계수 2.1 * mAtk)
  const tankExpectedShield = Math.round(tank.stats.mAtk * 2.1);
  const effectiveHp = tank.stats.hp + tankExpectedShield;
  const oneShotRatio = Number((maxBusterDamage / Math.max(1, effectiveHp)).toFixed(2));

  // 보스 평균 DTPS 추정 (평타 + 패턴 주기별 기대 피해)
  let bossDtps = (boss.atk * defMult * elMult) / Math.max(0.8, boss.basicAttackInterval);
  for (const p of boss.patterns) {
    if (p.category === 'single_buster') {
      bossDtps += (boss.atk * p.powerMult * defMult * elMult) / Math.max(4, p.interval);
    } else if (p.category === 'aoe_threat') {
      // 파티 4인 광역 피해 (평균 방어력 보정)
      bossDtps += (boss.atk * p.powerMult * defMult * 1.15 * party.length) / Math.max(5, p.interval);
    } else if (p.category === 'dot_env') {
      bossDtps += (boss.atk * p.powerMult * (p.dotTicks ?? 3) * 0.55) / Math.max(5, p.interval);
    }
  }
  bossDtps = Number(bossDtps.toFixed(1));

  // 파티 예상 EHPS (힐러 치유 + 서포터 광역방벽 + 탱커 자가방벽)
  let partyEhps = 0;
  for (const m of computed) {
    const healMult = 1 + m.stats.healBonus;
    const hasteFactor = 1 / Math.max(0.25, 1 - m.stats.cdr);
    if (m.char.equippedSkillIds.includes('healing_light')) {
      partyEhps += (m.stats.mAtk * 2.2 * healMult) / (4.5 / hasteFactor);
    }
    if (m.char.equippedSkillIds.includes('group_heal')) {
      partyEhps += (m.stats.mAtk * 1.25 * party.length * healMult) / (9.0 / hasteFactor);
    }
    if (m.char.equippedSkillIds.includes('ward_dome')) {
      partyEhps += (m.stats.mAtk * 1.2 * party.length) / (10.0 / hasteFactor);
    }
    if (m.char.equippedSkillIds.includes('aegis_barrier')) {
      partyEhps += (m.stats.mAtk * 2.1) / (8.5 / hasteFactor);
    }
  }
  partyEhps = Number(partyEhps.toFixed(1));

  const sustainRatio = Number((bossDtps / Math.max(1, partyEhps)).toFixed(2));
  const warnings: string[] = [];
  if (oneShotRatio >= 0.95) {
    warnings.push(`🚨 원샷 절벽 위험: 버스터(${maxBusterDamage})가 탱커 HP+방벽(${effectiveHp})의 ${Math.round(oneShotRatio * 100)}%`);
  } else if (oneShotRatio >= 0.75) {
    warnings.push(`⚠️ 고위험 버스터: 버스터(${maxBusterDamage})가 탱커 유효체력의 ${Math.round(oneShotRatio * 100)}%`);
  }
  if (sustainRatio >= 1.1) {
    warnings.push(`🚨 유지력 붕괴: 보스 DTPS(${bossDtps}) > 파티 EHPS(${partyEhps})`);
  } else if (sustainRatio >= 0.85) {
    warnings.push(`⚠️ 힐 압박 높음: DTPS/EHPS 비율 ${sustainRatio}`);
  }

  const severity: BossAuditReport['severity'] =
    oneShotRatio >= 0.95 || sustainRatio >= 1.1
      ? 'danger'
      : oneShotRatio >= 0.75 || sustainRatio >= 0.85
        ? 'warn'
        : 'ok';

  return {
    tankMaxHp: tank.stats.hp,
    tankExpectedShield,
    maxBusterDamage,
    oneShotRatio,
    bossDtps,
    partyEhps,
    sustainRatio,
    severity,
    warnings,
  };
}

export interface BatchSimSummary {
  trials: number;
  wins: number;
  winRatePct: number;
  avgDurationSec: number;
  avgDeaths: number;
  topFailureReason: string;
}

/** N회 시드 고정 배치 시뮬레이션 실행 */
export function runBatchSimulation(
  boss: BossDef,
  party: CharacterConfig[],
  equipments: CraftedEquipment[],
  craftedSkills: SkillDef[],
  trials = 50,
  seedStart = 10001
): BatchSimSummary {
  let wins = 0;
  let totalDur = 0;
  let totalDeaths = 0;
  const failReasons: Record<string, number> = {};

  for (let i = 0; i < trials; i++) {
    const res = runCombatSimulation({
      boss,
      partyConfigs: party,
      equipments,
      craftedSkills,
      seed: seedStart + i * 97,
    });
    if (res.victory) wins++;
    totalDur += res.durationSec;
    totalDeaths += res.deathsCount;
    if (!res.victory) {
      const topDiag = res.diagnoses.find((d) => d.severity === 'critical') ?? res.diagnoses[0];
      const key = topDiag ? topDiag.title : '전투력/유지력 부족';
      failReasons[key] = (failReasons[key] ?? 0) + 1;
    }
  }

  const sortedFails = Object.entries(failReasons).sort((a, b) => b[1] - a[1]);
  return {
    trials,
    wins,
    winRatePct: Number(((wins / Math.max(1, trials)) * 100).toFixed(1)),
    avgDurationSec: Number((totalDur / Math.max(1, trials)).toFixed(1)),
    avgDeaths: Number((totalDeaths / Math.max(1, trials)).toFixed(2)),
    topFailureReason: sortedFails[0] ? `${sortedFails[0][0]} (${sortedFails[0][1]}회)` : '-',
  };
}
