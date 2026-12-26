# Apex Hour

A single-player 3D racing game for desktop browsers. The offline build includes its engine, meshes, textures, interface and sound synthesis. It makes no network requests during play.

## Play

Open `dist/Apex-Hour.html` in a current desktop browser with WebGL 2 and hardware acceleration. For the source checkout, build the file first with the commands below. A local server is optional. Use the same browser and file location to keep local records. File storage can behave differently across browsers and private browsing sessions.

- Drag to orbit the car. Choose a paint finish or switch cars with the arrows. **Inspect** offers presets, zoom and PNG export. Select **Both cars** to see the cars at the same scale.
- Choose **McDowell GP** (3.22 km, clockwise) or **McDowell Sprint** (2.22 km, counterclockwise). Both are original, fictional Arizona layouts.
- Start an eight-car race over 1, 3 or 5 laps, or select **Time trial** for continuous solo laps. The default is a three-lap race in Sport with an automatic gearbox.
- **Sport** helps you steer while you manage braking. **Pro** leaves both controls to you. **Guided** also brakes for corners. You still control the accelerator. Pro uses a forward-only track coordinate system with heading limits, like the other modes.
- A green guide means you are below the suggested speed, amber means you are close and red means brake. Slipstream reduces drag. Leaving the circuit or recovering invalidates the current lap, but you can still finish a race.
- The starting run up to the timing line counts toward race time. Clean lap times run from line to line. A personal best and ghost are stored locally for each car, course and assist level. Ghost playback is available in time trial.
- Pause for instant replay or select replay after finishing. The recorder keeps up to 90 seconds. Switch the camera, seek or save a frame. Replay is silent.

| Action | Keyboard / mouse | Standard gamepad |
| --- | --- | --- |
| Start | Enter | A / Cross |
| Accelerate and brake | W / S or up / down | Right / left trigger |
| Steer | A / D or left / right | Left stick |
| Shift down / up in sequential mode | Q / E | Left / right bumper |
| Cycle race cameras | C | Y / Triangle |
| Look back | Hold B | Hold right stick button |
| Recover | R | X / Square |
| Pause / resume | Esc or P | Start |
| Sound / full screen | M / F | Garage buttons |
| Inspect or replay photo | G or Save photo | — |
| Hide inspection controls | H | — |

In the garage, use D-pad left/right to change cars, X/Square for session and Y/Triangle for circuit. Standard gamepad mapping depends on the browser and OS. Touch controls are also included. Use **Settings → Graphics → Performance** to disable dynamic shadows and floor reflections and lower the render resolution.

## Build and verify

Use Node.js 22 or newer. Run these from the repository root.

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run smoke
```

The last command uses Chromium. Set `CHROMIUM_PATH` to use an existing executable. Browser testing runs the built file offline with software WebGL and a controlled frame clock. It checks responsive controls, vehicle selection, paint, menus, camera input, acceleration, pause, replay, recovery and return to garage. The Node suite checks meshes, timing, steering, contacts, gear limits, ghosts, replays and adversarial race cases. Neither suite measures performance on a particular graphics card.

## Vehicles and scope

These are original procedural models based on published specifications and photographic reference. No manufacturer CAD, telemetry, game meshes, recordings or third-party texture packs are bundled. Dimensions below are targets. Body contours, engine behaviour, aero surfaces, cockpit hardware, sponsor typography and liveries are approximations. The names and marks belong to their respective owners. This private prototype has no manufacturer affiliation or commercial branding clearance.

| Vehicle | Reference dimensions used | Source |
| --- | --- | --- |
| Porsche 911 GT3 Cup (992, model year 2021) | 4.585 m length, 2.459 m wheelbase, 1.920 / 1.902 m front and rear body widths | [Porsche technical data](https://newsroom.porsche.com/dam/jcr:584909f3-fb23-4181-b134-ab56d3ba3153/PI20201212e_TechSpecs_Porsche%20911%20GT3%20Cup.pdf) |
| Aston Martin AMR24 (2024) | 3.600 m wheelbase, 2.000 m overall width. The model length of about 5.60 m is estimated. | [Aston Martin team technical overview](https://www.astonmartinf1.com/en-GB/AMR24) |

The physics runs at 120 Hz independently of drawing. Grip, simplified downforce, gearing, shift cuts, drag, braking, elevation and surface penalties feed a track-relative handling model. Rivals use the same integrator with a predictive braking controller. Contacts use simplified envelopes and the car cannot reverse or spin through 180°. This is an arcade racer. It has no vehicle damage, online multiplayer or certified lap-time simulation.

## Code map

- `src/aston.js` and `src/porsche.js` generate full and reduced-detail geometry in metres, with independently animated wheels. `src/track.js` generates a closed arc-length spline and trackside scenery.
- `src/sim.mjs` owns vehicle dynamics, timing, AI and ghost samples. `src/replay.mjs` interpolates bounded race recordings.
- `src/view.mjs`, `src/light.mjs` and `src/studio.mjs` handle batching, cameras, reflections and lighting. `src/audio.mjs` synthesizes motor, drivetrain, tyre and wind effects through Web Audio.
- `src/game.mjs` handles input, session state and persistence. `src/hud.mjs`, `src/shell.html` and `src/style.css` provide the UI.
- `build.cjs` bundles with esbuild and inlines the Three.js and font licenses. Three.js is MIT-licensed. Manrope and Barlow Condensed are distributed under the SIL Open Font License.
