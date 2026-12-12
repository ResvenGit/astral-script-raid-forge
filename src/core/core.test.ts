import { describe, expect, it } from 'vitest';
import { auditBoss, buildBenchmarkParty } from './balanceAudit';
import { decodeBlueprint, encodeBlueprint } from './blueprint';
import { runCombatSimulation } from './combatEngine';
import { previewEquipmentCraft, previewSkillOrbCraft, resolveCraftElement } from './crafting';
import { BOSSES, createInitialRoster, MAX_LEVEL, XP_BOOK_VALUE } from './data/gameData';
import { getElementDamageMultiplier } from './elements';
import { SeededRNG } from './rng';
import { computeCharacterStats, critRatingToRate, generateBossRewards, grantXpToCharacter, hasteToCdr } from './stats';

describe('아스트라 기공단 코어 엔진 검증', () => {
  it('4대 원소 상성 (불→바람→땅→물→불) 배율 확인', () => {
    expect(getElementDamageMultiplier('water', 'fire').relation).toBe('advantage');
    expect(getElementDamageMultiplier('water', 'fire').mult).toBeCloseTo(1.3);
    expect(getElementDamageMultiplier('wind', 'fire').relation).toBe('disadvantage');
    expect(getElementDamageMultiplier('wind', 'fire').mult).toBeCloseTo(0.7);
  });

  it('상성 기반 단방향 상쇄(불3+물1→불2, 물3+불1→물3) 및 점감 동조(+10/+17/+22%) 계산', () => {
    // 물이 불을 상쇄 → 불 3개 중 1개 상쇄되어 불2 (+10%)
    const fireSuppressed = resolveCraftElement(['fire', 'fire', 'fire', 'water']);
    expect(fireSuppressed.finalElement).toBe('fire');
    expect(fireSuppressed.synergyCount).toBe(2);
    expect(fireSuppressed.synergyBonus).toBe(0.1);

    // 불은 물을 상쇄하지 못함 → 물3 그대로 (+17%)
    const waterIntact = resolveCraftElement(['water', 'water', 'water', 'fire']);
    expect(waterIntact.finalElement).toBe('water');
    expect(waterIntact.synergyCount).toBe(3);
    expect(waterIntact.synergyBonus).toBe(0.17);

    // 바람2 + 물1 + 땅1 → 주력 바람(2), 천적 불 없음 → 상쇄 0건, 바람2 (+10%)
    const windDominant = resolveCraftElement(['wind', 'wind', 'water', 'earth']);
    expect(windDominant.finalElement).toBe('wind');
    expect(windDominant.cancelledPairs.length).toBe(0);
    expect(windDominant.synergyCount).toBe(2);
    expect(windDominant.synergyBonus).toBe(0.1);

    // 바람2 + 물2 → 동수 → 무속성, 시너지 0%
    const tieRes = resolveCraftElement(['wind', 'wind', 'water', 'water']);
    expect(tieRes.finalElement).toBe('none');
    expect(tieRes.synergyCount).toBe(0);
    expect(tieRes.synergyBonus).toBe(0);

    // 4개 일치 → +22% (이름에 'x중 공명' 없음)
    const preview = previewEquipmentCraft('greatsword', [
      { category: 'mineral', element: 'fire', grade: 'low' },
      { category: 'mineral', element: 'fire', grade: 'low' },
      { category: 'mineral', element: 'fire', grade: 'low' },
      { category: 'leather', element: 'fire', grade: 'low' },
    ]);
    expect(preview.resolution.synergyBonus).toBe(0.22);
    expect(preview.previewName).toBe('업화의 대검');
    expect(preview.stats.pAtk).toBeCloseTo(7.5 * 1.22);
  });

  it('동일 시드(Deterministic Seed) 전투 결과 100% 재현성', () => {
    const boss = BOSSES[0];
    const roster = createInitialRoster();
    const run1 = runCombatSimulation({
      boss,
      partyConfigs: roster,
      equipments: [],
      craftedSkills: [],
      seed: 202601,
    });
    const run2 = runCombatSimulation({
      boss,
      partyConfigs: roster,
      equipments: [],
      craftedSkills: [],
      seed: 202601,
    });
    expect(run1.durationSec).toBe(run2.durationSec);
    expect(run1.victory).toBe(run2.victory);
    expect(run1.events.length).toBe(run2.events.length);
  });

  it('블랙박스 자동 진단기 — 브론 방벽 우선순위 결함 탐지', () => {
    const boss = BOSSES[0];
    const roster = createInitialRoster();
    const res = runCombatSimulation({
      boss,
      partyConfigs: roster,
      equipments: [],
      craftedSkills: [],
      seed: 202601,
    });
    expect(res.diagnoses.some((d) => d.title.includes('방어막 스크립트'))).toBe(true);
  });

  it('전술 설계도 코드(AS1-...) 인코딩 및 디코딩 왕복 검증 (ownerId·baseRevision 포함)', () => {
    const roster = createInitialRoster();
    const code = encodeBlueprint({
      version: 1,
      ownerId: 'ACC-TEST01',
      baseRevision: 5,
      label: '테스트 전술',
      bossId: 'ignis',
      seed: 777777,
      activePartyIds: roster.map((c) => c.id),
      roster,
      equipments: [],
      craftedSkills: [],
    });
    expect(code.startsWith('AS1-')).toBe(true);
    const decoded = decodeBlueprint(code);
    expect(decoded?.ownerId).toBe('ACC-TEST01');
    expect(decoded?.baseRevision).toBe(5);
    expect(decoded?.seed).toBe(777777);
    expect(decoded?.roster.length).toBe(4);
  });

  it('공격(무기)·방어(방어구) 속성 이원화 및 일치 시너지 +10% 검증', () => {
    const roster = createInitialRoster();
    const bron = roster[0];
    expect(bron.baseElement).toBe('none'); // 초기 무속성

    bron.equipment.weapon = 'eq_w';
    bron.equipment.armor = 'eq_a';

    const diffRes = computeCharacterStats(bron, [
      { id: 'eq_w', name: '업화의 대검', recipeId: 'greatsword', slot: 'weapon', element: 'fire', synergyCount: 4, synergyBonus: 0.22, isMasterwork: false, stats: { pAtk: 10 }, ingredients: [] },
      { id: 'eq_a', name: '대지의 갑옷', recipeId: 'plate_armor', slot: 'armor', element: 'earth', synergyCount: 4, synergyBonus: 0.22, isMasterwork: false, stats: { def: 5 }, ingredients: [] },
    ]);
    expect(diffRes.attackElement).toBe('fire');
    expect(diffRes.defenseElement).toBe('earth');
    expect(diffRes.elementSyncBonus).toBe(0);

    const sameRes = computeCharacterStats(bron, [
      { id: 'eq_w', name: '업화의 대검', recipeId: 'greatsword', slot: 'weapon', element: 'fire', synergyCount: 4, synergyBonus: 0.22, isMasterwork: false, stats: { pAtk: 10 }, ingredients: [] },
      { id: 'eq_a', name: '업화의 갑옷', recipeId: 'plate_armor', slot: 'armor', element: 'fire', synergyCount: 4, synergyBonus: 0.22, isMasterwork: false, stats: { def: 5 }, ingredients: [] },
    ]);
    expect(sameRes.elementSyncBonus).toBe(0.1);
    expect(sameRes.stats.pAtk).toBeGreaterThan(diffRes.stats.pAtk);
  });

  it('스킬 구슬 크래프팅 — 광역 마력재 미투입 시 단일, 투입 시 광역 및 상세 설명 반환', () => {
    const single = previewSkillOrbCraft(
      { element: 'wind', grade: 'low', manaTag: 'cleanse' },
      null,
      { category: 'wood', element: 'wind', grade: 'low' }
    );
    expect(single.scope).toBe('single');
    expect(single.detailDescription).toContain('침묵');

    const aoe = previewSkillOrbCraft(
      { element: 'wind', grade: 'low', manaTag: 'cleanse' },
      { element: 'wind', grade: 'low' },
      { category: 'wood', element: 'wind', grade: 'low' }
    );
    expect(aoe.scope).toBe('aoe');
    expect(aoe.resolution.synergyBonus).toBe(0.17);
  });

  it('1단계 스탯 점감 곡선 — 스킬 가속(H/(H+100)) 및 치명타 레이팅(85% 점근) 검증', () => {
    expect(hasteToCdr(0)).toBe(0);
    expect(hasteToCdr(100)).toBeCloseTo(0.5);
    expect(hasteToCdr(200)).toBeCloseTo(2 / 3);
    // 한계효율 점감 확인: 0→50 증가폭 > 50→100 증가폭
    expect(hasteToCdr(50) - hasteToCdr(0)).toBeGreaterThan(hasteToCdr(100) - hasteToCdr(50));

    expect(critRatingToRate(0)).toBeCloseTo(0.05);
    expect(critRatingToRate(120)).toBeCloseTo(0.45);
    expect(critRatingToRate(10000)).toBeLessThan(0.85);
    expect(critRatingToRate(60) - critRatingToRate(0)).toBeGreaterThan(
      critRatingToRate(120) - critRatingToRate(60)
    );
  });

  it('4~5단계 신규 기믹 — 어그로 감소 스킬(은신의 베일) 및 고난이도 보스(네메시스/아키텍트) 시뮬레이션', () => {
    const nemesis = BOSSES.find((b) => b.id === 'nemesis')!;
    const architect = BOSSES.find((b) => b.id === 'architect')!;
    expect(nemesis).toBeDefined();
    expect(architect).toBeDefined();

    const roster = createInitialRoster();
    roster[2].equippedSkillIds = ['shadow_step', 'power_strike', 'arcane_nova'];
    roster[2].script = [
      { id: 'k_de', condition: { type: 'self_is_top_aggro' }, skillId: 'shadow_step' },
      { id: 'k_atk', condition: { type: 'always' }, skillId: 'power_strike' },
    ];

    const res = runCombatSimulation({
      boss: nemesis,
      partyConfigs: roster,
      equipments: [],
      craftedSkills: [],
      seed: 123456,
    });
    expect(res.events.some((e) => e.message.includes('위협수치 75% 급감'))).toBe(true);
    expect(res.victory).toBe(false); // Lv.1 노장비 파티로는 T6 네메시스 격파 불가 확인
  });

  it('시즌 1 드랍 규칙 — Lv.1~9 육성 보스는 1단계(low) 재료만 100% 드랍', () => {
    const levelingBosses = BOSSES.filter((b) => b.stageGroup === 'leveling');
    expect(levelingBosses.length).toBe(4);
    const rng = new SeededRNG(20261212);
    for (const boss of levelingBosses) {
      for (let i = 0; i < 25; i++) {
        const drops = generateBossRewards(boss, rng, 1);
        expect(drops.every((d) => d.grade === 'low')).toBe(true);
      }
    }
  });

  it('시즌 1 경험치 서적 — Lv.1 부캐를 만렙(Lv.10)까지 정상 육성 및 초과 방지', () => {
    const char = createInitialRoster()[0];
    expect(char.level).toBe(1);
    for (let i = 0; i < 12; i++) {
      grantXpToCharacter(char, XP_BOOK_VALUE);
    }
    expect(char.level).toBe(MAX_LEVEL);
    expect(grantXpToCharacter(char, XP_BOOK_VALUE)).toBe(false);
  });

  it('정적 보스 감사기(auditBoss) — 아키텍트 기준 NaN 없이 정상 지표 산출', () => {
    const architect = BOSSES.find((b) => b.id === 'architect')!;
    const { party, equipments } = buildBenchmarkParty(10, 'epic', 'fire');
    const report = auditBoss(architect, party, equipments);
    expect(Number.isFinite(report.oneShotRatio)).toBe(true);
    expect(Number.isFinite(report.sustainRatio)).toBe(true);
    expect(report.tankMaxHp).toBeGreaterThan(0);
    expect(report.partyEhps).toBeGreaterThan(0);
  });
});
