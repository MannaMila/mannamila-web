#!/usr/bin/env node

import assert from "node:assert/strict";
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(repoRoot, "scripts/promote-garden.mjs");
const target = await mkdtemp(join(tmpdir(), "garden-web-promotion-"));

const run = (...args) =>
  spawnSync(process.execPath, [script, "--target", target, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });

try {
  await mkdir(join(target, ".git"));
  await mkdir(join(target, ".github/workflows"), { recursive: true });
  await writeFile(join(target, "CNAME"), "garden.mannamila.com\n");
  await writeFile(join(target, ".nojekyll"), "");
  await writeFile(join(target, ".github/workflows/pages.yml"), "name: Pages\n");
  await writeFile(join(target, "README.md"), "# garden-web\n");
  await writeFile(join(target, "retire-analytics.js"), "retired cookie script\n");

  const dryRun = run("--dry-run", "--allow-dirty-source", "--allow-placeholder-key");
  assert.equal(dryRun.status, 0, dryRun.stderr);
  assert.match(dryRun.stdout, /Dry run/);
  assert.match(dryRun.stdout, /remove\s+retire-analytics\.js/);
  await assert.rejects(readFile(join(target, "index.html")));

  const apply = run("--apply", "--allow-dirty-source", "--allow-placeholder-key");
  assert.equal(apply.status, 0, apply.stderr);
  assert.match(await readFile(join(target, "index.html"), "utf8"), /Mila Garden/);
  assert.match(await readFile(join(target, "404.html"), "utf8"), /Page not found/);
  assert.match(await readFile(join(target, "privacy/index.html"), "utf8"), /Mila Garden — Privacy Policy/);
  assert.match(await readFile(join(target, "terms/index.html"), "utf8"), /Mila Garden — Terms/);
  assert.match(await readFile(join(target, "support/index.html"), "utf8"), /Mila Garden Support/);
  assert.match(await readFile(join(target, "agents/index.html"), "utf8"), /Reading a garden shared from Mila Garden/);
  assert.match(await readFile(join(target, "agents/track.js"), "utf8"), /assistant_link_opened/);
  await assert.rejects(readFile(join(target, "agents/link-id.test.mjs")));
  await assert.rejects(readFile(join(target, "agents/share-id.js")));
  assert.equal(await readFile(join(target, "README.md"), "utf8"), "# garden-web\n");
  await assert.rejects(readFile(join(target, "retire-analytics.js"), "utf8"));
  assert.match(await readFile(join(target, "analytics.js"), "utf8"), /G-E0E4FPDPTB/);
  assert.match(await readFile(join(target, "get/index.html"), "utf8"), /App availability/);
  await access(join(target, "media/how-it-works.vtt"));
  await assert.rejects(readFile(join(target, "verify-site.mjs")));
  assert.equal(await readFile(join(target, "CNAME"), "utf8"), "garden.mannamila.com\n");
  assert.equal(await readFile(join(target, ".github/workflows/pages.yml"), "utf8"), "name: Pages\n");

  const manifest = JSON.parse(await readFile(join(target, ".garden-source.json"), "utf8"));
  assert.equal(manifest.sourceRepository, "MannaMila/mannamila-web");
  assert.equal(manifest.sourcePath, "garden");
  assert.equal(typeof manifest.sourceTreeDirty, "boolean");
  assert.ok(manifest.files["index.html"]);
  assert.ok(manifest.files["styles.css"]);
  assert.ok(manifest.files["app.js"]);
  assert.ok(manifest.files["analytics.js"]);
  assert.ok(manifest.files["get/index.html"]);
  assert.ok(manifest.files["media/how-it-works.mp4"]);
  assert.ok(manifest.files["media/how-it-works-poster.jpg"]);
  assert.ok(manifest.files["assets/apple-touch-icon.png"]);
  assert.ok(manifest.files["assets/favicon-32.png"]);
  assert.ok(manifest.files["assets/app-store-badge.svg"]);
  assert.ok(manifest.files["fonts/lora.woff"]);
  assert.ok(manifest.files["fonts/Lora-OFL.txt"]);
  assert.ok(manifest.files["availability.json"]);
  assert.ok(manifest.files["site-config.json"]);
  assert.ok(manifest.files["privacy/index.html"]);
  assert.ok(manifest.files["support/index.html"]);
  assert.ok(manifest.files["404.html"]);
  assert.ok(manifest.files["terms/index.html"]);
  assert.ok(manifest.files["agents/index.html"]);
  assert.ok(manifest.files["agents/index.md"]);
  assert.ok(manifest.files["agents/link-id.js"]);
  assert.ok(manifest.files["agents/track.js"]);
  assert.equal(manifest.files["agents/link-id.test.mjs"], undefined);
  assert.equal(manifest.files["retire-analytics.js"], undefined);
  assert.equal(manifest.files["verify-site.mjs"], undefined);

  const check = run("--check", "--allow-dirty-source", "--allow-placeholder-key");
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /Parity check passed/);

  await writeFile(join(target, "index.html"), "changed\n");
  const brokenCheck = run("--check", "--allow-dirty-source", "--allow-placeholder-key");
  assert.notEqual(brokenCheck.status, 0);
  assert.match(brokenCheck.stderr, /parity/i);

  await writeFile(join(target, "CNAME"), "garden.mannamila.com\n");
  // The source either still holds the placeholder (promotion must refuse without the flag) or a
  // configured key (promotion must go through without it).
  const sourceConfig = JSON.parse(
    await readFile(new URL("../garden/site-config.json", import.meta.url), "utf8"),
  );
  const unflagged = run("--dry-run", "--allow-dirty-source");
  if (/^REPLACE_WITH_/.test(sourceConfig.amplitudeApiKey)) {
    assert.notEqual(unflagged.status, 0, "the placeholder Amplitude key must block promotion without the flag");
    assert.match(unflagged.stderr, /placeholder Amplitude API key/);
  } else {
    assert.equal(unflagged.status, 0, unflagged.stderr);
  }

  await writeFile(join(target, "CNAME"), "wrong.example\n");
  const wrongDomain = run("--dry-run", "--allow-dirty-source", "--allow-placeholder-key");
  assert.notEqual(wrongDomain.status, 0);
  assert.match(wrongDomain.stderr, /CNAME must be garden\.mannamila\.com/);
} finally {
  await rm(target, { recursive: true, force: true });
}

console.log("Mila Garden promotion script tests passed.");
