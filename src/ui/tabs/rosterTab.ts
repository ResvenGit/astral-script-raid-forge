// ─────────────────────────────────────────────────────────────
// 기공단 & 전술각인 탭 — 4인 편성 · 스탯/장비 · 스크립트 에디터 · 코드 공유
// ─────────────────────────────────────────────────────────────

import { encodeBlueprint } from '../../core/blueprint';
import {
  BASE_SKILLS,
  CONDITION_LABELS,
  getEquipmentGradeLabel,
  MAX_LEVEL,
  POINT_VALUES,
  SKILL_TAG_DESCRIPTIONS,
  SKILL_TAG_LABELS,
  XP_BOOK_VALUE,
} from '../../core/data/gameData';
import { ELEMENT_COLORS, ELEMENT_ICONS, ELEMENT_LABELS } from '../../core/elements';
import {
  computeCharacterStats,
  critRatingToRate,
  grantXpToCharacter,
  hasteToCdr,
  resolveSkill,
  xpNeededForLevel,
} from '../../core/stats';
import type { ConditionType, SaveState, SkillDef } from '../../core/types';
import { helpButtonHtml } from '../helpTip';

export interface RosterTabContext {
  state: SaveState;
  onSaveAndRender: (toastMsg?: string) => void;
  onJumpToRaid: () => void;
  onImportBlueprint: (code: string) => void;
}

let selectedCharId = 'bron';

const STAT_KO_LABELS: Record<'hp' | 'pAtk' | 'mAtk' | 'def' | 'crit' | 'cdr', string> = {
  hp: '체력',
  pAtk: '물리공격',
  mAtk: '마법공격',
  def: '방어력',
  crit: '치명타',
  cdr: '쿨감',
};

const ALL_CONDITIONS: ConditionType[] = [
  'boss_charging',
  'self_not_top_aggro',
  'self_is_top_aggro',
  'self_hp_below',
  'ally_hp_below',
  'ally_dead',
  'ally_silenced',
  'ally_has_dot',
  'adds_alive',
  'always',
];

export function renderRosterTab(container: HTMLElement, ctx: RosterTabContext): void {
  const { state } = ctx;
  if (!state.roster.some((c) => c.id === selectedCharId)) {
    selectedCharId = state.roster[0]?.id ?? '';
  }
  const char = state.roster.find((c) => c.id === selectedCharId)!;
  const { stats, attackElement, defenseElement, elementSyncBonus } = computeCharacterStats(char, state.equipments);

  const allAvailableSkills: SkillDef[] = [
    ...Object.values(BASE_SKILLS).filter((s) => s.id !== 'basic_attack'),
    ...state.craftedSkills,
  ];

  // FTUE 단계 1: 브론 방벽 올리기 유도 하이라이트 체크
  const isFtueFixTarget = !state.ftueCompleted && state.ftueStep === 1 && char.id === 'bron';

  container.innerHTML = `
    <div class="grid-2">
      <!-- 좌측: 기공단 로스터 & 출격 파티(최대 4인) -->
      <div class="panel">
        <h3 class="panel-title">
          <span>🧑‍🤝‍🧑 기공단 로스터 (${state.roster.length}/8인 · 출격 ${state.activePartyIds.length}/4인)</span>
          <button id="btn-add-char" class="btn btn-sm btn-primary" ${state.roster.length >= 8 ? 'disabled' : ''}>+ 새 대원 영입</button>
        </h3>
        <div style="display:flex; flex-direction:column; gap:8px;">
          ${state.roster
            .map((c) => {
              const info = computeCharacterStats(c, state.equipments);
              const isActive = state.activePartyIds.includes(c.id);
              const isSelected = c.id === char.id;
              return `
                <div class="card roster-card" data-id="${c.id}" style="cursor:pointer; border-color:${
                  isSelected ? 'var(--accent-blue)' : 'var(--border)'
                }; background:${isSelected ? '#eff6ff' : 'var(--bg-surface)'}">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <div>
                      <strong>${c.name}</strong>
                      <span class="badge">Lv.${c.level}</span>
                      <span class="badge" style="color:${ELEMENT_COLORS[info.attackElement]};" title="공격 속성 (무기)">⚔️${ELEMENT_ICONS[info.attackElement]}</span>
                      <span class="badge" style="color:${ELEMENT_COLORS[info.defenseElement]};" title="방어 속성 (방어구)">🛡️${ELEMENT_ICONS[info.defenseElement]}</span>
                      ${
                        info.elementSyncBonus > 0
                          ? '<span class="badge badge-gold">✨+10%</span>'
                          : ''
                      }
                      ${
                        c.pendingPoints > 0
                          ? `<span class="badge badge-blue">+${c.pendingPoints}pt</span>`
                          : ''
                      }
                      <div class="muted">${c.roleTitle} · XP ${c.xp}/${xpNeededForLevel(c.level)}</div>
                    </div>
                    <label style="display:flex; align-items:center; gap:5px; font-size:0.8rem;" onclick="event.stopPropagation()">
                      <input type="checkbox" class="party-toggle" data-id="${c.id}" ${isActive ? 'checked' : ''} ${
                        !isActive && state.activePartyIds.length >= 4 ? 'disabled' : ''
                      } />
                      출격
                    </label>
                  </div>
                  <div class="muted" style="margin-top:6px;">
                    체력 ${info.stats.hp} · 물공 ${info.stats.pAtk} · 마공 ${info.stats.mAtk} · 방어 ${info.stats.def} · 치명 ${(
                      info.stats.critRate * 100
                    ).toFixed(1)}% · 쿨감 ${(info.stats.cdr * 100).toFixed(1)}%
                  </div>
                  <div class="muted" style="margin-top:2px; font-size:0.73rem;">
                    투자: 체${c.allocatedPoints.hp} 물${c.allocatedPoints.pAtk} 마${c.allocatedPoints.mAtk} 방${c.allocatedPoints.def} 치${c.allocatedPoints.crit} 쿨${c.allocatedPoints.cdr}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <!-- 전술 설계도 코드 공유 (방송 참여용) -->
        <div style="margin-top:16px; padding-top:14px; border-top:1px solid var(--border);">
          <h4 style="margin:0 0 8px; font-size:0.9rem; color:var(--accent-gold)">📡 전술 설계도 코드 공유 (방송/시청자 대회용)</h4>
          <div style="display:flex; gap:8px; margin-bottom:8px;">
            <button id="btn-copy-bp" class="btn btn-gold btn-sm">📋 내 전술 코드 복사</button>
            <button id="btn-import-bp" class="btn btn-sm">📥 코드 불러오기</button>
          </div>
          <input id="bp-input" type="text" placeholder="AS1-... 전술 코드를 여기에 붙여넣고 불러오기" style="width:100%;" />
        </div>
      </div>

      <!-- 우측: 선택 캐릭터 상세 (스탯 배분 · 장비 · 스킬 · 전술 스크립트) -->
      <div class="panel">
        <h3 class="panel-title">
          <span style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span>${char.name} — 전술각인 &amp; 무장</span>
            <button id="btn-rename-char" class="btn btn-sm" style="padding:2px 7px; font-size:0.74rem;">✏️ 이름 변경</button>
            ${
              state.roster.length > 1
                ? `<button id="btn-del-char" class="btn btn-danger btn-sm" style="padding:2px 7px; font-size:0.74rem;">방출</button>`
                : ''
            }
          </span>
          <span style="display:flex; gap:5px; flex-wrap:wrap;">
            <span class="badge" style="color:${ELEMENT_COLORS[attackElement]};">⚔️ 공격: ${ELEMENT_ICONS[attackElement]} ${ELEMENT_LABELS[attackElement]}</span>
            <span class="badge" style="color:${ELEMENT_COLORS[defenseElement]};">🛡️ 방어: ${ELEMENT_ICONS[defenseElement]} ${ELEMENT_LABELS[defenseElement]}</span>
            ${
              elementSyncBonus > 0
                ? '<span class="badge badge-gold">✨ 공·방 일치 +10%</span>'
                : ''
            }
          </span>
        </h3>

        <!-- 스탯 포인트 배분 영역 (점감 곡선 적용 · 고정 위치 · 초기화석 사용) -->
        <div class="stat-alloc-box">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
            <span style="font-size:0.84rem; font-weight:700; display:inline-flex; align-items:center; gap:6px;">
              ✨ 스탯 포인트 배분 (잔여: <strong style="color:${char.pendingPoints > 0 ? 'var(--accent-blue)' : 'var(--text-sub)'}">${char.pendingPoints} pt</strong>)
              ${helpButtonHtml('stat_formula')}
            </span>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span class="muted" style="font-size:0.74rem;" title="치명타 = 5%+80%×R/(R+120), 쿨감 = H/(H+100)">
                치명 ${(stats.critRate * 100).toFixed(1)}% (R${stats.critRating}) · 쿨감 ${(stats.cdr * 100).toFixed(1)}% (가속${stats.haste})
              </span>
              <button id="btn-use-xp-book" class="btn btn-sm" ${
                state.xpBooks <= 0 || char.level >= MAX_LEVEL ? 'disabled' : ''
              } title="각인 경험치 서적 1권을 사용해 +${XP_BOOK_VALUE} XP를 즉시 지급합니다 (Lv.10 특수 보스 '기억의 서고지기' 격파 시 획득)">
                📘 1권 (+${XP_BOOK_VALUE}XP · 보유 ${state.xpBooks})
              </button>
              <button id="btn-use-xp-book-max" class="btn btn-sm" ${
                state.xpBooks <= 0 || char.level >= MAX_LEVEL ? 'disabled' : ''
              } title="Lv.10 만렙에 필요한 경험치 서적을 한 번에 사용합니다 (보유 부족 시 도달 가능 레벨 안내)">
                📘 만렙까지 일괄
              </button>
              <button id="btn-reset-char-stats" class="btn btn-sm" ${
                state.statResetStones <= 0 ||
                Object.values(char.allocatedPoints).reduce((a, b) => a + b, 0) === 0
                  ? 'disabled'
                  : ''
              } title="각인 초기화석 1개를 소모해 이 캐릭터의 투자 포인트를 전액 회수합니다 (Lv.10 특수 보스 '망각의 감시자 레테' 격파 시 획득)">
                💎 스탯 초기화 (보유 ${state.statResetStones}개)
              </button>
            </div>
          </div>
          <div class="stat-alloc-grid">
            ${(['hp', 'pAtk', 'mAtk', 'def', 'crit', 'cdr'] as const)
              .map((k) => {
                const pt = char.allocatedPoints[k];
                const disabled = char.pendingPoints <= 0;
                let gainHint = '';
                if (k === 'hp') gainHint = `+${POINT_VALUES.hp}`;
                else if (k === 'pAtk') gainHint = `+${POINT_VALUES.pAtk}`;
                else if (k === 'mAtk') gainHint = `+${POINT_VALUES.mAtk}`;
                else if (k === 'def') gainHint = `+${POINT_VALUES.def}`;
                else if (k === 'crit') {
                  const delta = (critRatingToRate(stats.critRating + POINT_VALUES.critRating) - stats.critRate) * 100;
                  gainHint = `+${delta.toFixed(1)}%p`;
                } else if (k === 'cdr') {
                  const delta = (hasteToCdr(stats.haste + POINT_VALUES.haste) - stats.cdr) * 100;
                  gainHint = `+${delta.toFixed(1)}%p`;
                }
                return `
                  <button class="btn btn-sm btn-spend-pt" data-stat="${k}" ${disabled ? 'disabled' : ''} title="${STAT_KO_LABELS[k]} +1 투자 시 예상 증가: ${gainHint}">
                    <div>+${STAT_KO_LABELS[k]}</div>
                    <div style="font-size:0.7rem; opacity:0.8;">${pt}pt (${gainHint})</div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <!-- 장비 3슬롯 (430px 모바일: 1열로 이름 잘림 방지) -->
        <div style="margin-bottom:12px;">
          <div class="muted" style="margin-bottom:4px;">장착 장비 (<strong>무기=공격속성 · 방어구=방어속성</strong>, 일치 시 +10%)</div>
          <div style="display:flex; flex-direction:column; gap:6px;">
            ${(['weapon', 'armor', 'accessory'] as const)
              .map((slot) => {
                const label = slot === 'weapon' ? '무기 (공격속성)' : slot === 'armor' ? '방어구 (방어속성)' : '장신구';
                const options = state.equipments.filter((e) => e.slot === slot);
                return `
                  <div>
                    <div class="muted" style="font-size:0.74rem;">${label}</div>
                    <select class="eq-select" data-slot="${slot}" style="width:100%;">
                      <option value="">(미장착)</option>
                      ${options
                        .map((e) => {
                          const wearer = state.roster.find(
                            (other) => other.id !== char.id && other.equipment[slot] === e.id
                          );
                          const wearerTag = wearer ? ` (${wearer.name} 착용 중)` : '';
                          return `<option value="${e.id}" ${char.equipment[slot] === e.id ? 'selected' : ''}>${
                            ELEMENT_ICONS[e.element]
                          } ${getEquipmentGradeLabel(e.ingredients)} ${e.name}${wearerTag}</option>`;
                        })
                        .join('')}
                    </select>
                  </div>
                `;
              })
              .join('')}
          </div>
          <!-- 장비 프리셋 바 (저장 줄 / 불러오기·삭제 줄 분리) -->
          <div style="display:flex; flex-direction:column; gap:6px; margin-top:8px; padding:8px 10px; background:#f8fafc; border:1px solid var(--border); border-radius:8px;">
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <span class="muted" style="font-size:0.76rem; font-weight:700; min-width:86px;">🛡️ 장비 프리셋</span>
              <input id="eq-preset-name" type="text" placeholder="새 프리셋 이름 (예: 화염탱커)" style="flex:1; min-width:140px; padding:4px 8px; font-size:0.78rem;" />
              <button id="btn-save-eq-preset" class="btn btn-sm">현재 세팅 저장</button>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <select id="eq-preset-select" style="flex:1; min-width:160px; padding:4px 8px; font-size:0.78rem;">
                <option value="">-- 저장된 장비 프리셋 (${state.equipmentPresets.length}) --</option>
                ${state.equipmentPresets.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}
              </select>
              <button id="btn-load-eq-preset" class="btn btn-sm">불러오기</button>
              <button id="btn-del-eq-preset" class="btn btn-danger btn-sm">선택 프리셋 삭제</button>
            </div>
          </div>
        </div>

        <!-- 스킬 구슬 3슬롯 (430px 모바일: 1열 배치 + 각 스킬 상세 설명) -->
        <div style="margin-bottom:14px;">
          <div class="muted" style="margin-bottom:4px;">장착 스킬 구슬 (최대 3개 · 제작 구슬은 1인 전용)</div>
          <div style="display:flex; flex-direction:column; gap:6px;">
            ${[0, 1, 2]
              .map((slotIdx) => {
                const currentId = char.equippedSkillIds[slotIdx] ?? '';
                const sk = resolveSkill(currentId, state.craftedSkills);
                const effCd = Math.max(1.2, sk.cooldown * (1 - stats.cdr)).toFixed(1);
                const desc = SKILL_TAG_DESCRIPTIONS[sk.tag];
                const detail = sk.scope === 'aoe' ? desc.aoeDesc : desc.singleDesc;
                return `
                  <div style="padding:7px 9px; background:#f8fafc; border:1px solid var(--border); border-radius:9px;">
                    <select class="skill-slot-select" data-slot="${slotIdx}" style="width:100%;">
                      ${allAvailableSkills
                        .map((s) => {
                          const wearer = s.isCrafted
                            ? state.roster.find((other) => other.id !== char.id && other.equippedSkillIds.includes(s.id))
                            : undefined;
                          const wearerTag = wearer ? ` (${wearer.name} 착용 중)` : '';
                          return `<option value="${s.id}" ${s.id === currentId ? 'selected' : ''}>${s.isCrafted ? '🔮 ' : ''}${
                            s.name
                          } (${SKILL_TAG_LABELS[s.tag]})${wearerTag}</option>`;
                        })
                        .join('')}
                    </select>
                    <div class="muted" style="font-size:0.72rem; margin-top:4px; line-height:1.38;">
                      <strong>${sk.damageType === 'magical' ? '✨마공' : '⚔️물공'} ${sk.power}x · 쿨 ${effCd}초 · ${sk.scope === 'aoe' ? '광역' : '단일'}</strong> — ${detail}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <!-- 하향식 전술 스크립트 에디터 -->
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <strong style="display:inline-flex; align-items:center; gap:6px;">⚡ 전술 각인 스크립트 (위→아래 순차) ${helpButtonHtml('tactical_script')}</strong>
            <button id="btn-add-rule" class="btn btn-sm" ${char.script.length >= 5 ? 'disabled' : ''}>+ 슬롯 추가</button>
          </div>
          <!-- 스킬/스크립트 프리셋 바 (저장 줄 / 불러오기·삭제 줄 분리) -->
          <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:8px; padding:8px 10px; background:#f8fafc; border:1px solid var(--border); border-radius:8px;">
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <span class="muted" style="font-size:0.76rem; font-weight:700; min-width:86px;">⚡ 스킬 프리셋</span>
              <input id="sk-preset-name" type="text" placeholder="새 프리셋 이름 (예: 이그니스 방벽)" style="flex:1; min-width:140px; padding:4px 8px; font-size:0.78rem;" />
              <button id="btn-save-sk-preset" class="btn btn-sm">현재 세팅 저장</button>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <select id="sk-preset-select" style="flex:1; min-width:160px; padding:4px 8px; font-size:0.78rem;">
                <option value="">-- 저장된 스킬 프리셋 (${state.skillPresets.length}) --</option>
                ${state.skillPresets.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}
              </select>
              <button id="btn-load-sk-preset" class="btn btn-sm">불러오기</button>
              <button id="btn-del-sk-preset" class="btn btn-danger btn-sm">선택 프리셋 삭제</button>
            </div>
          </div>
          ${
            isFtueFixTarget
              ? `<div class="diag-item warning" style="margin-bottom:8px;">
                  <strong>🎯 튜토리얼 미션:</strong> 아래 노란 테두리의 <strong>수호의 방벽</strong> 줄을 <strong>▲ 버튼</strong>으로 1~2번 슬롯까지 끌어올린 뒤 레이드에 재출격하세요!
                </div>`
              : ''
          }
          <div id="script-list">
            ${char.script
              .map((rule, idx) => {
                const needsThreshold = rule.condition.type === 'self_hp_below' || rule.condition.type === 'ally_hp_below';
                const isShieldHighlight = isFtueFixTarget && rule.skillId === 'aegis_barrier';
                const isMissingSkill = !rule.skillId || !char.equippedSkillIds.includes(rule.skillId);
                const equippedOptions = char.equippedSkillIds.map((sid) => resolveSkill(sid, state.craftedSkills));
                return `
                  <div class="script-row ${isShieldHighlight ? 'highlight-fix' : ''} ${isMissingSkill ? 'invalid-skill' : ''}">
                    <span class="script-slot-num">${idx + 1}</span>
                    <select class="rule-cond" data-idx="${idx}">
                      ${ALL_CONDITIONS.map(
                        (c) => `<option value="${c}" ${rule.condition.type === c ? 'selected' : ''}>${CONDITION_LABELS[c]}</option>`
                      ).join('')}
                    </select>
                    ${
                      needsThreshold
                        ? `<input type="number" class="rule-thresh" data-idx="${idx}" min="10" max="95" step="5" value="${
                            rule.condition.threshold ?? 50
                          }" style="width:62px;" />%`
                        : ''
                    }
                    <span>→</span>
                    <select class="rule-skill" data-idx="${idx}" style="${isMissingSkill ? 'border-color:#dc2626; color:#b91c1c; font-weight:700;' : ''}">
                      ${
                        isMissingSkill
                          ? '<option value="" selected>⚠️ 미장착 스킬 (반드시 선택하세요!)</option>'
                          : ''
                      }
                      ${equippedOptions
                        .map(
                          (sk) =>
                            `<option value="${sk.id}" ${rule.skillId === sk.id ? 'selected' : ''}>${sk.name}</option>`
                        )
                        .join('')}
                    </select>
                    <div style="margin-left:auto; display:flex; gap:4px;">
                      <button class="btn btn-sm btn-move-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
                      <button class="btn btn-sm btn-move-down" data-idx="${idx}" ${
                        idx === char.script.length - 1 ? 'disabled' : ''
                      }>▼</button>
                      <button class="btn btn-danger btn-sm btn-del-rule" data-idx="${idx}">✕</button>
                    </div>
                  </div>
                `;
              })
              .join('')}
            <div class="script-row" style="opacity:0.65;">
              <span class="script-slot-num">6</span>
              <span class="muted">조건 없음 (시스템 고정) → <strong>기본 공격</strong> (무행동 방지)</span>
            </div>
          </div>

          <div style="margin-top:12px; display:flex; justify-content:flex-end;">
            <button id="btn-go-raid" class="btn btn-primary">⚔️ 설정 완료 · 레이드 출격하러 가기</button>
          </div>
        </div>
      </div>
    </div>
  `;

  // 이벤트 바인딩
  container.querySelectorAll<HTMLElement>('.roster-card').forEach((card) => {
    card.addEventListener('click', () => {
      selectedCharId = card.dataset.id!;
      renderRosterTab(container, ctx);
    });
  });

  container.querySelectorAll<HTMLInputElement>('.party-toggle').forEach((chk) => {
    chk.addEventListener('change', () => {
      const id = chk.dataset.id!;
      if (chk.checked) {
        if (state.activePartyIds.length < 4 && !state.activePartyIds.includes(id)) {
          state.activePartyIds.push(id);
        }
      } else {
        if (state.activePartyIds.length > 1) {
          state.activePartyIds = state.activePartyIds.filter((x) => x !== id);
        }
      }
      ctx.onSaveAndRender();
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-spend-pt').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (char.pendingPoints <= 0) return;
      const stat = btn.dataset.stat as keyof typeof char.allocatedPoints;
      char.allocatedPoints[stat] += 1;
      char.pendingPoints -= 1;
      ctx.onSaveAndRender(`${char.name}의 ${STAT_KO_LABELS[stat]} +1 투자 완료`);
    });
  });

  container.querySelector('#btn-reset-char-stats')?.addEventListener('click', () => {
    if (state.statResetStones <= 0) return;
    const totalAllocated = Object.values(char.allocatedPoints).reduce((a, b) => a + b, 0);
    if (totalAllocated <= 0) return;
    const ok = confirm(
      `💎 각인 초기화석 1개를 사용하여 ${char.name}의 투자 포인트 ${totalAllocated}pt를 전부 회수하시겠습니까?`
    );
    if (!ok) return;
    state.statResetStones -= 1;
    char.pendingPoints += totalAllocated;
    char.allocatedPoints = { hp: 0, pAtk: 0, mAtk: 0, def: 0, crit: 0, cdr: 0 };
    ctx.onSaveAndRender(`💎 ${char.name}의 스탯 ${totalAllocated}pt가 초기화되었습니다! (잔여 초기화석 ${state.statResetStones}개)`);
  });

  // ── 각인 경험치 서적 사용 (1권 / 만렙까지 일괄) ───────────────────────
  container.querySelector('#btn-use-xp-book')?.addEventListener('click', () => {
    if (state.xpBooks <= 0 || char.level >= MAX_LEVEL) return;
    const prevLv = char.level;
    state.xpBooks -= 1;
    grantXpToCharacter(char, XP_BOOK_VALUE);
    const lvMsg = char.level > prevLv ? ` → 🎉 Lv.${char.level} 달성!` : '';
    ctx.onSaveAndRender(
      `📘 ${char.name}에게 경험치 서적 1권을 사용했습니다 (+${XP_BOOK_VALUE} XP${lvMsg}, 잔여 ${state.xpBooks}권)`
    );
  });

  container.querySelector('#btn-use-xp-book-max')?.addEventListener('click', () => {
    if (state.xpBooks <= 0 || char.level >= MAX_LEVEL) return;
    // 만렙(Lv.10)까지 필요한 총 XP 및 서적 권수 계산
    let remXp = xpNeededForLevel(char.level) - char.xp;
    for (let lv = char.level + 1; lv < MAX_LEVEL; lv++) {
      remXp += xpNeededForLevel(lv);
    }
    const neededBooks = Math.max(1, Math.ceil(remXp / XP_BOOK_VALUE));

    if (state.xpBooks < neededBooks) {
      // 보유량으로 도달 가능한 예상 레벨 시뮬레이션
      let simLv = char.level;
      let simXp = char.xp + state.xpBooks * XP_BOOK_VALUE;
      while (simLv < MAX_LEVEL && simXp >= xpNeededForLevel(simLv)) {
        simXp -= xpNeededForLevel(simLv);
        simLv += 1;
      }
      const shortage = neededBooks - state.xpBooks;
      const ok = confirm(
        `📘 만렙(Lv.${MAX_LEVEL})까지 경험치 서적 ${neededBooks}권이 필요하지만 현재 ${state.xpBooks}권만 보유 중입니다 (${shortage}권 부족).\n\n보유한 ${state.xpBooks}권을 모두 사용하면 Lv.${char.level} → Lv.${simLv}까지 성장합니다.\n보유 서적을 모두 사용하시겠습니까?`
      );
      if (!ok) return;
      const used = state.xpBooks;
      state.xpBooks = 0;
      grantXpToCharacter(char, used * XP_BOOK_VALUE);
      ctx.onSaveAndRender(
        `📘 보유 서적 ${used}권을 모두 사용해 ${char.name}이(가) Lv.${char.level}까지 성장했습니다! (만렙까지 ${shortage}권 추가 필요)`
      );
      return;
    }

    state.xpBooks -= neededBooks;
    grantXpToCharacter(char, neededBooks * XP_BOOK_VALUE);
    ctx.onSaveAndRender(
      `🎉 경험치 서적 ${neededBooks}권 일괄 사용! ${char.name}이(가) 만렙(Lv.${MAX_LEVEL})에 도달했습니다! (잔여 ${state.xpBooks}권)`
    );
  });

  // ── 대원 영입 / 이름 변경 / 방출 ─────────────────────────────────
  container.querySelector('#btn-add-char')?.addEventListener('click', () => {
    if (state.roster.length >= 8) return;
    const rawName = prompt('새 대원의 이름을 입력하세요 (최대 10자):', `신입 대원 ${state.roster.length + 1}`);
    if (rawName === null) return;
    const name = rawName.trim().slice(0, 10) || `대원 ${state.roster.length + 1}`;
    const newId = `char_${Date.now()}`;
    state.roster.push({
      id: newId,
      name,
      roleTitle: '자유 전술 기공사',
      avatarColor: '#6366f1',
      baseElement: 'none',
      level: 1,
      xp: 0,
      pendingPoints: 15, // 초기 15pt 자유 배분
      allocatedPoints: { hp: 0, pAtk: 0, mAtk: 0, def: 0, crit: 0, cdr: 0 },
      equipment: { weapon: null, armor: null, accessory: null },
      equippedSkillIds: ['power_strike', 'aegis_barrier', 'healing_light'],
      script: [{ id: `r_${Date.now()}`, condition: { type: 'always' }, skillId: 'power_strike' }],
    });
    selectedCharId = newId;
    ctx.onSaveAndRender(`🧑‍🤝‍🧑 새 대원 '${name}'이(가) 기공단에 합류했습니다! (초기 15pt 자유 배분 가능)`);
  });

  container.querySelector('#btn-rename-char')?.addEventListener('click', () => {
    const rawName = prompt(`'${char.name}'의 새 이름을 입력하세요 (최대 10자):`, char.name);
    if (rawName === null) return;
    const nextName = rawName.trim().slice(0, 10);
    if (!nextName) return;
    const oldName = char.name;
    char.name = nextName;
    ctx.onSaveAndRender(`✏️ '${oldName}'의 이름이 '${nextName}'(으)로 변경되었습니다.`);
  });

  container.querySelector('#btn-del-char')?.addEventListener('click', () => {
    if (state.roster.length <= 1) return;
    const ok = confirm(`'${char.name}' 대원을 기공단에서 방출할까요? (착용 중인 장비는 인벤토리로 돌아갑니다.)`);
    if (!ok) return;
    state.roster = state.roster.filter((c) => c.id !== char.id);
    state.activePartyIds = state.activePartyIds.filter((id) => id !== char.id);
    if (state.activePartyIds.length === 0 && state.roster.length > 0) {
      state.activePartyIds = [state.roster[0].id];
    }
    selectedCharId = state.roster[0]?.id ?? '';
    ctx.onSaveAndRender(`👋 '${char.name}' 대원을 방출했습니다.`);
  });

  container.querySelectorAll<HTMLSelectElement>('.eq-select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const slot = sel.dataset.slot as keyof typeof char.equipment;
      const eqId = sel.value || null;
      if (eqId) {
        const wearer = state.roster.find((other) => other.id !== char.id && other.equipment[slot] === eqId);
        if (wearer) {
          const eq = state.equipments.find((e) => e.id === eqId);
          const ok = confirm(
            `${wearer.name}이(가) 착용 중인 '${eq?.name ?? '장비'}'입니다.\n${wearer.name}의 착용을 해제하고 ${char.name}에게 장착할까요?`
          );
          if (!ok) {
            renderRosterTab(container, ctx);
            return;
          }
          wearer.equipment[slot] = null;
        }
      }
      char.equipment[slot] = eqId;
      ctx.onSaveAndRender();
    });
  });

  container.querySelectorAll<HTMLSelectElement>('.skill-slot-select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const slotIdx = Number(sel.dataset.slot);
      const newSkillId = sel.value;
      const craftedOrb = state.craftedSkills.find((s) => s.id === newSkillId);
      if (craftedOrb) {
        const wearer = state.roster.find(
          (other) => other.id !== char.id && other.equippedSkillIds.includes(newSkillId)
        );
        if (wearer) {
          const ok = confirm(
            `${wearer.name}이(가) 장착 중인 '${craftedOrb.name}'입니다.\n${wearer.name}의 장착을 해제하고 ${char.name}에게 장착할까요?`
          );
          if (!ok) {
            renderRosterTab(container, ctx);
            return;
          }
          wearer.equippedSkillIds = wearer.equippedSkillIds.map((sid) =>
            sid === newSkillId ? 'power_strike' : sid
          );
          wearer.script = wearer.script.filter((r) => r.skillId !== newSkillId);
        }
      }
      char.equippedSkillIds[slotIdx] = newSkillId;
      ctx.onSaveAndRender();
    });
  });

  const checkFtueFixComplete = () => {
    if (!state.ftueCompleted && state.ftueStep === 1 && char.id === 'bron') {
      const alwaysIdx = char.script.findIndex((r) => r.condition.type === 'always');
      const shieldIdx = char.script.findIndex((r) => r.skillId === 'aegis_barrier');
      if (shieldIdx !== -1 && (alwaysIdx === -1 || shieldIdx < alwaysIdx)) {
        state.ftueStep = 2;
      }
    }
  };

  container.querySelectorAll<HTMLSelectElement>('.rule-cond').forEach((sel) => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.dataset.idx);
      const type = sel.value as ConditionType;
      char.script[idx].condition = {
        type,
        threshold: type === 'self_hp_below' || type === 'ally_hp_below' ? 55 : undefined,
      };
      checkFtueFixComplete();
      ctx.onSaveAndRender();
    });
  });

  container.querySelectorAll<HTMLInputElement>('.rule-thresh').forEach((inp) => {
    inp.addEventListener('change', () => {
      const idx = Number(inp.dataset.idx);
      char.script[idx].condition.threshold = Math.max(10, Math.min(95, Number(inp.value) || 50));
      ctx.onSaveAndRender();
    });
  });

  container.querySelectorAll<HTMLSelectElement>('.rule-skill').forEach((sel) => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.dataset.idx);
      char.script[idx].skillId = sel.value;
      checkFtueFixComplete();
      ctx.onSaveAndRender();
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-move-up').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      if (idx <= 0) return;
      [char.script[idx - 1], char.script[idx]] = [char.script[idx], char.script[idx - 1]];
      checkFtueFixComplete();
      ctx.onSaveAndRender(state.ftueStep === 2 ? '✅ 전술 수정 완료! 이제 레이드에 재출격해 승리를 확인하세요!' : undefined);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-move-down').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      if (idx >= char.script.length - 1) return;
      [char.script[idx], char.script[idx + 1]] = [char.script[idx + 1], char.script[idx]];
      checkFtueFixComplete();
      ctx.onSaveAndRender();
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-del-rule').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      char.script.splice(idx, 1);
      checkFtueFixComplete();
      ctx.onSaveAndRender();
    });
  });

  container.querySelector('#btn-add-rule')?.addEventListener('click', () => {
    if (char.script.length >= 5) return;
    char.script.push({
      id: `r_${Date.now()}`,
      condition: { type: 'always' },
      skillId: char.equippedSkillIds[0] ?? 'power_strike',
    });
    ctx.onSaveAndRender();
  });

  container.querySelector('#btn-go-raid')?.addEventListener('click', () => {
    ctx.onJumpToRaid();
  });

  // ── 장비 프리셋 저장 / 불러오기 / 삭제 ─────────────────────────
  container.querySelector('#btn-save-eq-preset')?.addEventListener('click', () => {
    const inp = container.querySelector<HTMLInputElement>('#eq-preset-name');
    const name = inp?.value.trim() || `${char.name} 장비 (${state.equipmentPresets.length + 1})`;
    state.equipmentPresets.unshift({
      id: `eqp_${Date.now()}`,
      name,
      characterId: char.id,
      equipment: { ...char.equipment },
      createdAt: Date.now(),
    });
    ctx.onSaveAndRender(`🛡️ 장비 프리셋 '${name}' 저장 완료!`);
  });

  container.querySelector('#btn-load-eq-preset')?.addEventListener('click', () => {
    const sel = container.querySelector<HTMLSelectElement>('#eq-preset-select');
    const preset = state.equipmentPresets.find((p) => p.id === sel?.value);
    if (!preset) return;

    const slots: Array<'weapon' | 'armor' | 'accessory'> = ['weapon', 'armor', 'accessory'];
    const missingNames: string[] = [];
    const conflicts: Array<{ slot: 'weapon' | 'armor' | 'accessory'; eqId: string; eqName: string; wearerName: string }> = [];

    for (const slot of slots) {
      const eqId = preset.equipment[slot];
      if (!eqId) continue;
      const eq = state.equipments.find((e) => e.id === eqId);
      if (!eq) {
        missingNames.push(slot === 'weapon' ? '무기' : slot === 'armor' ? '방어구' : '장신구');
        continue;
      }
      const wearer = state.roster.find((other) => other.id !== char.id && other.equipment[slot] === eqId);
      if (wearer) {
        conflicts.push({ slot, eqId, eqName: eq.name, wearerName: wearer.name });
      }
    }

    let allowSteal = true;
    if (conflicts.length > 0) {
      const listText = conflicts.map((c) => `- ${c.eqName} (${c.wearerName} 착용 중)`).join('\n');
      allowSteal = confirm(
        `다음 장비가 다른 대원에게 착용 중입니다.\n${listText}\n\n[확인] 다른 대원의 착용을 해제하고 불러오기\n[취소] 선점된 장비는 건너뛰고 불러오기`
      );
    }

    let skippedConflict = 0;
    for (const slot of slots) {
      const eqId = preset.equipment[slot];
      if (!eqId) {
        char.equipment[slot] = null;
        continue;
      }
      const eq = state.equipments.find((e) => e.id === eqId);
      if (!eq) continue;
      const wearer = state.roster.find((other) => other.id !== char.id && other.equipment[slot] === eqId);
      if (wearer) {
        if (!allowSteal) {
          skippedConflict++;
          continue;
        }
        wearer.equipment[slot] = null;
      }
      char.equipment[slot] = eqId;
    }

    const notes: string[] = [];
    if (missingNames.length > 0) notes.push(`삭제된 장비 ${missingNames.length}건 제외`);
    if (skippedConflict > 0) notes.push(`선점 장비 ${skippedConflict}건 건너뜀`);
    ctx.onSaveAndRender(
      `🛡️ '${preset.name}' 적용 완료!${notes.length ? ` (${notes.join(', ')})` : ''}`
    );
  });

  container.querySelector('#btn-del-eq-preset')?.addEventListener('click', () => {
    const sel = container.querySelector<HTMLSelectElement>('#eq-preset-select');
    if (!sel?.value) return;
    state.equipmentPresets = state.equipmentPresets.filter((p) => p.id !== sel.value);
    ctx.onSaveAndRender('🗑️ 장비 프리셋이 삭제되었습니다.');
  });

  // ── 스킬/스크립트 프리셋 저장 / 불러오기 / 삭제 ──────────────────
  container.querySelector('#btn-save-sk-preset')?.addEventListener('click', () => {
    const inp = container.querySelector<HTMLInputElement>('#sk-preset-name');
    const name = inp?.value.trim() || `${char.name} 전술 (${state.skillPresets.length + 1})`;
    state.skillPresets.unshift({
      id: `skp_${Date.now()}`,
      name,
      characterId: char.id,
      equippedSkillIds: [...char.equippedSkillIds],
      script: JSON.parse(JSON.stringify(char.script)),
      createdAt: Date.now(),
    });
    ctx.onSaveAndRender(`⚡ 스킬 프리셋 '${name}' 저장 완료!`);
  });

  container.querySelector('#btn-load-sk-preset')?.addEventListener('click', () => {
    const sel = container.querySelector<HTMLSelectElement>('#sk-preset-select');
    const preset = state.skillPresets.find((p) => p.id === sel?.value);
    if (!preset) return;

    const conflicts: Array<{ skillId: string; name: string; wearerName: string }> = [];
    let missingCount = 0;

    for (const sid of preset.equippedSkillIds) {
      if (BASE_SKILLS[sid]) continue;
      const orb = state.craftedSkills.find((s) => s.id === sid);
      if (!orb) {
        missingCount++;
        continue;
      }
      const wearer = state.roster.find((other) => other.id !== char.id && other.equippedSkillIds.includes(sid));
      if (wearer) conflicts.push({ skillId: sid, name: orb.name, wearerName: wearer.name });
    }

    let allowSteal = true;
    if (conflicts.length > 0) {
      const listText = conflicts.map((c) => `- ${c.name} (${c.wearerName} 장착 중)`).join('\n');
      allowSteal = confirm(
        `다음 제작 스킬 구슬이 다른 대원에게 장착 중입니다.\n${listText}\n\n[확인] 다른 대원의 장착을 해제하고 불러오기\n[취소] 선점된 구슬은 건너뛰고 불러오기`
      );
    }

    const nextEquipped: string[] = [];
    let skippedConflict = 0;
    for (const sid of preset.equippedSkillIds) {
      if (BASE_SKILLS[sid]) {
        nextEquipped.push(sid);
        continue;
      }
      const orb = state.craftedSkills.find((s) => s.id === sid);
      if (!orb) {
        nextEquipped.push('power_strike');
        continue;
      }
      const wearer = state.roster.find((other) => other.id !== char.id && other.equippedSkillIds.includes(sid));
      if (wearer) {
        if (!allowSteal) {
          skippedConflict++;
          nextEquipped.push('power_strike');
          continue;
        }
        wearer.equippedSkillIds = wearer.equippedSkillIds.map((x) => (x === sid ? 'power_strike' : x));
        wearer.script = wearer.script.filter((r) => r.skillId !== sid);
      }
      nextEquipped.push(sid);
    }

    char.equippedSkillIds = nextEquipped;
    char.script = JSON.parse(JSON.stringify(preset.script)).filter((r: { skillId: string }) =>
      char.equippedSkillIds.includes(r.skillId)
    );
    const notes: string[] = [];
    if (missingCount > 0) notes.push(`삭제된 구슬 ${missingCount}건 기본 스킬 대체`);
    if (skippedConflict > 0) notes.push(`선점 구슬 ${skippedConflict}건 건너뜀`);
    ctx.onSaveAndRender(
      `⚡ '${preset.name}' 적용 완료!${notes.length ? ` (${notes.join(', ')})` : ''}`
    );
  });

  container.querySelector('#btn-del-sk-preset')?.addEventListener('click', () => {
    const sel = container.querySelector<HTMLSelectElement>('#sk-preset-select');
    if (!sel?.value) return;
    state.skillPresets = state.skillPresets.filter((p) => p.id !== sel.value);
    ctx.onSaveAndRender('🗑️ 스킬 프리셋이 삭제되었습니다.');
  });

  // 전술 코드 복사 / 불러오기 (불러오기는 항상 격리 시뮬레이션 샌드박스로 연결)
  container.querySelector('#btn-copy-bp')?.addEventListener('click', async () => {
    const code = encodeBlueprint({
      version: 1,
      ownerId: state.accountId,
      baseRevision: state.stateRevision,
      label: `${state.accountId} 전술 설계도`,
      bossId: state.selectedBossId,
      seed: state.fixedSeed,
      activePartyIds: state.activePartyIds,
      roster: state.roster,
      equipments: state.equipments,
      craftedSkills: state.craftedSkills,
    });
    const inp = container.querySelector<HTMLInputElement>('#bp-input');
    if (inp) inp.value = code;
    try {
      await navigator.clipboard.writeText(code);
      ctx.onSaveAndRender(`📋 전술 코드 복사 완료! (ID: ${state.accountId} · rev #${state.stateRevision})`);
    } catch {
      ctx.onSaveAndRender('📋 아래 입력창에 전술 코드가 생성되었습니다.');
    }
  });

  container.querySelector('#btn-import-bp')?.addEventListener('click', () => {
    const inp = container.querySelector<HTMLInputElement>('#bp-input');
    const code = inp?.value ?? '';
    ctx.onImportBlueprint(code);
  });
}
