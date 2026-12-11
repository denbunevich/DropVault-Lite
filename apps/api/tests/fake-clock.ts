import type { Clock } from '../src/core/clock';

export class FakeClock implements Clock {
  private current: Date;

  constructor(initial: Date = new Date('2026-12-10T12:00:00.000Z')) {
    this.current = new Date(initial);
  }

  now(): Date {
    return new Date(this.current);
  }

  set(date: Date): void {
    this.current = new Date(date);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
