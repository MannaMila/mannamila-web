(() => {
  "use strict";

  // Google Analytics 4 for the public Mila Garden site only, behind a cookie choice.
  // Property: MannaMila Websites (see docs/google-analytics.md). The measurement ID is a
  // public identifier, not a secret.
  //
  // - Google consent mode starts with every storage type denied, and Google's script is
  //   not requested at all until the visitor picks "Allow analytics cookies".
  // - The choice is remembered in localStorage and can be changed with any element marked
  //   data-cookie-choice (the "Cookie choice" link in the footers).
  // - A Global Privacy Control or Do Not Track signal counts as "No thanks" without asking.
  // - Never on the assistant page (/agents) and never with a query string: the page URL and
  //   the referrer are sent without their query, so a share's id cannot reach Google.
  const measurementId = "G-E0E4FPDPTB";
  const storageKey = "mila-garden-analytics-choice";
  const hostname = window.location.hostname.toLowerCase();

  // Never run on localhost, the mannamila.github.io preview host, or a sibling product
  // site, so preview traffic and embeds do not count as visits.
  if (hostname !== "garden.mannamila.com") return;

  const pathname = window.location.pathname || "/";
  if (pathname.toLowerCase().startsWith("/agents") || pathname.includes("id=")) return;

  const withoutQuery = (value) => {
    try {
      const url = new URL(value);
      const clean = `${url.origin}${url.pathname}`;
      return clean.includes("id=") ? `${url.origin}/` : clean;
    } catch {
      return "";
    }
  };

  const signalSaysNo = () => {
    const nav = window.navigator ?? {};
    if (nav.globalPrivacyControl === true) return true;
    return [nav.doNotTrack, window.doNotTrack, nav.msDoNotTrack].some((value) => value === "1" || value === "yes");
  };
  const readChoice = () => {
    try {
      const value = window.localStorage.getItem(storageKey);
      return value === "granted" || value === "denied" ? value : null;
    } catch {
      return null;
    }
  };
  const saveChoice = (value) => {
    try {
      window.localStorage.setItem(storageKey, value);
    } catch {
      // Storage blocked: the choice holds for this page view only.
    }
  };

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag("consent", "default", {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  window.gtag("js", new Date());
  window.gtag("config", measurementId, {
    // Host-scoped cookie: the sibling product sites still run a legacy-cookie
    // retirement script against the shared mannamila.com domain.
    cookie_domain: "garden.mannamila.com",
    cookie_flags: "SameSite=Lax;Secure",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: `https://garden.mannamila.com${pathname}`,
    page_referrer: withoutQuery(document.referrer || ""),
  });

  let tagRequested = false;
  const requestTag = () => {
    if (tagRequested) return;
    tagRequested = true;
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.append(script);
  };
  const allow = () => {
    window.gtag("consent", "update", { analytics_storage: "granted" });
    requestTag();
  };
  const refuse = () => {
    window.gtag("consent", "update", { analytics_storage: "denied" });
    // Remove Google Analytics cookies left by an earlier "Allow".
    for (const part of String(document.cookie || "").split(";")) {
      const name = part.split("=")[0].trim();
      if (/^_ga(_[A-Z0-9]+)?$/.test(name)) {
        document.cookie = `${name}=; Max-Age=0; Path=/; Domain=garden.mannamila.com; SameSite=Lax; Secure`;
      }
    }
  };

  const blockedBySignal = signalSaysNo();
  if (!blockedBySignal && readChoice() === "granted") allow();

  const button = (label, onClick) => {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "cookie-button";
    node.textContent = label;
    node.addEventListener("click", onClick);
    return node;
  };

  const mountChoice = () => {
    const line = document.createElement("div");
    line.className = "cookie-line";
    line.setAttribute("role", "region");
    line.setAttribute("aria-label", "Cookie choice");
    line.tabIndex = -1;
    line.hidden = true;
    const text = document.createElement("p");
    const yes = button("Allow analytics cookies", () => {
      saveChoice("granted");
      allow();
      line.hidden = true;
    });
    const no = button("No thanks", () => {
      saveChoice("denied");
      refuse();
      line.hidden = true;
    });
    line.append(text, yes, no);
    document.body.append(line);

    const show = (fromLink) => {
      if (blockedBySignal) {
        text.textContent = "Your browser asks sites not to track you, so this site doesn't use analytics cookies.";
        yes.hidden = true;
        no.hidden = true;
      } else {
        const now = readChoice();
        const state = now === "granted" ? " You allowed them." : now === "denied" ? " You said no." : "";
        text.textContent = `May this site use Google Analytics cookies to count visits?${fromLink ? state : ""}`;
      }
      line.hidden = false;
      if (fromLink) line.focus();
    };

    if (!blockedBySignal && readChoice() === null) show(false);
    document.querySelectorAll("[data-cookie-choice]").forEach((node) => {
      node.addEventListener("click", (event) => {
        event.preventDefault();
        show(true);
      });
    });
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountChoice);
  else mountChoice();
})();
