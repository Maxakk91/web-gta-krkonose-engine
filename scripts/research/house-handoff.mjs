// Follow a completed opening ride through the Johnson house and on to Ryder.
// Walking and dismounting use the same touch surface as the ride.
import { appendFileSync, writeFileSync } from 'node:fs';

export async function followToRyder(page, phone, dir) {
  const trace = dir + '/house.jsonl';
  writeFileSync(trace, '');
  const shot = (name) => page.screenshot({ path: dir + '/house-' + name + '.jpg' });
  let answered = false;
  async function sample(phase) {
    const s = await page.evaluate(() => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        state = g.state();
      const get = (i) => r.globals.getInt32(i * 4, true),
        coord = (i) => r.globals.getFloat32(i * 4, true);
      const marker = r.game.radar.traces[r.game.radar.index(get(439))];
      return {
        time: g.gameTimeMs(),
        p: r.world.pedPosition(1),
        yaw: state.camera.yaw,
        cameraDistance: g.render().followDistance,
        playerAlpha: g.render().nativeCharacter?.alpha,
        vehicle: r.world.pedVehicle(1),
        area: state.lighting.area,
        transition: state.entryExits.state,
        control: m.playerControl,
        loading: state.entryExits.loading,
        grounded: state.player.grounded,
        fade: state.fadeAlpha,
        tutorial: get(65),
        stage: get(448),
        passes: r.game.stats.get(147),
        health: g.sim.player.health,
        contact: [coord(465), coord(466), coord(467)],
        visible: !!marker && marker.sprite === get(443),
        mission: r.active.find(({ thread }) => thread.thisMustBeTheOnlyMissionRunning)?.thread.name,
        help: r.game.help.message,
        abandoned: m.gaveUp,
        skipped: [...m.skipped.values()],
        faults: state.subsystemFaults,
      };
    });
    appendFileSync(trace, JSON.stringify({ phase, ...s }) + '\n');
    return s;
  }
  async function until(phase, done, target, timeout = 35000) {
    const deadline = Date.now() + timeout;
    let last = -Infinity;
    try {
      while (Date.now() < deadline) {
        const s = await sample(phase);
        if (s.time - last > 2000) {
          console.log(
            phase,
            s.time,
            s.p.x.toFixed(2),
            s.p.y.toFixed(2),
            s.p.z.toFixed(2),
            s.area,
            s.transition,
            s.control,
            s.tutorial,
            s.visible,
            s.mission,
            s.help,
          );
          last = s.time;
        }
        if (done(s)) return s;
        if (s.faults?.length || s.abandoned?.length || s.health <= 0) throw Error('Failed during ' + phase);
        if (
          !answered &&
          s.help === 'ANSWER' &&
          (await page.getByRole('button', { name: 'Action', exact: true }).isVisible())
        ) {
          await phone.drive([], false);
          await shot('call');
          await phone.tap('Action');
          answered = true;
        }
        let keys = [];
        if (target && s.control && !s.loading && s.fade === 0 && !s.vehicle) {
          const [x, y] = target(s),
            dx = x - s.p.x,
            dz = s.p.y - y;
          const angle = Math.atan2(
            dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw),
            -dx * Math.sin(s.yaw) - dz * Math.cos(s.yaw),
          );
          if (Math.hypot(dx, dz) > 0.18)
            keys = [
              ['KeyW'],
              ['KeyW', 'KeyD'],
              ['KeyD'],
              ['KeyS', 'KeyD'],
              ['KeyS'],
              ['KeyS', 'KeyA'],
              ['KeyA'],
              ['KeyW', 'KeyA'],
            ][(Math.round(angle / (Math.PI / 4)) + 8) % 8];
        }
        await phone.drive(keys, false);
        await page.waitForTimeout(85);
      }
      throw Error('Timeout during ' + phase);
    } finally {
      await phone.drive([], false);
      await shot(phase);
    }
  }
  const walk = (phase, x, y, r = 0.85) =>
    until(
      phase,
      (s) => Math.hypot(s.p.x - x, s.p.y - y) < r,
      () => [x, y],
    );
  const settled = (area) => (s) => s.area === area && !s.loading && s.grounded && s.fade === 0 && s.control;
  await phone.drive([], false);
  const before = await sample('passed');
  if (before.vehicle > 0) {
    await phone.tap('Enter');
    await until('dismount', (s) => !(s.vehicle > 0) && s.grounded);
  }
  await walk('sidewalk', 2495.3, -1684);
  await until(
    'porch',
    (s) => s.transition !== 0 || s.area === 3,
    () => [2495.33, -1690.75],
  );
  await until('inside', (s) => settled(3)(s) && s.tutorial >= 2, undefined, 75000);
  await until(
    'clear-door',
    (s) => s.transition === 0,
    () => [2497.5, -1694.5],
  );
  await until(
    'leave',
    (s) => s.transition !== 0 || s.area === 0,
    () => [2496.05, -1692.73],
  );
  await until('outside', (s) => settled(0)(s) && s.visible, undefined, 75000);
  // Walk clear of the car parked in front of the Johnson house.
  await walk('street', 2495, -1675);
  const rider = await sample('ryder');
  console.log('Contact', rider.contact);
  await walk('corner', 2472, -1666);
  // Pass the end of the chain link fence, then walk between the fence
  // and the two raised blocks in the front yard.
  await walk('approach', 2461, -1666);
  await walk('yard', 2463, -1676);
  await walk('path', 2463, -1684);
  const after = await until(
    'contact',
    (s) => s.mission === 'INTRO2',
    (s) => s.contact,
    75000,
  );
  if (
    after.passes !== before.passes ||
    after.stage !== before.stage ||
    after.abandoned.length ||
    after.faults.length
  )
    throw Error('Bad mission handoff');
  console.log('RYDER', after);
}
