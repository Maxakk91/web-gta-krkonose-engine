# Krkonose integration handoff
The upstream game remains the default. The custom modules are not wired into boot and have not been compiled or run.
## Inputs
Place the existing vrchlabi-world.json in public/play/krkonose/world.json locally (verify redistribution permissions before committing geographic data). It contains roads, buildings, areas, spawn, heading and a sampled terrain grid. Elevations and axis conventions need verification against landmarks; LAZ data is not integrated.
## Verification
Run npm ci (if lockfile exists), npm run build, npm test and npm run test:browser. Record baseline failures before changing upstream.
## Integration
Inspect src/main.ts boot and GameRenderer/simulation initialization. Add explicit custom-world mode, keeping upstream default unchanged. Disable native map streaming, original mission initialization and original location-specific population/radar systems in custom mode. Preserve native character/vehicle assets and physics. Use krkonoseScene with the existing Rapier world and renderer scene, load the geographic JSON, verify terrain coverage at spawn, and attach road ribbons from krkonoseRoads. Check winding, surface normals, elevation datum, collision filters and road material response. Avoid rebuilding colliders every frame; stream only when crossing a threshold. Do not remove supporting ground while the player is on it.
## Acceptance
Browser loads without uncaught errors; player spawns on terrain, walks, enters a car, drives and exits, collides with buildings, and remains supported across streaming boundaries. Verify original mode still works. Test desktop and touch. No claims of playable completion until these checks pass.
