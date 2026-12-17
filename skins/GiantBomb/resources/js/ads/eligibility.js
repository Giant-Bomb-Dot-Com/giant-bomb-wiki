var BLOCKED_PARAMS = ["veaction", "diff", "oldid", "printable"];

function isPageEligible(config) {
  var body = document.body;
  var content = document.getElementById("content");
  var params = new URLSearchParams(window.location.search);

  return (
    !!config.siteId &&
    (!config.pages || config.pages.indexOf(mw.config.get("wgPageName")) > -1) &&
    body.classList.contains("gb-wiki-wrapped") &&
    !body.classList.contains("_rx7q") &&
    !!content &&
    content.classList.contains("gb-wiki-content") &&
    mw.config.get("wgNamespaceNumber") === 0 &&
    mw.config.get("wgAction") === "view" &&
    mw.config.get("wgIsArticle") === true &&
    !mw.config.get("wgDiffNewId") &&
    !BLOCKED_PARAMS.some(function (name) {
      return params.has(name);
    }) &&
    navigator.webdriver !== true
  );
}

// set by the main site
function hasPayingHint() {
  try {
    return window.localStorage.getItem("gb_paying_hint") === "1";
  } catch (e) {
    return true;
  }
}

function canSeeAds(viewer) {
  if (!viewer || viewer.paying !== false) return false;
  if (viewer.state === "member") return true;
  // a failed login check can look like a guest
  return viewer.state === "guest" && !hasPayingHint();
}

// the edge normally adds this class, unless its premium check failed
function hideTopFromPaying() {
  if (window.gbViewer && window.gbViewer.paying) {
    document.body.classList.add("_rx7q");
  }
}

// gbViewer comes from the site header
function whenViewerAllowed(callback) {
  if (canSeeAds(window.gbViewer)) {
    callback();
    return;
  }
  document.addEventListener(
    "gb:viewer",
    function () {
      if (canSeeAds(window.gbViewer)) callback();
      hideTopFromPaying();
    },
    { once: true },
  );
  hideTopFromPaying();
}

module.exports = {
  isPageEligible: isPageEligible,
  whenViewerAllowed: whenViewerAllowed,
};
