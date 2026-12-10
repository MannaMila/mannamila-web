// Mila Garden — structural reader for the id in a shared assistant link:
//   https://garden.mannamila.com/agents?id=mg1.<random>.<part>.<part>
// It checks the shape only and returns the version and the 16-hex random
// part (the same value the app's usage event carries as share_id).
// The rest of the id is opaque here; it is checked on the server.
// Classic script: defines window.MilaLinkId in a browser, module.exports in Node.
(function (root) {
  "use strict";
  var PATTERN = /^mg1\.([0-9a-f]{16})\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{11}$/;
  function parseLinkId(value) {
    if (typeof value !== "string") return null;
    var match = PATTERN.exec(value);
    return match ? { version: "mg1", shareId: match[1] } : null;
  }
  if (typeof module === "object" && module.exports) module.exports = { parseLinkId: parseLinkId };
  else root.MilaLinkId = { parseLinkId: parseLinkId };
})(typeof window === "object" ? window : this);
