#!/usr/bin/env node

// Mila Garden — product-site verifier, modelled on inspire/verify-site.mjs.
// Adds: the Amplitude key placeholder rule (mirrors skald's placeholder Form
// rule), the /agents visit script contract, the structural link-id test, and a
// guard that no server-side id logic ever lands in this public tree.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFile(join(root, path), "utf8");
const toPosix = (path) => path.split(sep).join("/");
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

const requiredFiles = [
  "index.html",
  "404.html",
  "styles.css",
  "app.js",
  "retire-analytics.js",
  "availability.json",
  "site-config.json",
  "privacy/index.html",
  "terms/index.html",
  "support/index.html",
  "agents/index.html",
  "agents/index.md",
  "agents/link-id.js",
  "agents/link-id.test.mjs",
  "agents/track.js",
];
await Promise.all(requiredFiles.map((path) => access(join(root, path))));

const walk = async (dir) => {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(absolute)));
    else if (entry.isFile()) files.push(absolute);
  }
  return files;
};
const allFiles = (await walk(root)).map((file) => toPosix(relative(root, file))).sort();

const [index, notFound, styles, app, retire, privacy, terms, support, agents, agentsMd, track, linkId, availabilityRaw, configRaw] =
  await Promise.all([
    read("index.html"),
    read("404.html"),
    read("styles.css"),
    read("app.js"),
    read("retire-analytics.js"),
    read("privacy/index.html"),
    read("terms/index.html"),
    read("support/index.html"),
    read("agents/index.html"),
    read("agents/index.md"),
    read("agents/track.js"),
    read("agents/link-id.js"),
    read("availability.json"),
    read("site-config.json"),
  ]);

// --- The public tree holds no server-side id logic (owner rule 2026-12-10). ---
const serverOnly = /hmac|decrypt|masterKey|decodeStats|tag\|/i;
for (const file of allFiles) {
  if (file === "verify-site.mjs") continue;
  const text = await read(file);
  assert.doesNotMatch(text, serverOnly, `${file} must not contain server-side id logic (${serverOnly})`);
}
assert.ok(!allFiles.includes("agents/share-id.js"), "the server's id reader must never be in the public tree");

// --- retire-analytics.js is byte-identical to the shared pattern. ---
assert.equal(retire, await readFile(join(root, "../inspire/retire-analytics.js"), "utf8"), "retire-analytics.js must match the shared copy");

// --- availability.json: two store platforms, safe states only. ---
const availability = JSON.parse(availabilityRaw);
const storeUrlRules = {
  play: /^https:\/\/play\.google\.com\/store\/apps\//,
  appstore: /^https:\/\/apps\.apple\.com\//,
};
for (const platform of ["play", "appstore"]) {
  assert.equal(typeof availability[platform], "object", `${platform} availability is required`);
  assert.ok(["review", "available"].includes(availability[platform].state), `${platform} state must be review or available`);
  if (availability[platform].state === "available") {
    assert.match(availability[platform].storeUrl ?? "", storeUrlRules[platform], `${platform} needs a trusted store URL when available`);
  }
}
assert.match(availability.lastVerifiedAt, /^\d{4}-\d{2}-\d{2}T/, "lastVerifiedAt must be ISO-8601");

// --- site-config.json and the Amplitude key placeholder rule. ---
const config = JSON.parse(configRaw);
assert.equal(config.product, "Mila Garden");
assert.equal(config.canonicalOrigin, "https://garden.mannamila.com");
assert.equal(typeof config.amplitudeApiKey, "string", "amplitudeApiKey must be centralized in site-config.json");
if (!process.env.GARDEN_ALLOW_PLACEHOLDER_KEY) {
  assert.notEqual(
    config.amplitudeApiKey,
    "REPLACE_WITH_AMPLITUDE_KEY",
    "replace the placeholder Amplitude API key in garden/site-config.json before publishing",
  );
  assert.match(config.amplitudeApiKey, /^[0-9a-f]{32}$/, "amplitudeApiKey must look like an Amplitude API key");
} else {
  assert.match(config.amplitudeApiKey, /^(?:REPLACE_WITH_AMPLITUDE_KEY|[0-9a-f]{32})$/);
}

// --- Route-level contracts shared by every HTML page. ---
const routes = [
  { name: "index.html", html: index, canonical: "https://garden.mannamila.com/", loader: "./retire-analytics.js" },
  { name: "privacy/index.html", html: privacy, canonical: "https://garden.mannamila.com/privacy/", loader: "../retire-analytics.js" },
  { name: "terms/index.html", html: terms, canonical: "https://garden.mannamila.com/terms/", loader: "../retire-analytics.js" },
  { name: "support/index.html", html: support, canonical: "https://garden.mannamila.com/support/", loader: "../retire-analytics.js" },
  { name: "agents/index.html", html: agents, canonical: "https://garden.mannamila.com/agents/", loader: "../retire-analytics.js" },
  { name: "404.html", html: notFound, canonical: null, loader: "/retire-analytics.js" },
];
assert.deepEqual(
  allFiles.filter((file) => file.endsWith(".html")),
  routes.map((route) => route.name).sort(),
  "every HTML route must be listed in this verifier",
);

for (const route of routes) {
  const { name, html } = route;
  assert.match(html, /^<!doctype html>\n<html lang="en">/, `${name} must start with a doctype and declare lang`);
  assert.match(html, /<meta charset="utf-8">/, `${name} must declare utf-8`);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/, `${name} needs a viewport`);
  assert.match(html, /<title>[^<]+<\/title>/, `${name} needs a title`);
  assert.match(html, /<meta name="color-scheme" content="light dark">/, `${name} must support light and dark`);
  assert.match(html, /<main id="main-content"/, `${name} needs a main landmark`);
  assert.match(html, /class="skip-link" href="#main-content"/, `${name} needs the skip link`);
  if (route.canonical) {
    assert.match(html, new RegExp(`<link rel="canonical" href="${escape(route.canonical)}">`), `${name} must carry its canonical URL`);
  } else {
    assert.match(html, /<meta name="robots" content="noindex">/, `${name} must not be indexed`);
  }
  assert.match(html, new RegExp(`<script src="${escape(route.loader)}" defer></script>`), `${name} must load the analytics-retirement script`);

  // Well-formed enough: balanced structural tags, one h1, closed document.
  for (const tag of ["html", "head", "body", "main", "header", "footer", "nav", "section", "ul", "ol", "table", "div", "p", "a", "h1", "h2", "h3", "li", "figure", "svg", "pre", "code", "strong"]) {
    const opens = [...html.matchAll(new RegExp(`<${tag}(?=[\\s>])`, "g"))].length;
    const closes = [...html.matchAll(new RegExp(`</${tag}>`, "g"))].length;
    assert.equal(opens, closes, `${name}: <${tag}> opened ${opens} times, closed ${closes} times`);
  }
  assert.equal([...html.matchAll(/<h1[\s>]/g)].length, 1, `${name} must have exactly one h1`);
  assert.match(html, /<\/html>\n$/, `${name} must end with </html>`);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, `${name} has duplicate ids`);
  for (const [, fragment] of html.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(ids.includes(fragment), `${name} links to a missing #${fragment}`);
  }

  // Hard bans: no forms, embeds, media, Google Analytics, third-party fonts or
  // subresources. The only off-site request is track.js's API call, which is
  // not markup and is checked below.
  for (const forbidden of [
    /<form\b/i,
    /<iframe\b/i,
    /<embed\b/i,
    /<object\b/i,
    /<video\b/i,
    /<audio\b/i,
    /autoplay/i,
    /googletagmanager|google-analytics|\bgtag\b|\bG-[A-Z0-9]{8,}\b/i,
    /fonts\.googleapis|fonts\.gstatic|preconnect/i,
    /<(?:script|img)\b[^>]*src="(?:https?:)?\/\//i,
    /<link\b(?![^>]*rel="canonical")[^>]*href="(?:https?:)?\/\//i,
    /amplitude/i,
  ]) {
    if (forbidden.source === "amplitude" && (name === "privacy/index.html" || name === "agents/index.html")) continue;
    assert.doesNotMatch(html, forbidden, `${name} contains forbidden markup: ${forbidden}`);
  }
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    assert.match(tag, /\balt="[^"]+"/, `${name} image needs meaningful alt text: ${tag}`);
  }

  // Every relative or root-relative reference must resolve to a real file.
  const routeDir = dirname(join(root, name));
  for (const [, ref] of html.matchAll(/(?:src|href)="((?:\.{1,2})?\/[^"#?]*)"/g)) {
    if (ref.startsWith("//")) continue;
    const base = ref.startsWith("/") ? join(root, ref) : join(routeDir, ref);
    await access(ref.endsWith("/") ? join(base, "index.html") : base);
  }

  // Product wording: "computer-generated", never "AI", and no provider names,
  // except in the one quoted button label.
  const label = "Share with my AI assistant (ChatGPT, Claude, Gemini, etc.)";
  const prose = html.split(label).join("").replace(/<!--[\s\S]*?-->/g, "");
  assert.doesNotMatch(prose, /\bAI\b|OpenAI|ChatGPT|Claude|Gemini|Anthropic|GPT-?\d/, `${name} must not say "AI" or name a provider outside the button label`);
}
assert.doesNotMatch(agentsMd.split("Share with my AI assistant (ChatGPT, Claude, Gemini, etc.)").join(""), /\bAI\b|OpenAI|ChatGPT|Claude|Gemini/);

// --- Landing page content. ---
for (const expected of [
  "Mila Garden",
  "MannaMila LLC",
  "Measure the sun your garden really gets.",
  "scan the sky",
  "Plant matches",
  "Layouts",
  "Frost and weather alerts",
  "stay on your phone",
  "In testing",
  "Google Play",
  "App Store",
]) {
  assert.ok(index.includes(expected), `index.html must include: ${expected}`);
}
for (const id of ["measure", "features", "privacy-promise", "stores"]) {
  assert.match(index, new RegExp(`id="${id}"`), `index.html must expose #${id}`);
}
assert.match(index, /data-availability-copy/);
assert.match(index, /data-availability-kicker/);
assert.match(index, /data-availability-note/);
assert.match(index, /data-store-link="play"/);
assert.match(index, /data-store-link="appstore"/);
for (const route of ["./privacy/", "./terms/", "./support/"]) {
  assert.match(index, new RegExp(`<footer class="site-footer">[\\s\\S]*href="${escape(route)}"[\\s\\S]*</footer>`), `footer must link ${route}`);
}
assert.doesNotMatch(index, /mailto:/i, "landing page contact goes through ./support/");
assert.doesNotMatch(index, /<img\b/i, "no screenshots on the landing page; inline SVG only");

// --- Styles. ---
assert.match(styles, /prefers-color-scheme: dark/);
assert.match(styles, /:focus-visible/);
assert.match(styles, /prefers-reduced-motion/);
assert.match(styles, /@media \(max-width: 560px\)/);
assert.doesNotMatch(styles, /@import\b/i);
assert.doesNotMatch(styles, /url\(\s*["']?https?:/i, "styles must not fetch external resources");
assert.doesNotMatch(styles, /@keyframes|animation:/i);

// --- app.js: fail-safe availability loader with trusted store hosts only. ---
assert.match(app, /REVIEW_AVAILABILITY/);
assert.match(app, /normalizePlatform/);
assert.match(app, /play\.google\.com/);
assert.match(app, /apps\.apple\.com/);
assert.match(app, /availability\.json/);
assert.match(app, /\.catch\(/);
assert.match(app, /In testing/);
assert.doesNotMatch(app, /amplitude|fetch\(\s*["']https?:/i, "app.js makes no off-site request");

// --- Privacy, terms, support. ---
for (const expected of [
  "Mila Garden — Privacy Policy",
  "<strong>Effective date:</strong> December 10, 2026",
  "MannaMila LLC",
  "support@mannamila.com",
  "72 × 18",
  "US National Weather Service",
  "MET Norway",
  "Wikimedia Commons",
  "Amplitude",
  "random install ID",
  "Share note",
  "a tenth of a degree",
  "no device identifier",
  "Do Not Track",
  "Global Privacy Control",
  'id="agents-visits"',
  "Children",
  "export a full backup file",
]) {
  assert.ok(privacy.includes(expected), `privacy/index.html must include: ${expected}`);
}
assert.ok(terms.includes("under their store terms"));
assert.ok(terms.includes("Keep a backup file off your phone"));
assert.ok(support.includes("back camera facing up"));
assert.ok(support.includes("Indoors"));
assert.ok(support.includes("Shake to report a problem"));
assert.match(support, /mailto:support@mannamila\.com/);
for (const [name, html] of [["privacy", privacy], ["terms", terms], ["support", support]]) {
  assert.doesNotMatch(html, /TODO|\{\{/, `${name}: no TODO or template markers`);
}

// --- Agents page: documentation is static HTML, visit script is opt-in. ---
for (const key of ["<code>v</code>", "<code>ts</code>", "<code>g</code>", "<code>s</code>", "<code>u</code>", "<code>xy</code>", "<code>p</code>"]) {
  assert.ok(agents.includes(key), `agents page must document ${key}`);
}
assert.doesNotMatch(agents, /About visits to this page/, "owner 2026-12-10: no visits section on the assistant page; the privacy policy carries it");
assert.match(read("privacy/index.html"), /counted once a day by our server/, "privacy policy must describe the server-side count of /agents requests");
assert.match(agents, /href="\.\.\/privacy\/#agents-visits"/);
assert.match(agents, /<script src="\.\/link-id\.js" defer><\/script>\s*<script src="\.\/track\.js" defer><\/script>/);
assert.match(agentsMd, /^# Reading a garden shared from Mila Garden/);
assert.doesNotMatch(agentsMd, /<[a-z]/i, "index.md must be plain text");

// --- link-id.js: structural test passes. ---
const linkTest = spawnSync(process.execPath, [join(root, "agents/link-id.test.mjs")], { encoding: "utf8" });
assert.equal(linkTest.status, 0, `agents/link-id.test.mjs failed:\n${linkTest.stderr || linkTest.stdout}`);

// --- track.js: behaviour in a sandbox. ---
const good = "mg1.0123456789abcdef.UT0Mp1cNI8s7L-9MlFQa1w.OvRo3TFb2Rw";
const runTrack = async ({ search = `?id=${good}`, key = "0123456789abcdef0123456789abcdef", navigator = {}, referrer = "https://chat.example.com/c/1" } = {}) => {
  const calls = [];
  const storageTouches = [];
  const fetch = (url, options) => {
    calls.push({ url, options });
    if (url === "../site-config.json") {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ amplitudeApiKey: key }) });
    }
    return Promise.resolve({ ok: true });
  };
  const document = { referrer };
  Object.defineProperty(document, "cookie", {
    get: () => storageTouches.push("cookie-read") && "",
    set: () => storageTouches.push("cookie-write"),
  });
  const window = { location: { search }, navigator };
  const context = {
    window, document, fetch, URL, URLSearchParams, Date, JSON,
    get localStorage() { storageTouches.push("localStorage"); return {}; },
    get sessionStorage() { storageTouches.push("sessionStorage"); return {}; },
  };
  vm.createContext(context);
  vm.runInContext(linkId, context);
  vm.runInContext(track, context);
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(storageTouches, [], "track.js must not touch cookies or storage");
  return calls.filter((call) => call.url !== "../site-config.json");
};

const sent = await runTrack();
assert.equal(sent.length, 1, "a good id sends exactly one request");
assert.equal(sent[0].url, "https://api2.amplitude.com/2/httpapi");
assert.equal(sent[0].options.method, "POST");
assert.equal(sent[0].options.keepalive, true);
assert.equal(sent[0].options.credentials, "omit");
const payload = JSON.parse(sent[0].options.body);
assert.equal(payload.events.length, 1);
const [event] = payload.events;
assert.equal(event.event_type, "assistant_link_opened");
assert.equal(event.device_id, "link-0123456789abcdef");
assert.match(event.insert_id, /^0123456789abcdef-\d{4}-\d{2}-\d{2}$/);
assert.equal(event.insert_id.slice(17), new Date().toISOString().slice(0, 10));
assert.deepEqual(JSON.parse(JSON.stringify(event.event_properties)), {
  share_id: "0123456789abcdef",
  id_version: "mg1",
  has_id: true,
  referrer_host: "chat.example.com",
  page: "agents",
});
assert.equal((await runTrack({ referrer: "" }))[0] && JSON.parse((await runTrack({ referrer: "" }))[0].options.body).events[0].event_properties.referrer_host, "none");
assert.equal((await runTrack({ search: "" })).length, 0, "no id: nothing sent");
assert.equal((await runTrack({ search: "?id=mg1.nothex" })).length, 0, "malformed id: nothing sent");
assert.equal((await runTrack({ key: "REPLACE_WITH_AMPLITUDE_KEY" })).length, 0, "placeholder key: nothing sent");
assert.equal((await runTrack({ navigator: { doNotTrack: "1" } })).length, 0, "Do Not Track: nothing sent");
assert.equal((await runTrack({ navigator: { globalPrivacyControl: true } })).length, 0, "GPC: nothing sent");
assert.doesNotMatch(track, /document\.cookie|localStorage|sessionStorage|indexedDB|sendBeacon|createElement|import\s*\(|cdn\.amplitude|@amplitude/);

// --- Weight budget. ---
let totalBytes = 0;
for (const file of allFiles) {
  if (file === "verify-site.mjs") continue;
  totalBytes += (await stat(join(root, file))).size;
}
assert.ok(totalBytes < 500_000, `total site weight must stay under 500 kB (currently ${totalBytes} bytes)`);

// --- Shared analytics-retirement contract. ---
const analyticsVerification = spawnSync(process.execPath, [join(root, "../scripts/test-analytics-contract.mjs")], {
  cwd: root,
  encoding: "utf8",
});
if (analyticsVerification.status !== 0) {
  throw new Error(`Analytics verification failed:\n${analyticsVerification.stderr || analyticsVerification.stdout}`);
}
process.stdout.write(analyticsVerification.stdout);

console.log(`Mila Garden site verification passed (${totalBytes} bytes across the public tree).`);
