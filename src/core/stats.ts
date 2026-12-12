// ─────────────────────────────────────────────────────────────
// 캐릭터 스탯 집계 · 속성 재계산 · 레벨업 · 승리 보상 생성
// ─────────────────────────────────────────────────────────────

import {
  BASE_SKILLS,
  BASE_STATS,
  CRIT_RATING_K,
  HASTE_K,
  MAX_LEVEL,
  POINT_VALUES,
} from './data/gameData';
import { SeededRNG } from './rng';
import type {
  BossDef,
  CharacterConfig,
  CraftedEquipment,
  ElementType,
  ManaTag,
  MaterialCategory,
  MaterialGrade,
  MaterialItem,
  SkillDef,
  StatBlock,
} from './types';

export function xpNeededForLevel(level: number): number {
  return 100 + (level - 1) * 90;
}

export function totalPointsForLevel(level: number): number {
  return 15 + (level - 1) * 5;
}

/** 치명타 레이팅 → 치명타 확률 (기본 5% + 최대 80% 점근) */
export function critRatingToRate(rating: number): number {
  const r = Math.max(0, rating);
  return 0.05 + 0.8 * (r / (r + CRIT_RATING_K));
}

/** 스킬 가속 → 쿨타임 감소율 (H / (H + 100), 행동 빈도는 1 + H/100으로 선형 증가) */
export function hasteToCdr(haste: number): number {
  const h = Math.max(0, haste);
  return h / (h + HASTE_K);
}

export function computeCharacterStats(
  char: CharacterConfig,
  equipments: CraftedEquipment[]
): { stats: StatBlock; effectiveElement: ElementType } {
  const stats: StatBlock = { ...BASE_STATS };

  // 1. 스탯 포인트 반영 (체력/공격/방어 선형, 치명/쿨감은 레이팅·가속으로 누적)
  stats.hp += char.allocatedPoints.hp * POINT_VALUES.hp;
  stats.atk += char.allocatedPoints.atk * POINT_VALUES.atk;
  stats.def += char.allocatedPoints.def * POINT_VALUES.def;
  let totalCritRating = char.allocatedPoints.crit * POINT_VALUES.critRating;
  let totalHaste = char.allocatedPoints.cdr * POINT_VALUES.haste;

  // 2. 장착 장비 스탯 합산 (장비의 critRate/cdr도 레이팅·가속으로 환산해 점감 공식 일관 적용)
  for (const eqId of [char.equipment.weapon, char.equipment.armor, char.equipment.accessory]) {
    if (!eqId) continue;
    const item = equipments.find((e) => e.id === eqId);
    if (!item) continue;
    for (const [k, v] of Object.entries(item.stats)) {
      const val = v as number;
      if (k === 'critRate') {
        totalCritRating += val * 200; // 장비 치명타 +10%(0.10) = 레이팅 +20
      } else if (k === 'cdr') {
        totalHaste += val * 150; // 장비 쿨감 +10%(0.10) = 가속 +15
      } else if (k === 'critRating') {
        totalCritRating += val;
      } else if (k === 'haste') {
        totalHaste += val;
      } else {
        const key = k as keyof StatBlock;
        stats[key] += val;
      }
    }
  }

  // 3. 점감 공식 적용 및 반올림
  stats.hp = Math.round(stats.hp);
  stats.atk = Number(stats.atk.toFixed(1));
  stats.def = Number(stats.def.toFixed(1));
  stats.critRating = Math.round(totalCritRating);
  stats.haste = Math.round(totalHaste);
  stats.critRate = Number(critRatingToRate(totalCritRating).toFixed(4));
  stats.cdr = Number(hasteToCdr(totalHaste).toFixed(4));

  // 4. 전투 속성 결정: 장착한 무기 속성 기준 (무기 미장착 또는 무속성 무기이면 캐릭터 기본 속성 유지)
  let effectiveElement: ElementType = char.baseElement;
  if (char.equipment.weapon) {
    const weapon = equipments.find((e) => e.id === char.equipment.weapon);
    if (weapon && weapon.element !== 'none') {
      effectiveElement = weapon.element;
    }
  }

  return { stats, effectiveElement };
}

export function resolveSkill(skillId: string, craftedSkills: SkillDef[]): SkillDef {
  if (BASE_SKILLS[skillId]) return BASE_SKILLS[skillId];
  const found = craftedSkills.find((s) => s.id === skillId);
  return found ?? BASE_SKILLS.basic_attack;
}

/** XP 지급 및 레벨업 처리 (미배분 포인트 누적) */
export function grantXpToCharacter(char: CharacterConfig, xpGain: number): boolean {
  if (char.level >= MAX_LEVEL) return false;
  char.xp += xpGain;
  let leveledUp = false;
  while (char.level < MAX_LEVEL && char.xp >= xpNeededForLevel(char.level)) {
    char.xp -= xpNeededForLevel(char.level);
    char.level += 1;
    char.pendingPoints += 5;
    leveledUp = true;
  }
  return leveledUp;
}

const ALL_CATEGORIES: MaterialCategory[] = [
  'mineral',
  'gem',
  'wood',
  'leather',
  'beast',
  'mana',
];
const ALL_ELEMENTS: ElementType[] = ['fire', 'wind', 'earth', 'water'];
const MANA_TAGS: ManaTag[] = ['damage', 'shield', 'heal', 'cleanse', 'taunt', 'deaggro', 'interrupt', 'aoe_mod'];

/** 보스 승리 보상 재료 생성 (티어 및 드랍 바이어스 반영, 에픽 승급 버그 방지) */
export function generateBossRewards(
  boss: BossDef,
  rng: SeededRNG,
  bonusCount = 0
): MaterialItem[] {
  const dropCount = 3 + Math.floor(boss.tier / 2) + bonusCount;
  const drops: MaterialItem[] = [];

  for (let i = 0; i < dropCount; i++) {
    const category = rng.chance(0.55)
      ? rng.pick(boss.dropBias.preferredCategories)
      : rng.pick(ALL_CATEGORIES);

    const element: ElementType =
      rng.chance(0.5) && boss.dropBias.preferredElement !== 'none'
        ? boss.dropBias.preferredElement
        : rng.pick(ALL_ELEMENTS);

    let grade: MaterialGrade = 'low';
    const r = rng.next();
    if (boss.dropBias.epicChance > 0 && r < boss.dropBias.epicChance) {
      grade = 'epic';
    } else if (r < boss.dropBias.epicChance + 0.08 * boss.tier) {
      grade = 'high';
    } else if (r < boss.dropBias.epicChance + 0.22 * boss.tier) {
      grade = 'mid';
    } else {
      grade = 'low';
    }

    const item: MaterialItem = {
      category,
      element,
      grade,
      count: 1,
    };
    if (category === 'mana') item.manaTag = rng.pick(MANA_TAGS);

    drops.push(item);
  }
  return drops;
}

export function mergeMaterials(target: MaterialItem[], additions: MaterialItem[]): void {
  for (const add of additions) {
    const existing = target.find(
      (m) =>
        m.category === add.category &&
        m.element === add.element &&
        m.grade === add.grade &&
        m.manaTag === add.manaTag
    );
    if (existing) {
      existing.count += add.count;
    } else {
      target.push({ ...add });
    }
  }
}
