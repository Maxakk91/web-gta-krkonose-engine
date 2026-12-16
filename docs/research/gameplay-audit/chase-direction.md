# Which rider is ahead?

[Audit index](README.md) · December 16, 2026

## Reading the chase warning

At 73.90 seconds in the [last steering replay](bike-cornering.md#following-the-group-on-a-small-screen), the separation was 81.9 m. The first report had the direction backwards. Projecting the offset onto the player's bicycle heading puts Sweet **80.5 m behind** the player. The player had overtaken him. During a different ride home, Ryder was 95.4 m ahead at the widest separation.

The mission at bytes 473921 and 474179 checks a box with 60-unit horizontal half extents. Both directions trigger the same warning. Touch players now see which way to look when the companion is clearly ahead or behind. [The cue](../../../src/ui/nativeRadar.ts) uses the bike heading even when the camera looks back. It keeps the script text when the companion is mostly to one side or the player has returned inside the horizontal limits. Desktop text and the [held-rider instruction](companion-recovery.md) stay in place.

A waypoint over a moving companion erased every blue pixel in both [map tests](../../../tests/browser/chase-map.spec.ts). The radar now keeps 256 blue pixels and the pause map keeps 400 at their test canvas resolutions. The change in drawing order applies to marked bicycles. The full map only changes its opening zoom for a held rider.

On the 667 × 375 touch replay, the [driver](../../../scripts/research/keyboard-ride.mjs) rode to the first straight and staged the player 82 m on either side of Sweet. Both cues appeared while the mission still had INTRO2G at the front of its queue. In the final run at 217.6 m separation the map opened with the marker 82.5 CSS pixels to the left. The game clock stayed at 61,716 ms until the map closed. Sweet resumed after the player returned. The final trace had 656 observations, zero skipped commands and no recorded faults or abandoned threads. Staging the separation tests recovery. The difficulty of an unaided ride remains open.

```sh
node scripts/research/keyboard-ride.mjs 5395 direction --touch --compact --stage-overtake --check-map
```

## Removing repeated work

[PC message processing](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Messages.cpp#L556-L565) submits the current brief to history every frame. The browser now checks for duplicates before copying caller data and shares immutable empty number slots. Repeating INTRO2G and processing the queue for 900 ticks at 60 Hz previously made 1,800 array copies for one history entry. The same loop made zero after the change. The warning still expired just after 6,000 ms from the last refresh. [Tests](../../../tests/scm-messages.test.ts) also check that caller changes cannot alter saved numbers.

The earlier [driver profile](boarding.md#work-per-frame) counted only lookups inside fleet getters. Stunt jumps, the radio, city audio and the radar still searched arrays outside those getters. A temporary counter in the [ride profile](../../../scripts/research/ride-profile.mjs) counted calls to Array.find on nonempty car lists matching the fleet size and first member, with a predicate reading occupancy. Both runs used a single browser at phone size and reached the first street on the BMX.

| Interval | Frames each run | Array searches before | Array searches after |
| --- | ---: | ---: | ---: |
| Starting alley | 271 | 1,355 | 0 |
| First ride | 602 | 3,011 | 0 |

The [seat tracker](../../../src/simulation/VehiclePool.ts) invalidates on boarding, exit and removal. Radio ownership follows the driver. Passengers share the vehicle's motion for radar and environmental audio. These checks measured avoided searches and copies. Both profiles ran at about 30 frames per second with the limiter on.

## Hearing the street from a bike or passenger seat

[FindPlayerVehicle](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World_Helper.cpp#L21-L33) includes passengers. The [radar](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L1614-L1643) widens its range with speed. At 22 m/s in the [passenger test](../../../tests/browser/script-player-passenger.spec.ts), the radar had stayed at 180 and the ambient audio input reported zero velocity. With the shared body sample the range reached 219.9 and the velocity was 0.439 native units per step. City audio now also receives motion from bicycles and boats.

The [PC ambient sound calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEWeatherAudioEntity.cpp#L142-L187) and [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) agree on six metres for the volume falloff. The mobile divisions follow −6.0 at 0x100170120 and 0x100170304. The old divisor was 0.6. Both loops also used the same channel. The browser uses the mobile pair at 0x10016f29c and 0x10016f308, half a loop apart. Positive X goes to the right in Web Audio. Each side can respond again after the wall leaves the probe.

The [physics adapter](../../../src/audio/native/worldVehicleAudio.ts) converts native north and height to Rapier's south and vertical axes. In the [street test](../../../tests/native-city-noise.test.ts), a ray south at height 23 finds the wall at Y = −1151, ignores a closer sensor and misses the wall at height 26. The audio checks use the shipped loop from bank 59. They measure channel placement, playback rate and gain. Moving obstacles remain outside this fixed-scenery test and the browser probe.
