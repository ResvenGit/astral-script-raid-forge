// ─────────────────────────────────────────────────────────────
// 게임 정적 데이터 (스킬, 장비 15종 레시피, 5티어 보스, 초기 파티)
// ─────────────────────────────────────────────────────────────

import type {
  BossDef,
  BossStageGroup,
  CharacterConfig,
  ConditionType,
  EquipmentSlot,
  ManaTag,
  MaterialCategory,
  MaterialGrade,
  MaterialItem,
  SkillDef,
  SkillTag,
  StatBlock,
} from '../types';

export const MAX_LEVEL = 10;
export const XP_BOOK_VALUE = 450; // 각인 경험치 서적 1권당 경험치 지급량 (Lv.1→10 약 10권)
export const DEF_CONSTANT_K = 30;
export const CRIT_MULTIPLIER = 2.0;
export const BOSS_PROTECTED_BY_ADDS_MULT = 0.4; // 잡몹 생존 시 보스 피해 60% 경감

export const BOSS_STAGE_GROUP_LABELS: Record<BossStageGroup, string> = {
  leveling: '🌱 육성 구간 (Lv.1~9 · 1단계 재료 전용)',
  endgame_special: '📘 Lv.10 특수 보스 (경험치 서적 · 초기화석)',
  endgame_gate: '🚪 Lv.10 단계 관문 문지기 (격파 시 다음 단계 해금)',
  endgame_t2: '🔷 Lv.10 · 2단계 파밍 보스 (4원소)',
  endgame_t3: '🟣 Lv.10 · 3단계 파밍 보스 (4원소)',
  endgame_t4: '🟡 Lv.10 · 4단계 파밍 보스 (4원소)',
  endgame_final: '👑 Lv.10 최종 도전 (4단계 졸업 시험)',
};

export const BOSS_STAGE_GROUP_ORDER: BossStageGroup[] = [
  'leveling',
  'endgame_special',
  'endgame_gate',
  'endgame_t2',
  'endgame_t3',
  'endgame_t4',
  'endgame_final',
];

export const CRIT_RATING_K = 120;
export const HASTE_K = 100;

/** 스탯 포인트당 증가치 (물리/마법 이원화 + 점감 곡선 기반) */
export const POINT_VALUES = {
  hp: 8.0,
  pAtk: 1.3,
  mAtk: 1.3,
  def: 2.5,
  critRating: 10, // 5% + 80% * R/(R+120) 점감
  haste: 7,       // CDR = H/(H+100) 점감
};

export const BASE_STATS: StatBlock = {
  hp: 100,
  pAtk: 10,
  mAtk: 10,
  def: 5,
  critRate: 0.05,
  critRating: 0,
  cdr: 0,
  haste: 0,
  elementAmp: 0,
  healBonus: 0,
  debuffResist: 0,
  reflect: 0,
};

export const GRADE_MULT: Record<MaterialGrade, number> = {
  low: 1,
  mid: 2,
  high: 4,
  epic: 8,
};

export const GRADE_LABELS: Record<MaterialGrade, string> = {
  low: '1단계',
  mid: '2단계',
  high: '3단계',
  epic: '4단계',
};

export const GRADE_COLORS: Record<MaterialGrade, string> = {
  low: '#64748b',
  mid: '#0284c7',
  high: '#7c3aed',
  epic: '#d97706',
};

export const CATEGORY_LABELS: Record<MaterialCategory, string> = {
  mineral: '광물/주괴',
  gem: '석재/보석',
  wood: '목재/식물',
  leather: '가죽/천',
  beast: '동물성 재료',
  mana: '마력재',
};

/** 실제 개별 재료 표시 이름 (1~2단계 기본 재료, 3~4단계 정제 재료 — 추후 확장/교체 용이) */
const MATERIAL_ITEM_NAMES: Record<MaterialCategory, Record<MaterialGrade, string>> = {
  mineral: { low: '광물', mid: '광물', high: '주괴', epic: '주괴' },
  gem: { low: '석재', mid: '석재', high: '보석', epic: '보석' },
  wood: { low: '식물', mid: '식물', high: '목재', epic: '목재' },
  leather: { low: '천', mid: '천', high: '가죽', epic: '가죽' },
  beast: { low: '짐승 뼈', mid: '짐승 뼈', high: '짐승 가시', epic: '짐승 가시' },
  mana: { low: '마력 파편', mid: '마력 파편', high: '마력 정수', epic: '마력 정수' },
};

export function getMaterialDisplayName(category: MaterialCategory, grade: MaterialGrade): string {
  return MATERIAL_ITEM_NAMES[category][grade];
}

/** 등급 정렬 우선순위 (에픽 → 상급 → 중급 → 하급) */
export const GRADE_SORT_ORDER: Record<MaterialGrade, number> = {
  epic: 0,
  high: 1,
  mid: 2,
  low: 3,
};

/** 장비 스탯 블록 한글 포맷팅 (영문 키 제거 및 % 단위 통일) */
const STAT_DISPLAY_META: Record<keyof StatBlock, { label: string; isPercent: boolean }> = {
  hp: { label: '체력', isPercent: false },
  pAtk: { label: '물리공격', isPercent: false },
  mAtk: { label: '마법공격', isPercent: false },
  def: { label: '방어력', isPercent: false },
  critRate: { label: '치명타', isPercent: true },
  critRating: { label: '치명레이팅', isPercent: false },
  cdr: { label: '쿨감', isPercent: true },
  haste: { label: '스킬가속', isPercent: false },
  elementAmp: { label: '속성증폭', isPercent: true },
  healBonus: { label: '치유효율', isPercent: true },
  debuffResist: { label: '상태저항', isPercent: true },
  reflect: { label: '피해반사', isPercent: true },
};

export function formatStatBlockKo(stats: Partial<StatBlock>): string {
  return Object.entries(stats)
    .filter(([, v]) => typeof v === 'number' && v !== 0)
    .map(([k, v]) => {
      const meta = STAT_DISPLAY_META[k as keyof StatBlock];
      if (!meta) return `${k} +${v}`;
      if (meta.isPercent) {
        const pct = Number(((v as number) * 100).toFixed(1));
        return `${meta.label} +${pct}%`;
      }
      return `${meta.label} +${Number((v as number).toFixed(1))}`;
    })
    .join(' · ');
}

export const SKILL_TAG_LABELS: Record<SkillTag, string> = {
  taunt: '#대상제어',
  deaggro: '#위협완화',
  shield: '#피해경감',
  heal: '#복구',
  cleanse: '#상태관리',
  interrupt: '#전술무력화',
  damage: '#화력투사',
};

export const MANA_TAG_LABELS: Record<ManaTag, string> = {
  ...SKILL_TAG_LABELS,
  aoe_mod: '#광역',
};

/** 각 스킬 태그가 전투에서 수행하는 실제 역할 상세 설명 */
export const SKILL_TAG_DESCRIPTIONS: Record<SkillTag, { role: string; singleDesc: string; aoeDesc: string }> = {
  taunt: {
    role: '어그로 확보 · 도발 공격',
    singleDesc: '보스에게 피해를 주고 위협수치(어그로)를 강제로 1위로 끌어와 탱킹을 유지합니다.',
    aoeDesc: '보스와 소환 잡몹 모두를 도발하며 광역 피해를 입히고 위협수치를 1위로 확보합니다.',
  },
  deaggro: {
    role: '어그로 감소 · 위협 회피',
    singleDesc: '시전자 자신의 위협수치(어그로)를 즉시 55% 낮추고 소량의 방어막을 둘러 보스 타겟팅에서 벗어납니다.',
    aoeDesc: '선봉 탱커를 제외한 아군 전체의 위협수치를 40% 낮추어 어그로가 탱커에게 안정적으로 유지되게 돕습니다.',
  },
  shield: {
    role: '방어막 생성 · 버스터 방어',
    singleDesc: '시전자 자신에게 두꺼운 방어막을 씌워 보스의 치명적 단일 강공격(버스터)을 흡수합니다.',
    aoeDesc: '생존한 아군 전원에게 광역 방어막을 전개해 보스의 전체 공격 피해를 경감합니다.',
  },
  heal: {
    role: '체력 회복 · 생존 유지',
    singleDesc: 'HP 비율이 가장 낮은 아군 1명의 체력을 대량으로 회복합니다.',
    aoeDesc: '생존한 아군 전원의 체력을 동시에 회복해 광역 피해 이후 파티를 안정화합니다.',
  },
  cleanse: {
    role: '디버프 정화 (침묵 · 지속피해 해제)',
    singleDesc: '아군에게 걸린 침묵(스킬 마비)과 지속피해(DOT)를 즉시 해제하여 전술 사이클을 복구합니다.',
    aoeDesc: '파티 전원에게 걸린 침묵과 지속피해(DOT)를 한 번에 정화합니다.',
  },
  interrupt: {
    role: '보스 시전 지연 · 전술 차단',
    singleDesc: '보스에게 피해를 주며, 보스가 강공격 전조 중일 때 시전을 3.5초 지연시킵니다.',
    aoeDesc: '적 전체에 피해를 주며 보스의 전조 중인 강공격 시전을 3.5초 지연시킵니다.',
  },
  damage: {
    role: '직접 화력 투사 · 딜링',
    singleDesc: '단일 대상(잡몹 우선, 없으면 보스)에게 높은 배율의 속성 피해를 집중 투사합니다.',
    aoeDesc: '소환된 잡몹 전체와 보스를 동시에 타격합니다. (잡몹 보호막을 뚫고 정리하는 데 필수)',
  },
};

export const CONDITION_LABELS: Record<ConditionType, string> = {
  always: '항상 실행',
  self_hp_below: '자신 HP ≤ %',
  ally_hp_below: '최저 아군 HP ≤ %',
  ally_dead: '쓰러진 아군 존재',
  ally_silenced: '침묵 걸린 아군 존재',
  ally_has_dot: '지속피해(DOT) 아군 존재',
  self_not_top_aggro: '자신이 어그로 1위 아님',
  self_is_top_aggro: '자신이 어그로 1위임',
  boss_charging: '보스 강공격 전조 중',
  adds_alive: '소환 잡몹 존재',
};

/** 1단계 재료 1개당 스탯 기여도 (광물=물리공격, 마력재=마법공격 이원화) */
export const MATERIAL_STAT_CONTRIB: Record<MaterialCategory, Partial<StatBlock>> = {
  mineral: { pAtk: 2.5, def: 1 },
  gem: { critRate: 0.03, elementAmp: 0.03 },
  wood: { cdr: 0.04, healBonus: 0.05 },
  leather: { hp: 10, debuffResist: 0.03 },
  beast: { pAtk: 1.0, critRate: 0.02, reflect: 0.03 },
  mana: { mAtk: 2.5, elementAmp: 0.04 },
};

export interface EquipmentRecipe {
  id: string;
  name: string;
  slot: EquipmentSlot;
  concept: string;
  requirements: Array<{ category: MaterialCategory; count: number }>;
}

/** 15종 장비 전체 레시피 */
export const EQUIPMENT_RECIPES: EquipmentRecipe[] = [
  // 무기 5종
  { id: 'greatsword', name: '대검', slot: 'weapon', concept: '묵직한 물리 화력형', requirements: [{ category: 'mineral', count: 3 }, { category: 'leather', count: 1 }] },
  { id: 'dagger', name: '단검', slot: 'weapon', concept: '속도·치명타 지향형', requirements: [{ category: 'beast', count: 2 }, { category: 'gem', count: 2 }] },
  { id: 'staff', name: '지팡이', slot: 'weapon', concept: '원소 마력 특화형', requirements: [{ category: 'mana', count: 3 }, { category: 'gem', count: 1 }] },
  { id: 'warhammer', name: '전투 망치', slot: 'weapon', concept: '극단적 단일 파워형', requirements: [{ category: 'mineral', count: 3 }, { category: 'beast', count: 1 }] },
  { id: 'phantom_orb', name: '환영 보주', slot: 'weapon', concept: '쿨타임 회전형 서포트', requirements: [{ category: 'mana', count: 2 }, { category: 'wood', count: 2 }] },
  // 방어구 5종
  { id: 'plate_armor', name: '판금 갑옷', slot: 'armor', concept: '물리 방어 특화형', requirements: [{ category: 'mineral', count: 3 }, { category: 'leather', count: 1 }] },
  { id: 'chain_shirt', name: '사슬 셔츠', slot: 'armor', concept: '공방 밸런스형', requirements: [{ category: 'mineral', count: 2 }, { category: 'leather', count: 2 }] },
  { id: 'leather_coat', name: '가죽 겉옷', slot: 'armor', concept: '생존·저항 경량형', requirements: [{ category: 'leather', count: 3 }, { category: 'beast', count: 1 }] },
  { id: 'mage_robe', name: '마법 로브', slot: 'armor', concept: '치유·쿨감 지향형', requirements: [{ category: 'mana', count: 2 }, { category: 'wood', count: 2 }] },
  { id: 'thorn_mail', name: '가시 흉갑', slot: 'armor', concept: '피해 반사 특화형', requirements: [{ category: 'beast', count: 3 }, { category: 'mineral', count: 1 }] },
  // 장신구 5종
  { id: 'element_ring', name: '원소 반지', slot: 'accessory', concept: '속성 피해 증폭형', requirements: [{ category: 'mana', count: 2 }, { category: 'gem', count: 1 }] },
  { id: 'hourglass', name: '시간의 모래시계', slot: 'accessory', concept: '치명타·시간 지향형', requirements: [{ category: 'mineral', count: 1 }, { category: 'gem', count: 1 }, { category: 'mana', count: 1 }] },
  { id: 'stealth_brooch', name: '은신망토 브로치', slot: 'accessory', concept: '쿨타임·저항 지향형', requirements: [{ category: 'leather', count: 1 }, { category: 'beast', count: 1 }, { category: 'wood', count: 1 }] },
  { id: 'guardian_charm', name: '수호의 부적', slot: 'accessory', concept: '생존·속성저항 지향형', requirements: [{ category: 'leather', count: 2 }, { category: 'mana', count: 1 }] },
  { id: 'fury_seal', name: '분노의 인장', slot: 'accessory', concept: '공격·치명타 버프형', requirements: [{ category: 'mineral', count: 1 }, { category: 'beast', count: 2 }] },
];

/** 기본 카탈로그 스킬 (물리/마법 공격력 스케일링 구분) */
export const BASE_SKILLS: Record<string, SkillDef> = {
  basic_attack: {
    id: 'basic_attack',
    name: '기본 공격',
    tag: 'damage',
    scope: 'single',
    damageType: 'physical',
    element: 'none',
    cooldown: 2.2,
    power: 1.0,
    critBonus: 0,
    aggroMult: 1.0,
  },
  taunt_roar: {
    id: 'taunt_roar',
    name: '도발의 함성',
    tag: 'taunt',
    scope: 'single',
    damageType: 'physical',
    element: 'none',
    cooldown: 6.5,
    power: 0.85,
    critBonus: 0,
    aggroMult: 4.5,
  },
  shadow_step: {
    id: 'shadow_step',
    name: '은신의 베일',
    tag: 'deaggro',
    scope: 'single',
    damageType: 'physical',
    element: 'none',
    cooldown: 7.0,
    power: 1.4,
    critBonus: 0,
    aggroMult: 0,
  },
  aegis_barrier: {
    id: 'aegis_barrier',
    name: '수호의 방벽',
    tag: 'shield',
    scope: 'single',
    damageType: 'magical',
    element: 'none',
    cooldown: 7.5,
    power: 3.4,
    critBonus: 0,
    aggroMult: 1.8,
  },
  ward_dome: {
    id: 'ward_dome',
    name: '광역 수호 장막',
    tag: 'shield',
    scope: 'aoe',
    damageType: 'magical',
    element: 'none',
    cooldown: 11.0,
    power: 2.1,
    critBonus: 0,
    aggroMult: 1.2,
  },
  healing_light: {
    id: 'healing_light',
    name: '생명의 빛',
    tag: 'heal',
    scope: 'single',
    damageType: 'magical',
    element: 'none',
    cooldown: 4.5,
    power: 2.8,
    critBonus: 0.05,
    aggroMult: 0.55,
  },
  group_heal: {
    id: 'group_heal',
    name: '광역 치유의 파동',
    tag: 'heal',
    scope: 'aoe',
    damageType: 'magical',
    element: 'none',
    cooldown: 8.5,
    power: 1.85,
    critBonus: 0.05,
    aggroMult: 0.6,
  },
  revive_light: {
    id: 'revive_light',
    name: '소생의 빛',
    tag: 'heal',
    scope: 'single',
    damageType: 'magical',
    element: 'none',
    cooldown: 16.0,
    power: 2.4,
    critBonus: 0,
    aggroMult: 1.0,
    canRevive: true,
  },
  purify_breath: {
    id: 'purify_breath',
    name: '정화의 숨결',
    tag: 'cleanse',
    scope: 'aoe',
    damageType: 'magical',
    element: 'none',
    cooldown: 6.0,
    power: 0.8,
    critBonus: 0,
    aggroMult: 0.5,
  },
  disrupt_pulse: {
    id: 'disrupt_pulse',
    name: '전술 차단 파동',
    tag: 'interrupt',
    scope: 'single',
    damageType: 'magical',
    element: 'none',
    cooldown: 9.0,
    power: 1.35,
    critBonus: 0.05,
    aggroMult: 1.1,
  },
  power_strike: {
    id: 'power_strike',
    name: '강력 일격',
    tag: 'damage',
    scope: 'single',
    damageType: 'physical',
    element: 'none',
    cooldown: 4.0,
    power: 2.25,
    critBonus: 0.1,
    aggroMult: 1.2,
  },
  arcane_nova: {
    id: 'arcane_nova',
    name: '아케인 폭발',
    tag: 'damage',
    scope: 'aoe',
    damageType: 'magical',
    element: 'none',
    cooldown: 6.5,
    power: 1.75,
    critBonus: 0.08,
    aggroMult: 1.1,
  },
};

/** 시즌 1 전체 레이드 보스 (육성 4 + Lv.10 특수 2 + 2·3·4단계 4원소 사다리 12 + 최종 1 = 19체) */
export const BOSSES: BossDef[] = [
  // ── 1. 육성 구간 (Lv.1~9 · 1단계 재료만 100% 드랍) ──────────────────
  {
    id: 'ignis',
    tier: 1,
    stageGroup: 'leveling',
    name: '화염 파수병 이그니스',
    title: '육성 제1균열 · 용광로의 문지기',
    lore: '고대 기공로를 지키던 자동 병기. 페이즈 2에 접어들면 과열되어 광역 폭발 직후 탱커를 꿰뚫는 연계 콤보를 시전합니다.',
    element: 'fire',
    recommendedLevel: 1,
    hp: 1380,
    atk: 55,
    def: 7,
    basicAttackInterval: 2.9,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.72,
    targetTimeSec: 95,
    xpReward: 140,
    accentColor: '#ff5a36',
    patterns: [
      { id: 'flame_pierce', name: '화염 관통격', category: 'single_buster', firstCast: 8, interval: 14, telegraphSec: 3.0, powerMult: 5.2 },
      { id: 'ember_silence', name: '침묵의 불씨', category: 'silence_cc', firstCast: 20, interval: 22, telegraphSec: 2.5, powerMult: 0.95, statusDuration: 5.5 },
      { id: 'inferno_burst', name: '업화 폭발', category: 'aoe_threat', firstCast: 32, interval: 24, telegraphSec: 3.5, powerMult: 1.5, comboFollowupId: 'flame_pierce', comboDelaySec: 2.2 },
    ],
    challenges: [
      { id: 'ignis_3man', title: '소수 정예', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
      { id: 'ignis_speed', title: '속공 진압', description: '75초 이내로 격파', type: 'speed_clear', value: 75 },
      { id: 'ignis_nodeath', title: '무결점 각인', description: '전원 생존(사망 0회)으로 격파', type: 'no_death', value: 0 },
    ],
    dropBias: { preferredElement: 'fire', preferredCategories: ['mineral', 'mana'], epicChance: 0, gradeWeights: { low: 1.0 } },
  },
  {
    id: 'frost_watcher',
    tier: 2,
    stageGroup: 'leveling',
    name: '서리 감시자',
    title: '육성 제2균열 · 빙결 회랑의 눈',
    lore: '파티원에게 끊임없이 동상(지속 피해)을 걸어 치유 사이클을 무너뜨립니다. 정화와 땅 속성 세팅이 핵심입니다.',
    element: 'water',
    recommendedLevel: 3,
    hp: 2150,
    atk: 54,
    def: 10,
    basicAttackInterval: 3.0,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.75,
    targetTimeSec: 115,
    xpReward: 260,
    accentColor: '#4dabf7',
    patterns: [
      { id: 'frost_dot', name: '혹한의 낙인', category: 'dot_env', firstCast: 9, interval: 15, telegraphSec: 2.5, powerMult: 0.85, dotTicks: 3 },
      { id: 'glacial_lance', name: '빙하 창격', category: 'single_buster', firstCast: 17, interval: 19, telegraphSec: 3.0, powerMult: 2.5 },
      { id: 'blizzard_nova', name: '절대영도 파동', category: 'aoe_threat', firstCast: 30, interval: 24, telegraphSec: 3.5, powerMult: 1.5 },
    ],
    challenges: [
      { id: 'frost_nodeath', title: '동상 면역', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'frost_speed', title: '해빙 작전', description: '95초 이내로 격파', type: 'speed_clear', value: 95 },
      { id: 'frost_counter', title: '역상성 돌파', description: '불 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'water', preferredCategories: ['wood', 'gem'], epicChance: 0, gradeWeights: { low: 1.0 } },
  },
  {
    id: 'shadow_summoner',
    tier: 3,
    stageGroup: 'leveling',
    name: '소환사 그림자',
    title: '육성 제3균열 · 공허의 인형사',
    lore: '전투 중 그림자 하수인을 소환합니다. 하수인이 살아있는 동안 본체가 받는 피해가 60% 경감되므로 광역 정리가 필수입니다.',
    element: 'none',
    recommendedLevel: 6,
    hp: 3100,
    atk: 64,
    def: 13,
    basicAttackInterval: 2.9,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.75,
    targetTimeSec: 125,
    xpReward: 420,
    accentColor: '#a855f7',
    patterns: [
      { id: 'summon_shades', name: '그림자 소환', category: 'summon', firstCast: 10, interval: 28, telegraphSec: 3.0, powerMult: 0, summonCount: 2 },
      { id: 'void_silence', name: '공허의 속삭임', category: 'silence_cc', firstCast: 19, interval: 22, telegraphSec: 2.5, powerMult: 1.0, statusDuration: 5.0 },
      { id: 'eclipse_wave', name: '일식 폭풍', category: 'aoe_threat', firstCast: 32, interval: 24, telegraphSec: 3.5, powerMult: 1.6 },
    ],
    challenges: [
      { id: 'shadow_3man', title: '삼각 편대', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
      { id: 'shadow_nodeath', title: '그림자 베기', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'shadow_speed', title: '신속 해체', description: '100초 이내로 격파', type: 'speed_clear', value: 100 },
    ],
    dropBias: { preferredElement: 'none', preferredCategories: ['mana', 'beast'], epicChance: 0, gradeWeights: { low: 1.0 } },
  },
  {
    id: 'gea',
    tier: 4,
    stageGroup: 'leveling',
    name: '태고의 대지거인 게아',
    title: '육성 제4균열 · 만렙 관문 수호자',
    lore: '육성 구간의 최종 관문. 압도적인 방어력과 지각 분쇄를 버텨내고 Lv.10 만렙 엔드게임으로 진입하세요. (1단계 재료 드랍)',
    element: 'earth',
    recommendedLevel: 8,
    hp: 4300,
    atk: 78,
    def: 20,
    basicAttackInterval: 3.2,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.72,
    targetTimeSec: 135,
    xpReward: 650,
    accentColor: '#d9a05b',
    patterns: [
      { id: 'quake_slam', name: '지각 분쇄', category: 'single_buster', firstCast: 11, interval: 16, telegraphSec: 3.0, powerMult: 2.75 },
      { id: 'tectonic_roar', name: '대지 진동', category: 'aoe_threat', firstCast: 24, interval: 22, telegraphSec: 3.5, powerMult: 1.65, comboFollowupId: 'quake_slam', comboDelaySec: 2.5 },
      { id: 'stone_curse', name: '석화 먼지', category: 'dot_env', firstCast: 35, interval: 24, telegraphSec: 2.5, powerMult: 0.9, dotTicks: 3 },
    ],
    challenges: [
      { id: 'gea_nodeath', title: '부동진', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'gea_speed', title: '거신 분쇄', description: '110초 이내로 격파', type: 'speed_clear', value: 110 },
      { id: 'gea_counter', title: '역상성 정면돌파', description: '물 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'earth', preferredCategories: ['mineral', 'leather'], epicChance: 0, gradeWeights: { low: 1.0 } },
  },

  // ── 2. Lv.10 진입 직후 특수 보스 (경험치 서적 / 초기화석 파밍) ──────────
  {
    id: 'archive_keeper',
    tier: 5,
    stageGroup: 'endgame_special',
    name: '기억의 서고지기',
    title: 'Lv.10 특수 균열 · 각인 경험치 서적 수호자',
    lore: '만렙 진입 직후 도전하는 특수 보스. 격파 시 신규 영입 대원을 즉시 육성할 수 있는 [📘 각인 경험치 서적 ×2]를 확정 드랍합니다.',
    element: 'none',
    recommendedLevel: 10,
    hp: 7600,
    atk: 118,
    def: 22,
    basicAttackInterval: 2.9,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.75,
    targetTimeSec: 120,
    xpReward: 700,
    accentColor: '#0284c7',
    patterns: [
      { id: 'tome_summon', name: '서고 파수체 소환', category: 'summon', firstCast: 11, interval: 30, telegraphSec: 3.0, powerMult: 0, summonCount: 2 },
      { id: 'ink_seal', name: '봉인의 서표', category: 'dot_env', firstCast: 18, interval: 18, telegraphSec: 2.5, powerMult: 0.9, dotTicks: 3 },
      { id: 'archive_pulse', name: '지식의 충격파', category: 'aoe_threat', firstCast: 29, interval: 22, telegraphSec: 3.3, powerMult: 1.65 },
    ],
    challenges: [
      { id: 'archkeep_nodeath', title: '무결 서고', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'archkeep_speed', title: '속독 파훼', description: '95초 이내로 격파', type: 'speed_clear', value: 95 },
      { id: 'archkeep_3man', title: '소수 열람', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
    ],
    dropBias: {
      preferredElement: 'none',
      preferredCategories: ['wood', 'mana'],
      epicChance: 0,
      gradeWeights: { low: 0.45, mid: 0.55 },
      dropsXpBooks: 2,
    },
  },
  {
    id: 'lethe',
    tier: 5,
    stageGroup: 'endgame_special',
    name: '망각의 감시자 레테',
    title: 'Lv.10 특수 균열 · 각인 초기화석 수호자',
    lore: '기억과 각인을 지우는 Lv.10 특수 파수꾼. 침묵과 지속피해로 전술을 교란하지만, 격파 시 [💎 각인 초기화석 ×1]을 확정 드랍합니다.',
    element: 'none',
    recommendedLevel: 10,
    hp: 8000,
    atk: 124,
    def: 24,
    basicAttackInterval: 2.8,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.72,
    targetTimeSec: 125,
    xpReward: 700,
    accentColor: '#ec4899',
    patterns: [
      { id: 'oblivion_silence', name: '망각의 침묵', category: 'silence_cc', firstCast: 10, interval: 19, telegraphSec: 2.5, powerMult: 1.0, statusDuration: 5.5 },
      { id: 'memory_drain', name: '기억 침식', category: 'dot_env', firstCast: 18, interval: 18, telegraphSec: 2.5, powerMult: 0.95, dotTicks: 3 },
      { id: 'amnesia_wave', name: '망각의 파동', category: 'aoe_threat', firstCast: 28, interval: 22, telegraphSec: 3.2, powerMult: 1.7 },
    ],
    challenges: [
      { id: 'lethe_nodeath', title: '온전한 기억', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'lethe_3man', title: '소수 각인', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
      { id: 'lethe_speed', title: '신속 탈환', description: '100초 이내로 격파', type: 'speed_clear', value: 100 },
    ],
    dropBias: {
      preferredElement: 'none',
      preferredCategories: ['mana', 'gem'],
      epicChance: 0,
      gradeWeights: { low: 0.45, mid: 0.55 },
      dropsResetStone: true,
    },
  },

  // ── 2.5. Lv.10 단계 관문 문지기 보스 3체 (격파 시 다음 단계 4원소 보스 일괄 해금) ──
  {
    id: 'gate_t2',
    tier: 5,
    stageGroup: 'endgame_gate',
    unlockRequiresBossIds: ['gea'],
    name: '심연의 문지기 볼칸',
    title: '2단계 관문 문지기 · 격파 시 2단계 4원소 보스 일괄 해금',
    lore: '2단계 균열로 향하는 관문을 지키는 거대 골렘. 주기적으로 두꺼운 보호막을 전개하므로 1단계 풀장비 화력으로 빠르게 파괴해야 합니다.',
    element: 'none',
    recommendedLevel: 10,
    hp: 9000,
    atk: 130,
    def: 22,
    basicAttackInterval: 2.8,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.72,
    targetTimeSec: 125,
    xpReward: 800,
    accentColor: '#6366f1',
    patterns: [
      { id: 'volcan_shield', name: '마력 방벽 전개', category: 'shield_phase', firstCast: 12, interval: 26, telegraphSec: 2.8, powerMult: 0.12 },
      { id: 'volcan_buster', name: '관문 파쇄격', category: 'single_buster', firstCast: 17, interval: 17, telegraphSec: 2.8, powerMult: 2.85 },
      { id: 'volcan_quake', name: '요새 진동', category: 'aoe_threat', firstCast: 29, interval: 22, telegraphSec: 3.4, powerMult: 1.75 },
    ],
    challenges: [
      { id: 'gt2_nodeath', title: '관문 돌파', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'gt2_speed', title: '신속 개문', description: '100초 이내로 격파', type: 'speed_clear', value: 100 },
    ],
    dropBias: { preferredElement: 'none', preferredCategories: ['mineral', 'mana'], epicChance: 0, gradeWeights: { low: 0.3, mid: 0.7 } },
  },
  {
    id: 'gate_t3',
    tier: 6,
    stageGroup: 'endgame_gate',
    unlockRequiresBossIds: ['t2_fire', 't2_wind', 't2_earth', 't2_water'],
    name: '가시 요새의 수호자 크로노스',
    title: '3단계 관문 문지기 · 2단계 4체 모두 격파 시 등장 → 3단계 해금',
    lore: '피해를 되돌려주는 가시 장막과 시간이 갈수록 강해지는 광폭화 중첩을 구사하는 3단계 문지기. 2단계 풀장비 세팅이 필수입니다.',
    element: 'none',
    recommendedLevel: 10,
    hp: 17500,
    atk: 168,
    def: 33,
    basicAttackInterval: 2.7,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.7,
    targetTimeSec: 135,
    xpReward: 950,
    accentColor: '#9333ea',
    patterns: [
      { id: 'kronos_reflect', name: '가시 장막 (반사)', category: 'damage_reflect', firstCast: 10, interval: 22, telegraphSec: 2.4, powerMult: 0, statusDuration: 5.5 },
      { id: 'kronos_buster', name: '시간 절단', category: 'single_buster', firstCast: 15, interval: 16, telegraphSec: 2.7, powerMult: 2.95 },
      { id: 'kronos_enrage', name: '시간 가속 (광폭화 중첩)', category: 'enrage_stack', firstCast: 25, interval: 24, telegraphSec: 3.0, powerMult: 1.3 },
    ],
    challenges: [
      { id: 'gt3_nodeath', title: '반사 극복', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'gt3_speed', title: '광폭 전 진압', description: '110초 이내로 격파', type: 'speed_clear', value: 110 },
    ],
    dropBias: { preferredElement: 'none', preferredCategories: ['gem', 'mana'], epicChance: 0, gradeWeights: { mid: 0.3, high: 0.7 } },
  },
  {
    id: 'gate_t4',
    tier: 7,
    stageGroup: 'endgame_gate',
    unlockRequiresBossIds: ['t3_fire', 'astra', 't3_earth', 't3_water'],
    name: '차원 균열의 감시자 아틀라스',
    title: '4단계 관문 문지기 · 3단계 4체 모두 격파 시 등장 → 4단계 해금',
    lore: '보호막·피해 반사·광폭화 중첩·어그로 교란을 모두 시험하는 4단계 최후의 문지기. 3단계 풀장비와 정교한 스크립트가 요구됩니다.',
    element: 'none',
    recommendedLevel: 10,
    hp: 19200,
    atk: 164,
    def: 35,
    basicAttackInterval: 2.6,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.68,
    targetTimeSec: 145,
    xpReward: 1200,
    accentColor: '#ca8a04',
    patterns: [
      { id: 'atlas_aggro', name: '차원 왜곡 (어그로 교란)', category: 'aggro_reset', firstCast: 9, interval: 20, telegraphSec: 2.3, powerMult: 0.85 },
      { id: 'atlas_shield', name: '차원 방벽 전개', category: 'shield_phase', firstCast: 14, interval: 26, telegraphSec: 2.6, powerMult: 0.13 },
      { id: 'atlas_reflect', name: '공허 가시 장막', category: 'damage_reflect', firstCast: 22, interval: 23, telegraphSec: 2.4, powerMult: 0, statusDuration: 5.5 },
      { id: 'atlas_enrage', name: '차원 붕괴 (광폭화 중첩)', category: 'enrage_stack', firstCast: 32, interval: 25, telegraphSec: 3.2, powerMult: 1.4 },
    ],
    challenges: [
      { id: 'gt4_nodeath', title: '차원 돌파', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'gt4_speed', title: '신속 개방', description: '120초 이내로 격파', type: 'speed_clear', value: 120 },
    ],
    dropBias: { preferredElement: 'none', preferredCategories: ['mineral', 'gem', 'mana'], epicChance: 0.6, gradeWeights: { high: 0.4, epic: 0.6 } },
  },

  // ── 3. Lv.10 · 2단계 파밍 사다리 (불 → 바람 → 땅 → 물, 앞 보스 장비로 다음 보스 유리) ──
  {
    id: 't2_fire',
    tier: 6,
    stageGroup: 'endgame_t2',
    unlockRequiresBossIds: ['gate_t2'],
    name: '용암 심장 파이로스',
    title: '2단계 ① 불 파밍 · 물 장비로 공략 → 불 장비 획득',
    lore: '2단계 사다리의 첫 관문. 1단계 물 속성 장비로 공략해 2단계 [불] 재료를 파밍하면 다음 [바람] 보스가 훨씬 수월해집니다.',
    element: 'fire',
    recommendedLevel: 10,
    hp: 22500,
    atk: 206,
    def: 38,
    basicAttackInterval: 2.8,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.72,
    targetTimeSec: 130,
    xpReward: 750,
    accentColor: '#f97316',
    patterns: [
      { id: 'pyros_slam', name: '용암 강타', category: 'single_buster', firstCast: 10, interval: 16, telegraphSec: 2.8, powerMult: 2.75 },
      { id: 'pyros_burn', name: '작열 낙인', category: 'dot_env', firstCast: 18, interval: 18, telegraphSec: 2.5, powerMult: 0.95, dotTicks: 3 },
      { id: 'pyros_eruption', name: '화산 분출', category: 'aoe_threat', firstCast: 29, interval: 22, telegraphSec: 3.4, powerMult: 1.75 },
    ],
    challenges: [
      { id: 't2f_nodeath', title: '화염 극복', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't2f_speed', title: '냉각 진압', description: '105초 이내로 격파', type: 'speed_clear', value: 105 },
      { id: 't2f_counter', title: '역상성 화력', description: '바람 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'fire', preferredCategories: ['mineral', 'mana'], epicChance: 0, gradeWeights: { low: 0.15, mid: 0.85 } },
  },
  {
    id: 't2_wind',
    tier: 6,
    stageGroup: 'endgame_t2',
    unlockRequiresBossIds: ['gate_t2'],
    name: '질풍의 매 제피르',
    title: '2단계 ② 바람 파밍 · 불 장비로 공략 → 바람 장비 획득',
    lore: '파이로스에서 맞춘 2단계 [불] 장비로 공략하는 바람 보스. 격파해 2단계 [바람] 재료를 모으면 다음 [땅] 보스에 유리합니다.',
    element: 'wind',
    recommendedLevel: 10,
    hp: 23500,
    atk: 212,
    def: 40,
    basicAttackInterval: 2.6,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.7,
    targetTimeSec: 130,
    xpReward: 780,
    accentColor: '#10b981',
    patterns: [
      { id: 'zephyr_talon', name: '돌풍 발톱', category: 'single_buster', firstCast: 10, interval: 16, telegraphSec: 2.7, powerMult: 2.8 },
      { id: 'zephyr_silence', name: '진공 비명', category: 'silence_cc', firstCast: 19, interval: 20, telegraphSec: 2.5, powerMult: 1.0, statusDuration: 5.0 },
      { id: 'zephyr_gale', name: '칼바람 소용돌이', category: 'aoe_threat', firstCast: 30, interval: 22, telegraphSec: 3.3, powerMult: 1.8 },
    ],
    challenges: [
      { id: 't2w_nodeath', title: '폭풍 돌파', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't2w_speed', title: '열풍 격추', description: '105초 이내로 격파', type: 'speed_clear', value: 105 },
      { id: 't2w_counter', title: '역상성 대지', description: '땅 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'wind', preferredCategories: ['wood', 'beast'], epicChance: 0, gradeWeights: { low: 0.15, mid: 0.85 } },
  },
  {
    id: 't2_earth',
    tier: 6,
    stageGroup: 'endgame_t2',
    unlockRequiresBossIds: ['gate_t2'],
    name: '철벽 거상 오리온',
    title: '2단계 ③ 땅 파밍 · 바람 장비로 공략 → 땅 장비 획득',
    lore: '제피르에서 맞춘 2단계 [바람] 장비로 공략하는 땅 보스. 격파해 2단계 [땅] 재료를 모으면 다음 [물] 보스에 유리합니다.',
    element: 'earth',
    recommendedLevel: 10,
    hp: 24500,
    atk: 216,
    def: 42,
    basicAttackInterval: 2.9,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.72,
    targetTimeSec: 135,
    xpReward: 810,
    accentColor: '#d97706',
    patterns: [
      { id: 'orion_crush', name: '철벽 분쇄', category: 'single_buster', firstCast: 11, interval: 16, telegraphSec: 2.8, powerMult: 2.85 },
      { id: 'orion_aggro', name: '대지 충격 (어그로 교란)', category: 'aggro_reset', firstCast: 19, interval: 21, telegraphSec: 2.4, powerMult: 0.85 },
      { id: 'orion_quake', name: '지반 붕괴', category: 'aoe_threat', firstCast: 31, interval: 23, telegraphSec: 3.4, powerMult: 1.8 },
    ],
    challenges: [
      { id: 't2e_nodeath', title: '견고한 방진', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't2e_speed', title: '거상 해체', description: '110초 이내로 격파', type: 'speed_clear', value: 110 },
      { id: 't2e_counter', title: '역상성 침식', description: '물 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'earth', preferredCategories: ['mineral', 'leather'], epicChance: 0, gradeWeights: { low: 0.15, mid: 0.85 } },
  },
  {
    id: 't2_water',
    tier: 6,
    stageGroup: 'endgame_t2',
    unlockRequiresBossIds: ['gate_t2'],
    name: '심해 감시자 넵튠',
    title: '2단계 ④ 물 파밍 · 땅 장비로 공략 → 물 장비 획득',
    lore: '오리온에서 맞춘 2단계 [땅] 장비로 공략하는 물 보스. 여기서 2단계 [물] 장비를 맞추면 3단계 첫 보스 [불]에 상성 우위로 진입합니다!',
    element: 'water',
    recommendedLevel: 10,
    hp: 24800,
    atk: 218,
    def: 40,
    basicAttackInterval: 2.7,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.7,
    targetTimeSec: 135,
    xpReward: 840,
    accentColor: '#3b82f6',
    patterns: [
      { id: 'neptune_trident', name: '심해 삼지창', category: 'single_buster', firstCast: 10, interval: 16, telegraphSec: 2.8, powerMult: 2.85 },
      { id: 'neptune_antiheal', name: '심연 수압 (회복 억제)', category: 'heal_block', firstCast: 20, interval: 22, telegraphSec: 2.5, powerMult: 0.9, statusDuration: 6.5 },
      { id: 'neptune_tsunami', name: '해일 파동', category: 'aoe_threat', firstCast: 32, interval: 23, telegraphSec: 3.4, powerMult: 1.85 },
    ],
    challenges: [
      { id: 't2wt_nodeath', title: '심해 제압', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't2wt_speed', title: '급류 차단', description: '110초 이내로 격파', type: 'speed_clear', value: 110 },
      { id: 't2wt_counter', title: '역상성 증발', description: '불 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'water', preferredCategories: ['gem', 'mana'], epicChance: 0, gradeWeights: { low: 0.1, mid: 0.85, high: 0.05 } },
  },

  // ── 4. Lv.10 · 3단계 파밍 사다리 (불 → 바람 → 땅 → 물) ──────────────────
  {
    id: 't3_fire',
    tier: 7,
    stageGroup: 'endgame_t3',
    unlockRequiresBossIds: ['gate_t3'],
    name: '홍련의 기사 솔라리스',
    title: '3단계 ① 불 파밍 · 2단계 물 장비로 공략 → 3단계 불 획득',
    lore: '2단계 물 장비로 돌파하는 3단계 첫 관문. 어그로 교란 직후 작열 검격을 날리므로 도발 타이밍이 중요합니다.',
    element: 'fire',
    recommendedLevel: 10,
    hp: 28500,
    atk: 230,
    def: 45,
    basicAttackInterval: 2.6,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.69,
    targetTimeSec: 140,
    xpReward: 950,
    accentColor: '#ef4444',
    patterns: [
      { id: 'solaris_aggro', name: '태양 섬광 (어그로 교란)', category: 'aggro_reset', firstCast: 9, interval: 19, telegraphSec: 2.3, powerMult: 0.85, comboFollowupId: 'solaris_cleave', comboDelaySec: 2.6 },
      { id: 'solaris_cleave', name: '홍련 참격', category: 'single_buster', firstCast: 15, interval: 16, telegraphSec: 2.7, powerMult: 2.95 },
      { id: 'solaris_nova', name: '태양 폭발', category: 'aoe_threat', firstCast: 30, interval: 22, telegraphSec: 3.4, powerMult: 1.9 },
    ],
    challenges: [
      { id: 't3f_nodeath', title: '불굴의 방패', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't3f_speed', title: '일식 진압', description: '115초 이내로 격파', type: 'speed_clear', value: 115 },
      { id: 't3f_3man', title: '삼각 편대', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
    ],
    dropBias: { preferredElement: 'fire', preferredCategories: ['mineral', 'mana'], epicChance: 0, gradeWeights: { mid: 0.2, high: 0.8 } },
  },
  {
    id: 'astra',
    tier: 7,
    stageGroup: 'endgame_t3',
    unlockRequiresBossIds: ['gate_t3'],
    name: '폭풍룡 아스트라',
    title: '3단계 ② 바람 파밍 · 3단계 불 장비로 공략 → 3단계 바람 획득',
    lore: '솔라리스에서 맞춘 3단계 [불] 장비로 공략하는 폭풍룡. 침묵·소환·광역 연계 콤보를 모두 구사합니다.',
    element: 'wind',
    recommendedLevel: 10,
    hp: 29500,
    atk: 234,
    def: 46,
    basicAttackInterval: 2.5,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.68,
    targetTimeSec: 145,
    xpReward: 1000,
    accentColor: '#38d9a9',
    patterns: [
      { id: 'tempest_claw', name: '열풍 절단', category: 'single_buster', firstCast: 10, interval: 16, telegraphSec: 2.7, powerMult: 2.95 },
      { id: 'gale_silence', name: '진공 침묵', category: 'silence_cc', firstCast: 18, interval: 21, telegraphSec: 2.5, powerMult: 1.05, statusDuration: 5.5 },
      { id: 'storm_spawn', name: '폭풍 정령 소환', category: 'summon', firstCast: 27, interval: 30, telegraphSec: 3.0, powerMult: 0, summonCount: 2 },
      { id: 'astral_cataclysm', name: '아스트랄 대격변', category: 'aoe_threat', firstCast: 37, interval: 23, telegraphSec: 3.5, powerMult: 1.95, comboFollowupId: 'tempest_claw', comboDelaySec: 2.3 },
    ],
    challenges: [
      { id: 'astra_nodeath', title: '폭풍의 지배자', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'astra_speed', title: '신화적 전술', description: '120초 이내로 격파', type: 'speed_clear', value: 120 },
      { id: 'astra_3man', title: '전설의 기공단', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
    ],
    dropBias: { preferredElement: 'wind', preferredCategories: ['wood', 'gem'], epicChance: 0, gradeWeights: { mid: 0.2, high: 0.8 } },
  },
  {
    id: 't3_earth',
    tier: 7,
    stageGroup: 'endgame_t3',
    unlockRequiresBossIds: ['gate_t3'],
    name: '지각의 군주 테라칸',
    title: '3단계 ③ 땅 파밍 · 3단계 바람 장비로 공략 → 3단계 땅 획득',
    lore: '아스트라에서 맞춘 3단계 [바람] 장비로 공략하는 지각의 군주. 높은 방어력과 회복 억제를 돌파해야 합니다.',
    element: 'earth',
    recommendedLevel: 10,
    hp: 31500,
    atk: 242,
    def: 50,
    basicAttackInterval: 2.8,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.69,
    targetTimeSec: 145,
    xpReward: 1050,
    accentColor: '#b45309',
    patterns: [
      { id: 'terrakhan_smash', name: '지각 붕괴격', category: 'single_buster', firstCast: 10, interval: 16, telegraphSec: 2.7, powerMult: 3.05 },
      { id: 'terrakhan_antiheal', name: '규화 저주 (회복 억제)', category: 'heal_block', firstCast: 19, interval: 21, telegraphSec: 2.4, powerMult: 0.95, statusDuration: 7.0 },
      { id: 'terrakhan_quake', name: '대륙 분열', category: 'aoe_threat', firstCast: 32, interval: 23, telegraphSec: 3.4, powerMult: 1.95 },
    ],
    challenges: [
      { id: 't3e_nodeath', title: '지진 저항', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't3e_speed', title: '암반 파쇄', description: '120초 이내로 격파', type: 'speed_clear', value: 120 },
      { id: 't3e_counter', title: '역상성 수압', description: '물 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'earth', preferredCategories: ['mineral', 'leather'], epicChance: 0, gradeWeights: { mid: 0.2, high: 0.8 } },
  },
  {
    id: 't3_water',
    tier: 7,
    stageGroup: 'endgame_t3',
    unlockRequiresBossIds: ['gate_t3'],
    name: '빙결의 여제 글라시아',
    title: '3단계 ④ 물 파밍 · 3단계 땅 장비로 공략 → 3단계 물 획득',
    lore: '테라칸에서 맞춘 3단계 [땅] 장비로 공략하는 빙결 여제. 여기서 3단계 [물] 장비를 완성해 4단계 첫 보스 [네메시스(불)]에 도전하세요!',
    element: 'water',
    recommendedLevel: 10,
    hp: 26000,
    atk: 214,
    def: 44,
    basicAttackInterval: 2.6,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.68,
    targetTimeSec: 145,
    xpReward: 1100,
    accentColor: '#0ea5e9',
    patterns: [
      { id: 'glacia_dot', name: '영구 동상', category: 'dot_env', firstCast: 9, interval: 16, telegraphSec: 2.4, powerMult: 1.0, dotTicks: 3 },
      { id: 'glacia_lance', name: '절대 빙창', category: 'single_buster', firstCast: 15, interval: 16, telegraphSec: 2.7, powerMult: 3.05 },
      { id: 'glacia_silence', name: '빙결 침묵', category: 'silence_cc', firstCast: 24, interval: 22, telegraphSec: 2.5, powerMult: 1.05, statusDuration: 5.5 },
      { id: 'glacia_storm', name: '만년설 폭풍', category: 'aoe_threat', firstCast: 34, interval: 23, telegraphSec: 3.4, powerMult: 2.0 },
    ],
    challenges: [
      { id: 't3w_nodeath', title: '빙설 돌파', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't3w_speed', title: '해빙 완수', description: '120초 이내로 격파', type: 'speed_clear', value: 120 },
      { id: 't3w_3man', title: '정예 3인', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
    ],
    dropBias: { preferredElement: 'water', preferredCategories: ['gem', 'mana'], epicChance: 0.08, gradeWeights: { mid: 0.12, high: 0.8, epic: 0.08 } },
  },

  // ── 5. Lv.10 · 4단계 파밍 사다리 (불 → 바람 → 땅 → 물) ──────────────────
  {
    id: 'nemesis',
    tier: 8,
    stageGroup: 'endgame_t4',
    unlockRequiresBossIds: ['gate_t4'],
    name: '심연의 처형자 네메시스',
    title: '4단계 ① 불 파밍 · 3단계 물 장비로 공략 → 4단계 불 획득',
    lore: '4단계 사다리의 첫 관문. 선봉 어그로를 지운 뒤 처형 일격을 꽂고 회복 억제로 치유를 봉쇄합니다. 3단계 물 장비와 정밀한 도발이 필수입니다.',
    element: 'fire',
    recommendedLevel: 10,
    hp: 36500,
    atk: 244,
    def: 48,
    basicAttackInterval: 2.5,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.67,
    targetTimeSec: 155,
    xpReward: 1300,
    accentColor: '#e11d48',
    patterns: [
      { id: 'aggro_shatter', name: '위협 파쇄 (어그로 초기화)', category: 'aggro_reset', firstCast: 9, interval: 18, telegraphSec: 2.2, powerMult: 0.85, comboFollowupId: 'execution_blow', comboDelaySec: 2.7 },
      { id: 'execution_blow', name: '처형 일격', category: 'single_buster', firstCast: 15, interval: 16, telegraphSec: 2.7, powerMult: 3.1 },
      { id: 'curse_antiheal', name: '심연의 낙인 (회복 억제)', category: 'heal_block', firstCast: 22, interval: 22, telegraphSec: 2.5, powerMult: 0.95, statusDuration: 7.0 },
      { id: 'abyss_cleave', name: '심연 대절단', category: 'aoe_threat', firstCast: 34, interval: 23, telegraphSec: 3.4, powerMult: 2.0 },
    ],
    challenges: [
      { id: 'nemesis_nodeath', title: '처형 회피', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'nemesis_speed', title: '심연 제압', description: '130초 이내로 격파', type: 'speed_clear', value: 130 },
      { id: 'nemesis_counter', title: '역상성 극한', description: '바람 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'fire', preferredCategories: ['mineral', 'mana'], epicChance: 0.75, gradeWeights: { high: 0.25, epic: 0.75 } },
  },
  {
    id: 't4_wind',
    tier: 8,
    stageGroup: 'endgame_t4',
    unlockRequiresBossIds: ['gate_t4'],
    name: '공허의 태풍 볼텍스',
    title: '4단계 ② 바람 파밍 · 4단계 불 장비로 공략 → 4단계 바람 획득',
    lore: '네메시스에서 맞춘 4단계 [불] 장비로 공략하는 최상위 바람 보스. 소환·침묵·고속 연타로 파티를 압박합니다.',
    element: 'wind',
    recommendedLevel: 10,
    hp: 33000,
    atk: 228,
    def: 45,
    basicAttackInterval: 2.4,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.66,
    targetTimeSec: 155,
    xpReward: 1350,
    accentColor: '#059669',
    patterns: [
      { id: 'vortex_rend', name: '공허 풍압격', category: 'single_buster', firstCast: 10, interval: 16, telegraphSec: 2.6, powerMult: 3.15 },
      { id: 'vortex_silence', name: '무음의 눈 (침묵)', category: 'silence_cc', firstCast: 18, interval: 20, telegraphSec: 2.4, powerMult: 1.05, statusDuration: 5.5 },
      { id: 'vortex_spawn', name: '태풍핵 소환', category: 'summon', firstCast: 26, interval: 29, telegraphSec: 3.0, powerMult: 0, summonCount: 2 },
      { id: 'vortex_cataclysm', name: '허공 대폭풍', category: 'aoe_threat', firstCast: 36, interval: 23, telegraphSec: 3.4, powerMult: 2.05 },
    ],
    challenges: [
      { id: 't4w_nodeath', title: '태풍의 눈', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't4w_speed', title: '진공 절단', description: '130초 이내로 격파', type: 'speed_clear', value: 130 },
      { id: 't4w_3man', title: '초월 3인', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
    ],
    dropBias: { preferredElement: 'wind', preferredCategories: ['wood', 'beast'], epicChance: 0.75, gradeWeights: { high: 0.25, epic: 0.75 } },
  },
  {
    id: 't4_earth',
    tier: 8,
    stageGroup: 'endgame_t4',
    unlockRequiresBossIds: ['gate_t4'],
    name: '세계수의 수호자 가이온',
    title: '4단계 ③ 땅 파밍 · 4단계 바람 장비로 공략 → 4단계 땅 획득',
    lore: '볼텍스에서 맞춘 4단계 [바람] 장비로 공략하는 최상위 땅 보스. 막대한 방어력과 회복 억제·어그로 교란을 함께 구사합니다.',
    element: 'earth',
    recommendedLevel: 10,
    hp: 35000,
    atk: 238,
    def: 50,
    basicAttackInterval: 2.6,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.67,
    targetTimeSec: 160,
    xpReward: 1400,
    accentColor: '#92400e',
    patterns: [
      { id: 'gaion_aggro', name: '대지 포효 (어그로 교란)', category: 'aggro_reset', firstCast: 9, interval: 19, telegraphSec: 2.3, powerMult: 0.9 },
      { id: 'gaion_buster', name: '세계수 강타', category: 'single_buster', firstCast: 15, interval: 16, telegraphSec: 2.7, powerMult: 3.2 },
      { id: 'gaion_antiheal', name: '뿌리 결박 (회복 억제)', category: 'heal_block', firstCast: 23, interval: 22, telegraphSec: 2.4, powerMult: 1.0, statusDuration: 7.0 },
      { id: 'gaion_quake', name: '지각 대붕괴', category: 'aoe_threat', firstCast: 35, interval: 23, telegraphSec: 3.4, powerMult: 2.05 },
    ],
    challenges: [
      { id: 't4e_nodeath', title: '부동의 벽', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't4e_speed', title: '거목 제압', description: '135초 이내로 격파', type: 'speed_clear', value: 135 },
      { id: 't4e_counter', title: '역상성 파도', description: '물 속성 대원 1명 이상 포함 격파', type: 'counter_element', value: 1 },
    ],
    dropBias: { preferredElement: 'earth', preferredCategories: ['mineral', 'leather'], epicChance: 0.78, gradeWeights: { high: 0.22, epic: 0.78 } },
  },
  {
    id: 't4_water',
    tier: 8,
    stageGroup: 'endgame_t4',
    unlockRequiresBossIds: ['gate_t4'],
    name: '창해의 심판자 레비아탄',
    title: '4단계 ④ 물 파밍 · 4단계 땅 장비로 공략 → 4단계 물 획득',
    lore: '가이온에서 맞춘 4단계 [땅] 장비로 공략하는 4단계 사다리의 완성점. 4단계 풀장비를 완성했다면 최종 도전 보스 [아키텍트]에 도전하세요!',
    element: 'water',
    recommendedLevel: 10,
    hp: 36000,
    atk: 235,
    def: 48,
    basicAttackInterval: 2.5,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.66,
    targetTimeSec: 160,
    xpReward: 1450,
    accentColor: '#1d4ed8',
    patterns: [
      { id: 'leviathan_dot', name: '심해 부식', category: 'dot_env', firstCast: 9, interval: 16, telegraphSec: 2.4, powerMult: 1.05, dotTicks: 3 },
      { id: 'leviathan_buster', name: '심연 아귀', category: 'single_buster', firstCast: 14, interval: 15, telegraphSec: 2.6, powerMult: 3.2 },
      { id: 'leviathan_antiheal', name: '빙해 봉인 (회복 억제)', category: 'heal_block', firstCast: 22, interval: 21, telegraphSec: 2.4, powerMult: 1.0, statusDuration: 7.0 },
      { id: 'leviathan_flood', name: '창해 대범람', category: 'aoe_threat', firstCast: 34, interval: 23, telegraphSec: 3.4, powerMult: 2.1, comboFollowupId: 'leviathan_buster', comboDelaySec: 2.4 },
    ],
    challenges: [
      { id: 't4wt_nodeath', title: '심해 정복', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 't4wt_speed', title: '창해 제압', description: '135초 이내로 격파', type: 'speed_clear', value: 135 },
      { id: 't4wt_3man', title: '심해 3인조', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
    ],
    dropBias: { preferredElement: 'water', preferredCategories: ['gem', 'mana'], epicChance: 0.82, gradeWeights: { high: 0.18, epic: 0.82 } },
  },

  // ── 6. Lv.10 최종 졸업 시험 보스 (4단계 풀장비 기준 승률 ~50% 목표) ──────────
  {
    id: 'architect',
    tier: 9,
    stageGroup: 'endgame_final',
    unlockRequiresBossIds: ['nemesis', 't4_wind', 't4_earth', 't4_water'],
    name: '공허의 설계자 아키텍트',
    title: '시즌 1 최종 도전 · 4단계 풀장비 졸업 시험 (목표 승률 ~50%)',
    lore: '4단계 풀장비를 모두 갖춘 최정예 기공단조차 아슬아슬하게 승부를 겨루는 시즌 1 최종 시험대. 모든 기믹에 완벽한 스크립트와 공/방 동조 세팅이 요구됩니다.',
    element: 'none',
    recommendedLevel: 10,
    hp: 29800,
    atk: 218,
    def: 46,
    basicAttackInterval: 2.3,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.65,
    targetTimeSec: 175,
    xpReward: 2000,
    accentColor: '#7c3aed',
    patterns: [
      { id: 'void_aggro_wipe', name: '인과 단절 (어그로 교란)', category: 'aggro_reset', firstCast: 8, interval: 18, telegraphSec: 2.2, powerMult: 0.95 },
      { id: 'architect_buster', name: '붕괴 선고', category: 'single_buster', firstCast: 13, interval: 15, telegraphSec: 2.6, powerMult: 3.3 },
      { id: 'void_antiheal', name: '엔트로피 저주 (회복 억제)', category: 'heal_block', firstCast: 19, interval: 21, telegraphSec: 2.4, powerMult: 1.0, statusDuration: 7.5 },
      { id: 'construct_summon', name: '수호 구조체 소환', category: 'summon', firstCast: 25, interval: 29, telegraphSec: 3.0, powerMult: 0, summonCount: 2 },
      { id: 'void_silence', name: '회로 봉쇄 (침묵)', category: 'silence_cc', firstCast: 31, interval: 22, telegraphSec: 2.4, powerMult: 1.1, statusDuration: 5.5 },
      { id: 'genesis_collapse', name: '세계 붕괴파', category: 'aoe_threat', firstCast: 39, interval: 23, telegraphSec: 3.5, powerMult: 2.15, comboFollowupId: 'architect_buster', comboDelaySec: 2.3 },
    ],
    challenges: [
      { id: 'arch_nodeath', title: '완벽한 설계자', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'arch_speed', title: '초월 전술', description: '150초 이내로 격파', type: 'speed_clear', value: 150 },
      { id: 'arch_3man', title: '삼위일체', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
    ],
    dropBias: {
      preferredElement: 'none',
      preferredCategories: ['mana', 'gem'],
      epicChance: 1.0,
      gradeWeights: { epic: 1.0 },
      dropsResetStone: true,
      dropsXpBooks: 2,
    },
  },
];

export function createInitialRoster(): CharacterConfig[] {
  return [
    {
      id: 'bron',
      name: '브론',
      roleTitle: '선봉 방벽 기공사',
      avatarColor: '#4dabf7',
      baseElement: 'none',
      level: 1,
      xp: 0,
      pendingPoints: 0,
      allocatedPoints: { hp: 5, pAtk: 2, mAtk: 2, def: 5, crit: 0, cdr: 1 }, // 총 15점
      equipment: { weapon: null, armor: null, accessory: null },
      equippedSkillIds: ['taunt_roar', 'aegis_barrier', 'power_strike'],
      script: [
        { id: 'b1', condition: { type: 'always' }, skillId: 'power_strike' },
        { id: 'b2', condition: { type: 'self_not_top_aggro' }, skillId: 'taunt_roar' },
        { id: 'b3', condition: { type: 'boss_charging' }, skillId: 'aegis_barrier' },
        { id: 'b4', condition: { type: 'self_hp_below', threshold: 65 }, skillId: 'aegis_barrier' },
      ],
    },
    {
      id: 'iris',
      name: '이리스',
      roleTitle: '생명 룬 치유사',
      avatarColor: '#38d9a9',
      baseElement: 'none',
      level: 1,
      xp: 0,
      pendingPoints: 0,
      allocatedPoints: { hp: 4, pAtk: 0, mAtk: 5, def: 2, crit: 1, cdr: 3 },
      equipment: { weapon: null, armor: null, accessory: null },
      equippedSkillIds: ['healing_light', 'group_heal', 'purify_breath'],
      script: [
        { id: 'i1', condition: { type: 'ally_silenced' }, skillId: 'purify_breath' },
        { id: 'i2', condition: { type: 'ally_has_dot' }, skillId: 'purify_breath' },
        { id: 'i3', condition: { type: 'ally_hp_below', threshold: 65 }, skillId: 'healing_light' },
        { id: 'i4', condition: { type: 'ally_hp_below', threshold: 82 }, skillId: 'group_heal' },
      ],
    },
    {
      id: 'kael',
      name: '카엘',
      roleTitle: '파쇄 화력 술사',
      avatarColor: '#ff5a36',
      baseElement: 'none',
      level: 1,
      xp: 0,
      pendingPoints: 0,
      allocatedPoints: { hp: 2, pAtk: 5, mAtk: 2, def: 1, crit: 3, cdr: 2 },
      equipment: { weapon: null, armor: null, accessory: null },
      equippedSkillIds: ['power_strike', 'arcane_nova', 'disrupt_pulse'],
      script: [
        { id: 'k1', condition: { type: 'adds_alive' }, skillId: 'arcane_nova' },
        { id: 'k2', condition: { type: 'boss_charging' }, skillId: 'disrupt_pulse' },
        { id: 'k3', condition: { type: 'always' }, skillId: 'power_strike' },
      ],
    },
    {
      id: 'sera',
      name: '세라',
      roleTitle: '전술 지원 · 소생술사',
      avatarColor: '#fbbf24',
      baseElement: 'none',
      level: 1,
      xp: 0,
      pendingPoints: 0,
      allocatedPoints: { hp: 3, pAtk: 0, mAtk: 5, def: 2, crit: 2, cdr: 3 },
      equipment: { weapon: null, armor: null, accessory: null },
      equippedSkillIds: ['revive_light', 'ward_dome', 'arcane_nova'],
      script: [
        { id: 's1', condition: { type: 'always' }, skillId: 'arcane_nova' },
        { id: 's2', condition: { type: 'ally_dead' }, skillId: 'revive_light' },
        { id: 's3', condition: { type: 'boss_charging' }, skillId: 'ward_dome' },
        { id: 's4', condition: { type: 'adds_alive' }, skillId: 'arcane_nova' },
      ],
    },
  ];
}

/** 보스 스킬 조우 해금 시 상세 설명 생성 */
export function describeBossPatternEffect(p: BossDef['patterns'][number]): string {
  switch (p.category) {
    case 'single_buster':
      return `위협 1위 단일 강타 (공격력 ${Math.round(p.powerMult * 100)}%, 주기 ${p.interval}초) — #피해경감(방벽) 대응`;
    case 'aoe_threat':
      return `파티 전원 광역 타격 (공격력 ${Math.round(p.powerMult * 100)}%, 주기 ${p.interval}초)${p.comboFollowupId ? ' · 페이즈2 연계 콤보' : ''} — 광역 방벽/치유 대응`;
    case 'dot_env':
      return `무작위 아군 지속피해(DOT ${p.dotTicks ?? 3}틱, 공격력 ${Math.round(p.powerMult * 100)}%) — #상태관리(정화) 대응`;
    case 'silence_cc':
      return `위협 2위 ${p.statusDuration ?? 5}초 침묵 + 피해 (${Math.round(p.powerMult * 100)}%) — #상태관리(정화) 대응`;
    case 'summon':
      return `하수인 ${p.summonCount ?? 2}체 소환 (생존 시 보스 피해 60% 경감) — 광역 화력으로 즉시 정리`;
    case 'aggro_reset':
      return `어그로 1위 위협수치 75% 급감${p.comboFollowupId ? ' + 버스터 연계' : ''} — #대상제어(도발) & #위협완화(은신) 대응`;
    case 'heal_block':
      return `파티 전원 ${p.statusDuration ?? 7}초간 회복 억제(치유 -75%) — #상태관리(정화) 또는 #피해경감(방벽) 대응`;
    case 'shield_phase':
      return `보스 최대 체력의 ${Math.round((p.powerMult || 0.12) * 100)}% 보호막 전개 + 충격파 — 집중 화력으로 빠르게 파괴`;
    case 'damage_reflect':
      return `${p.statusDuration ?? 5.5}초간 가시 장막 전개(피격 피해 22% 반사) — 광역 치유·방벽으로 반사 피해 유지`;
    case 'enrage_stack':
      return `보스 공격력 영구 +12% 중첩 + 광역 위압 — 장기전 전 적정 화력으로 신속 처치 필요`;
  }
}

/** 보스 해금 여부 판정 (선행 보스를 모두 1회 이상 격파해야 해금) */
export function isBossUnlocked(
  boss: BossDef,
  bestiary: Record<string, { clears: number }>
): boolean {
  if (!boss.unlockRequiresBossIds || boss.unlockRequiresBossIds.length === 0) return true;
  return boss.unlockRequiresBossIds.every((reqId) => (bestiary[reqId]?.clears ?? 0) >= 1);
}

/** 잠긴 보스의 해금 조건 안내 문구 생성 */
export function getBossUnlockHint(
  boss: BossDef,
  bestiary: Record<string, { clears: number }>
): string {
  if (!boss.unlockRequiresBossIds || boss.unlockRequiresBossIds.length === 0) return '';
  const missing = boss.unlockRequiresBossIds
    .filter((id) => (bestiary[id]?.clears ?? 0) < 1)
    .map((id) => BOSSES.find((b) => b.id === id)?.name ?? id);
  if (missing.length === 0) return '';
  return `🔒 해금 조건: ${missing.join(', ')} 격파 필요`;
}

/** 제작 완료 장비의 투입 재료 기준 대표 등급 배지 반환 (예: '[2단계]') */
export function getEquipmentGradeLabel(ingredients: Array<{ grade: MaterialGrade }>): string {
  if (!ingredients || ingredients.length === 0) return '[1단계]';
  const scoreMap: Record<MaterialGrade, number> = { low: 1, mid: 2, high: 3, epic: 4 };
  const avg = ingredients.reduce((sum, ing) => sum + (scoreMap[ing.grade] ?? 1), 0) / ingredients.length;
  const rounded = Math.min(4, Math.max(1, Math.round(avg)));
  return `[${rounded}단계]`;
}

export function createInitialMaterials(): MaterialItem[] {
  return [
    { category: 'mineral', element: 'water', grade: 'low', count: 5 },
    { category: 'mineral', element: 'fire', grade: 'low', count: 4 },
    { category: 'mineral', element: 'earth', grade: 'low', count: 3 },
    { category: 'leather', element: 'water', grade: 'low', count: 4 },
    { category: 'leather', element: 'earth', grade: 'low', count: 3 },
    { category: 'wood', element: 'wind', grade: 'low', count: 4 },
    { category: 'gem', element: 'fire', grade: 'low', count: 3 },
    { category: 'beast', element: 'wind', grade: 'low', count: 3 },
    { category: 'mana', element: 'water', grade: 'low', manaTag: 'damage', count: 2 },
    { category: 'mana', element: 'water', grade: 'low', manaTag: 'shield', count: 2 },
    { category: 'mana', element: 'wind', grade: 'low', manaTag: 'heal', count: 2 },
    { category: 'mana', element: 'wind', grade: 'low', manaTag: 'cleanse', count: 2 },
    { category: 'mana', element: 'fire', grade: 'low', manaTag: 'aoe_mod', count: 2 },
    { category: 'mana', element: 'water', grade: 'low', manaTag: 'aoe_mod', count: 2 },
  ];
}
