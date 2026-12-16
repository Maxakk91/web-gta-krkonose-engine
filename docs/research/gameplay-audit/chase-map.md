# Finding a companion or a shop from the pause map

December 16 · [Chase distance checks](traffic-rechecks.md) · [Earlier shop navigation checks](navigation.md)

## Separation during the first chase

The script can deliberately hold a rider outside a 130-unit box. The camera, mission and radar continued to work during a staged separation in INTRO1. The phone showed the warning about staying with Sweet and a blue marker at the bottom of the radar. Opening the full map made it hard to tell which street to take. On a 667 × 375 touch viewport, a 213 m gap occupied only 12 pixels on the 339-pixel map. The character marker was about 1.7 pixels across.

[The PC menu](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/MenuManager.cpp#L188-L206) starts at maximum zoom and [centres on the player](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L1283-L1303). [The browser map](../../../src/ui/frontendMapView.ts) now opens on the surrounding streets, with the player's position clamped near map edges. Zooming out can still show the whole city. Home restores the opening view. Choosing a preset fits the player and the destination in the same view. The square viewport, fitting both endpoints and a minimum six-pixel width for a friendly square are web adaptations.

[The map and radar](../../../src/ui/NativeMap.ts) use the same drawing routine for elevation arrows, squares and borders. An [isolated phone test](../../../tests/browser/touch-radar-mode.spec.ts) checks the rendered marker at 213 m, its size and the hide switch. The [letterbox test](../../../tests/browser/map-waypoint-letterbox.spec.ts) places a waypoint at the player both at opening zoom and with the whole city in view.

[The campaign replay](chase-map.json) measured the blue pixels directly. At a horizontal separation of 214.1 m the marker centre was 81.08 CSS pixels to the left of the player position, within a pixel of its calculated point. The mission clock read 61,716 ms at both samples, 750 ms apart on the browser clock. The companion moved again after the rider returned, crossing ten metres beyond the hold point by 75,233 ms. A second run after the rotation fix put the marker 79.1 pixels to the left for a 209 m gap. The clock stayed at 62,416 ms. The companion passed the ten-metre mark by 75,983 ms. Traffic varies between replays.

## Black screen when opening the map after loading

In a new phone profile, restoring slot 4 with $5,678 and tapping the small radar immediately produced a black screenshot in both development and production preview. The map buttons passed visibility and click checks. The combined opacity of the map and its ancestors was zero. The radar fades with the world, and the full map inside that radar paused the fade clock.

[The full panel](../../../src/ui/NativeMap.ts) now sits alongside the radar. The [fade test](../../../tests/browser/touch-fade.spec.ts) opens the map at full black, checks its effective opacity and taps Close. The radar still fades. The [fresh-load probe](../../../scripts/research/first-load.mjs) checks the saved balance on the HUD, records map controls and captures a screenshot before measuring opacity on the Close button.

The campaign omits the development aircraft selector and equipment shortcuts. These remain in the local sandbox at `/?direct-play`. The [campaign layout test](../../../tests/browser/new-game.spec.ts) measures text controls and checks what receives a tap after rotating the phone. The three controls grew from 33 to 44 CSS pixels high. On a 320 × 480 screen the old landscape rule left a 30-pixel map. The new portrait layout puts controls above the map.

Rotation exposed a second failure. The orientation change handler paused play and closed the map after the browser had laid it out. The map now holds the simulation while open. When the player closes it upright, the rotation prompt can appear before play resumes. Opening the map from pause still returns to pause with focus on Map.

All three controls received centre hit tests inside the panel, without vertical overflow. The table gives the side of the visible square in CSS pixels.

| Touch viewport | Map width |
| --- | ---: |
| 667 × 375 | 339 |
| 568 × 320 | 278 |
| 390 × 844 | 358 |
| 320 × 480 | 273.625 |
| 844 × 390 | 354 |

The fresh-load probe compared a local development server and a production preview under `/web-gta/` in separate Chrome profiles. The title actions, slot rows, map buttons and their bounds matched. Both loaded slot 4 with the expected balance and no page errors. These are desktop Chrome runs with touch emulation. They do not cover physical devices or the live deployment.

## Wrong street distances from inside

The [reference player position](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World_Helper.cpp#L102-L108) accounts for the [return path through interiors](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/EntryExitManager.cpp#L294-L298). The browser used the coordinates of the room itself to place the player on the city map and calculate waypoint distances. The following [door replays](../../../tests/browser/native-entry-exit.spec.ts) selected the Grove Street preset from just inside each doorway.

| Location | Old distance to Grove Street | New distance | Distance to a waypoint at the centre of the opening map, before → after |
| --- | ---: | ---: | ---: |
| House | 6 m | 4 m | 3,016 → 0 m |
| Barber | 2,667 m | 437 m | 412 → 0 m |
| Pizza shop | 2,631 m | 408 m | 395 → 0 m |

[Door history](../../../src/world/nativeEntryExits.ts) now supplies the translation from the room to the street. The player, linked objectives and characters and objects in the current room can have distinct positions on the city map and indoor radar. [Tests](../../../tests/native-entry-exits.test.ts) cover saved links to shared rooms and the return path through a second room. The separate restart query still uses the last entered door. Untagged coordinates without a door association may still be ambiguous.

The first pizza test directly placed the capsule in the step and produced a terrain warning before and after the map change. Three fresh tests started on the pavement and walked into the pizza entrance with keyboard input. All three reached the interior without that warning. This is a staged test of entering the shops and using the map. The full Ryder mission was not replayed here.

## Reproduce

Run the final command with a development server on port 5398. The chase stages arrival at the house, skips the movies and then stages separation and return with the player on the bike. The original mission controls the companions.

```sh
npx vitest run tests/{frontend-map-view,native-entry-exits,native-radar,mission-radar}.test.ts
npx playwright test tests/browser/{touch-fade,map-waypoint-letterbox,map-pauses-script,touch-phone,touch-radar-mode,overlay-keyboard,new-game,map-flight-riding,touch-weapon-icon,touch-menu,touch-pad-fit}.spec.ts --workers=1 --retries=0
npx playwright test tests/browser/native-entry-exit.spec.ts -g 'pause map puts' --workers=1 --retries=0
node scripts/research/keyboard-ride.mjs 5398 lag-campaign --touch --compact --stage-hold --check-map
```
