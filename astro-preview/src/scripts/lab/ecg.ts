/**
 * Monitor-style ECG sweep: the pen moves left to right at 25 mm/s and erases a
 * short gap ahead of itself, like a bedside monitor. Only the new piece of trace
 * is drawn each frame, so the cost does not grow with the width of the strip.
 */
import { DISPLAY_DELAY, type Signal } from './signal';

/** The strip is 24 mm of ECG paper tall: 10 mm/mV leaves room for R, S and a paced beat. */
const PAPER_MM = 24;
/** Isoelectric line on the 15 mm major grid line, so the trace sits on the paper grid. */
const BASELINE = 15 / PAPER_MM;

export class EcgSweep {
  /** CSS pixels per millimetre of paper. */
  mm = 6;

  private readonly ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private x = 0;
  private lastT = 0;
  private lastY = NaN;
  private readonly color: string;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly signal: Signal,
    private readonly head: HTMLElement | null = null,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.color = getComputedStyle(canvas).color || '#5CE6C4';
    if ('ResizeObserver' in window) new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (Math.abs(rect.width - this.w) < 0.5 && Math.abs(rect.height - this.h) < 0.5 && dpr === this.dpr) return;
    this.w = rect.width;
    this.h = rect.height;
    this.dpr = dpr;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.mm = rect.height / PAPER_MM;
    this.reset();
  }

  reset(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.x = 0;
    this.lastT = this.signal.time - DISPLAY_DELAY;
    this.lastY = NaN;
  }

  private yOf(mv: number): number {
    return this.h * BASELINE - mv * 10 * this.mm;
  }

  private clear(x: number, width: number): void {
    const { ctx, w, h } = this;
    ctx.clearRect(x, 0, width, h);
    if (x + width > w) ctx.clearRect(0, 0, x + width - w, h);
  }

  /** Draw the trace up to the signal's current time. Call once per animation frame. */
  frame(): void {
    if (!this.w) return;
    const now = this.signal.time - DISPLAY_DELAY;
    let dt = now - this.lastT;
    if (dt <= 0) return;
    if (dt > 0.3) {
      // The tab was in the background: do not draw a long catch-up stroke.
      this.lastT = now - 0.3;
      dt = 0.3;
      this.lastY = NaN;
    }
    const { ctx, dpr, signal } = this;
    const advance = 25 * this.mm * dt;
    const steps = Math.max(1, Math.ceil(dt / 0.002));
    const gap = Math.max(14, this.mm * 3);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.clear(this.x + 0.75, advance + gap);
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = this.color;
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 7 * dpr;

    let base = this.x;
    let y = Number.isNaN(this.lastY) ? this.yOf(signal.sample(this.lastT)) : this.lastY;
    ctx.beginPath();
    ctx.moveTo(base, y);
    for (let i = 1; i <= steps; i++) {
      let nx = base + (advance * i) / steps;
      y = this.yOf(signal.sample(this.lastT + (dt * i) / steps));
      if (nx > this.w) {
        ctx.stroke();
        base -= this.w;
        nx -= this.w;
        ctx.beginPath();
        ctx.moveTo(nx, y);
      } else {
        ctx.lineTo(nx, y);
      }
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    this.x = base + advance;
    this.lastT = now;
    this.lastY = y;
    if (this.head) this.head.style.transform = `translate3d(${this.x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }

  /** Fill most of the strip in one go: the resting picture for reduced motion. */
  renderStatic(): void {
    if (!this.w) return;
    this.reset();
    const seconds = (this.w * 0.93) / (25 * this.mm);
    const frames = Math.ceil(seconds * 60);
    for (let i = 0; i < frames; i++) {
      this.signal.step(1 / 60);
      this.frame();
    }
  }
}
