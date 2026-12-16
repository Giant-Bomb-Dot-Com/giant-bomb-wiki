var consent = require("./consent.js");

var ids = [];
var results = [];
var queue = [];
var stopped = false;

function installStub() {
  // an element with id="nitroAds" lands on window too
  if (window.nitroAds && typeof window.nitroAds.createAd === "function") return;
  window.nitroAds = {
    queue: queue,
    createAd: function () {
      var args = arguments;
      return new Promise(function (resolve) {
        queue.push(["createAd", args, resolve]);
      });
    },
    addUserToken: function () {
      queue.push(["addUserToken", arguments]);
    },
  };
}

// nitro doesn't allow proxying or bundling this
function load(siteId) {
  consent.passOnOptOut();
  installStub();
  if (document.querySelector("script[data-gb-nitro]")) return;
  consent.watchNitroConsent();
  var script = document.createElement("script");
  script.async = true;
  script.src = "https://s.nitropay.com/ads-" + siteId + ".js";
  script.setAttribute("data-cfasync", "false");
  script.setAttribute("data-gb-nitro", "1");
  document.head.appendChild(script);
}

function clearAll() {
  results.forEach(function (result) {
    [].concat(result).forEach(function (ad) {
      try {
        ad.clear(false);
      } catch (e) {}
    });
  });
  // clear() leaves the element behind
  ids.forEach(function (id) {
    var element = document.getElementById(id);
    if (element) element.remove();
  });
}

function create(siteId, id, options) {
  if (stopped) return;
  ids.push(id);
  load(siteId);
  new Promise(function (resolve) {
    resolve(window.nitroAds.createAd(id, options));
  })
    .then(function (result) {
      // don't copy, sticky-stack keeps pushing to this array
      if (result) results.push(result);
      if (stopped) clearAll();
    })
    .catch(function () {});
}

function stop() {
  stopped = true;
  queue.length = 0;
  // a refresh in flight can bring the ad back after clear()
  try {
    window.nitroAds.stop();
  } catch (e) {}
  clearAll();
}

module.exports = {
  create: create,
  stop: stop,
  isStopped: function () {
    return stopped;
  },
};
