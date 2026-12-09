// ─────────────────────────────────────────────────────────────
// 원소 상쇄 · 다수결 · 동조 시너지 · 명작(Masterwork) 크래프팅 엔진
// ─────────────────────────────────────────────────────────────

import { ELEMENT_LABELS, OPPOSITE_ELEMENT } from './elements';
import {
  EQUIPMENT_RECIPES,
  GRADE_MULT,
  MATERIAL_STAT_CONTRIB,
  SKILL_TAG_DESCRIPTIONS,
  SKILL_TAG_LABELS,
} from './data/gameData';
import { SeededRNG } from './rng';
import type {
  CraftedEquipment,
  ElementType,
  ManaTag,
  MaterialCategory,
  MaterialGrade,
  MaterialItem,
  SkillDef,
  SkillScope,
  SkillTag,
  StatBlock,
} from './types';

export interface ElementResolution {
  finalElement: ElementType;
  cancelledPairs: Array<[ElementType, ElementType]>;
  remainingCounts: Record<ElementType, number>;
  synergyCount: number;
  synergyBonus: number; // 0, 0.1, 0.2, 0.35
}

/** 6.1 원소 상쇄(불↔땅, 물↔바람 1:1 제거) + 다수결 + 동조 시너지 계산 */
export function resolveCraftElement(elements: ElementType[]): ElementResolution {
  const counts: Record<ElementType, number> = {
    fire: 0,
    wind: 0,
    earth: 0,
    water: 0,
    none: 0,
  };
  for (const el of elements) counts[el]++;

  const cancelledPairs: Array<[ElementType, ElementType]> = [];

  // 불 ↔ 땅 상쇄
  const fireEarth = Math.min(counts.fire, counts.earth);
  for (let i = 0; i < fireEarth; i++) cancelledPairs.push(['fire', 'earth']);
  counts.fire -= fireEarth;
  counts.earth -= fireEarth;

  // 물 ↔ 바람 상쇄
  const waterWind = Math.min(counts.water, counts.wind);
  for (let i = 0; i < waterWind; i++) cancelledPairs.push(['water', 'wind']);
  counts.water -= waterWind;
  counts.wind -= waterWind;

  // 다수결 판정 (무속성 제외)
  const elementalCandidates: ElementType[] = ['fire', 'wind', 'earth', 'water'];
  let bestEl: ElementType = 'none';
  let bestCount = 0;
  let tie = false;

  for (const el of elementalCandidates) {
    if (counts[el] > bestCount) {
      bestCount = counts[el];
      bestEl = el;
      tie = false;
    } else if (counts[el] === bestCount && bestCount > 0) {
      tie = true;
    }
  }

  const finalElement: ElementType = tie || bestCount === 0 ? 'none' : bestEl;

  // 동조 시너지: 최종 속성과 일치하는 "원본 재료" 개수
  const synergyCount =
    finalElement === 'none'
      ? 0
      : elements.filter((e) => e === finalElement).length;

  let synergyBonus = 0;
  if (synergyCount >= 4) synergyBonus = 0.35;
  else if (synergyCount === 3) synergyBonus = 0.2;
  else if (synergyCount === 2) synergyBonus = 0.1;

  return {
    finalElement,
    cancelledPairs,
    remainingCounts: counts,
    synergyCount,
    synergyBonus,
  };
}

const ELEMENT_PREFIX: Record<ElementType, string> = {
  fire: '업화의',
  wind: '열풍의',
  earth: '대지의',
  water: '심해의',
  none: '기공의',
};

export function previewEquipmentCraft(
  recipeId: string,
  ingredients: Array<{ category: MaterialCategory; element: ElementType; grade: MaterialGrade }>
): {
  resolution: ElementResolution;
  stats: Partial<StatBlock>;
  previewName: string;
} {
  const recipe = EQUIPMENT_RECIPES.find((r) => r.id === recipeId)!;
  const resolution = resolveCraftElement(ingredients.map((i) => i.element));
  const synergyMult = 1 + resolution.synergyBonus;

  const raw: Partial<StatBlock> = {};
  for (const ing of ingredients) {
    const contrib = MATERIAL_STAT_CONTRIB[ing.category];
    const mult = GRADE_MULT[ing.grade];
    for (const [k, v] of Object.entries(contrib)) {
      const key = k as keyof StatBlock;
      raw[key] = (raw[key] ?? 0) + (v as number) * mult;
    }
  }

  const stats: Partial<StatBlock> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = k as keyof StatBlock;
    stats[key] = Number(((v as number) * synergyMult).toFixed(3));
  }

  const synLabel = resolution.synergyCount >= 2 ? `${resolution.synergyCount}중 공명 ` : '';
  const previewName = `${synLabel}${ELEMENT_PREFIX[resolution.finalElement]} ${recipe.name}`;
  return { resolution, stats, previewName };
}

/** 실제 장비 제작 (100% 완전 결정론 — 동일 재료 조합 시 항상 동일 스탯) */
export function craftEquipment(
  recipeId: string,
  ingredients: Array<{ category: MaterialCategory; element: ElementType; grade: MaterialGrade }>,
  rng: SeededRNG
): CraftedEquipment {
  const recipe = EQUIPMENT_RECIPES.find((r) => r.id === recipeId)!;
  const { resolution, stats, previewName } = previewEquipmentCraft(recipeId, ingredients);

  return {
    id: `eq_${Date.now()}_${rng.int(100, 999)}`,
    name: previewName,
    recipeId,
    slot: recipe.slot,
    element: resolution.finalElement,
    synergyCount: resolution.synergyCount,
    synergyBonus: resolution.synergyBonus,
    isMasterwork: false,
    stats: { ...stats },
    ingredients: [...ingredients],
  };
}

export interface SkillOrbPreview {
  resolution: ElementResolution;
  name: string;
  tag: SkillTag;
  roleTitle: string;
  detailDescription: string;
  scope: SkillScope;
  power: number;
  cooldown: number;
  critBonus: number;
  aggroMult: number;
  freeSlotEffectLabel: string;
}

/** 스킬 구슬 미리보기: 마력재 1 (필수) + 광역 마력재 (선택, 비우면 단일) + 자유재 1 (필수) */
export function previewSkillOrbCraft(
  mana: { element: ElementType; grade: MaterialGrade; manaTag: SkillTag },
  aoeMod: { element: ElementType; grade: MaterialGrade } | null,
  freeSlot: { category: MaterialCategory; element: ElementType; grade: MaterialGrade }
): SkillOrbPreview {
  const scope: SkillScope = aoeMod ? 'aoe' : 'single';
  const elements: ElementType[] = aoeMod
    ? [mana.element, aoeMod.element, freeSlot.element]
    : [mana.element, freeSlot.element];
  const resolution = resolveCraftElement(elements);
  const totalMult = 1 + resolution.synergyBonus;
  const gradeBoost =
    1 +
    (GRADE_MULT[mana.grade] - 1) * 0.12 +
    (GRADE_MULT[freeSlot.grade] - 1) * 0.08 +
    (aoeMod ? (GRADE_MULT[aoeMod.grade] - 1) * 0.05 : 0);

  let basePower =
    mana.manaTag === 'shield'
      ? 3.0
      : mana.manaTag === 'heal'
        ? 2.5
        : mana.manaTag === 'damage'
          ? 2.1
          : 1.3;
  let baseCd =
    mana.manaTag === 'shield'
      ? 8.0
      : mana.manaTag === 'heal'
        ? 5.5
        : mana.manaTag === 'damage'
          ? 4.5
          : 7.0;
  let critBonus = 0.05;
  let aggroMult = mana.manaTag === 'taunt' ? 4.5 : 1.1;

  if (scope === 'aoe') {
    basePower *= 0.7;
    baseCd *= 1.25;
  }

  let freeSlotEffectLabel = '기본 위력 +10%';
  if (freeSlot.category === 'mineral' || freeSlot.category === 'beast') {
    basePower *= 1.2;
    aggroMult *= 1.15;
    freeSlotEffectLabel = '위력 +20% · 위협수치 +15%';
  } else if (freeSlot.category === 'wood' || freeSlot.category === 'leather') {
    baseCd *= 0.82;
    freeSlotEffectLabel = '재사용 대기시간(쿨타임) -18%';
  } else if (freeSlot.category === 'gem') {
    critBonus += 0.14;
    freeSlotEffectLabel = '스킬 치명타 확률 +14%p';
  } else {
    basePower *= 1.1;
  }

  const finalPower = Number((basePower * gradeBoost * totalMult).toFixed(2));
  const finalCd = Number(Math.max(2.2, baseCd / (1 + resolution.synergyBonus * 0.5)).toFixed(1));
  const scopeLabel = scope === 'aoe' ? '광역' : '단일';
  const tagName = SKILL_TAG_LABELS[mana.manaTag].replace('#', '');
  const descObj = SKILL_TAG_DESCRIPTIONS[mana.manaTag];

  return {
    resolution,
    name: `${ELEMENT_PREFIX[resolution.finalElement]} ${scopeLabel} ${tagName} 구슬`,
    tag: mana.manaTag,
    roleTitle: descObj.role,
    detailDescription: scope === 'aoe' ? descObj.aoeDesc : descObj.singleDesc,
    scope,
    power: finalPower,
    cooldown: finalCd,
    critBonus: Number((critBonus * totalMult).toFixed(3)),
    aggroMult: Number(aggroMult.toFixed(2)),
    freeSlotEffectLabel,
  };
}

/** 스킬 구슬 제작 (100% 완전 결정론): 마력재 1 (필수) + 광역 마력재 (선택) + 자유재 1 (필수) */
export function craftSkillOrb(
  mana: { element: ElementType; grade: MaterialGrade; manaTag: SkillTag },
  aoeMod: { element: ElementType; grade: MaterialGrade } | null,
  freeSlot: { category: MaterialCategory; element: ElementType; grade: MaterialGrade },
  rng: SeededRNG
): SkillDef {
  const preview = previewSkillOrbCraft(mana, aoeMod, freeSlot);

  const ingredients: NonNullable<SkillDef['ingredients']> = [
    { category: 'mana', element: mana.element, grade: mana.grade, manaTag: mana.manaTag },
    { category: freeSlot.category, element: freeSlot.element, grade: freeSlot.grade },
  ];
  if (aoeMod) {
    ingredients.push({ category: 'mana', element: aoeMod.element, grade: aoeMod.grade, manaTag: 'aoe_mod' });
  }

  return {
    id: `orb_${Date.now()}_${rng.int(100, 999)}`,
    name: preview.name,
    tag: preview.tag,
    scope: preview.scope,
    element: preview.resolution.finalElement,
    cooldown: preview.cooldown,
    power: preview.power,
    critBonus: preview.critBonus,
    aggroMult: preview.aggroMult,
    isCrafted: true,
    isMasterwork: false,
    synergyBonus: preview.resolution.synergyBonus,
    ingredients,
  };
}

/** 해체: 투입 재료별 50% 확률로 회수 */
export function dismantleIngredients(
  ingredients: Array<{
    category: MaterialCategory;
    element: ElementType;
    grade: MaterialGrade;
    manaTag?: ManaTag;
  }>,
  rng: SeededRNG
): MaterialItem[] {
  const recovered: MaterialItem[] = [];
  for (const ing of ingredients) {
    if (rng.chance(0.5)) {
      recovered.push({
        category: ing.category,
        element: ing.element,
        grade: ing.grade,
        manaTag: ing.manaTag,
        count: 1,
      });
    }
  }
  return recovered;
}

export function describeOppositeHint(el: ElementType): string {
  const opp = OPPOSITE_ELEMENT[el];
  if (!opp) return '상쇄 없음';
  return `${ELEMENT_LABELS[opp]} 속성과 상쇄`;
}
