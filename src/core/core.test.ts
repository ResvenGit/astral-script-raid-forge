import { describe, expect, it } from 'vitest';
import { decodeBlueprint, encodeBlueprint } from './blueprint';
import { runCombatSimulation } from './combatEngine';
import { previewEquipmentCraft, previewSkillOrbCraft, resolveCraftElement } from './crafting';
import { BOSSES, createInitialRoster } from './data/gameData';
import { getElementDamageMultiplier } from './elements';
import { computeCharacterStats, critRatingToRate, hasteToCdr } from './stats';

describe('아스트라 기공단 코어 엔진 검증', () => {
  it('4대 원소 상성 (불→바람→땅→물→불) 배율 확인', () => {
    expect(getElementDamageMultiplier('water', 'fire').relation).toBe('advantage');
    expect(getElementDamageMultiplier('water', 'fire').mult).toBeCloseTo(1.3);
    expect(getElementDamageMultiplier('wind', 'fire').relation).toBe('disadvantage');
    expect(getElementDamageMultiplier('wind', 'fire').mult).toBeCloseTo(0.7);
  });

  it('크래프팅 상쇄(불↔땅, 물↔바람) 및 4중 동조(+35%) 계산', () => {
    const cancelled = resolveCraftElement(['fire', 'earth', 'water', 'wind']);
    expect(cancelled.finalElement).toBe('none');
    expect(cancelled.cancelledPairs.length).toBe(2);

    const fourSync = resolveCraftElement(['fire', 'fire', 'fire', 'fire']);
    expect(fourSync.finalElement).toBe('fire');
    expect(fourSync.synergyBonus).toBe(0.35);

    const preview = previewEquipmentCraft('greatsword', [
      { category: 'mineral', element: 'fire', grade: 'low' },
      { category: 'mineral', element: 'fire', grade: 'low' },
      { category: 'mineral', element: 'fire', grade: 'low' },
      { category: 'leather', element: 'fire', grade: 'low' },
    ]);
    expect(preview.stats.atk).toBeCloseTo(6 * 1.35);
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

  it('전투 속성 결정 — 장착한 무기 속성 기준 (방어구/장신구 속성과 무관)', () => {
    const roster = createInitialRoster();
    const bron = roster[0]; // 기본 속성: water
    bron.equipment.weapon = 'eq_w';
    bron.equipment.armor = 'eq_a';
    bron.equipment.accessory = 'eq_acc';

    const { effectiveElement } = computeCharacterStats(bron, [
      { id: 'eq_w', name: '업화의 대검', recipeId: 'greatsword', slot: 'weapon', element: 'fire', synergyCount: 4, synergyBonus: 0.35, isMasterwork: false, stats: { atk: 10 }, ingredients: [] },
      { id: 'eq_a', name: '대지의 갑옷', recipeId: 'plate_armor', slot: 'armor', element: 'earth', synergyCount: 4, synergyBonus: 0.35, isMasterwork: false, stats: { def: 5 }, ingredients: [] },
      { id: 'eq_acc', name: '심해의 부적', recipeId: 'guardian_charm', slot: 'accessory', element: 'water', synergyCount: 3, synergyBonus: 0.2, isMasterwork: false, stats: { hp: 20 }, ingredients: [] },
    ]);
    expect(effectiveElement).toBe('fire');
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
    expect(aoe.resolution.synergyBonus).toBe(0.2);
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
});
