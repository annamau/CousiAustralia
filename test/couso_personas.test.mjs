// Integrity checks for the P10 Couso character system (pure data — no browser/Pixi).
// Locks the 9-persona roster: unique ids/sprites/names, valid colors, and that every
// persona's `spawn` key has a matching recipe in PlayerCharacter.SPAWN_RECIPES (a typo'd
// spawn key would silently fall back to the generic pop — this catches it).
import { CHARACTERS, characterById, characterColor } from "../src/shared/characters.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log("  ✗ FAIL:", m); } };

// The spawn-recipe keys PlayerCharacter.SPAWN_RECIPES implements (keep in sync).
const RECIPE_KEYS = new Set([
  "toddle_dash", "sofa_slide", "door_kick", "shuffle_yawn", "dreidel_hop",
  "rise_fist", "sword_charge", "moto_crash", "neon_drop",
]);

ok(CHARACTERS.length === 9, `expected 9 personas, got ${CHARACTERS.length}`);

const ids = new Set(), sprites = new Set(), names = new Set();
for (const c of CHARACTERS) {
  ok(typeof c.id === "string" && c.id.startsWith("couso_"), `bad id: ${c.id}`);
  ok(!ids.has(c.id), `duplicate id: ${c.id}`); ids.add(c.id);
  ok(typeof c.name === "string" && c.name.length > 0, `bad name on ${c.id}`);
  ok(!names.has(c.name), `duplicate name: ${c.name}`); names.add(c.name);
  ok(typeof c.sprite === "string" && c.sprite.length > 0, `bad sprite on ${c.id}`);
  ok(!sprites.has(c.sprite), `duplicate sprite: ${c.sprite}`); sprites.add(c.sprite);
  ok(/^#[0-9a-fA-F]{6}$/.test(c.color), `bad color on ${c.id}: ${c.color}`);
  ok(c.tint === "#ffffff", `tint must be #ffffff (true art color) on ${c.id}`);
  ok(RECIPE_KEYS.has(c.spawn), `spawn key '${c.spawn}' on ${c.id} has NO recipe`);
  ok(typeof c.sound === "string" && c.sound.startsWith("couso_spawn_"), `bad sound cue on ${c.id}`);
  ok(typeof c.oneliner === "string" && c.oneliner.length > 10, `bad oneliner on ${c.id}`);
  ok(typeof c.ability === "string" && c.ability.length > 0, `bad ability on ${c.id}`);
  ok(typeof c.game === "string", `bad game cameo on ${c.id}`);
}
// every recipe key is actually used by some persona (no orphan recipes / typos)
for (const k of RECIPE_KEYS) ok(CHARACTERS.some((c) => c.spawn === k), `recipe '${k}' unused by any persona`);

// helpers still work after the roster rewrite
ok(characterById("couso_accidentado")?.name === "El Accidentado", "characterById broken");
ok(characterById("nope") === null, "characterById should return null for unknown");
ok(characterColor("couso_comunista") === "#d44a3a", "characterColor should return persona color");
ok(characterColor("nope") === "#888888", "characterColor fallback broken");

console.log(`\n=== COUSO PERSONAS: ${pass} PASS, ${fail} FAIL ===`);
process.exit(fail ? 1 : 0);
