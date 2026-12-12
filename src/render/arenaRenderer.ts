// ─────────────────────────────────────────────────────────────
// 2D 전투 아레나 Canvas 렌더러 (투사체 · 전조 장판 · 말풍선 · 타격감)
// ─────────────────────────────────────────────────────────────

import { sfx } from '../audio/sfx';
import { ELEMENT_COLORS, ELEMENT_ICONS } from '../core/elements';
import type { BossDef, CombatEvent, CombatResult, ReplaySnapshot } from '../core/types';

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface Projectile {
  x: number;
  y: number;
  tx: number;
  ty: number;
  color: string;
  progress: number;
  speed: number;
  radius: number;
}

interface ScriptBubble {
  unitId: string;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export class ArenaRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private logicalW = 640;
  private logicalH = 380;
  private dpr = 2;
  private result: CombatResult | null = null;
  private boss: BossDef | null = null;

  public currentTime = 0;
  public speed = 1.5;
  public playing = false;

  private lastProcessedEventIdx = -1;
  private rafId: number | null = null;
  private lastFrameTs = 0;

  private floatingTexts: FloatingText[] = [];
  private projectiles: Projectile[] = [];
  private bubbles: ScriptBubble[] = [];
  private particles: Particle[] = [];
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private bossHitFlash = 0;
  private unitHitFlash: Record<string, number> = {};

  private onTickCallback?: (time: number, snap: ReplaySnapshot) => void;
  private onCompleteCallback?: () => void;
  private completionFired = false;

  constructor(
    canvas: HTMLCanvasElement,
    onTick?: (time: number, snap: ReplaySnapshot) => void,
    onComplete?: () => void
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.onTickCallback = onTick;
    this.onCompleteCallback = onComplete;

    // PC 및 HiDPI 환경에서 흐림 없이 초선명 렌더링 (최소 2x 백버퍼: 1280x760)
    this.dpr = Math.min(3, Math.max(2, typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2));
    this.canvas.width = Math.round(this.logicalW * this.dpr);
    this.canvas.height = Math.round(this.logicalH * this.dpr);
  }

  public loadCombat(result: CombatResult, boss: BossDef, autoPlay = true): void {
    this.result = result;
    this.boss = boss;
    this.currentTime = 0;
    this.lastProcessedEventIdx = -1;
    this.completionFired = false;
    this.floatingTexts = [];
    this.projectiles = [];
    this.bubbles = [];
    this.particles = [];
    this.shakeTimer = 0;
    this.bossHitFlash = 0;
    this.unitHitFlash = {};
    this.playing = autoPlay;
    this.startLoop();
    this.render();
  }

  public seek(timeSec: number, slowMo = false): void {
    if (!this.result) return;
    this.currentTime = Math.max(0, Math.min(this.result.durationSec, timeSec));
    this.floatingTexts = [];
    this.projectiles = [];
    this.bubbles = [];
    this.particles = [];
    // 해당 시점 직전까지 이벤트 인덱스 스킵
    this.lastProcessedEventIdx = -1;
    for (let i = 0; i < this.result.events.length; i++) {
      if (this.result.events[i].time <= this.currentTime) {
        this.lastProcessedEventIdx = i;
      } else {
        break;
      }
    }
    if (slowMo) {
      this.speed = 0.5;
      this.playing = true;
    }
    this.render();
  }

  public setPlaying(val: boolean): void {
    this.playing = val;
    if (val && this.result && this.currentTime >= this.result.durationSec) {
      this.seek(0);
    }
  }

  public setSpeed(val: number): void {
    this.speed = val;
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(0.05, (ts - this.lastFrameTs) / 1000);
      this.lastFrameTs = ts;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private getUnitPosition(index: number, total: number): { x: number; y: number } {
    const w = this.logicalW;
    const h = this.logicalH;
    const spacing = Math.min(76, (h - 84) / Math.max(1, total));
    const startY = h / 2 - ((total - 1) * spacing) / 2 + 16;
    const x = Math.max(150, w * 0.28);
    return { x, y: startY + index * spacing };
  }

  private getBossPosition(): { x: number; y: number } {
    return { x: this.logicalW * 0.78, y: this.logicalH * 0.54 };
  }

  private getCurrentSnapshot(): ReplaySnapshot | null {
    if (!this.result || this.result.snapshots.length === 0) return null;
    const snaps = this.result.snapshots;
    let lo = 0;
    let hi = snaps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (snaps[mid].time <= this.currentTime) lo = mid;
      else hi = mid - 1;
    }
    return snaps[lo];
  }

  private spawnParticles(x: number, y: number, color: string, count = 10): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 110;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        color,
        size: 2 + Math.random() * 3.5,
        life: 0.45,
        maxLife: 0.45,
      });
    }
  }

  private triggerEventVisual(ev: CombatEvent, snap: ReplaySnapshot): void {
    const bossPos = this.getBossPosition();
    const partyIdxMap = new Map<string, number>();
    snap.party.forEach((p, idx) => partyIdxMap.set(p.id, idx));

    const actorIdx = partyIdxMap.get(ev.actorId);
    const actorPos = actorIdx !== undefined ? this.getUnitPosition(actorIdx, snap.party.length) : bossPos;
    const color = ev.element ? ELEMENT_COLORS[ev.element] : '#e2e8f0';

    // 스크립트 발동 말풍선
    if (actorIdx !== undefined && ev.scriptSlotIndex !== undefined && ev.scriptSlotIndex < 5 && ev.skillName) {
      this.bubbles = this.bubbles.filter((b) => b.unitId !== ev.actorId);
      this.bubbles.push({
        unitId: ev.actorId,
        text: `[#${ev.scriptSlotIndex + 1}] ${ev.skillName}`,
        color,
        life: 1.25,
        maxLife: 1.25,
      });
    }

    if (ev.type === 'skill' || ev.type === 'basic_attack' || ev.type === 'interrupt') {
      this.projectiles.push({
        x: actorPos.x + 24,
        y: actorPos.y,
        tx: bossPos.x - 36,
        ty: bossPos.y + (Math.random() - 0.5) * 32,
        color,
        progress: 0,
        speed: ev.type === 'basic_attack' ? 5.2 : 3.8,
        radius: ev.type === 'basic_attack' ? 4 : 7,
      });
      this.bossHitFlash = 0.16;
      if (ev.amount) {
        const advTag = ev.elementRelation === 'advantage' ? ' ▲' : ev.elementRelation === 'disadvantage' ? ' ▼' : '';
        this.floatingTexts.push({
          x: bossPos.x + (Math.random() - 0.5) * 44,
          y: bossPos.y - 36,
          vy: -42,
          text: `${ev.isCrit ? '💥' : ''}-${ev.amount}${advTag}`,
          color: ev.isCrit ? '#fbbf24' : color,
          size: ev.isCrit ? 18 : 14,
          life: 0.95,
          maxLife: 0.95,
        });
      }
      this.spawnParticles(bossPos.x - 16, bossPos.y, color, ev.isCrit ? 14 : 6);
      sfx.playHit(Boolean(ev.isCrit));
    } else if (ev.type === 'shield') {
      this.spawnParticles(actorPos.x, actorPos.y, '#38bdf8', 12);
      this.floatingTexts.push({
        x: actorPos.x,
        y: actorPos.y - 28,
        vy: -30,
        text: `🛡️ +${ev.amount ?? ''}`,
        color: '#38bdf8',
        size: 13,
        life: 0.9,
        maxLife: 0.9,
      });
      sfx.playShield();
    } else if (ev.type === 'heal' || ev.type === 'revive') {
      for (const tid of ev.targetIds) {
        const idx = partyIdxMap.get(tid);
        if (idx === undefined) continue;
        const pos = this.getUnitPosition(idx, snap.party.length);
        this.spawnParticles(pos.x, pos.y, '#38d9a9', 10);
        this.floatingTexts.push({
          x: pos.x,
          y: pos.y - 26,
          vy: -32,
          text: ev.type === 'revive' ? `🌟 부활!` : `+${ev.amount ?? ''}`,
          color: '#38d9a9',
          size: ev.type === 'revive' ? 16 : 13,
          life: 1.0,
          maxLife: 1.0,
        });
      }
      sfx.playHeal();
    } else if (ev.type === 'boss_telegraph') {
      sfx.playBossWarn();
    } else if (ev.type === 'boss_skill' || ev.type === 'boss_basic') {
      const isBig = ev.type === 'boss_skill';
      if (isBig) {
        this.shakeTimer = 0.28;
        this.shakeIntensity = 7;
        sfx.playBossImpact();
      } else {
        sfx.playHit(false);
      }
      for (const tid of ev.targetIds) {
        const idx = partyIdxMap.get(tid);
        if (idx === undefined) continue;
        const pos = this.getUnitPosition(idx, snap.party.length);
        this.unitHitFlash[tid] = 0.22;
        this.projectiles.push({
          x: bossPos.x - 40,
          y: bossPos.y,
          tx: pos.x + 18,
          ty: pos.y,
          color: this.boss?.accentColor ?? '#ff5a36',
          progress: 0,
          speed: 4.5,
          radius: isBig ? 9 : 5,
        });
        this.spawnParticles(pos.x, pos.y, this.boss?.accentColor ?? '#ff5a36', isBig ? 14 : 6);
        if (ev.amount !== undefined) {
          this.floatingTexts.push({
            x: pos.x + 12,
            y: pos.y - 24,
            vy: -36,
            text: `-${ev.amount}${ev.absorbed ? ` (🛡️${ev.absorbed})` : ''}`,
            color: '#fb7185',
            size: isBig ? 15 : 12,
            life: 1.0,
            maxLife: 1.0,
          });
        }
      }
    } else if (ev.type === 'victory') {
      this.spawnParticles(bossPos.x, bossPos.y, '#fbbf24', 32);
      sfx.playVictory();
    } else if (ev.type === 'defeat') {
      sfx.playDefeat();
    }
  }

  private update(dt: number): void {
    if (!this.result) return;

    if (this.playing) {
      this.currentTime += dt * this.speed;
      if (this.currentTime >= this.result.durationSec) {
        this.currentTime = this.result.durationSec;
        this.playing = false;
      }

      const snap = this.getCurrentSnapshot();
      if (snap) {
        while (
          this.lastProcessedEventIdx + 1 < this.result.events.length &&
          this.result.events[this.lastProcessedEventIdx + 1].time <= this.currentTime
        ) {
          this.lastProcessedEventIdx++;
          this.triggerEventVisual(this.result.events[this.lastProcessedEventIdx], snap);
        }
        this.onTickCallback?.(this.currentTime, snap);
      }

      if (!this.playing && this.currentTime >= this.result.durationSec && !this.completionFired) {
        this.completionFired = true;
        this.onCompleteCallback?.();
      }
    }

    // 시각 이펙트 업데이트
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.bossHitFlash > 0) this.bossHitFlash = Math.max(0, this.bossHitFlash - dt);
    for (const k of Object.keys(this.unitHitFlash)) {
      if (this.unitHitFlash[k] > 0) this.unitHitFlash[k] = Math.max(0, this.unitHitFlash[k] - dt);
    }

    this.floatingTexts = this.floatingTexts.filter((ft) => {
      ft.y += ft.vy * dt;
      ft.life -= dt;
      return ft.life > 0;
    });

    this.projectiles = this.projectiles.filter((p) => {
      p.progress += p.speed * dt;
      return p.progress < 1;
    });

    this.bubbles = this.bubbles.filter((b) => {
      b.life -= dt;
      return b.life > 0;
    });

    this.particles = this.particles.filter((pt) => {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      return pt.life > 0;
    });
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.logicalW;
    const h = this.logicalH;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // 카메라 쉐이크
    if (this.shakeTimer > 0) {
      const dx = (Math.random() - 0.5) * this.shakeIntensity * 2;
      const dy = (Math.random() - 0.5) * this.shakeIntensity * 2;
      ctx.translate(dx, dy);
    }

    // 배경 (아케인 균열 단말기 그리드)
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#090d1a');
    grad.addColorStop(0.5, '#11182c');
    grad.addColorStop(1, '#1a1026');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 은은한 전술 그리드
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // 중앙 아케인 마법진
    ctx.save();
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.52, 115, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.52, 82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const snap = this.getCurrentSnapshot();
    if (!snap || !this.boss) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('상단의 [⚔️ 레이드 출격] 버튼을 눌러 전투 블랙박스를 가동하세요.', w / 2, h / 2);
      ctx.restore();
      return;
    }

    // 보스 전조 경고 장판 (Telegraph) — 인터럽트 지연 시에도 ratio를 [0, 1]로 안전 클램프
    if (snap.bossTelegraph) {
      const rawRatio = 1 - snap.bossTelegraph.remainingSec / Math.max(0.1, snap.bossTelegraph.totalSec);
      const ratio = Math.max(0, Math.min(1, rawRatio));
      const pulse = 0.16 + Math.sin(performance.now() * 0.015) * 0.08;
      if (snap.bossTelegraph.category === 'aoe_threat') {
        ctx.fillStyle = `rgba(255, 90, 54, ${pulse})`;
        ctx.fillRect(16, 48, w * 0.42, h - 64);
        ctx.strokeStyle = 'rgba(255, 90, 54, 0.8)';
        ctx.lineWidth = 2;
        ctx.strokeRect(16, 48, w * 0.42, h - 64);
      } else {
        const topIdx = snap.party.findIndex((p) => p.isTopAggro);
        if (topIdx >= 0) {
          const pPos = this.getUnitPosition(topIdx, snap.party.length);
          const radius = Math.max(12, 38 * (0.6 + ratio * 0.5));
          ctx.fillStyle = `rgba(255, 90, 54, ${pulse + 0.08})`;
          ctx.beginPath();
          ctx.arc(pPos.x, pPos.y, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ff5a36';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // 상단 전조 경고 배너
      ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
      ctx.fillRect(w * 0.26, 10, w * 0.48, 28);
      ctx.fillStyle = '#ff5a36';
      ctx.fillRect(w * 0.26, 35, w * 0.48 * Math.min(1, ratio), 3);
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `⚠️ 전조 경고: ${snap.bossTelegraph.patternName} (${snap.bossTelegraph.remainingSec.toFixed(1)}s)`,
        w * 0.5,
        28
      );
    }

    // 아군 파티 렌더링
    snap.party.forEach((unit, idx) => {
      const pos = this.getUnitPosition(idx, snap.party.length);
      const elColor = ELEMENT_COLORS[unit.element];
      const flash = (this.unitHitFlash[unit.id] ?? 0) > 0;

      ctx.save();
      if (!unit.alive) ctx.globalAlpha = 0.32;

      // 방어막 오라
      if (unit.alive && unit.shield > 0) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 26, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 캐릭터 본체 (아케인 육각/원형 토큰)
      ctx.fillStyle = flash ? '#ffffff' : '#1e293b';
      ctx.strokeStyle = elColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 속성 아이콘 + 캐릭터 이름
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(unit.alive ? unit.name : '💀', pos.x, pos.y + 4);

      // 어그로 1위 왕관
      if (unit.alive && unit.isTopAggro) {
        ctx.font = '14px sans-serif';
        ctx.fillText('👑', pos.x, pos.y - 25);
      }

      // 상태이상 아이콘
      if (unit.alive && (unit.silencedSec > 0 || unit.dotTicksLeft > 0)) {
        ctx.font = '12px sans-serif';
        ctx.fillText(
          `${unit.silencedSec > 0 ? '🔇' : ''}${unit.dotTicksLeft > 0 ? '❄️' : ''}`,
          pos.x + 24,
          pos.y - 16
        );
      }

      // HP & 방어막 바
      const barW = 58;
      const barX = pos.x - barW / 2;
      const barY = pos.y + 25;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(barX, barY, barW, 6);
      ctx.fillStyle = unit.hp / unit.maxHp < 0.35 ? '#fb7185' : '#38d9a9';
      ctx.fillRect(barX, barY, barW * (unit.hp / Math.max(1, unit.maxHp)), 6);
      if (unit.shield > 0) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(barX, barY - 3, barW * Math.min(1, unit.shield / unit.maxHp), 2.5);
      }

      // 캐릭터 좌측에 장착 스킬별 실시간 쿨타임 미니 HUD 표시 (HiDPI 선명 렌더링)
      if (unit.alive && unit.skillCooldowns && unit.skillCooldowns.length > 0) {
        const cdW = 108;
        const cdX = Math.max(10, pos.x - 28 - cdW);
        const cdYStart = pos.y - 19;
        unit.skillCooldowns.slice(0, 3).forEach((cd, sIdx) => {
          const cy = cdYStart + sIdx * 13;
          const ready = cd.remainingSec <= 0.05;
          const progress = ready ? 1 : Math.max(0, 1 - cd.remainingSec / Math.max(0.1, cd.totalSec));
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.fillRect(cdX, cy, cdW, 11);
          ctx.fillStyle = ready ? 'rgba(56, 217, 169, 0.35)' : 'rgba(56, 189, 248, 0.32)';
          ctx.fillRect(cdX, cy, cdW * progress, 11);
          ctx.strokeStyle = ready ? 'rgba(56, 217, 169, 0.65)' : 'rgba(148, 163, 184, 0.25)';
          ctx.lineWidth = 1;
          ctx.strokeRect(cdX, cy, cdW, 11);

          ctx.font = 'bold 9px sans-serif';
          ctx.fillStyle = ready ? '#a7f3d0' : '#cbd5e1';
          ctx.textAlign = 'left';
          ctx.fillText(cd.name.slice(0, 6), cdX + 4, cy + 8.5);
          ctx.textAlign = 'right';
          ctx.fillStyle = ready ? '#34d399' : '#93c5fd';
          ctx.fillText(ready ? 'OK' : `${cd.remainingSec.toFixed(1)}s`, cdX + cdW - 4, cy + 8.5);
        });
      }

      ctx.restore();

      // 스크립트 발동 말풍선
      const bubble = this.bubbles.find((b) => b.unitId === unit.id);
      if (bubble) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, bubble.life / 0.35);
        ctx.font = 'bold 11px sans-serif';
        const tw = ctx.measureText(bubble.text).width + 14;
        const bx = pos.x + 26;
        const by = pos.y - 18;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = bubble.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'left';
        ctx.fillText(bubble.text, bx + 7, by + 15);
        ctx.restore();
      }
    });

    // 보스 렌더링
    const bossPos = this.getBossPosition();
    const bossColor = this.boss.accentColor;
    const bossAlive = snap.bossHp > 0;
    ctx.save();
    if (!bossAlive) ctx.globalAlpha = 0.25;

    // 페이즈 2 격노 오라
    if (snap.bossPhase === 2 && bossAlive) {
      ctx.strokeStyle = 'rgba(255, 90, 54, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(bossPos.x, bossPos.y, 58 + Math.sin(performance.now() * 0.01) * 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 잡몹 보호막 표시
    if (snap.adds.length > 0 && bossAlive) {
      ctx.strokeStyle = '#a855f7';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bossPos.x, bossPos.y, 64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 보스 본체 (대형 다이아몬드 코어)
    ctx.fillStyle = this.bossHitFlash > 0 ? '#ffffff' : '#1e1b2e';
    ctx.strokeStyle = bossColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(bossPos.x, bossPos.y - 46);
    ctx.lineTo(bossPos.x + 46, bossPos.y);
    ctx.lineTo(bossPos.x, bossPos.y + 46);
    ctx.lineTo(bossPos.x - 46, bossPos.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ELEMENT_ICONS[this.boss.element], bossPos.x, bossPos.y + 8);

    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(this.boss.name, bossPos.x, bossPos.y + 66);
    if (snap.adds.length > 0 && bossAlive) {
      ctx.fillStyle = '#c084fc';
      ctx.font = '11px sans-serif';
      ctx.fillText('🛡️ 하수인 보호 (-60% 피해)', bossPos.x, bossPos.y + 82);
    }
    ctx.restore();

    // 소환 잡몹 렌더링
    snap.adds.forEach((add, idx) => {
      const ax = bossPos.x - 90;
      const ay = bossPos.y - 45 + idx * 48;
      ctx.fillStyle = '#2e1065';
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ax, ay, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f3e8ff';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('👾', ax, ay + 4);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(ax - 20, ay + 18, 40, 4);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(ax - 20, ay + 18, 40 * (add.hp / Math.max(1, add.maxHp)), 4);
    });

    // 투사체 렌더링
    for (const p of this.projectiles) {
      const cx = p.x + (p.tx - p.x) * p.progress;
      const cy = p.y + (p.ty - p.y) * p.progress;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(cx, cy, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 파티클 렌더링
    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = pt.life / pt.maxLife;
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
      ctx.restore();
    }

    // 데미지/치유 플로팅 텍스트
    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life / 0.3);
      ctx.font = `bold ${ft.size}px sans-serif`;
      ctx.fillStyle = ft.color;
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }
}
