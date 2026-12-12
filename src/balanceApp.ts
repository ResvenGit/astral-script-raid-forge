// ─────────────────────────────────────────────────────────────
// GUI 밸런스 튜닝 대시보드 (`balance.html`)
// 보스 스탯/패턴 실시간 슬라이더 조정 · 정적 감사 · 50~100회 시뮬레이션 · 전체 매트릭스 · JSON 복사
// ─────────────────────────────────────────────────────────────

import './ui/styles.css';
import {
  auditBoss,
  buildBenchmarkParty,
  getCounterElementForBoss,
  runBatchSimulation,
  type BatchSimSummary,
  type BenchmarkElementMode,
  type BenchmarkGearTier,
} from './core/balanceAudit';
import { BOSSES, BOSS_STAGE_GROUP_LABELS, BOSS_STAGE_GROUP_ORDER } from './core/data/gameData';
import { ELEMENT_ICONS, ELEMENT_LABELS } from './core/elements';
import type { BossDef } from './core/types';

function cloneBoss(b: BossDef): BossDef {
  return JSON.parse(JSON.stringify(b)) as BossDef;
}

let selectedBossId = 'architect';
let workingBoss: BossDef = cloneBoss(BOSSES.find((b) => b.id === selectedBossId) ?? BOSSES[0]);
let benchLevel = 10;
let benchGear: BenchmarkGearTier = 'epic';
let benchElementMode: BenchmarkElementMode = 'advantage';
let trials = 50;
let lastSim: BatchSimSummary | null = null;
let matrixRows: Array<{
  boss: BossDef;
  t1: BatchSimSummary;
  t2: BatchSimSummary;
  t3: BatchSimSummary;
  t4: BatchSimSummary;
}> | null = null;
let toastMsg = '';

function setToast(msg: string): void {
  toastMsg = msg;
  render();
  window.setTimeout(() => {
    if (toastMsg === msg) {
      toastMsg = '';
      render();
    }
  }, 2600);
}

function render(): void {
  const root = document.querySelector<HTMLElement>('#balance-app')!;
  const el = getCounterElementForBoss(workingBoss.element, benchElementMode);
  const { party, equipments, craftedSkills } = buildBenchmarkParty(benchLevel, benchGear, el);
  const audit = auditBoss(workingBoss, party, equipments);

  const severityColor =
    audit.severity === 'danger' ? '#dc2626' : audit.severity === 'warn' ? '#d97706' : '#059669';

  root.innerHTML = `
    <div style="max-width:1180px; margin:0 auto; padding:18px 16px 48px;">
      <header class="top-header" style="margin-bottom:14px;">
        <div class="brand-group">
          <div class="brand-logo" style="background:linear-gradient(135deg,#4f46e5,#0ea5e9);">⚖️</div>
          <div>
            <h1 class="brand-title">
              아스트라 기공단 — 밸런싱 스튜디오
              <span class="badge badge-purple">GUI Balance Tool</span>
            </h1>
          </div>
        </div>
        <div class="header-actions">
          <a href="./index.html" class="btn btn-sm" style="text-decoration:none;">🎮 게임으로 돌아가기</a>
          <button id="btn-run-matrix" class="btn btn-replay-accent btn-sm">📊 전체 엔드게임 매트릭스 (30시드)</button>
        </div>
      </header>

      ${
        toastMsg
          ? `<div class="ftue-banner" style="margin-bottom:12px;"><div>${toastMsg}</div></div>`
          : ''
      }

      <div class="balance-layout-grid">
        <!-- 좌측: 보스 선택 & 스탯/패턴 슬라이더 -->
        <div class="panel">
          <div class="panel-title">
            <span>🎛️ 보스 파라미터 실시간 튜닝</span>
            <button id="btn-reset-boss" class="btn btn-sm">↺ 원본 수치로 복원</button>
          </div>

          <div style="margin-bottom:12px;">
            <label class="muted" style="display:block; font-size:0.78rem; margin-bottom:4px;">대상 보스 선택</label>
            <select id="bal-boss-select" style="width:100%;">
              ${BOSS_STAGE_GROUP_ORDER.map((group) => {
                const list = BOSSES.filter((b) => b.stageGroup === group);
                if (!list.length) return '';
                return `
                  <optgroup label="${BOSS_STAGE_GROUP_LABELS[group]}">
                    ${list
                      .map(
                        (b) =>
                          `<option value="${b.id}" ${b.id === selectedBossId ? 'selected' : ''}>${
                            ELEMENT_ICONS[b.element]
                          } ${b.name} (HP ${b.hp} / ATK ${b.atk} / DEF ${b.def})</option>`
                      )
                      .join('')}
                  </optgroup>
                `;
              }).join('')}
            </select>
          </div>

          <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:10px; margin-bottom:14px;">
            <div class="card" style="padding:10px;">
              <div style="display:flex; justify-content:space-between; font-size:0.82rem;">
                <strong>체력 (HP)</strong><span>${workingBoss.hp}</span>
              </div>
              <input id="sl-hp" type="range" min="1000" max="25000" step="100" value="${workingBoss.hp}" style="width:100%;" />
              <input id="num-hp" type="number" value="${workingBoss.hp}" step="100" style="width:100%; margin-top:4px;" />
            </div>
            <div class="card" style="padding:10px;">
              <div style="display:flex; justify-content:space-between; font-size:0.82rem;">
                <strong>공격력 (ATK)</strong><span>${workingBoss.atk}</span>
              </div>
              <input id="sl-atk" type="range" min="30" max="260" step="2" value="${workingBoss.atk}" style="width:100%;" />
              <input id="num-atk" type="number" value="${workingBoss.atk}" step="2" style="width:100%; margin-top:4px;" />
            </div>
            <div class="card" style="padding:10px;">
              <div style="display:flex; justify-content:space-between; font-size:0.82rem;">
                <strong>방어력 (DEF)</strong><span>${workingBoss.def}</span>
              </div>
              <input id="sl-def" type="range" min="0" max="80" step="1" value="${workingBoss.def}" style="width:100%;" />
              <input id="num-def" type="number" value="${workingBoss.def}" step="1" style="width:100%; margin-top:4px;" />
            </div>
            <div class="card" style="padding:10px;">
              <div style="display:flex; justify-content:space-between; font-size:0.82rem;">
                <strong>평타 간격 (초)</strong><span>${workingBoss.basicAttackInterval}s</span>
              </div>
              <input id="sl-bai" type="range" min="1.4" max="4.0" step="0.1" value="${workingBoss.basicAttackInterval}" style="width:100%;" />
              <input id="num-bai" type="number" value="${workingBoss.basicAttackInterval}" step="0.1" style="width:100%; margin-top:4px;" />
            </div>
          </div>

          <div class="muted" style="font-size:0.78rem; font-weight:700; margin-bottom:6px;">⚔️ 보스 패턴 계수 & 주기 미세 조정</div>
          <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:12px;">
            ${workingBoss.patterns
              .map(
                (p, idx) => `
              <div class="card" style="padding:8px 10px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                <div style="font-size:0.8rem;">
                  <strong>${p.name}</strong> <span class="badge">${p.category}</span>
                </div>
                <div style="display:flex; gap:8px; align-items:center; font-size:0.78rem;">
                  <label>배율 <input class="pat-mult" data-idx="${idx}" type="number" step="0.05" value="${p.powerMult}" style="width:68px;" /></label>
                  <label>주기(s) <input class="pat-int" data-idx="${idx}" type="number" step="1" value="${p.interval}" style="width:58px;" /></label>
                </div>
              </div>
            `
              )
              .join('')}
          </div>

          <button id="btn-copy-json" class="btn btn-sm" style="width:100%;">📋 튜닝된 보스 JSON 클립보드 복사</button>
        </div>

        <!-- 우측: 벤치마크 파티 설정 · 정적 감사 · 시뮬레이션 결과 -->
        <div style="display:flex; flex-direction:column; gap:14px;">
          <div class="panel">
            <div class="panel-title"><span>👥 벤치마크 파티 조건</span></div>
            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:10px;">
              <div>
                <div class="muted" style="font-size:0.74rem;">파티 레벨</div>
                <select id="bench-level" style="width:100%;">
                  ${[1, 3, 6, 8, 10]
                    .map((lv) => `<option value="${lv}" ${benchLevel === lv ? 'selected' : ''}>Lv.${lv}</option>`)
                    .join('')}
                </select>
              </div>
              <div>
                <div class="muted" style="font-size:0.74rem;">장비 단계 (3슬롯 동조)</div>
                <select id="bench-gear" style="width:100%;">
                  <option value="none" ${benchGear === 'none' ? 'selected' : ''}>무장비</option>
                  <option value="low" ${benchGear === 'low' ? 'selected' : ''}>1단계 풀장비</option>
                  <option value="mid" ${benchGear === 'mid' ? 'selected' : ''}>2단계 풀장비</option>
                  <option value="high" ${benchGear === 'high' ? 'selected' : ''}>3단계 풀장비</option>
                  <option value="epic" ${benchGear === 'epic' ? 'selected' : ''}>4단계 풀장비</option>
                </select>
              </div>
              <div>
                <div class="muted" style="font-size:0.74rem;">상성 세팅</div>
                <select id="bench-el-mode" style="width:100%;">
                  <option value="advantage" ${benchElementMode === 'advantage' ? 'selected' : ''}>상성 우위 (${ELEMENT_LABELS[el]})</option>
                  <option value="neutral" ${benchElementMode === 'neutral' ? 'selected' : ''}>무상성/동조</option>
                  <option value="disadvantage" ${benchElementMode === 'disadvantage' ? 'selected' : ''}>역상성 테스트</option>
                </select>
              </div>
            </div>

            <div style="display:flex; gap:8px; align-items:center;">
              <button id="btn-sim-50" class="btn btn-primary" style="flex:1;">▶ 50회 시뮬레이션</button>
              <button id="btn-sim-100" class="btn btn-replay-accent" style="flex:1;">▶ 100회 정밀 시뮬레이션</button>
            </div>
          </div>

          <!-- 정적 보스 감사 카드 -->
          <div class="panel" style="border-left:4px solid ${severityColor};">
            <div class="panel-title">
              <span>📐 정적 보스 감사 (수학적 사전 검증)</span>
              <span class="badge" style="color:${severityColor}; font-weight:800;">${audit.severity.toUpperCase()}</span>
            </div>
            <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px; font-size:0.82rem; margin-bottom:8px;">
              <div class="card" style="padding:8px;">
                <div class="muted">최대 버스터 vs 탱커(HP+방벽)</div>
                <strong>${audit.maxBusterDamage} / ${audit.tankMaxHp + audit.tankExpectedShield} (${Math.round(audit.oneShotRatio * 100)}%)</strong>
              </div>
              <div class="card" style="padding:8px;">
                <div class="muted">보스 DTPS vs 파티 EHPS</div>
                <strong>${audit.bossDtps} / ${audit.partyEhps} (비율 ${audit.sustainRatio})</strong>
              </div>
            </div>
            ${
              audit.warnings.length > 0
                ? audit.warnings.map((w) => `<div style="font-size:0.8rem; color:${severityColor}; margin-top:3px;">${w}</div>`).join('')
                : '<div style="font-size:0.8rem; color:#059669;">✅ 원샷 절벽 및 유지력 비율이 안정 범위 내에 있습니다.</div>'
            }
          </div>

          <!-- 시뮬레이션 결과 카드 -->
          <div class="panel">
            <div class="panel-title">
              <span>📈 N회 시뮬레이션 실측 결과</span>
              <span class="muted">${lastSim ? `${lastSim.trials}회 실행 완료` : '실행 전'}</span>
            </div>
            ${
              lastSim
                ? `
              <div style="margin-bottom:10px;">
                <div style="display:flex; justify-content:space-between; font-size:1.05rem; font-weight:800; margin-bottom:6px;">
                  <span>승률</span>
                  <span style="color:${
                    lastSim.winRatePct >= 40 && lastSim.winRatePct <= 60
                      ? '#7c3aed'
                      : lastSim.winRatePct > 60
                        ? '#059669'
                        : '#dc2626'
                  }">${lastSim.winRatePct}% (${lastSim.wins} / ${lastSim.trials})</span>
                </div>
                <div style="height:14px; background:#e5e7eb; border-radius:999px; overflow:hidden;">
                  <div style="height:100%; width:${lastSim.winRatePct}%; background:linear-gradient(90deg,#2563eb,#7c3aed);"></div>
                </div>
              </div>
              <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px; font-size:0.82rem;">
                <div class="card" style="padding:8px;"><div class="muted">평균 전투 시간</div><strong>${lastSim.avgDurationSec}초</strong></div>
                <div class="card" style="padding:8px;"><div class="muted">평균 사망 횟수</div><strong>${lastSim.avgDeaths}회</strong></div>
              </div>
              <div class="muted" style="font-size:0.8rem; margin-top:8px;">주요 패인 1위: <strong>${lastSim.topFailureReason}</strong></div>
            `
                : '<div class="muted">상단 [▶ 50회 시뮬레이션] 버튼을 눌러 현재 파라미터의 승률을 측정하세요.</div>'
            }
          </div>
        </div>
      </div>

      ${
        matrixRows
          ? `
        <div class="panel" style="margin-top:16px;">
          <div class="panel-title">
            <span>📊 시즌 1 엔드게임 전체 매트릭스 (Lv.10 상성 우위 파티 · 30시드 기준)</span>
          </div>
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
              <thead>
                <tr style="border-bottom:2px solid var(--border); text-align:left;">
                  <th style="padding:6px;">구간</th>
                  <th style="padding:6px;">보스</th>
                  <th style="padding:6px;">HP / ATK / DEF</th>
                  <th style="padding:6px;">1단계(상성)</th>
                  <th style="padding:6px;">2단계(상성)</th>
                  <th style="padding:6px;">3단계(상성)</th>
                  <th style="padding:6px;">4단계(상성)</th>
                </tr>
              </thead>
              <tbody>
                ${matrixRows
                  .map(
                    (r) => `
                  <tr style="border-bottom:1px solid var(--border);">
                    <td style="padding:6px;">${r.boss.stageGroup}</td>
                    <td style="padding:6px;"><strong>${ELEMENT_ICONS[r.boss.element]} ${r.boss.name}</strong></td>
                    <td style="padding:6px;">${r.boss.hp} / ${r.boss.atk} / ${r.boss.def}</td>
                    <td style="padding:6px;">${r.t1.winRatePct}% (${r.t1.avgDurationSec}s)</td>
                    <td style="padding:6px;">${r.t2.winRatePct}% (${r.t2.avgDurationSec}s)</td>
                    <td style="padding:6px;">${r.t3.winRatePct}% (${r.t3.avgDurationSec}s)</td>
                    <td style="padding:6px;"><strong>${r.t4.winRatePct}%</strong> (${r.t4.avgDurationSec}s)</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `
          : ''
      }
    </div>
  `;

  // 이벤트 바인딩
  root.querySelector('#bal-boss-select')?.addEventListener('change', (e) => {
    selectedBossId = (e.target as HTMLSelectElement).value;
    workingBoss = cloneBoss(BOSSES.find((b) => b.id === selectedBossId) ?? BOSSES[0]);
    lastSim = null;
    render();
  });

  root.querySelector('#btn-reset-boss')?.addEventListener('click', () => {
    workingBoss = cloneBoss(BOSSES.find((b) => b.id === selectedBossId) ?? BOSSES[0]);
    lastSim = null;
    setToast('↺ 원본 보스 수치로 복원했습니다.');
  });

  const bindRangePair = (slId: string, numId: string, onVal: (v: number) => void) => {
    root.querySelector(slId)?.addEventListener('input', (e) => {
      onVal(Number((e.target as HTMLInputElement).value));
      render();
    });
    root.querySelector(numId)?.addEventListener('change', (e) => {
      onVal(Number((e.target as HTMLInputElement).value));
      render();
    });
  };
  bindRangePair('#sl-hp', '#num-hp', (v) => (workingBoss.hp = Math.max(100, Math.round(v))));
  bindRangePair('#sl-atk', '#num-atk', (v) => (workingBoss.atk = Math.max(10, Math.round(v))));
  bindRangePair('#sl-def', '#num-def', (v) => (workingBoss.def = Math.max(0, Math.round(v))));
  bindRangePair('#sl-bai', '#num-bai', (v) => (workingBoss.basicAttackInterval = Math.max(1.0, Number(v.toFixed(1)))));

  root.querySelectorAll<HTMLInputElement>('.pat-mult').forEach((inp) => {
    inp.addEventListener('change', () => {
      const idx = Number(inp.dataset.idx);
      workingBoss.patterns[idx].powerMult = Math.max(0, Number(inp.value));
      render();
    });
  });
  root.querySelectorAll<HTMLInputElement>('.pat-int').forEach((inp) => {
    inp.addEventListener('change', () => {
      const idx = Number(inp.dataset.idx);
      workingBoss.patterns[idx].interval = Math.max(4, Number(inp.value));
      render();
    });
  });

  root.querySelector('#bench-level')?.addEventListener('change', (e) => {
    benchLevel = Number((e.target as HTMLSelectElement).value);
    render();
  });
  root.querySelector('#bench-gear')?.addEventListener('change', (e) => {
    benchGear = (e.target as HTMLSelectElement).value as BenchmarkGearTier;
    render();
  });
  root.querySelector('#bench-el-mode')?.addEventListener('change', (e) => {
    benchElementMode = (e.target as HTMLSelectElement).value as BenchmarkElementMode;
    render();
  });

  const executeSim = (n: number) => {
    trials = n;
    lastSim = runBatchSimulation(workingBoss, party, equipments, craftedSkills, trials);
    render();
  };
  root.querySelector('#btn-sim-50')?.addEventListener('click', () => executeSim(50));
  root.querySelector('#btn-sim-100')?.addEventListener('click', () => executeSim(100));

  root.querySelector('#btn-copy-json')?.addEventListener('click', async () => {
    const json = JSON.stringify(workingBoss, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      setToast('📋 튜닝된 보스 JSON을 클립보드에 복사했습니다!');
    } catch {
      prompt('아래 JSON을 복사하세요:', json);
    }
  });

  root.querySelector('#btn-run-matrix')?.addEventListener('click', () => {
    const endgameBosses = BOSSES.filter((b) => b.stageGroup !== 'leveling');
    matrixRows = endgameBosses.map((b) => {
      const adv = getCounterElementForBoss(b.element, 'advantage');
      const p1 = buildBenchmarkParty(10, 'low', adv);
      const p2 = buildBenchmarkParty(10, 'mid', adv);
      const p3 = buildBenchmarkParty(10, 'high', adv);
      const p4 = buildBenchmarkParty(10, 'epic', adv);
      return {
        boss: b,
        t1: runBatchSimulation(b, p1.party, p1.equipments, p1.craftedSkills, 30),
        t2: runBatchSimulation(b, p2.party, p2.equipments, p2.craftedSkills, 30),
        t3: runBatchSimulation(b, p3.party, p3.equipments, p3.craftedSkills, 30),
        t4: runBatchSimulation(b, p4.party, p4.equipments, p4.craftedSkills, 30),
      };
    });
    setToast('📊 전체 엔드게임 보스 매트릭스 계산이 완료되었습니다!');
  });
}

render();
