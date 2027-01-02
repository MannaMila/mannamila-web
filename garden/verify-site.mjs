#!/usr/bin/env node

// Mila Garden product-site verifier, modelled on inspire/verify-site.mjs.
// Adds: the Amplitude key placeholder rule (mirrors skald's placeholder Form
// rule), the /agents visit script contract, the structural link-id test, a
// guard that no server-side id logic ever lands in this public tree, the GA4
// loader on every human route (not /agents/), the landing copy rules (no
// pricing words, no banned words, no em dashes), the how-it-works video,
// poster and transcript, and a 600 KB budget for the landing page without the video.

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
  "get/index.html",
  "styles.css",
  "app.js",
  "analytics.js",
  "media/how-it-works.mp4",
  "media/how-it-works-poster.jpg",
  "media/how-it-works.vtt",
  "assets/favicon-32.png",
  "assets/icon-64.png",
  "assets/icon-192.png",
  "assets/apple-touch-icon.png",
  "assets/app-store-badge.svg",
  "assets/google-play-badge.png",
  "assets/og.jpg",
  "fonts/lora.woff",
  "fonts/source-sans-3.woff",
  "fonts/Lora-OFL.txt",
  "fonts/SourceSans3-OFL.txt",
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

const getPage = await read("get/index.html");
const [index, notFound, styles, app, analytics, privacy, terms, support, agents, agentsMd, track, linkId, availabilityRaw, configRaw] =
  await Promise.all([
    read("index.html"),
    read("404.html"),
    read("styles.css"),
    read("app.js"),
    read("analytics.js"),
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
const binary = /\.(?:png|jpg|webp|woff|mp4|svg)$/;
for (const file of allFiles) {
  if (file === "verify-site.mjs" || binary.test(file)) continue;
  const text = await read(file);
  assert.doesNotMatch(text, serverOnly, `${file} must not contain server-side id logic (${serverOnly})`);
}
assert.ok(!allFiles.includes("agents/share-id.js"), "the server's id reader must never be in the public tree");

// --- analytics.js: Garden's consent-gated GA4 loader. Its behaviour (consent default,
// the Google tag only after "Allow", GPC/DNT, the /agents guard, URLs without a query) is
// exercised in scripts/test-analytics-contract.mjs, which this verifier runs below.
assert.ok(!allFiles.includes("retire-analytics.js"), "a GA4 site ships no retirement script");
assert.match(analytics, /gtag\("consent", "default"/, "analytics.js must set a consent default");
assert.match(analytics, /startsWith\("\/agents"\)/, "analytics.js must refuse to run on /agents");
assert.match(analytics, /Allow analytics cookies/);
assert.match(analytics, /No thanks/);

// --- availability.json: two store platforms, safe states only. ---
const availability = JSON.parse(availabilityRaw);
const storeUrlRules = {
  android: /^https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.mannamila\.milagarden$/,
  ios: /^https:\/\/apps\.apple\.com\/(?:[a-z]{2}\/)?app\/(?:[a-z0-9-]+\/)?id\d+$/,
};
for (const platform of ["android", "ios"]) {
  assert.equal(typeof availability[platform], "object", `${platform} availability is required`);
  assert.ok(["testing", "available"].includes(availability[platform].state), `${platform} state must be testing or available`);
  if (availability[platform].state === "testing") {
    assert.equal(availability[platform].storeUrl, null, `${platform}: no store URL while in testing`);
  }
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
  { name: "index.html", html: index, canonical: "https://garden.mannamila.com/", loader: "./analytics.js" },
  { name: "get/index.html", html: getPage, canonical: "https://garden.mannamila.com/get/", loader: "../analytics.js", noindex: true },
  { name: "privacy/index.html", html: privacy, canonical: "https://garden.mannamila.com/privacy/", loader: "../analytics.js" },
  { name: "terms/index.html", html: terms, canonical: "https://garden.mannamila.com/terms/", loader: "../analytics.js" },
  { name: "support/index.html", html: support, canonical: "https://garden.mannamila.com/support/", loader: "../analytics.js" },
  // The assistant page loads no Google Analytics; its only measurement is agents/track.js.
  { name: "agents/index.html", html: agents, canonical: "https://garden.mannamila.com/agents/", loader: null },
  { name: "404.html", html: notFound, canonical: null, loader: "/analytics.js", noindex: true },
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
  }
  if (route.noindex) {
    assert.match(html, /<meta name="robots" content="noindex">/, `${name} must not be indexed`);
  }
  if (route.loader) {
    assert.match(html, new RegExp(`<script src="${escape(route.loader)}" defer></script>`), `${name} must load the GA4 loader`);
    assert.equal([...html.matchAll(/<script\b[^>]*src="[^"]*analytics\.js"/g)].length, 1, `${name} loads analytics.js once`);
    assert.match(html, /<link rel="icon" href="[^"]*favicon-32\.png"/, `${name} needs the favicon`);
  } else {
    assert.doesNotMatch(html, /analytics\.js|googletagmanager|\bgtag\b/, `${name} must load no Google Analytics`);
  }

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
    ...(name === "index.html" ? [] : [/<video\b/i]),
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
    // The app icon beside the "Mila Garden" link text is decorative.
    if (/icon-64\.png"[^>]*\balt=""/.test(tag)) continue;
    assert.match(tag, /\balt="[^"]+"/, `${name} image needs meaningful alt text: ${tag}`);
  }

  // Owner rule 2026-12-10: /agents answers 404 unless the link carries an id the app
  // made, so no other page may link to it (the address may appear only as text).
  if (name !== "agents/index.html") {
    assert.doesNotMatch(html, /\bhref="[^"]*agents(?:\/|\b)[^"]*"/, `${name} must not link to the assistant page`);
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
  "Find out how much sun your garden gets.",
  "more than 18,000",
  "hours of direct sun",
  "hardiness zone",
  "Frost and weather alerts.",
  "Your garden stays on your phone.",
  "daily hours of direct sun across the growing season",
  "data-cookie-choice",
  "data-get-label",
  "Google Play",
  "App Store",
]) {
  assert.ok(index.includes(expected), `index.html must include: ${expected}`);
}
for (const id of ["sun", "plants", "how-it-works", "weather", "privacy-promise", "faq", "get"]) {
  assert.match(index, new RegExp(`id="${id}"`), `index.html must expose #${id}`);
}
assert.match(index, /data-availability-copy/);
assert.match(index, /data-availability-kicker/);
for (const store of ["ios", "android"]) {
  assert.equal(
    [...index.matchAll(new RegExp(`data-store-link="${store}"`, "g"))].length,
    2,
    `index.html needs the ${store} store button in the hero and near the end`,
  );
}
for (const [tag] of index.matchAll(/<a\b[^>]*data-store-link[^>]*>/g)) {
  assert.doesNotMatch(tag, /\shref=/, "store buttons get their URL only from availability.json");
}
for (const route of ["./privacy/", "./terms/", "./support/"]) {
  assert.match(index, new RegExp(`<footer class="site-footer">[\\s\\S]*href="${escape(route)}"[\\s\\S]*</footer>`), `footer must link ${route}`);
}
assert.match(index, /<link rel="apple-touch-icon" href="\.\/assets\/apple-touch-icon\.png">/);
assert.match(index, /class="brand-mark" src="\.\/assets\/icon-64\.png"/);

// The how-it-works video, its poster and the transcript under it.
const video = index.match(/<video\b[^>]*>/)?.[0] ?? "";
assert.ok(video, "the landing page needs the how-it-works video");
for (const attribute of ["controls", "playsinline", 'preload="metadata"', 'width="432"', 'height="676"', 'poster="./media/how-it-works-poster.jpg"']) {
  assert.ok(video.includes(attribute), `the video tag needs ${attribute}`);
}
assert.doesNotMatch(video, /autoplay|muted|loop/);
assert.match(index, /<source src="\.\/media\/how-it-works\.mp4" type="video\/mp4">/);
assert.match(video, /aria-label="[^"]{20,}"/, "the video needs a descriptive accessible name");
assert.match(video, /aria-describedby="how-transcript"/, "the video must point at the transcript itself");
assert.match(index, /<track kind="captions" src="\.\/media\/how-it-works\.vtt" srclang="en" label="English">/);
const transcriptBlock = index.match(/<ol id="how-transcript" data-transcript[^>]*>([\s\S]*?)<\/ol>/)?.[1] ?? "";
const transcriptLines = [...transcriptBlock.matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1].replace(/&#39;|&apos;/g, "'"));
// One reviewed caption source: the transcript, the captions track and the cut video agree.
const vtt = await read("media/how-it-works.vtt");
const cues = [...vtt.matchAll(/(\d\d):(\d\d):(\d\d)\.(\d{3}) --> (\d\d):(\d\d):(\d\d)\.(\d{3})\n([^\n]+)/g)].map((m) => ({
  start: +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000,
  end: +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000,
  text: m[9],
}));
assert.deepEqual(transcriptLines, [
  "Welcome to Mila. Here's how it works.",
  "Point your phone at the sky from the spot.",
  "Sweep slowly to paint the sky and measure its sunlight.",
  "See plants ranked for that light and your climate.",
  "Mila alerts you when frost, heat, wind or heavy rain could affect your plants.",
  "Ready? Measure your first spot.",
], "the transcript must be exactly the six lines left in the cut video");
assert.deepEqual(cues.map((cue) => cue.text), transcriptLines, "the captions track must match the transcript");
const mp4 = await readFile(join(root, "media/how-it-works.mp4"));
const mvhd = mp4.indexOf("mvhd");
assert.ok(mvhd > 0, "the video must be an MP4 with a movie header");
const mvhdVersion = mp4[mvhd + 4];
const timescale = mvhdVersion === 1 ? mp4.readUInt32BE(mvhd + 24) : mp4.readUInt32BE(mvhd + 16);
const units = mvhdVersion === 1 ? Number(mp4.readBigUInt64BE(mvhd + 28)) : mp4.readUInt32BE(mvhd + 20);
const videoSeconds = units / timescale;
assert.ok(Math.abs(videoSeconds - 30) < 0.2, `the cut video must be 30 s long (found ${videoSeconds.toFixed(2)} s)`);
assert.ok(Math.abs(cues.at(-1).end - videoSeconds) < 0.2, "the last caption must end with the video");
assert.match(index, /How to scan a spot and find plants\./);
// This verifier cannot read pixels: it checks the transcript, captions and length, not
// what the frames show. Words such as "Unlock", "free" or a price inside the picture must
// be checked by eye (step through the video at 2 frames a second) whenever it is re-cut.

// Landing copy rules (owner 2026-12-10), with no exemptions: the whole page (title,
// metadata, alt text, aria labels, the transcript and captions), the /get/ page, and the
// availability copy app.js renders in every state, including a failed fetch.
const visible = (html) =>
  html
    .replace(/<head>[\s\S]*?<\/head>/, " ")
    .replace(/<script\b[\s\S]*?<\/script>/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ");
const pageCopy = (html) =>
  `${html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""} ${visible(html)} ${
    [...html.matchAll(/\b(?:alt|content|aria-label|title|label)="([^"]*)"/g)].map((m) => m[1]).join(" ")
  }`;

// Run app.js against a small fake page for each store state and record what it renders.
const runApp = async ({ availability, fail = false, gtag = true } = {}) => {
  const node = (extra = {}) => ({ textContent: "", hidden: true, dataset: {}, removeAttribute(name) { delete this[name]; }, ...extra });
  const section = (name) => ({ dataset: { section: name } });
  const links = [];
  for (const where of ["hero", "get"]) {
    for (const store of ["ios", "android"]) {
      links.push(node({ dataset: { storeLink: store }, closest: (sel) => (sel === "[data-section]" ? section(where) : null) }));
    }
  }
  const copies = [node(), node()];
  const kickers = [node()];
  const labels = [node(), node()];
  const groups = [node(), node()];
  const listeners = {};
  const videoListeners = [];
  const video = {
    addEventListener: (type, handler, options) => videoListeners.push({ type, handler, once: options?.once }),
  };
  const document = {
    currentScript: { src: "https://garden.mannamila.com/mannamila-web/garden/app.js" },
    querySelectorAll(selector) {
      if (selector === "[data-availability-copy]") return copies;
      if (selector === "[data-availability-kicker]") return kickers;
      if (selector === "[data-get-label]") return labels;
      if (selector === "[data-store-links]") return groups;
      const store = selector.match(/^\[data-store-link="(\w+)"\]$/)?.[1];
      return store ? links.filter((link) => link.dataset.storeLink === store) : [];
    },
    querySelector: (selector) => (selector === "[data-how-it-works]" ? video : null),
    addEventListener: (type, handler) => (listeners[type] = handler),
  };
  const fetched = [];
  const events = [];
  const window = {
    location: { href: "https://garden.mannamila.com/mannamila-web/garden/" },
    scrollY: 0,
    addEventListener() {},
    gtag: gtag ? (...args) => events.push(args) : undefined,
  };
  const fetch = (url) => {
    fetched.push(String(url));
    if (fail) return Promise.reject(new Error("offline"));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(availability) });
  };
  vm.runInNewContext(app, { document, window, fetch, URL, requestAnimationFrame: () => 0 });
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
  const play = () => {
    for (const listener of videoListeners) {
      if (listener.done) continue;
      listener.handler();
      if (listener.once) listener.done = true;
    }
  };
  const click = (link) => listeners.click({ target: { closest: (sel) => (sel === "[data-store-link]" ? link : null) } });
  return { copies, kickers, labels, links, groups, fetched, events, play, click };
};
const ios = "https://apps.apple.com/us/app/mila-garden/id6807175899";
const android = "https://play.google.com/store/apps/details?id=com.mannamila.milagarden";
const states = {
  testing: { android: { state: "testing", storeUrl: null }, ios: { state: "testing", storeUrl: null } },
  iosOnly: { android: { state: "testing", storeUrl: null }, ios: { state: "available", storeUrl: ios } },
  androidOnly: { android: { state: "available", storeUrl: android }, ios: { state: "testing", storeUrl: null } },
  both: { android: { state: "available", storeUrl: android }, ios: { state: "available", storeUrl: ios } },
  untrusted: { android: { state: "available", storeUrl: "https://example.com/x" }, ios: { state: "available", storeUrl: "http://apps.apple.com/x" } },
};
const renderedCopy = [];
for (const [name, availability] of [...Object.entries(states), ["failed", null]]) {
  const run = await runApp({ availability, fail: availability === null });
  assert.equal(run.fetched[0], "https://garden.mannamila.com/mannamila-web/garden/availability.json", "availability.json resolves beside app.js");
  const text = [...run.copies, ...run.kickers, ...run.labels].map((n) => n.textContent);
  assert.ok(text.every(Boolean), `${name}: every availability node gets text`);
  renderedCopy.push(...text);
  const live = run.links.filter((link) => !link.hidden).map((link) => link.dataset.storeLink);
  const expectLive = { testing: [], iosOnly: ["ios", "ios"], androidOnly: ["android", "android"], both: ["ios", "android", "ios", "android"], untrusted: [], failed: [] }[name];
  assert.deepEqual(live, expectLive, `${name}: store buttons shown`);
  assert.equal(run.labels[0].textContent, live.length ? "Get the app" : "App availability", `${name}: header label`);
  if (name === "failed") assert.match(run.copies[0].textContent, /Couldn't check store availability/, "a failed fetch says so");
  if (name === "testing") assert.match(run.copies[0].textContent, /in testing/);
}
// Events: one per store click with its placement; the first play only; nothing breaks without gtag.
{
  const run = await runApp({ availability: states.both });
  for (const link of run.links) run.click(link);
  run.play();
  run.play();
  assert.deepEqual(JSON.parse(JSON.stringify(run.events)), [
    ["event", "store_link_click", { store: "ios", link_location: "hero" }],
    ["event", "store_link_click", { store: "android", link_location: "hero" }],
    ["event", "store_link_click", { store: "ios", link_location: "get" }],
    ["event", "store_link_click", { store: "android", link_location: "get" }],
    ["event", "video_play", { video: "how_it_works" }],
  ]);
  const blocked = await runApp({ availability: states.both, gtag: false });
  blocked.click(blocked.links[0]);
  blocked.play();
  assert.equal(blocked.links[0].hidden, false, "availability works with analytics blocked");
}

const landingCopy = [pageCopy(index), pageCopy(getPage), vtt, ...renderedCopy].join(" ");
const pricing = /\b(?:free|price[sd]?|pricing|cost|costs|\$\s?\d|USD|purchase[sd]?|buy|unlock(?:s|ed)?|subscription|trial|premium|paid|pay|upgrade|in-app)\b/i;
assert.doesNotMatch(landingCopy, pricing, "no pricing wording on the landing page");
const banned = /\b(?:seamless(?:ly)?|effortless(?:ly)?|unlock|elevate[sd]?|empower(?:s|ing)?|journey|powerful|smart|magic(?:al)?|reimagine[sd]?|delve[sd]?|leverage[sd]?|robust|comprehensive|crucial|underscore[sd]?|showcase[sd]?|meticulous(?:ly)?|furthermore|moreover|additionally|AI)\b|\bnot\s+[^.,;<]{1,40},\s+but\b|It['’]s not just/i;
assert.doesNotMatch(landingCopy, banned, "banned words or phrasing on the landing page");
for (const route of routes) {
  const withoutButtonLabel = pageCopy(route.html).split("Share with my AI assistant (ChatGPT, Claude, Gemini, etc.)").join("");
  assert.doesNotMatch(withoutButtonLabel, /—|&mdash;/, `${route.name}: no em dashes in visible copy`);
  assert.doesNotMatch(withoutButtonLabel, banned, `${route.name}: banned AI-trope words or phrasing`);
}
assert.doesNotMatch(index, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, "no emoji");
assert.doesNotMatch(index, /OpenAI|ChatGPT|Claude|Gemini|Anthropic/, "no provider names on the landing page");

// --- Styles. ---
assert.match(styles, /prefers-color-scheme: dark/);
assert.match(styles, /:focus-visible/);
assert.match(styles, /prefers-reduced-motion/);
assert.match(styles, /@media \(max-width: 560px\)/);
assert.doesNotMatch(styles, /@import\b/i);
assert.match(styles, /#fbf7ef/i, "light paper is the app's Cream");
assert.match(styles, /#2e5e3a/i, "accent is the app's LeafGreen");
assert.match(styles, /#14120f/i, "dark paper is the app's NightSoil");
assert.doesNotMatch(styles, /radial-gradient|backdrop-filter|blur\(/i, "no gradient blobs, glow or glass");
assert.doesNotMatch(styles, /url\(\s*["']?https?:/i, "styles must not fetch external resources");
assert.doesNotMatch(styles, /@keyframes|animation:/i);

// --- app.js: fail-safe availability loader with trusted store hosts only. ---
assert.match(app, /TESTING_AVAILABILITY/);
assert.match(app, /normalizePlatform/);
assert.match(app, /play\.google\.com/);
assert.match(app, /apps\.apple\.com/);
assert.match(app, /new URL\("availability\.json"/);
assert.doesNotMatch(app, /fetch\("\/availability\.json"/, "availability.json must not be fetched from the host root");
assert.match(app, /\.catch\(/);
assert.match(app, /in testing/);
assert.match(app, /window\.gtag\("event", "store_link_click"/);
assert.match(app, /window\.gtag\("event", "video_play"/);
assert.doesNotMatch(app, /amplitude|fetch\(\s*["']https?:/i, "app.js makes no off-site request");

// --- Privacy, terms, support. ---
for (const expected of [
  "Mila Garden Privacy Policy",
  "<strong>Allow analytics cookies</strong> and <strong>No thanks</strong>",
  "the site does not load Google's analytics script",
  "Global Privacy Control or Do Not Track signal,</strong> the site treats it as \"No thanks\"",
  "mila-garden-analytics-choice",
  "We count visits to garden.mannamila.com/agents in two separate ways.",
  "those signals apply to this browser script only",
  "<strong>Testing builds</strong> for invited testers",
  "We have not yet published a retention period",
  "<strong>Effective date:</strong> December 23, 2026",
  "MannaMila LLC",
  "support@mannamila.com",
  "72 × 18",
  "US National Weather Service",
  "MET Norway",
  "Wikimedia Commons",
  "Amplitude",
  "random install ID",
  "Share app activity",
  "On Android, iPhone, and iPad, usage sharing is on by default",
  "displays a notice before it collects or sends any event",
  "including build 48, ask first instead",
  "clears events waiting to be sent",
  "Garden Walk analysis is not included in the public app",
  "directly to MannaMila",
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
assert.ok(terms.includes("garden notifications are free"));
assert.doesNotMatch(privacy + terms, /one-time unlock/i);
assert.doesNotMatch(support, /Share note/);
assert.ok(terms.includes("Keep a backup file off your phone"));
assert.ok(support.includes("back camera facing up"));
assert.ok(support.includes("Indoors"));
assert.ok(support.includes("Shake to report a problem"));
assert.ok(support.includes("<strong>Testing builds</strong>"), "support must describe the tester feedback default");
assert.doesNotMatch(privacy, /Its only measurement is the single visit/);
for (const html of [index, getPage, privacy, terms, support]) assert.match(html, /data-cookie-choice>Cookie choice</, "every human page with a footer offers Cookie choice");
assert.match(support, /mailto:support@mannamila\.com/);
for (const [name, html] of [["privacy", privacy], ["terms", terms], ["support", support]]) {
  assert.doesNotMatch(html, /TODO|\{\{/, `${name}: no TODO or template markers`);
}

// --- Agents page: documentation is static HTML, visit script is opt-in. ---
for (const key of ["<code>v</code>", "<code>ts</code>", "<code>g</code>", "<code>s</code>", "<code>u</code>", "<code>xy</code>", "<code>p</code>"]) {
  assert.ok(agents.includes(key), `agents page must document ${key}`);
}
assert.doesNotMatch(agents, /About visits to this page/, "owner 2026-12-10: no visits section on the assistant page; the privacy policy carries it");
assert.match(await read("privacy/index.html"), /counted once a day by our server/, "privacy policy must describe the server-side count of /agents requests");
// Root-absolute so /agents?id=… (the app's slashless link) and /agents/?id=… load the same files.
assert.match(agents, /<script src="\/agents\/link-id\.js" defer><\/script>\s*<script src="\/agents\/track\.js" defer><\/script>/);
assert.match(agents, /<meta name="referrer" content="no-referrer">/, "the assistant page must not pass its id-bearing URL on");
for (const [tag] of agents.matchAll(/<a\b[^>]*href="(?!#)[^"]*"[^>]*>/g)) {
  assert.match(tag, /rel="noreferrer"/, `every outgoing link on the assistant page needs rel="noreferrer": ${tag}`);
}
assert.doesNotMatch(agents, /href="\.\.?\//, "assistant page links must be root-absolute for the slashless URL");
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
assert.ok(totalBytes < 3_000_000, `total site weight must stay under 3 MB (currently ${totalBytes} bytes)`);

// The landing page itself, without the video: the HTML, everything it references
// (stylesheet, scripts, fonts, images, poster) and what app.js fetches.
const landingAssets = new Set(["index.html", "availability.json"]);
for (const [, ref] of index.matchAll(/(?:src|href|poster)="\.\/([^"#?]+)"/g)) {
  if (!ref.endsWith("/") && !ref.endsWith(".mp4")) landingAssets.add(ref);
}
for (const [, ref] of styles.matchAll(/url\("\.\/([^"]+)"\)/g)) landingAssets.add(ref);
let landingBytes = 0;
for (const file of landingAssets) landingBytes += (await stat(join(root, file))).size;
assert.ok(landingBytes < 600_000, `the landing page without the video must stay under 600 KB (currently ${landingBytes} bytes)`);

// --- Shared analytics-retirement contract. ---
const analyticsVerification = spawnSync(process.execPath, [join(root, "../scripts/test-analytics-contract.mjs")], {
  cwd: root,
  encoding: "utf8",
});
if (analyticsVerification.status !== 0) {
  throw new Error(`Analytics verification failed:\n${analyticsVerification.stderr || analyticsVerification.stdout}`);
}
process.stdout.write(analyticsVerification.stdout);

console.log(`Mila Garden site verification passed (${totalBytes} bytes across the public tree; landing page ${landingBytes} bytes without the video).`);
