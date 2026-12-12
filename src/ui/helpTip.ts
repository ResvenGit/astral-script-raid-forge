// ─────────────────────────────────────────────────────────────
// 뷰포트 경계 자동 보정 전역 도움말 팝오버 (400ms 지연 호버 + 클릭 지원)
// 어떤 화면 크기/위치에서도 팝오버가 화면 밖으로 나가지 않도록 실시간 계산
// ─────────────────────────────────────────────────────────────

export type HelpTopicId =
  | 'element_rules'
  | 'crafting_scale'
  | 'skill_orb'
  | 'stat_formula'
  | 'tactical_script'
  | 'raid_modes';

const HELP_TOPICS: Record<HelpTopicId, { title: string; items: string[] }> = {
  element_rules: {
    title: '⚖️ 전투 상성 · 공/방 동조 규칙',
    items: [
      '<strong>순환 상성 (±30%)</strong>: 불 ▶ 바람 ▶ 땅 ▶ 물 ▶ 불. 우세 시 가하는 피해 +30% / 받는 피해 -30%, 열세 시 반대.',
      '<strong>공격 · 방어 이원화</strong>: 공격 속성은 <strong>무기</strong>, 방어 속성은 <strong>방어구</strong>에서 결정됩니다. (미장착 시 무속성)',
      '<strong>공 · 방 일치 시너지</strong>: 무기와 방어구 속성이 같으면 <strong>물리공격 · 마법공격 · 방어력 +10%</strong> (반감 없음).',
    ],
  },
  crafting_scale: {
    title: '🔨 크래프팅 속성 · 단방향 상쇄 룰',
    items: [
      '<strong>1. 주력 속성 판정</strong>: 무속성 제외 최다 속성이 주력 속성. <strong>동수이면 즉시 무속성(시너지 0%)</strong>.',
      '<strong>2. 천적 단방향 상쇄</strong>: 주력 속성의 천적(<code>불←물</code>, <code>바람←불</code>, <code>땅←바람</code>, <code>물←땅</code>)만 1:1 상쇄.<br/>· <code>바람2+물1+땅1</code> → 천적(불) 없음 → <strong>바람 2 (+10%)</strong><br/>· <code>불3+물1</code> → 물이 불1 상쇄 → <strong>불 2 (+10%)</strong>',
      '<strong>3. 점감 동조 시너지</strong>: 최종 유효 개수 1개 <code>0%</code> · 2개 <code>+10%</code> · 3개 <code>+17%</code> · 4개 <code>+22%</code>.',
    ],
  },
  skill_orb: {
    title: '🔮 스킬 구슬 크래프팅 규칙',
    items: [
      '<strong>1번 핵심 마력재 (필수)</strong>: 스킬의 역할 태그(화력/방벽/치유/정화/도발/위협완화/차단)를 결정합니다.',
      '<strong>2번 광역 마력재 (선택)</strong>: 비워두면 <strong>단일 스킬</strong>, <code>#광역</code> 마력재를 넣으면 <strong>광역 스킬</strong>(위력 -30%)이 됩니다.',
      '<strong>3번 자유 슬롯 (필수)</strong>: 광물/동물=위력+20% · 목재/가죽=쿨타임-18% · 보석=치명타+14%p 보너스 부여.',
    ],
  },
  stat_formula: {
    title: '✨ 물리/마법 이원화 & 점감 스탯 공식',
    items: [
      '<strong>물리공격 vs 마법공격</strong>: 광물·평타·도발·일격은 <strong>물리공격</strong>, 마력재·마법·방벽·치유는 <strong>마법공격</strong>에 비례합니다.',
      '<strong>쿨감 (스킬 가속 점감)</strong>: <code>쿨감 = 가속 / (가속 + 100)</code>. 어느 구간에서 찍어도 행동 빈도 증가량이 일정합니다.',
      '<strong>치명타 (레이팅 점감)</strong>: <code>5% + 80% × R / (R + 120)</code>. 최대 85%에 부드럽게 점근합니다.',
      '<strong>스탯 초기화</strong>: 특수 보스 <strong>망각의 감시자 레테</strong> 격파 시 얻는 <code>💎 각인 초기화석</code>으로 초기화할 수 있습니다.',
    ],
  },
  tactical_script: {
    title: '⚡ 하향식 전술 각인(스크립트) 규칙',
    items: [
      '<strong>1번 → 5번 순차 판정</strong>: 캐릭터 행동 시점마다 위에서 아래로 조건을 검사해 <strong>최초로 만족하는 1개 스킬만</strong> 실행합니다.',
      '<strong>우선순위 배치</strong>: 보스 전조 대응(방벽·차단)이나 긴급 치유·정화는 반드시 상단 슬롯에 두세요.',
      '<strong>6번 기본 공격 고정</strong>: 모든 조건이 맞지 않거나 쿨타임이면 자동으로 기본 공격이 나가 무행동을 방지합니다.',
    ],
  },
  raid_modes: {
    title: '⚔️ 실전 레이드 vs 🧪 전술 시뮬레이션',
    items: [
      '<strong>실전 레이드</strong>: 매 출격마다 새 시드가 발급되며 일시정지/되감기 불가. 전투 종료 시 보상·XP·도감·시드가 확정됩니다.',
      '<strong>전술 시뮬레이션 (모의전)</strong>: 시드를 고정해 장비 제작·교체·스탯·스크립트를 자유 실험 (해체 불가 · 보상 미지급).',
      '<strong>실계정 반영 vs 격리</strong>: 내 계정으로 진입한 모의전은 <code>[실제 계정에 반영]</code> 가능, 외부 전술 코드는 내 계정과 완전 격리됩니다.',
    ],
  },
};

export function helpButtonHtml(topic: HelpTopicId): string {
  return `<button type="button" class="help-tip-btn" data-help-topic="${topic}" aria-label="도움말">?</button>`;
}

let popoverEl: HTMLDivElement | null = null;
let hoverTimer: number | null = null;
let activeAnchor: HTMLElement | null = null;
let initialized = false;

function ensurePopover(): HTMLDivElement {
  if (!popoverEl) {
    popoverEl = document.createElement('div');
    popoverEl.id = 'global-help-popover';
    popoverEl.className = 'global-help-popover';
    document.body.appendChild(popoverEl);
  }
  return popoverEl;
}

function positionPopover(anchor: HTMLElement, pop: HTMLDivElement): void {
  const rect = anchor.getBoundingClientRect();
  const pad = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const popW = Math.min(320, vw - pad * 2);
  pop.style.width = `${popW}px`;

  // 먼저 임시 표시해 실제 높이 측정
  pop.style.left = '0px';
  pop.style.top = '0px';
  const popH = pop.offsetHeight || 180;

  // 가로 중앙 정렬 후 뷰포트 [pad, vw - pad - popW] 안으로 강제 클램프
  let left = rect.left + rect.width / 2 - popW / 2;
  left = Math.max(pad, Math.min(vw - pad - popW, left));

  // 기본 아래쪽 배치, 아래 공간 부족하면 위쪽으로 뒤집기
  let top = rect.bottom + 8;
  if (top + popH > vh - pad) {
    top = Math.max(pad, rect.top - popH - 8);
  }

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function showHelp(anchor: HTMLElement, topic: HelpTopicId): void {
  const data = HELP_TOPICS[topic];
  if (!data) return;
  const pop = ensurePopover();
  pop.innerHTML = `
    <div class="help-tip-title">${data.title}</div>
    <ul>${data.items.map((it) => `<li>${it}</li>`).join('')}</ul>
  `;
  activeAnchor = anchor;
  pop.classList.add('visible');
  positionPopover(anchor, pop);
}

function hideHelp(): void {
  if (hoverTimer !== null) {
    window.clearTimeout(hoverTimer);
    hoverTimer = null;
  }
  activeAnchor = null;
  popoverEl?.classList.remove('visible');
}

export function initGlobalHelpTips(): void {
  if (initialized) return;
  initialized = true;

  document.addEventListener('mouseover', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('.help-tip-btn[data-help-topic]');
    if (!btn) return;
    if (hoverTimer !== null) window.clearTimeout(hoverTimer);
    const topic = btn.dataset.helpTopic as HelpTopicId;
    // 0.45초 이상 머무를 때 표시
    hoverTimer = window.setTimeout(() => {
      showHelp(btn, topic);
    }, 450);
  });

  document.addEventListener('mouseout', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('.help-tip-btn[data-help-topic]');
    if (!btn) return;
    const related = e.relatedTarget as HTMLElement | null;
    if (related && (related === btn || popoverEl?.contains(related))) return;
    hideHelp();
  });

  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('.help-tip-btn[data-help-topic]');
    if (btn) {
      e.stopPropagation();
      const topic = btn.dataset.helpTopic as HelpTopicId;
      if (activeAnchor === btn && popoverEl?.classList.contains('visible')) {
        hideHelp();
      } else {
        showHelp(btn, topic);
      }
      return;
    }
    if (popoverEl && !popoverEl.contains(e.target as Node)) {
      hideHelp();
    }
  });

  window.addEventListener('scroll', hideHelp, true);
  window.addEventListener('resize', hideHelp);
}
