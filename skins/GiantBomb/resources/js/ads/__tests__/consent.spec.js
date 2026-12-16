// fakes nitro's popup
const {
  CONSENT_ID,
  setAnalyticsChoice,
  watchNitroConsent,
} = require("../consent.js");

const w = window;
let emit;
let custom;

function load() {
  watchNitroConsent();
  document.dispatchEvent(new CustomEvent("nitroAds.loaded"));
}
function answer(purposeOne, consent) {
  emit("useractioncomplete", purposeOne);
  custom = consent;
  jest.runAllTimers();
}
const choice = () => document.cookie.match(/gb_analytics=([01])/)?.[1];

beforeEach(() => {
  jest.useFakeTimers();
  document.cookie = "gb_analytics=; path=/; max-age=0";
  custom = false;
  w.gtag = jest.fn();
  w.fetch = jest.fn(() => Promise.resolve());
  w.__tcfapi = jest.fn((command, _v, cb, parameter) => {
    if (command === "addEventListener") {
      emit = (eventStatus, purposeOne = false, success = true) =>
        cb({ eventStatus, purpose: { consents: { 1: purposeOne } } }, success);
    } else if (command === "hasCustomConsent") {
      cb(parameter === CONSENT_ID ? custom : null);
    }
  });
});
afterEach(() => {
  jest.useRealTimers();
  delete w.__tcfapi;
  delete w.gtag;
});

it("asks nitro for the id set up in their panel", () => {
  expect(CONSENT_ID).toBe("gb_analytics");
});

it("does nothing outside the GDPR regions, where Nitro defines no __tcfapi", () => {
  delete w.__tcfapi;
  expect(load).not.toThrow();
  expect(w.gtag).not.toHaveBeenCalled();
});

it("changes nothing while the prompt is open", () => {
  load();
  emit("cmpuishown");
  jest.runAllTimers();
  expect(choice()).toBeUndefined();
  expect(w.gtag).not.toHaveBeenCalled();
});

it("accept turns analytics on", () => {
  load();
  emit("cmpuishown");
  answer(true, true);
  expect(choice()).toBe("1");
  expect(w.gtag).toHaveBeenLastCalledWith("consent", "update", {
    analytics_storage: "granted",
  });
});

it.each([
  ["rejected", false, false],
  [
    "rejected after an earlier yes (Nitro keeps the custom consent)",
    false,
    true,
  ],
  ["ads accepted, analytics left off", true, false],
  ["rejected, and the consent does not exist in the panel", false, null],
])("%s: analytics is off", (_label, purposeOne, consent) => {
  load();
  emit("cmpuishown");
  answer(purposeOne, consent);
  expect(choice()).toBe("0");
  expect(w.gtag).toHaveBeenLastCalledWith("consent", "update", {
    analytics_storage: "denied",
  });
});

it("accept saves nothing while the consent does not exist in the panel (they were not asked)", () => {
  load();
  emit("cmpuishown");
  answer(true, null);
  expect(choice()).toBeUndefined();
  expect(w.gtag).not.toHaveBeenCalled();
});

it("a saved yes reported on load is used when we have no choice yet", () => {
  load();
  answer(true, true);
  expect(choice()).toBe("1");
});

it("a saved yes reported on load does not undo a later no on our own page", () => {
  document.cookie = "gb_analytics=0; path=/";
  load();
  answer(true, true);
  expect(choice()).toBe("0");
});

it("a saved no reported on load does not undo a later yes on our own page", () => {
  document.cookie = "gb_analytics=1; path=/";
  load();
  answer(false, false);
  expect(choice()).toBe("1");
});

it("off on our page survives opening the prompt and saving it unchanged; a no and then a yes still count", () => {
  load();
  emit("cmpuishown");
  answer(true, true);
  setAnalyticsChoice(false);
  emit("cmpuishown", true);
  answer(true, true);
  expect(choice()).toBe("0");
  emit("cmpuishown", true);
  answer(false, true);
  emit("cmpuishown", false);
  answer(true, true);
  expect(choice()).toBe("1");
});

it("a new yes counts when a link inside the panel reports the prompt again before saving", () => {
  document.cookie = "gb_analytics=0; path=/";
  load();
  emit("cmpuishown", true);
  custom = true; // ticked, not saved
  emit("cmpuishown", true);
  answer(true, true);
  expect(choice()).toBe("1");
});

it("an off that is kept is saved again, so it does not expire before the yes in Nitro", () => {
  custom = true;
  document.cookie = "gb_analytics=0; path=/";
  load();
  emit("cmpuishown", true);
  const spy = jest.spyOn(document, "cookie", "set");
  answer(true, true);
  expect(spy).toHaveBeenCalledWith(expect.stringContaining("gb_analytics=0"));
  spy.mockRestore();
});

it("a repeated event after an answer does not undo a later choice on our own page", () => {
  load();
  emit("cmpuishown");
  answer(true, true);
  setAnalyticsChoice(false);
  answer(true, true);
  expect(choice()).toBe("0");
});

it("reopening the prompt and answering again replaces the choice, both ways", () => {
  document.cookie = "gb_analytics=0; path=/";
  load();
  answer(false, false);
  emit("cmpuishown");
  answer(true, true);
  expect(choice()).toBe("1");
  emit("cmpuishown");
  answer(false, true);
  expect(choice()).toBe("0");
});

it("ignores a failed callback", () => {
  load();
  emit("useractioncomplete", true, false);
  custom = true;
  jest.runAllTimers();
  expect(choice()).toBeUndefined();
});

describe("saving a choice", () => {
  const keepCalls = () =>
    w.fetch.mock.calls.filter(([url]) => url === "/api/privacy/keep-opt-outs");
  const setGpc = () =>
    Object.defineProperty(navigator, "globalPrivacyControl", {
      value: true,
      configurable: true,
    });

  afterEach(() => {
    delete navigator.globalPrivacyControl;
    ["_ga", "_ga_X", "other", "gb_consent", "gb_ad_optout"].forEach((name) => {
      document.cookie = `${name}=; path=/; max-age=0`;
    });
  });

  it("keeps the cookie for a year", () => {
    const spy = jest.spyOn(document, "cookie", "set");
    setAnalyticsChoice(true);
    expect(spy.mock.calls[0][0]).toBe(
      "gb_analytics=1; Path=/; Max-Age=31536000; SameSite=Lax",
    );
    spy.mockRestore();
  });

  it("off deletes google's cookies and leaves others", () => {
    document.cookie = "_ga=1; path=/";
    document.cookie = "_ga_X=1; path=/";
    document.cookie = "other=1; path=/";
    setAnalyticsChoice(false);
    expect(document.cookie).not.toContain("_ga");
    expect(document.cookie).toContain("other=1");
  });

  it("global privacy control beats a yes", () => {
    setGpc();
    setAnalyticsChoice(true);
    expect(w.gtag).toHaveBeenLastCalledWith("consent", "update", {
      analytics_storage: "denied",
    });
  });

  it.each([
    ["global privacy control", setGpc],
    [
      "an old klaro no",
      () => {
        document.cookie = "gb_consent=%7B%22analytics%22%3Afalse%7D; path=/";
      },
    ],
  ])("a saved nitro yes does not override %s", (_label, optOut) => {
    optOut();
    load();
    answer(true, true);
    expect(choice()).toBeUndefined();
  });

  it("uses a saved yes reported as tcloaded", () => {
    load();
    custom = true;
    emit("tcloaded", true);
    jest.runAllTimers();
    expect(choice()).toBe("1");
  });

  it("asks the server to keep an opt-out, not a yes", () => {
    setAnalyticsChoice(true);
    expect(keepCalls()).toHaveLength(0);
    setAnalyticsChoice(false);
    expect(keepCalls()).toHaveLength(1);
    expect(keepCalls()[0][1].method).toBe("POST");
  });

  it("a yes still keeps an ad opt-out", () => {
    document.cookie = "gb_ad_optout=1; path=/";
    setAnalyticsChoice(true);
    expect(keepCalls()).toHaveLength(1);
  });

  it("cancels the request when the choice changes", () => {
    setAnalyticsChoice(false);
    const { signal } = keepCalls()[0][1];
    expect(signal.aborted).toBe(false);
    setAnalyticsChoice(true);
    expect(signal.aborted).toBe(true);
  });

  it("announces the choice", () => {
    const heard = jest.fn();
    window.addEventListener("gb:analytics-choice", heard, { once: true });
    setAnalyticsChoice(true);
    expect(heard).toHaveBeenCalled();
  });
});
