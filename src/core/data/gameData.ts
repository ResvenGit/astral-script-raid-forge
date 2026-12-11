// ─────────────────────────────────────────────────────────────
// 게임 정적 데이터 (스킬, 장비 15종 레시피, 5티어 보스, 초기 파티)
// ─────────────────────────────────────────────────────────────

import type {
  BossDef,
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
export const DEF_CONSTANT_K = 30;
export const CRIT_MULTIPLIER = 2.0;
export const BOSS_PROTECTED_BY_ADDS_MULT = 0.4; // 잡몹 생존 시 보스 피해 60% 경감

/** 스탯 포인트당 증가치 (STAT_BALANCE 모델 기반) */
export const POINT_VALUES = {
  hp: 6.86,
  atk: 1.0,
  def: 2.4,
  crit: 0.035, // 3.5%p (UI 체감 밸런스 보정)
  cdr: 0.03,   // 3.0%p
};

export const BASE_STATS: StatBlock = {
  hp: 100,
  atk: 10,
  def: 5,
  critRate: 0.05,
  cdr: 0,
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
  low: '하급',
  mid: '중급',
  high: '상급',
  epic: '에픽',
};

export const GRADE_COLORS: Record<MaterialGrade, string> = {
  low: '#94a3b8',
  mid: '#38bdf8',
  high: '#c084fc',
  epic: '#fbbf24',
};

export const CATEGORY_LABELS: Record<MaterialCategory, string> = {
  mineral: '광물/주괴',
  gem: '석재/보석',
  wood: '목재/식물',
  leather: '가죽/천',
  beast: '동물성 재료',
  mana: '마력재',
};

/** 실제 개별 재료 표시 이름 (슬롯/필터는 CATEGORY_LABELS 유지, 개별 재료는 구체적 이름으로 표시) */
const MATERIAL_ITEM_NAMES: Record<MaterialCategory, Record<MaterialGrade, string>> = {
  mineral: { low: '광물', mid: '주괴', high: '정련 주괴', epic: '성광 주괴' },
  gem: { low: '석재', mid: '마석', high: '보석', epic: '성좌 보석' },
  wood: { low: '식물', mid: '목재', high: '고목', epic: '세계수 가지' },
  leather: { low: '천', mid: '가죽', high: '강화 가죽', epic: '성광 비단' },
  beast: { low: '짐승 뼈', mid: '깃털', high: '맹수 가시', epic: '용의 비늘' },
  mana: { low: '마력 파편', mid: '마력 정수', high: '마력 핵', epic: '아스트랄 코어' },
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
  atk: { label: '공격력', isPercent: false },
  def: { label: '방어력', isPercent: false },
  critRate: { label: '치명타', isPercent: true },
  cdr: { label: '쿨감', isPercent: true },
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
  boss_charging: '보스 강공격 전조 중',
  adds_alive: '소환 잡몹 존재',
};

/** 하급 재료 1개당 스탯 기여도 */
export const MATERIAL_STAT_CONTRIB: Record<MaterialCategory, Partial<StatBlock>> = {
  mineral: { atk: 2, def: 1 },
  gem: { critRate: 0.03, elementAmp: 0.03 },
  wood: { cdr: 0.04, healBonus: 0.05 },
  leather: { hp: 10, debuffResist: 0.03 },
  beast: { critRate: 0.02, reflect: 0.03 },
  mana: { atk: 2.5, elementAmp: 0.04 },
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

/** 기본 카탈로그 스킬 */
export const BASE_SKILLS: Record<string, SkillDef> = {
  basic_attack: {
    id: 'basic_attack',
    name: '기본 공격',
    tag: 'damage',
    scope: 'single',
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
    element: 'none',
    cooldown: 6.5,
    power: 0.8,
    critBonus: 0,
    aggroMult: 4.5,
  },
  aegis_barrier: {
    id: 'aegis_barrier',
    name: '수호의 방벽',
    tag: 'shield',
    scope: 'single',
    element: 'water',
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
    element: 'earth',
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
    element: 'water',
    cooldown: 4.5,
    power: 2.8,
    critBonus: 0.05,
    aggroMult: 0.7,
  },
  group_heal: {
    id: 'group_heal',
    name: '광역 치유의 파동',
    tag: 'heal',
    scope: 'aoe',
    element: 'water',
    cooldown: 8.5,
    power: 1.85,
    critBonus: 0.05,
    aggroMult: 0.8,
  },
  revive_light: {
    id: 'revive_light',
    name: '소생의 빛',
    tag: 'heal',
    scope: 'single',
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
    element: 'wind',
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
    element: 'wind',
    cooldown: 9.0,
    power: 1.2,
    critBonus: 0.05,
    aggroMult: 1.1,
  },
  power_strike: {
    id: 'power_strike',
    name: '강력 일격',
    tag: 'damage',
    scope: 'single',
    element: 'water',
    cooldown: 4.0,
    power: 2.2,
    critBonus: 0.1,
    aggroMult: 1.2,
  },
  arcane_nova: {
    id: 'arcane_nova',
    name: '아케인 폭발',
    tag: 'damage',
    scope: 'aoe',
    element: 'fire',
    cooldown: 6.5,
    power: 1.65,
    critBonus: 0.08,
    aggroMult: 1.1,
  },
};

/** 5티어 레이드 보스 전체 */
export const BOSSES: BossDef[] = [
  {
    id: 'ignis',
    tier: 1,
    name: '화염 파수병 이그니스',
    title: '제1균열 · 용광로의 문지기',
    lore: '고대 기공로를 지키던 자동 병기. 페이즈 2에 접어들면 과열되어 광역 폭발 직후 탱커를 꿰뚫는 연계 콤보를 시전합니다.',
    element: 'fire',
    recommendedLevel: 1,
    hp: 1250,
    atk: 42,
    def: 6,
    basicAttackInterval: 3.2,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.72,
    targetTimeSec: 95,
    xpReward: 120,
    accentColor: '#ff5a36',
    patterns: [
      { id: 'flame_pierce', name: '화염 관통격', category: 'single_buster', firstCast: 11, interval: 18, telegraphSec: 3.0, powerMult: 2.6 },
      { id: 'ember_silence', name: '침묵의 불씨', category: 'silence_cc', firstCast: 22, interval: 24, telegraphSec: 2.5, powerMult: 0.9, statusDuration: 5.5 },
      { id: 'inferno_burst', name: '업화 폭발', category: 'aoe_threat', firstCast: 34, interval: 26, telegraphSec: 3.5, powerMult: 1.45, comboFollowupId: 'flame_pierce', comboDelaySec: 2.2 },
    ],
    challenges: [
      { id: 'ignis_3man', title: '소수 정예', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
      { id: 'ignis_speed', title: '속공 진압', description: '75초 이내로 격파', type: 'speed_clear', value: 75 },
      { id: 'ignis_nodeath', title: '무결점 각인', description: '전원 생존(사망 0회)으로 격파', type: 'no_death', value: 0 },
    ],
    dropBias: { preferredElement: 'fire', preferredCategories: ['mineral', 'mana'], epicChance: 0 },
  },
  {
    id: 'frost_watcher',
    tier: 2,
    name: '서리 감시자',
    title: '제2균열 · 빙결 회랑의 눈',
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
    xpReward: 220,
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
    dropBias: { preferredElement: 'water', preferredCategories: ['wood', 'gem'], epicChance: 0 },
  },
  {
    id: 'shadow_summoner',
    tier: 3,
    name: '소환사 그림자',
    title: '제3균열 · 공허의 인형사',
    lore: '전투 중 그림자 하수인을 소환합니다. 하수인이 살아있는 동안 본체가 받는 피해가 60% 경감되므로 광역 정리가 필수입니다.',
    element: 'none',
    recommendedLevel: 5,
    hp: 2950,
    atk: 62,
    def: 12,
    basicAttackInterval: 2.9,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.75,
    targetTimeSec: 125,
    xpReward: 340,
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
    dropBias: { preferredElement: 'none', preferredCategories: ['mana', 'beast'], epicChance: 0.04 },
  },
  {
    id: 'gea',
    tier: 4,
    name: '태고의 대지거인 게아',
    title: '제4균열 · 무너지는 산맥',
    lore: '압도적인 방어력과 탱커를 일격에 분쇄하는 대지 강타를 구사합니다. 바람 속성 화력과 타이밍 맞춘 방벽이 생존의 열쇠입니다.',
    element: 'earth',
    recommendedLevel: 7,
    hp: 4100,
    atk: 78,
    def: 22,
    basicAttackInterval: 3.3,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.72,
    targetTimeSec: 135,
    xpReward: 480,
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
    dropBias: { preferredElement: 'earth', preferredCategories: ['mineral', 'leather'], epicChance: 0.08 },
  },
  {
    id: 'astra',
    tier: 5,
    name: '폭풍룡 아스트라',
    title: '최심부 · 아스트랄 폭풍의 지배자',
    lore: '균열의 근원. 소환·침묵·광역 폭풍·버스터를 모두 쏟아붓는 최종 시련이며, 에픽 등급 시그니처 재료를 드랍합니다.',
    element: 'wind',
    recommendedLevel: 9,
    hp: 5600,
    atk: 94,
    def: 24,
    basicAttackInterval: 2.7,
    phase2HpRatio: 0.5,
    phase2CooldownMult: 0.68,
    targetTimeSec: 150,
    xpReward: 800,
    accentColor: '#38d9a9',
    patterns: [
      { id: 'tempest_claw', name: '열풍 절단', category: 'single_buster', firstCast: 10, interval: 16, telegraphSec: 2.8, powerMult: 2.7 },
      { id: 'gale_silence', name: '진공 침묵', category: 'silence_cc', firstCast: 18, interval: 22, telegraphSec: 2.5, powerMult: 1.1, statusDuration: 5.5 },
      { id: 'storm_spawn', name: '폭풍 정령 소환', category: 'summon', firstCast: 27, interval: 32, telegraphSec: 3.0, powerMult: 0, summonCount: 2 },
      { id: 'astral_cataclysm', name: '아스트랄 대격변', category: 'aoe_threat', firstCast: 38, interval: 24, telegraphSec: 3.8, powerMult: 1.85, comboFollowupId: 'tempest_claw', comboDelaySec: 2.2 },
    ],
    challenges: [
      { id: 'astra_nodeath', title: '폭풍의 지배자', description: '전원 생존으로 격파', type: 'no_death', value: 0 },
      { id: 'astra_speed', title: '신화적 전술', description: '125초 이내로 격파', type: 'speed_clear', value: 125 },
      { id: 'astra_3man', title: '전설의 기공단', description: '3인 이하 파티로 격파', type: 'max_party_size', value: 3 },
    ],
    dropBias: { preferredElement: 'wind', preferredCategories: ['mana', 'gem'], epicChance: 0.28 },
  },
];

export function createInitialRoster(): CharacterConfig[] {
  return [
    {
      id: 'bron',
      name: '브론',
      roleTitle: '선봉 방벽 기공사',
      avatarColor: '#4dabf7',
      baseElement: 'water',
      level: 1,
      xp: 0,
      pendingPoints: 0,
      allocatedPoints: { hp: 6, atk: 2, def: 6, crit: 0, cdr: 1 }, // 총 15점
      equipment: { weapon: null, armor: null, accessory: null },
      equippedSkillIds: ['taunt_roar', 'aegis_barrier', 'power_strike'],
      // FTUE 의도된 1차 결함: 수호의 방벽이 4번 슬롯에 밀려 있어 항상 실행 공격에 가로막힘!
      script: [
        { id: 'b1', condition: { type: 'self_not_top_aggro' }, skillId: 'taunt_roar' },
        { id: 'b2', condition: { type: 'always' }, skillId: 'power_strike' },
        { id: 'b3', condition: { type: 'boss_charging' }, skillId: 'aegis_barrier' },
        { id: 'b4', condition: { type: 'self_hp_below', threshold: 65 }, skillId: 'aegis_barrier' },
      ],
    },
    {
      id: 'iris',
      name: '이리스',
      roleTitle: '생명 룬 치유사',
      avatarColor: '#38d9a9',
      baseElement: 'water',
      level: 1,
      xp: 0,
      pendingPoints: 0,
      allocatedPoints: { hp: 4, atk: 4, def: 2, crit: 1, cdr: 4 },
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
      baseElement: 'water',
      level: 1,
      xp: 0,
      pendingPoints: 0,
      allocatedPoints: { hp: 2, atk: 7, def: 1, crit: 3, cdr: 2 },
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
      baseElement: 'earth',
      level: 1,
      xp: 0,
      pendingPoints: 0,
      allocatedPoints: { hp: 3, atk: 5, def: 2, crit: 2, cdr: 3 },
      equipment: { weapon: null, armor: null, accessory: null },
      equippedSkillIds: ['revive_light', 'ward_dome', 'arcane_nova'],
      script: [
        { id: 's1', condition: { type: 'ally_dead' }, skillId: 'revive_light' },
        { id: 's2', condition: { type: 'boss_charging' }, skillId: 'ward_dome' },
        { id: 's3', condition: { type: 'adds_alive' }, skillId: 'arcane_nova' },
        { id: 's4', condition: { type: 'always' }, skillId: 'arcane_nova' },
      ],
    },
  ];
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
