#!/usr/bin/env node
// Structural tests for link-id.js. Run: node garden/agents/link-id.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { parseLinkId } = createRequire(import.meta.url)("./link-id.js");

// The id shape the app writes (same vector as the app's own test).
const good = "mg1.0123456789abcdef.UT0Mp1cNI8s7L-9MlFQa1w.OvRo3TFb2Rw";
assert.deepEqual(parseLinkId(good), { version: "mg1", shareId: "0123456789abcdef" });

for (const bad of [
  undefined,
  null,
  42,
  "",
  "4867f7c3b42879a65700d82ef4bad737",
  "mg2.0123456789abcdef.UT0Mp1cNI8s7L-9MlFQa1w.OvRo3TFb2Rw",
  "mg1.0123456789ABCDEF.UT0Mp1cNI8s7L-9MlFQa1w.OvRo3TFb2Rw",
  "mg1.0123456789abcde.UT0Mp1cNI8s7L-9MlFQa1w.OvRo3TFb2Rw",
  "mg1.0123456789abcdef.UT0Mp1cNI8s7L-9MlFQa1.OvRo3TFb2Rw",
  "mg1.0123456789abcdef.UT0Mp1cNI8s7L-9MlFQa1w.OvRo3TFb2R",
  "mg1.0123456789abcdef.UT0Mp1cNI8s7L+9MlFQa1w.OvRo3TFb2Rw",
  "mg1.0123456789abcdef.UT0Mp1cNI8s7L-9MlFQa1w.OvRo3TFb2Rw.x",
  ` ${good}`,
  `${good}\n`,
]) {
  assert.equal(parseLinkId(bad), null, `must refuse ${JSON.stringify(bad)}`);
}
console.log("link-id: ok");
