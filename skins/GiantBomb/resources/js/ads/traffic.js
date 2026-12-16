// cache is shared with the main site
var STORAGE_KEY = "gb_ad_geo";
var TTL_MS = 30 * 60 * 1000;
var TIMEOUT_MS = 3000;

function readCache() {
  try {
    var saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY));
    var age = Date.now() - saved.at;
    if (typeof saved.ivt === "boolean" && age >= 0 && age < TTL_MS) {
      return saved.ivt;
    }
  } catch (e) {}
  return null;
}

function writeCache(ivt) {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ivt: ivt, at: Date.now() }),
    );
  } catch (e) {}
}

function askServer() {
  return window
    .fetch("/api/ads/geo", { cache: "no-store", credentials: "omit" })
    .then(function (res) {
      return res.ok ? res.json() : null;
    })
    .then(function (json) {
      if (!json || typeof json.ivt !== "boolean") return false;
      writeCache(json.ivt);
      return json.ivt;
    });
}

// failed check -> not flagged
function isFlagged() {
  var cached = readCache();
  if (cached !== null) return Promise.resolve(cached);

  return new Promise(function (resolve) {
    var timer = setTimeout(function () {
      resolve(false);
    }, TIMEOUT_MS);
    askServer()
      .catch(function () {
        return false;
      })
      .then(function (flagged) {
        clearTimeout(timer);
        resolve(flagged);
      });
  });
}

module.exports = { isFlagged: isFlagged };
