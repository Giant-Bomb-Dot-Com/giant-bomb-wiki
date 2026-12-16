// port of the main site's src/lib/consent, keep in sync

// not "ga" -> nitro grants that one even on "Reject all"
var CONSENT_ID = "gb_analytics";
var ONE_YEAR_S = 365 * 24 * 60 * 60;
var KLARO_DECLINED =
  /(?:^|;\s*)gb_consent(?:_v2)?=(?![^;]*analytics%22%3Atrue)/;

var pendingKeep = null;

function hasGlobalPrivacyControl() {
  return navigator.globalPrivacyControl === true;
}

function secureSuffix() {
  return window.location.protocol === "https:" ? "; Secure" : "";
}

function getAnalyticsState() {
  if (hasGlobalPrivacyControl()) return "off";
  try {
    var saved = document.cookie.match(/(?:^|;\s*)gb_analytics=([01])/);
    if (saved) return saved[1] === "1" ? "on" : "off";
    return KLARO_DECLINED.test(document.cookie) ? "off" : "default";
  } catch (e) {
    return "off";
  }
}

// safari drops js cookies after a week -> server re-sets opt-outs
function keepOptOuts() {
  if (pendingKeep) pendingKeep.abort();
  pendingKeep = null;
  try {
    if (
      !/(?:^|;\s*)(?:gb_ad_optout=1|gb_analytics=0)(?:;|$)/.test(
        document.cookie,
      )
    ) {
      return;
    }
    pendingKeep = new AbortController();
    window
      .fetch("/api/privacy/keep-opt-outs", {
        method: "POST",
        signal: pendingKeep.signal,
      })
      .catch(function () {});
  } catch (e) {}
}

function deleteGoogleAnalyticsCookies() {
  try {
    var domain = window.location.hostname.split(".").slice(-2).join(".");
    document.cookie.split(";").forEach(function (part) {
      var name = part.split("=")[0].trim();
      if (!/^_(ga|gid)/.test(name)) return;
      document.cookie = name + "=; Path=/; Max-Age=0";
      document.cookie = name + "=; Path=/; Domain=." + domain + "; Max-Age=0";
    });
  } catch (e) {}
}

function setAnalyticsChoice(on) {
  try {
    document.cookie =
      "gb_analytics=" +
      (on ? "1" : "0") +
      "; Path=/; Max-Age=" +
      ONE_YEAR_S +
      "; SameSite=Lax" +
      secureSuffix();
  } catch (e) {}
  var granted = on && !hasGlobalPrivacyControl();
  if (typeof window.gtag === "function") {
    window.gtag("consent", "update", {
      analytics_storage: granted ? "granted" : "denied",
    });
  }
  if (!granted) deleteGoogleAnalyticsCookies();
  keepOptOuts();
  window.dispatchEvent(new Event("gb:analytics-choice"));
}

// __tcfapi only exists in gdpr regions
function tcf(command, callback, parameter) {
  if (typeof window.__tcfapi === "function") {
    window.__tcfapi(command, 2, callback, parameter);
  }
}

function watch() {
  var promptShown = false;
  var wasAgreed = false;

  tcf("addEventListener", function (data, success) {
    if (!success || !data) return;
    // purpose 1 = device storage, "Reject all" doesn't untick our consent
    var consents = (data.purpose && data.purpose.consents) || {};
    var storageAllowed = consents[1] === true;

    if (data.eventStatus === "cmpuishown") {
      // panel links fire this again
      if (promptShown) return;
      promptShown = true;
      wasAgreed = false;
      tcf(
        "hasCustomConsent",
        function (has) {
          wasAgreed = storageAllowed && has === true;
        },
        CONSENT_ID,
      );
      return;
    }
    if (
      data.eventStatus !== "useractioncomplete" &&
      data.eventStatus !== "tcloaded"
    ) {
      return;
    }

    // saved answers get re-sent on every load
    var isNewAnswer = promptShown;
    var isOldYes = wasAgreed;
    promptShown = false;

    // custom consents save right after this event
    setTimeout(function () {
      tcf(
        "hasCustomConsent",
        function (has) {
          // null -> not set up in nitro's panel
          if (has === null && storageAllowed) return;
          var agreed = storageAllowed && has === true;
          var state = getAnalyticsState();
          if (isNewAnswer) {
            setAnalyticsChoice(agreed && !(isOldYes && state === "off"));
          } else if (agreed && state === "default") {
            setAnalyticsChoice(true);
          }
        },
        CONSENT_ID,
      );
    }, 0);
  });
}

function watchNitroConsent() {
  document.addEventListener("nitroAds.loaded", watch, { once: true });
}

function passOnOptOut() {
  try {
    var cookies = document.cookie;
    var optedOut =
      hasGlobalPrivacyControl() ||
      /(?:^|;\s*)gb_ad_optout=1(?:;|$)/.test(cookies);
    if (optedOut && !/(?:^|;\s*)CCPAOPTOUT=/.test(cookies)) {
      document.cookie =
        "CCPAOPTOUT=1; Path=/; Max-Age=" +
        ONE_YEAR_S +
        "; SameSite=Lax" +
        secureSuffix();
    }
  } catch (e) {}
}

module.exports = {
  CONSENT_ID: CONSENT_ID,
  passOnOptOut: passOnOptOut,
  setAnalyticsChoice: setAnalyticsChoice,
  watchNitroConsent: watchNitroConsent,
};
