// ─────────────────────────────────────────────────────────────
// 균열 도감 · 제약 챌린지 · 필터/스크롤 지원 재료 창고 탭
// ─────────────────────────────────────────────────────────────

import {
  BOSSES,
  CATEGORY_LABELS,
  describeBossPatternEffect,
  getMaterialDisplayName,
  GRADE_COLORS,
  GRADE_LABELS,
  GRADE_SORT_ORDER,
  MANA_TAG_LABELS,
} from '../../core/data/gameData';
import { ELEMENT_COLORS, ELEMENT_ICONS, ELEMENT_LABELS } from '../../core/elements';
import type { ElementType, MaterialCategory, MaterialGrade, SaveState } from '../../core/types';

let matFilterCategory: 'all' | MaterialCategory = 'all';
let matFilterElement: 'all' | ElementType = 'all';
let matFilterGrade: 'all' | MaterialGrade = 'all';

export function renderBestiaryTab(container: HTMLElement, state: SaveState): void {
  const filteredMaterials = state.materials
    .filter((m) => {
      if (matFilterCategory !== 'all' && m.category !== matFilterCategory) return false;
      if (matFilterElement !== 'all' && m.element !== matFilterElement) return false;
      if (matFilterGrade !== 'all' && m.grade !== matFilterGrade) return false;
      return true;
    })
    .sort((a, b) => {
      const gDiff = GRADE_SORT_ORDER[a.grade] - GRADE_SORT_ORDER[b.grade];
      if (gDiff !== 0) return gDiff;
      const cDiff = a.category.localeCompare(b.category);
      if (cDiff !== 0) return cDiff;
      return a.element.localeCompare(b.element);
    });

  const totalCount = state.materials.reduce((a, b) => a + b.count, 0);
  const filteredCount = filteredMaterials.reduce((a, b) => a + b.count, 0);

  container.innerHTML = `
    <div class="panel">
      <div class="panel-title">
        <span>📦 보유 재료 창고 (${filteredCount} / 총 ${totalCount}개) · <span class="badge badge-purple">💎 각인 초기화석 ×${state.statResetStones}</span></span>
        <div class="filter-bar">
          <select id="mat-filter-cat">
            <option value="all" ${matFilterCategory === 'all' ? 'selected' : ''}>전체 종류</option>
            ${(Object.keys(CATEGORY_LABELS) as MaterialCategory[])
              .map((c) => `<option value="${c}" ${matFilterCategory === c ? 'selected' : ''}>${CATEGORY_LABELS[c]}</option>`)
              .join('')}
          </select>
          <select id="mat-filter-el">
            <option value="all" ${matFilterElement === 'all' ? 'selected' : ''}>전체 속성</option>
            ${(['fire', 'wind', 'earth', 'water', 'none'] as ElementType[])
              .map((el) => `<option value="${el}" ${matFilterElement === el ? 'selected' : ''}>${ELEMENT_ICONS[el]} ${ELEMENT_LABELS[el]}</option>`)
              .join('')}
          </select>
          <select id="mat-filter-grade">
            <option value="all" ${matFilterGrade === 'all' ? 'selected' : ''}>전체 등급</option>
            ${(['low', 'mid', 'high', 'epic'] as MaterialGrade[])
              .map((g) => `<option value="${g}" ${matFilterGrade === g ? 'selected' : ''}>${GRADE_LABELS[g]}</option>`)
              .join('')}
          </select>
          <button id="btn-mat-filter-reset" class="btn btn-sm">필터 초기화</button>
        </div>
      </div>
      <div class="scroll-grid-materials">
        ${
          filteredMaterials.length === 0
            ? '<div class="muted">조건에 맞는 보유 재료가 없습니다.</div>'
            : filteredMaterials
                .map((m) => {
                  const extra = m.manaTag ? ` ${MANA_TAG_LABELS[m.manaTag]}` : '';
                  const itemName = getMaterialDisplayName(m.category, m.grade);
                  return `
                    <div class="card" style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px;">
                      <div style="font-size:0.84rem;">
                        <span style="color:${GRADE_COLORS[m.grade]}; font-weight:700;">[${GRADE_LABELS[m.grade]}]</span>
                        <span style="color:${ELEMENT_COLORS[m.element]};"> ${ELEMENT_ICONS[m.element]} ${ELEMENT_LABELS[m.element]}</span>
                        <strong> ${itemName}</strong>
                        <span class="muted">${extra}</span>
                      </div>
                      <span class="badge">×${m.count}</span>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    </div>

    <div class="panel">
      <h3 class="panel-title">
        <span>📖 균열 보스 도감 & 제약 챌린지 (티어 1 ~ 5)</span>
        <span class="muted">챌린지 달성 시 보너스 재료 지급</span>
      </h3>
      <div class="grid-2">
        ${BOSSES.map((boss) => {
          const rec = state.bestiary[boss.id];
          const clears = rec?.clears ?? 0;
          const completed = rec?.completedChallenges ?? [];
          return `
            <div class="card" style="border-left: 4px solid ${boss.accentColor}">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <span class="badge">${boss.dropBias.dropsResetStone ? '💎 특수' : `티어 ${boss.tier}`} · 권장 Lv.${boss.recommendedLevel}</span>
                  <strong style="margin-left:6px; font-size:1rem;">${ELEMENT_ICONS[boss.element]} ${boss.name}</strong>
                </div>
                <span class="badge badge-gold">
                  ${clears > 0 ? `최고 ${rec.bestRank}등급 · ${clears}회 격파` : '미격파'}
                </span>
              </div>
              <div class="muted" style="margin:6px 0;">${boss.lore}</div>
              <div style="font-size:0.8rem; color:var(--text-main); margin-bottom:8px;">
                HP ${boss.hp} · ATK ${boss.atk} · DEF ${boss.def} · 목표 ${boss.targetTimeSec}초<br/>
                드랍 편향: <strong style="color:${ELEMENT_COLORS[boss.dropBias.preferredElement]}">${
                  ELEMENT_LABELS[boss.dropBias.preferredElement]
                }</strong> · ${boss.dropBias.preferredCategories.map((c) => CATEGORY_LABELS[c]).join(', ')}
                ${boss.dropBias.epicChance > 0 ? ' · <strong style="color:var(--accent-gold)">4단계 재료 드랍 가능</strong>' : ''}
                ${boss.dropBias.dropsResetStone ? ' · <strong style="color:var(--accent-purple)">💎 각인 초기화석 확정 드랍</strong>' : ''}<br/>
                <span class="muted">드랍 마력재(스킬): ${
                  boss.dropBias.preferredCategories.includes('mana')
                    ? '⭐ 마력재 고확률 드랍 (전 태그 · #광역 포함)'
                    : '일반 확률로 전 태그 마력재(#화력/#방벽/#복구/#정화/#도발/#위협완화/#차단/#광역) 드랍'
                }</span>
              </div>

              <!-- 보스 스킬 도감 (1회 조우 시 효과 해금) -->
              <div style="margin-bottom:8px; padding:7px 9px; background:#f8fafc; border:1px solid var(--border); border-radius:8px;">
                <div class="muted" style="font-size:0.74rem; font-weight:700; margin-bottom:4px;">⚔️ 보스 스킬 (전투에서 1회 조우 시 효과 공개)</div>
                ${boss.patterns
                  .map((p) => {
                    const known = (rec?.discoveredPatterns ?? []).includes(p.id);
                    return `
                      <div style="font-size:0.76rem; margin-bottom:3px; color:${known ? 'var(--text-main)' : 'var(--text-sub)'};">
                        <strong>• ${p.name}</strong>: ${
                          known ? describeBossPatternEffect(p) : '🔒 ??? (전투에서 1회 조우 시 상세 효과 해금)'
                        }
                      </div>
                    `;
                  })
                  .join('')}
              </div>
              <div style="display:flex; flex-direction:column; gap:4px;">
                ${boss.challenges
                  .map((ch) => {
                    const done = completed.includes(ch.id);
                    return `
                      <div style="font-size:0.8rem; padding:5px 8px; border-radius:7px; background:${
                        done ? '#ecfdf5' : '#f9fafb'
                      }; border:1px solid ${done ? '#a7f3d0' : '#e5e7eb'}; color:${done ? '#065f46' : '#4b5563'};">
                        ${done ? '✅' : '⬜'} <strong>${ch.title}</strong> — ${ch.description}
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelector('#mat-filter-cat')?.addEventListener('change', (e) => {
    matFilterCategory = (e.target as HTMLSelectElement).value as 'all' | MaterialCategory;
    renderBestiaryTab(container, state);
  });
  container.querySelector('#mat-filter-el')?.addEventListener('change', (e) => {
    matFilterElement = (e.target as HTMLSelectElement).value as 'all' | ElementType;
    renderBestiaryTab(container, state);
  });
  container.querySelector('#mat-filter-grade')?.addEventListener('change', (e) => {
    matFilterGrade = (e.target as HTMLSelectElement).value as 'all' | MaterialGrade;
    renderBestiaryTab(container, state);
  });
  container.querySelector('#btn-mat-filter-reset')?.addEventListener('click', () => {
    matFilterCategory = 'all';
    matFilterElement = 'all';
    matFilterGrade = 'all';
    renderBestiaryTab(container, state);
  });
}
