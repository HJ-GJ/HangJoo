/**
 * Biosignal core: a heart drawn as a stack of contour slices, the way a volume is
 * rebuilt from imaging sections, inside Einthoven's triangle (RA, LA, LL).
 *
 * The surface is an implicit function sampled once with marching squares. Each
 * frame the points are deformed by the beat (contraction, shortening and a small
 * base-to-apex twist), rotated, and projected with a simple perspective divide.
 * Plain canvas 2D, no library.
 */
import type { Signal } from './signal';

interface LineSet {
  /** x, y, z per endpoint; two endpoints per segment. Model z points up. */
  pts: Float32Array;
  /** Slice height, or NaN for a meridian. */
  z: number;
  slice: boolean;
}

const SLICES = 26;
const Z_MIN = -0.96;
const Z_MAX = 1.2;
const Z_CENTER = 0.12;
const CAMERA = 4.4;
/** Lean the long axis so the apex points down and to the viewer's right, as in the chest. */
const ROLL = 0.24;
const AUTO_SPIN = 0.2;

/** Taubin's heart surface; negative inside. */
const heartF = (x: number, y: number, z: number) => {
  const a = x * x + 2.25 * y * y + z * z - 1;
  return a * a * a - x * x * z * z * z - 0.1125 * y * y * z * z * z;
};

/** Edge pairs per marching-squares case. Edges: 0 bottom, 1 right, 2 top, 3 left. */
const CASES: number[][] = [
  [], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2],
  [2, 3], [0, 2], [0, 1, 2, 3], [1, 2], [3, 1], [0, 1], [0, 3], [],
];

/** Zero contour of `fn` over a grid, as flat [u1, v1, u2, v2, ...] segments. */
function contour(
  fn: (u: number, v: number) => number,
  u0: number, u1: number, nu: number,
  v0: number, v1: number, nv: number,
): number[] {
  const du = (u1 - u0) / nu;
  const dv = (v1 - v0) / nv;
  const stride = nu + 1;
  const grid = new Float32Array(stride * (nv + 1));
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) grid[j * stride + i] = fn(u0 + i * du, v0 + j * dv);
  }
  // The function is steep (sixth degree), so refine each crossing by bisection
  // instead of trusting linear interpolation between corners.
  const cross = (ua: number, va: number, ub: number, vb: number): [number, number] => {
    const inside = fn(ua, va) < 0;
    for (let k = 0; k < 7; k++) {
      const um = (ua + ub) / 2;
      const vm = (va + vb) / 2;
      if (fn(um, vm) < 0 === inside) {
        ua = um;
        va = vm;
      } else {
        ub = um;
        vb = vm;
      }
    }
    return [(ua + ub) / 2, (va + vb) / 2];
  };
  const out: number[] = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = grid[j * stride + i];
      const b = grid[j * stride + i + 1];
      const c = grid[(j + 1) * stride + i + 1];
      const d = grid[(j + 1) * stride + i];
      const index = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
      if (index === 0 || index === 15) continue;
      const ua = u0 + i * du;
      const ub = ua + du;
      const va = v0 + j * dv;
      const vb = va + dv;
      const edge = (e: number): [number, number] =>
        e === 0 ? cross(ua, va, ub, va)
        : e === 1 ? cross(ub, va, ub, vb)
        : e === 2 ? cross(ua, vb, ub, vb)
        : cross(ua, va, ua, vb);
      const pairs = CASES[index];
      for (let k = 0; k < pairs.length; k += 2) {
        const p = edge(pairs[k]);
        const q = edge(pairs[k + 1]);
        out.push(p[0], p[1], q[0], q[1]);
      }
    }
  }
  return out;
}

let model: LineSet[] | null = null;

function buildModel(): LineSet[] {
  const sets: LineSet[] = [];
  for (let k = 0; k < SLICES; k++) {
    const z = Z_MIN + ((Z_MAX - Z_MIN) * k) / (SLICES - 1);
    const seg = contour((x, y) => heartF(x, y, z), -1.3, 1.3, 60, -0.8, 0.8, 38);
    const pts = new Float32Array((seg.length / 4) * 6);
    for (let i = 0, o = 0; i < seg.length; i += 4) {
      pts[o++] = seg[i]; pts[o++] = seg[i + 1]; pts[o++] = z;
      pts[o++] = seg[i + 2]; pts[o++] = seg[i + 3]; pts[o++] = z;
    }
    sets.push({ pts, z, slice: true });
  }
  for (let m = 0; m < 6; m++) {
    const theta = (Math.PI * m) / 6;
    const cs = Math.cos(theta);
    const sn = Math.sin(theta);
    const seg = contour((r, z) => heartF(r * cs, r * sn, z), -1.3, 1.3, 56, -1.08, 1.34, 56);
    const pts = new Float32Array((seg.length / 4) * 6);
    for (let i = 0, o = 0; i < seg.length; i += 4) {
      pts[o++] = seg[i] * cs; pts[o++] = seg[i] * sn; pts[o++] = seg[i + 1];
      pts[o++] = seg[i + 2] * cs; pts[o++] = seg[i + 2] * sn; pts[o++] = seg[i + 3];
    }
    sets.push({ pts, z: NaN, slice: false });
  }
  return sets;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface HeartOptions {
  /** Draw electrode and lead labels (off for very small canvases). */
  labels?: boolean;
  /** Called after the visitor successfully paces a beat. */
  onPace?: () => void;
}

export class HeartView {
  yaw = -0.55;
  pitch = 0.16;
  /** Frozen pose and no spin: used for reduced motion. */
  still = false;

  private readonly ctx: CanvasRenderingContext2D;
  private readonly sets: LineSet[];
  /** Projected x, y and depth per endpoint, one buffer per line set. */
  private readonly screens: Float32Array[];
  private readonly sliceY = new Float32Array(SLICES);
  private size = 0;
  private dpr = 1;
  private spin = AUTO_SPIN;
  private dragging = false;
  private moved = 0;
  private lastX = 0;
  private lastY = 0;
  private hover = -1;
  private ripples: { x: number; y: number; t: number }[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly signal: Signal,
    private readonly opts: HeartOptions = {},
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.sets = model ?? (model = buildModel());
    this.screens = this.sets.map((set) => new Float32Array(set.pts.length));
    this.bind();
    if ('ResizeObserver' in window) new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  /** Match the backing store to the size the canvas has on screen right now. */
  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const side = Math.min(rect.width, rect.height);
    if (side < 8) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(clamp(side, 140, 900) * dpr);
    if (px === this.size) return;
    this.size = px;
    this.dpr = dpr;
    this.canvas.width = px;
    this.canvas.height = px;
  }

  private toCanvas(event: PointerEvent): [number, number] {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    return [(event.offsetX / w) * this.size, (event.offsetY / h) * this.size];
  }

  private pace(x: number, y: number): void {
    if (!this.signal.pace()) return;
    this.ripples.push({ x, y, t: performance.now() });
    this.opts.onPace?.();
  }

  private bind(): void {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      this.moved = 0;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      try { canvas.setPointerCapture(event.pointerId); } catch { /* synthetic events have no capture */ }
    });
    canvas.addEventListener('pointermove', (event) => {
      if (this.dragging) {
        const dx = event.clientX - this.lastX;
        const dy = event.clientY - this.lastY;
        this.lastX = event.clientX;
        this.lastY = event.clientY;
        this.moved += Math.abs(dx) + Math.abs(dy);
        this.yaw += dx * 0.011;
        this.pitch = clamp(this.pitch + dy * 0.006, -0.7, 0.7);
        this.spin = clamp(dx * 0.4, -4, 4);
        return;
      }
      const [x, y] = this.toCanvas(event);
      let best = -1;
      let distance = this.size * 0.03;
      if (Math.abs(x - this.size / 2) < this.size * 0.34) {
        for (let k = 0; k < SLICES; k++) {
          const d = Math.abs(this.sliceY[k] - y);
          if (d < distance) { distance = d; best = k; }
        }
      }
      this.hover = best;
    });
    const release = (event: PointerEvent) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (event.type === 'pointerup' && this.moved < 6) {
        const [x, y] = this.toCanvas(event);
        this.pace(x, y);
      }
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { this.hover = -1; });
    canvas.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') this.yaw -= 0.22;
      else if (event.key === 'ArrowRight') this.yaw += 0.22;
      else if (event.key === 'ArrowUp') this.pitch = clamp(this.pitch - 0.12, -0.7, 0.7);
      else if (event.key === 'ArrowDown') this.pitch = clamp(this.pitch + 0.12, -0.7, 0.7);
      else if (event.key === ' ' || event.key === 'Enter') this.pace(this.size / 2, this.size / 2);
      else return;
      event.preventDefault();
    });
  }

  /** Render one frame. `dt` is real seconds since the previous frame. */
  draw(dt: number): void {
    const size = this.size;
    if (!size) return;
    const { ctx, dpr, signal, sets, screens } = this;
    const t = signal.time;
    const beat = signal.contraction(t);
    const since = signal.sinceBeat(t);

    if (!this.dragging && !this.still && !signal.paused) {
      this.spin += (AUTO_SPIN - this.spin) * Math.min(1, dt * 1.4);
      this.yaw += this.spin * dt;
    }

    const cx = size / 2;
    const cy = size * 0.5;
    const R = size * 0.245;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.95);
    glow.addColorStop(0, `rgba(92,230,196,${(0.12 + 0.11 * beat).toFixed(3)})`);
    glow.addColorStop(0.55, `rgba(55,194,172,${(0.04 + 0.04 * beat).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(55,194,172,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    this.drawTriangle(cx, cy, R, since);

    const cyaw = Math.cos(this.yaw);
    const syaw = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cr = Math.cos(ROLL);
    const sr = Math.sin(ROLL);

    // Depolarisation front: atria first (top), apex last. Runs from just before
    // the R peak is drawn to shortly after it.
    const u = (since + 0.07) / 0.15;
    const frontZ = 1.15 - u * 2.35;
    const frontOn = u > -0.2 && u < 1.3;

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let pass = 0; pass < 2; pass++) {
      // pass 0: far side of every line set, pass 1: near side.
      for (let s = 0; s < sets.length; s++) {
        const set = sets[s];
        const pts = set.pts;
        const screen = screens[s];
        const n = pts.length;
        if (pass === 0) {
          for (let i = 0; i < n; i += 3) {
            const x = pts[i];
            const y = pts[i + 1];
            const z = pts[i + 2] - Z_CENTER;
            const lower = z < 0.55 ? Math.min(1, (0.55 - z) / 1.2) : 0;
            const scale = 1 - beat * (0.035 + 0.085 * lower);
            const twist = beat * 0.2 * (lower - 0.35);
            const x1 = (x - y * twist) * scale;
            const y1 = (y + x * twist) * scale;
            const z1 = z * (1 - 0.04 * beat);
            const xr = x1 * cyaw - y1 * syaw;
            const depth0 = x1 * syaw + y1 * cyaw;
            const up = z1 * cp - depth0 * sp;
            const depth = z1 * sp + depth0 * cp;
            const X = xr * cr - up * sr;
            const Y = xr * sr + up * cr;
            const k = CAMERA / (CAMERA - depth);
            screen[i] = cx + X * R * k;
            screen[i + 1] = cy - Y * R * k;
            screen[i + 2] = depth;
          }
          if (set.slice) {
            const z = set.z - Z_CENTER;
            this.sliceY[s] = cy - (z * cp * cr) * R;
          }
        }

        const near = pass === 1;
        let lit = 0;
        if (set.slice && frontOn) {
          const d = (set.z - frontZ) / 0.3;
          lit = Math.exp(-d * d);
        }
        const hovered = set.slice && s === this.hover;

        ctx.beginPath();
        for (let i = 0; i < n; i += 6) {
          const far = screen[i + 2] + screen[i + 5] < 0;
          if (far === near) continue;
          ctx.moveTo(screen[i], screen[i + 1]);
          ctx.lineTo(screen[i + 3], screen[i + 4]);
        }
        if (hovered) {
          ctx.strokeStyle = near ? 'rgba(103,212,245,0.95)' : 'rgba(103,212,245,0.45)';
          ctx.lineWidth = 1.8 * dpr;
        } else if (near) {
          const alpha = (set.slice ? 0.52 : 0.34) + 0.22 * beat;
          ctx.strokeStyle = `rgba(92,230,196,${alpha.toFixed(3)})`;
          ctx.lineWidth = (set.slice ? 1.15 : 0.9) * dpr;
        } else {
          ctx.strokeStyle = `rgba(92,230,196,${(set.slice ? 0.14 : 0.08).toFixed(3)})`;
          ctx.lineWidth = 0.9 * dpr;
        }
        ctx.stroke();
        if (lit > 0.04 && !hovered) {
          ctx.strokeStyle = `rgba(222,255,246,${(lit * (near ? 0.85 : 0.3)).toFixed(3)})`;
          ctx.lineWidth = (near ? 2 : 1.2) * dpr;
          ctx.stroke();
        }
      }
    }

    if (this.hover >= 0 && this.opts.labels !== false) {
      ctx.font = `500 ${Math.round(11 * dpr)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillStyle = 'rgba(103,212,245,0.95)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Slice ${this.hover + 1} / ${SLICES}`, size - 6 * dpr, this.sliceY[this.hover]);
    }

    if (this.ripples.length) {
      const now = performance.now();
      this.ripples = this.ripples.filter((r) => now - r.t < 650);
      for (const r of this.ripples) {
        const p = (now - r.t) / 650;
        ctx.beginPath();
        ctx.arc(r.x, r.y, R * (0.08 + 0.75 * p), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(222,255,246,${(0.6 * (1 - p)).toFixed(3)})`;
        ctx.lineWidth = 1.4 * dpr;
        ctx.stroke();
      }
    }
  }

  /** Einthoven's triangle: electrodes RA, LA and LL with leads I, II and III. */
  private drawTriangle(cx: number, cy: number, R: number, since: number): void {
    const { ctx, dpr } = this;
    const ra: [number, number] = [cx - R * 1.5, cy - R * 1.2];
    const la: [number, number] = [cx + R * 1.5, cy - R * 1.2];
    const ll: [number, number] = [cx + R * 0.12, cy + R * 1.62];
    const line = (a: [number, number], b: [number, number], alpha: number, dash: number[]) => {
      ctx.beginPath();
      ctx.setLineDash(dash.map((d) => d * dpr));
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = `rgba(166,189,182,${alpha})`;
      ctx.lineWidth = dpr;
      ctx.stroke();
    };
    line(ra, la, 0.2, [2, 5]);
    line(la, ll, 0.2, [2, 5]);
    line(ra, ll, 0.42, []);
    ctx.setLineDash([]);

    // The monitor shows lead II (RA to LL): send a dot down it with each beat.
    const p = since / 0.24;
    if (p >= 0 && p <= 1) {
      const x = ra[0] + (ll[0] - ra[0]) * p;
      const y = ra[1] + (ll[1] - ra[1]) * p;
      ctx.beginPath();
      ctx.arc(x, y, 2.6 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(222,255,246,${(1 - p * 0.5).toFixed(3)})`;
      ctx.shadowColor = '#5CE6C4';
      ctx.shadowBlur = 10 * dpr;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    for (const point of [ra, la, ll]) {
      ctx.beginPath();
      ctx.arc(point[0], point[1], 3.4 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#081012';
      ctx.fill();
      ctx.strokeStyle = 'rgba(92,230,196,0.85)';
      ctx.lineWidth = 1.3 * dpr;
      ctx.stroke();
    }

    if (this.opts.labels === false) return;
    ctx.font = `600 ${Math.round(11 * dpr)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(166,189,182,0.9)';
    ctx.textAlign = 'right';
    ctx.fillText('RA', ra[0] - 9 * dpr, ra[1]);
    ctx.textAlign = 'left';
    ctx.fillText('LA', la[0] + 9 * dpr, la[1]);
    ctx.fillText('LL', ll[0] + 9 * dpr, ll[1] + 2 * dpr);
    ctx.font = `500 ${Math.round(10 * dpr)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.fillStyle = 'rgba(111,134,128,0.95)';
    ctx.textAlign = 'center';
    ctx.fillText('I', cx, ra[1] - 9 * dpr);
    ctx.fillText('III', (la[0] + ll[0]) / 2 + 13 * dpr, (la[1] + ll[1]) / 2);
    ctx.fillStyle = 'rgba(92,230,196,0.95)';
    ctx.fillText('II', (ra[0] + ll[0]) / 2 - 12 * dpr, (ra[1] + ll[1]) / 2);
  }
}
