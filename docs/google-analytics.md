# Google Analytics

## Status by product site

| Site | Analytics | Loader every HTML route must include | Since |
| --- | --- | --- | --- |
| `lean.mannamila.com` | **GA4** (proof opens, step selections, goal views) | `analytics.js` | 2026-11-30 |
| `squash.mannamila.com` | **GA4 live** (page views, scrolls, outbound clicks, one custom event) | `analytics.js` | 2026-11-06 |
| `skald.mannamila.com` | Retired | `retire-analytics.js` | 2026-07-28 |
| `inspire.mannamila.com` | Retired | `retire-analytics.js` | 2026-07-28 |
| `garden.mannamila.com` | **GA4** (page views, store-button clicks, video plays) on every route except `/agents/`, which has only its first-party Amplitude visit event | `analytics.js` (`404.html` loads it root-relative; `/agents/` loads none) | 2026-12-10 |

`scripts/test-analytics-contract.mjs` enforces one mode per site and discovers routes
from the source trees, so a new HTML route fails verification unless it follows its
site's contract. Run it for one site with `--site squash`.

The main MannaMila Google Site has a separate native Analytics setting that this
repository does not control. It was switched off in the Google Sites editor on
2026-07-28; recheck it as separate live evidence.

## Ownership

- Google account: `assaf@mannamila.com`
- Analytics account: `MannaMila`
- GA4 property: `MannaMila Websites`
- Web stream: `MannaMila.com websites`
- Measurement ID: `G-E0E4FPDPTB`
- Stream ID: `15334583978`

The measurement ID and stream ID are public identifiers, not secrets. The property was
left in place when the product sites retired the tag in July 2026; the Squash loader
re-uses it, so historical July data and new November data sit in one property.

## Mila Squash GA4 contract

`squash/analytics.js`:

1. runs only when `location.hostname` is exactly `squash.mannamila.com`. Localhost,
   `mannamila.github.io` previews, embeds and the sibling product sites never load the
   tag or create a data layer;
2. configures `G-E0E4FPDPTB` with `allow_google_signals: false`,
   `allow_ad_personalization_signals: false`, `cookie_flags: "SameSite=Lax;Secure"` and
   `cookie_domain: "squash.mannamila.com"`. The cookie is scoped to the Squash host on
   purpose: Skald and Inspire still run the retirement script, which expires `_ga*`
   cookies set on the shared `mannamila.com` domain;
3. appends exactly one `async` Google tag script and writes no cookies itself.

`squash/app.js` sends one custom event, `alpha_request_click`, with a `link_location`
of the page section, when a visitor clicks a Meta alpha request link. No personal
data, URL parameter or form content is sent. Never place an email address, phone
number, name, or other personal data in a URL or Analytics event.

The privacy policy at `/privacy/#website` discloses the measurement, the cookie scope,
the disabled advertising features and the opt-out routes. Keep that section in step
with the loader. Consent handling remains a public-policy decision; do not claim legal
compliance based only on this technical configuration.

Enhanced measurement (page views, scrolls, outbound clicks, file downloads) is a
stream setting in the Analytics admin, not in this repository.

## Skald and Inspire retirement contract

Those sources contain no GA measurement ID, Google tag loader, `gtag` initialization
or analytics-cookie configuration, and ship no `analytics.js`. Every HTML route loads
the identical `retire-analytics.js`, which on a `mannamila.com` hostname expires any
observable `_ga` and `_ga_*` cookie at `Path=/` as a host cookie and with
`Domain=mannamila.com`, makes no network request and creates no identifier. It does
nothing on localhost or the preview host. Browser JavaScript cannot remove HttpOnly
cookies or cookies on another registrable domain, so the routine is best effort.

## Mila Garden GA4 contract and the `/agents` exception

Mila Garden uses the Squash GA4 contract: `garden/analytics.js` is Squash's
loader with the hostname `garden.mannamila.com` (same property, MannaMila
Websites, `G-E0E4FPDPTB`; Google Signals and ad personalization off; host-scoped
cookie). Every human route loads it: `/`, `/get/`, `/privacy/`, `/terms/`,
`/support/` and `404.html` (root-relative). `garden/app.js` sends two events
when the loader is active: `store_link_click` (`store`: `ios` or `android`,
`link_location`: the page section) and `video_play` (`video`: `how_it_works`,
first play only). Promotion removes the old `retire-analytics.js` from the
deployment.

`/agents/` is the per-route exception, declared in
`scripts/test-analytics-contract.mjs` as `noAnalyticsPages`: it is read by chat
assistants and promises minimal tracking, so it loads no Google Analytics and no
retirement script. No other page links to it; the private Worker answers 404
unless the link carries an id the app made. Its only measurement:

The Mila Garden app's "Share with my AI assistant" text links to
`https://garden.mannamila.com/agents?id=<id>`. The app already sends an
`assistant_share` usage event whose `share_id` is the id's random part, so a
visit to the page is the only way to learn whether shared gardens are opened.
`garden/agents/track.js` therefore sends one `assistant_link_opened` event to
Amplitude's HTTP V2 API (`https://api2.amplitude.com/2/httpapi`) when the page
opens in a browser with a structurally valid id:

- `device_id` is `link-` plus the id's random part, and `insert_id` is that
  random part plus the UTC date, so same-day reloads are counted once;
- properties are `share_id`, `id_version`, `has_id`, `referrer_host` (host
  only, or `none`) and `page`;
- it uses `fetch` with `keepalive` and `credentials: "omit"`; no SDK, no
  cookies, no `localStorage` or other storage;
- it sends nothing without an id, with a malformed id, under Do Not Track or
  Global Privacy Control, or while `garden/site-config.json` holds the
  placeholder key (and `garden/verify-site.mjs` fails on the placeholder).

Assistants that fetch the page as text run no script and are not counted. The
page and the privacy policy say so. This is not Google Analytics, and
`scripts/test-analytics-contract.mjs` allows it only for that file, loaded only
by `garden/agents/index.html`; every other route and script on every site must
not contact Amplitude.

## Verification

Source and promotion tests:

```sh
node scripts/test-analytics-contract.mjs
node squash/verify-site.mjs
node skald/verify-site.mjs
node inspire/verify-site.mjs
node garden/verify-site.mjs
node scripts/test-promote-squash.mjs
node scripts/test-promote-skald.mjs
node scripts/test-promote-inspire.mjs
node scripts/test-promote-garden.mjs
```

After a Squash deployment, in a clean browser profile:

1. every documented route (`/`, `/list/`, `/privacy/`, `/support/`,
   `/waitlist-privacy/`) returns HTTP 200 over HTTPS;
2. `analytics.js` returns 200 and `retire-analytics.js` returns 404;
3. the Network panel shows one request to
   `googletagmanager.com/gtag/js?id=G-E0E4FPDPTB` and collection requests to a
   `google-analytics.com` or regional `analytics.google.com` endpoint;
4. a `_ga` cookie exists for `squash.mannamila.com` only, not for `.mannamila.com`;
5. the visit appears in Analytics **Reports → Realtime** for the property before
   collection is declared live. Initial processing can lag even when the request is
   correct.

After a Garden deployment, run the Squash checks above for `garden.mannamila.com`
on `/`, `/get/`, `/privacy/`, `/terms/` and `/support/`. Opening
`/agents/?id=<a real share id>` must show no Google request and exactly one POST
to `api2.amplitude.com/2/httpapi`.

After a Skald or Inspire deployment, confirm the opposite: no request to
`googletagmanager.com` or `google-analytics.com`, `analytics.js` returns 404, and no
`_ga*` cookie remains after loading a route.

Treat source tests, deployed-file parity, browser network evidence and the Analytics
Realtime report as distinct evidence. A green source test does not prove that an older
deployment has been replaced.

## Lean proof notebook

The static reader uses the shared Websites stream and a host-scoped cookie on `lean.mannamila.com`. It records `proof_open` by catalog ID and topic, `proof_step_select` by proof and step number, and `proof_goal_view` when the goal disclosure opens. The production footer explains the measurement. The local editor and static preview hosts do not initialize GA.
