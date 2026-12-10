// Mila Garden — release-aware landing behavior, copied from the inspire site:
// availability copy, trusted store links, and a header shadow. No analytics,
// no forms, no scroll-reveal animation.

const REVIEW_AVAILABILITY = Object.freeze({
  play: { state: "review", storeUrl: null },
  appstore: { state: "review", storeUrl: null },
  lastVerifiedAt: null,
});

const platformRules = {
  play: {
    hostname: "play.google.com",
    pathPrefix: "/store/apps",
  },
  appstore: {
    hostname: "apps.apple.com",
    pathPrefix: "/",
  },
};

const normalizePlatform = (platform, name) => {
  if (!platform || platform.state !== "available") {
    return REVIEW_AVAILABILITY[name];
  }

  try {
    const url = new URL(platform.storeUrl);
    const rules = platformRules[name];
    const trusted =
      url.protocol === "https:" &&
      url.hostname === rules.hostname &&
      url.pathname.startsWith(rules.pathPrefix);

    return trusted
      ? { state: "available", storeUrl: url.toString() }
      : REVIEW_AVAILABILITY[name];
  } catch {
    return REVIEW_AVAILABILITY[name];
  }
};

const normalizeAvailability = (value) => ({
  play: normalizePlatform(value?.play, "play"),
  appstore: normalizePlatform(value?.appstore, "appstore"),
  lastVerifiedAt: typeof value?.lastVerifiedAt === "string" ? value.lastVerifiedAt : null,
});

const availabilityCopy = (availability) => {
  const playAvailable = availability.play.state === "available";
  const appstoreAvailable = availability.appstore.state === "available";

  if (playAvailable && appstoreAvailable) {
    return {
      status: "Available now on Google Play for Android and on the App Store for iPhone.",
      kicker: "Available on Google Play and the App Store",
      note: "Mila Garden is available now for Android phones on Google Play and for iPhone on the App Store.",
    };
  }

  if (playAvailable) {
    return {
      status: "Available now on Google Play for Android. In testing for iPhone.",
      kicker: "Available on Google Play",
      note: "Mila Garden is available now for Android phones on Google Play. The iPhone release is still in testing for the App Store.",
    };
  }

  if (appstoreAvailable) {
    return {
      status: "Available now on the App Store for iPhone. In testing for Android.",
      kicker: "Available on the App Store",
      note: "Mila Garden is available now for iPhone on the App Store. The Android release is still in testing for Google Play.",
    };
  }

  return {
    status: "In testing for Android and iPhone. Not yet in the stores.",
    kicker: "In testing for Google Play and the App Store",
    note: "Mila Garden is with a small group of testers on Android and iPhone. This page will link to Google Play and the App Store when the app opens there.",
  };
};

const applyAvailability = (value) => {
  const availability = normalizeAvailability(value);
  const copy = availabilityCopy(availability);
  const status = document.querySelector("[data-availability-copy]");
  const kicker = document.querySelector("[data-availability-kicker]");
  const note = document.querySelector("[data-availability-note]");
  const storeLinks = document.querySelector("[data-store-links]");
  const playLink = document.querySelector('[data-store-link="play"]');
  const appstoreLink = document.querySelector('[data-store-link="appstore"]');

  if (status) status.textContent = copy.status;
  if (kicker) kicker.textContent = copy.kicker;
  if (note) note.textContent = copy.note;

  const playAvailable = availability.play.state === "available";
  const appstoreAvailable = availability.appstore.state === "available";

  if (playLink) {
    playLink.hidden = !playAvailable;
    if (playAvailable) playLink.href = availability.play.storeUrl;
  }

  if (appstoreLink) {
    appstoreLink.hidden = !appstoreAvailable;
    if (appstoreAvailable) appstoreLink.href = availability.appstore.storeUrl;
  }

  if (storeLinks) {
    storeLinks.hidden = !(playAvailable || appstoreAvailable);
  }
};

const loadAvailability = () =>
  fetch("./availability.json", { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("Availability configuration was not available.");
      return response.json();
    })
    .then(applyAvailability)
    .catch(() => applyAvailability(REVIEW_AVAILABILITY));

const header = document.querySelector("[data-header]");

const updateHeader = () => {
  header?.classList.toggle("is-scrolled", window.scrollY > 12);
};

let scrollFrame;
window.addEventListener(
  "scroll",
  () => {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      updateHeader();
      scrollFrame = undefined;
    });
  },
  { passive: true },
);

updateHeader();
loadAvailability();
