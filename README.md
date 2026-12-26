# Better csTimer

A quiet 3x3 timer with stats and a PLL/OLL trainer. Plain HTML, CSS and JS modules: no backend, framework or build step. The design is in [better-cstimer-tdd.md](better-cstimer-tdd.md).

## Run

```
npm start   # http://localhost:8000
npm test    # logic tests, Node 20 or later
```

Any static server works. Opening `index.html` from disk doesn't, because browsers block modules there. To deploy, point Vercel or any static host at the repo root with no build command.

## Keys

| Key | Does |
|---|---|
| Hold Space, release | Start. Any key stops |
| S | Open or close full-page stats |
| Enter | Type a time |
| T, Shift+T | Theme, timer or trainer |
| Esc | Close an open menu or field, otherwise go back to the timer |

None of these act while the timer runs: every key stops it.

## Touch

Works on phones and tablets. Hold the area around the time, then let go to start. Touch anywhere to stop. To back out of a start, slide your finger away before letting go. Preview and Type a time are under the scramble.

The screen stays awake while timing.

## Recognition

After an answer the right choice turns green with a tick, and a wrong pick turns red with a cross. The next case follows after half a second, or 1.4 seconds after a miss so there's time to read it. Keys are ignored during that pause, and it isn't counted in your response time.

## Targets and predictions

These go beyond the design document. An empty target follows the next sub-X barrier below your average: 18 gives sub-15, 12 gives sub-10. Type a time to set your own.

- **Next solve** is the median of your last 100, with the range that holds the middle 80%.
- **Next PB** treats your last 100 as log-normal and assumes your form stays as it is. It needs 100 solves.

Both were tested on 27,779 WCA solves by 22 people, each predicted only from earlier ones. The range held 79% of solves. From solve 200 on, it expected 132 PBs and 124 came.

## Code

| File | Job |
|---|---|
| `js/main.js` | Startup, modes, keyboard routing, app state |
| `js/timer.js` | Timer state machine and shortcut rules, no DOM |
| `js/scramble.js` | Scramble queue and trainer setups |
| `js/cube.js` | Sticker model and alg checker |
| `js/stats.js` | Averages, PBs, reading and formatting times |
| `js/forecast.js` | Milestone targets, time to target, next solve and next PB |
| `js/store.js` | IndexedDB, backups, csTimer import |
| `js/algs.js` | The 78 cases |
| `js/trainer.js` | Drill and recognition |
| `js/draw.js` | SVG graphs, cube net, case diagrams |
| `js/views.js` | Solve list and stats panel |
| `js/menus.js` | Sessions, settings, solve details, import |
| `js/ui.js` | DOM helpers, popover, notes |

`serve.js` is only for local work.

The deployed site counts visits with Vercel Web Analytics, which uses no cookies and has to be enabled in the Vercel dashboard. Locally its script is a harmless 404.

## Vendored code

`vendor/min2phase.js` is [min2phase.js](https://www.npmjs.com/package/min2phase.js) 0.0.4 by Chen Shuang, used under its MIT license (`vendor/LICENSE-min2phase.txt`). It was minified with `terser --compress --mangle`, then given a license comment and an `export default min2phase` line.

csTimer is GPL-licensed. Only its export format is used here; no code is copied.

## Test data

`test/fixtures/cstimer-export.txt` was downloaded from cstimer.net and holds made-up times. The tests compare this app's averages with the ones csTimer showed for it.
