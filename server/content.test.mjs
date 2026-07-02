// server/content.test.mjs
// Run: node server/content.test.mjs

import assert from "node:assert/strict";
import { loadContent, resolveTokens } from "./content.js";

loadContent();

assert.equal(
  resolveTokens("Que {TRABAJO_SOÑADO} fuera real"),
  "Que montar un chiringuito en la playa fuera real",
  "draft [?] markers are stripped from token values",
);

{
  const resolved = resolveTokens("Nunca me perdonare haber {{BLANK}} con {APODO}");
  assert.ok(resolved.includes("{{BLANK}}"), "double-brace runtime blanks remain intact");
  assert.ok(!resolved.includes("[?]"), "single-token draft marker is not displayed");
}

assert.equal(
  resolveTokens("{TOKEN_QUE_NO_EXISTE}"),
  "{TOKEN_QUE_NO_EXISTE}",
  "unknown single-brace tokens remain visible for content gaps",
);

console.log("content tests passed");
