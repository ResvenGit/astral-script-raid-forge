// ─────────────────────────────────────────────────────────────
// 결정론적 시드 난수 생성기 (Mulberry32)
// 같은 시드 + 같은 파티 설정이면 100% 동일한 전투 결과 재현
// ─────────────────────────────────────────────────────────────

export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
    if (this.state === 0) this.state = 0x6d2b79f5;
  }

  /** [0, 1) 범위 부동소수 난수 */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max] 정수 난수 */
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /** 확률 p (0~1) 판정 */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** 배열에서 무작위 1개 선택 */
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}

export function generateRandomSeed(): number {
  return Math.floor(Math.random() * 899999) + 100000;
}
