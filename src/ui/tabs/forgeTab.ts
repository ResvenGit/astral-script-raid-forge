// ─────────────────────────────────────────────────────────────
// 원소 대장간 탭 — 장비 15종 · 스킬 구슬 · 원소 저울 · 분리/필터/스크롤 인벤토리
// ─────────────────────────────────────────────────────────────

import { sfx } from '../../audio/sfx';
import {
  craftEquipment,
  craftSkillOrb,
  dismantleIngredients,
  previewEquipmentCraft,
  previewSkillOrbCraft,
} from '../../core/crafting';
import {
  CATEGORY_LABELS,
  EQUIPMENT_RECIPES,
  formatStatBlockKo,
  getEquipmentGradeLabel,
  getMaterialDisplayName,
  GRADE_LABELS,
  GRADE_MULT,
  GRADE_SORT_ORDER,
  MANA_TAG_LABELS,
  MATERIAL_STAT_CONTRIB,
  SKILL_TAG_DESCRIPTIONS,
  SKILL_TAG_LABELS,
} from '../../core/data/gameData';
import { ELEMENT_COLORS, ELEMENT_ICONS, ELEMENT_LABELS } from '../../core/elements';
import { SeededRNG } from '../../core/rng';
import { mergeMaterials } from '../../core/stats';
import { helpButtonHtml } from '../helpTip';
import type {
  ElementType,
  EquipmentSlot,
  ManaTag,
  MaterialCategory,
  MaterialItem,
  SaveState,
  SkillScope,
  SkillTag,
} from '../../core/types';

export interface ForgeTabContext {
  state: SaveState;
  isSimulationMode: boolean;
  onSaveAndRender: (toastMsg?: string) => void;
}

let selectedRecipeId = EQUIPMENT_RECIPES[0].id;
// 기본값은 모두 선택 안 됨 (-1)
let selectedMatIndices: number[] = [];

// 스킬 구슬 제작 선택 상태 (기본값 모두 선택 안 됨: -1)
let orbManaIdx = -1;
let orbAoeIdx = -1; // 선택 안 함(-1)이면 단일 스킬, #광역 마력재 선택 시 광역 스킬
let orbFreeIdx = -1;

// 장비 인벤토리 필터
let eqFilterSlot: 'all' | EquipmentSlot = 'all';
let eqFilterElement: 'all' | ElementType = 'all';
let eqFilterUnequippedOnly = false;

// 스킬 구슬 인벤토리 필터
let orbFilterTag: 'all' | SkillTag = 'all';
let orbFilterElement: 'all' | ElementType = 'all';
let orbFilterScope: 'all' | SkillScope = 'all';

// 재료 연금 변환 상태 (3개 투입 → 원하는 카테고리 2개 획득, 33% 교환 손실)
let alchemySrcIdx = -1;
let alchemyTargetCat: MaterialCategory = 'leather';
let alchemyTargetManaTag: ManaTag = 'damage';

const ELEMENT_SORT_ORDER: Record<ElementType, number> = {
  fire: 0,
  wind: 1,
  earth: 2,
  water: 3,
  none: 4,
};

function compareMaterials(a: MaterialItem, b: MaterialItem): number {
  const gDiff = GRADE_SORT_ORDER[a.grade] - GRADE_SORT_ORDER[b.grade];
  if (gDiff !== 0) return gDiff;
  const eDiff = ELEMENT_SORT_ORDER[a.element] - ELEMENT_SORT_ORDER[b.element];
  if (eDiff !== 0) return eDiff;
  return a.category.localeCompare(b.category);
}

function formatMaterialLabel(m: MaterialItem, remainCount: number): string {
  const extra = m.manaTag ? ` [${MANA_TAG_LABELS[m.manaTag]}]` : '';
  const itemName = getMaterialDisplayName(m.category, m.grade);
  return `${ELEMENT_ICONS[m.element]} ${GRADE_LABELS[m.grade]} ${ELEMENT_LABELS[m.element]} ${itemName}${extra} (잔여 ${remainCount}개)`;
}

function getFreeSlotBonusShort(category: MaterialItem['category']): string {
  if (category === 'mineral' || category === 'beast') return '위력 +20% · 위협 +15%';
  if (category === 'wood' || category === 'leather') return '쿨타임 -18%';
  if (category === 'gem') return '치명타 +14%p';
  return '위력 +10%';
}

export function renderForgeTab(container: HTMLElement, ctx: ForgeTabContext): void {
  const { state } = ctx;
  const recipe = EQUIPMENT_RECIPES.find((r) => r.id === selectedRecipeId) ?? EQUIPMENT_RECIPES[0];

  // 레시피 슬롯 전개
  const requiredSlots = recipe.requirements.flatMap((req) =>
    Array.from({ length: req.count }, () => req.category)
  );
  if (selectedMatIndices.length !== requiredSlots.length) {
    selectedMatIndices = requiredSlots.map(() => -1);
  }

  // 앞 슬롯에서 선택한 수량 누적 검증 (유효하지 않거나 잔여 부족 시 자동 해제)
  const eqUsedBeforeSlot: Array<Map<number, number>> = [];
  const runningEqUsed = new Map<number, number>();
  for (let i = 0; i < requiredSlots.length; i++) {
    eqUsedBeforeSlot.push(new Map(runningEqUsed));
    const idx = selectedMatIndices[i];
    const mat = idx >= 0 ? state.materials[idx] : undefined;
    const already = runningEqUsed.get(idx) ?? 0;
    if (!mat || mat.category !== requiredSlots[i] || mat.count - already <= 0) {
      selectedMatIndices[i] = -1;
    } else {
      runningEqUsed.set(idx, already + 1);
    }
  }

  const allEqSlotsFilled = selectedMatIndices.every((idx) => idx >= 0);
  const eqPreview = allEqSlotsFilled
    ? previewEquipmentCraft(
        recipe.id,
        selectedMatIndices.map((idx) => {
          const m = state.materials[idx];
          return { category: m.category, element: m.element, grade: m.grade };
        })
      )
    : null;

  // 스킬 구슬 슬롯 유효성 및 앞 슬롯 차감 계산 (등급 내림차순 → 속성순 정렬)
  const skillManaList = state.materials
    .map((m, idx) => ({ m, idx }))
    .filter((x) => x.m.category === 'mana' && x.m.manaTag && x.m.manaTag !== 'aoe_mod' && x.m.count > 0)
    .sort((a, b) => compareMaterials(a.m, b.m));
  const aoeManaList = state.materials
    .map((m, idx) => ({ m, idx }))
    .filter((x) => x.m.category === 'mana' && x.m.manaTag === 'aoe_mod' && x.m.count > 0)
    .sort((a, b) => compareMaterials(a.m, b.m));

  if (!skillManaList.some((x) => x.idx === orbManaIdx)) orbManaIdx = -1;
  if (!aoeManaList.some((x) => x.idx === orbAoeIdx)) orbAoeIdx = -1;

  const orbUsedBeforeFree = new Map<number, number>();
  if (orbManaIdx >= 0) orbUsedBeforeFree.set(orbManaIdx, 1);
  if (orbAoeIdx >= 0) orbUsedBeforeFree.set(orbAoeIdx, (orbUsedBeforeFree.get(orbAoeIdx) ?? 0) + 1);

  const freeMatList = state.materials
    .map((m, idx) => ({ m, idx, remain: m.count - (orbUsedBeforeFree.get(idx) ?? 0) }))
    .filter((x) => x.remain > 0)
    .sort((a, b) => compareMaterials(a.m, b.m));

  if (!freeMatList.some((x) => x.idx === orbFreeIdx)) orbFreeIdx = -1;

  const canCraftOrb = orbManaIdx >= 0 && orbFreeIdx >= 0;
  const orbPreview = canCraftOrb
    ? previewSkillOrbCraft(
        {
          element: state.materials[orbManaIdx].element,
          grade: state.materials[orbManaIdx].grade,
          manaTag: state.materials[orbManaIdx].manaTag as SkillTag,
        },
        orbAoeIdx >= 0
          ? {
              element: state.materials[orbAoeIdx].element,
              grade: state.materials[orbAoeIdx].grade,
            }
          : null,
        {
          category: state.materials[orbFreeIdx].category,
          element: state.materials[orbFreeIdx].element,
          grade: state.materials[orbFreeIdx].grade,
        }
      )
    : null;

  // 필터링된 제작 완료 장비 & 스킬 구슬
  const filteredEquipments = state.equipments.filter((eq) => {
    if (eqFilterSlot !== 'all' && eq.slot !== eqFilterSlot) return false;
    if (eqFilterElement !== 'all' && eq.element !== eqFilterElement) return false;
    if (eqFilterUnequippedOnly) {
      const owned = state.roster.some(
        (c) => c.equipment.weapon === eq.id || c.equipment.armor === eq.id || c.equipment.accessory === eq.id
      );
      if (owned) return false;
    }
    return true;
  });

  const filteredOrbs = state.craftedSkills.filter((orb) => {
    if (orbFilterTag !== 'all' && orb.tag !== orbFilterTag) return false;
    if (orbFilterElement !== 'all' && orb.element !== orbFilterElement) return false;
    if (orbFilterScope !== 'all' && orb.scope !== orbFilterScope) return false;
    return true;
  });

  container.innerHTML = `
    <div class="grid-2">
      <!-- 장비 대장간 -->
      <div class="panel">
        <h3 class="panel-title">
          <span>🔨 원소 대장간 — 장비 제작</span>
          <span class="badge badge-blue">⚖️ 100% 결정론 제작</span>
        </h3>
        <div style="margin-bottom: 12px;">
          <label class="muted">장비 레시피 선택 (15종)</label>
          <select id="forge-recipe-select" style="width: 100%; margin-top: 4px;">
            ${EQUIPMENT_RECIPES.map(
              (r) =>
                `<option value="${r.id}" ${r.id === recipe.id ? 'selected' : ''}>[${
                  r.slot === 'weapon' ? '무기' : r.slot === 'armor' ? '방어구' : '장신구'
                }] ${r.name} — ${r.concept}</option>`
            ).join('')}
          </select>
          <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center; margin-top:8px;">
            <span class="muted" style="font-size:0.75rem;">⚡ 최선 재료 일괄 투입:</span>
            ${(['fire', 'wind', 'earth', 'water'] as ElementType[])
              .map(
                (el) =>
                  `<button class="btn btn-sm btn-autofill-el" data-el="${el}" title="${ELEMENT_LABELS[el]} 속성 최상위 등급 재료 우선 자동 투입">${ELEMENT_ICONS[el]} ${ELEMENT_LABELS[el]}</button>`
              )
              .join('')}
            <button id="btn-clear-eq-slots" class="btn btn-sm" title="슬롯 비우기">비우기</button>
          </div>
        </div>

        <div id="forge-slots">
          ${requiredSlots
            .map((cat, slotIdx) => {
              const usedMap = eqUsedBeforeSlot[slotIdx];
              const options = state.materials
                .map((m, idx) => ({ m, idx, remain: m.count - (usedMap.get(idx) ?? 0) }))
                .filter((x) => x.m.category === cat && x.remain > 0)
                .sort((a, b) => compareMaterials(a.m, b.m));
              const chosenMat = selectedMatIndices[slotIdx] >= 0 ? state.materials[selectedMatIndices[slotIdx]] : null;
              let contribText = '';
              if (chosenMat) {
                const mult = GRADE_MULT[chosenMat.grade];
                const scaled: Record<string, number> = {};
                for (const [k, v] of Object.entries(MATERIAL_STAT_CONTRIB[chosenMat.category])) {
                  scaled[k] = Number(((v as number) * mult).toFixed(3));
                }
                contribText = formatStatBlockKo(scaled);
              }
              return `
                <div style="margin-bottom: 10px;">
                  <div class="muted" style="margin-bottom: 3px;">슬롯 ${slotIdx + 1}: <strong>${CATEGORY_LABELS[cat]}</strong></div>
                  <select class="forge-slot-select" data-slot="${slotIdx}" style="width: 100%;">
                    <option value="-1" ${selectedMatIndices[slotIdx] === -1 ? 'selected' : ''}>-- ${CATEGORY_LABELS[cat]} 선택 --</option>
                    ${options
                      .map(
                        (opt) =>
                          `<option value="${opt.idx}" ${
                            opt.idx === selectedMatIndices[slotIdx] ? 'selected' : ''
                          }>${formatMaterialLabel(opt.m, opt.remain)}</option>`
                      )
                      .join('')}
                  </select>
                  ${
                    chosenMat
                      ? `<div style="margin-top:3px; font-size:0.76rem; color:var(--accent-blue);">↳ 기여 스탯: <strong>${contribText}</strong> · 속성 ${ELEMENT_ICONS[chosenMat.element]} ${ELEMENT_LABELS[chosenMat.element]}</div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>

        <!-- 원소 저울 시각화 -->
        <div class="element-scale-box">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span style="display:inline-flex; align-items:center; gap:6px;">
              <strong>⚖️ 원소 상쇄 · 동조 저울</strong>
              ${helpButtonHtml('crafting_scale')}
            </span>
            ${
              eqPreview
                ? `<span class="badge" style="border:1px solid ${ELEMENT_COLORS[eqPreview.resolution.finalElement]}; color:${ELEMENT_COLORS[eqPreview.resolution.finalElement]}">
                    최종 속성: ${ELEMENT_ICONS[eqPreview.resolution.finalElement]} ${ELEMENT_LABELS[eqPreview.resolution.finalElement]}
                  </span>`
                : '<span class="muted">모든 슬롯에 재료를 선택하세요</span>'
            }
          </div>
          ${
            eqPreview
              ? `
              <div class="muted" style="margin-top:6px;">
                ${
                  eqPreview.resolution.cancelledPairs.length > 0
                    ? `💥 상성 상쇄 발생: ${eqPreview.resolution.cancelledPairs
                        .map(([strong, weak]) => `${ELEMENT_ICONS[strong]}${ELEMENT_LABELS[strong]} ▶ ${ELEMENT_ICONS[weak]}${ELEMENT_LABELS[weak]} 상쇄`)
                        .join(', ')}`
                    : '✨ 상성 상쇄 없음 (원소 순도 유지)'
                }
              </div>
              <div style="margin-top:8px; font-size:0.84rem;">
                동조 시너지: <strong>${eqPreview.resolution.synergyCount}개 일치 (+${Math.round(
                  eqPreview.resolution.synergyBonus * 100
                )}%)</strong>
                <div class="synergy-meter"><div class="synergy-fill" style="width:${
                  (eqPreview.resolution.synergyCount / requiredSlots.length) * 100
                }%"></div></div>
              </div>
              <div style="margin-top:8px; font-size:0.83rem;">
                예상 명칭: <strong>${eqPreview.previewName}</strong><br/>
                예상 스탯: <span class="muted">${formatStatBlockKo(eqPreview.stats)}</span>
              </div>
            `
              : ''
          }
        </div>

        <button id="btn-craft-eq" class="btn btn-primary" style="width:100%;" ${allEqSlotsFilled ? '' : 'disabled'}>
          🔨 장비 벼려내기 (재료 소모)
        </button>
      </div>

      <!-- 스킬 구슬 크래프팅 -->
      <div class="panel">
        <h3 class="panel-title">
          <span style="display:inline-flex; align-items:center; gap:6px;">🔮 스킬 구슬 크래프팅 ${helpButtonHtml('skill_orb')}</span>
          <span class="muted">핵심 마력재 + [선택]광역 마력재 + 자유재</span>
        </h3>

        <div style="margin-bottom:8px;">
          <div class="muted" style="margin-bottom:3px;">1. 핵심 마력재 <strong>(필수 · 스킬 역할 결정)</strong></div>
          <select id="orb-mana-select" style="width:100%;">
            <option value="-1" ${orbManaIdx === -1 ? 'selected' : ''}>-- 스킬 마력재 선택 --</option>
            ${skillManaList
              .map(
                (x) =>
                  `<option value="${x.idx}" ${x.idx === orbManaIdx ? 'selected' : ''}>${formatMaterialLabel(x.m, x.m.count)}</option>`
              )
              .join('')}
          </select>
        </div>

        <div style="margin-bottom:8px;">
          <div class="muted" style="margin-bottom:3px;">2. 광역 마력재 <strong>(선택 · 비워두면 단일 스킬)</strong></div>
          <select id="orb-aoe-select" style="width:100%;">
            <option value="-1" ${orbAoeIdx === -1 ? 'selected' : ''}>없음 (단일 스킬로 제작)</option>
            ${aoeManaList
              .map(
                (x) =>
                  `<option value="${x.idx}" ${x.idx === orbAoeIdx ? 'selected' : ''}>${formatMaterialLabel(x.m, x.m.count)} → 광역화 (위력 -30%)</option>`
              )
              .join('')}
          </select>
        </div>

        <div style="margin-bottom:8px;">
          <div class="muted" style="margin-bottom:3px;">3. 자유 슬롯 재료 <strong>(필수 · 위력/쿨감/치명타 보강)</strong></div>
          <select id="orb-free-select" style="width:100%;">
            <option value="-1" ${orbFreeIdx === -1 ? 'selected' : ''}>-- 자유 재료 선택 --</option>
            ${freeMatList
              .map(
                (x) =>
                  `<option value="${x.idx}" ${x.idx === orbFreeIdx ? 'selected' : ''}>${formatMaterialLabel(x.m, x.remain)} → ${getFreeSlotBonusShort(x.m.category)}</option>`
              )
              .join('')}
          </select>
        </div>

        <!-- 스킬 구슬 상세 미리보기 -->
        <div class="element-scale-box">
          ${
            orbPreview
              ? `
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <strong>🔮 ${orbPreview.name}</strong>
                <span class="badge" style="border:1px solid ${ELEMENT_COLORS[orbPreview.resolution.finalElement]}; color:${ELEMENT_COLORS[orbPreview.resolution.finalElement]}">
                  ${ELEMENT_ICONS[orbPreview.resolution.finalElement]} ${ELEMENT_LABELS[orbPreview.resolution.finalElement]} · 동조 +${Math.round(orbPreview.resolution.synergyBonus * 100)}%
                </span>
              </div>
              <div style="margin-top:6px; display:flex; gap:6px; flex-wrap:wrap;">
                <span class="badge">${SKILL_TAG_LABELS[orbPreview.tag]}</span>
                <span class="badge">${orbPreview.scope === 'aoe' ? '광역 (전원/다수)' : '단일 대상'}</span>
                <span class="badge" style="color:var(--accent-blue);">${orbPreview.roleTitle}</span>
              </div>
              <div style="margin-top:8px; font-size:0.84rem; line-height:1.5; color:var(--text-main);">
                ${orbPreview.detailDescription}
              </div>
              <div class="muted" style="margin-top:6px;">
                예상 수치: 위력 <strong>${orbPreview.power}x</strong> · 쿨타임 <strong>${orbPreview.cooldown}초</strong> · 치명타 <strong>+${Math.round(orbPreview.critBonus * 100)}%</strong><br/>
                자유 슬롯 보너스: ${orbPreview.freeSlotEffectLabel}
              </div>
            `
              : `<div class="muted">핵심 마력재와 자유 슬롯 재료를 선택하면 완성될 스킬의 <strong>이름 · 최종 속성 · 상세 역할 설명</strong>이 여기에 표시됩니다.</div>`
          }
        </div>

        <button id="btn-craft-orb" class="btn btn-primary" style="width:100%;" ${canCraftOrb ? '' : 'disabled'}>
          🔮 스킬 구슬 각인하기
        </button>
      </div>
    </div>

    <!-- ⚗️ 재료 연금 변환 (3개 → 원하는 종류 2개 · 교환 손실 33%) -->
    ${(() => {
      const eligibleSources = state.materials
        .map((m, idx) => ({ m, idx }))
        .filter(({ m }) => m.count >= 3)
        .sort((a, b) => compareMaterials(a.m, b.m));
      if (alchemySrcIdx >= 0 && (!state.materials[alchemySrcIdx] || state.materials[alchemySrcIdx].count < 3)) {
        alchemySrcIdx = -1;
      }
      const srcMat = alchemySrcIdx >= 0 ? state.materials[alchemySrcIdx] : null;
      const canConvert =
        srcMat !== null &&
        (srcMat.category !== alchemyTargetCat ||
          (alchemyTargetCat === 'mana' && srcMat.manaTag !== alchemyTargetManaTag));
      const previewTargetName = srcMat
        ? `${ELEMENT_ICONS[srcMat.element]} [${GRADE_LABELS[srcMat.grade]}] ${ELEMENT_LABELS[srcMat.element]} ${getMaterialDisplayName(
            alchemyTargetCat,
            srcMat.grade
          )}${alchemyTargetCat === 'mana' ? ` [${MANA_TAG_LABELS[alchemyTargetManaTag]}]` : ''} ×2`
        : '투입 재료를 먼저 선택하세요';

      return `
        <div class="panel">
          <div class="panel-title">
            <span>⚗️ 재료 연금 변환 (3개 투입 → 원하는 종류 2개 획득)</span>
            <span class="badge badge-gold">교환 손실 33% · 등급/속성 유지</span>
          </div>
          <div class="muted" style="font-size:0.78rem; margin-bottom:10px;">
            특정 종류 재료가 남을 때 <strong>3개</strong>를 투입해 같은 등급·같은 속성의 원하는 종류 재료 <strong>2개</strong>로 변환합니다.
          </div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:8px; align-items:end; margin-bottom:10px;">
            <div>
              <div class="muted" style="font-size:0.74rem; margin-bottom:3px;">1. 투입할 재료 (3개 이상 보유분)</div>
              <select id="alchemy-src-select" style="width:100%;">
                <option value="-1">-- 3개 이상 보유 재료 선택 (${eligibleSources.length}종) --</option>
                ${eligibleSources
                  .map(
                    ({ m, idx }) =>
                      `<option value="${idx}" ${idx === alchemySrcIdx ? 'selected' : ''}>${formatMaterialLabel(m, m.count)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div>
              <div class="muted" style="font-size:0.74rem; margin-bottom:3px;">2. 받을 재료 종류 (×2개)</div>
              <select id="alchemy-target-cat" style="width:100%;">
                ${(Object.keys(CATEGORY_LABELS) as MaterialCategory[])
                  .map(
                    (c) =>
                      `<option value="${c}" ${alchemyTargetCat === c ? 'selected' : ''}>${CATEGORY_LABELS[c]}</option>`
                  )
                  .join('')}
              </select>
            </div>
            ${
              alchemyTargetCat === 'mana'
                ? `
              <div>
                <div class="muted" style="font-size:0.74rem; margin-bottom:3px;">3. 마력재 스킬 태그</div>
                <select id="alchemy-target-mana" style="width:100%;">
                  ${(Object.keys(MANA_TAG_LABELS) as ManaTag[])
                    .map(
                      (tag) =>
                        `<option value="${tag}" ${alchemyTargetManaTag === tag ? 'selected' : ''}>${MANA_TAG_LABELS[tag]}</option>`
                    )
                    .join('')}
                </select>
              </div>
            `
                : ''
            }
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; padding:8px 10px; background:#f8fafc; border:1px solid var(--border); border-radius:9px;">
            <div style="font-size:0.8rem;">
              <span class="muted">변환 결과:</span> <strong>${previewTargetName}</strong>
            </div>
            <button id="btn-run-alchemy" class="btn btn-primary btn-sm" ${canConvert ? '' : 'disabled'}>
              ⚗️ 3개 투입 → 2개 변환
            </button>
          </div>
        </div>
      `;
    })()}

    <!-- 제작 완료 장비 (분리 · 필터 · 2줄 스크롤) -->
    <div class="panel">
      <div class="panel-title">
        <span>🛡️ 제작 완료 장비 (${filteredEquipments.length} / ${state.equipments.length}) ${
          ctx.isSimulationMode ? '<span class="badge badge-purple">🧪 시뮬레이션 중 해체 불가</span>' : ''
        }</span>
        <div class="filter-bar">
          <select id="eq-filter-slot">
            <option value="all" ${eqFilterSlot === 'all' ? 'selected' : ''}>전체 부위</option>
            <option value="weapon" ${eqFilterSlot === 'weapon' ? 'selected' : ''}>무기</option>
            <option value="armor" ${eqFilterSlot === 'armor' ? 'selected' : ''}>방어구</option>
            <option value="accessory" ${eqFilterSlot === 'accessory' ? 'selected' : ''}>장신구</option>
          </select>
          <select id="eq-filter-el">
            <option value="all" ${eqFilterElement === 'all' ? 'selected' : ''}>전체 속성</option>
            ${(['fire', 'wind', 'earth', 'water', 'none'] as ElementType[])
              .map((el) => `<option value="${el}" ${eqFilterElement === el ? 'selected' : ''}>${ELEMENT_ICONS[el]} ${ELEMENT_LABELS[el]}</option>`)
              .join('')}
          </select>
          <label class="filter-check"><input type="checkbox" id="eq-filter-un" ${eqFilterUnequippedOnly ? 'checked' : ''} /> 미장착만</label>
        </div>
      </div>
      <div class="scroll-grid-2rows">
        ${
          filteredEquipments.length === 0
            ? '<div class="muted">조건에 맞는 제작 장비가 없습니다.</div>'
            : filteredEquipments
                .map((eq) => {
                  const owner = state.roster.find(
                    (c) =>
                      c.equipment.weapon === eq.id ||
                      c.equipment.armor === eq.id ||
                      c.equipment.accessory === eq.id
                  );
                  const slotLabel = eq.slot === 'weapon' ? '무기' : eq.slot === 'armor' ? '방어구' : '장신구';
                  return `
                    <div class="card ${eq.isMasterwork ? 'masterwork' : ''}">
                      <div style="display:flex; justify-content:space-between; gap:6px; align-items:flex-start;">
                        <strong style="font-size:0.88rem; color:${eq.isMasterwork ? '#b45309' : 'var(--text-main)'}">${getEquipmentGradeLabel(eq.ingredients)} ${eq.name}</strong>
                        <span class="badge" style="color:${ELEMENT_COLORS[eq.element]};">${ELEMENT_ICONS[eq.element]} ${slotLabel}</span>
                      </div>
                      <div class="muted" style="margin:6px 0; font-size:0.78rem;">
                        ${formatStatBlockKo(eq.stats)}
                      </div>
                      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                        <span class="muted" style="font-size:0.76rem;">${owner ? `👤 ${owner.name} 착용 중` : '미장착'}</span>
                        <div style="display:flex; gap:4px;">
                          ${
                            owner
                              ? `<button class="btn btn-sm btn-unequip-eq" data-id="${eq.id}">착용해제</button>`
                              : ''
                          }
                          <button class="btn btn-danger btn-sm btn-dismantle-eq" data-id="${eq.id}" ${
                            ctx.isSimulationMode
                              ? 'disabled title="시뮬레이션 모드에서는 해체가 비활성화됩니다 (랜덤 회수 방지)"'
                              : owner
                                ? 'disabled title="착용 중인 장비는 먼저 착용해제 후 해체할 수 있습니다"'
                                : ''
                          }>해체</button>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    </div>

    <!-- 제작 완료 스킬 구슬 (분리 · 필터 · 2줄 스크롤) -->
    <div class="panel">
      <div class="panel-title">
        <span>🔮 제작 완료 스킬 구슬 (${filteredOrbs.length} / ${state.craftedSkills.length})</span>
        <div class="filter-bar">
          <select id="orb-filter-tag">
            <option value="all" ${orbFilterTag === 'all' ? 'selected' : ''}>전체 역할</option>
            ${(Object.keys(SKILL_TAG_LABELS) as SkillTag[])
              .map((t) => {
                const shortRole = SKILL_TAG_DESCRIPTIONS[t].role.split(/[·(]/)[0].trim();
                return `<option value="${t}" ${orbFilterTag === t ? 'selected' : ''}>${SKILL_TAG_LABELS[t]} (${shortRole})</option>`;
              })
              .join('')}
          </select>
          <select id="orb-filter-el">
            <option value="all" ${orbFilterElement === 'all' ? 'selected' : ''}>전체 속성</option>
            ${(['fire', 'wind', 'earth', 'water', 'none'] as ElementType[])
              .map((el) => `<option value="${el}" ${orbFilterElement === el ? 'selected' : ''}>${ELEMENT_ICONS[el]} ${ELEMENT_LABELS[el]}</option>`)
              .join('')}
          </select>
          <select id="orb-filter-scope">
            <option value="all" ${orbFilterScope === 'all' ? 'selected' : ''}>단일/광역 전체</option>
            <option value="single" ${orbFilterScope === 'single' ? 'selected' : ''}>단일만</option>
            <option value="aoe" ${orbFilterScope === 'aoe' ? 'selected' : ''}>광역만</option>
          </select>
        </div>
      </div>
      <div class="scroll-grid-2rows">
        ${
          filteredOrbs.length === 0
            ? '<div class="muted">조건에 맞는 제작 스킬 구슬이 없습니다.</div>'
            : filteredOrbs
                .map((orb) => {
                  const users = state.roster.filter((c) => c.equippedSkillIds.includes(orb.id)).map((c) => c.name);
                  const desc = SKILL_TAG_DESCRIPTIONS[orb.tag];
                  return `
                    <div class="card ${orb.isMasterwork ? 'masterwork' : ''}">
                      <div style="display:flex; justify-content:space-between; gap:6px; align-items:flex-start;">
                        <strong style="font-size:0.88rem;">🔮 ${orb.name}</strong>
                        <span class="badge" style="color:${ELEMENT_COLORS[orb.element]};">${ELEMENT_ICONS[orb.element]} ${orb.scope === 'aoe' ? '광역' : '단일'}</span>
                      </div>
                      <div class="muted" style="margin:4px 0; font-size:0.77rem;">
                        ${SKILL_TAG_LABELS[orb.tag]} · ${desc.role}
                      </div>
                      <div class="muted" style="margin-bottom:6px; font-size:0.76rem;">
                        위력 ${orb.power}x · 쿨타임 ${orb.cooldown}s · 치명 +${Math.round(orb.critBonus * 100)}%
                      </div>
                      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                        <span class="muted" style="font-size:0.75rem;">${users.length ? `👤 ${users.join(', ')} 장착` : '미장착'}</span>
                        <div style="display:flex; gap:4px;">
                          ${
                            users.length > 0
                              ? `<button class="btn btn-sm btn-unequip-orb" data-id="${orb.id}">착용해제</button>`
                              : ''
                          }
                          <button class="btn btn-danger btn-sm btn-dismantle-orb" data-id="${orb.id}" ${
                            ctx.isSimulationMode
                              ? 'disabled title="시뮬레이션 모드에서는 해체가 비활성화됩니다 (랜덤 회수 방지)"'
                              : users.length > 0
                                ? 'disabled title="장착 중인 스킬 구슬은 먼저 착용해제 후 해체할 수 있습니다"'
                                : ''
                          }>해체</button>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    </div>
  `;

  // ── 이벤트 바인딩 ─────────────────────────────────────────────
  container.querySelector('#forge-recipe-select')?.addEventListener('change', (e) => {
    selectedRecipeId = (e.target as HTMLSelectElement).value;
    selectedMatIndices = [];
    renderForgeTab(container, ctx);
  });

  // 속성별 최선 재료 일괄 투입
  container.querySelectorAll<HTMLButtonElement>('.btn-autofill-el').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetEl = btn.dataset.el as ElementType;
      const used = new Map<number, number>();
      const nextIndices: number[] = [];
      for (const cat of requiredSlots) {
        const candidates = state.materials
          .map((m, idx) => ({ m, idx, remain: m.count - (used.get(idx) ?? 0) }))
          .filter((x) => x.m.category === cat && x.remain > 0)
          .sort((a, b) => {
            const aMatch = a.m.element === targetEl ? 0 : 1;
            const bMatch = b.m.element === targetEl ? 0 : 1;
            if (aMatch !== bMatch) return aMatch - bMatch;
            return compareMaterials(a.m, b.m);
          });
        if (candidates.length > 0) {
          const picked = candidates[0];
          nextIndices.push(picked.idx);
          used.set(picked.idx, (used.get(picked.idx) ?? 0) + 1);
        } else {
          nextIndices.push(-1);
        }
      }
      selectedMatIndices = nextIndices;
      renderForgeTab(container, ctx);
    });
  });

  container.querySelector('#btn-clear-eq-slots')?.addEventListener('click', () => {
    selectedMatIndices = requiredSlots.map(() => -1);
    renderForgeTab(container, ctx);
  });

  container.querySelectorAll<HTMLSelectElement>('.forge-slot-select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const slot = Number(sel.dataset.slot);
      selectedMatIndices[slot] = Number(sel.value);
      renderForgeTab(container, ctx);
    });
  });

  container.querySelector('#btn-craft-eq')?.addEventListener('click', () => {
    if (!allEqSlotsFilled) return;
    const ingredients: Array<{ category: MaterialItem['category']; element: MaterialItem['element']; grade: MaterialItem['grade'] }> = [];
    for (const matIdx of selectedMatIndices) {
      const mat = state.materials[matIdx];
      mat.count -= 1;
      ingredients.push({ category: mat.category, element: mat.element, grade: mat.grade });
    }
    state.materials = state.materials.filter((m) => m.count > 0);
    const rng = new SeededRNG(Date.now());
    const eq = craftEquipment(recipe.id, ingredients, rng);
    state.equipments.unshift(eq);
    if (eq.isMasterwork) sfx.playMasterwork();
    else sfx.playShield();
    selectedMatIndices = [];
    ctx.onSaveAndRender(eq.isMasterwork ? `✨ 명작 탄생! ${eq.name} 제작 완료!` : `🔨 ${eq.name} 제작 완료!`);
  });

  container.querySelector('#orb-mana-select')?.addEventListener('change', (e) => {
    orbManaIdx = Number((e.target as HTMLSelectElement).value);
    renderForgeTab(container, ctx);
  });
  container.querySelector('#orb-aoe-select')?.addEventListener('change', (e) => {
    orbAoeIdx = Number((e.target as HTMLSelectElement).value);
    renderForgeTab(container, ctx);
  });
  container.querySelector('#orb-free-select')?.addEventListener('change', (e) => {
    orbFreeIdx = Number((e.target as HTMLSelectElement).value);
    renderForgeTab(container, ctx);
  });

  container.querySelector('#btn-craft-orb')?.addEventListener('click', () => {
    if (!canCraftOrb) return;
    const mMana = state.materials[orbManaIdx];
    const mAoe = orbAoeIdx >= 0 ? state.materials[orbAoeIdx] : null;
    const mFree = state.materials[orbFreeIdx];
    mMana.count -= 1;
    if (mAoe) mAoe.count -= 1;
    mFree.count -= 1;

    const rng = new SeededRNG(Date.now());
    const orb = craftSkillOrb(
      { element: mMana.element, grade: mMana.grade, manaTag: mMana.manaTag as SkillTag },
      mAoe ? { element: mAoe.element, grade: mAoe.grade } : null,
      { category: mFree.category, element: mFree.element, grade: mFree.grade },
      rng
    );
    state.materials = state.materials.filter((m) => m.count > 0);
    state.craftedSkills.unshift(orb);
    orbManaIdx = -1;
    orbAoeIdx = -1;
    orbFreeIdx = -1;
    if (orb.isMasterwork) sfx.playMasterwork();
    else sfx.playHeal();
    ctx.onSaveAndRender(orb.isMasterwork ? `✨ 명작 구슬! ${orb.name} 완성!` : `🔮 ${orb.name} 완성!`);
  });

  // 재료 연금 변환 이벤트 (3개 → 2개)
  container.querySelector('#alchemy-src-select')?.addEventListener('change', (e) => {
    alchemySrcIdx = Number((e.target as HTMLSelectElement).value);
    renderForgeTab(container, ctx);
  });
  container.querySelector('#alchemy-target-cat')?.addEventListener('change', (e) => {
    alchemyTargetCat = (e.target as HTMLSelectElement).value as MaterialCategory;
    renderForgeTab(container, ctx);
  });
  container.querySelector('#alchemy-target-mana')?.addEventListener('change', (e) => {
    alchemyTargetManaTag = (e.target as HTMLSelectElement).value as ManaTag;
    renderForgeTab(container, ctx);
  });
  container.querySelector('#btn-run-alchemy')?.addEventListener('click', () => {
    if (alchemySrcIdx < 0) return;
    const src = state.materials[alchemySrcIdx];
    if (!src || src.count < 3) return;
    src.count -= 3;
    const created: MaterialItem = {
      category: alchemyTargetCat,
      element: src.element,
      grade: src.grade,
      count: 2,
      ...(alchemyTargetCat === 'mana' ? { manaTag: alchemyTargetManaTag } : {}),
    };
    state.materials = state.materials.filter((m) => m.count > 0);
    mergeMaterials(state.materials, [created]);
    alchemySrcIdx = -1;
    sfx.playHeal();
    ctx.onSaveAndRender(
      `⚗️ 연금 변환 완료! ${ELEMENT_ICONS[created.element]} [${GRADE_LABELS[created.grade]}] ${getMaterialDisplayName(
        created.category,
        created.grade
      )} ×2 획득`
    );
  });

  // 장비 필터 이벤트
  container.querySelector('#eq-filter-slot')?.addEventListener('change', (e) => {
    eqFilterSlot = (e.target as HTMLSelectElement).value as 'all' | EquipmentSlot;
    renderForgeTab(container, ctx);
  });
  container.querySelector('#eq-filter-el')?.addEventListener('change', (e) => {
    eqFilterElement = (e.target as HTMLSelectElement).value as 'all' | ElementType;
    renderForgeTab(container, ctx);
  });
  container.querySelector('#eq-filter-un')?.addEventListener('change', (e) => {
    eqFilterUnequippedOnly = (e.target as HTMLInputElement).checked;
    renderForgeTab(container, ctx);
  });

  // 스킬 구슬 필터 이벤트
  container.querySelector('#orb-filter-tag')?.addEventListener('change', (e) => {
    orbFilterTag = (e.target as HTMLSelectElement).value as 'all' | SkillTag;
    renderForgeTab(container, ctx);
  });
  container.querySelector('#orb-filter-el')?.addEventListener('change', (e) => {
    orbFilterElement = (e.target as HTMLSelectElement).value as 'all' | ElementType;
    renderForgeTab(container, ctx);
  });
  container.querySelector('#orb-filter-scope')?.addEventListener('change', (e) => {
    orbFilterScope = (e.target as HTMLSelectElement).value as 'all' | SkillScope;
    renderForgeTab(container, ctx);
  });

  // 착용해제 이벤트 (장비 / 스킬 구슬)
  container.querySelectorAll<HTMLButtonElement>('.btn-unequip-eq').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id!;
      const eq = state.equipments.find((e) => e.id === id);
      for (const c of state.roster) {
        if (c.equipment.weapon === id) c.equipment.weapon = null;
        if (c.equipment.armor === id) c.equipment.armor = null;
        if (c.equipment.accessory === id) c.equipment.accessory = null;
      }
      ctx.onSaveAndRender(`🔓 ${eq?.name ?? '장비'} 착용이 해제되었습니다. 이제 해체할 수 있습니다.`);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-unequip-orb').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id!;
      const orb = state.craftedSkills.find((s) => s.id === id);
      for (const c of state.roster) {
        c.equippedSkillIds = c.equippedSkillIds.map((sid) => (sid === id ? 'power_strike' : sid));
        c.script = c.script.filter((r) => r.skillId !== id);
      }
      ctx.onSaveAndRender(`🔓 ${orb?.name ?? '스킬 구슬'} 장착이 해제되었습니다. 이제 해체할 수 있습니다.`);
    });
  });

  // 해체 이벤트
  container.querySelectorAll<HTMLButtonElement>('.btn-dismantle-eq').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id!;
      const idx = state.equipments.findIndex((e) => e.id === id);
      if (idx < 0) return;
      const eq = state.equipments[idx];
      for (const c of state.roster) {
        if (c.equipment.weapon === id) c.equipment.weapon = null;
        if (c.equipment.armor === id) c.equipment.armor = null;
        if (c.equipment.accessory === id) c.equipment.accessory = null;
      }
      const recovered = dismantleIngredients(eq.ingredients, new SeededRNG(Date.now()));
      mergeMaterials(state.materials, recovered);
      state.equipments.splice(idx, 1);
      ctx.onSaveAndRender(`♻️ ${eq.name} 해체 완료 (재료 ${recovered.length}개 회수)`);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.btn-dismantle-orb').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id!;
      const idx = state.craftedSkills.findIndex((s) => s.id === id);
      if (idx < 0) return;
      const orb = state.craftedSkills[idx];
      for (const c of state.roster) {
        c.equippedSkillIds = c.equippedSkillIds.filter((sid) => sid !== id);
        c.script = c.script.filter((r) => r.skillId !== id);
      }
      const recovered = dismantleIngredients(orb.ingredients ?? [], new SeededRNG(Date.now()));
      mergeMaterials(state.materials, recovered);
      state.craftedSkills.splice(idx, 1);
      ctx.onSaveAndRender(`♻️ ${orb.name} 해체 완료 (재료 ${recovered.length}개 회수)`);
    });
  });
}
