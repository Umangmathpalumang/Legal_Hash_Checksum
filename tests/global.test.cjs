const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
let storage = new Map();
global.localStorage = {
  getItem: (key) => storage.get(key) || null,
  setItem: (key, value) => storage.set(key, String(value)),
};
const G = require("../static/global.js");
beforeEach(() => storage.clear());
test("unsaved regional defaults are Global / INR; legacy record metadata is preserved", () => {
  assert.equal(G.get().country, "");
  assert.equal(G.get().currency, "INR");
  storage.set("lhc_cases", JSON.stringify([{ id: 1, fee: 5000 }]));
  assert.equal(G.get().country, "");
  assert.equal(G.countryOf({id: 1}), "IN");
  G.save({...G.get(), country: "US", currency: "USD"});
  assert.equal(G.get().country, "US");
  assert.equal(G.get().currency, "USD");
});
test("changing profile never relabels legacy money or matter context", () => {
  G.save({
    ...G.get(),
    country: "GB",
    jurisdiction: "England & Wales",
    currency: "GBP",
    timeZone: "Europe/London",
  });
  assert.equal(G.currencyOf({ amount: 1000 }), "INR");
  assert.equal(G.countryOf({ id: 1 }), "IN");
  assert.deepEqual(
    G.totals([
      { amount: 1000 },
      { amount: 25, currency: "GBP" },
      { amount: 5, currency: "USD" },
    ]),
    { INR: 1000, GBP: 25, USD: 5 },
  );
  assert.equal(G.stamp({ id: 1 }).currency, "INR");
  assert.equal(G.stamp().currency, "GBP");
});
test("invalid and corrupted settings do not crash the workspace", () => {
  assert.throws(() => G.save({ ...G.get(), timeZone: "Invalid/Zone" }));
  assert.throws(() => G.save({ ...G.get(), currency: "<svg>" }));
  assert.throws(() => G.save({ ...G.get(), hourlyRate: -1 }));
  storage.set(G.KEY, "{malformed");
  assert.equal(G.get().currency, "INR");
});
test("unavailable browser storage is reported on save", () => {
  const original = localStorage.setItem;
  localStorage.setItem = () => {
    throw new Error("Storage unavailable");
  };
  assert.throws(() => G.save(G.get()), /Storage unavailable/);
  localStorage.setItem = original;
});
test("date-only hearings are stable in opposite time zones", () => {
  for (const timeZone of ["America/Los_Angeles", "Pacific/Auckland"]) {
    G.save({ ...G.get(), timeZone, locale: "en-GB" });
    assert.equal(G.date("2026-12-06"), "6 Dec 2026");
    assert.equal(G.dateKey("2026-12-06"), "2026-12-06");
  }
  G.save({ ...G.get(), timeZone: "America/Los_Angeles" });
  assert.equal(G.dateKey("2026-12-06T01:00:00Z"), "2026-12-05");
  G.save({ ...G.get(), timeZone: "Pacific/Auckland" });
  assert.equal(G.dateKey("2026-12-06T23:00:00Z"), "2026-12-07");
});
test("invoice tax is opt-in and currency minor units determine rounding", () => {
  assert.deepEqual(
    G.invoiceTotals([{ amount: 99.99, currency: "GBP" }], "GBP", 0),
    { subtotal: 99.99, tax: 0, total: 99.99, taxRate: 0 },
  );
  assert.deepEqual(
    G.invoiceTotals([{ amount: 99.99, currency: "GBP" }], "GBP", 20),
    { subtotal: 99.99, tax: 20, total: 119.99, taxRate: 20 },
  );
  assert.equal(G.round(100.49, "JPY"), 100);
  assert.equal(G.round(100.5, "JPY"), 101);
  assert.equal(G.round(1.2345, "KWD"), 1.235);
});
test("mixed currencies and invalid amounts cannot be invoiced together", () => {
  assert.throws(
    () =>
      G.invoiceTotals(
        [{ amount: 100 }, { amount: 100, currency: "USD" }],
        "USD",
        0,
      ),
    /one currency/,
  );
  for (const tax of [-1, 101, "invalid"])
    assert.throws(() =>
      G.invoiceTotals([{ amount: 10, currency: "USD" }], "USD", tax),
    );
  assert.throws(() =>
    G.invoiceTotals([{ amount: -10, currency: "USD" }], "USD", 0),
  );
  assert.throws(() => G.invoiceTotals([], "USD", 0));
});
test("HTML and CSV exports preserve text without markup or spreadsheet formulas", () => {
  assert.equal(
    G.escape('<img src=x onerror="alert(1)">'),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
  );
  assert.equal(
    G.csv([
      ["=1+1", 'Name, "Example"', 0],
      ["line\nbreak", "@SUM(A1)", -3],
    ]),
    '"\'=1+1","Name, ""Example""","0"\r\n"line\nbreak","\'@SUM(A1)","-3"',
  );
});
