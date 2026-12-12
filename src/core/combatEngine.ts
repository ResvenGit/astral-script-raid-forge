// ─────────────────────────────────────────────────────────────
// 시드 기반 이벤트 틱 전투 시뮬레이션 엔진 + 블랙박스 진단기
// ─────────────────────────────────────────────────────────────

import {
  BASE_SKILLS,
  BOSS_PROTECTED_BY_ADDS_MULT,
  CONDITION_LABELS,
  CRIT_MULTIPLIER,
  DEF_CONSTANT_K,
} from './data/gameData';
import {
  getElementDamageMultiplier,
  getElementIncomingMultiplier,
  getWeakElementAgainst,
} from './elements';
import { SeededRNG } from './rng';
import { computeCharacterStats, resolveSkill } from './stats';
import type {
  BossDef,
  BossPatternDef,
  CharacterConfig,
  CombatEvent,
  CombatResult,
  CraftedEquipment,
  ElementType,
  FatalMarker,
  ReplaySnapshot,
  ScriptRule,
  SkillDef,
  StatBlock,
  TacticalDiagnosis,
  TacticalRank,
} from './types';

interface RuntimeUnit {
  config: CharacterConfig;
  stats: StatBlock;
  attackElement: ElementType;
  defenseElement: ElementType;
  hp: number;
  maxHp: number;
  shield: number;
  alive: boolean;
  aggro: number;
  silencedUntil: number;
  silenceStartAt: number | null;
  healBlockedUntil: number;
  dotTicksLeft: number;
  nextDotTime: number;
  dotDamage: number;
  skillReadyAt: Record<string, number>;
  nextActionTime: number;
  totalDamage: number;
  totalHeal: number;
  damageTaken: number;
  deaths: number;
}

interface RuntimeAdd {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  atk: number;
  alive: boolean;
  nextAttackTime: number;
}

interface ScheduledPattern {
  pattern: BossPatternDef;
  telegraphAt: number;
  castAt: number;
  telegraphAnnounced: boolean;
}

const MAX_COMBAT_TIME = 180;
const SNAPSHOT_INTERVAL = 0.5;

function defenseMitigation(def: number): number {
  return DEF_CONSTANT_K / (DEF_CONSTANT_K + Math.max(0, def));
}

function formatRuleShort(rule: ScriptRule, skillName: string): string {
  const base = CONDITION_LABELS[rule.condition.type];
  const condStr =
    rule.condition.threshold !== undefined
      ? base.replace('%', `${rule.condition.threshold}%`)
      : base;
  return `${rule.condition.negate ? 'NOT ' : ''}${condStr} → ${skillName}`;
}

export function runCombatSimulation(params: {
  boss: BossDef;
  partyConfigs: CharacterConfig[];
  equipments: CraftedEquipment[];
  craftedSkills: SkillDef[];
  seed: number;
}): CombatResult {
  const { boss, partyConfigs, equipments, craftedSkills, seed } = params;
  const rng = new SeededRNG(seed);

  const units: RuntimeUnit[] = partyConfigs.map((cfg, idx) => {
    const { stats, attackElement, defenseElement } = computeCharacterStats(cfg, equipments);
    const skillReadyAt: Record<string, number> = { basic_attack: 0 };
    for (const sid of cfg.equippedSkillIds) {
      skillReadyAt[sid] = 0;
    }
    return {
      config: cfg,
      stats,
      attackElement,
      defenseElement,
      hp: stats.hp,
      maxHp: stats.hp,
      shield: 0,
      alive: true,
      aggro: idx === 0 ? 15 : 5,
      silencedUntil: 0,
      silenceStartAt: null,
      healBlockedUntil: 0,
      dotTicksLeft: 0,
      nextDotTime: Infinity,
      dotDamage: 0,
      skillReadyAt,
      nextActionTime: 0.4 + idx * 0.15,
      totalDamage: 0,
      totalHeal: 0,
      damageTaken: 0,
      deaths: 0,
    };
  });

  let bossHp = boss.hp;
  const bossMaxHp = boss.hp;
  let bossShield = 0;
  let bossReflectUntil = 0;
  let bossEnrageStacks = 0;
  const bossState: { phase: 1 | 2 } = { phase: 1 };
  const getBossEffectiveAtk = () => boss.atk * (1 + bossEnrageStacks * 0.12);
  let bossNextBasicAt = boss.basicAttackInterval;
  const adds: RuntimeAdd[] = [];
  let addSeq = 1;

  const scheduledPatterns: ScheduledPattern[] = boss.patterns
    .filter((p) => !p.phase2Only)
    .map((p) => ({
      pattern: p,
      telegraphAt: Math.max(0.5, p.firstCast - p.telegraphSec),
      castAt: p.firstCast,
      telegraphAnnounced: false,
    }));

  const events: CombatEvent[] = [];
  const snapshots: ReplaySnapshot[] = [];
  const markers: FatalMarker[] = [];
  const encounteredPatternIds = new Set<string>();

  let busterTotal = 0;
  let busterShielded = 0;
  let silenceTotal = 0;
  let silenceCleansedFast = 0;
  let unshieldedBusterCount = 0;
  let silenceNeglectCount = 0;
  let nonTankBusterHits = 0;

  let currentTime = 0;
  let nextSnapshotTime = 0;

  const getAliveUnits = () => units.filter((u) => u.alive);
  const getTopAggroUnit = (): RuntimeUnit | undefined => {
    const alive = getAliveUnits();
    if (alive.length === 0) return undefined;
    return alive.reduce((a, b) => (b.aggro > a.aggro ? b : a));
  };
  const getSecondAggroUnit = (): RuntimeUnit | undefined => {
    const alive = getAliveUnits().sort((a, b) => b.aggro - a.aggro);
    return alive[1] ?? alive[0];
  };
  const getActiveTelegraph = (t: number) => {
    const active = scheduledPatterns
      .filter((sp) => sp.telegraphAnnounced && sp.castAt >= t)
      .sort((a, b) => a.castAt - b.castAt)[0];
    if (!active) return undefined;
    return {
      patternName: active.pattern.name,
      category: active.pattern.category,
      remainingSec: Math.max(0, Number((active.castAt - t).toFixed(1))),
      totalSec: active.pattern.telegraphSec,
    };
  };

  const recordSnapshot = (t: number) => {
    const top = getTopAggroUnit();
    snapshots.push({
      time: Number(t.toFixed(2)),
      bossHp: Math.max(0, Math.round(bossHp)),
      bossMaxHp,
      bossPhase: bossState.phase,
      bossTelegraph: getActiveTelegraph(t),
      adds: adds
        .filter((a) => a.alive)
        .map((a) => ({
          id: a.id,
          name: a.name,
          hp: Math.max(0, Math.round(a.hp)),
          maxHp: a.maxHp,
          alive: a.alive,
        })),
      party: units.map((u) => ({
        id: u.config.id,
        name: u.config.name,
        element: u.attackElement,
        defenseElement: u.defenseElement,
        hp: Math.max(0, Math.round(u.hp)),
        maxHp: u.maxHp,
        shield: Math.round(u.shield),
        alive: u.alive,
        aggro: Math.round(u.aggro),
        isTopAggro: top?.config.id === u.config.id,
        silencedSec: Math.max(0, Number((u.silencedUntil - t).toFixed(1))),
        dotTicksLeft: u.dotTicksLeft,
        totalDamage: Math.round(u.totalDamage),
        totalHeal: Math.round(u.totalHeal),
        skillCooldowns: u.config.equippedSkillIds.map((sid) => {
          const sk = resolveSkill(sid, craftedSkills);
          const totalSec = Math.max(1.2, sk.cooldown * (1 - u.stats.cdr));
          const remainingSec = Math.max(0, Number(((u.skillReadyAt[sid] ?? 0) - t).toFixed(1)));
          return {
            skillId: sid,
            name: sk.name,
            remainingSec,
            totalSec: Number(totalSec.toFixed(1)),
          };
        }),
      })),
    });
  };

  events.push({
    time: 0,
    type: 'start',
    actorId: boss.id,
    actorName: boss.name,
    targetIds: [],
    targetNames: [],
    message: `[출격 개시] ${boss.name} (시드 #${seed})와의 전투가 시작되었습니다.`,
  });
  recordSnapshot(0);
  nextSnapshotTime = SNAPSHOT_INTERVAL;

  const checkBossPhase = (t: number) => {
    if (bossState.phase === 1 && bossHp > 0 && bossHp / bossMaxHp <= boss.phase2HpRatio) {
      bossState.phase = 2;
      events.push({
        time: Number(t.toFixed(2)),
        type: 'phase2',
        actorId: boss.id,
        actorName: boss.name,
        targetIds: [],
        targetNames: [],
        message: `⚡ [페이즈 2 격노!] ${boss.name}의 패턴 주기가 가속되고 연계 콤보가 개방됩니다!`,
      });
      markers.push({
        time: Number(t.toFixed(2)),
        kind: 'phase2',
        icon: '⚡',
        label: '페이즈 2 격노',
        detail: `${boss.name} HP 50% 이하 도달 — 패턴 가속 및 연계 콤보 시작`,
      });
    }
  };

  const applyDamageToUnit = (
    target: RuntimeUnit,
    rawAmount: number,
    attackerElement: ElementType,
    sourceName: string,
    isBuster = false
  ): { dealt: number; absorbed: number; killed: boolean } => {
    const defMult = defenseMitigation(target.stats.def);
    const elMult = getElementIncomingMultiplier(target.defenseElement, attackerElement);
    const incoming = Math.max(1, Math.round(rawAmount * defMult * elMult));

    const hadShield = target.shield > 0;
    let absorbed = 0;
    let remaining = incoming;
    if (target.shield > 0) {
      absorbed = Math.round(Math.min(target.shield, remaining));
      target.shield = Math.max(0, Math.round(target.shield - absorbed));
      remaining = Math.max(0, Math.round(remaining - absorbed));
    }

    if (isBuster) {
      busterTotal++;
      // 파티 1번 슬롯(선봉 탱커)이 살아있는데 다른 대원이 버스터를 맞은 경우 어그로 이탈 감지
      if (units.length > 1 && units[0].alive && target.config.id !== units[0].config.id) {
        nonTankBusterHits++;
        markers.push({
          time: Number(currentTime.toFixed(2)),
          kind: 'aggro_loss',
          icon: '⚠️',
          label: `어그로 이탈 (${target.config.name})`,
          detail: `선봉 탱커 대신 ${target.config.name}이(가) 어그로 1위가 되어 ${sourceName}에 피격됨`,
        });
      }
      if (hadShield && absorbed >= incoming * 0.25) {
        busterShielded++;
      } else {
        unshieldedBusterCount++;
        markers.push({
          time: Number(currentTime.toFixed(2)),
          kind: 'unshielded_buster',
          icon: '💥',
          label: '방벽 없는 버스터 피격',
          detail: `${target.config.name}이(가) 방어막 없이 ${sourceName}(${incoming} 피해)에 직격당함`,
        });
      }
    }

    target.hp = Math.max(0, target.hp - remaining);
    target.damageTaken += remaining;

    // 피해 반사
    if (target.stats.reflect > 0 && remaining > 0 && bossHp > 0) {
      const refDmg = Math.round(remaining * target.stats.reflect);
      if (refDmg > 0) {
        bossHp = Math.max(0, bossHp - refDmg);
        target.totalDamage += refDmg;
      }
    }

    let killed = false;
    if (target.hp <= 0 && target.alive) {
      target.alive = false;
      target.deaths += 1;
      target.shield = 0;
      target.aggro = 0;
      target.dotTicksLeft = 0;
      killed = true;
      events.push({
        time: Number(currentTime.toFixed(2)),
        type: 'death',
        actorId: target.config.id,
        actorName: target.config.name,
        targetIds: [target.config.id],
        targetNames: [target.config.name],
        message: `💀 ${target.config.name}이(가) ${sourceName}에 쓰러졌습니다!`,
      });
      markers.push({
        time: Number(currentTime.toFixed(2)),
        kind: 'death',
        icon: '💀',
        label: `${target.config.name} 전투 불능`,
        detail: `${sourceName} 피격 후 HP 0 도달`,
      });
    }

    return { dealt: remaining, absorbed, killed };
  };

  const applyDamageToBoss = (attacker: RuntimeUnit, dmg: number, t: number): number => {
    let rem = dmg;
    if (bossShield > 0) {
      const abs = Math.min(bossShield, rem);
      bossShield = Math.max(0, Math.round(bossShield - abs));
      rem = Math.max(0, Math.round(rem - abs));
      if (bossShield === 0) {
        events.push({
          time: Number(t.toFixed(2)),
          type: 'interrupt',
          actorId: attacker.config.id,
          actorName: attacker.config.name,
          targetIds: [boss.id],
          targetNames: [boss.name],
          message: `💥 ${attacker.config.name}이(가) ${boss.name}의 보호막을 파괴했습니다!`,
        });
      }
    }
    if (rem > 0) {
      bossHp = Math.max(0, bossHp - rem);
    }
    // 반사 장막 활성 시 공격자에게 22% 피해 반사
    if (bossReflectUntil > t && attacker.alive && dmg > 0) {
      const refDmg = Math.max(1, Math.round(dmg * 0.22));
      applyDamageToUnit(attacker, refDmg, boss.element, '가시 장막 반사', false);
    }
    return dmg;
  };

  const evaluateCondition = (unit: RuntimeUnit, rule: ScriptRule, t: number): boolean => {
    const alive = getAliveUnits();
    let result = false;
    switch (rule.condition.type) {
      case 'always':
        result = true;
        break;
      case 'self_hp_below':
        result = (unit.hp / unit.maxHp) * 100 <= (rule.condition.threshold ?? 50);
        break;
      case 'ally_hp_below': {
        const lowest = alive.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a));
        result = (lowest.hp / lowest.maxHp) * 100 <= (rule.condition.threshold ?? 60);
        break;
      }
      case 'ally_dead':
        result = units.some((u) => !u.alive);
        break;
      case 'ally_silenced':
        result = alive.some((u) => u.silencedUntil > t);
        break;
      case 'ally_has_dot':
        result = alive.some((u) => u.dotTicksLeft > 0 || u.healBlockedUntil > t);
        break;
      case 'self_not_top_aggro': {
        const top = getTopAggroUnit();
        result = top !== undefined && top.config.id !== unit.config.id;
        break;
      }
      case 'self_is_top_aggro': {
        const top = getTopAggroUnit();
        result = top !== undefined && top.config.id === unit.config.id;
        break;
      }
      case 'boss_charging':
        result = scheduledPatterns.some((sp) => sp.telegraphAnnounced && sp.castAt >= t);
        break;
      case 'adds_alive':
        result = adds.some((a) => a.alive);
        break;
    }
    return rule.condition.negate ? !result : result;
  };

  const executeUnitAction = (unit: RuntimeUnit, t: number) => {
    // 침묵 중이면 행동 불가
    if (unit.silencedUntil > t) {
      if (unit.silenceStartAt !== null && t - unit.silenceStartAt >= 3.0) {
        silenceNeglectCount++;
        markers.push({
          time: Number(t.toFixed(2)),
          kind: 'silence_neglect',
          icon: '🔇',
          label: `${unit.config.name} 침묵 방치`,
          detail: `${unit.config.name}의 침묵이 3초 이상 해제되지 않아 스크립트가 마비됨`,
        });
        unit.silenceStartAt = null;
      }
      unit.nextActionTime = Math.min(unit.silencedUntil + 0.05, t + 1.0);
      return;
    }

    // 하향식(Top-Down) 스크립트 평가
    let chosenSkill: SkillDef = BASE_SKILLS.basic_attack;
    let chosenSlotIndex = 5;
    let chosenRuleText = '기본 공격 (고정)';

    for (let i = 0; i < unit.config.script.length; i++) {
      const rule = unit.config.script[i];
      if (!unit.config.equippedSkillIds.includes(rule.skillId)) continue;
      const readyAt = unit.skillReadyAt[rule.skillId] ?? 0;
      if (readyAt > t + 0.001) continue;
      if (evaluateCondition(unit, rule, t)) {
        chosenSkill = resolveSkill(rule.skillId, craftedSkills);
        chosenSlotIndex = i;
        chosenRuleText = formatRuleShort(rule, chosenSkill.name);
        break;
      }
    }

    const effectiveCd = Math.max(1.2, chosenSkill.cooldown * (1 - unit.stats.cdr));
    unit.skillReadyAt[chosenSkill.id] = t + effectiveCd;
    unit.nextActionTime = t + Math.min(effectiveCd, BASE_SKILLS.basic_attack.cooldown * (1 - unit.stats.cdr));

    const critProb = Math.min(0.95, unit.stats.critRate + chosenSkill.critBonus);
    const isCrit = rng.chance(critProb);
    const critMult = isCrit ? CRIT_MULTIPLIER : 1.0;
    const skillEl = chosenSkill.element !== 'none' ? chosenSkill.element : unit.attackElement;
    const baseStatAtk = chosenSkill.damageType === 'magical' ? unit.stats.mAtk : unit.stats.pAtk;
    const alive = getAliveUnits();

    if (chosenSkill.tag === 'damage' || chosenSkill.tag === 'taunt' || chosenSkill.tag === 'interrupt') {
      const aliveAdds = adds.filter((a) => a.alive);
      const { mult: elMult, relation } = getElementDamageMultiplier(skillEl, boss.element, unit.stats.elementAmp);

      if (chosenSkill.scope === 'aoe') {
        const targetsHit: string[] = [];
        const targetNames: string[] = [];
        let totalDealt = 0;

        // 잡몹 전부 타격
        for (const add of aliveAdds) {
          const dmg = Math.max(1, Math.round(baseStatAtk * chosenSkill.power * critMult));
          add.hp -= dmg;
          totalDealt += dmg;
          targetsHit.push(add.id);
          targetNames.push(add.name);
          if (add.hp <= 0) {
            add.alive = false;
            events.push({
              time: Number(t.toFixed(2)),
              type: 'add_die',
              actorId: unit.config.id,
              actorName: unit.config.name,
              targetIds: [add.id],
              targetNames: [add.name],
              message: `✨ ${unit.config.name}이(가) ${add.name}을(를) 처치했습니다!`,
            });
          }
        }

        // 보스 타격 (잡몹 남아있으면 60% 경감)
        const addProt = adds.some((a) => a.alive) ? BOSS_PROTECTED_BY_ADDS_MULT : 1.0;
        const bossDmg = Math.max(
          1,
          Math.round(baseStatAtk * chosenSkill.power * defenseMitigation(boss.def) * elMult * critMult * addProt)
        );
        applyDamageToBoss(unit, bossDmg, t);
        totalDealt += bossDmg;
        targetsHit.push(boss.id);
        targetNames.push(boss.name);

        unit.totalDamage += totalDealt;
        unit.aggro += totalDealt * chosenSkill.aggroMult;

        events.push({
          time: Number(t.toFixed(2)),
          type: 'skill',
          actorId: unit.config.id,
          actorName: unit.config.name,
          targetIds: targetsHit,
          targetNames,
          skillName: chosenSkill.name,
          skillTag: chosenSkill.tag,
          scriptSlotIndex: chosenSlotIndex,
          scriptRuleText: chosenRuleText,
          element: skillEl,
          amount: totalDealt,
          isCrit,
          elementRelation: relation,
          message: `${unit.config.name} → [${chosenSkill.name}] 광역 ${totalDealt} 피해${isCrit ? ' (치명타!)' : ''}`,
        });
      } else {
        // 단일 타격: 잡몹 있으면 잡몹 우선, 없으면 보스
        const addTarget = aliveAdds[0];
        if (addTarget && chosenSkill.tag !== 'taunt' && chosenSkill.tag !== 'interrupt') {
          const dmg = Math.max(1, Math.round(baseStatAtk * chosenSkill.power * critMult));
          addTarget.hp -= dmg;
          unit.totalDamage += dmg;
          unit.aggro += dmg * chosenSkill.aggroMult;
          events.push({
            time: Number(t.toFixed(2)),
            type: chosenSkill.id === 'basic_attack' ? 'basic_attack' : 'skill',
            actorId: unit.config.id,
            actorName: unit.config.name,
            targetIds: [addTarget.id],
            targetNames: [addTarget.name],
            skillName: chosenSkill.name,
            skillTag: chosenSkill.tag,
            scriptSlotIndex: chosenSlotIndex,
            scriptRuleText: chosenRuleText,
            element: skillEl,
            amount: dmg,
            isCrit,
            message: `${unit.config.name} → ${addTarget.name}에게 [${chosenSkill.name}] ${dmg} 피해`,
          });
          if (addTarget.hp <= 0) {
            addTarget.alive = false;
            events.push({
              time: Number(t.toFixed(2)),
              type: 'add_die',
              actorId: unit.config.id,
              actorName: unit.config.name,
              targetIds: [addTarget.id],
              targetNames: [addTarget.name],
              message: `✨ ${unit.config.name}이(가) ${addTarget.name}을(를) 처치했습니다!`,
            });
          }
        } else {
          const addProt = aliveAdds.length > 0 ? BOSS_PROTECTED_BY_ADDS_MULT : 1.0;
          const dmg = Math.max(
            1,
            Math.round(baseStatAtk * chosenSkill.power * defenseMitigation(boss.def) * elMult * critMult * addProt)
          );
          applyDamageToBoss(unit, dmg, t);
          unit.totalDamage += dmg;

          if (chosenSkill.tag === 'taunt') {
            const top = getTopAggroUnit();
            const scaleBonus = Math.max(120, Math.round((top?.aggro ?? 0) * 0.18) + Math.round(dmg * 4.0));
            unit.aggro = Math.max(unit.aggro + scaleBonus, (top?.aggro ?? 0) + scaleBonus);
          } else {
            unit.aggro += dmg * chosenSkill.aggroMult;
          }

          if (chosenSkill.tag === 'interrupt') {
            // 전조 중인 보스 패턴 3.5초 지연
            const active = scheduledPatterns
              .filter((sp) => sp.telegraphAnnounced && sp.castAt > t)
              .sort((a, b) => a.castAt - b.castAt)[0];
            if (active) {
              active.castAt += 3.5;
              events.push({
                time: Number(t.toFixed(2)),
                type: 'interrupt',
                actorId: unit.config.id,
                actorName: unit.config.name,
                targetIds: [boss.id],
                targetNames: [boss.name],
                skillName: chosenSkill.name,
                skillTag: 'interrupt',
                scriptSlotIndex: chosenSlotIndex,
                scriptRuleText: chosenRuleText,
                amount: dmg,
                message: `⚡ ${unit.config.name}의 [${chosenSkill.name}]! ${boss.name}의 '${active.pattern.name}' 시전을 3.5초 지연시켰습니다!`,
              });
            } else {
              events.push({
                time: Number(t.toFixed(2)),
                type: 'skill',
                actorId: unit.config.id,
                actorName: unit.config.name,
                targetIds: [boss.id],
                targetNames: [boss.name],
                skillName: chosenSkill.name,
                skillTag: 'interrupt',
                scriptSlotIndex: chosenSlotIndex,
                scriptRuleText: chosenRuleText,
                element: skillEl,
                amount: dmg,
                isCrit,
                elementRelation: relation,
                message: `${unit.config.name} → [${chosenSkill.name}] ${dmg} 피해`,
              });
            }
          } else {
            events.push({
              time: Number(t.toFixed(2)),
              type: chosenSkill.id === 'basic_attack' ? 'basic_attack' : 'skill',
              actorId: unit.config.id,
              actorName: unit.config.name,
              targetIds: [boss.id],
              targetNames: [boss.name],
              skillName: chosenSkill.name,
              skillTag: chosenSkill.tag,
              scriptSlotIndex: chosenSlotIndex,
              scriptRuleText: chosenRuleText,
              element: skillEl,
              amount: dmg,
              isCrit,
              elementRelation: relation,
              message: `${unit.config.name} → [${chosenSkill.name}] ${dmg} 피해${isCrit ? ' (치명타!)' : ''}${chosenSkill.tag === 'taunt' ? ' [어그로 확보!]' : ''}`,
            });
          }
        }
      }
      checkBossPhase(t);
    } else if (chosenSkill.tag === 'deaggro') {
      const shieldAmount = Math.round(baseStatAtk * chosenSkill.power * 0.8);
      if (chosenSkill.scope === 'aoe') {
        const nonTanks = alive.filter((_, i) => i > 0);
        const targets = nonTanks.length > 0 ? nonTanks : [unit];
        for (const target of targets) {
          target.aggro = Math.max(0, Math.round(target.aggro * 0.6));
        }
        events.push({
          time: Number(t.toFixed(2)),
          type: 'shield',
          actorId: unit.config.id,
          actorName: unit.config.name,
          targetIds: targets.map((x) => x.config.id),
          targetNames: targets.map((x) => x.config.name),
          skillName: chosenSkill.name,
          skillTag: 'deaggro',
          scriptSlotIndex: chosenSlotIndex,
          scriptRuleText: chosenRuleText,
          element: skillEl,
          message: `🌫️ ${unit.config.name} → [${chosenSkill.name}] 후방 아군 어그로 40% 감소!`,
        });
      } else {
        unit.aggro = Math.max(0, Math.round(unit.aggro * 0.45));
        unit.shield = Math.round(Math.min(unit.maxHp * 0.85, unit.shield + shieldAmount));
        events.push({
          time: Number(t.toFixed(2)),
          type: 'shield',
          actorId: unit.config.id,
          actorName: unit.config.name,
          targetIds: [unit.config.id],
          targetNames: [unit.config.name],
          skillName: chosenSkill.name,
          skillTag: 'deaggro',
          scriptSlotIndex: chosenSlotIndex,
          scriptRuleText: chosenRuleText,
          element: skillEl,
          amount: shieldAmount,
          message: `🌫️ ${unit.config.name} → [${chosenSkill.name}] 위협수치 -55% & 방어막 +${shieldAmount}`,
        });
      }
    } else if (chosenSkill.tag === 'shield') {
      const shieldAmount = Math.round(baseStatAtk * chosenSkill.power * (1 + unit.stats.healBonus) * critMult);
      const targets = chosenSkill.scope === 'aoe' ? alive : [unit];
      for (const target of targets) {
        target.shield = Math.round(Math.min(target.maxHp * 0.85, target.shield + shieldAmount));
      }
      unit.aggro += shieldAmount * chosenSkill.aggroMult * 0.5;
      events.push({
        time: Number(t.toFixed(2)),
        type: 'shield',
        actorId: unit.config.id,
        actorName: unit.config.name,
        targetIds: targets.map((x) => x.config.id),
        targetNames: targets.map((x) => x.config.name),
        skillName: chosenSkill.name,
        skillTag: 'shield',
        scriptSlotIndex: chosenSlotIndex,
        scriptRuleText: chosenRuleText,
        element: skillEl,
        amount: shieldAmount,
        message: `🛡️ ${unit.config.name} → [${chosenSkill.name}] 방어막 +${shieldAmount}`,
      });
    } else if (chosenSkill.tag === 'heal') {
      const deadUnit = units.find((u) => !u.alive);
      if (chosenSkill.canRevive && deadUnit) {
        const reviveHp = Math.min(
          deadUnit.maxHp,
          Math.max(25, Math.round(baseStatAtk * chosenSkill.power * (1 + unit.stats.healBonus)))
        );
        deadUnit.alive = true;
        deadUnit.hp = reviveHp;
        deadUnit.nextActionTime = t + 1.0; // 사망 시 잔여 쿨타임 유지
        unit.totalHeal += reviveHp;
        unit.aggro += reviveHp * 0.8;
        events.push({
          time: Number(t.toFixed(2)),
          type: 'revive',
          actorId: unit.config.id,
          actorName: unit.config.name,
          targetIds: [deadUnit.config.id],
          targetNames: [deadUnit.config.name],
          skillName: chosenSkill.name,
          skillTag: 'heal',
          scriptSlotIndex: chosenSlotIndex,
          scriptRuleText: chosenRuleText,
          amount: reviveHp,
          message: `🌟 ${unit.config.name}이(가) [${chosenSkill.name}]으로 ${deadUnit.config.name}을(를) 부활시켰습니다! (HP ${reviveHp})`,
        });
      } else {
        const healAmount = Math.round(baseStatAtk * chosenSkill.power * (1 + unit.stats.healBonus) * critMult);
        const targets =
          chosenSkill.scope === 'aoe'
            ? alive
            : [alive.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a))];
        let totalHealed = 0;
        for (const target of targets) {
          const before = target.hp;
          const healMult = target.healBlockedUntil > t ? 0.25 : 1.0; // 회복 억제 시 치유량 75% 감소
          target.hp = Math.min(target.maxHp, target.hp + Math.round(healAmount * healMult));
          totalHealed += target.hp - before;
        }
        unit.totalHeal += totalHealed;
        unit.aggro += totalHealed * chosenSkill.aggroMult;
        events.push({
          time: Number(t.toFixed(2)),
          type: 'heal',
          actorId: unit.config.id,
          actorName: unit.config.name,
          targetIds: targets.map((x) => x.config.id),
          targetNames: targets.map((x) => x.config.name),
          skillName: chosenSkill.name,
          skillTag: 'heal',
          scriptSlotIndex: chosenSlotIndex,
          scriptRuleText: chosenRuleText,
          element: skillEl,
          amount: healAmount,
          isCrit,
          message: `💚 ${unit.config.name} → [${chosenSkill.name}] ${targets.length > 1 ? '전원' : targets[0].config.name} +${healAmount} 치유`,
        });
      }
    } else if (chosenSkill.tag === 'cleanse') {
      const cleansedNames: string[] = [];
      for (const ally of alive) {
        if (ally.silencedUntil > t || ally.dotTicksLeft > 0 || ally.healBlockedUntil > t) {
          if (ally.silencedUntil > t && ally.silenceStartAt !== null && t - ally.silenceStartAt <= 2.5) {
            silenceCleansedFast++;
          }
          ally.silencedUntil = 0;
          ally.silenceStartAt = null;
          ally.healBlockedUntil = 0;
          ally.dotTicksLeft = 0;
          ally.nextDotTime = Infinity;
          cleansedNames.push(ally.config.name);
        }
      }
      events.push({
        time: Number(t.toFixed(2)),
        type: 'cleanse',
        actorId: unit.config.id,
        actorName: unit.config.name,
        targetIds: alive.map((x) => x.config.id),
        targetNames: cleansedNames.length ? cleansedNames : alive.map((x) => x.config.name),
        skillName: chosenSkill.name,
        skillTag: 'cleanse',
        scriptSlotIndex: chosenSlotIndex,
        scriptRuleText: chosenRuleText,
        message: `✨ ${unit.config.name} → [${chosenSkill.name}] ${cleansedNames.length ? cleansedNames.join(', ') + ' 디버프 해제!' : '상태 정화'}`,
      });
    }
  };

  const executeBossPattern = (sp: ScheduledPattern, t: number) => {
    const p = sp.pattern;
    encounteredPatternIds.add(p.id);
    const alive = getAliveUnits();
    if (alive.length === 0) return;

    if (p.category === 'single_buster') {
      const target = getTopAggroUnit();
      if (target) {
        const res = applyDamageToUnit(target, getBossEffectiveAtk() * p.powerMult, boss.element, p.name, true);
        events.push({
          time: Number(t.toFixed(2)),
          type: 'boss_skill',
          actorId: boss.id,
          actorName: boss.name,
          targetIds: [target.config.id],
          targetNames: [target.config.name],
          skillName: p.name,
          element: boss.element,
          amount: res.dealt,
          absorbed: res.absorbed,
          message: `🔥 ${boss.name} [${p.name}] → ${target.config.name}에게 ${res.dealt} 피해${res.absorbed > 0 ? ` (방벽 ${res.absorbed} 흡수!)` : ''}`,
        });
      }
    } else if (p.category === 'aoe_threat') {
      let totalDealt = 0;
      for (const u of [...alive]) {
        const res = applyDamageToUnit(u, getBossEffectiveAtk() * p.powerMult, boss.element, p.name, false);
        totalDealt += res.dealt;
      }
      events.push({
        time: Number(t.toFixed(2)),
        type: 'boss_skill',
        actorId: boss.id,
        actorName: boss.name,
        targetIds: alive.map((u) => u.config.id),
        targetNames: alive.map((u) => u.config.name),
        skillName: p.name,
        element: boss.element,
        amount: Math.round(totalDealt / Math.max(1, alive.length)),
        message: `💥 ${boss.name} 광역 [${p.name}] 발동! 파티 전원 피격`,
      });

      // 페이즈 2 연계 콤보 스케줄링
      if (bossState.phase === 2 && p.comboFollowupId) {
        const follow = boss.patterns.find((x) => x.id === p.comboFollowupId);
        if (follow) {
          const delay = p.comboDelaySec ?? 2.2;
          scheduledPatterns.push({
            pattern: follow,
            telegraphAt: t + 0.1,
            castAt: t + delay,
            telegraphAnnounced: false,
          });
        }
      }
    } else if (p.category === 'silence_cc') {
      const target = getSecondAggroUnit();
      if (target) {
        const res = applyDamageToUnit(target, boss.atk * p.powerMult, boss.element, p.name, false);
        if (target.alive && !rng.chance(target.stats.debuffResist)) {
          silenceTotal++;
          target.silencedUntil = t + (p.statusDuration ?? 5.0);
          target.silenceStartAt = t;
        }
        events.push({
          time: Number(t.toFixed(2)),
          type: 'boss_skill',
          actorId: boss.id,
          actorName: boss.name,
          targetIds: [target.config.id],
          targetNames: [target.config.name],
          skillName: p.name,
          element: boss.element,
          amount: res.dealt,
          message: `🔇 ${boss.name} [${p.name}] → ${target.config.name}에게 ${res.dealt} 피해 + 침묵 부여!`,
        });
      }
    } else if (p.category === 'dot_env') {
      const target = rng.pick(alive);
      target.dotTicksLeft = p.dotTicks ?? 3;
      target.dotDamage = boss.atk * p.powerMult;
      target.nextDotTime = t + 4.0;
      events.push({
        time: Number(t.toFixed(2)),
        type: 'boss_skill',
        actorId: boss.id,
        actorName: boss.name,
        targetIds: [target.config.id],
        targetNames: [target.config.name],
        skillName: p.name,
        element: boss.element,
        message: `❄️ ${boss.name} [${p.name}] → ${target.config.name}에게 지속 피해(DOT) 부여!`,
      });
    } else if (p.category === 'summon') {
      const count = p.summonCount ?? 2;
      const aliveAddCount = adds.filter((a) => a.alive).length;
      const spawnable = Math.max(0, 3 - aliveAddCount);
      const actual = Math.min(count, spawnable);
      for (let i = 0; i < actual; i++) {
        const addHp = Math.round(bossMaxHp * 0.085);
        adds.push({
          id: `add_${addSeq}`,
          name: `그림자 하수인 #${addSeq}`,
          hp: addHp,
          maxHp: addHp,
          atk: Math.round(boss.atk * 0.42),
          alive: true,
          nextAttackTime: t + 3.0 + i * 0.6,
        });
        addSeq++;
      }
      events.push({
        time: Number(t.toFixed(2)),
        type: 'summon',
        actorId: boss.id,
        actorName: boss.name,
        targetIds: [],
        targetNames: [],
        skillName: p.name,
        message: `👾 ${boss.name} [${p.name}]! 하수인 ${actual}체 소환 (생존 시 본체 피해 60% 경감!)`,
      });
    } else if (p.category === 'aggro_reset') {
      const top = getTopAggroUnit();
      if (top) {
        const res = applyDamageToUnit(top, boss.atk * p.powerMult, boss.element, p.name, false);
        top.aggro = Math.round(top.aggro * 0.25); // 탱커 어그로 75% 급감!
        events.push({
          time: Number(t.toFixed(2)),
          type: 'boss_skill',
          actorId: boss.id,
          actorName: boss.name,
          targetIds: [top.config.id],
          targetNames: [top.config.name],
          skillName: p.name,
          element: boss.element,
          amount: res.dealt,
          message: `🌀 ${boss.name} [${p.name}] → ${top.config.name}의 위협수치 75% 급감! (즉시 도발·은신 대응 필요)`,
        });
        // 연계 콤보(위협 파쇄 직후 처형 버스터)
        if (p.comboFollowupId) {
          const follow = boss.patterns.find((x) => x.id === p.comboFollowupId);
          if (follow) {
            scheduledPatterns.push({
              pattern: follow,
              telegraphAt: t + 0.1,
              castAt: t + (p.comboDelaySec ?? 2.6),
              telegraphAnnounced: false,
            });
          }
        }
      }
    } else if (p.category === 'heal_block') {
      const dur = p.statusDuration ?? 7.0;
      for (const u of [...alive]) {
        applyDamageToUnit(u, boss.atk * p.powerMult, boss.element, p.name, false);
        if (u.alive && !rng.chance(u.stats.debuffResist)) {
          u.healBlockedUntil = t + dur;
        }
      }
      events.push({
        time: Number(t.toFixed(2)),
        type: 'boss_skill',
        actorId: boss.id,
        actorName: boss.name,
        targetIds: alive.map((u) => u.config.id),
        targetNames: alive.map((u) => u.config.name),
        skillName: p.name,
        element: boss.element,
        message: `🩸 ${boss.name} [${p.name}] → 파티 전원 ${dur}초간 회복 억제(치유 -75%) 부여!`,
      });
    } else if (p.category === 'shield_phase') {
      const shieldRatio = p.powerMult > 0 ? p.powerMult : 0.12;
      const sh = Math.round(bossMaxHp * shieldRatio);
      bossShield = Math.round(bossShield + sh);
      for (const u of [...alive]) {
        applyDamageToUnit(u, getBossEffectiveAtk() * 0.75, boss.element, p.name, false);
      }
      events.push({
        time: Number(t.toFixed(2)),
        type: 'boss_skill',
        actorId: boss.id,
        actorName: boss.name,
        targetIds: [boss.id],
        targetNames: [boss.name],
        skillName: p.name,
        element: boss.element,
        amount: sh,
        message: `🛡️ ${boss.name} [${p.name}] → 보호막 ${sh} 전개 + 충격파! 집중 화력으로 파괴하세요!`,
      });
    } else if (p.category === 'damage_reflect') {
      const dur = p.statusDuration ?? 5.5;
      bossReflectUntil = t + dur;
      events.push({
        time: Number(t.toFixed(2)),
        type: 'boss_skill',
        actorId: boss.id,
        actorName: boss.name,
        targetIds: [boss.id],
        targetNames: [boss.name],
        skillName: p.name,
        element: boss.element,
        message: `🌵 ${boss.name} [${p.name}] → ${dur}초간 가시 장막 전개 (피격 피해 22% 반사)!`,
      });
    } else if (p.category === 'enrage_stack') {
      bossEnrageStacks += 1;
      for (const u of [...alive]) {
        applyDamageToUnit(u, getBossEffectiveAtk() * (p.powerMult || 1.0), boss.element, p.name, false);
      }
      events.push({
        time: Number(t.toFixed(2)),
        type: 'boss_skill',
        actorId: boss.id,
        actorName: boss.name,
        targetIds: alive.map((u) => u.config.id),
        targetNames: alive.map((u) => u.config.name),
        skillName: p.name,
        element: boss.element,
        message: `💢 ${boss.name} [${p.name}] → 광폭화 ${bossEnrageStacks}중첩 (공격력 +${bossEnrageStacks * 12}%)!`,
      });
    }

    // 다음 주기 재스케줄 (일회성 콤보가 아닌 정규 패턴인 경우)
    const isRegular = boss.patterns.some((x) => x.id === p.id) && scheduledPatterns.filter((x) => x.pattern.id === p.id).length === 1;
    if (isRegular) {
      const interval = p.interval * (bossState.phase === 2 ? boss.phase2CooldownMult : 1.0);
      sp.castAt = t + interval;
      sp.telegraphAt = sp.castAt - p.telegraphSec;
      sp.telegraphAnnounced = false;
    } else {
      sp.castAt = Infinity;
      sp.telegraphAt = Infinity;
    }
  };

  // ── 메인 이벤트 루프 ──────────────────────────────────────────
  let guard = 0;
  while (bossHp > 0 && getAliveUnits().length > 0 && currentTime < MAX_COMBAT_TIME && guard < 4000) {
    guard++;

    // 다음 이벤트 시각 탐색
    let nextT = nextSnapshotTime;
    if (bossNextBasicAt < nextT) nextT = bossNextBasicAt;

    for (const sp of scheduledPatterns) {
      if (!sp.telegraphAnnounced && sp.telegraphAt < nextT) nextT = sp.telegraphAt;
      if (sp.castAt < nextT) nextT = sp.castAt;
    }
    for (const u of units) {
      if (!u.alive) continue;
      if (u.nextActionTime < nextT) nextT = u.nextActionTime;
      if (u.dotTicksLeft > 0 && u.nextDotTime < nextT) nextT = u.nextDotTime;
    }
    for (const a of adds) {
      if (a.alive && a.nextAttackTime < nextT) nextT = a.nextAttackTime;
    }

    if (nextT > MAX_COMBAT_TIME) {
      currentTime = MAX_COMBAT_TIME;
      break;
    }
    currentTime = nextT;

    // 1. 보스 전조 예고
    for (const sp of scheduledPatterns) {
      if (!sp.telegraphAnnounced && sp.telegraphAt <= currentTime + 0.001) {
        sp.telegraphAnnounced = true;
        events.push({
          time: Number(currentTime.toFixed(2)),
          type: 'boss_telegraph',
          actorId: boss.id,
          actorName: boss.name,
          targetIds: [],
          targetNames: [],
          skillName: sp.pattern.name,
          message: `⚠️ [전조] ${boss.name}이(가) '${sp.pattern.name}' 시전을 준비합니다! (${sp.pattern.telegraphSec}초 후)`,
        });
      }
    }

    // 2. 아군 이벤트 틱 (파티 슬롯 순차 처리로 결정론 보장)
    for (const u of units) {
      if (!u.alive) continue;
      if (u.dotTicksLeft > 0 && u.nextDotTime <= currentTime + 0.001) {
        const res = applyDamageToUnit(u, u.dotDamage, boss.element, '지속 피해(DOT)', false);
        u.dotTicksLeft -= 1;
        u.nextDotTime = u.dotTicksLeft > 0 ? currentTime + 4.0 : Infinity;
        events.push({
          time: Number(currentTime.toFixed(2)),
          type: 'dot_tick',
          actorId: boss.id,
          actorName: boss.name,
          targetIds: [u.config.id],
          targetNames: [u.config.name],
          amount: res.dealt,
          message: `❄️ ${u.config.name} 지속 피해 -${res.dealt}`,
        });
      }
      if (u.alive && bossHp > 0 && u.nextActionTime <= currentTime + 0.001) {
        executeUnitAction(u, currentTime);
      }
    }

    // 3. 보스 패턴 및 평타
    if (bossHp > 0 && getAliveUnits().length > 0) {
      for (const sp of [...scheduledPatterns]) {
        if (sp.castAt <= currentTime + 0.001) {
          executeBossPattern(sp, currentTime);
        }
      }
      if (bossNextBasicAt <= currentTime + 0.001 && getAliveUnits().length > 0) {
        const target = getTopAggroUnit();
        if (target) {
          const res = applyDamageToUnit(target, boss.atk, boss.element, '평타', false);
          events.push({
            time: Number(currentTime.toFixed(2)),
            type: 'boss_basic',
            actorId: boss.id,
            actorName: boss.name,
            targetIds: [target.config.id],
            targetNames: [target.config.name],
            amount: res.dealt,
            absorbed: res.absorbed,
            message: `${boss.name} 평타 → ${target.config.name} (-${res.dealt}${res.absorbed > 0 ? `, 흡수 ${res.absorbed}` : ''})`,
          });
        }
        bossNextBasicAt = currentTime + boss.basicAttackInterval * (bossState.phase === 2 ? 0.85 : 1.0);
      }
    }

    // 4. 잡몹 공격
    if (bossHp > 0 && getAliveUnits().length > 0) {
      for (const add of adds) {
        if (add.alive && add.nextAttackTime <= currentTime + 0.001) {
          const target = getTopAggroUnit();
          if (target) {
            const res = applyDamageToUnit(target, add.atk, 'none', add.name, false);
            events.push({
              time: Number(currentTime.toFixed(2)),
              type: 'add_attack',
              actorId: add.id,
              actorName: add.name,
              targetIds: [target.config.id],
              targetNames: [target.config.name],
              amount: res.dealt,
              message: `${add.name} → ${target.config.name} (-${res.dealt})`,
            });
          }
          add.nextAttackTime = currentTime + 3.2;
        }
      }
    }

    // 5. 스냅샷 기록
    if (currentTime >= nextSnapshotTime - 0.001) {
      recordSnapshot(currentTime);
      nextSnapshotTime += SNAPSHOT_INTERVAL;
    }
  }

  // 최종 스냅샷 & 종료 이벤트
  recordSnapshot(currentTime);
  const victory = bossHp <= 0;
  events.push({
    time: Number(currentTime.toFixed(2)),
    type: victory ? 'victory' : 'defeat',
    actorId: boss.id,
    actorName: boss.name,
    targetIds: [],
    targetNames: [],
    message: victory
      ? `🏆 [작전 성공!] ${boss.name}을(를) ${currentTime.toFixed(1)}초 만에 격파했습니다!`
      : `💀 [작전 실패] 파티가 전멸하거나 제한 시간에 도달했습니다.`,
  });

  // ── 전술 등급(S/A/B/C/F) & 제약 챌린지 판정 ────────────────────
  const deathsCount = units.reduce((acc, u) => acc + u.deaths, 0);
  const gimmickCounterRate =
    busterTotal + silenceTotal === 0
      ? 1
      : (busterShielded + silenceCleansedFast) / (busterTotal + silenceTotal);

  let rankScore = 0;
  let rank: TacticalRank = 'F';
  const completedChallengeIds: string[] = [];

  if (victory) {
    rankScore = 60;
    if (deathsCount === 0) rankScore += 20;
    else if (deathsCount === 1) rankScore += 8;
    if (currentTime <= boss.targetTimeSec) rankScore += 12;
    else if (currentTime <= boss.targetTimeSec * 1.2) rankScore += 6;
    rankScore += Math.round(gimmickCounterRate * 8);

    if (rankScore >= 92) rank = 'S';
    else if (rankScore >= 80) rank = 'A';
    else if (rankScore >= 68) rank = 'B';
    else rank = 'C';

    const weakEl = getWeakElementAgainst(boss.element);
    for (const ch of boss.challenges) {
      if (ch.type === 'max_party_size' && partyConfigs.length <= ch.value) {
        completedChallengeIds.push(ch.id);
      } else if (ch.type === 'speed_clear' && currentTime <= ch.value) {
        completedChallengeIds.push(ch.id);
      } else if (ch.type === 'no_death' && deathsCount === 0) {
        completedChallengeIds.push(ch.id);
      } else if (ch.type === 'counter_element' && weakEl) {
        const weakCount = units.filter((u) => u.attackElement === weakEl || u.defenseElement === weakEl).length;
        if (weakCount >= ch.value) completedChallengeIds.push(ch.id);
      }
    }
  }

  // ── 블랙박스 자동 패인 진단기 ─────────────────────────────────
  const diagnoses: TacticalDiagnosis[] = [];

  // 1) 브론/탱커의 방벽 슬롯 우선순위 문제 감지 (FTUE 핵심 진단 포함!)
  for (const u of units) {
    const alwaysIdx = u.config.script.findIndex((r) => r.condition.type === 'always');
    const shieldIdx = u.config.script.findIndex((r) => {
      const sk = resolveSkill(r.skillId, craftedSkills);
      return sk.tag === 'shield';
    });
    if (alwaysIdx !== -1 && shieldIdx !== -1 && shieldIdx > alwaysIdx) {
      diagnoses.push({
        severity: 'critical',
        time: markers.find((m) => m.kind === 'unshielded_buster')?.time,
        title: `${u.config.name}의 방어막 스크립트가 공격 줄에 가로막혔습니다`,
        suggestion: `'항상 실행'(${alwaysIdx + 1}번 슬롯)보다 아래에 있는 방어막(${shieldIdx + 1}번 슬롯)을 1~2번 슬롯으로 끌어올리면 보스 강공격을 완벽히 막아낼 수 있습니다.`,
      });
    }
  }

  if (unshieldedBusterCount > 0 && diagnoses.length === 0) {
    diagnoses.push({
      severity: 'critical',
      time: markers.find((m) => m.kind === 'unshielded_buster')?.time,
      title: `방어막 없이 보스 버스터에 ${unshieldedBusterCount}회 직격`,
      suggestion: `탱커의 '보스 강공격 전조 중 → 수호의 방벽' 조건을 최상단 슬롯에 배치하거나 방어 장비를 보강하세요.`,
    });
  }

  if (nonTankBusterHits > 0) {
    diagnoses.push({
      severity: 'warning',
      time: markers.find((m) => m.kind === 'aggro_loss')?.time,
      title: `비탱커 대원이 어그로를 가져가 버스터에 ${nonTankBusterHits}회 피격`,
      suggestion: `탱커의 도발 우선순위를 높이거나, 딜러·힐러에게 '자신이 어그로 1위임 → 은신의 베일(#위협완화)'을 배치해 어그로를 낮추세요.`,
    });
  }

  if (silenceNeglectCount > 0) {
    diagnoses.push({
      severity: 'warning',
      time: markers.find((m) => m.kind === 'silence_neglect')?.time,
      title: `침묵 상태가 3초 이상 방치됨 (${silenceNeglectCount}회)`,
      suggestion: `지원 캐릭터에 '침묵 걸린 아군 존재 → 정화의 숨결'을 1번 슬롯에 배치해 마비를 즉시 해제하세요.`,
    });
  }

  const weakEl = getWeakElementAgainst(boss.element);
  if (weakEl && !victory) {
    const weakMembers = units.filter((u) => u.attackElement === weakEl || u.defenseElement === weakEl);
    if (weakMembers.length > 0) {
      diagnoses.push({
        severity: 'warning',
        title: `역상성 대원 출격 감지 (${weakMembers.map((m) => m.config.name).join(', ')})`,
        suggestion: `원소 대장간에서 상성 우위 속성 무기/방어구를 제작해 장착하면 받는 피해 -30%, 가하는 피해 +30% 보정을 얻습니다.`,
      });
    }
  }

  if (victory && diagnoses.length === 0) {
    diagnoses.push({
      severity: 'tip',
      title: `전술 각인 정상 작동! (등급 ${rank} · 기믹 대응률 ${Math.round(gimmickCounterRate * 100)}%)`,
      suggestion:
        rank === 'S'
          ? `완벽한 작전입니다! 보스 제약 챌린지나 다음 티어 균열, 또는 전술 코드 공유에 도전해보세요.`
          : `노데스 또는 목표 시간(${boss.targetTimeSec}초) 이내 격파를 노리면 S등급을 달성할 수 있습니다.`,
    });
  }

  return {
    seed,
    bossId: boss.id,
    victory,
    durationSec: Number(currentTime.toFixed(1)),
    rank,
    rankScore,
    deathsCount,
    gimmickCounterRate,
    completedChallengeIds,
    encounteredPatternIds: Array.from(encounteredPatternIds),
    events,
    snapshots,
    markers: markers.slice(0, 12),
    diagnoses,
    partySummary: units.map((u) => ({
      id: u.config.id,
      name: u.config.name,
      element: u.attackElement,
      totalDamage: Math.round(u.totalDamage),
      totalHeal: Math.round(u.totalHeal),
      damageTaken: Math.round(u.damageTaken),
      deaths: u.deaths,
      aliveAtEnd: u.alive,
    })),
  };
}
