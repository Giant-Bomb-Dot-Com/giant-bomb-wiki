let mockConfig;
jest.mock("../config.json", () => mockConfig, { virtual: true });

const GEO_KEY = "gb_ad_geo";
const GUEST = { state: "guest", paying: false };
let mwConfig;
let hooks;
let scriptSpy;

const nitroScript = () => document.querySelector("script[data-gb-nitro]");
const queued = () =>
  ((window.nitroAds && window.nitroAds.queue) || []).map((call) => call[1]);
const setWidth = (width) => {
  window.matchMedia = (query) => {
    const [, side, px] = query.match(/(min|max)-width: (\d+)px/);
    return { matches: side === "min" ? width >= +px : width <= +px };
  };
};
const flush = () => jest.advanceTimersByTimeAsync(0);

const answerGeo = (body, ok = true) =>
  window.fetch.mockResolvedValue({ ok, json: () => Promise.resolve(body) });

const run = async () => {
  jest.isolateModules(() => require("../index.js"));
  await flush();
};

const publish = async (viewer) => {
  window.gbViewer = viewer;
  document.dispatchEvent(new CustomEvent("gb:viewer"));
  await flush();
};

const clearCookies = () =>
  document.cookie.split(";").forEach((part) => {
    document.cookie = `${part.split("=")[0].trim()}=; path=/; max-age=0`;
  });

beforeEach(() => {
  jest.useFakeTimers();
  mockConfig = { siteId: "2919", formats: ["video"], pages: null };
  mwConfig = {
    wgNamespaceNumber: 0,
    wgAction: "view",
    wgIsArticle: true,
    wgDiffNewId: null,
    wgPageName: "Games/Halo_3",
  };
  hooks = {};
  global.mw = {
    config: { get: (key) => mwConfig[key] },
    hook: (name) => ({
      add: (fn) => {
        hooks[name] = fn;
      },
    }),
  };
  document.head.innerHTML = "";
  document.body.className = "gb-wiki-wrapped";
  document.body.innerHTML =
    '<div id="content" class="mw-body gb-wiki-content"><div class="main"></div><div class="gb-sidebar"></div></div>';
  window.history.replaceState(null, "", "/wiki/Games/Halo_3");
  window.localStorage.clear();
  window.sessionStorage.clear();
  clearCookies();
  window.gbViewer = { ...GUEST };
  window.fetch = jest.fn();
  answerGeo({ ivt: false });
  window.matchMedia = jest.fn(() => ({ matches: true }));
  scriptSpy = jest.spyOn(document.head, "appendChild");
});

afterEach(() => {
  // flush leftover once listeners
  window.gbViewer = undefined;
  document.dispatchEvent(new CustomEvent("gb:viewer"));
  document.dispatchEvent(new CustomEvent("nitroAds.loaded"));
  scriptSpy.mockRestore();
  jest.useRealTimers();
  delete window.nitroAds;
  delete window.gbViewer;
  delete navigator.webdriver;
  delete navigator.globalPrivacyControl;
  Reflect.deleteProperty(Element.prototype, "clientHeight");
  Reflect.deleteProperty(Element.prototype, "clientWidth");
  window.scrollY = 0;
  window.dispatchEvent(new Event("scroll"));
  delete document.readyState;
});

describe("who gets ads", () => {
  it("loads nitro once and queues the video on an eligible page", async () => {
    await run();
    expect(nitroScript().src).toBe("https://s.nitropay.com/ads-2919.js");
    expect(nitroScript().async).toBe(true);
    expect(nitroScript().getAttribute("data-cfasync")).toBe("false");
    expect(document.querySelectorAll("script[data-gb-nitro]")).toHaveLength(1);
    expect(queued().map((args) => [...args])).toEqual([
      ["gb-wiki-video", { format: "floating" }],
    ]);
  });

  it("allows a page in the list", async () => {
    mockConfig.pages = ["Games/Halo_3"];
    await run();
    expect(nitroScript()).not.toBeNull();
  });

  const params = ["veaction=edit", "diff=1", "oldid=1", "printable=yes"];
  it.each([
    ["no site id", () => (mockConfig.siteId = "")],
    ["page not in the list", () => (mockConfig.pages = ["Games/Doom"])],
    ["a list with no valid titles", () => (mockConfig.pages = [])],
    ["not wrapped", () => (document.body.className = "")],
    ["premium class", () => document.body.classList.add("_rx7q")],
    [
      "not a content view",
      () => (document.getElementById("content").className = "mw-body"),
    ],
    ["no #content", () => (document.body.innerHTML = "")],
    ["other namespace", () => (mwConfig.wgNamespaceNumber = 10)],
    ["other action", () => (mwConfig.wgAction = "history")],
    ["not an article", () => (mwConfig.wgIsArticle = false)],
    ["a diff", () => (mwConfig.wgDiffNewId = 5)],
    ...params.map((param) => [
      `?${param}`,
      () =>
        window.history.replaceState(null, "", `/wiki/Games/Halo_3?${param}`),
    ]),
    [
      "automated browser",
      () =>
        Object.defineProperty(navigator, "webdriver", {
          value: true,
          configurable: true,
        }),
    ],
  ])("no ads: %s", async (_label, breakIt) => {
    breakIt();
    await run();
    expect(nitroScript()).toBeNull();
    expect(window.fetch).not.toHaveBeenCalled();
  });
});

describe("viewer", () => {
  const cases = [
    ["guest", GUEST, true],
    ["free member", { state: "member", paying: false }, true],
    ["premium or premium 64", { state: "member", paying: true }, false],
    ["unknown", { state: "unknown", paying: false }, false],
    ["no paying field", { state: "member" }, false],
  ];

  it.each(cases)("%s, published before", async (_label, viewer, ads) => {
    window.gbViewer = viewer;
    await run();
    expect(!!nitroScript()).toBe(ads);
  });

  it.each(cases)("%s, published after", async (_label, viewer, ads) => {
    delete window.gbViewer;
    await run();
    expect(nitroScript()).toBeNull();
    await publish(viewer);
    expect(!!nitroScript()).toBe(ads);
  });

  it("no ads without an answer", async () => {
    delete window.gbViewer;
    await run();
    await jest.advanceTimersByTimeAsync(60000);
    expect(nitroScript()).toBeNull();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it("no ads for a guest where a paying member was last seen", async () => {
    window.localStorage.setItem("gb_paying_hint", "1");
    await run();
    expect(nitroScript()).toBeNull();
  });

  it("no ads for a guest when storage is blocked", async () => {
    const spy = jest.spyOn(Storage.prototype, "getItem");
    spy.mockImplementation(() => {
      throw new Error("blocked");
    });
    await run();
    spy.mockRestore();
    expect(nitroScript()).toBeNull();
  });

  it("the hint does not hold back a logged in free member", async () => {
    window.localStorage.setItem("gb_paying_hint", "1");
    window.gbViewer = { state: "member", paying: false };
    await run();
    expect(nitroScript()).not.toBeNull();
  });
});

describe("traffic", () => {
  const cache = (ivt, ageMs) =>
    window.sessionStorage.setItem(
      GEO_KEY,
      JSON.stringify({ ivt, at: Date.now() - ageMs }),
    );

  it("no ads when flagged, and the answer is saved", async () => {
    answerGeo({ ivt: true });
    await run();
    expect(nitroScript()).toBeNull();
    expect(JSON.parse(window.sessionStorage.getItem(GEO_KEY)).ivt).toBe(true);
  });

  it("asks without cookies", async () => {
    await run();
    expect(window.fetch).toHaveBeenCalledWith(
      "/api/ads/geo",
      expect.objectContaining({ credentials: "omit" }),
    );
  });

  it.each([
    ["rejected", () => window.fetch.mockRejectedValue(new Error("offline"))],
    ["not ok", () => answerGeo({ ivt: true }, false)],
    ["malformed", () => answerGeo({})],
  ])("ads when the check is %s, nothing saved", async (_label, fail) => {
    fail();
    await run();
    expect(nitroScript()).not.toBeNull();
    expect(window.sessionStorage.getItem(GEO_KEY)).toBeNull();
  });

  it("ads once the check times out", async () => {
    window.fetch.mockReturnValue(new Promise(() => {}));
    await run();
    await jest.advanceTimersByTimeAsync(2900);
    expect(nitroScript()).toBeNull();
    await jest.advanceTimersByTimeAsync(200);
    expect(nitroScript()).not.toBeNull();
  });

  it.each([true, false])("uses a saved answer (ivt %s)", async (ivt) => {
    cache(ivt, 29 * 60 * 1000);
    await run();
    expect(window.fetch).not.toHaveBeenCalled();
    expect(!!nitroScript()).toBe(!ivt);
  });

  it("asks again after 30 minutes", async () => {
    cache(true, 30 * 60 * 1000);
    await run();
    expect(window.fetch).toHaveBeenCalledTimes(1);
    expect(nitroScript()).not.toBeNull();
  });
});

describe("opt-out", () => {
  let cookieAtInsert;
  beforeEach(() => {
    scriptSpy.mockImplementation(function (node) {
      cookieAtInsert = document.cookie;
      return Node.prototype.appendChild.call(this, node);
    });
  });

  it("passes on global privacy control before the script is added", async () => {
    Object.defineProperty(navigator, "globalPrivacyControl", {
      value: true,
      configurable: true,
    });
    await run();
    expect(cookieAtInsert).toContain("CCPAOPTOUT=1");
  });

  it("passes on gb_ad_optout before the script is added", async () => {
    document.cookie = "gb_ad_optout=1; path=/";
    await run();
    expect(cookieAtInsert).toContain("CCPAOPTOUT=1");
  });

  it("leaves an existing nitro opt-out alone", async () => {
    document.cookie = "gb_ad_optout=1; path=/";
    document.cookie = "CCPAOPTOUT=yes; path=/";
    await run();
    expect(cookieAtInsert).toContain("CCPAOPTOUT=yes");
  });

  it("sets nothing for everyone else", async () => {
    await run();
    expect(cookieAtInsert).not.toContain("CCPAOPTOUT");
  });
});

describe("consent popup", () => {
  it("is being watched by the time the script is added", async () => {
    let watched;
    scriptSpy.mockImplementation(function (node) {
      window.__tcfapi = jest.fn();
      document.dispatchEvent(new CustomEvent("nitroAds.loaded"));
      watched = window.__tcfapi.mock.calls.length;
      return Node.prototype.appendChild.call(this, node);
    });
    await run();
    delete window.__tcfapi;
    expect(watched).toBe(1);
  });
});

describe("opening the editor", () => {
  const openEditor = () => hooks["ve.activationStart"]();

  it("clears an ad that is up", async () => {
    const ad = { clear: jest.fn() };
    window.nitroAds = {
      createAd: (id) => {
        document.body.insertAdjacentHTML("beforeend", `<div id="${id}"></div>`);
        return Promise.resolve(ad);
      },
    };
    await run();
    expect(document.getElementById("gb-wiki-video")).not.toBeNull();
    openEditor();
    expect(ad.clear).toHaveBeenCalled();
    expect(document.getElementById("gb-wiki-video")).toBeNull();
  });

  it("clears an ad that resolves late", async () => {
    const ad = { clear: jest.fn() };
    let resolve;
    window.nitroAds = {
      createAd: () => new Promise((done) => (resolve = done)),
    };
    await run();
    openEditor();
    resolve(ad);
    await flush();
    expect(ad.clear).toHaveBeenCalled();
  });

  it("turns off nitro's refresh", async () => {
    const stop = jest.fn();
    window.nitroAds = { createAd: () => Promise.resolve({}), stop };
    await run();
    openEditor();
    expect(stop).toHaveBeenCalled();
  });

  it("removes the element when a late ad resolves to nothing", async () => {
    let resolve;
    window.nitroAds = {
      createAd: () => new Promise((done) => (resolve = done)),
    };
    await run();
    openEditor();
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div id="gb-wiki-video"></div>',
    );
    resolve(null);
    await flush();
    expect(document.getElementById("gb-wiki-video")).toBeNull();
  });

  it("drops the queued ad if nitro has not loaded yet", async () => {
    await run();
    expect(queued()).toHaveLength(1);
    openEditor();
    expect(queued()).toHaveLength(0);
  });

  it("creates nothing if it opens before the viewer is known", async () => {
    delete window.gbViewer;
    await run();
    openEditor();
    await publish(GUEST);
    expect(nitroScript()).toBeNull();
  });

  it("creates nothing if it opens during the traffic check", async () => {
    let answer;
    window.fetch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await run();
    openEditor();
    answer({ ok: true, json: () => Promise.resolve({ ivt: false }) });
    await flush();
    expect(nitroScript()).toBeNull();
  });

  it("clears stack ads nitro adds after resolving, and drops the column", async () => {
    mockConfig.formats = ["sidebar"];
    Object.defineProperty(Element.prototype, "clientHeight", {
      value: 5000,
      configurable: true,
    });
    const stack = [];
    window.nitroAds = { createAd: () => Promise.resolve(stack) };
    await run();
    const late = { clear: jest.fn() };
    stack.push(late);
    openEditor();
    expect(late.clear).toHaveBeenCalled();
    expect(document.getElementById("gb-wiki-sidebar")).toBeNull();
  });
});

describe("top ad", () => {
  const sizes = () => queued()[0][1].sizes;
  const setSlotWidth = (value) =>
    Object.defineProperty(Element.prototype, "clientWidth", {
      value,
      configurable: true,
    });

  beforeEach(() => {
    mockConfig.formats = ["top"];
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<div class="gb-wiki-top"><div id="gb-wiki-top"></div><a></a></div>',
    );
  });

  it.each([
    ["phone", 900, 320, ["320x100", "320x50"]],
    ["narrow desktop", 901, 969, ["728x90"]],
    ["desktop", 1366, 970, ["728x90", "970x90"]],
  ])("%s sizes", async (_label, screen, slot, expected) => {
    setWidth(screen);
    setSlotWidth(slot);
    await run();
    expect(queued()[0][0]).toBe("gb-wiki-top");
    expect(sizes().map((size) => size.join("x"))).toEqual(expected);
  });

  it.each([
    ["format is off", () => (mockConfig.formats = ["video"])],
    [
      "page came without the box",
      () => document.querySelector(".gb-wiki-top").remove(),
    ],
  ])("not created: %s", async (_label, breakIt) => {
    breakIt();
    await run();
    expect(queued().map((args) => args[0])).not.toContain("gb-wiki-top");
  });

  it("the premium link stays when the editor opens", async () => {
    await run();
    hooks["ve.activationStart"]();
    expect(document.getElementById("gb-wiki-top")).toBeNull();
    expect(document.querySelector(".gb-wiki-top a")).not.toBeNull();
  });

  it.each([
    ["before", true],
    ["before", false],
    ["after", true],
    ["after", false],
  ])("viewer known %s, paying %s", async (when, paying) => {
    const viewer = { state: "member", paying };
    window.gbViewer = when === "before" ? viewer : undefined;
    await run();
    if (when === "after") await publish(viewer);
    expect(document.body.classList.contains("_rx7q")).toBe(paying);
  });
});

describe("bottom ad", () => {
  beforeEach(() => {
    mockConfig.formats = ["anchor"];
  });

  it.each([
    [900, false],
    [901, true],
  ])("%ipx screen: %s", async (width, shown) => {
    setWidth(width);
    await run();
    expect(queued()).toHaveLength(shown ? 1 : 0);
  });

  it("can be closed", async () => {
    await run();
    const [id, options] = queued()[0];
    expect(id).toBe("gb-wiki-anchor");
    expect(options).toMatchObject({
      format: "anchor",
      mediaQuery: "(min-width: 901px)",
      anchorClose: true,
      sizes: [
        [970, 90],
        [728, 90],
      ],
    });
  });
});

describe("video on phones", () => {
  let tabsBottom;
  const scroll = (y) => {
    window.scrollY = y;
    window.dispatchEvent(new Event("scroll"));
  };

  beforeEach(() => {
    setWidth(375);
    window.innerHeight = 812;
    tabsBottom = 760;
    document.getElementById("content").innerHTML =
      '<div class="tabs"></div><div class="grid"><div class="gb-sidebar"></div></div>';
    document.querySelector(".tabs").getBoundingClientRect = () => ({
      bottom: tabsBottom,
    });
  });

  it("waits until the tabs are out of its way", async () => {
    await run();
    expect(queued()).toHaveLength(0);
    tabsBottom = 613;
    scroll(147);
    expect(queued()).toHaveLength(0);
    tabsBottom = 612;
    scroll(148);
    expect(queued()).toHaveLength(1);
    scroll(500);
    expect(queued()).toHaveLength(1);
  });

  it("starts right away when they already are", async () => {
    tabsBottom = 600;
    await run();
    expect(queued()).toHaveLength(1);
  });

  it("waits for the filter buttons on listings", async () => {
    let bottom = 613;
    document.getElementById("content").innerHTML =
      '<div class="listing-sidebar"><div class="filter-footer"></div></div>';
    document.querySelector(".filter-footer").getBoundingClientRect = () => ({
      bottom,
    });
    await run();
    scroll(300);
    expect(queued()).toHaveLength(0);
    bottom = 612;
    scroll(301);
    expect(queued()).toHaveLength(1);
  });

  it("waits for a short scroll on pages without tabs", async () => {
    document.getElementById("content").innerHTML = "";
    await run();
    scroll(199);
    expect(queued()).toHaveLength(0);
    scroll(200);
    expect(queued()).toHaveLength(1);
  });

  it("never starts once the editor is open", async () => {
    await run();
    hooks["ve.activationStart"]();
    tabsBottom = 0;
    scroll(800);
    expect(nitroScript()).toBeNull();
  });

  it("does not wait on desktop", async () => {
    setWidth(901);
    await run();
    expect(queued()).toHaveLength(1);
  });
});

describe("a broken ad never throws", () => {
  it.each([
    [
      "createAd throws",
      () => ({
        createAd: () => {
          throw new Error("x");
        },
      }),
    ],
    [
      "createAd rejects",
      () => ({ createAd: () => Promise.reject(new Error("x")) }),
    ],
    ["createAd answers null", () => ({ createAd: () => null })],
    [
      "clear throws",
      () => ({
        createAd: () => ({
          clear: () => {
            throw new Error("x");
          },
        }),
      }),
    ],
  ])("%s", async (_label, api) => {
    window.nitroAds = api();
    await run();
    expect(() => hooks["ve.activationStart"]()).not.toThrow();
  });

  it("replaces something on the page that only looks like nitroAds", async () => {
    window.nitroAds = document.createElement("div");
    await run();
    expect(queued()).toHaveLength(1);
  });
});

describe("sidebar", () => {
  const setHeight = (value) =>
    Object.defineProperty(Element.prototype, "clientHeight", {
      value,
      configurable: true,
    });
  const holder = () => document.getElementById("gb-wiki-sidebar");

  beforeEach(() => {
    mockConfig.formats = ["sidebar"];
    setHeight(5000);
    Object.defineProperty(document.querySelector(".gb-sidebar"), "offsetLeft", {
      value: 852,
    });
    Object.defineProperty(document.querySelector(".main"), "scrollWidth", {
      value: 820,
      configurable: true,
    });
  });

  it("fills the end of a tall sidebar", async () => {
    await run();
    expect(holder().parentElement.className).toBe("gb-sidebar");
    const [id, options] = queued()[0];
    expect(id).toBe("gb-wiki-sidebar");
    expect(options).toMatchObject({
      format: "sticky-stack",
      sizes: [[300, 250]],
      stickyStackLimit: 5,
      stickyStackSpace: 2,
    });
  });

  it.each([
    [
      "900px screen",
      () =>
        (window.matchMedia = (query) => ({
          matches: Number(query.match(/min-width: (\d+)px/)[1]) <= 900,
        })),
    ],
    ["too little space", () => setHeight(329)],
    ["no sidebar", () => document.querySelector(".gb-sidebar").remove()],
    [
      "table wider than the article",
      () =>
        Object.defineProperty(document.querySelector(".main"), "scrollWidth", {
          value: 853,
        }),
    ],
    [
      "releases toc",
      () =>
        (document.querySelector(".gb-sidebar").innerHTML =
          '<div class="gb-releases-toc"></div>'),
    ],
  ])("not created: %s", async (_label, breakIt) => {
    breakIt();
    await run();
    expect(holder()).toBeNull();
    expect(nitroScript()).toBeNull();
  });

  it("fills the column under the filters on listings", async () => {
    document.getElementById("content").innerHTML =
      '<div class="listing-sidebar"></div><div class="listing-main"></div>';
    const main = document.querySelector(".listing-main");
    const sidebar = document.querySelector(".listing-sidebar");
    Object.defineProperty(sidebar, "offsetLeft", { value: 991 });
    Object.defineProperty(main, "offsetLeft", { value: 60 });
    Object.defineProperty(main, "scrollWidth", { value: 901 });
    setHeight(330);
    await run();
    expect(holder().parentElement.className).toBe("listing-sidebar");
  });

  it("created from 901px up", async () => {
    window.matchMedia = (query) => ({
      matches: Number(query.match(/min-width: (\d+)px/)[1]) <= 901,
    });
    await run();
    expect(holder()).not.toBeNull();
  });

  it("not created if the editor opens before load", async () => {
    Object.defineProperty(document, "readyState", {
      value: "interactive",
      configurable: true,
    });
    await run();
    hooks["ve.activationStart"]();
    window.dispatchEvent(new Event("load"));
    expect(holder()).toBeNull();
  });

  it("waits for the page to finish loading", async () => {
    Object.defineProperty(document, "readyState", {
      value: "interactive",
      configurable: true,
    });
    await run();
    expect(holder()).toBeNull();
    window.dispatchEvent(new Event("load"));
    expect(holder()).not.toBeNull();
  });

  it("runs alongside the video with one script tag", async () => {
    mockConfig.formats = ["video", "sidebar"];
    await run();
    expect(queued()).toHaveLength(2);
    expect(document.querySelectorAll("script[data-gb-nitro]")).toHaveLength(1);
  });
});
