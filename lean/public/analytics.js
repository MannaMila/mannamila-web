// Shared MannaMila Websites stream. Only the production static reader reports.
(() => {
  if (
    location.hostname !== "lean.mannamila.com" ||
    document.documentElement.dataset.edition !== "static"
  )
    return;
  const id = "G-E0E4FPDPTB";
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", id, {
    cookie_domain: "lean.mannamila.com",
    cookie_flags: "SameSite=Lax;Secure",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: location.origin + location.pathname,
  });
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
  document.head.append(script);
})();
