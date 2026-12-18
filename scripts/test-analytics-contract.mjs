#!/usr/bin/env node

// Per-site analytics contract.
//
// - "retire" sites (Skald, Inspire) ship no Google Analytics. Every HTML route loads only
//   retire-analytics.js, which expires legacy _ga cookies and makes no network request.
//   One exception on Skald (owner decision 2026-12-18): the home page, /get/ and the updates
//   journal also load site-analytics.js, a GA4 loader that sends nothing for European
//   visitors or when Global Privacy Control or Do Not Track is set. No other Skald route
//   may load it, and no other Skald file may carry Google Analytics code.
// - "ga4" sites (Mila Squash since 2026-11-06, Mila Garden since 2026-12-10) load exactly one hostname-gated GA4 loader,
//   analytics.js, on every HTML route, with Google Signals and ad personalization off and
//   a host-scoped cookie. Nothing else on the site may initialize analytics or write cookies.
// - Per-route exceptions on Mila Garden: agents/index.html (read by chat assistants) loads
//   no Google Analytics and no retirement script; its only measurement is agents/track.js,
//   one first-party visit event to Amplitude's HTTP API (no SDK, no cookies, no storage),
//   and no other page may load that script. No other file on any site may contact Amplitude.
//   404.html is served at any depth, so it loads analytics.js from the site root.

import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const allSites = [
  {
    sourcePath: "skald",
    hostname: "skald.mannamila.com",
    mode: "retire",
    consentGatedLoader: {
      file: "site-analytics.js",
      measurementId: "G-K0V3J9TLBF",
      pages: ["index.html", "get/index.html", "updates/index.html"],
    },
  },
  { sourcePath: "squash", hostname: "squash.mannamila.com", mode: "ga4", measurementId: "G-E0E4FPDPTB" },
  { sourcePath: "inspire", hostname: "inspire.mannamila.com", mode: "retire" },
  {
    sourcePath: "garden",
    hostname: "garden.mannamila.com",
    mode: "ga4",
    measurementId: "G-E0E4FPDPTB",
    // The single Amplitude visit script and the one page allowed to load it.
    amplitudeVisit: { script: "agents/track.js", page: "agents/index.html" },
    // Routes that load no Google Analytics at all (and no retirement script).
    noAnalyticsPages: ["agents/index.html"],
    // A 404 page is served at any depth, so it loads its site loader from the root.
    rootRelativeLoaderPages: ["404.html"],
    // Garden only: consent mode denied by default, the Google tag requested only after
    // "Allow analytics cookies", GPC/DNT as "No thanks", never on /agents, and no query
    // string in page_location or page_referrer.
    consent: { storageKey: "mila-garden-analytics-choice" },
  },
];
const args = process.argv.slice(2);
assert.ok(
  args.length === 0 || (args.length === 2 && args[0] === "--site"),
  "usage: test-analytics-contract.mjs [--site skald|squash|inspire|garden]",
);
const sites = args.length === 0 ? allSites : allSites.filter((site) => site.sourcePath === args[1]);
assert.ok(sites.length > 0, "unknown product site");

const forbiddenAnalyticsSource =
  /\bG-[A-Z0-9]{8,}\b|googletagmanager|google-analytics|\bgtag\b|cookie_domain/i;
// Non-loader scripts on a GA4 site may call window.gtag for an event, but must not carry
// a measurement ID, a tag loader, or cookie configuration of their own.
const forbiddenOutsideLoader = /\bG-[A-Z0-9]{8,}\b|googletagmanager|google-analytics|cookie_domain/i;
const toPosix = (path) => path.split(sep).join("/");
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A site's top-level docs/ folder holds review material that promotion never
// publishes (it is not among any promote script's public roots).
const unpublishedTopLevel = new Set(["docs"]);

const walkFiles = async (root, current = root) => {
  const files = [];
  for (const entry of await readdir(current, { withFileTypes: true })) {
    if (current === root && entry.isDirectory() && unpublishedTopLevel.has(entry.name)) continue;
    const absolute = join(current, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(root, absolute)));
    else if (entry.isFile()) files.push(toPosix(relative(root, absolute)));
  }
  return files.sort();
};

const loaderTag = (pagePath, loaderPath, rootRelative = false) => {
  const reference = toPosix(relative(dirname(pagePath), loaderPath));
  const htmlReference = rootRelative
    ? `/${toPosix(relative(dirname(loaderPath), loaderPath))}`
    : reference.includes("/") ? reference : `./${reference}`;
  return new RegExp(`<script\\s+src=["']${escapeRegExp(htmlReference)}["']\\s+defer></script>`);
};

// Every site: no page loads an Amplitude SDK or calls it inline, and no script but the
// site's declared visit script mentions Amplitude. The visit script itself uses only the
// HTTP V2 API with keepalive, omits credentials, honours DNT and GPC, refuses the
// placeholder key, and touches no cookies or storage.
const verifierFiles = new Set(["verify-site.mjs", "verify-feedback-render.mjs"]);
const verifyAmplitudeException = async (site, root, files) => {
  const visit = site.amplitudeVisit ?? null;
  for (const page of files.filter((file) => file.endsWith(".html"))) {
    const html = await readFile(join(root, page), "utf8");
    assert.equal(
      /<script\b[^>]*src=["'][^"']*track\.js["']/.test(html),
      visit !== null && page === visit.page,
      `${site.sourcePath}/${page}: only the declared page may load the visit script`,
    );
    assert.doesNotMatch(html, /<script\b[^>]*src=["'][^"']*amplitude/i, `${site.sourcePath}/${page} must not load an Amplitude SDK`);
    assert.doesNotMatch(html, /api2?\.amplitude\.com|amplitude\.getInstance|amplitude\.init/i, `${site.sourcePath}/${page} must not call Amplitude inline`);
  }
  for (const file of files.filter((name) => /\.(?:js|mjs)$/.test(name) && !verifierFiles.has(name))) {
    const source = await readFile(join(root, file), "utf8");
    if (visit !== null && file === visit.script) {
      assert.match(source, /"https:\/\/api2\.amplitude\.com\/2\/httpapi"/, "the visit script uses only the HTTP V2 API");
      assert.equal([...source.matchAll(/https?:\/\//g)].length, 1, "the visit script contacts exactly one off-site URL");
      assert.match(source, /keepalive:\s*true/);
      assert.match(source, /credentials:\s*"omit"/);
      assert.match(source, /doNotTrack/);
      assert.match(source, /globalPrivacyControl/);
      assert.match(source, /REPLACE_WITH_AMPLITUDE_KEY/);
      assert.doesNotMatch(
        source,
        /document\.cookie|localStorage|sessionStorage|indexedDB|sendBeacon|createElement|importScripts|import\s*\(|cdn\.amplitude|@amplitude|amplitude\.(?:init|getInstance|track)/,
        "the visit script must use no SDK, cookies or browser storage",
      );
    } else {
      assert.doesNotMatch(source, /amplitude/i, `${site.sourcePath}/${file} must not contact Amplitude`);
    }
  }
};

const verifyRetireSite = async (site, root, files) => {
  const htmlPages = files.filter((file) => file.endsWith(".html"));
  const javascriptFiles = files.filter((file) => file.endsWith(".js"));
  const retirementLoaderPath = join(root, "retire-analytics.js");
  const retirementLoader = await readFile(retirementLoaderPath, "utf8");
  const gated = site.consentGatedLoader;

  assert.ok(htmlPages.length > 0, `${site.sourcePath} must expose at least one HTML route`);
  await assert.rejects(
    access(join(root, "analytics.js")),
    `${site.sourcePath} must not ship a dormant analytics loader`,
  );

  for (const page of htmlPages) {
    const pagePath = join(root, page);
    const html = await readFile(pagePath, "utf8");
    assert.doesNotMatch(html, forbiddenAnalyticsSource, `${site.sourcePath}/${page} must not initialize analytics`);
    assert.doesNotMatch(html, /document\.cookie\s*=/, `${site.sourcePath}/${page} must not contain inline cookie-writing code`);
    assert.match(
      html,
      loaderTag(pagePath, retirementLoaderPath, (site.rootRelativeLoaderPages ?? []).includes(page)),
      `${site.sourcePath}/${page} must retire legacy GA cookies with retire-analytics.js`,
    );
    if (gated) {
      const loads = loaderTag(pagePath, join(root, gated.file)).test(html);
      assert.equal(
        loads,
        gated.pages.includes(page),
        `${site.sourcePath}/${page}: ${gated.file} is loaded by ${gated.pages.join(", ")} and by no other route`,
      );
      assert.equal(
        html.split(gated.file).length - 1,
        loads ? 1 : 0,
        `${site.sourcePath}/${page} may reference ${gated.file} once at most`,
      );
    }
  }

  await verifyAmplitudeException(site, root, files);

  for (const file of javascriptFiles) {
    const source = await readFile(join(root, file), "utf8");
    if (gated && file === gated.file) {
      assert.ok(source.includes(`const GA_ID="${gated.measurementId}";`), `${file} must configure ${gated.measurementId}`);
      for (const required of [
        "navigator.globalPrivacyControl",
        "navigator.doNotTrack==='1'",
        "zone.indexOf('europe/')===0||zone.indexOf('etc/')===0",
        "const ANALYTICS_ON=analyticsAllowed();",
        "function track(name,params){if(ANALYTICS_ON)gtag('event',name,params)}",
        "ad_storage:'denied'",
        "cookie_prefix:'skm'",
        "cookie_domain:'none'",
        "allow_google_signals:false",
        "allow_ad_personalization_signals:false",
      ]) {
        assert.ok(source.includes(required), `${site.sourcePath}/${file} must keep: ${required}`);
      }
      assert.equal(
        [...source.matchAll(/googletagmanager\.com/g)].length,
        1,
        `${site.sourcePath}/${file} must append exactly one Google tag`,
      );
      assert.doesNotMatch(source, /document\.cookie|localStorage|sessionStorage|sendBeacon|\bfetch\s*\(/);
      continue;
    }
    assert.doesNotMatch(source, forbiddenAnalyticsSource, `${site.sourcePath}/${file} must not contain Google Analytics code`);
    if (file !== "retire-analytics.js") {
      assert.doesNotMatch(source, /document\.cookie\s*=/, `${site.sourcePath}/${file} must not write browser cookies`);
    }
  }

  assert.match(retirementLoader, /document\.cookie/);
  assert.match(retirementLoader, /Max-Age=0/);
  assert.match(retirementLoader, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
  assert.doesNotMatch(retirementLoader, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|createElement/);
  assert.equal(
    [...retirementLoader.matchAll(/document\.cookie\s*=/g)].length,
    2,
    `${site.sourcePath}/retire-analytics.js may only write the host and shared-domain expirations`,
  );

  const cookieWrites = [];
  const document = {};
  Object.defineProperty(document, "cookie", {
    get: () => "_ga=legacy; session=keep; _ga_TEST=legacy-stream; _gid=keep",
    set: (value) => cookieWrites.push(value),
  });
  vm.runInNewContext(retirementLoader, { document, window: { location: { hostname: site.hostname } } });

  assert.deepEqual(
    cookieWrites.map((value) => value.split("=")[0]),
    ["_ga", "_ga", "_ga_TEST", "_ga_TEST"],
    `${site.hostname} must expire only the legacy GA4 cookie names it can observe`,
  );
  for (const write of cookieWrites) {
    assert.match(write, /^_ga(?:_[A-Za-z0-9]+)?=;/);
    assert.match(write, /Max-Age=0/);
    assert.match(write, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
    assert.match(write, /Path=\//);
    assert.match(write, /Secure/);
  }
  assert.equal(
    cookieWrites.filter((value) => /Domain=mannamila\.com/.test(value)).length,
    2,
    `${site.hostname} must expire the shared-domain copy of each observable GA cookie`,
  );

  const previewCookieWrites = [];
  const previewDocument = {};
  Object.defineProperty(previewDocument, "cookie", {
    get: () => "_ga=preview",
    set: (value) => previewCookieWrites.push(value),
  });
  vm.runInNewContext(retirementLoader, {
    document: previewDocument,
    window: { location: { hostname: "mannamila.github.io" } },
  });
  assert.deepEqual(previewCookieWrites, [], "preview hosts must not mutate cookies");
};

const runLoader = (source, hostname, options = {}) => {
  const appended = [];
  const created = [];
  const cookieWrites = [];
  const listeners = [];
  const makeElement = (tag) => {
    const element = {
      tag,
      hidden: false,
      children: [],
      attributes: {},
      setAttribute(name, value) {
        element.attributes[name] = value;
      },
      append(...nodes) {
        element.children.push(...nodes);
      },
      addEventListener(type, handler) {
        element.handlers = { ...(element.handlers ?? {}), [type]: handler };
      },
      focus() {},
    };
    return element;
  };
  const bodyNodes = [];
  const choiceLinks = (options.choiceLinks ?? 0) > 0 ? Array.from({ length: options.choiceLinks }, () => makeElement("button")) : [];
  const document = {
    readyState: "complete",
    referrer: options.referrer ?? "",
    createElement(tag) {
      const element = makeElement(tag);
      created.push(element);
      return element;
    },
    head: { append: (...nodes) => appended.push(...nodes) },
    body: { append: (...nodes) => bodyNodes.push(...nodes) },
    addEventListener: (type, handler) => listeners.push([type, handler]),
    querySelectorAll: (selector) => (selector === "[data-cookie-choice]" ? choiceLinks : []),
  };
  Object.defineProperty(document, "cookie", {
    get: () => options.cookie ?? "",
    set: (value) => {
      if (!options.allowCookieExpiry) throw new Error("the GA4 loader must not write cookies directly");
      cookieWrites.push(value);
    },
  });
  const store = new Map(Object.entries(options.storage ?? {}));
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
  const window = {
    location: { hostname, pathname: options.pathname ?? "/" },
    navigator: options.navigator ?? {},
    localStorage,
  };
  vm.runInNewContext(source, { document, window, Date, URL, String });
  const line = bodyNodes.find((node) => node.className === "cookie-line");
  const buttons = (line?.children ?? []).filter((node) => node.tag === "button");
  const press = (label) => buttons.find((node) => node.textContent === label).handlers.click();
  return { window, appended, created, cookieWrites, store, line, press, choiceLinks };
};

const verifyConsentLoader = (site, loader) => {
  const { storageKey } = site.consent;
  const tagSrc = `https://www.googletagmanager.com/gtag/js?id=${site.measurementId}`;
  const layer = (run) => JSON.parse(JSON.stringify((run.window.dataLayer ?? []).map((entry) => Array.from(entry))));
  const expectNoTag = (run, why) =>
    assert.equal(run.appended.length, 0, `${site.sourcePath}: ${why} must not request the Google tag`);

  // First visit: consent default denied before js/config, no tag, the line is shown.
  const first = runLoader(loader, site.hostname, { pathname: "/", choiceLinks: 1 });
  const entries = layer(first);
  assert.deepEqual(entries[0], [
    "consent",
    "default",
    { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" },
  ], "consent default must be all denied and come first");
  assert.equal(entries[1]?.[0], "js");
  assert.equal(entries[2]?.[0], "config");
  assert.equal(entries[2]?.[1], site.measurementId);
  assert.equal(entries[2]?.[2]?.allow_google_signals, false);
  assert.equal(entries[2]?.[2]?.allow_ad_personalization_signals, false);
  assert.equal(entries[2]?.[2]?.cookie_domain, site.hostname);
  assert.equal(entries[2]?.[2]?.page_location, `https://${site.hostname}/`);
  expectNoTag(first, "a first visit before any choice");
  assert.ok(first.line && first.line.hidden === false, "the cookie line must show on a first visit");
  assert.equal(first.line.attributes.role, "region", "the cookie line is a plain region, not a dialog");

  // Allow: consent update granted, the tag once, the choice remembered, the line hidden.
  first.press("Allow analytics cookies");
  assert.equal(first.store.get(storageKey), "granted");
  assert.deepEqual(layer(first).at(-1), ["consent", "update", { analytics_storage: "granted" }]);
  assert.equal(first.appended.length, 1);
  assert.equal(first.appended[0].src, tagSrc);
  assert.equal(first.appended[0].async, true);
  assert.equal(first.line.hidden, true);

  // No thanks: nothing requested, remembered, line hidden.
  const refused = runLoader(loader, site.hostname, { pathname: "/" });
  refused.press("No thanks");
  assert.equal(refused.store.get(storageKey), "denied");
  expectNoTag(refused, "No thanks");
  assert.equal(refused.line.hidden, true);

  // Remembered answers: no line; granted loads the tag, denied does not.
  const back = runLoader(loader, site.hostname, { storage: { [storageKey]: "granted" } });
  assert.equal(back.appended.length, 1, "a remembered Allow loads the tag");
  assert.equal(back.line.hidden, true, "an answered choice never shows the line again");
  const backNo = runLoader(loader, site.hostname, { storage: { [storageKey]: "denied" }, choiceLinks: 1 });
  expectNoTag(backNo, "a remembered No thanks");
  assert.equal(backNo.line.hidden, true);
  // The Cookie choice link shows the line again; withdrawing expires _ga cookies.
  backNo.choiceLinks[0].handlers.click({ preventDefault() {} });
  assert.equal(backNo.line.hidden, false, "Cookie choice must show the line again");
  const withdraw = runLoader(loader, site.hostname, {
    storage: { [storageKey]: "granted" },
    cookie: "_ga=GA1.1.1; _ga_E0E4FPDPTB=GS1.1; other=1",
    allowCookieExpiry: true,
  });
  withdraw.press("No thanks");
  assert.equal(withdraw.store.get(storageKey), "denied");
  assert.deepEqual(layer(withdraw).at(-1), ["consent", "update", { analytics_storage: "denied" }]);
  assert.deepEqual(
    withdraw.cookieWrites.map((value) => value.split("=")[0]),
    ["_ga", "_ga_E0E4FPDPTB"],
    "withdrawal expires only the Google Analytics cookies",
  );
  for (const write of withdraw.cookieWrites) {
    assert.match(write, new RegExp(`=; Max-Age=0; Path=/; Domain=${escapeRegExp(site.hostname)};`));
  }

  // GPC and DNT count as No thanks without asking, even over a stored Allow.
  for (const navigator of [{ globalPrivacyControl: true }, { doNotTrack: "1" }]) {
    const signal = runLoader(loader, site.hostname, { navigator, storage: { [storageKey]: "granted" } });
    expectNoTag(signal, `${JSON.stringify(navigator)}`);
    assert.equal(signal.line.hidden, true, "a privacy signal must not ask");
  }

  // Never on the assistant page or with an id in the path; no query in URLs sent.
  for (const pathname of ["/agents", "/agents/", "/agents/index.html", "/AGENTS/x", "/x/id=abc"]) {
    const run = runLoader(loader, site.hostname, { pathname, storage: { [storageKey]: "granted" } });
    assert.equal(run.window.dataLayer, undefined, `${pathname} must not start analytics`);
    assert.equal(run.created.length, 0, `${pathname} must not create anything`);
  }
  const fromShare = runLoader(loader, site.hostname, {
    pathname: "/privacy/",
    referrer: "https://garden.mannamila.com/agents/?id=mg1.abc.def.ghi#x",
    storage: { [storageKey]: "granted" },
  });
  const config = layer(fromShare).find((entry) => entry[0] === "config")[2];
  assert.equal(config.page_location, `https://${site.hostname}/privacy/`);
  assert.equal(config.page_referrer, `https://${site.hostname}/agents/`);
  for (const referrer of ["https://example.com/?id=1", "https://example.com/p/id=2", "not a url", ""]) {
    const run = runLoader(loader, site.hostname, { referrer });
    const value = layer(run).find((entry) => entry[0] === "config")[2].page_referrer;
    assert.doesNotMatch(value, /id=|\?/, `referrer ${referrer} must be sent without its query`);
  }
  assert.doesNotMatch(JSON.stringify(layer(fromShare)), /id=/, "no id= may reach the data layer");
};

const verifyGa4Site = async (site, root, files) => {
  const htmlPages = files.filter((file) => file.endsWith(".html"));
  const javascriptFiles = files.filter((file) => file.endsWith(".js"));
  const loaderPath = join(root, "analytics.js");
  const loader = await readFile(loaderPath, "utf8");

  assert.ok(htmlPages.length > 0, `${site.sourcePath} must expose at least one HTML route`);
  await assert.rejects(
    access(join(root, "retire-analytics.js")),
    `${site.sourcePath} must not ship the retirement script beside a live GA4 loader`,
  );

  for (const page of htmlPages) {
    const pagePath = join(root, page);
    const html = await readFile(pagePath, "utf8");
    assert.doesNotMatch(html, forbiddenAnalyticsSource, `${site.sourcePath}/${page} must not inline analytics; use analytics.js`);
    assert.doesNotMatch(html, /document\.cookie\s*=/, `${site.sourcePath}/${page} must not contain inline cookie-writing code`);
    assert.doesNotMatch(html, /retire-analytics\.js/, `${site.sourcePath}/${page} must not load the retirement script`);
    if ((site.noAnalyticsPages ?? []).includes(page)) {
      assert.doesNotMatch(html, /<script\b[^>]*src=["'][^"']*analytics\.js["']/, `${site.sourcePath}/${page} must load no analytics loader`);
      continue;
    }
    assert.match(
      html,
      loaderTag(pagePath, loaderPath, (site.rootRelativeLoaderPages ?? []).includes(page)),
      `${site.sourcePath}/${page} must load analytics.js with defer`,
    );
    assert.equal(
      [...html.matchAll(/<script\s+src=["'][^"']*analytics\.js["']/g)].length,
      1,
      `${site.sourcePath}/${page} must load the analytics loader exactly once`,
    );
  }

  for (const file of javascriptFiles) {
    if (file === "analytics.js") continue;
    const source = await readFile(join(root, file), "utf8");
    assert.doesNotMatch(source, forbiddenOutsideLoader, `${site.sourcePath}/${file} must not carry its own analytics configuration`);
    assert.doesNotMatch(source, /document\.cookie\s*=/, `${site.sourcePath}/${file} must not write browser cookies`);
  }

  const idMatches = [...loader.matchAll(/\bG-[A-Z0-9]{8,}\b/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(idMatches)], [site.measurementId], `${site.sourcePath}/analytics.js must use only ${site.measurementId}`);
  assert.match(loader, /allow_google_signals:\s*false/, "Google Signals must be off");
  assert.match(loader, /allow_ad_personalization_signals:\s*false/, "ad personalization must be off");
  assert.match(loader, new RegExp(`cookie_domain:\\s*"${escapeRegExp(site.hostname)}"`), "the GA cookie must be scoped to the product host");
  assert.match(loader, new RegExp(`hostname !== "${escapeRegExp(site.hostname)}"`), "the loader must be gated to the production hostname");
  if (site.consent) {
    assert.doesNotMatch(loader, /\bfetch\s*\(|XMLHttpRequest|sendBeacon/, "the loader makes no request of its own");
    verifyConsentLoader(site, loader);
    for (const hostname of ["mannamila.github.io", "localhost", "127.0.0.1", "skald.mannamila.com", "mannamila.com"]) {
      const other = runLoader(loader, hostname);
      assert.equal(other.created.length, 0, `${hostname} must not load the Google tag`);
      assert.equal(other.window.dataLayer, undefined, `${hostname} must not create a data layer`);
    }
    return;
  }
  assert.doesNotMatch(loader, /document\.cookie|\bfetch\s*\(|XMLHttpRequest|sendBeacon/, "the loader only configures gtag and appends the Google tag");

  const production = runLoader(loader, site.hostname);
  const dataLayer = (production.window.dataLayer ?? []).map((entry) => Array.from(entry));
  assert.equal(dataLayer[0]?.[0], "js", "the loader must stamp the data layer before configuring");
  assert.equal(dataLayer[1]?.[0], "config");
  assert.equal(dataLayer[1]?.[1], site.measurementId);
  assert.equal(dataLayer[1]?.[2]?.allow_google_signals, false);
  assert.equal(dataLayer[1]?.[2]?.allow_ad_personalization_signals, false);
  assert.equal(dataLayer[1]?.[2]?.cookie_domain, site.hostname);
  assert.equal(production.appended.length, 1, "the loader appends exactly one script tag");
  assert.equal(production.appended[0].tag, "script");
  assert.equal(production.appended[0].async, true);
  assert.equal(
    production.appended[0].src,
    `https://www.googletagmanager.com/gtag/js?id=${site.measurementId}`,
    "the Google tag must be requested for the configured measurement ID",
  );

  for (const hostname of ["mannamila.github.io", "localhost", "127.0.0.1", "skald.mannamila.com", "mannamila.com"]) {
    const other = runLoader(loader, hostname);
    assert.equal(other.created.length, 0, `${hostname} must not load the Google tag`);
    assert.equal(other.window.dataLayer, undefined, `${hostname} must not create a data layer`);
  }
};

for (const site of sites) {
  const root = join(repoRoot, site.sourcePath);
  const files = await walkFiles(root);
  if (site.mode === "ga4") await verifyAmplitudeException(site, root, files);
  if (site.mode === "retire") await verifyRetireSite(site, root, files);
  else if (site.mode === "ga4") await verifyGa4Site(site, root, files);
  else throw new Error(`unknown analytics mode for ${site.sourcePath}`);
  console.log(`${site.hostname}: ${site.mode} analytics contract passed.`);
}

console.log("MannaMila analytics contract tests passed.");
