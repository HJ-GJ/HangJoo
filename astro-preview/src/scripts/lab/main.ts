/**
 * Lab OS wiring: one signal clock drives the ECG strip, both heart views, the HR
 * readouts and the lab stage. Everything here is progressive enhancement — the
 * dashboard markup is complete without it.
 */
import { Signal } from './signal';
import { EcgSweep } from './ecg';
import { HeartView } from './heart';
import { Stage } from './stage';

declare global {
  interface Window {
    __labReady?: boolean;
  }
}

const root = document.documentElement;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

function start(): void {
  const stageEl = byId('lab-stage');
  const rig = byId('lab-rig');
  const boot = byId('lab-boot');
  const os = byId('lab-os');
  const ecgCanvas = byId<HTMLCanvasElement>('lab-ecg');
  const heartCanvas = byId<HTMLCanvasElement>('lab-heart');
  const coreCanvas = byId<HTMLCanvasElement>('lab-core');
  const enterButton = byId<HTMLButtonElement>('lab-enter');
  const skipButton = byId<HTMLButtonElement>('lab-skip');
  const bootSkip = byId<HTMLButtonElement>('lab-boot-skip');
  const live = byId('lab-live');
  if (!stageEl || !rig || !boot || !os || !ecgCanvas || !heartCanvas || !coreCanvas || !enterButton || !skipButton || !bootSkip || !live) return;

  const still = root.classList.contains('lab-still');
  const signal = new Signal();
  const ecg = new EcgSweep(ecgCanvas, signal, byId('lab-pen'));
  const heart = new HeartView(heartCanvas, signal);
  const core = new HeartView(coreCanvas, signal);
  heart.still = still;
  core.still = still;

  const hr = byId('lab-hr');
  const stageHr = byId('lab-stage-hr');
  const led = byId('lab-led');
  const freeze = byId<HTMLButtonElement>('lab-freeze');
  const pace = byId<HTMLButtonElement>('lab-pace');
  const main = byId('main-content');

  const stage = new Stage({
    root,
    stage: stageEl,
    rig,
    boot,
    os,
    enterButton,
    skipButton,
    bootSkip,
    live,
    bootTitle: boot.dataset.title ?? '',
    signal,
    core,
    still,
    onDock: () => {
      ecg.resize();
      ecg.reset();
      heart.resize();
      // Move focus only when it has nowhere to stay: nothing focused, or a
      // control on the stage or boot overlay that is disappearing.
      const active = document.activeElement;
      if (!active || active === document.body || stageEl.contains(active) || boot.contains(active)) {
        main?.focus({ preventScroll: true });
      }
    },
  });

  // In the lab the dashboard is hidden and inert, so the skip link powers on first.
  document.querySelector('a.lab-skip')?.addEventListener('click', (event) => {
    if (stage.mode === 'docked') return;
    event.preventDefault();
    stage.dock(false);
    main?.focus({ preventScroll: true });
  });

  signal.onBeat(() => {
    const text = String(signal.hr);
    if (hr) hr.textContent = text;
    if (stageHr) stageHr.textContent = text;
    if (led && stage.mode === 'docked') {
      led.classList.remove('is-beat');
      void led.offsetWidth;
      led.classList.add('is-beat');
    }
  });

  const setFrozen = (frozen: boolean) => {
    signal.paused = frozen;
    if (!freeze) return;
    freeze.textContent = frozen ? 'Resume' : 'Freeze';
    freeze.classList.toggle('is-on', frozen);
  };
  freeze?.addEventListener('click', () => setFrozen(!signal.paused));
  pace?.addEventListener('click', () => {
    if (signal.paused) setFrozen(false);
    signal.pace();
  });
  byId('lab-exit')?.addEventListener('click', () => void stage.exit());

  // Clock in the status bar: the visitor's own local time.
  const clock = byId('lab-clock');
  const clockDate = byId('lab-date');
  const clockTime = byId('lab-time');
  if (clock && clockDate && clockTime) {
    const two = (n: number) => String(n).padStart(2, '0');
    const tick = () => {
      const now = new Date();
      clockDate.textContent = `${now.getFullYear()}.${two(now.getMonth() + 1)}.${two(now.getDate())}`;
      clockTime.textContent = `${two(now.getHours())}:${two(now.getMinutes())}`;
      clock.setAttribute('datetime', now.toISOString());
    };
    tick();
    window.setInterval(tick, 15000);
  }

  // Soft keys follow the section in view: the last one whose top has passed the
  // upper part of the screen, or the final section once the page ends.
  const keys = [...document.querySelectorAll<HTMLAnchorElement>('.softkeys a')];
  const sections = [...document.querySelectorAll<HTMLElement>('main > section[id]')];
  if (keys.length && sections.length) {
    let queued = false;
    const mark = () => {
      queued = false;
      const line = window.innerHeight * 0.3;
      let current = sections[0].id;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= line) current = section.id;
      }
      const doc = document.documentElement;
      if (window.innerHeight + window.scrollY >= doc.scrollHeight - 4) current = sections[sections.length - 1].id;
      for (const key of keys) {
        if (key.dataset.key === current) key.setAttribute('aria-current', 'location');
        else key.removeAttribute('aria-current');
      }
    };
    const request = () => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(mark);
    };
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    mark();
  }

  // Only draw what is on screen.
  let heartVisible = true;
  let stripVisible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => { heartVisible = entries[entries.length - 1].isIntersecting; }).observe(heartCanvas);
    new IntersectionObserver((entries) => { stripVisible = entries[entries.length - 1].isIntersecting; }).observe(ecgCanvas);
  }

  if (still) {
    // Reduced motion: one resting picture, frozen. Resume is the visitor's choice.
    ecg.renderStatic();
    setFrozen(true);
  }

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    signal.step(dt);
    const mode = stage.mode;
    if (mode === 'docked') {
      if (stripVisible) ecg.frame();
      if (heartVisible) heart.draw(dt);
    } else if (mode !== 'boot') {
      core.draw(dt);
    }
    stage.tick(now, dt);
    window.requestAnimationFrame(frame);
  };

  if (root.classList.contains('lab-intro')) stage.showLab(true);
  else stage.dock(false);

  window.__labReady = true;
  window.requestAnimationFrame(frame);
}

start();
