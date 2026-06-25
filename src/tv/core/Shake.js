// Trauma-shake — Pixi has no camera, so offset the world container each ticker frame.
// Squared falloff, capped at 40px (design space), self-zeros at trauma 0. (§5.2)
import { TRAUMA_DECAY, SHAKE_MAX_OFFSET } from "../juice.config.js";

let trauma = 0, baseX = 0, baseY = 0;

export const Shake = {
  add(amount) { trauma = Math.min(trauma + amount, 1); },
  bindBase(x, y) { baseX = x; baseY = y; },
  update(dt, world) {
    if (trauma > 0) {
      trauma = Math.max(trauma - TRAUMA_DECAY * dt, 0);
      const s = trauma * trauma;
      world.x = baseX + (Math.random() * 2 - 1) * SHAKE_MAX_OFFSET * s * world.scale.x;
      world.y = baseY + (Math.random() * 2 - 1) * SHAKE_MAX_OFFSET * s * world.scale.x;
    } else {
      world.x = baseX; world.y = baseY;
    }
  },
};
