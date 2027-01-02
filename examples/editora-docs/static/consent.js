// Google Analytics for editorakit.dev and docs.editorakit.dev, and Google AdSense for editorakit.dev.
// Analytics loads only after the visitor accepts. The choice is kept in one cookie for both sites, and any
// [data-cookie-settings] button opens the question again.
// Ads need a Google-certified consent message in the EEA, the UK and Switzerland. Google's own message
// (AdSense > Privacy & messaging) comes with the AdSense script, so that script loads first and the message
// decides about ads. Where it also asks about analytics, its answer is used and the banner here stays away.
// API: https://developers.google.com/funding-choices/fc-api-docs
// The docs serve a copy of this file (scripts/sync-shared-tokens.mjs): edit the one in sites/web/public.
(function () {
  "use strict";
  var ID = "G-QRNB5JDNRH";
  var DOMAIN = "editorakit.dev";
  var HOSTS = [DOMAIN, "docs." + DOMAIN];
  var COOKIE = "editora-analytics";
  var ADS_CLIENT = "ca-pub-7464497947977524";
  // Ads belong next to content that we wrote. The docs carry none, nor do pages marked noindex (the 404 page),
  // the tools (people work there, and the Markdown editor holds their own documents) and the pages about the
  // site itself. AdSense does not allow ads on pages without content of their own.
  var ADS =
    location.hostname === DOMAIN &&
    !/^\/(markdown|editor|themes|support|about|privacy)(\/|$)/.test(location.pathname) &&
    !document.querySelector('meta[name="robots"][content^="noindex"]');
  // Local runs and preview deployments are not counted.
  if (HOSTS.indexOf(location.hostname) === -1) return;

  var banner = null;
  var opener = null;
  var loaded = false;
  // Google's message applies to this visitor, so "Cookie settings" must open that one.
  var googleAsks = false;

  function readChoice() {
    var m = document.cookie.match(/(?:^|; )editora-analytics=(yes|no)/);
    return m ? m[1] : null;
  }

  function saveChoice(value) {
    document.cookie =
      COOKIE + "=" + value + "; domain=" + DOMAIN + "; path=/; max-age=15552000; samesite=lax" +
      (location.protocol === "https:" ? "; secure" : "");
  }

  function gtag() {
    window.dataLayer.push(arguments);
  }

  function start() {
    window["ga-disable-" + ID] = false;
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = gtag;
    gtag("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    gtag("js", new Date());
    gtag("config", ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
    document.head.appendChild(s);
  }

  function stop() {
    window["ga-disable-" + ID] = true;
    document.cookie.split("; ").forEach(function (pair) {
      var name = pair.split("=")[0];
      if (!/^_ga(_|$)/.test(name)) return;
      document.cookie = name + "=; domain=" + DOMAIN + "; path=/; max-age=0";
    });
  }

  function choose(value) {
    saveChoice(value);
    if (value === "yes") start();
    else stop();
    close();
  }

  function close() {
    if (banner) banner.remove();
    banner = null;
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  function open() {
    if (banner) return;
    banner = document.createElement("section");
    banner.className = "cookie-ask";
    banner.tabIndex = -1;
    banner.setAttribute("aria-label", "Analytics cookies");
    banner.innerHTML =
      "<p>May we use Google Analytics cookies to see which pages people use? " +
      '<a href="https://' + DOMAIN + '/privacy/">Privacy policy</a></p>' +
      '<div><button type="button" data-choice="no">Decline</button>' +
      '<button type="button" data-choice="yes">Accept</button></div>';
    banner.addEventListener("click", function (e) {
      var button = e.target.closest("[data-choice]");
      if (button) choose(button.getAttribute("data-choice"));
    });
    document.body.appendChild(banner);
  }

  // The question asked here, for visitors Google's message does not ask about analytics.
  // A browser that sends Global Privacy Control has already said no, so it is not asked.
  function askIfNeeded() {
    if (readChoice() === null && !navigator.globalPrivacyControl) open();
  }

  // Reads what Google's message says. 1 granted, 2 denied, 3 does not apply here, 4 not asked, 0 not known.
  function readGoogle() {
    var v = window.googlefc.getGoogleConsentModeValues();
    var answered = function (status) {
      return status === 1 || status === 2;
    };
    var analytics = v.analyticsStoragePurposeConsentStatus;
    if (
      answered(analytics) ||
      answered(v.adStoragePurposeConsentStatus) ||
      answered(v.adUserDataPurposeConsentStatus) ||
      answered(v.adPersonalizationPurposeConsentStatus)
    )
      googleAsks = true;
    if (answered(analytics)) {
      close();
      if (analytics === 2) {
        saveChoice("no");
        stop();
      } else if (readChoice() !== "no") {
        // A "no" given on the docs since then still counts, until Cookie settings is used.
        saveChoice("yes");
        start();
      }
    } else if (analytics === 3 || analytics === 4) askIfNeeded();
  }

  function startAds() {
    var ready = false;
    var fallBack = function () {
      if (!ready) askIfNeeded();
    };
    window.googlefc = window.googlefc || {};
    window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];
    window.googlefc.callbackQueue.push({
      CONSENT_API_READY: function () {
        // Google's message may be about to show: do not ask at the same time.
        ready = true;
        close();
        // Runs again when the visitor changes the answer.
        if (window.__tcfapi)
          window.__tcfapi("addEventListener", 2, function (data, ok) {
            if (ok && data.eventStatus === "useractioncomplete") readGoogle();
          });
      },
    });
    window.googlefc.callbackQueue.push({
      CONSENT_MODE_DATA_READY: function () {
        ready = true;
        readGoogle();
      },
    });
    window.adsbygoogle = window.adsbygoogle || [];
    if (navigator.globalPrivacyControl) window.adsbygoogle.requestNonPersonalizedAds = 1;
    var s = document.createElement("script");
    s.async = true;
    s.crossOrigin = "anonymous";
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + ADS_CLIENT;
    // Blocked, or no message is published in AdSense: ask about analytics here.
    s.onerror = fallBack;
    setTimeout(fallBack, 4000);
    document.head.appendChild(s);
  }

  var style = document.createElement("style");
  style.textContent =
    "[data-cookie-settings]{display:inline!important}" +
    ".cookie-ask{position:fixed;z-index:900;left:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));" +
    "box-sizing:border-box;width:min(380px,calc(100vw - 32px));padding:16px;border:1px solid var(--line-strong);" +
    "border-radius:var(--r-lg);background:var(--surface);color:var(--ink);box-shadow:var(--shadow-float);" +
    "font:400 14px/1.5 var(--f-body)}" +
    ".cookie-ask:focus{outline:none}" +
    ".cookie-ask p{margin:0 0 12px}" +
    ".cookie-ask a{color:var(--link);text-decoration:underline}" +
    ".cookie-ask div{display:flex;gap:8px}" +
    ".cookie-ask button{flex:1;min-height:40px;padding:0 14px;border:1px solid var(--line-strong);" +
    "border-radius:var(--r-sm);background:var(--sunk);color:var(--ink);font:600 14px/1 var(--f-body);cursor:pointer}" +
    ".cookie-ask button:hover{border-color:var(--ink-3)}" +
    ".cookie-ask :is(a,button):focus-visible{outline:2px solid var(--link);outline-offset:2px}" +
    "@media print{.cookie-ask{display:none}}";
  document.head.appendChild(style);

  document.addEventListener("click", function (e) {
    var button = e.target.closest && e.target.closest("[data-cookie-settings]");
    if (!button) return;
    if (googleAsks) {
      // Clears Google's record and asks again. Analytics is off until the new answer.
      document.cookie = COOKIE + "=; domain=" + DOMAIN + "; path=/; max-age=0";
      stop();
      window.googlefc.showRevocationMessage();
      return;
    }
    open();
    opener = button;
    banner.focus();
  });

  if (readChoice() === "yes") start();
  if (ADS) startAds();
  else askIfNeeded();
})();
