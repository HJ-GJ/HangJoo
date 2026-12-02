# HangJoo's Lab — Lab OS v5 (review draft)

**Brief date:** 2026-12-01 · owner brief "HangJoo's Biomedical Lab — Portfolio Redesign"
**State:** first draft on a preview route. **Not approved, not the home, not linked from the site.**
**Preview route:** `/HangJoo/labs/os.html` (`src/pages/labs/os.astro`), marked `noindex`
**Approved home:** `src/pages/index.astro` is unchanged, and every existing output check still passes.

The brief asks for the site to feel like an interactive biomedical engineering lab: a 3D device in a dark lab, a camera move into its screen, a power-on pulse, the line "Biomedical Engineering System Online", and then a portfolio dashboard inside the device. This document is the plan for that (layout concept, section structure, animation, components, implementation) and describes the first working draft that ships with it.

## 0. What the draft touches

| | |
|---|---|
| Added | `src/pages/labs/os.astro`, `src/layouts/LabLayout.astro`, `src/components/lab/LabConsole.astro`, `src/components/lab/SignalGlyph.astro`, `src/styles/lab-os.css`, `src/scripts/lab/{signal,ecg,heart,stage,main}.ts`, `src/data/lab-os.json`, this document |
| Extended | `scripts/verify-output.mjs` and `scripts/visual-qa.mjs` (new Lab OS checks appended; no existing check changed), `package.json` (one font package), `AGENTS.md` (rule 49) |
| Untouched | the home, All Posts, category, About and article pages, `BaseLayout.astro`, every Clean Mint stylesheet, the notebook, all posts and permalinks, the deploy workflow |

What is kept from the existing identity, on purpose:

- the name **HangJoo's Lab**, the **HJ.** mark and the public name **Cho Hyeong Joo**
- the approved headline **새로 배운 것들을 / 차근차근 모아두는 공간** in its two-line treatment with mint on the second line, and the approved lead sentence
- the approved category captions (`직접 만든 것과 개발 기록`, `게임과 도구 사용 기록`, `참고 자료와 링크 모음`), the canonical four category icons from `src/data/category-icons.ts`, and `No.03_04` issue badges through `displayIssue()`
- the mint lineage: `#168574` stays in the palette as the deep tone
- the system Korean text stack of the reading pages, and the `↗` link mark
- the rule that only approved published posts and verified profile facts appear; empty sections show `공개 글 0편`

## 1. Homepage layout concept

**A patient monitor that turns out to be a portfolio.** The page borrows the grammar of a bedside monitor instead of a generic dashboard: a waveform on the left with numeric tiles on the right, each module as a labelled channel row, soft keys along the bottom edge, all inside a device bezel. The visitor first meets the device from outside, in a small 3D lab, wired to a heart model.

Three states of one page:

```text
1. LAB (before power-on)                    2. BOOT (camera has arrived)
┌──────────────────────────────────────┐    ┌──────────────────────────────────────┐
│ HJ. HangJoo's Lab · tagline          │    │ ┌──────────────────────────────────┐ │
│                                      │    │ │                                  │ │
│   RA ·······I······· LA   ┌────────┐ │    │ │ ────────/\──────────/\────────── │ │
│     \   heart    /        │ screen │ │    │ │ Lab OS 5.0  HJ-01 Biosignal …    │ │
│   II \  model   / III     │  off   │ │    │ │ OK  signal acquisition · lead II │ │
│       \        /          └─┬────┬─┘ │    │ │ OK  study log · 10 notes indexed │ │
│        LL   ◯ pad ~~cable~~ │chin│   │    │ │ BIOMEDICAL                       │ │
│ ─ ─ ─ ─ lab floor grid ─ ─ ─ ─ ─ ─   │    │ │ ENGINEERING                      │ │
│ Lead II  64 bpm          [Skip intro]│    │ │ SYSTEM ONLINE              [Skip]│ │
└──────────────────────────────────────┘    │ └──────────────────────────────────┘ │
                                            └──────────────────────────────────────┘
3. DOCKED (the dashboard, desktop)
┌─ bezel ───────────────────────────────────────────────────────────────────────┐
│ HJ. HangJoo's Lab  Lab OS   ● System online            2026.12.01 11:35 [Lab] │ status bar
├───────────────────────────────────────────────────────────────┬───────────────┤
│ Lead II  25 mm/s  10 mm/mV  Demo               [Pace][Freeze] │ HR        bpm │
│ ⊓──────/\─────────/\──────────/\──●                           │            63 │
├───────────────────────────────────────────────────────────────┤ Notes      편 │
│ Cho Hyeong Joo  HangJoo                          RA ··· LA    │            10 │
│ 새로 배운 것들을                                   ♥ model    │ Series     개 │
│ 차근차근 모아두는 공간                               LL        │             3 │
│ lead · about · 전공과 학습 / 경험 / 관심 분야                 │ Last entry    │
│ [소개와 경험 자세히 보기] [GitHub]                             │         11.24 │
├──────────────┬────────────────────────────────────────────────┴───────────────┤
│ ~EMG~        │ PROJECT BME            │ PROJECT ASCEND                        │ one channel row
│ Projects     │ …                      │ …                                     │ per module
├──────────────┴────────────────────────────────────────────────────────────────┤
│ Profile │ Projects │ Study log │ GitHub │ Blog │ Contact                      │ soft keys
└───────────────────────────────────────────────────────────────────────────────┘
```

On phones the numerics become one four-up row under the waveform, the profile and the heart stack, each channel label sits above its content, and the soft keys become a six-item bottom bar. The lab scene switches to a tall composition: heart above, device below.

**Colour: Clean Mint with the lights off.** The dark palette is the existing one turned over, so the two surfaces read as one brand.

| Role | Clean Mint (reading pages) | Lab OS |
|---|---|---|
| Ground | canvas `#F7FAF9` | screen `#081012`, void `#04080A` |
| Text | ink `#202B2A` | ink `#E6F5F0` (the old soft surface) |
| Brand | `#168574` | mint `#5CE6C4`, with `#168574` as the deep tone |
| Secondary | — | cyan `#67D4F5`, teal `#37C2AC`, ice `#C5F5EA` |
| Semantic | — | amber `#F0B45F` for standby, frozen and the Demo tag only |

**Type.** One display family carries the device voice: **Anybody Variable**, used across its width axis — extended caps for the boot line and the nameplate, condensed light numerals for the monitor tiles, a slightly wide cut for module names. All running text, Korean and Latin, stays on the reading pages' system stack. One 57 kB font file, self-hosted through Fontsource (OFL).

**The one bold thing** is the monitor grammar itself, including the six biosignal marks in section 2. Everything around it is quiet: hairlines instead of cards, no gradients as decoration, one entrance animation.

## 2. Section structure

The order follows the brief. Each module carries the mark of a real biosignal, drawn as one characteristic cycle (`SignalGlyph.astro`).

| Anchor | Label | Mark | Content | Source |
|---|---|---|---|---|
| `#profile` | Profile | ECG 심전도 | live Lead II strip, numeric tiles, name, approved headline and lead, About paragraph, 전공과 학습 / 경험 / 관심 분야, links to About and GitHub, interactive heart model | `about-profile.json`, approved home copy, blog collection |
| `#projects` | Projects | EMG 근전도 | PROJECT BME, PROJECT ASCEND, project note, link to the project category with its real count | `about-profile.json` |
| `#study-log` | Study log | EEG 뇌파 | six most recent published posts, series with part counts | `getCollection('blog')`, archived originals excluded |
| `#github` | GitHub | PPG 맥파 | profile `github.com/HJ-GJ`, this site's public repository | `lab-os.json` |
| `#blog` | Blog | RESP 호흡 | four categories with canonical icons, captions and counts; search that forwards `q` to All Posts; All Posts link | collection, `category-icons.ts` |
| `#contact` | Contact | CO₂ 호기 이산화탄소 | GitHub, About, All Posts; further links appear when added to `lab-os.json` | `lab-os.json` |

Numeric tiles: **HR** (the demo signal, labelled as such), **Notes** (published posts), **Series**, **Last entry** (date of the newest post). No visitor figures, no invented metrics.

Around the modules: a status bar (brand, system state, the visitor's local clock, *Lab view*), and a footer with the existing footer line plus the sentence that the ECG and heart rate are a simulation.

## 3. Animation plan

One orchestrated sequence on the first visit of a browser session; after that the page opens docked.

| Time | Step | What moves |
|---|---|---|
| 0.0 – 1.25 s | Establishing shot | The lab is already alive: heart turns and beats, each beat sends a pulse down the lead cable, flashes the pad and the reflection on the dark screen; the device follows the pointer |
| 1.25 – 3.35 s | Camera move | A dolly (CSS `translateZ` under perspective) into the screen, eased in and out, scale interpolated geometrically so the approach speed looks constant; lockup and readout fade first, floor and heart later; *Skip intro* stays visible |
| 3.35 – 6.35 s | Power on | Standby LED amber → mint, a horizontal power line, an ECG trace draws across the screen, five boot log lines (built from real counts), then **BIOMEDICAL / ENGINEERING / SYSTEM ONLINE** typed line by line; the line is announced once to screen readers |
| 6.35 – 7.0 s | Hand-off | The boot overlay lifts; status bar, strip, numerics, profile and soft keys rise 12 px in a short stagger. This is the only entrance animation on the page |

Why the hand-off is seamless: the device's front face is exactly the size of the viewport. When the dolly ends, the 3D bezel and the page's fixed bezel are the same rectangle, so the swap from scene to page is not visible. The dashboard itself is never inside a transformed element, which keeps text sharp and `position: sticky` working.

Other paths:

- **Return visit (same session), a link to `#section`:** docked immediately.
- **Lab view** (status bar): the screen switches off, the camera pulls back in 1.5 s, and the lab stays until *Power on*, a click on the device, or Escape.
- **Skip:** a visible button during the move and during boot; Escape works throughout.
- **Reduced motion:** no intro, no camera move, no boot animation. The strip shows one resting picture and starts frozen; *Resume* is the visitor's choice. Lab view still works, as an instant change.
- **No JavaScript:** the dashboard renders complete; the stage, boot overlay, signal controls and heart are absent.
- **Script failure:** a 5 s fallback in the document head shows the dashboard instead of a dark stage.

Continuous motion after docking is limited to the things that are the subject: the ECG sweep and the heart. Both pause when scrolled out of view, and *Freeze* stops them (it is also the pause control for motion that runs longer than five seconds). There are no scroll-triggered reveals.

Interaction (motion that answers the visitor):

- pointer: the lab scene turns up to ±5.5° / ±3.4° and the glass reflection slides
- heart: drag to rotate, hover to pick an imaging slice, click or Space to pace a beat; arrow keys rotate
- **Pace:** the next beat arrives early, drawn as a paced beat (stimulus spike, no P wave, wide QRS, discordant T); the heart rate readout rises because it is computed from the actual R-R intervals; a second stimulus inside 300 ms is ignored, as in a refractory myocardium

## 4. UI component plan

| Component | Role | Notes |
|---|---|---|
| Bezel | Fixed frame that keeps the page "inside the device" | `pointer-events: none`; thickness 12 px, 6 px on phones, grows with safe-area insets |
| Status bar | Brand, state, clock, Lab view | sticky under the bezel; date hides on phones |
| Wave strip | Lead II sweep at 25 mm/s and 10 mm/mV on ECG paper | grid is drawn to scale (1 mm and 5 mm), with a 1 mV calibration pulse; pen dot; Pace and Freeze |
| Numerics | Four monitor tiles | label top-left, unit top-right, value right-aligned; three are links |
| Profile | Who and what, in owner-approved words | `dl` rows for background facts read from `about-profile.json` |
| Core | Heart model in Einthoven's triangle (RA, LA, LL; leads I, II, III) | canvas, keyboard operable, `role="img"` with a label; a dot runs down lead II with each beat |
| Channel row | One module: mark, name, signal, one line, body | label column is sticky on desktop |
| Signal glyph | ECG, EMG, EEG, PPG, RESP, CO₂ | inline SVG, `aria-hidden` |
| Log list / Series list | Recent posts and series | date, `No.` badge, title, series part; series show one tick per chapter |
| Project bay | One project | badge, title, description from the profile data |
| Category list + search | Blog entry points | canonical icons; GET form to `writing.html?q=` |
| Links | GitHub and Contact rows | grows from `lab-os.json` |
| Soft keys | Section navigation | fixed bottom bar; follows the section in view (`aria-current="location"`) |
| Key / Button / Demo tag | Controls and the simulation label | amber is reserved for standby, frozen and Demo |
| Stage | Device (face, sides, top, chin with port, keys, nameplate, knob and LED, neck, base), floor, pad, cable, heart | CSS 3D, sized from the viewport |
| Boot | Trace, log, title, Skip | fixed overlay inside the bezel |

Copy for system controls is English (Lab view, Pace, Freeze, Power on, Skip intro), matching the existing English navigation labels; content stays Korean.

## 5. Implementation approach

**Stack.** Astro static output, as today. No framework, no 3D library, no CDN. The device is CSS 3D (a handful of positioned faces under one perspective), the heart and the ECG are canvas 2D, and the logic compiles to about 22 kB of JavaScript.

**Why not WebGL / three.js for the first draft.** It would add roughly 150 kB gzipped for one object, the interface on the screen would have to be re-created as a texture or cross-faded, and the page would depend on GPU support. With CSS 3D the screen *is* the page, text stays text, and the scene costs a few layers. If a later version needs lit materials or a real anatomical mesh, the stage is isolated in `stage.ts` and can be swapped without touching the dashboard.

**Signal (`signal.ts`).** A small pacemaker model: a resting interval near 64 bpm with a slow respiratory swing and slight jitter from a seeded generator, so every visit draws the same rhythm. The Lead II waveform is a sum of Gaussians for P, Q, R, S and T. One clock drives the strip, both heart views, the readouts and the lab effects. It is an illustration, not a physiological simulation, and the interface says so in three places.

**ECG (`ecg.ts`).** Sweep drawing like a monitor: only the new piece of trace is drawn each frame, with an erase gap ahead of the pen, so the cost does not depend on the strip width. The strip is 24 mm of paper tall; millimetres are derived from the strip height so the labels 25 mm/s and 10 mm/mV are true against the grid.

**Heart (`heart.ts`).** Taubin's implicit heart surface, sampled once with marching squares into 26 horizontal contours plus six meridians — the look of a volume rebuilt from imaging slices. Per frame the points are deformed by the beat (contraction, long-axis shortening, a small base-to-apex twist), rotated and perspective-projected. A depolarisation front passes from the top to the apex around each R wave.

**Stage (`stage.ts`).** The establishing shot is described in screen terms (where the device and heart sit, how large) and converted to rig coordinates with a small projection solver, so the composition holds from 360 px phones to wide desktops. Landscape and portrait have separate shots.

**Data.** `LabConsole.astro` reads the blog collection exactly as the home does (`archiveOnly` excluded, same sort) and `about-profile.json`. Module labels, the boot title, the device name and extra contact links live in `src/data/lab-os.json`.

**Weight (measured on this build).**

| | raw | gzip |
|---|---|---|
| `labs/os.html` | 22.3 kB | 5.8 kB |
| stylesheet | 29.3 kB | 7.7 kB |
| script | 21.6 kB | 8.2 kB |
| display font (Latin) | 56.9 kB | — |

No third-party requests. The page does not load the 81 kB Clean Mint stylesheet. `verify-output.mjs` now fails the build if the script or stylesheet passes 48 kB, if a second external script appears, or if an asset is loaded from another origin.

**Accessibility.** Skip link, landmarks, visible focus, `inert` on the dashboard while the lab is in front, focus moved to *Power on* in Lab view and to the main region after docking, a live region for the boot line, keyboard control of the heart, reduced motion and no-JS paths as above. Safe-area insets are respected by the bezel.

**Checks.**

- `npm run build && npm run check:output` — passes; the new block asserts structure, approved copy, real counts and permalinks, canonical icons, the Demo labelling, no contact details or visitor figures, no placeholders or emoji, the weight budget, and that the home is still the notebook home.
- `node scripts/visual-qa.mjs` — 157 checks pass, 0 fail, 48 screenshots. Lab OS is covered at 1440, 1180, 1024, 820, 768, 412 and 360 px (docked layout, fit of status bar and soft keys, real numbers, no horizontal overflow), plus the lab scene, the first-visit intro through to docking, and pacing.

Not verified: real devices. Everything above ran in headless Chromium. Galaxy Fold, iPad and iOS Safari need the owner's eyes, as with earlier versions; Safari's handling of large 3D layers is the main thing to watch.

## 6. Promotion plan (needs owner approval at each step)

1. **This draft.** Review the preview route. Merging it would publish `/HangJoo/labs/os.html` (the deploy workflow syncs `labs/`), unlinked and `noindex`; the home does not change.
2. **Make it the home.** `index.astro` renders `LabConsole` in `LabLayout`; the Clean Mint home moves or retires. The home assertions in `verify-output.mjs` and `visual-qa.mjs` are rewritten deliberately in the same change, and `noindex` is removed. The deploy step that greps for `Study Notes` still holds, because the Blog module carries that label.
3. **Reading pages.** They stay light and readable. Proposed link-up: a slim system strip back to the console, the status bar brand as the way home, and optionally a dark reading theme as a separate, tested change.
4. **Content.** Project pages when project posts are published, repository data fetched at build time for the GitHub module, further contact links.

## 7. Decisions for the owner

1. **The HJ notebook.** It is not on the Lab OS page. Options: keep it at the top of Study Notes or All Posts, give it a place in the Study log module, or keep the Clean Mint home reachable as its own page. Nothing is removed until this is decided.
2. **Intro length.** About 6.4 s once per session, skippable throughout. It can be shortened, or started only on *Power on*.
3. **Portrait device.** On tall screens the unit is a tall slab because its face must match the viewport. An alternative is a landscape device that the camera rotates into.
4. **Signal marks.** ECG for Profile is the obvious one; the other five pairings are a proposal.
5. **Contact.** Only GitHub is public today. An email or other links appear when added to `lab-os.json`.
6. **Display font.** Anybody was chosen against Saira, Jura, Chakra Petch, Bai Jamjuree, Sora, Michroma and IBM Plex Sans, for its width range. Saira is the calmer alternative.

## 8. Review gates

- [x] `npm run build && npm run check:output`
- [x] `node scripts/visual-qa.mjs` at 1440 / 1180 / 1024 / 820 / 768 / 412 / 360
- [x] Existing home, archive, category, About and article checks unchanged and passing
- [x] No unpublished post, private repository name, email address or invented figure on the page
- [ ] Owner review of the live preview on desktop
- [ ] Owner review on Galaxy Fold, iPad and phone
- [ ] Decisions in section 7
- [ ] Separate approval before the home is replaced, and before any merge to `main`
