var config = require("./config.json");
var eligibility = require("./eligibility.js");
var traffic = require("./traffic.js");
var nitro = require("./nitro.js");

var DESKTOP = "(min-width: 901px)";
var TOP_ID = "gb-wiki-top";
var ANCHOR_ID = "gb-wiki-anchor";
var SIDEBAR_ID = "gb-wiki-sidebar";
// label + 300x250 + some room to stick
var SIDEBAR_MIN_HEIGHT = 330;
// player + a little air
var VIDEO_SPACE = 200;

function isDesktop() {
  return window.matchMedia(DESKTOP).matches;
}

function addTop() {
  // the box comes with the page, see GiantBombTemplate.php
  var slot = document.getElementById(TOP_ID);
  if (!slot) return;
  var sizes = [
    [320, 100],
    [320, 50],
  ];
  if (isDesktop()) {
    sizes = [[728, 90]];
    if (slot.clientWidth >= 970) sizes.push([970, 90]);
  }
  nitro.create(config.siteId, TOP_ID, { sizes: sizes });
}

function addAnchor() {
  if (!isDesktop()) return;
  // a taller size needs more room in ads.css
  nitro.create(config.siteId, ANCHOR_ID, {
    format: "anchor",
    // defaults to phones only
    mediaQuery: DESKTOP,
    anchorClose: true,
    sizes: [
      [970, 90],
      [728, 90],
    ],
  });
}

// the player would sit on top of the tabs, or a listing's filter buttons
function isVideoInTheWay() {
  var sidebar = document.querySelector("#content .gb-sidebar");
  var buttons = sidebar
    ? sidebar.parentElement.previousElementSibling
    : document.querySelector("#content .filter-footer");
  if (!buttons) return window.scrollY < 200;
  return (
    buttons.getBoundingClientRect().bottom > window.innerHeight - VIDEO_SPACE
  );
}

function addVideo() {
  if (!isDesktop() && isVideoInTheWay()) {
    window.addEventListener("scroll", addVideo, { once: true, passive: true });
    return;
  }
  nitro.create(config.siteId, "gb-wiki-video", { format: "floating" });
}

function addSidebar() {
  if (nitro.isStopped() || !isDesktop()) return;
  var sidebar = document.querySelector(
    "#content .gb-sidebar, #content .listing-sidebar",
  );
  // releases toc is sticky in the same spot
  if (!sidebar || sidebar.querySelector(".gb-releases-toc")) return;
  // wide tables spill over the sidebar
  var main = sidebar.previousElementSibling || sidebar.nextElementSibling;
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
  if (config.formats.indexOf("top") > -1) addTop();
  if (config.formats.indexOf("video") > -1) addVideo();
  if (config.formats.indexOf("anchor") > -1) addAnchor();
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
