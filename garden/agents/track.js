// Mila Garden — one first-party visit event for the assistant page.
// When /agents is opened in a browser with a well-formed share id, send ONE
// event to Amplitude's HTTP V2 API. No SDK, no cookies, no browser storage.
// Sends nothing when: the id is missing or malformed, the browser signals
// Do Not Track or Global Privacy Control, or the API key is the placeholder.
// Depends on link-id.js (window.MilaLinkId), loaded before this file.
(function () {
  "use strict";

  var PLACEHOLDER = "REPLACE_WITH_AMPLITUDE_KEY";
  var ENDPOINT = "https://api2.amplitude.com/2/httpapi";

  var nav = window.navigator || {};
  if (nav.doNotTrack === "1" || nav.globalPrivacyControl === true) return;

  var reader = window.MilaLinkId;
  if (!reader) return;

  var raw;
  try {
    raw = new URLSearchParams(window.location.search).get("id");
  } catch (error) {
    return;
  }
  var parsed = reader.parseLinkId(raw);
  if (!parsed) return;

  var referrerHost = "none";
  try {
    if (document.referrer) referrerHost = new URL(document.referrer).host || "none";
  } catch (error) {
    referrerHost = "none";
  }

  var now = new Date();
  var utcDate = now.toISOString().slice(0, 10);

  fetch("../site-config.json", { cache: "no-store" })
    .then(function (response) {
      if (!response.ok) throw new Error("site configuration unavailable");
      return response.json();
    })
    .then(function (config) {
      var key = config && config.amplitudeApiKey;
      if (typeof key !== "string" || key === "" || key === PLACEHOLDER) return;
      return fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        keepalive: true,
        body: JSON.stringify({
          api_key: key,
          events: [
            {
              event_type: "assistant_link_opened",
              device_id: "link-" + parsed.shareId,
              insert_id: parsed.shareId + "-" + utcDate,
              time: now.getTime(),
              platform: "Web",
              event_properties: {
                share_id: parsed.shareId,
                id_version: parsed.version,
                has_id: true,
                referrer_host: referrerHost,
                page: "agents",
              },
            },
          ],
        }),
      });
    })
    .catch(function () {
      // A visit that cannot be counted changes nothing on the page.
    });
})();
