#!/usr/bin/env node

import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const source = (file) => readFile(new URL(`../skald/${file}`, import.meta.url), "utf8");
const web = "https://skald.mannamila.com/read/";
const app = "skald://read/";
const sample = "?work=odyssey&section=1&translation=murray&view=greek&line=5";
const expected = app + "odyssey/1?translation=murray&view=greek&line=5";

// Execute the shipped script with no network, storage, navigator or navigation methods.
async function page(href) {
  const html = await source("read/index.html");
  const elements = new Map();
  for (const [tag, id] of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    assert(!elements.has(id), `Duplicate id ${id}`);
    elements.set(id, { hidden: /\bhidden\b/.test(tag), textContent: "" });
  }
  const script = await source("read/read.js");
  vm.runInNewContext(script, {
    window: { location: Object.freeze(new URL(href)) },
    document: { getElementById: (id) => elements.get(id) },
  }, { filename: "read/read.js", timeout: 1000 });
  return Object.fromEntries(elements);
}

test("the app link appears only after the address is validated", async () => {
  const view = await page(web + sample);
  assert.equal(view.open.hidden, false);
  assert.equal(view.open.href, expected);
  assert.equal(view.title.textContent, "The Odyssey");
  assert.equal(view.author.textContent, "Homer");
  assert.equal(view.passage.textContent, "Book I · Line 5");
  assert.match(view.edition.textContent, /Murray/);
  assert.match(view.edition.textContent, /Greek/);
  assert.equal(view.problem.hidden, true);
});

test("each optional field, key order, family IDs and single encoding follow ReadingLinks.kt", async () => {
  for (const [address, target] of [
    [web + "?work=odyssey", "odyssey"],
    [web + "?work=odyssey&translation=butler", "odyssey?translation=butler"],
    [web + "?work=iliad&view=parallel", "iliad?view=parallel"],
    [web + "?work=aristotle-ethics&section=2", "aristotle-ethics/2"],
    [web + "?work=iliad&section=iliad-01-book-1&view=story", "iliad/iliad-01-book-1?view=story"],
    [web + "?work=odyssey&section=9&line=33", "odyssey/9?line=33"],
    [web + "?work=odyssey&section=2147483647&line=2147483647", "odyssey/2147483647?line=2147483647"],
    [web + "?view=greek&line=5&work=%6fdyssey&translation=murr%61y&section=%31", expected.slice(app.length)],
    [web + "%6fdyssey/%31?%6cine=%35&view=greek&translation=murr%61y", expected.slice(app.length)],
    [web + "?work=" + "a".repeat(128), "a".repeat(128)],
    ["http://127.0.0.1:5173/skald/read/" + sample, expected.slice(app.length)],
  ]) {
    const view = await page(address);
    assert.equal(view.open.href, app + target, address);
    assert.equal(view.open.hidden, false);
  }
});

test("malformed and ambiguous addresses never create an app action", async () => {
  const base = "?work=odyssey&section=1";
  const invalid = [
    "", "?", "?work=", "?section=1", "?work=odyssey&line=1", "?work=odyssey&work=iliad",
    "?work=A", "?work=9", "?work=one--two", "?work=one-", "?work=-one",
    "?work=" + "a".repeat(129), "?work=odyssey%2f1", "?work=%ZZ", "?work=%252F", "?work=%FF",
    "?work=odyssey%0a", "?work=odyssey&section=1&section=2", "odyssey?section=2",
    "odyssey/1?work=iliad", "odyssey//1", "odyssey/2/3", "odyssey/1?", "odyssey?",
    ...["0", "01", "-2", "2147483648", "１", "%2B1"].map((value) => "?work=odyssey&section=" + value),
    ...["&", "&&", "&line", "&line=", "&line=0", "&line=01", "&line=-1", "&line=2147483648",
      "&line=1&%6cine=2", "&line=+1", "&line=1#", "#x", "&view=Greek", "&view=story&view=greek",
      "&view=original", "&translation=", "&translation=x%26view%3Dgreek", "&translation=%3Cscript%3E",
      "&translation=a/b", "&translation=a?b", "&source=murray", "&url=other", "&__proto__=x",
    ].map((suffix) => base + suffix),
    "?work=" + "%61".repeat(128) + "&section=" + "%62".repeat(128) + "&translation=" + "%63".repeat(128),
  ];
  for (const address of invalid) {
    const view = await page(web + address);
    assert.equal(view.open.hidden, true, address);
    assert.equal(view.open.href, undefined, address);
    assert.equal(view.problem.hidden, false, address);
  }
});

test("only a fixed set of public display names can become page text", async () => {
  const view = await page(web + "?work=constructor&section=unlisted-section&translation=unlisted-edition");
  assert.equal(view.open.href, app + "constructor/unlisted-section?translation=unlisted-edition");
  for (const el of Object.values(view)) {
    assert.equal(typeof el.textContent, "string");
    assert.doesNotMatch(el.textContent, /constructor|unlisted|undefined/);
  }
});

test("Homeric family IDs retain their book numbers and prose uses original units", async () => {
  for (const [work, section, expectedLabel] of [
    ["odyssey", "odyssey-01-athena-visits-ithaca", "Book I · Line 5"],
    ["odyssey", "odyssey-09-cicones-lotus-cyclops", "Book IX · Line 5"],
    ["iliad", "iliad-01-book-1", "Book I · Line 5"],
    ["odyssey", "odyssey-24-ithaca", "Book XXIV · Line 5"],
    ["odyssey", "iliad-01-book-1", "Selected section · Line 5"],
    ["odyssey", "odyssey-25-unknown", "Selected section · Line 5"],
    ["odyssey", "odyssey-09", "Selected section · Line 5"],
    ["plato-republic", "2", "Section 2 · Original unit 5"],
  ]) {
    const view = await page(web + "?work=" + work + "&section=" + section + "&line=5");
    assert.equal(view.passage.textContent, expectedLabel);
    assert.equal(view.open.href, app + work + "/" + section + "?line=5");
  }
  assert.equal((await page(web + "?work=hesiod")).title.textContent, "Poems");
});

test("no tracking, automatic redirects, third-party resources, or forwarding to stores", async () => {
  const html = await source("read/index.html");
  const script = await source("read/read.js");
  const css = await source("read/styles.css");
  const available = JSON.parse(await source("availability.json"));
  assert.match(html, /name="robots" content="noindex/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.match(html, /Content-Security-Policy[^>]*default-src 'none'/);
  assert.match(html, /<noscript>/);
  assert.match(html, /<a id="open"[^>]*hidden[^>]*>\s*Open in Skald/);
  assert.doesNotMatch(html, /<a id="open"[^>]*href|http-equiv="refresh"|<form|<iframe|\son\w+=/i);
  assert.deepEqual(
    Array.from(html.matchAll(/<script src="([^"]+)" defer><\/script>/g), (m) => m[1]),
    ["../retire-analytics.js", "./read.js"],
  );
  assert.doesNotMatch(html, /(?:src|poster)="https?:|<link[^>]+href="https?:/);
  assert.doesNotMatch(css, /@import|url\(\s*["']?https?:/);
  assert.doesNotMatch(script, /innerHTML|outerHTML|insertAdjacentHTML|createElement|\.click\(|window\.open|\.location\s*=|\.location\.\w+\s*=[^=]|\.replace\(|\.assign\(|sendBeacon|\bfetch\(|XMLHttpRequest|navigator|\.cookie|localStorage|sessionStorage|setTimeout|eval\(/);
  const external = Array.from(html.matchAll(/<a\b[^>]*href="(https:[^"]+)"[^>]*>/g));
  assert.deepEqual(external.map((m) => m[1]).sort(), [available.ios.storeUrl, available.android.storeUrl].sort());
  for (const [tag] of external) assert.match(tag, /rel="[^"]*noreferrer/);
});

test("association files bind only the store-signed Greeks app and reading paths", async () => {
  assert.deepEqual(JSON.parse(await source(".well-known/assetlinks.json")), [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "com.mannamila.skald",
      sha256_cert_fingerprints: ["19:6D:55:71:28:6C:C4:32:D7:4E:CA:BF:89:B1:68:2F:1C:C7:8B:FA:DF:2B:37:CC:AD:33:1F:C3:69:75:B4:F7"],
    },
  }]);
  assert.deepEqual(JSON.parse(await source(".well-known/apple-app-site-association")), {
    applinks: { details: [{
      appIDs: ["T79QU9D84A.com.mannamila.skald.reader"],
      components: [{ "/": "/read/*" }],
    }] },
  });
});

test("promotion owns only the five reading files and refuses redirected parent directories", async () => {
  const { readingFiles, checkReadingPaths } = await import("./skald-reading-paths.mjs");
  assert.deepEqual([...readingFiles].sort(), [
    ".well-known/apple-app-site-association", ".well-known/assetlinks.json",
    "read/index.html", "read/read.js", "read/styles.css",
  ]);
  const root = fileURLToPath(new URL("../skald/", import.meta.url));
  await checkReadingPaths(root);
  const temp = await mkdtemp(join(tmpdir(), "skald-reading-"));
  try {
    await checkReadingPaths(temp);
    await mkdir(join(temp, "read"));
    await mkdir(join(temp, "read/index.html"));
    await assert.rejects(checkReadingPaths(temp), /read\/index\.html/);
    await rm(join(temp, "read/index.html"), { recursive: true });
    await symlink(join(temp, "read"), join(temp, ".well-known"));
    await assert.rejects(checkReadingPaths(temp), /\.well-known/);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
