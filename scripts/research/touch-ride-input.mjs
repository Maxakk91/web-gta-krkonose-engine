// Drive through Chrome's touch input pipeline. Only house() stages the
// journey to the first contact. The full replay uses the street route.
import { appendFileSync, writeFileSync } from 'node:fs';
export async function touchRideInput(page, dir) {
  const session = await page.context().newCDPSession(page);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const tap = (name) => button(name).tap({ timeout: 8000 });
  const labels = {
    KeyW: 'Gas',
    ControlLeft: 'Bunny hop',
    KeyS: 'Brake',
    Space: 'H-brake',
    ArrowLeft: 'Steer left',
    ArrowRight: 'Steer right',
  };
  const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const shot = (name) => page.screenshot({ path: dir + '/' + name + '.jpg' });
  let active = '';
  async function drive(keys, mounted) {
    // There is no separate Shift button on the phone. The gas pedal cycles the bike.
    const names = keys.filter((k) => k !== 'ShiftLeft');
    const next = names.length ? [mounted, ...names].join(',') : '';
    // The tutorial asks the player to tap Gas repeatedly to pedal faster.
    const pedal = mounted && keys.includes('ShiftLeft') && names.includes('KeyW');
    if (active === next && !pedal) return;
    if (active) await touch('touchEnd', []);
    active = '';
    if (!next) return;
    if (!mounted) {
      const from = { x: 110, y: page.viewportSize().height - 94, id: 1 };
      const dx = Number(names.includes('KeyD')) - Number(names.includes('KeyA'));
      const dy = Number(names.includes('KeyS')) - Number(names.includes('KeyW'));
      await touch('touchStart', [from]);
      await touch('touchMove', [{ x: from.x + dx * 50, y: from.y + dy * 50, id: 1 }]);
    } else {
      const targets = await page.evaluate(
        (labels) =>
          labels.map((name, id) => {
            const el = document.querySelector('.touch-controls button[aria-label="' + name + '"]');
            const b = el?.getBoundingClientRect();
            if (!b?.width) return null;
            const x = b.x + b.width / 2,
              y = b.y + b.height / 2;
            if (!el.contains(document.elementFromPoint(x, y))) return null;
            return { x, y, id: id + 1 };
          }),
        names.map((k) => labels[k]),
      );
      if (targets.some((p) => !p)) {
        console.log('Unavailable', next);
        return false;
      }
      await touch('touchStart', targets);
    }
    active = next;
  }
  async function house() {
    await tap('Enter');
    await page.waitForFunction(() => window.__game?.fleet()?.occupiedBike != null, undefined, { timeout: 20000 });
    await tap('Arrows');
    await shot('tutorial');
    await tap('Enter');
    await page.waitForFunction(() => window.__game.missionForProfiling().runtime.world.pedVehicle(1) == null);
    await page.evaluate(() => {
      const r = window.__game.missionForProfiling().runtime;
      r.world.setPedCoordinates(1, ...[459, 460, 461].map((i) => r.globals.getFloat32(i * 4, true)));
    });
    await page.waitForFunction(
      () =>
        window.__game
          .missionForProfiling()
          .runtime.active.some(({ thread }) => thread.name === 'INTRO1' && thread.thisMustBeTheOnlyMissionRunning),
      undefined,
      { timeout: 45000 },
    );
  }
  const captures = new Set();
  const tutorial = dir + '/tutorial.jsonl';
  async function sampleTutorial(s) {
    if (!captures.has('tutorial-start')) {
      writeFileSync(tutorial, '');
      captures.add('tutorial-start');
    }
    appendFileSync(tutorial, JSON.stringify(s) + '\n');
    const name = s.contacts.some((c) => c.startsWith('vehicle ')) ? 'tutorial-traffic' : 'tutorial-' + s.leg;
    if (!captures.has(name)) {
      captures.add(name);
      await shot(name);
    }
  }
  async function capture(s, leg, home) {
    const name =
      s.scene ||
      (!s.control
        ? 'scene-' + Math.floor(s.ip / 2000)
        : s.ip === 7051
          ? 'mount'
          : (home ? 'home-' : 'ride-') + leg);
    if (!captures.has(name)) {
      captures.add(name);
      await shot(name);
    }
  }
  return { drive, house, tap, capture, sampleTutorial };
}
