// ─────────────────────────────────────────────────────────────
// 아스트라 기공단: 전술각인 — 공용 타입 정의
// ─────────────────────────────────────────────────────────────

export type ElementType = 'fire' | 'wind' | 'earth' | 'water' | 'none';

export type MaterialCategory =
  | 'mineral'   // 광물/주괴
  | 'gem'       // 석재/보석
  | 'wood'      // 목재/식물
  | 'leather'   // 가죽/천
  | 'beast'     // 동물성 재료
  | 'mana';     // 마력재 (스킬 태그 및 광역 태그 포함)

export type MaterialGrade = 'low' | 'mid' | 'high' | 'epic';

export type SkillTag =
  | 'taunt'      // #대상제어
  | 'deaggro'    // #위협완화 (어그로 감소)
  | 'shield'     // #피해경감
  | 'heal'       // #복구
  | 'cleanse'    // #상태관리
  | 'interrupt'  // #전술무력화
  | 'damage';    // #화력투사

export type ManaTag = SkillTag | 'aoe_mod'; // 'aoe_mod' = 광역 확장 마력재

export type SkillScope = 'single' | 'aoe';

export type EquipmentSlot = 'weapon' | 'armor' | 'accessory';

export type ConditionType =
  | 'always'
  | 'self_hp_below'
  | 'ally_hp_below'
  | 'ally_dead'
  | 'ally_silenced'
  | 'ally_has_dot'
  | 'self_not_top_aggro'
  | 'self_is_top_aggro'
  | 'boss_charging'
  | 'adds_alive';

export interface ScriptCondition {
  type: ConditionType;
  threshold?: number; // HP% 기준 (예: 50)
  negate?: boolean;
}

export interface ScriptRule {
  id: string;
  condition: ScriptCondition;
  skillId: string; // 장착한 스킬 구슬 ID 또는 기본 스킬 ID
}

export interface StatBlock {
  hp: number;
  pAtk: number;          // 물리공격력 (물리 스킬·평타)
  mAtk: number;          // 마법공격력 (마법·치유·방어막 스킬)
  def: number;
  critRate: number;      // 최종 치명타 확률 (0 ~ 0.85, 레이팅 점감식)
  critRating: number;    // 치명타 레이팅 (포인트 + 장비 환산)
  cdr: number;           // 최종 쿨타임 감소율 (H / (H + 100))
  haste: number;         // 스킬 가속 (포인트 + 장비 환산)
  elementAmp: number;    // 속성 피해 증폭 (0 ~ 1)
  healBonus: number;     // 치유 효율 증가
  debuffResist: number;  // 상태이상 저항
  reflect: number;       // 피해 반사
}

export interface MaterialItem {
  category: MaterialCategory;
  element: ElementType;
  grade: MaterialGrade;
  manaTag?: ManaTag; // 마력재인 경우 결정하는 스킬 태그 또는 광역(aoe_mod)
  count: number;
}

export interface CraftedEquipment {
  id: string;
  name: string;
  recipeId: string;
  slot: EquipmentSlot;
  element: ElementType;
  synergyCount: number;
  synergyBonus: number;
  isMasterwork: boolean;
  stats: Partial<StatBlock>;
  ingredients: Array<{
    category: MaterialCategory;
    element: ElementType;
    grade: MaterialGrade;
  }>;
}

export interface SkillDef {
  id: string;
  name: string;
  tag: SkillTag;
  scope: SkillScope;
  damageType: 'physical' | 'magical'; // 물리공격(pAtk) vs 마법공격(mAtk) 스케일링
  element: ElementType;
  cooldown: number;      // 초 단위
  power: number;         // 계수 (공격력 배율 또는 치유/방어막 계수)
  critBonus: number;     // 스킬 고유 치명타 확률 보너스
  aggroMult: number;     // 위협수치 배율
  canRevive?: boolean;   // 부활 가능 여부 (기본 카탈로그 부활 스킬)
  isCrafted?: boolean;
  isMasterwork?: boolean;
  synergyBonus?: number;
  ingredients?: Array<{
    category: MaterialCategory;
    element: ElementType;
    grade: MaterialGrade;
    manaTag?: ManaTag;
  }>;
}

export interface CharacterConfig {
  id: string;
  name: string;
  roleTitle: string;
  avatarColor: string;
  baseElement: ElementType;
  level: number;
  xp: number;
  pendingPoints: number;
  /** 투자된 스탯 포인트 (총합 = 15 + 5*(level-1)) */
  allocatedPoints: {
    hp: number;
    pAtk: number;
    mAtk: number;
    def: number;
    crit: number;
    cdr: number;
  };
  equipment: {
    weapon: string | null;
    armor: string | null;
    accessory: string | null;
  };
  /** 장착한 스킬 ID (최대 3개) */
  equippedSkillIds: string[];
  /** 전술 스크립트 슬롯 (최대 5개, 6번은 기본 공격 고정) */
  script: ScriptRule[];
}

export interface BossPatternDef {
  id: string;
  name: string;
  category:
    | 'single_buster'
    | 'aoe_threat'
    | 'dot_env'
    | 'silence_cc'
    | 'summon'
    | 'aggro_reset'    // 어그로 1위 위협수치 급감 (도발/은신 대응 강제)
    | 'heal_block'     // 파티 전원 회복 억제 -75% (정화/방벽 대응 강제)
    | 'shield_phase'   // 신규 기믹: 보스 보호막 전개 (집중 화력 파괴 요구)
    | 'damage_reflect' // 신규 기믹: 반사 장막 (피격 시 22% 피해 반사)
    | 'enrage_stack';  // 신규 기믹: 광폭화 중첩 (보스 공격력 영구 +12% 증가)
  firstCast: number;      // 첫 시전 시각(초)
  interval: number;       // 반복 간격(초)
  telegraphSec: number;   // 전조 경고 시간(초)
  powerMult: number;      // 보스 공격력 배율
  statusDuration?: number;
  dotTicks?: number;
  summonCount?: number;
  phase2Only?: boolean;
  comboFollowupId?: string; // 페이즈2 연계 후속 패턴 ID
  comboDelaySec?: number;
}

export interface BossChallengeDef {
  id: string;
  title: string;
  description: string;
  type: 'max_party_size' | 'counter_element' | 'speed_clear' | 'no_death';
  value: number;
}

export type BossStageGroup =
  | 'leveling'
  | 'endgame_special'
  | 'endgame_gate'
  | 'endgame_t2'
  | 'endgame_t3'
  | 'endgame_t4'
  | 'endgame_final';

export interface BossDef {
  id: string;
  tier: number;
  stageGroup: BossStageGroup;
  /** 이 보스를 해금하기 위해 1회 이상 격파해야 하는 선행 보스 ID 목록 (비어있으면 기본 해금) */
  unlockRequiresBossIds?: string[];
  name: string;
  title: string;
  lore: string;
  element: ElementType;
  recommendedLevel: number;
  hp: number;
  atk: number;
  def: number;
  basicAttackInterval: number;
  phase2HpRatio: number;         // 예: 0.5 (50% 이하 격노)
  phase2CooldownMult: number;    // 예: 0.7 (쿨타임 30% 단축)
  targetTimeSec: number;
  xpReward: number;
  accentColor: string;
  patterns: BossPatternDef[];
  challenges: BossChallengeDef[];
  dropBias: {
    preferredElement: ElementType;
    preferredCategories: MaterialCategory[];
    epicChance: number;
    /** 단계별 드랍 확률 가중치 (예: 육성 구간은 { low: 1.0 } 고정) */
    gradeWeights: Partial<Record<MaterialGrade, number>>;
    dropsResetStone?: boolean; // 스탯 초기화석 확정 드랍 특수 보스 여부
    dropsXpBooks?: number;     // 각인 경험치 서적 확정 드랍 수량
  };
}

// ── 전투 리플레이 및 블랙박스 진단 타입 ─────────────────────────

export type CombatEventType =
  | 'start'
  | 'skill'
  | 'basic_attack'
  | 'boss_telegraph'
  | 'boss_skill'
  | 'boss_basic'
  | 'heal'
  | 'shield'
  | 'cleanse'
  | 'interrupt'
  | 'dot_tick'
  | 'summon'
  | 'add_attack'
  | 'add_die'
  | 'phase2'
  | 'death'
  | 'revive'
  | 'victory'
  | 'defeat';

export interface CombatEvent {
  time: number;
  type: CombatEventType;
  actorId: string;
  actorName: string;
  targetIds: string[];
  targetNames: string[];
  skillName?: string;
  skillTag?: SkillTag;
  scriptSlotIndex?: number; // 0~4, 5=기본공격
  scriptRuleText?: string;
  element?: ElementType;
  amount?: number;
  isCrit?: boolean;
  elementRelation?: 'advantage' | 'disadvantage' | 'neutral';
  absorbed?: number;
  message: string;
}

export interface ReplaySnapshot {
  time: number;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: 1 | 2;
  bossTelegraph?: {
    patternName: string;
    category: BossPatternDef['category'];
    remainingSec: number;
    totalSec: number;
  };
  adds: Array<{
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    alive: boolean;
  }>;
  party: Array<{
    id: string;
    name: string;
    element: ElementType;          // 공격 속성 (무기)
    defenseElement: ElementType;   // 방어 속성 (방어구)
    hp: number;
    maxHp: number;
    shield: number;
    alive: boolean;
    aggro: number;
    isTopAggro: boolean;
    silencedSec: number;
    dotTicksLeft: number;
    totalDamage: number;
    totalHeal: number;
    skillCooldowns: Array<{
      skillId: string;
      name: string;
      remainingSec: number;
      totalSec: number;
    }>;
  }>;
}

export interface FatalMarker {
  time: number;
  kind: 'death' | 'unshielded_buster' | 'silence_neglect' | 'phase2' | 'aggro_loss';
  icon: string;
  label: string;
  detail: string;
}

export interface TacticalDiagnosis {
  severity: 'critical' | 'warning' | 'tip';
  time?: number;
  title: string;
  suggestion: string;
}

export type TacticalRank = 'S' | 'A' | 'B' | 'C' | 'F';

export interface CombatResult {
  seed: number;
  bossId: string;
  victory: boolean;
  durationSec: number;
  rank: TacticalRank;
  rankScore: number;
  deathsCount: number;
  gimmickCounterRate: number; // 0~1
  completedChallengeIds: string[];
  encounteredPatternIds: string[]; // 이번 전투에서 1회 이상 조우한 보스 패턴 ID (도감 해금용)
  events: CombatEvent[];
  snapshots: ReplaySnapshot[];
  markers: FatalMarker[];
  diagnoses: TacticalDiagnosis[];
  partySummary: Array<{
    id: string;
    name: string;
    element: ElementType;
    totalDamage: number;
    totalHeal: number;
    damageTaken: number;
    deaths: number;
    aliveAtEnd: boolean;
  }>;
}

export interface RecentRaidRecord {
  seed: number;
  bossId: string;
  bossName: string;
  victory: boolean;
  rank: TacticalRank;
  durationSec: number;
  timestamp: number;
}

export interface SkillPreset {
  id: string;
  name: string;
  characterId: string;
  equippedSkillIds: string[];
  script: ScriptRule[];
  createdAt: number;
}

export interface EquipmentPreset {
  id: string;
  name: string;
  characterId: string;
  equipment: {
    weapon: string | null;
    armor: string | null;
    accessory: string | null;
  };
  createdAt: number;
}

export interface SaveState {
  schemaVersion: number;
  accountId: string;
  stateRevision: number;
  ftueCompleted: boolean;
  ftueStep: 0 | 1 | 2 | 3; // 0: 첫출격 전, 1: 1차패배 후 진단 확인, 2: 스크립트 수정 완료, 3: 튜토리얼 완료
  roster: CharacterConfig[];
  activePartyIds: string[];
  materials: MaterialItem[];
  statResetStones: number; // 각인 초기화석 (스탯 포인트 초기화 소모품)
  xpBooks: number;         // 각인 경험치 서적 (Lv.10 미만 부캐 고속 육성 소모품)
  endgameFtueSeen: boolean; // Lv.10 엔드게임 튜토리얼 확인 여부
  equipments: CraftedEquipment[];
  craftedSkills: SkillDef[];
  skillPresets: SkillPreset[];
  equipmentPresets: EquipmentPreset[];
  bestiary: Record<
    string,
    {
      clears: number;
      bestRank: TacticalRank;
      bestTimeSec: number | null;
      completedChallenges: string[];
      discoveredDrops: string[];
      discoveredPatterns?: string[]; // 전투에서 1회 이상 겪어 효과가 해금된 보스 스킬 ID
    }
  >;
  selectedBossId: string;
  fixedSeed: number | null;
  recentRaids: RecentRaidRecord[];
  soundEnabled: boolean;
}
