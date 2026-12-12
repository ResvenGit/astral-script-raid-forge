// ─────────────────────────────────────────────────────────────
// 아스트라 기공단: 전술각인 (ASTRAL SCRIPT: RAID FORGE)
// 메인 진입점 — 실전 레이드 vs 시뮬레이션 샌드박스(격리·초기화·실계정 반영)
// ─────────────────────────────────────────────────────────────

import './ui/styles.css';
import { sfx } from './audio/sfx';
import { decodeBlueprint } from './core/blueprint';
import { runCombatSimulation } from './core/combatEngine';
import {
  BASE_SKILLS,
  BOSSES,
  BOSS_STAGE_GROUP_LABELS,
  BOSS_STAGE_GROUP_ORDER,
  getBossUnlockHint,
  getMaterialDisplayName,
  GRADE_LABELS,
  isBossUnlocked,
  MAX_LEVEL,
} from './core/data/gameData';
import { ELEMENT_COLORS, ELEMENT_ICONS, ELEMENT_LABELS } from './core/elements';
import { generateRandomSeed, SeededRNG } from './core/rng';
import { generateBossRewards, grantXpToCharacter, mergeMaterials } from './core/stats';
import { createInitialSaveState, loadSaveState, persistSaveState, resetSaveState } from './core/storage';
import type { CombatResult, MaterialItem, ReplaySnapshot, SaveState, TacticalRank } from './core/types';
import { ArenaRenderer } from './render/arenaRenderer';
import { helpButtonHtml, initGlobalHelpTips } from './ui/helpTip';
import { renderBestiaryTab } from './ui/tabs/bestiaryTab';
import { renderForgeTab } from './ui/tabs/forgeTab';
import { renderRosterTab } from './ui/tabs/rosterTab';

type TabId = 'raid' | 'roster' | 'forge' | 'bestiary';
type RaidMode = 'live' | 'replay';

interface SimSession {
  kind: 'live_sandbox' | 'isolated_sandbox';
  reason: string;
  baseRevision: number;
  initialSnapshot: SaveState;
  workingState: SaveState;
  dirty: boolean;
}

let realState: SaveState = loadSaveState();
let simSession: SimSession | null = null;
sfx.enabled = realState.soundEnabled;

let activeTab: TabId = 'raid';
let raidMode: RaidMode = 'live';

// 실전 레이드 상태
let liveResult: CombatResult | null = null;
let liveFinished = false;
let livePendingPartyIds: string[] = [];
let liveSpeed = 1;
let lastRewards: MaterialItem[] = [];
let lastResetStoneDropped = false;
let lastXpBooksDropped = 0;
let lastLeveledUpNames: string[] = [];
let batchRepeatCount = 5;
let lastBatchSummaryText = '';

// 전술 시뮬레이션(모의전) 상태
let replayResult: CombatResult | null = null;
let replaySeedInput = '';
let replayBossId = realState.selectedBossId;
let replaySpeed = 1;

let renderer: ArenaRenderer | null = null;
let toastTimer: number | null = null;

const RANK_ORDER: Record<TacticalRank, number> = { F: 0, C: 1, B: 2, A: 3, S: 4 };

function cloneState<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function getActiveState(): SaveState {
  return simSession ? simSession.workingState : realState;
}

function showToast(msg: string): void {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 3600);
}

function saveAndRender(toastMsg?: string): void {
  if (simSession) {
    simSession.dirty = true;
  } else {
    realState.stateRevision += 1;
    persistSaveState(realState);
  }
  renderApp();
  if (toastMsg) showToast(toastMsg);
}

/** 내 현재 계정 스냅샷으로 시뮬레이션 샌드박스 진입 (반영 가능 세션) */
function enterLiveSandbox(seed?: number, bossId?: string): void {
  if (!simSession || simSession.kind !== 'live_sandbox') {
    const snap = cloneState(realState);
    simSession = {
      kind: 'live_sandbox',
      reason: `내 계정(${realState.accountId} · rev #${realState.stateRevision}) 기준`,
      baseRevision: realState.stateRevision,
      initialSnapshot: cloneState(snap),
      workingState: snap,
      dirty: false,
    };
  }
  raidMode = 'replay';
  if (bossId) replayBossId = bossId;
  if (seed !== undefined) {
    replaySeedInput = String(seed);
    runSimulationWithCurrentSandbox(seed, replayBossId);
  } else {
    if (!replaySeedInput && realState.recentRaids.length > 0) {
      replaySeedInput = String(realState.recentRaids[0].seed);
      replayBossId = realState.recentRaids[0].bossId;
    }
    renderApp();
  }
}

/** 전술 코드(AS1-...) 불러오기 — 항상 격리 실험 샌드박스로 진입 (계정 오염/위조 원천 차단) */
function enterBlueprintSandbox(code: string): void {
  const bp = decodeBlueprint(code);
  if (!bp) {
    showToast('⚠️ 올바른 전술 설계도 코드(AS1-...)가 아닙니다.');
    return;
  }

  // 기존 반영 가능 세션에 미반영 변경이 있다면 이탈 확인
  if (simSession && simSession.kind === 'live_sandbox' && simSession.dirty) {
    const ok = confirm(
      '현재 시뮬레이션에서 변경한 내용이 아직 실제 계정에 반영되지 않았습니다.\n전술 코드를 불러오면 기존 시뮬레이션 변경 사항이 폐기됩니다. 계속할까요?'
    );
    if (!ok) return;
  }

  const isSameOwner = bp.ownerId === realState.accountId;
  const isSameRev = bp.baseRevision === realState.stateRevision;
  const reason = !isSameOwner
    ? `외부인 전술 코드 (${bp.ownerId || '미상'}) — 내 계정과 완전 격리`
    : !isSameRev
      ? `과거 시점 내 코드 (코드 rev #${bp.baseRevision} ≠ 현재 #${realState.stateRevision}) — 데이터 충돌 방지로 격리`
      : `전술 코드 불러오기 (${bp.ownerId}) — 위조 방지를 위해 격리 모드로 실행`;

  const sandboxState: SaveState = {
    ...cloneState(realState),
    roster: cloneState(bp.roster),
    activePartyIds: [...bp.activePartyIds],
    equipments: cloneState(bp.equipments),
    craftedSkills: cloneState(bp.craftedSkills),
    selectedBossId: bp.bossId,
  };

  simSession = {
    kind: 'isolated_sandbox',
    reason,
    baseRevision: realState.stateRevision,
    initialSnapshot: cloneState(sandboxState),
    workingState: sandboxState,
    dirty: false,
  };

  raidMode = 'replay';
  activeTab = 'raid';
  replayBossId = bp.bossId;
  const seedToUse = bp.seed ?? generateRandomSeed();
  replaySeedInput = String(seedToUse);
  runSimulationWithCurrentSandbox(seedToUse, replayBossId);
  showToast(`🟣 격리 실험 샌드박스 진입! (${reason})`);
}

/** 시뮬레이션 종료 시도 (이탈 시점 안내 및 폐기 확인) */
function tryExitSimulation(): boolean {
  if (!simSession) return true;
  if (simSession.kind === 'live_sandbox' && simSession.dirty) {
    const ok = confirm(
      '시뮬레이션에서 변경한 내용을 실제 계정에 반영하지 않고 나가면 모두 초기화되며, 나간 뒤에는 다시 반영할 수 없습니다.\n\n변경 사항을 폐기하고 나가시겠습니까? (반영하려면 취소 후 [실제 계정에 반영]을 누르세요.)'
    );
    if (!ok) return false;
  }
  simSession = null;
  replayResult = null;
  raidMode = 'live';
  renderApp();
  showToast('🚪 시뮬레이션을 종료하고 실제 계정 상태로 복귀했습니다.');
  return true;
}

/** 시뮬레이션 변경 사항을 실제 계정에 커밋 (최종 stateRevision 검증 포함) */
function commitSandboxToRealState(): void {
  if (!simSession || simSession.kind !== 'live_sandbox') return;
  if (realState.stateRevision !== simSession.baseRevision) {
    showToast('⚠️ 시뮬레이션 중 실제 계정이 변경되어(버전 불일치) 안전을 위해 반영이 중단되었습니다.');
    return;
  }
  const w = simSession.workingState;
  realState.roster = cloneState(w.roster);
  realState.activePartyIds = [...w.activePartyIds];
  realState.materials = cloneState(w.materials);
  realState.statResetStones = w.statResetStones;
  realState.xpBooks = w.xpBooks;
  realState.equipments = cloneState(w.equipments);
  realState.craftedSkills = cloneState(w.craftedSkills);
  realState.skillPresets = cloneState(w.skillPresets);
  realState.equipmentPresets = cloneState(w.equipmentPresets);
  realState.stateRevision += 1;
  persistSaveState(realState);

  simSession = null;
  replayResult = null;
  raidMode = 'live';
  renderApp();
  showToast(`✅ 시뮬레이션 변경 사항이 실제 계정(rev #${realState.stateRevision})에 반영되었습니다!`);
}

/** 격리 샌드박스에서 '전술 스크립트만' 내 계정에 안전하게 복사 (보유 스킬만) */
function copyScriptsOnlyToRealState(): void {
  if (!simSession) return;
  let copiedCount = 0;
  let skippedRules = 0;

  for (const simChar of simSession.workingState.roster) {
    const realChar = realState.roster.find((c) => c.id === simChar.id);
    if (!realChar) continue;
    const validRules = simChar.script.filter((r) => {
      const hasBase = Boolean(BASE_SKILLS[r.skillId]);
      const hasCrafted = realState.craftedSkills.some((s) => s.id === r.skillId);
      if (!hasBase && !hasCrafted) {
        skippedRules++;
        return false;
      }
      return true;
    });
    realChar.script = cloneState(validRules);
    copiedCount++;
  }
  realState.stateRevision += 1;
  persistSaveState(realState);
  showToast(
    `📋 대원 ${copiedCount}명의 전술 스크립트를 실제 계정에 복사했습니다.${
      skippedRules > 0 ? ` (미보유 구슬 규칙 ${skippedRules}줄 제외)` : ''
    }`
  );
}

/** 진행 중인 실전 전투가 있을 때 포기 확인 알람 */
function confirmAbandonLiveRaidIfRunning(): boolean {
  if (!liveResult || liveFinished) return true;
  const ok = confirm(
    '현재 실전 레이드 전투가 진행 중입니다.\n전투를 포기하고 이동하시겠습니까? (포기 시 보상 및 클리어 기록이 반영되지 않습니다.)'
  );
  if (!ok) return false;
  if (renderer) {
    renderer.destroy();
    renderer = null;
  }
  liveResult = null;
  liveFinished = false;
  livePendingPartyIds = [];
  lastRewards = [];
  lastResetStoneDropped = false;
  lastXpBooksDropped = 0;
  lastLeveledUpNames = [];
  return true;
}

/** 실전 레이드 정상 종료 시 보상·XP·도감·최근 기록 확정 반영 */
function finalizeLiveRaidResult(result: CombatResult): void {
  const boss = BOSSES.find((b) => b.id === result.bossId) ?? BOSSES[0];
  const partyConfigs = livePendingPartyIds
    .map((id) => realState.roster.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  lastRewards = [];
  lastResetStoneDropped = false;
  lastXpBooksDropped = 0;
  lastLeveledUpNames = [];

  realState.recentRaids.unshift({
    seed: result.seed,
    bossId: boss.id,
    bossName: boss.name,
    victory: result.victory,
    rank: result.rank,
    durationSec: result.durationSec,
    timestamp: Date.now(),
  });
  realState.recentRaids = realState.recentRaids.slice(0, 15);
  replaySeedInput = String(result.seed);
  replayBossId = boss.id;

  if (!realState.ftueCompleted) {
    if (realState.ftueStep === 0 && !result.victory) {
      realState.ftueStep = 1;
    } else if (result.victory) {
      realState.ftueStep = 3;
      realState.ftueCompleted = true;
    }
  }

  // 승패와 무관하게 전투에서 겪은 보스 패턴은 도감에 영구 해금
  const bestiaryRec = realState.bestiary[boss.id] ?? {
    clears: 0,
    bestRank: 'F' as TacticalRank,
    bestTimeSec: null,
    completedChallenges: [],
    discoveredDrops: [],
    discoveredPatterns: [],
  };
  bestiaryRec.discoveredPatterns = Array.from(
    new Set([...(bestiaryRec.discoveredPatterns ?? []), ...result.encounteredPatternIds])
  );
  realState.bestiary[boss.id] = bestiaryRec;

  if (result.victory) {
    const prev = bestiaryRec;
    const newChallenges = result.completedChallengeIds.filter(
      (cid) => !prev.completedChallenges.includes(cid)
    );
    const rewards = generateBossRewards(boss, new SeededRNG(result.seed + prev.clears + 1), newChallenges.length);
    mergeMaterials(realState.materials, rewards);
    lastRewards = rewards;
    if (boss.dropBias.dropsResetStone) {
      realState.statResetStones += 1;
      lastResetStoneDropped = true;
    }
    if (boss.dropBias.dropsXpBooks && boss.dropBias.dropsXpBooks > 0) {
      realState.xpBooks += boss.dropBias.dropsXpBooks;
      lastXpBooksDropped = boss.dropBias.dropsXpBooks;
    }

    for (const member of partyConfigs) {
      if (grantXpToCharacter(member, boss.xpReward)) {
        lastLeveledUpNames.push(member.name);
      }
    }

    prev.clears += 1;
    if (RANK_ORDER[result.rank] > RANK_ORDER[prev.bestRank]) prev.bestRank = result.rank;
    if (prev.bestTimeSec === null || result.durationSec < prev.bestTimeSec) {
      prev.bestTimeSec = result.durationSec;
    }
    prev.completedChallenges = Array.from(new Set([...prev.completedChallenges, ...result.completedChallengeIds]));
    realState.bestiary[boss.id] = prev;
  }

  realState.stateRevision += 1;
  persistSaveState(realState);
}

/** 실전 레이드 출격 — 매번 새 시드 발급, 종료 시점에 결과 및 보상 확정 */
function launchLiveRaid(): void {
  if (simSession && !tryExitSimulation()) return;

  const boss = BOSSES.find((b) => b.id === realState.selectedBossId) ?? BOSSES[0];
  const partyConfigs = realState.activePartyIds
    .map((id) => realState.roster.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  if (partyConfigs.length === 0) {
    showToast('⚠️ 최소 1명 이상의 출격 대원을 편성하세요.');
    return;
  }

  const seed = generateRandomSeed();
  const result = runCombatSimulation({
    boss,
    partyConfigs,
    equipments: realState.equipments,
    craftedSkills: realState.craftedSkills,
    seed,
  });

  liveResult = result;
  liveFinished = false;
  livePendingPartyIds = [...realState.activePartyIds];
  lastRewards = [];
  lastResetStoneDropped = false;
  lastXpBooksDropped = 0;
  lastLeveledUpNames = [];
  lastBatchSummaryText = '';

  renderApp();
}

/** 1회 이상 격파한 보스 대상 최대 10회 연속 자동 클리어(파밍) */
function launchBatchLiveRaid(repeatCount: number): void {
  if (simSession && !tryExitSimulation()) return;
  const boss = BOSSES.find((b) => b.id === realState.selectedBossId) ?? BOSSES[0];
  if (!isBossUnlocked(boss, realState.bestiary)) {
    showToast(getBossUnlockHint(boss, realState.bestiary) || '🔒 아직 해금되지 않은 보스입니다.');
    return;
  }
  if ((realState.bestiary[boss.id]?.clears ?? 0) < 1) {
    showToast('⚠️ 연속 파밍은 1회 이상 격파한 보스에서만 사용할 수 있습니다.');
    return;
  }
  const partyConfigs = realState.activePartyIds
    .map((id) => realState.roster.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
  if (partyConfigs.length === 0) {
    showToast('⚠️ 최소 1명 이상의 출격 대원을 편성하세요.');
    return;
  }

  const runs = Math.min(10, Math.max(2, repeatCount));
  let wins = 0;
  let stoppedOnDefeat = false;
  let totalXp = 0;
  let totalResetStones = 0;
  let totalXpBooks = 0;
  const aggRewards: MaterialItem[] = [];
  const aggLeveledUp = new Set<string>();
  let finalResult: CombatResult | null = null;

  for (let i = 0; i < runs; i++) {
    const seed = generateRandomSeed();
    const res = runCombatSimulation({
      boss,
      partyConfigs,
      equipments: realState.equipments,
      craftedSkills: realState.craftedSkills,
      seed,
    });
    finalResult = res;
    livePendingPartyIds = [...realState.activePartyIds];
    finalizeLiveRaidResult(res);

    if (res.victory) {
      wins++;
      totalXp += boss.xpReward;
      if (lastResetStoneDropped) totalResetStones += 1;
      totalXpBooks += lastXpBooksDropped;
      mergeMaterials(aggRewards, lastRewards);
      for (const name of lastLeveledUpNames) aggLeveledUp.add(name);
    } else {
      stoppedOnDefeat = true;
      break;
    }
  }

  liveResult = finalResult;
  liveFinished = true;
  lastRewards = aggRewards;
  lastResetStoneDropped = totalResetStones > 0;
  lastXpBooksDropped = totalXpBooks;
  lastLeveledUpNames = Array.from(aggLeveledUp);
  lastBatchSummaryText = `🔁 연속 파밍 결과: ${wins}/${runs}회 승리${
    stoppedOnDefeat ? ' (패배 발생으로 중단)' : ' (전승 완료!)'
  } · 총 +${totalXp} XP · 재료 ${aggRewards.reduce((a, b) => a + b.count, 0)}개 획득${
    totalXpBooks > 0 ? ` · 📘경험치서적 +${totalXpBooks}` : ''
  }${totalResetStones > 0 ? ` · 💎초기화석 +${totalResetStones}` : ''}`;

  renderApp();
  showToast(lastBatchSummaryText);
}

/** 현재 샌드박스 상태로 시드 고정 모의전 실행 */
function runSimulationWithCurrentSandbox(seedNum: number, bossId: string): void {
  const active = getActiveState();
  const boss = BOSSES.find((b) => b.id === bossId) ?? BOSSES[0];
  const partyConfigs = active.activePartyIds
    .map((id) => active.roster.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  if (partyConfigs.length === 0) {
    showToast('⚠️ 최소 1명 이상의 출격 대원을 편성하세요.');
    return;
  }

  replaySeedInput = String(seedNum);
  replayBossId = boss.id;
  replayResult = runCombatSimulation({
    boss,
    partyConfigs,
    equipments: active.equipments,
    craftedSkills: active.craftedSkills,
    seed: seedNum,
  });
  raidMode = 'replay';
  renderApp();
}

function updateLiveHud(time: number, snap: ReplaySnapshot): void {
  const activeRes = raidMode === 'live' ? liveResult : replayResult;
  const hpFill = document.querySelector<HTMLElement>('#live-boss-hp-fill');
  const hpText = document.querySelector<HTMLElement>('#live-boss-hp-text');
  const phaseBadge = document.querySelector<HTMLElement>('#live-boss-phase');
  const timeLabel = document.querySelector<HTMLElement>('#bb-time-label');
  const slider = document.querySelector<HTMLInputElement>('#bb-slider');

  if (hpFill) hpFill.style.width = `${(snap.bossHp / Math.max(1, snap.bossMaxHp)) * 100}%`;
  if (hpText) hpText.textContent = `${snap.bossHp} / ${snap.bossMaxHp}`;
  if (phaseBadge) {
    phaseBadge.textContent = snap.bossPhase === 2 ? '⚡ 페이즈 2 격노' : '페이즈 1';
    phaseBadge.style.color = snap.bossPhase === 2 ? '#ef4444' : '#6b7280';
  }
  if (slider) slider.value = String(time.toFixed(1));
  if (timeLabel && activeRes) {
    // 실전 모드에서는 총 종료 시간 스포일러 없이 현재 경과 시간만 표시
    timeLabel.textContent =
      raidMode === 'live'
        ? `⏱ ${time.toFixed(1)}s`
        : `${time.toFixed(1)}s / ${activeRes.durationSec.toFixed(1)}s`;
  }
}

function renderResultPanels(res: CombatResult, bossId: string, isLiveMode: boolean): string {
  const boss = BOSSES.find((b) => b.id === bossId) ?? BOSSES[0];
  return `
    <div class="grid-2">
      <div class="panel">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; gap:10px;">
          <div>
            <h3 style="margin:0;">${
              isLiveMode
                ? res.victory
                  ? '🏆 작전 성공!'
                  : '💀 작전 실패 — 블랙박스 진단'
                : res.victory
                  ? '🧪 모의전 성공 (실제 클리어 미반영)'
                  : '🧪 모의전 실패 — 블랙박스 진단'
            }</h3>
            <div class="muted" style="margin-top:2px;">
              소요 ${res.durationSec}초 · 사망 ${res.deathsCount}회 · 전투 시드 <strong>#${res.seed}</strong>
            </div>
          </div>
          <div class="rank-badge rank-${res.rank}">${res.rank}</div>
        </div>

        <div style="display:flex; gap:8px; margin-bottom:12px; flex-wrap:wrap;">
          <button id="btn-copy-seed" class="btn btn-sm" data-seed="${res.seed}">📋 시드 #${res.seed} 복사</button>
          ${
            isLiveMode
              ? `<button id="btn-goto-replay-this" class="btn btn-sm btn-replay-accent" data-seed="${res.seed}" data-boss="${res.bossId}">
                  🧪 이 시드로 모의전 시뮬레이션
                </button>`
              : ''
          }
        </div>

        ${res.diagnoses
          .map(
            (d) => `
          <div class="diag-item ${d.severity}">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
              <strong>${d.severity === 'critical' ? '🚨' : d.severity === 'warning' ? '⚠️' : '💡'} ${d.title}</strong>
              ${
                d.severity !== 'tip'
                  ? `<button class="btn btn-sm btn-open-script-fix" style="padding:2px 8px; font-size:0.74rem;">⚡ 전술 수정하러 가기 →</button>`
                  : ''
              }
            </div>
            <div style="margin-top:4px;">${d.suggestion}</div>
          </div>
        `
          )
          .join('')}

        ${
          !res.victory
            ? `<button class="btn btn-primary btn-open-script-fix" style="width:100%; margin-top:8px;">
                ⚡ 전술각인(스크립트) 수정하러 가기
              </button>`
            : ''
        }

        ${
          isLiveMode && lastRewards.length > 0
            ? `
          <div class="reward-box">
            ${
              lastBatchSummaryText
                ? `<div style="font-size:0.84rem; color:#1d4ed8; font-weight:700; margin-bottom:6px;">${lastBatchSummaryText}</div>`
                : ''
            }
            <strong>🎁 전리품 획득 (+${boss.xpReward} XP${
                lastLeveledUpNames.length ? ` · 🎉 레벨업: ${lastLeveledUpNames.join(', ')}` : ''
              })</strong>
            <div class="muted" style="margin-top:4px;">
              ${lastXpBooksDropped > 0 ? `<strong>📘 [특수] 각인 경험치 서적 +${lastXpBooksDropped}</strong> · ` : ''}${
                lastResetStoneDropped ? '<strong>💎 [특수] 각인 초기화석 +1</strong> · ' : ''
              }${lastRewards
                .map(
                  (m) =>
                    `${ELEMENT_ICONS[m.element]}[${GRADE_LABELS[m.grade]}] ${getMaterialDisplayName(m.category, m.grade)}`
                )
                .join(' · ')}
            </div>
          </div>
        `
            : ''
        }
      </div>

      <div class="panel">
        <h3 class="panel-title">
          <span>📊 대원별 전투 기여도 & 블랙박스 로그</span>
          <span class="muted">총 ${res.events.length}개 이벤트</span>
        </h3>
        <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px; margin-bottom:10px;">
          ${res.partySummary
            .map(
              (p) => `
            <div class="card" style="padding:10px;">
              <strong style="color:${ELEMENT_COLORS[p.element]}">${ELEMENT_ICONS[p.element]} ${p.name}</strong>
              <span class="muted">${p.aliveAtEnd ? '' : ' 💀'}</span>
              <div class="muted" style="font-size:0.76rem; margin-top:2px;">
                피해 ${p.totalDamage} · 치유 ${p.totalHeal} · 피격 ${p.damageTaken}
              </div>
            </div>
          `
            )
            .join('')}
        </div>
        <div class="log-box">
          ${res.events
            .slice(0, 140)
            .map((ev) => {
              let cls = 'log-row';
              if (ev.type === 'death' || ev.type === 'defeat') cls += ' log-fatal';
              else if (ev.type === 'boss_skill' && (ev.absorbed ?? 0) > 0) cls += ' log-block';
              else if (ev.type === 'shield' || ev.type === 'cleanse' || ev.type === 'interrupt' || ev.type === 'revive') cls += ' log-clutch';
              else if (ev.type === 'phase2' || ev.type === 'boss_telegraph') cls += ' log-warn';
              else if (ev.type === 'victory') cls += ' log-victory';
              return `<div class="${cls}"><span class="log-time">[${ev.time.toFixed(1)}s]</span> ${ev.message}</div>`;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderBossOptionsHtml(selectedId: string, compact = false): string {
  return BOSS_STAGE_GROUP_ORDER.map((group) => {
    const groupBosses = BOSSES.filter((b) => b.stageGroup === group);
    if (groupBosses.length === 0) return '';
    return `
      <optgroup label="${BOSS_STAGE_GROUP_LABELS[group]}">
        ${groupBosses
          .map((b) => {
            const unlocked = isBossUnlocked(b, realState.bestiary);
            const clears = realState.bestiary[b.id]?.clears ?? 0;
            const tag = b.dropBias.dropsXpBooks
              ? '특수·경험치서적'
              : b.dropBias.dropsResetStone && b.stageGroup === 'endgame_special'
                ? '특수·초기화석'
                : b.stageGroup === 'endgame_gate'
                  ? '문지기'
                  : b.stageGroup === 'endgame_final'
                    ? '최종 도전'
                    : `T${b.tier}`;
            const lockPrefix = unlocked ? (clears > 0 ? '✅ ' : '') : '🔒 ';
            const label = compact
              ? `${lockPrefix}[${tag}] ${ELEMENT_ICONS[b.element]} ${b.name}`
              : `${lockPrefix}[${tag}] ${ELEMENT_ICONS[b.element]} ${b.name} (권장 Lv.${b.recommendedLevel})`;
            return `<option value="${b.id}" ${b.id === selectedId ? 'selected' : ''} ${
              !unlocked ? 'disabled' : ''
            }>${label}</option>`;
          })
          .join('')}
      </optgroup>
    `;
  }).join('');
}

function renderRaidTab(container: HTMLElement): void {
  const isLive = raidMode === 'live' && !simSession;
  const active = getActiveState();
  const currentBossId = isLive ? realState.selectedBossId : replayBossId;
  const boss = BOSSES.find((b) => b.id === currentBossId) ?? BOSSES[0];
  const partyConfigs = active.activePartyIds
    .map((id) => active.roster.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const activeRes = isLive ? liveResult : replayResult;
  const activeSpeed = isLive ? liveSpeed : replaySpeed;

  container.innerHTML = `
    <div class="mode-switcher-bar ${isLive ? 'mode-live' : 'mode-replay'}">
      <div class="segmented-control">
        <button id="btn-mode-live" class="seg-btn ${isLive ? 'active-live' : ''}">⚔️ 실전 레이드 출격</button>
        <button id="btn-mode-replay" class="seg-btn ${!isLive ? 'active-replay' : ''}">🧪 전술 시뮬레이션 (모의전)</button>
        ${helpButtonHtml('raid_modes')}
      </div>
      <div class="mode-desc">
        ${
          isLive
            ? '<span class="badge badge-blue">LIVE RAID</span> 매 출격마다 새 시드가 발급되며 일시정지/되감기가 불가합니다. 전투 종료 시 결과·보상이 확정됩니다.'
            : '<span class="badge badge-purple">SIMULATION · 모의전</span> 시드를 고정해 장비·스킬·스크립트를 자유롭게 실험하고 복기합니다. (해체 불가 · 실제 클리어 미반영)'
        }
      </div>
    </div>

    ${
      isLive
        ? `
      <div class="panel control-bar">
        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
          <div>
            <div class="muted" style="font-size:0.74rem; margin-bottom:3px;">출격할 균열 보스</div>
            <select id="boss-select" ${liveResult && !liveFinished ? 'disabled' : ''}>
              ${renderBossOptionsHtml(boss.id, false)}
            </select>
          </div>
          <div class="muted">
            출격 대원 (${partyConfigs.length}인): <strong>${partyConfigs.map((p) => p.name).join(' · ')}</strong>
          </div>
        </div>
        ${
          liveResult && !liveFinished
            ? `<button id="btn-abandon-raid" class="btn btn-danger" style="padding:10px 22px; font-size:0.94rem;">
                🏳️ 전투 포기
              </button>`
            : `<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                ${
                  (realState.bestiary[boss.id]?.clears ?? 0) >= 1
                    ? `<select id="batch-repeat-select" title="1회 이상 격파한 보스는 최대 10회 연속 자동 파밍 가능">
                        ${[2, 3, 5, 10]
                          .map((n) => `<option value="${n}" ${batchRepeatCount === n ? 'selected' : ''}>${n}회 연속</option>`)
                          .join('')}
                      </select>
                      <button id="btn-batch-raid" class="btn btn-replay-accent" style="padding:10px 14px; font-size:0.88rem;">
                        🔁 연속 파밍
                      </button>`
                    : ''
                }
                <button id="btn-launch-raid" class="btn btn-primary" style="padding:10px 22px; font-size:0.94rem;">
                  ⚔️ 새 레이드 출격!
                </button>
              </div>`
        }
      </div>
    `
        : `
      <div class="panel control-bar replay-control-panel">
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <div>
            <div class="muted" style="font-size:0.74rem; margin-bottom:3px;">최근 전투 기록에서 선택</div>
            <select id="recent-raid-select">
              <option value="">-- 최근 전투 기록 (${realState.recentRaids.length}건) --</option>
              ${realState.recentRaids
                .map(
                  (r, i) =>
                    `<option value="${i}">#${r.seed} · ${r.bossName} (${r.victory ? `승리 ${r.rank}` : '패배'} · ${r.durationSec}s)</option>`
                )
                .join('')}
            </select>
          </div>
          <div>
            <div class="muted" style="font-size:0.74rem; margin-bottom:3px;">모의전 대상 보스</div>
            <select id="replay-boss-select">
              ${renderBossOptionsHtml(replayBossId, true)}
            </select>
          </div>
          <div>
            <div class="muted" style="font-size:0.74rem; margin-bottom:3px;">고정 시드 (난수 고정)</div>
            <input id="replay-seed-input" type="number" placeholder="예: 482910" value="${replaySeedInput}" style="width:120px;" />
          </div>
        </div>
        <button id="btn-launch-replay" class="btn btn-replay-accent" style="padding:10px 20px; font-size:0.92rem;">
          🧪 시드 고정 모의전 실행
        </button>
      </div>
    `
    }

    <div class="panel arena-shell ${isLive ? '' : 'arena-shell-replay'}">
      <div class="boss-hud">
        <div>
          <strong style="color:${ELEMENT_COLORS[boss.element]}; font-size:1.05rem;">
            ${ELEMENT_ICONS[boss.element]} ${boss.name}
          </strong>
          <span class="badge" id="live-boss-phase" style="margin-left:6px;">페이즈 1</span>
          <div class="muted">${boss.title} · 속성: ${ELEMENT_LABELS[boss.element]}</div>
        </div>
        <div class="boss-hp-track">
          <div id="live-boss-hp-fill" class="boss-hp-fill" style="width:100%;"></div>
          <div class="boss-phase-line" title="HP 50% 페이즈 2 전환선"></div>
        </div>
        <strong id="live-boss-hp-text" style="min-width:95px; text-align:right;">${boss.hp} / ${boss.hp}</strong>
      </div>

      <div class="arena-wrap">
        <canvas id="arena-canvas" class="arena-canvas" width="640" height="380" style="${
          !isLive && activeRes ? 'cursor:pointer;' : ''
        }" title="${!isLive && activeRes ? '클릭하여 재생/일시정지 토글' : ''}"></canvas>
        <div id="play-state-overlay" class="play-state-overlay" aria-hidden="true"></div>
      </div>

      ${
        activeRes
          ? isLive
            ? `
          <div class="blackbox-controls" style="justify-content:space-between;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="badge badge-blue">${liveFinished ? '실전 종료' : '실전 진행 중'} · 시드 #${activeRes.seed}</span>
              <div style="display:flex; gap:6px;">
                ${((realState.bestiary[boss.id]?.clears ?? 0) >= 1 ? [1, 2, 10] : [1, 2])
                  .map(
                    (spd) =>
                      `<button class="btn btn-sm btn-speed ${activeSpeed === spd ? 'btn-primary' : ''}" data-spd="${spd}">${spd}x</button>`
                  )
                  .join('')}
              </div>
            </div>
            <span id="bb-time-label" class="muted" style="font-weight:600;">
              ⏱ ${liveFinished ? `${activeRes.durationSec.toFixed(1)}s` : '0.0s'}
            </span>
          </div>
          ${
            !liveFinished
              ? '<div class="muted" style="margin-top:6px; font-size:0.78rem;">⚔️ 실전 레이드에서는 일시정지나 뒤로가기가 불가능합니다. 전투가 종료되면 결과가 공개됩니다.</div>'
              : ''
          }
        `
            : `
          <div class="blackbox-controls">
            <button id="btn-bb-play" class="btn btn-sm">⏯ 재생/일시정지</button>
            <button id="btn-bb-rewind" class="btn btn-sm">⏪ -5초</button>
            ${[0.5, 1, 2, 3]
              .map(
                (spd) =>
                  `<button class="btn btn-sm btn-speed ${activeSpeed === spd ? 'btn-replay-accent' : ''}" data-spd="${spd}">${spd}x</button>`
              )
              .join('')}
            <div class="timeline-wrap">
              ${activeRes.markers
                .map((m) => {
                  const pct = Math.min(98, Math.max(2, (m.time / Math.max(1, activeRes.durationSec)) * 100));
                  return `<button class="marker-pin" data-time="${m.time}" style="left:${pct}%;" title="[${m.time}s] ${m.label}: ${m.detail}">${m.icon}</button>`;
                })
                .join('')}
              <input id="bb-slider" class="timeline-slider" type="range" min="0" max="${activeRes.durationSec}" step="0.1" value="0" />
            </div>
            <span id="bb-time-label" class="muted" style="min-width:92px; text-align:right;">0.0s / ${activeRes.durationSec.toFixed(1)}s</span>
          </div>
          <div class="muted" style="margin-top:4px; font-size:0.76rem;">
            💡 타임라인 위의 위험 마커(💀/💥/🔇/⚡)를 클릭하면 4초 전부터 0.5배속으로 복기합니다. 다른 탭에서 장비 제작·교체·스크립트 수정 후 다시 실행해 비교해보세요!
          </div>
        `
          : ''
      }
    </div>

    <div id="raid-result-container">
      ${
        activeRes
          ? isLive
            ? liveFinished
              ? renderResultPanels(activeRes, activeRes.bossId, true)
              : `<div class="panel" style="text-align:center; padding:26px;">
                  <strong>⚔️ 레이드 작전 진행 중...</strong>
                  <div class="muted" style="margin-top:4px;">전투가 종료되면 최종 전술 등급, 전리품, 블랙박스 진단 및 전투 시드가 공개됩니다.</div>
                </div>`
            : renderResultPanels(activeRes, activeRes.bossId, false)
          : ''
      }
    </div>
  `;

  if (renderer) renderer.destroy();
  const canvas = container.querySelector<HTMLCanvasElement>('#arena-canvas');
  if (canvas) {
    renderer = new ArenaRenderer(canvas, updateLiveHud, () => {
      if (raidMode === 'live' && liveResult && !liveFinished) {
        liveFinished = true;
        finalizeLiveRaidResult(liveResult);
        renderApp();
        showToast(
          liveResult.victory
            ? `🏆 작전 성공! (${liveResult.rank}등급 · 시드 #${liveResult.seed})`
            : `💀 작전 실패 — 블랙박스 진단을 확인하세요 (시드 #${liveResult.seed})`
        );
      }
    });
    if (activeRes) {
      const resultBoss = BOSSES.find((b) => b.id === activeRes.bossId) ?? boss;
      renderer.setSpeed(activeSpeed);
      if (isLive && liveFinished) {
        renderer.loadCombat(activeRes, resultBoss, false);
        renderer.seek(activeRes.durationSec, false);
      } else {
        renderer.loadCombat(activeRes, resultBoss, true);
      }
    }
  }

  const bindResultButtons = (scopeEl: Element) => {
    scopeEl.querySelector('#btn-copy-seed')?.addEventListener('click', async (e) => {
      const seed = (e.currentTarget as HTMLElement).dataset.seed!;
      try {
        await navigator.clipboard.writeText(seed);
      } catch {
        // 무시
      }
      showToast(`📋 전투 시드 #${seed}가 복사되었습니다!`);
    });

    scopeEl.querySelector('#btn-goto-replay-this')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLElement;
      enterLiveSandbox(Number(btn.dataset.seed), btn.dataset.boss!);
    });

    scopeEl.querySelectorAll('.btn-open-script-fix').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = 'roster';
        renderApp();
      });
    });
  };
  bindResultButtons(container);

  container.querySelector('#btn-mode-live')?.addEventListener('click', () => {
    if (simSession) {
      tryExitSimulation();
    } else {
      raidMode = 'live';
      renderApp();
    }
  });
  container.querySelector('#btn-mode-replay')?.addEventListener('click', () => {
    if (!confirmAbandonLiveRaidIfRunning()) return;
    enterLiveSandbox();
  });

  container.querySelector('#boss-select')?.addEventListener('change', (e) => {
    realState.selectedBossId = (e.target as HTMLSelectElement).value;
    persistSaveState(realState);
    renderApp();
  });
  container.querySelector('#btn-launch-raid')?.addEventListener('click', launchLiveRaid);
  container.querySelector('#batch-repeat-select')?.addEventListener('change', (e) => {
    batchRepeatCount = Number((e.target as HTMLSelectElement).value);
  });
  container.querySelector('#btn-batch-raid')?.addEventListener('click', () => {
    launchBatchLiveRaid(batchRepeatCount);
  });
  container.querySelector('#btn-abandon-raid')?.addEventListener('click', () => {
    if (!confirmAbandonLiveRaidIfRunning()) return;
    renderApp();
    showToast('🏳️ 진행 중인 레이드 전투를 포기했습니다.');
  });

  container.querySelector('#recent-raid-select')?.addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value;
    if (val === '') return;
    const rec = realState.recentRaids[Number(val)];
    if (rec) {
      runSimulationWithCurrentSandbox(rec.seed, rec.bossId);
    }
  });
  container.querySelector('#replay-boss-select')?.addEventListener('change', (e) => {
    replayBossId = (e.target as HTMLSelectElement).value;
  });
  container.querySelector('#replay-seed-input')?.addEventListener('input', (e) => {
    replaySeedInput = (e.target as HTMLInputElement).value;
  });
  container.querySelector('#btn-launch-replay')?.addEventListener('click', () => {
    const seedNum = Number(replaySeedInput.trim());
    if (!seedNum || Number.isNaN(seedNum)) {
      showToast('⚠️ 고정할 시드 숫자를 입력하거나 최근 기록에서 선택하세요.');
      return;
    }
    runSimulationWithCurrentSandbox(seedNum, replayBossId);
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-speed').forEach((btn) => {
    btn.addEventListener('click', () => {
      const spd = Number(btn.dataset.spd);
      if (isLive) liveSpeed = spd;
      else replaySpeed = spd;
      if (renderer) renderer.setSpeed(spd);
      container.querySelectorAll<HTMLButtonElement>('.btn-speed').forEach((b) => {
        b.classList.remove('btn-primary', 'btn-replay-accent');
      });
      btn.classList.add(isLive ? 'btn-primary' : 'btn-replay-accent');
    });
  });

  if (!isLive) {
    const toggleReplayPlay = () => {
      if (!renderer || !activeRes) return;
      const nextPlaying = !renderer.playing;
      renderer.setPlaying(nextPlaying);
      const overlay = container.querySelector<HTMLElement>('#play-state-overlay');
      if (overlay) {
        overlay.textContent = nextPlaying ? '▶' : '⏸';
        overlay.classList.remove('pop');
        void overlay.offsetWidth;
        overlay.classList.add('pop');
      }
    };

    container.querySelector('#arena-canvas')?.addEventListener('click', toggleReplayPlay);
    container.querySelector('#btn-bb-play')?.addEventListener('click', toggleReplayPlay);
    container.querySelector('#btn-bb-rewind')?.addEventListener('click', () => {
      if (renderer) renderer.seek(Math.max(0, renderer.currentTime - 5), false);
    });
    container.querySelector('#bb-slider')?.addEventListener('input', (e) => {
      if (renderer) renderer.seek(Number((e.target as HTMLInputElement).value), false);
    });
    container.querySelectorAll<HTMLButtonElement>('.marker-pin').forEach((pin) => {
      pin.addEventListener('click', () => {
        const t = Number(pin.dataset.time);
        if (renderer) {
          replaySpeed = 0.5;
          renderer.seek(Math.max(0, t - 4), true);
          container.querySelectorAll<HTMLButtonElement>('.btn-speed').forEach((b) => {
            b.classList.remove('btn-primary', 'btn-replay-accent');
            if (Number(b.dataset.spd) === 0.5) b.classList.add('btn-replay-accent');
          });
          showToast(`🔍 ${t}초 위험 지점 4초 전부터 0.5배속 슬로우 복기 시작!`);
        }
      });
    });
  }
}

function renderSimSandboxBar(): string {
  if (!simSession) return '';
  const isLiveSb = simSession.kind === 'live_sandbox';
  return `
    <div class="sim-sandbox-bar ${isLiveSb ? 'sim-live' : 'sim-isolated'}">
      <div>
        <strong>${isLiveSb ? '🟢 시뮬레이션 샌드박스 (실계정 반영 가능)' : '🟣 격리 실험 샌드박스 (실계정 반영 불가)'}</strong>
        <span style="margin-left:8px; opacity:0.9;">${simSession.reason}</span>
        ${simSession.dirty ? '<span class="badge badge-gold" style="margin-left:6px;">변경 사항 있음</span>' : ''}
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button id="btn-sim-reset" class="btn btn-sm">🔄 시작 시점으로 초기화</button>
        ${
          isLiveSb
            ? `<button id="btn-sim-commit" class="btn btn-primary btn-sm" ${simSession.dirty ? '' : 'disabled'}>✅ 실제 계정에 반영 & 종료</button>`
            : `<button id="btn-sim-copy-scripts" class="btn btn-replay-accent btn-sm">📋 스크립트만 내 계정에 복사</button>`
        }
        <button id="btn-sim-exit" class="btn btn-danger btn-sm">🚪 시뮬레이션 종료</button>
      </div>
    </div>
  `;
}

function renderFtueBanner(): string {
  if (realState.ftueCompleted || simSession) return '';
  const messages: Record<number, string> = {
    0: '<strong>[튜토리얼 1/3]</strong> 아스트랄 균열에서는 직접 조작이 불가능합니다. 먼저 <strong>[⚔️ 새 레이드 출격!]</strong>을 눌러 자동 전투를 확인해보세요.',
    1: '<strong>[튜토리얼 2/3]</strong> 블랙박스가 패인을 찾아냈습니다! <strong>[기공단 & 전술각인]</strong> 탭에서 브론의 <strong>수호의 방벽</strong>을 1~2번 슬롯으로 끌어올려 보세요.',
    2: '<strong>[튜토리얼 3/3]</strong> 전술 각인 수정 완료! 이제 <strong>[⚔️ 새 레이드 출격!]</strong>을 눌러 방어막이 제때 발동하며 승리하는 모습을 확인하세요!',
  };
  return `
    <div class="ftue-banner">
      <div>${messages[realState.ftueStep] ?? ''}</div>
      <button id="btn-skip-ftue" class="btn btn-sm">닫기</button>
    </div>
  `;
}

function renderEndgameFtueBanner(): string {
  if (realState.endgameFtueSeen || simSession) return '';
  const hasMaxLevel = realState.roster.some((c) => c.level >= MAX_LEVEL);
  if (!hasMaxLevel) return '';
  return `
    <div class="ftue-banner" style="background:linear-gradient(90deg, #eff6ff, #f5f3ff); border-color:#818cf8;">
      <div>
        <strong>🏆 [시즌 1 만렙(Lv.10) 엔드게임 해금!]</strong>
        이제 Lv.10 특수 보스(<strong>기억의 서고지기</strong>: 부캐용 📘경험치 서적 / <strong>레테</strong>: 💎스탯 초기화석)와
        <strong>2 → 3 → 4단계 원소 파밍 사다리(🔥불 ▶ 🌪️바람 ▶ ⛰️땅 ▶ 💧물)</strong>가 열렸습니다!
        앞 보스에서 파밍한 속성 장비로 다음 보스를 상성 우위로 공략하고, 4단계 풀장비로 최종 보스 <strong>아키텍트</strong>에 도전하세요.
      </div>
      <button id="btn-dismiss-endgame-ftue" class="btn btn-primary btn-sm">이해했어요</button>
    </div>
  `;
}

function renderApp(): void {
  const root = document.querySelector<HTMLElement>('#app')!;
  if (renderer && activeTab !== 'raid') {
    renderer.destroy();
    renderer = null;
  }

  const active = getActiveState();

  root.innerHTML = `
    <div class="app-shell">
      <header class="top-header">
        <div class="brand-group">
          <div class="brand-logo">✦</div>
          <div>
            <h1 class="brand-title">
              아스트라 기공단: 전술각인
              <span class="badge badge-blue">v1.6</span>
            </h1>
          </div>
        </div>
        <div class="header-actions">
          <button id="btn-sound" class="btn btn-sm">${realState.soundEnabled ? '🔊 효과음' : '🔇 음소거'}</button>
          <button id="btn-export-save" class="btn btn-sm">💾 저장</button>
          <button id="btn-import-save" class="btn btn-sm">📂 복원</button>
          <input id="input-import-save" type="file" accept=".json,application/json" style="display:none;" />
          <button id="btn-reset-save" class="btn btn-danger btn-sm">♻️ 초기화</button>
        </div>
      </header>

      ${renderSimSandboxBar()}
      ${renderFtueBanner()}
      ${renderEndgameFtueBanner()}

      <div class="tab-bar-wrap">
        <nav class="tab-bar">
          <button class="tab-btn ${activeTab === 'raid' ? 'active' : ''}" data-tab="raid">⚔️ 레이드</button>
          <button class="tab-btn ${activeTab === 'roster' ? 'active' : ''}" data-tab="roster">⚡ 기공단</button>
          <button class="tab-btn ${activeTab === 'forge' ? 'active' : ''}" data-tab="forge">🔨 대장간</button>
          <button class="tab-btn ${activeTab === 'bestiary' ? 'active' : ''}" data-tab="bestiary">📖 도감</button>
        </nav>
        <div class="element-chart-pill">
          <span>상성</span>
          <strong>🔥불 ▶ 🌪️바람 ▶ ⛰️땅 ▶ 💧물 ▶ 🔥불</strong>
          <span>(±30%)</span>
          ${helpButtonHtml('element_rules')}
        </div>
      </div>

      <main id="tab-content"></main>
    </div>
  `;

  // 샌드박스 전역 바 버튼
  root.querySelector('#btn-sim-reset')?.addEventListener('click', () => {
    if (!simSession) return;
    simSession.workingState = cloneState(simSession.initialSnapshot);
    simSession.dirty = false;
    replayResult = null;
    renderApp();
    showToast('🔄 시뮬레이션 시작 시점 데이터로 초기화되었습니다.');
  });
  root.querySelector('#btn-sim-commit')?.addEventListener('click', commitSandboxToRealState);
  root.querySelector('#btn-sim-copy-scripts')?.addEventListener('click', copyScriptsOnlyToRealState);
  root.querySelector('#btn-sim-exit')?.addEventListener('click', tryExitSimulation);

  root.querySelector('#btn-sound')?.addEventListener('click', () => {
    realState.soundEnabled = !realState.soundEnabled;
    sfx.enabled = realState.soundEnabled;
    persistSaveState(realState);
    renderApp();
    showToast(realState.soundEnabled ? '🔊 효과음이 켜졌습니다.' : '🔇 효과음이 꺼졌습니다.');
  });

  root.querySelector('#btn-export-save')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(realState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `astral_script_save_${realState.accountId}_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('💾 실제 계정 세이브 JSON 파일을 다운로드했습니다.');
  });

  const fileInput = root.querySelector<HTMLInputElement>('#input-import-save');
  root.querySelector('#btn-import-save')?.addEventListener('click', () => {
    fileInput?.click();
  });
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as SaveState;
        if (!parsed || !Array.isArray(parsed.roster) || !Array.isArray(parsed.activePartyIds)) {
          showToast('⚠️ 올바른 세이브 JSON 파일이 아닙니다.');
          return;
        }
        simSession = null;
        realState = {
          ...createInitialSaveState(),
          ...parsed,
          recentRaids: Array.isArray(parsed.recentRaids) ? parsed.recentRaids : [],
        };
        sfx.enabled = realState.soundEnabled;
        liveResult = null;
        liveFinished = false;
        replayResult = null;
        lastRewards = [];
        raidMode = 'live';
        persistSaveState(realState);
        renderApp();
        showToast('📂 세이브 파일을 성공적으로 불러왔습니다!');
      } catch {
        showToast('⚠️ JSON 파싱 중 오류가 발생했습니다.');
      }
    };
    reader.readAsText(file);
  });

  root.querySelector('#btn-reset-save')?.addEventListener('click', () => {
    if (!confirm('모든 진행도와 장비, 스크립트를 초기 상태로 되돌릴까요?')) return;
    simSession = null;
    realState = resetSaveState();
    liveResult = null;
    liveFinished = false;
    replayResult = null;
    lastRewards = [];
    raidMode = 'live';
    renderApp();
    showToast('♻️ 초기 상태로 복원되었습니다.');
  });

  root.querySelector('#btn-skip-ftue')?.addEventListener('click', () => {
    realState.ftueCompleted = true;
    persistSaveState(realState);
    renderApp();
  });

  root.querySelector('#btn-dismiss-endgame-ftue')?.addEventListener('click', () => {
    realState.endgameFtueSeen = true;
    persistSaveState(realState);
    renderApp();
  });

  root.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.tab as TabId;
      if (nextTab === activeTab) return;
      if (activeTab === 'raid' && !confirmAbandonLiveRaidIfRunning()) return;
      activeTab = nextTab;
      renderApp();
    });
  });

  const content = root.querySelector<HTMLElement>('#tab-content')!;
  if (activeTab === 'raid') {
    renderRaidTab(content);
  } else if (activeTab === 'roster') {
    renderRosterTab(content, {
      state: active,
      onSaveAndRender: saveAndRender,
      onJumpToRaid: () => {
        activeTab = 'raid';
        renderApp();
      },
      onImportBlueprint: enterBlueprintSandbox,
    });
  } else if (activeTab === 'forge') {
    renderForgeTab(content, {
      state: active,
      isSimulationMode: Boolean(simSession),
      onSaveAndRender: saveAndRender,
    });
  } else if (activeTab === 'bestiary') {
    renderBestiaryTab(content, active);
  }
}

initGlobalHelpTips();
renderApp();
