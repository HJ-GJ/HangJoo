/**
 * Demo cardiac signal for the Lab OS.
 *
 * A small pacemaker model plus a synthetic Lead II waveform (sum of Gaussians for
 * P, Q, R, S and T). It exists so the heart model, the ECG strip and the HR readout
 * all follow one clock. It is an illustration, not a physiological simulation and
 * not a recording of anyone — the UI labels it DEMO for that reason.
 */

export interface Beat {
  /** Time of the R peak, in seconds on the signal clock. */
  t: number;
  /** Interval since the previous R peak, in seconds. */
  rr: number;
  /** True when the visitor triggered the beat (drawn with a pacing spike). */
  paced: boolean;
}

const TAU = Math.PI * 2;

/** The strip shows the signal slightly late, so every wave component is known before it is drawn. */
export const DISPLAY_DELAY = 0.12;

const gauss = (x: number, mu: number, sigma: number) => {
  const d = (x - mu) / sigma;
  return Math.exp(-0.5 * d * d);
};

/** Millivolts for one beat, `dt` seconds away from its R peak. */
function complex(dt: number, beat: Beat): number {
  if (dt < -0.34 || dt > 0.62) return 0;
  if (beat.paced) {
    // Ventricular paced beat: narrow stimulus artifact, no P wave, wide QRS, discordant T.
    return (
      0.62 * gauss(dt, -0.055, 0.0017) +
      0.9 * gauss(dt, 0, 0.021) -
      0.4 * gauss(dt, 0.062, 0.026) -
      0.19 * gauss(dt, 0.3, 0.058)
    );
  }
  const rr = Math.min(1.25, Math.max(0.45, beat.rr));
  const qt = 0.25 * Math.sqrt(rr / 0.94);
  return (
    0.13 * gauss(dt, -0.172, 0.023) -
    0.085 * gauss(dt, -0.03, 0.009) +
    1.04 * gauss(dt, 0, 0.0105) -
    0.21 * gauss(dt, 0.031, 0.0115) +
    0.29 * gauss(dt, qt, 0.052) +
    0.05 * gauss(dt, qt - 0.06, 0.07)
  );
}

export class Signal {
  /** Seconds on the signal clock. Stops while frozen. */
  time = 0;
  paused = false;
  /** Heart rate from the mean of the last four R-R intervals. */
  hr = 64;
  /** Beats whose R peak has passed, newest last. */
  readonly beats: Beat[] = [];

  private pending: Beat;
  private readonly baseRR = 60 / 64;
  private seed = 20261201;
  private readonly listeners = new Set<(beat: Beat) => void>();

  constructor() {
    this.pending = { t: 0.55, rr: this.baseRR, paced: false };
  }

  /** Called once per beat, when the R peak passes. Returns an unsubscribe function. */
  onBeat(fn: (beat: Beat) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Deterministic noise in [-1, 1] so every visit draws the same rhythm. */
  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed / 2147483647) * 2 - 1;
  }

  /** Resting interval with a slow respiratory swing and a little jitter. */
  private intrinsicRR(at: number): number {
    return this.baseRR * (1 + 0.04 * Math.sin((TAU * at) / 4.8) + 0.012 * this.rand());
  }

  step(dt: number): void {
    if (this.paused) return;
    this.time += Math.min(Math.max(dt, 0), 0.1);
    while (this.time >= this.pending.t) {
      const beat = this.pending;
      this.beats.push(beat);
      if (this.beats.length > 8) this.beats.shift();
      const recent = this.beats.slice(-4);
      const mean = recent.reduce((sum, b) => sum + b.rr, 0) / recent.length;
      this.hr = Math.round(60 / mean);
      const rr = this.intrinsicRR(beat.t);
      this.pending = { t: beat.t + rr, rr, paced: false };
      this.listeners.forEach((fn) => fn(beat));
    }
  }

  /**
   * Visitor-triggered beat. Ignored inside the refractory window, like a real
   * myocardium that cannot be captured again straight after a beat.
   */
  pace(): boolean {
    if (this.paused) return false;
    const last = this.beats[this.beats.length - 1];
    const t = this.time + 0.09;
    if (last && t - last.t < 0.3) return false;
    this.pending = { t, rr: last ? t - last.t : this.baseRR, paced: true };
    return true;
  }

  /** Lead II in millivolts at signal time `t`. */
  sample(t: number): number {
    let mv = 0.018 * Math.sin(TAU * 0.27 * t) + 0.004 * Math.sin(t * 311.7) * Math.sin(t * 127.1);
    const beats = this.beats;
    for (let i = beats.length - 1; i >= 0 && i >= beats.length - 3; i--) mv += complex(t - beats[i].t, beats[i]);
    mv += complex(t - this.pending.t, this.pending);
    return mv;
  }

  /**
   * Mechanical contraction 0..1 at signal time `t`: quick systole after the R peak
   * is drawn, slower relaxation.
   */
  contraction(t: number): number {
    let c = 0;
    const beats = this.beats;
    for (let i = beats.length - 1; i >= 0 && i >= beats.length - 2; i--) {
      const dt = t - beats[i].t - DISPLAY_DELAY;
      if (dt <= 0) continue;
      const rise = Math.min(1, dt / 0.09);
      const v = dt < 0.09 ? rise * rise * (3 - 2 * rise) : Math.exp(-(dt - 0.09) / 0.17);
      if (v > c) c = v;
    }
    return c;
  }

  /** Seconds since the most recent R peak was drawn, or Infinity before the first beat. */
  sinceBeat(t: number): number {
    const last = this.beats[this.beats.length - 1];
    return last ? t - last.t - DISPLAY_DELAY : Infinity;
  }
}
