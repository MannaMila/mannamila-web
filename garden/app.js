// Mila Garden landing behaviour, on the Skald pattern: store availability from
// availability.json, trusted store hosts only, a header shadow, and two Google
// Analytics events (store-button clicks and the first play of the video) that
// fire only when analytics.js has set up gtag on the public hostname.

const TESTING_AVAILABILITY = Object.freeze({
  android: { state: "testing", storeUrl: null },
  ios: { state: "testing", storeUrl: null },
  lastVerifiedAt: null,
});

const platformRules = {
  android: { hostname: "play.google.com", pathPrefix: "/store/apps/details" },
  ios: { hostname: "apps.apple.com", pathPrefix: "/" },
};

const normalizePlatform = (platform, name) => {
  if (!platform || platform.state !== "available") return TESTING_AVAILABILITY[name];
  try {
    const url = new URL(platform.storeUrl);
    const rules = platformRules[name];
    const trusted =
      url.protocol === "https:" && url.hostname === rules.hostname && url.pathname.startsWith(rules.pathPrefix);
    return trusted ? { state: "available", storeUrl: url.toString() } : TESTING_AVAILABILITY[name];
  } catch {
    return TESTING_AVAILABILITY[name];
  }
};

const normalizeAvailability = (value) => ({
  android: normalizePlatform(value?.android, "android"),
  ios: normalizePlatform(value?.ios, "ios"),
  lastVerifiedAt: typeof value?.lastVerifiedAt === "string" ? value.lastVerifiedAt : null,
});

// availability.json sits beside app.js, so the page works at the site root and under a
// preview path such as /mannamila-web/garden/, from both / and /get/.
const availabilityUrl = new URL("availability.json", document.currentScript?.src || window.location.href);

const FETCH_FAILED_COPY = Object.freeze({
  status: "Couldn't check store availability right now. Reload the page to try again.",
  kicker: "iPhone and Android",
  label: "App availability",
});

const availabilityCopy = ({ android, ios }) => {
  const onAndroid = android.state === "available";
  const onIos = ios.state === "available";
  if (onAndroid && onIos) {
    return {
      status: "Available on the App Store for iPhone and iPad, and on Google Play for Android.",
      kicker: "On the App Store and Google Play",
      label: "Get the app",
    };
  }
  if (onIos) {
    return {
      status: "Available on the App Store for iPhone and iPad. The Android app is still in testing.",
      kicker: "On the App Store",
      label: "Get the app",
    };
  }
  if (onAndroid) {
    return {
      status: "Available on Google Play for Android. The iPhone and iPad app is still in testing.",
      kicker: "On Google Play",
      label: "Get the app",
    };
  }
  return {
    status: "Mila Garden is in testing for iPhone, iPad, and Android. It isn't on the App Store or Google Play yet.",
    kicker: "In testing on iPhone and Android",
    label: "App availability",
  };
};

const applyCopy = (copy) => {
  document.querySelectorAll("[data-availability-copy]").forEach((node) => {
    node.textContent = copy.status;
  });
  document.querySelectorAll("[data-availability-kicker]").forEach((node) => {
    node.textContent = copy.kicker;
  });
  document.querySelectorAll("[data-get-label]").forEach((node) => {
    node.textContent = copy.label;
  });
};

const applyAvailability = (value) => {
  const availability = normalizeAvailability(value);
  applyCopy(availabilityCopy(availability));

  for (const name of ["android", "ios"]) {
    const platform = availability[name];
    document.querySelectorAll(`[data-store-link="${name}"]`).forEach((link) => {
      const live = platform.state === "available";
      link.hidden = !live;
      if (live) link.href = platform.storeUrl;
      else link.removeAttribute("href");
    });
  }

  const anyLive = availability.android.state === "available" || availability.ios.state === "available";
  document.querySelectorAll("[data-store-links]").forEach((group) => {
    group.hidden = !anyLive;
  });
};

const loadAvailability = () =>
  fetch(availabilityUrl, { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("Availability configuration was not available.");
      return response.json();
    })
    .then(applyAvailability)
    .catch(() => {
      applyAvailability(TESTING_AVAILABILITY);
      applyCopy(FETCH_FAILED_COPY);
    });

// Google Analytics events, mirroring Squash's click event: no personal data, only
// which store and where on the page, and that the how-it-works video was played.
document.addEventListener("click", (event) => {
  const link = event.target.closest?.("[data-store-link]");
  if (!link || typeof window.gtag !== "function") return;
  window.gtag("event", "store_link_click", {
    store: link.dataset.storeLink,
    link_location: link.closest("[data-section]")?.dataset.section ?? "page",
  });
});

const video = document.querySelector("[data-how-it-works]");
if (video) {
  video.addEventListener(
    "play",
    () => {
      if (typeof window.gtag !== "function") return;
      window.gtag("event", "video_play", { video: "how_it_works" });
    },
    { once: true },
  );
}

const header = document.querySelector("[data-header]");
const updateHeader = () => header?.classList.toggle("is-scrolled", window.scrollY > 12);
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
