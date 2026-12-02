/**
 * Lab stage: the CSS 3D scene shown before the console powers on, and the
 * sequence that takes the visitor from the lab into the device screen.
 *
 *   lab ──dolly in──▶ boot ──lift──▶ docked ──Lab view──▶ lab
 *
 * The device's front face is exactly the size of the viewport. Moving the camera
 * (a translateZ dolly under CSS perspective) until that face fills the window is
 * what makes the hand-off to the real page seamless: at the end of the move the
 * 3D bezel and the fixed page bezel are the same rectangle.
 */
import { DISPLAY_DELAY, type Beat, type Signal } from './signal';
import type { HeartView } from './heart';

interface Pose {
  /** Apparent scale of the device face (1 = fills the viewport). */
  s: number;
  rx: number;
  ry: number;
  tx: number;
  ty: number;
}

type Mode = 'lab' | 'entering' | 'boot' | 'docked' | 'exiting';

const IDENTITY: Pose = { s: 1, rx: 0, ry: 0, tx: 0, ty: 0 };
/** Eye height as a fraction of the viewport. Must match `perspective-origin` on `.stage`. */
const ORIGIN_Y = 0.36;
const ENTER_MS = 2100;
const EXIT_MS = 1500;
/** Matches the CSS timeline in lab-os.css: line, trace, log, title, then a beat of stillness. */
const BOOT_MS = 3000;
/** When the last line of the boot title has finished typing. */
const BOOT_TITLE_MS = 2360;

const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const smooth = (a: number, b: number, p: number) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface StageParts {
  root: HTMLElement;
  stage: HTMLElement;
  rig: HTMLElement;
  boot: HTMLElement;
  os: HTMLElement;
  enterButton: HTMLButtonElement;
  skipButton: HTMLButtonElement;
  bootSkip: HTMLButtonElement;
  live: HTMLElement;
  bootTitle: string;
  signal: Signal;
  core: HeartView;
  /** Reduced motion: no camera move, no boot animation. */
  still: boolean;
  onDock: () => void;
}

export class Stage {
  mode: Mode = 'docked';

  private hero: Pose = { ...IDENTITY };
  private from: Pose = { ...IDENTITY };
  private to: Pose = { ...IDENTITY };
  private pose: Pose = { ...IDENTITY };
  private tweenStart = 0;
  private tweenMs = 0;
  private perspective = 1500;
  private pointerX = 0;
  private pointerY = 0;
  private lookX = 0;
  private lookY = 0;
  private run = 0;
  private W = 0;
  private H = 0;
  private readonly power: HTMLElement | null;
  private readonly cable: SVGPathElement | null;
  private readonly cablePulse: SVGPathElement | null;
  private readonly padFlash: HTMLElement | null;
  private readonly glassGlow: HTMLElement | null;
  private readonly coreEl: HTMLElement | null;

  constructor(private readonly parts: StageParts) {
    const { stage } = parts;
    this.power = stage.querySelector('#lab-power');
    this.cable = stage.querySelector('#lab-cable');
    this.cablePulse = stage.querySelector('#lab-cable-pulse');
    this.padFlash = stage.querySelector('#lab-pad-flash');
    this.glassGlow = stage.querySelector('#lab-glass-glow');
    this.coreEl = stage.querySelector('#lab-core');

    window.addEventListener('pointermove', (event) => {
      this.pointerX = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      this.pointerY = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    }, { passive: true });
    window.addEventListener('resize', () => this.layout());

    parts.enterButton.addEventListener('click', () => this.enter());
    parts.skipButton.addEventListener('click', () => this.dock(false));
    parts.bootSkip.addEventListener('click', () => this.dock(false));
    stage.querySelector('.device')?.addEventListener('click', () => {
      if (this.mode === 'lab') this.enter();
    });
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (this.mode !== 'docked') this.dock(false);
    });

    parts.signal.onBeat((beat) => this.onBeat(beat));
    this.layout();
  }

  /** Size the scene from the viewport and work out the establishing shot. */
  layout(): void {
    const { stage } = this.parts;
    // clientWidth leaves out a classic scrollbar's gutter, as the fixed stage does.
    const W = document.documentElement.clientWidth || window.innerWidth;
    const H = window.innerHeight;
    if (!W || !H) return;
    this.W = W;
    this.H = H;
    const landscape = W / H >= 1.12;
    stage.classList.toggle('is-portrait', !landscape);

    const chin = landscape ? Math.min(H * 0.15, W * 0.085) : Math.min(H * 0.08, W * 0.2);
    const depth = landscape ? W * 0.085 : W * 0.15;
    const neck = chin * 0.55;
    this.perspective = Math.max(W, H) * 1.15;

    // The establishing shot is described in screen terms (where the device and
    // the heart should sit, and how large), then converted to rig coordinates.
    const P = this.perspective;
    const ox = W * 0.5;
    const oy = H * ORIGIN_Y;
    const shot = landscape
      ? { s: Math.min(0.44, Math.max(0.36, 0.33 + (W / H) * 0.05)), rx: -10, ry: -18, dx: 0.585, dy: 0.42, hx: 0.21, hy: 0.4, size: Math.min(H * 0.57, W * 0.36), hz: W * 0.2 }
      : { s: 0.33, rx: -7, ry: -12, dx: 0.5, dy: 0.66, hx: 0.5, hy: 0.27, size: Math.min(W * 0.92, H * 0.42), hz: W * 0.1 };
    // Negative rotateX brings the top edge forward: the camera looks down on the
    // device, so its top face and the lab floor are both in view.
    this.hero = {
      s: shot.s,
      rx: shot.rx,
      ry: shot.ry,
      tx: ox + (W * shot.dx - ox) / shot.s - W / 2,
      ty: oy + (H * shot.dy - oy) / shot.s - H / 2,
    };
    const hero = this.hero;
    const zCam = P * (1 / hero.s - 1);
    const rxr = (hero.rx * Math.PI) / 180;
    const ryr = (hero.ry * Math.PI) / 180;
    /** Where a rig-space point lands on screen in the establishing shot. */
    const project = (x: number, y: number, z: number) => {
      const vx = x - W / 2;
      const vy = y - H / 2;
      const x1 = vx * Math.cos(ryr) + z * Math.sin(ryr);
      const z1 = -vx * Math.sin(ryr) + z * Math.cos(ryr);
      const y2 = vy * Math.cos(rxr) - z1 * Math.sin(rxr);
      const z2 = vy * Math.sin(rxr) + z1 * Math.cos(rxr);
      const k = P / (P + zCam - z2);
      return { x: ox + (W / 2 + x1 + hero.tx - ox) * k, y: oy + (H / 2 + y2 + hero.ty - oy) * k, k };
    };
    const hz = shot.hz;
    let hx = W * shot.hx;
    let hy = H * shot.hy;
    let scale = hero.s;
    for (let i = 0; i < 6; i++) {
      const at = project(hx, hy, hz);
      hx += (W * shot.hx - at.x) / at.k;
      hy += (H * shot.hy - at.y) / at.k;
      scale = at.k;
    }
    const heartSize = shot.size / scale;

    const style = stage.style;
    style.setProperty('--W', `${W}px`);
    style.setProperty('--H', `${H}px`);
    style.setProperty('--C', `${chin.toFixed(1)}px`);
    style.setProperty('--D', `${depth.toFixed(1)}px`);
    style.setProperty('--N', `${neck.toFixed(1)}px`);
    style.setProperty('--floor', `${(H + chin + neck).toFixed(1)}px`);
    style.setProperty('--P', `${this.perspective.toFixed(0)}px`);
    style.setProperty('--cell', `${(W * (landscape ? 0.1 : 0.22)).toFixed(1)}px`);
    style.setProperty('--hs', `${heartSize.toFixed(1)}px`);
    style.setProperty('--hx', `${hx.toFixed(1)}px`);
    style.setProperty('--hy', `${hy.toFixed(1)}px`);
    style.setProperty('--hz', `${hz.toFixed(1)}px`);

    // Lead cable, in the floor plane's own units (1000 = one viewport width).
    const fx = (x: number) => ((x / W + 1.1) * 1000).toFixed(0);
    const fz = (z: number) => ((0.9 - z / W) * 1000).toFixed(0);
    const portX = W * 0.045 + chin * 0.2;
    const d = `M${fx(portX)} ${fz(W * 0.004)}C${fx(portX)} ${fz(W * 0.34)} ${fx(hx + W * 0.34)} ${fz(hz + W * 0.3)} ${fx(hx)} ${fz(hz)}`;
    this.cable?.setAttribute('d', d);
    // The pulse runs from the heart to the monitor, so reverse the path for it.
    const back = `M${fx(hx)} ${fz(hz)}C${fx(hx + W * 0.34)} ${fz(hz + W * 0.3)} ${fx(portX)} ${fz(W * 0.34)} ${fx(portX)} ${fz(W * 0.004)}`;
    this.cablePulse?.setAttribute('d', back);

    if (this.mode === 'lab') {
      this.pose = { ...this.hero };
      this.apply(this.pose, 1);
      this.parts.core.resize();
    }
  }

  /** Show the lab. With `auto` the camera starts moving in by itself. */
  showLab(auto: boolean): void {
    const { root, os, stage, enterButton, skipButton, still } = this.parts;
    this.run++;
    this.mode = 'lab';
    root.classList.remove('lab-docked', 'lab-boot', 'lab-reveal');
    root.classList.add('lab-intro');
    os.inert = true;
    stage.style.setProperty('--fade', '1');
    this.power?.classList.remove('is-on');
    enterButton.hidden = auto;
    skipButton.hidden = !auto;
    this.layout();
    this.pose = { ...this.hero };
    this.apply(this.pose, 1);
    this.parts.core.resize();
    if (auto) {
      const run = this.run;
      window.setTimeout(() => {
        if (run === this.run && this.mode === 'lab') this.enter();
      }, still ? 0 : 1250);
    } else {
      enterButton.focus({ preventScroll: true });
    }
  }

  /** Dolly into the screen, then boot. */
  enter(): void {
    if (this.mode !== 'lab') return;
    if (this.parts.still) {
      this.dock(false);
      return;
    }
    this.run++;
    this.mode = 'entering';
    this.from = { ...this.pose };
    this.to = { ...IDENTITY };
    this.tweenStart = performance.now();
    this.tweenMs = ENTER_MS;
    const { enterButton, skipButton } = this.parts;
    const fromPowerOn = document.activeElement === enterButton;
    skipButton.hidden = false;
    // Hand keyboard focus on only if it sat on the button that is going away.
    if (fromPowerOn) skipButton.focus({ preventScroll: true });
    enterButton.hidden = true;
  }

  /** Leave the console and pull the camera back out to the lab. */
  async exit(): Promise<void> {
    if (this.mode !== 'docked') return;
    const { root, os, stage, still } = this.parts;
    if (still) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      this.showLab(false);
      return;
    }
    // Screen off first, then the camera leaves.
    const run = ++this.run;
    this.mode = 'exiting';
    this.tweenMs = 0;
    os.inert = true;
    root.classList.add('lab-leaving');
    await this.wait(240);
    if (run !== this.run) {
      root.classList.remove('lab-leaving');
      return;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    root.classList.remove('lab-docked', 'lab-reveal', 'lab-leaving');
    root.classList.add('lab-intro');
    stage.style.setProperty('--fade', '0');
    this.power?.classList.remove('is-on');
    this.parts.enterButton.hidden = true;
    this.parts.skipButton.hidden = true;
    this.layout();
    this.from = { ...IDENTITY };
    this.to = { ...this.hero };
    this.pose = { ...IDENTITY };
    this.apply(this.pose, 0);
    this.tweenStart = performance.now();
    this.tweenMs = EXIT_MS;
  }

  private async bootSequence(): Promise<void> {
    const { root, stage, boot, bootSkip, live, bootTitle } = this.parts;
    const run = ++this.run;
    this.mode = 'boot';
    const fromStage = stage.contains(document.activeElement);
    boot.inert = false;
    boot.classList.remove('is-on', 'is-leaving');
    boot.classList.add('is-live');
    root.classList.remove('lab-intro');
    root.classList.add('lab-boot');
    if (fromStage) bootSkip.focus({ preventScroll: true });
    this.power?.classList.add('is-on');
    await this.wait(90);
    if (run !== this.run) return;
    boot.classList.add('is-on');
    await this.wait(BOOT_TITLE_MS);
    if (run !== this.run) return;
    live.textContent = bootTitle;
    await this.wait(BOOT_MS - BOOT_TITLE_MS);
    if (run !== this.run) return;
    this.dock(true);
  }

  /** Show the console. `reveal` plays the one orchestrated entrance. */
  dock(reveal: boolean): void {
    const { root, os, boot, onDock } = this.parts;
    const run = ++this.run;
    const wasDocked = this.mode === 'docked';
    this.mode = 'docked';
    root.classList.remove('lab-intro', 'lab-boot', 'lab-leaving');
    root.classList.add('lab-docked');
    os.inert = false;
    // The overlay may linger while it fades; its Skip button must not.
    boot.inert = true;
    if (reveal) {
      root.classList.add('lab-reveal');
      boot.classList.add('is-leaving');
      window.setTimeout(() => {
        if (run !== this.run) return;
        boot.classList.remove('is-live', 'is-on', 'is-leaving');
        root.classList.remove('lab-reveal');
      }, 1100);
    } else {
      boot.classList.remove('is-live', 'is-on', 'is-leaving');
      root.classList.remove('lab-reveal');
    }
    try { window.sessionStorage.setItem('hjlab:intro', '1'); } catch { /* storage can be blocked */ }
    if (!wasDocked) onDock();
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  private onBeat(_beat: Beat): void {
    if (this.mode !== 'lab' || this.parts.still) return;
    const delay = DISPLAY_DELAY * 1000;
    this.cablePulse?.animate(
      [{ strokeDashoffset: 0.08 }, { strokeDashoffset: -1.08 }],
      { duration: 640, delay, easing: 'cubic-bezier(.3,0,.6,1)' },
    );
    this.padFlash?.animate(
      [{ opacity: 0.9, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.5)' }],
      { duration: 560, delay, easing: 'ease-out' },
    );
    this.glassGlow?.animate(
      [{ opacity: 1 }, { opacity: 0.5 }],
      { duration: 520, delay, easing: 'ease-out' },
    );
  }

  private apply(pose: Pose, fade: number, ui = fade): void {
    const { rig, stage } = this.parts;
    const z = this.perspective * (1 / pose.s - 1);
    const rx = pose.rx.toFixed(3);
    const ry = pose.ry.toFixed(3);
    rig.style.transform =
      `translate3d(${pose.tx.toFixed(2)}px, ${pose.ty.toFixed(2)}px, ${(-z).toFixed(2)}px) rotateX(${rx}deg) rotateY(${ry}deg)`;
    // The heart is a billboard: undo the rig's turn so it always faces the camera.
    if (this.coreEl) this.coreEl.style.transform = `translateZ(var(--hz)) rotateY(${-pose.ry}deg) rotateX(${-pose.rx}deg)`;
    stage.style.setProperty('--fade', fade.toFixed(3));
    stage.style.setProperty('--ui', ui.toFixed(3));
  }

  /** Call once per animation frame. */
  tick(now: number, dt: number): void {
    const mode = this.mode;
    if (mode === 'docked' || mode === 'boot') return;
    const { stage, still } = this.parts;

    if (mode === 'lab') {
      if (still) return;
      const k = Math.min(1, dt * 3.2);
      this.lookX += (this.pointerX - this.lookX) * k;
      this.lookY += (this.pointerY - this.lookY) * k;
      const t = now / 1000;
      const hero = this.hero;
      this.pose = {
        s: hero.s,
        rx: hero.rx - this.lookY * 3.4 + Math.sin(t * 0.31) * 0.5,
        ry: hero.ry + this.lookX * 5.5 + Math.sin(t * 0.23) * 1.1,
        tx: hero.tx - this.lookX * this.W * 0.012,
        ty: hero.ty - this.lookY * this.H * 0.012,
      };
      this.apply(this.pose, 1);
      stage.style.setProperty('--sheen', `${(50 + this.lookX * 26).toFixed(1)}%`);
      return;
    }

    if (!this.tweenMs) return;
    const p = Math.min(1, (now - this.tweenStart) / this.tweenMs);
    const e = easeInOut(p);
    const a = this.from;
    const b = this.to;
    // Scale is interpolated geometrically so the approach speed looks constant.
    this.pose = {
      s: a.s * Math.pow(b.s / a.s, e),
      rx: a.rx + (b.rx - a.rx) * e,
      ry: a.ry + (b.ry - a.ry) * e,
      tx: a.tx + (b.tx - a.tx) * e,
      ty: a.ty + (b.ty - a.ty) * e,
    };
    const entering = mode === 'entering';
    const fade = entering ? 1 - smooth(0.42, 0.86, p) : smooth(0.2, 0.75, p);
    // Text and buttons leave first and return last, so the move itself is clean.
    const ui = entering ? 1 - smooth(0, 0.2, p) : smooth(0.72, 1, p);
    this.apply(this.pose, fade, ui);

    if (p < 1) return;
    if (mode === 'entering') {
      void this.bootSequence();
    } else {
      this.mode = 'lab';
      this.parts.enterButton.hidden = false;
      this.parts.skipButton.hidden = true;
      this.parts.core.resize();
      // The pull-back takes a while: leave focus alone if the visitor has moved it.
      if (!document.activeElement || document.activeElement === document.body) {
        this.parts.enterButton.focus({ preventScroll: true });
      }
    }
  }
}
