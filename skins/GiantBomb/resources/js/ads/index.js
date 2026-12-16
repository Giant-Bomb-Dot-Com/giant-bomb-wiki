var config = require("./config.json");
var eligibility = require("./eligibility.js");
var traffic = require("./traffic.js");
var nitro = require("./nitro.js");

var SIDEBAR_ID = "gb-wiki-sidebar";
var SIDEBAR_MIN_HEIGHT = 1200;

function addVideo() {
  nitro.create(config.siteId, "gb-wiki-video", { format: "floating" });
}

function addSidebar() {
  if (nitro.isStopped() || !window.matchMedia("(min-width: 901px)").matches) {
    return;
  }
  var sidebar = document.querySelector("#content .gb-sidebar");
  // releases toc is sticky in the same spot
  if (!sidebar || sidebar.querySelector(".gb-releases-toc")) return;
  // wide tables spill over the sidebar
  var main = sidebar.previousElementSibling;
  if (!main || main.scrollWidth > sidebar.offsetLeft - main.offsetLeft) return;

  var holder = document.createElement("div");
  holder.id = SIDEBAR_ID;
  sidebar.appendChild(holder);
  if (holder.clientHeight < SIDEBAR_MIN_HEIGHT) {
    holder.remove();
    return;
  }

  nitro.create(config.siteId, SIDEBAR_ID, {
    format: "sticky-stack",
    // defaults to 160x600 and 300x600 too
    sizes: [[300, 250]],
    stickyStackLimit: 5,
    stickyStackSpace: 2,
    // sticky tab bar is 48px
    stickyStackOffset: 64,
  });
}

function start() {
  if (nitro.isStopped()) return;
  if (config.formats.indexOf("video") > -1) addVideo();
  if (config.formats.indexOf("sidebar") > -1) {
    // nitro sizes the stack off the column height
    if (document.readyState === "complete") addSidebar();
    else window.addEventListener("load", addSidebar, { once: true });
  }
}

if (eligibility.isPageEligible(config)) {
  mw.hook("ve.activationStart").add(nitro.stop);
  eligibility.whenViewerAllowed(function () {
    if (nitro.isStopped()) return;
    traffic.isFlagged().then(function (flagged) {
      if (!flagged) start();
    });
  });
}
