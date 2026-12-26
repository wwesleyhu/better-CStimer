# Better csTimer — Technical Design Document

| | |
|---|---|
| **Doc ID** | TDD-CT-2026-001 |
| **Owner** | Wesley Hu |
| **Status** | Draft v1.4 (adds touch and a phone layout) |
| **Date** | 2026-12-24 |
| **Ship plan** | Static website, desktop-first, designed for Mac, usable on phones |

---

## 0. Guiding principle

**This is a simple 3x3 timer with stats and a PLL/OLL trainer, built to feel like Better Zetamac: instant, quiet and light.** Smooth here means no lag, not more animation. Every feature has to fit these rules:

1. **While solving, only the time is on screen.**
2. **One puzzle, two modes:** Timer and Trainer, with the same layout and controls.
3. **No backend, no framework, no build step.** Plain HTML, CSS and JS modules, plus one small scramble library.

If a feature can't fit these rules, it's out of scope.

### Compared with Better Zetamac

| | Better Zetamac | This app |
|---|---|---|
| While running | Equation and input, with faint timer and score | Time only |
| Motion | Instant changes, one fade | Same |
| Palette and type | Ivory/slate, one blue, serif for display only | Same, with a darker muted gray in light mode |
| Graphs | Hand-written SVG | Same |
| Size | Under 100 KB | Same |
| Code | Plain JS, no framework | Same |
| Libraries | None | One, for scrambles |
| Stats | Separate screen | Right sidebar, hidden while solving |
| Storage | `localStorage` | IndexedDB, for large csTimer histories |
| Delivery | One HTML file, then website | Website from the start, so no build step |
| `T` key | Switches theme, even mid-game | Switches theme, only when idle |

---

## 1. Goals and non-goals

### Goals
- Keep the csTimer basics: inspection, +2/DNF, comments, and many sessions that can be renamed.
- Cancel a solve with `Shift+R` and stay on the same scramble.
- Retry the last scramble or any past one.
- Show stats, graphs, predictions and time to target in one scrollable panel.
- Drill all 21 PLL and 57 OLL cases, with recognition as a separate option.
- Accept typed times as well as timed ones.
- Import existing csTimer history.
- Light and dark themes.
- Work on a phone, by touch, with the same rules.

### Non-goals (v1)
- Other puzzles or events
- Accounts, cloud sync or online battles
- Smart cubes or Stackmat
- F2L, COLL or ZBLL sets
- Automatic weak-case selection
- Stats combined across sessions

---

## 2. Controls

| Key | When | Result |
|---|---|---|
| `Space` | Idle | Hold to arm, release to start (with inspection on, a tap starts inspection first) |
| Any key except `Shift` | Solving | Stops and saves the time, including plain `R` |
| `Shift+R` | Inspecting, arming or solving | Cancels: nothing is saved, same scramble stays |
| `T` | Idle | Switches light/dark theme |
| `Shift+T` | Idle | Switches Timer ↔ Trainer |
| `Enter` | Idle, Timer mode | Opens the typed-time field; `Enter` again saves |
| `Esc` | A field or menu is open | Closes it |
| `1`–`4` | Recognition | Picks an answer |

**Mouse actions:** delete, retry, +2, DNF, comment, theme, sidebars, sessions and settings.

**Rules**
- `Shift` alone never stops the timer. Otherwise `Shift+R` would stop the solve before `R` registered.
- `T` and `Shift+T` never change the theme or mode while inspecting, arming or solving. During a solve, `T` stops the timer like any other key.
- After a solve, `Shift+R` does nothing. A finished time is removed only with its delete button, which asks for a second click.
- Single-key shortcuts are ignored while a text field has focus.
- `Cmd` shortcuts work normally unless the timer is running.

### Touch

The area around the time acts as one large `Space` bar, except its buttons and the scramble. While timing, so does the whole screen.

| Touch | When | Result |
|---|---|---|
| Hold, then let go | Idle | Arms, then starts (with inspection on, a tap starts inspection first) |
| Touch anywhere | Solving | Stops and saves the time as the finger lands |
| Slide 80 px while holding | Arming | Cancels, like `Shift+R` |
| Tap | Recognition | Shows a question |

- The touch that stops a solve never presses the button that comes back under it.
- A solve can't be cancelled by touch once it's running, because any touch stops it. Delete it instead.
- A tap that closes a menu does nothing else.
- **Preview** and **Type a time** sit under the scramble, since there's no `Enter` key or right sidebar.
- The screen is kept awake while timing. Phones dim after about 30 seconds, which is shorter than many solves.

---

## 3. Timer engine

### 3.1 States

```
idle ──hold Space──▶ arming ──300 ms──▶ ready ──release──▶ running ──any key──▶ idle + solve saved
                        │                                     │
                        └─ released early: back one step      └─ Shift+R: idle, nothing saved
```

With inspection on, a `Space` tap goes from `idle` to `inspecting`. Holding `Space` from there arms the timer as normal.

### 3.2 Accuracy
- Start and stop use the keyboard event's own `event.timeStamp`, not the time the screen updates. Display lag can't change a recorded time.
- The display updates through `requestAnimationFrame`.
- Times are stored as whole milliseconds and shown truncated to hundredths.

### 3.3 Edge cases

| Case | Behavior |
|---|---|
| Key auto-repeat | Ignored (`event.repeat`) |
| `Space` used to stop, then still held | Must be released before it can arm again |
| `Shift+R` pressed while `Space` is held | Releasing `Space` doesn't start the timer |
| Window loses focus while arming | Returns to the previous state |
| Window loses focus while solving | Timer keeps running |

### 3.4 Inspection
- 15 seconds, optional, on or off in settings.
- Alerts at 8 s and 12 s: the count changes color, with an optional beep.
- Starting after 15 s adds +2. Starting after 17 s records a DNF.

### 3.5 Typed times
- Accepts `12.34`, `1234` (read as 12.34), `1:05.32`, `12.34+` for a +2, and `DNF`.
- For a +2, type the time before the penalty.
- A typed time uses the scramble on screen and counts like any other solve.

---

## 4. Scrambles

### 4.1 Library
Use **`min2phase.js` 0.0.4**, copied into the repo under its MIT license.

| Checked on 2026-12-24 (Node) | Result |
|---|---|
| Size | 20 KB minified, 7 KB gzipped |
| Setup | About 140 ms, once |
| Per scramble | Under 1 ms median, 16 ms worst of 200 |
| Correctness | 500 of 500 scrambles reproduced their target state |
| Length | 18–21 moves |

It produces random-state scrambles: pick a random cube state, solve it, and output the moves that reach it. `cubing.js` was the earlier suggestion, but it bundled to about 1.3 MB because it covers many puzzles.

### 4.2 Scramble order
- One scramble is always generated ahead, so the next appears instantly.
- `Shift+R` keeps the current scramble.
- **Retry** loads an old scramble. The one that was waiting comes back afterwards.

### 4.3 Retry rule
- A retried solve is saved with `retry: true` and shows a small "retry" label.
- It's **excluded from averages, PBs, graphs and predictions**, because the scramble is already known.
- The original time stays unless it's deleted.
- A solve cancelled with `Shift+R` isn't a retry. The next attempt counts normally.

### 4.4 Cube model
`cube.js` is a 54-sticker cube where each move is a fixed permutation. It supports face, wide and slice moves plus rotations. It does three jobs:
- draws the scramble preview
- draws the trainer diagrams
- checks that an edited alg solves its case

---

## 5. Trainer

### 5.1 Drill (default)
1. A random case is picked from the ones you selected, never the same one twice in a row when more than one is selected.
2. The setup scramble, diagram and alg appear. Hold your cross color on the bottom to apply the scramble.
3. The timer works exactly as in Timer mode, without inspection.
4. The time is saved to that case.

The alg is shown by default. One click hides it to test recall, and the choice is remembered.

**Setup scrambles:** build the case with a random top-layer turn, solve that state, then output the moves that create it. OLL cases also get a random PLL underneath, so the same OLL looks different each time.

### 5.2 Recognition (separate option)
- Shows the diagram only, with no alg and no arrows.
- Pick the name from four choices with `1`–`4`. Three are random cases from the same set.
- Records the response time and whether it was right.
- These results are kept apart from drill times.

### 5.3 Cases and algs
- `algs.js` holds 78 entries: `{ id, set, name, group, alg }`.
- Any alg can be replaced with your own. The app warns you if the new one doesn't solve the case, allowing for a final top-layer turn.
- Cases can be selected one by one, by group, or by set.

### 5.4 Case stats
For the current case: count, best, mean, last 12 average and recognition accuracy. A sortable list of all cases shows which are slowest.

---

## 6. Stats

Stats are per session. Retries are always excluded.

### 6.1 Averages

| Stat | Rule |
|---|---|
| ao5, ao12 | Drop the best and worst, then average the rest |
| ao50, ao100 | Drop the best and worst 5%, rounded up (3 and 5 solves per side) |
| Session mean | All solves except DNFs |
| DNFs | Count as the worst time; an average is a DNF if there are more than it drops |

Averages are calculated from hundredths and rounded to the nearest hundredth.

### 6.2 Panel contents, top to bottom
1. **Current and best:** single, ao5, ao12, ao50, ao100
2. **Session:** solve count, mean, standard deviation
3. **Target:** progress and time to target (§7)
4. **Trend graph:** singles as dots, with ao12 and ao100 lines
5. **Distribution:** histogram of times
6. **Predictions:** likely range for the next solve and chance of beating your sub-X time
7. **PB history:** date, time and improvement

Graphs are hand-written SVG. The trend graph shows the last 1,000 solves at most.

---

## 7. Predictions and time to target

You set a target ao100 per session, for example 11.00.

### 7.1 Model
Improvement slows with practice, so solve time is modeled against the logarithm of the solve count:

```
time_n = α + β · ln(n)
```

- **Data:** the most recent `max(500, N/2)` counted solves, or all of them if there are fewer. `N` is the number of counted solves in the session.
- **Clean-up:** DNFs are skipped, and so are solves over twice the median, which are usually pops.
- **Fit:** ordinary least squares, giving β and its standard error `se`.

### 7.2 Estimate
Starting from the current ao100:

```
n* = N · exp((target − ao100) / β)
solves left = n* − N
days left   = solves left ÷ (solves per day over the last 14 days)
```

The range repeats this with `β ± 1.28 · se`, an 80% interval.

### 7.3 When it won't give an estimate

| Condition | Message |
|---|---|
| Target already met | "Target reached" |
| Fewer than 200 counted solves | "Not enough data yet" |
| `β + 1.28 · se ≥ 0` | "No clear improvement right now" |
| Solves left is more than 10 × N | "Too far ahead to predict" |
| No solves in 14 days | Shows solves left, without a date |

If only the slow end of the range passes 10 × N, it's shown as "or much longer".

### 7.4 Simulation check
I simulated 600 sessions for each combination of session length and improvement rate, with 1.5 s of random spread:
- The 80% range held the true β in 78–82% of runs.
- With no real improvement, the model still claimed some in 10–12% of runs. That's expected at this setting, so treat one estimate as a guide.
- Slow improvement can be missed: at 1,000 solves with β = −0.5, it was detected 56% of the time.

### 7.5 Next solve
This uses the last 100 counted solves directly, with no model:
- **Likely range:** 10th to 90th percentile
- **Chance of sub-X:** the share of those solves under your chosen time

---

## 8. Layout

### 8.1 Timer mode

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ◧   Main session ▾            [ Timer | Trainer ]              ⚙  ◐   ◨ │ 48
├───────────────┬────────────────────────────────────────┬─────────────────┤
│ SOLVES        │      R2 D B2 U' F2 L2 D' R2 U F2 …      │ STATS           │
│               │                                        │  single   ao5   │
│ 412   11.84   │                                        │  ao12     ao100 │
│ 411   12.40+  │                                        │ TARGET          │
│ 410   13.02   │                12.34                   │  sub-11.00      │ 70%
│ 409   DNF     │                                        │ TREND           │ scrolls
│ 408   11.97   │        ao5 12.10   ao12 12.31          │  ╲_╱╲__         │
│ …             │                                        ├─────────────────┤
│               │     OK   +2   DNF   Retry   Delete     │ SCRAMBLE        │ 30%
│               │                                        │  [cube net]     │ fixed
└───────────────┴────────────────────────────────────────┴─────────────────┘
     240 px                    flexible                        320 px
```

- **Solve row:** hovering shows retry and delete. Clicking opens the scramble, penalty, comment and date.
- **While arming, inspecting or solving:** sidebars, toolbar and scramble are hidden, leaving only the time or inspection count. The layout doesn't move.

### 8.2 Trainer mode
The layout is the same, with these changes:

| Area | Contents |
|---|---|
| Toolbar | `Drill / Recognition` switch replaces the session menu |
| Left sidebar | PLL/OLL tabs and case picker |
| Center | Setup scramble, time, last 5 times for this case |
| Right sidebar, top 50% | Case stats, scrolls |
| Right sidebar, bottom 50% | Cube diagram and alg notation |

The split is 50/50 here because the diagram and alg need more room than a scramble preview.

### 8.3 Window size

| Width | Behavior |
|---|---|
| 1100 px and up | Both sidebars shown |
| 800–1099 px | Left sidebar hidden |
| Under 800 px | Both hidden |

Toolbar buttons bring a hidden sidebar back at any width.

### 8.4 Phones

Up to 640 px wide or 500 px tall. **One thing at a time:** nothing sits beside the timer, and nothing is shrunk to fit.

| Part | On a phone |
|---|---|
| Timer, Trainer, Stats | A bar at the bottom, within reach of a thumb. On its side, the phone keeps them in the toolbar |
| Left sidebar | Covers the timer when opened |
| Right sidebar | Not used in Timer mode, where Stats has its own tab. In the trainer it holds the case's stats |
| Drill | The diagram and alg stay in view, under the timer or beside it when the phone is on its side |
| Theme button | Moves into settings when the phone is upright |
| Notes | Take their own line, so they never cover a button |

On any touch screen, buttons are at least 40 px tall (34 px inside a switch), text fields are 16 px so Safari doesn't zoom in, and nothing depends on hovering.

---

## 9. Visual design

### 9.1 Taken from Claude's design
Based on published third-party write-ups of the design (Appendix A), not an official specification.

- **Warm neutrals:** ivory and slate, never pure white or black.
- **Flat surfaces:** thin borders instead of shadows, and no gradients.
- **One accent color, used sparingly.** Claude's is clay; this app uses the blue from the Zetamac doc.
- **Serif for headings, sans for everything else.**
- **Generous empty space** around the main content, on an 8 px grid.

No Claude logos, names or proprietary fonts are used.

### 9.2 Taken from macOS

| Mac convention | How it's used here |
|---|---|
| Sidebars can be hidden, and are shown by default | Toggle buttons pinned to the toolbar's outer corners |
| Sidebars collapse as the window shrinks | §8.3 |
| Keyboard-first use | Every timing action has a key |
| Content in few levels | No pages; menus are small popovers |
| Familiar controls | Segmented mode switch, 28 px controls, normal arrow cursor on buttons |
| System fonts | San Francisco for UI, New York for headings where the browser supports it |
| System settings | Follows the system theme at first, and respects Reduce Motion |

Apple advises against putting critical items at the bottom of a sidebar. The scramble preview fits there because the scramble itself is always shown at the top of the center area.

### 9.3 Color and type

The palette comes from the Zetamac doc, with one change: light-mode `--muted` is darker. The original `#73726c` has a contrast of 4.15:1 on panels, below the 4.5:1 guideline for small text.

```css
:root {                      /* light */
  --bg:       #faf9f5;
  --surface:  #f0eee6;       /* sidebars, fields */
  --text:     #141413;
  --muted:    #66655f;       /* 5.0:1 on surface */
  --faint:    #b0aea5;       /* decoration only, never needed text */
  --hairline: rgba(20,20,19,.10);
  --accent:   #4f7394;       /* shapes, and text on --bg */
  --accent-2: #3f5d79;       /* accent text on --surface */

  --font-ui:      system-ui, -apple-system, sans-serif;
  --font-display: ui-serif, Georgia, serif;
  --font-mono:    ui-monospace, Menlo, monospace;
  --radius: 10px;
}
[data-theme="dark"] {
  --bg:       #262624;
  --surface:  #30302e;
  --text:     #faf9f5;
  --muted:    #9c9a92;
  --faint:    #5e5d59;
  --hairline: rgba(250,249,245,.10);
  --accent:   #89a8c5;
  --accent-2: #a9c1d8;
}
```

| Element | Style |
|---|---|
| Main time | `clamp(72px, 12vw, 160px)`, UI font, tabular figures |
| Scramble | 20 px, mono |
| Section headings | 15 px, display serif |
| Body and lists | 13 px, UI font |
| Alg notation | 16 px, mono |

### 9.4 Motion
- Everything changes instantly: panels hiding, sidebars, menus, modes, themes and new solves.
- **One fade:** panels return over 120 ms after a solve, so they don't flash in beside your time.
- With Reduce Motion on, that fade is off too.

### 9.5 States and cube colors
- **Arming:** time turns `--muted`. **Ready:** time turns `--accent`. **Solving:** `--text`.
- **New PB:** time stays in `--accent` with a small "PB" label. It doesn't pulse or flash.
- **Cube stickers** use the six standard colors in slightly softened shades. They're the only other colors in the app.
- **OLL diagrams** show only top-color stickers. **PLL diagrams** show side colors and arrows, with arrows hidden in recognition.

---

## 10. Architecture

### 10.1 Files

```
better-cstimer/
├─ index.html
├─ style.css
├─ js/
│  ├─ main.js        # startup, modes, keyboard routing
│  ├─ timer.js       # state machine
│  ├─ scramble.js    # scramble queue, trainer setups
│  ├─ cube.js        # sticker model, alg checker
│  ├─ stats.js       # averages, PBs
│  ├─ forecast.js    # time to target
│  ├─ store.js       # IndexedDB, backup, csTimer import
│  ├─ algs.js        # 78 cases
│  ├─ trainer.js     # drill and recognition
│  └─ draw.js        # SVG graphs, cube net, case diagrams
├─ vendor/min2phase.js
└─ test/
```

- **No build step.** Browsers load the modules directly from the website. For local work, run any static server.
- **No framework.** This replaces the earlier React and Vite suggestion and matches Better Zetamac.
- **One vendored edit:** `min2phase.js` ends with a CommonJS export, so an `export default min2phase` line is added.
- **Hosting:** Vercel or any static host, from the Git repo.

### 10.2 Keeping it fast
- **Time first:** when the timer stops, the solve starts saving and the final time is drawn right away. Stats and graphs follow.
- **Scrambles ahead of time:** the 140 ms library setup runs once at page load, and the next scramble is always ready.
- **Small updates:** a new solve updates only the stats and rows it affects.
- **Short lists:** the solve list draws the newest 200 rows and adds more as you scroll.

### 10.3 Performance targets

| Item | Target |
|---|---|
| Running time | Matches the display's refresh rate |
| Key press to final time on screen | Next frame |
| Total download | Under 100 KB, with the scramble library minified |
| Runtime dependencies | 1, vendored |
| Stats update after a solve | Under 16 ms |
| Opening a 20,000-solve session | Under 300 ms |

---

## 11. Data

### 11.1 Storage
IndexedDB, because it saves one solve at a time and handles large imported histories. Theme and settings use `localStorage`.

```js
session: { id, name, order, targetMs, subXMs }

solve: {
  id, sessionId,
  ms: 12345,            // before any penalty
  penalty: 0,           // 0 | 2000 | -1 (DNF)
  scramble, comment,
  at: 1798180000000,    // epoch ms
  retry: false,
  typed: false
}

attempt: { id, caseId, kind: "drill" | "recognition", ms, correct, at }

customAlg: { caseId, alg }
```

Each solve is saved the moment the timer stops.

### 11.2 Backup
- **Export** downloads everything as one JSON file.
- **Import** merges by `id`, so importing the same file twice changes nothing.
- After every 200 new solves, a quiet note suggests an export.
- The app requests persistent storage from the browser. **Backups still matter:** clearing site data erases everything, and Safari can delete data for sites you haven't used in a while.

### 11.3 csTimer import
The format was checked against csTimer's source on 2026-12-24.

| csTimer field | Maps to |
|---|---|
| `sessionN` | One session's list of solves |
| `solve[0][0]` | Penalty: 0, 2000 or −1 |
| `solve[0][1]` | Time in ms, before penalty |
| `solve[1]`, `solve[2]` | Scramble, comment |
| `solve[3]` | Date, in seconds |
| `properties.sessionData` | JSON text with session names, order and scramble type |

- You choose which sessions to import. Sessions with a non-3x3 scramble type start unchecked.
- A missing scramble type means 3x3.
- Extra phase splits are ignored.
- IDs are built from the session, date, position and time, so a repeated import adds no duplicates.
- csTimer's code is GPL-licensed, so only the file format is used and no code is copied.

---

## 12. Testing

Run with `node --test` on the logic modules.

| Area | What's checked |
|---|---|
| Touch | The same steps as `Space`; a second finger changes nothing; sliding away starts nothing |
| Timer | Plain `R` stops; `Shift` alone doesn't; `Shift+R` saves nothing and keeps the scramble; releasing `Space` after a cancel doesn't start; `T` and `Shift+T` change theme and mode only when idle |
| Inspection | Penalties just before and after 15 s and 17 s |
| Scrambles | 1,000 scrambles applied in `cube.js` match the library's state |
| Retry | Excluded from every stat; the waiting scramble returns afterwards |
| Averages | Hand-checked lists, including DNFs and +2s |
| Algs | Each leaves the first two layers solved; all 21 PLL and 57 OLL cases are distinct |
| Setups | Each scramble plus its alg solves the case |
| Forecast | Recovers a known β; shows the right message for each row in §7.3 |
| Import | A real csTimer export; importing twice adds nothing |

**By hand:** Safari and Chrome on a Mac, speed with a 20,000-solve session, both themes, all three window widths, a real iPhone and Android phone both ways up, and case names compared with a published alg sheet. The tests prove the cases are complete, but not that each has the right name.

---

## 13. Milestones

| # | Deliverable | Done when |
|---|---|---|
| **M1** | Timer, scrambles, `Shift+R`, inspection, saving, sessions, themes | It can replace csTimer for a normal practice session |
| **M2** | Solve list, retry, typed times, backup, csTimer import | Your real history imports with matching counts and bests |
| **M3** | Stats panel, graphs, target and predictions | Averages match csTimer on the same session |
| **M4** | Trainer: drill, then recognition | All 78 cases pass the alg tests |
| **M5** | Polish and deploy | Hand checks in §12 pass on the live site |

---

## 14. Open questions (none blocking)

1. **Hold time to arm:** 300 ms, or longer? *Recommendation: 300 ms, adjustable in settings.*
2. **Offline use:** add a small service worker later so it opens without a connection? *Recommendation: after v1.*
3. **Your algs:** do you have a PLL/OLL list to load as the defaults? *Otherwise, common algs are used and you can edit them.*

---

## Appendix A — References

**Design**
- Claude design tokens (third-party extraction): https://kombai.com/examples/design-systems/claude-kombai
- Claude typography notes (third-party): https://www.webdesignhot.com/design.md/claude-ai/
- Apple, Designing for macOS: https://developer.apple.com/design/human-interface-guidelines/designing-for-macos
- Apple, Sidebars: https://developer.apple.com/design/human-interface-guidelines/sidebars
- Color palette: Better Zetamac TDD (TDD-BZ-2026-001), §9.2

**Technical**
- min2phase.js: https://www.npmjs.com/package/min2phase.js
- csTimer source: https://github.com/cs0x7f/cstimer
