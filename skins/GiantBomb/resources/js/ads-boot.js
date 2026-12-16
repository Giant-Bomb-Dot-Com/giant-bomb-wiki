// edge worker adds gb-wiki-wrapped only to normal page views
(function () {
  function init() {
    if (document.body.classList.contains("gb-wiki-wrapped")) {
      mw.loader.load("skins.giantbomb.ads");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
