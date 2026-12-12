// ─────────────────────────────────────────────────────────────
// 세이브 상태 관리 (localStorage + JSON 내보내기/불러오기)
// ─────────────────────────────────────────────────────────────

import { createInitialMaterials, createInitialRoster } from './data/gameData';
import type { SaveState } from './types';

const STORAGE_KEY = 'astral_script_raid_forge_v1';

function generateAccountId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'ACC-';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function createInitialSaveState(): SaveState {
  const roster = createInitialRoster();
  return {
    schemaVersion: 3,
    accountId: generateAccountId(),
    stateRevision: 1,
    ftueCompleted: false,
    ftueStep: 0,
    roster,
    activePartyIds: roster.map((c) => c.id),
    materials: createInitialMaterials(),
    statResetStones: 1,
    xpBooks: 0,
    endgameFtueSeen: false,
    equipments: [],
    craftedSkills: [],
    skillPresets: [],
    equipmentPresets: [],
    bestiary: {},
    selectedBossId: 'ignis',
    fixedSeed: null,
    recentRaids: [],
    soundEnabled: true,
  };
}

export function loadSaveState(): SaveState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSaveState();
    const parsed = JSON.parse(raw) as SaveState;
    if (!parsed || !Array.isArray(parsed.roster)) {
      return createInitialSaveState();
    }
    // 구버전 'range' 재료가 있으면 광역 마력재(aoe_mod)로 안전 마이그레이션
    const migratedMaterials = (parsed.materials ?? [])
      .map((m) => {
        const legacy = m as unknown as { category: string; rangeScope?: string; element: string; grade: string; count: number };
        if (legacy.category === 'range') {
          if (legacy.rangeScope === 'aoe') {
            return {
              category: 'mana' as const,
              element: 'water' as const,
              grade: 'low' as const,
              manaTag: 'aoe_mod' as const,
              count: legacy.count,
            };
          }
          return null;
        }
        return m;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // 구버전 세이브 로스터의 atk → pAtk/mAtk 자동 마이그레이션 및 baseElement 무속성 보정
    const migratedRoster = parsed.roster.map((c) => {
      const legacyPts = c.allocatedPoints as unknown as Record<string, number>;
      const hasNew = typeof legacyPts.pAtk === 'number' && typeof legacyPts.mAtk === 'number';
      const oldAtk = legacyPts.atk ?? 0;
      const isMage = c.id === 'iris' || c.id === 'sera';
      return {
        ...c,
        baseElement: 'none' as const,
        allocatedPoints: hasNew
          ? c.allocatedPoints
          : {
              hp: legacyPts.hp ?? 0,
              pAtk: isMage ? 0 : oldAtk,
              mAtk: isMage ? oldAtk : 0,
              def: legacyPts.def ?? 0,
              crit: legacyPts.crit ?? 0,
              cdr: legacyPts.cdr ?? 0,
            },
      };
    });

    // 구버전 제작 장비의 atk → pAtk/mAtk 자동 마이그레이션
    const migratedEquips = (parsed.equipments ?? []).map((eq) => {
      const st = eq.stats as unknown as Record<string, number>;
      if (typeof st.atk === 'number') {
        const next = { ...st };
        if (eq.recipeId === 'staff' || eq.recipeId === 'phantom_orb' || eq.recipeId === 'mage_robe') {
          next.mAtk = (next.mAtk ?? 0) + st.atk;
        } else {
          next.pAtk = (next.pAtk ?? 0) + st.atk;
        }
        delete next.atk;
        return { ...eq, stats: next };
      }
      return eq;
    });

    // 구버전 제작 스킬 구슬의 damageType 보정
    const migratedSkills = (parsed.craftedSkills ?? []).map((sk) => ({
      ...sk,
      damageType:
        sk.damageType ??
        (sk.tag === 'taunt' || sk.tag === 'deaggro' ? ('physical' as const) : ('magical' as const)),
    }));

    return {
      ...createInitialSaveState(),
      ...parsed,
      roster: migratedRoster,
      equipments: migratedEquips,
      craftedSkills: migratedSkills,
      accountId: parsed.accountId || generateAccountId(),
      stateRevision: typeof parsed.stateRevision === 'number' ? parsed.stateRevision : 1,
      statResetStones: typeof parsed.statResetStones === 'number' ? parsed.statResetStones : 1,
      xpBooks: typeof parsed.xpBooks === 'number' ? parsed.xpBooks : 0,
      endgameFtueSeen: Boolean(parsed.endgameFtueSeen),
      materials: migratedMaterials,
      skillPresets: Array.isArray(parsed.skillPresets) ? parsed.skillPresets : [],
      equipmentPresets: Array.isArray(parsed.equipmentPresets) ? parsed.equipmentPresets : [],
      recentRaids: Array.isArray(parsed.recentRaids) ? parsed.recentRaids : [],
    };
  } catch {
    return createInitialSaveState();
  }
}

export function persistSaveState(state: SaveState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 저장 공간 부족 등 예외 무시
  }
}

export function resetSaveState(): SaveState {
  const fresh = createInitialSaveState();
  persistSaveState(fresh);
  return fresh;
}
