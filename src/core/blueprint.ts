// ─────────────────────────────────────────────────────────────
// 전술 설계도 코드 공유 (AS1-...) 인코딩 / 디코딩
// 방송 시청자가 자신의 파티 편성·장비·스크립트를 1줄 코드로 공유 가능
// ─────────────────────────────────────────────────────────────

import type { CharacterConfig, CraftedEquipment, SkillDef } from './types';

export interface TacticalBlueprint {
  version: 1;
  ownerId: string;
  baseRevision: number;
  label: string;
  bossId: string;
  seed: number | null;
  activePartyIds: string[];
  roster: CharacterConfig[];
  equipments: CraftedEquipment[];
  craftedSkills: SkillDef[];
}

const PREFIX = 'AS1-';

export function encodeBlueprint(bp: TacticalBlueprint): string {
  const json = JSON.stringify(bp);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return PREFIX + btoa(binary);
}

export function decodeBlueprint(code: string): TacticalBlueprint | null {
  try {
    const trimmed = code.trim();
    if (!trimmed.startsWith(PREFIX)) return null;
    const base64 = trimmed.slice(PREFIX.length);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as TacticalBlueprint;
    if (parsed.version !== 1 || !Array.isArray(parsed.roster) || !Array.isArray(parsed.activePartyIds)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
