// ─────────────────────────────────────────────────────────────
// 4대 원소 상성 규칙 (불 → 바람 → 땅 → 물 → 불)
// ─────────────────────────────────────────────────────────────

import type { ElementType } from './types';

export const ELEMENT_LABELS: Record<ElementType, string> = {
  fire: '불',
  wind: '바람',
  earth: '땅',
  water: '물',
  none: '무속성',
};

export const ELEMENT_COLORS: Record<ElementType, string> = {
  fire: '#ff5a36',
  wind: '#38d9a9',
  earth: '#d9a05b',
  water: '#4dabf7',
  none: '#94a3b8',
};

export const ELEMENT_ICONS: Record<ElementType, string> = {
  fire: '🔥',
  wind: '🌪️',
  earth: '⛰️',
  water: '💧',
  none: '✦',
};

/** 공격자가 방어자에게 우세(+30%)인 관계 맵 */
const ADVANTAGE_MAP: Partial<Record<ElementType, ElementType>> = {
  fire: 'wind',
  wind: 'earth',
  earth: 'water',
  water: 'fire',
};

/** 크래프팅 상쇄 관계 (불↔땅, 물↔바람) */
export const OPPOSITE_ELEMENT: Partial<Record<ElementType, ElementType>> = {
  fire: 'earth',
  earth: 'fire',
  water: 'wind',
  wind: 'water',
};

export function getElementRelation(
  attacker: ElementType,
  defender: ElementType
): 'advantage' | 'disadvantage' | 'neutral' {
  if (attacker === 'none' || defender === 'none' || attacker === defender) {
    return 'neutral';
  }
  if (ADVANTAGE_MAP[attacker] === defender) return 'advantage';
  if (ADVANTAGE_MAP[defender] === attacker) return 'disadvantage';
  return 'neutral';
}

/** 공격자 기준 가하는 피해 배율 */
export function getElementDamageMultiplier(
  attacker: ElementType,
  defender: ElementType,
  elementAmp = 0
): { mult: number; relation: 'advantage' | 'disadvantage' | 'neutral' } {
  const relation = getElementRelation(attacker, defender);
  if (relation === 'advantage') {
    return { mult: 1.3 + elementAmp, relation };
  }
  if (relation === 'disadvantage') {
    return { mult: Math.max(0.4, 0.7 + elementAmp * 0.5), relation };
  }
  return { mult: 1.0 + (attacker !== 'none' ? elementAmp * 0.5 : 0), relation };
}

/** 방어자 기준 받는 피해 배율 */
export function getElementIncomingMultiplier(
  defender: ElementType,
  attacker: ElementType
): number {
  const relation = getElementRelation(defender, attacker);
  if (relation === 'advantage') return 0.7;    // 상성 유리 시 받는 피해 -30%
  if (relation === 'disadvantage') return 1.3; // 상성 불리 시 받는 피해 +30%
  return 1.0;
}

/** 상성 불리(역상성) 속성 반환 — 챌린지 검증용 */
export function getWeakElementAgainst(bossElement: ElementType): ElementType | null {
  return ADVANTAGE_MAP[bossElement] ?? null;
}
