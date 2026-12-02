# Sunset Ridge Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/liuyue449-spec/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/liuyue449-spec/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down arcade racer for the [make.fun best racing game bounty](https://make.fun/c/best-racing-game-20261202-2000): 3 laps around Sunset Ridge, a hand-built loop with a hairpin, an S-bend and a fast sweeper, against three rivals — Mara, Juno and Kip — who rubber-band just enough to keep the field close to the flag.

## Play

Open `game/index.html` in desktop Chrome (or `node serve.ts` — any static server works, no network needed, no build step).

- **↑ / W** accelerate · **↓ / S** brake & reverse · **← →** steer
- **SPACE** handbrake drift · **R** restart · **P** pause · **M** mute
- Click or press **Enter** to start from any menu.

The race opens with three start lights, then three laps: lap counter, live position, speed in km/h, race timer, best lap and a minimap all stay off the road. Grass eats speed, the kerbs mark the corners, and crossing the checkered line on lap 3 ends your race with a results table.

## How it is built

Plain static files under `game/` — no library, no assets, no network requests. The engine hum, skid and beeps are synthesised with WebAudio; the track is a Catmull-Rom spline sampled once, and every car locates itself on it for lap counting, AI racing lines and corner braking.

| File | Job |
| --- | --- |
| `game/src/main.js` | Game loop, race states, camera, particles, screenshot poses |
| `game/src/track.js` | Track spline, sampling, lap/checkpoint geometry |
| `game/src/car.js` | Car physics, collisions, AI driver |
| `game/src/render.js` | Canvas drawing: track layer, cars, HUD, minimap, screens |
| `game/src/input.js` | Keyboard and mouse |
| `game/src/audio.js` | Synthesised engine, skid and beeps |

`main.ts` hands the entry in: it copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with the vendored make.fun library.

## Screenshots

`1-start.jpg` title over the whole track · `2-play.jpg` mid-race, lap 2 · `3-end.jpg` results table. All three are real renders of the game's own code in a browser.

## License

MIT — see [LICENSE](LICENSE).
