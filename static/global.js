/* Regional preferences and money/date rules shared by the browser workspace.
 * Legacy records without metadata always mean INR / India, never the current preference.
 */
"use strict";
(function (root) {
  const KEY = "lhc-regional-v1";
  const COUNTRIES =
    "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
      " ",
    );
  const FALLBACK_CURRENCIES = [
    "INR",
    "USD",
    "GBP",
    "EUR",
    "CAD",
    "AUD",
    "NZD",
    "SGD",
    "AED",
    "JPY",
    "CHF",
    "ZAR",
    "CNY",
    "HKD",
    "BRL",
    "MXN",
    "SAR",
    "BDT",
    "PKR",
    "LKR",
    "NPR",
    "NGN",
    "KES",
  ];
  const LOCALES = [
    "en-GB",
    "en-US",
    "en-IN",
    "en-CA",
    "en-AU",
    "de-DE",
    "fr-FR",
    "es-ES",
    "pt-BR",
    "ja-JP",
  ];
  const currencies =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("currency")
      : FALLBACK_CURRENCIES;
  const read = (key, fallback) => {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch {
      return fallback;
    }
  };
  const legacyUser = () =>
    ["lhc_cases", "lhc_time", "lhc_invoices"].some(
      (key) => Array.isArray(read(key, null)) && read(key, []).length,
    ) || Boolean(readString("advName"));
  function readString(key) {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  }
  const timezoneValid = (value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  };
  const browserZone = () =>
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  function defaults() {
    return {
      country: legacyUser() ? "IN" : "",
      jurisdiction: "",
      currency: legacyUser() ? "INR" : "USD",
      locale: legacyUser() ? "en-IN" : "en-GB",
      timeZone: browserZone(),
      hourlyRate: 0,
    };
  }
  function validate(value) {
    if (!value || typeof value !== "object")
      throw new Error("Enter your regional settings.");
    const s = { ...defaults(), ...value };
    if (s.country && !COUNTRIES.includes(s.country))
      throw new Error("Choose a country or Global / unspecified.");
    if (!currencies.includes(s.currency))
      throw new Error("Choose a supported currency.");
    if (!LOCALES.includes(s.locale))
      throw new Error("Choose a date and number format.");
    if (!timezoneValid(s.timeZone))
      throw new Error("Choose a valid time zone, such as Europe/London.");
    s.hourlyRate = Number(s.hourlyRate);
    if (
      !Number.isFinite(s.hourlyRate) ||
      s.hourlyRate < 0 ||
      s.hourlyRate > 1e9
    )
      throw new Error("Hourly rate must be between 0 and 1,000,000,000.");
    s.jurisdiction = String(s.jurisdiction || "")
      .trim()
      .slice(0, 120);
    return {
      country: s.country,
      jurisdiction: s.jurisdiction,
      currency: s.currency,
      locale: s.locale,
      timeZone: s.timeZone,
      hourlyRate: s.hourlyRate,
    };
  }
  function get() {
    try {
      return validate(read(KEY, defaults()));
    } catch {
      return defaults();
    }
  }
  function save(value) {
    const settings = validate(value);
    localStorage.setItem(KEY, JSON.stringify(settings)); // Storage failures must reach the UI.
    root.dispatchEvent?.(new CustomEvent("lhcregion", { detail: settings }));
    return settings;
  }
  function countryName(code) {
    if (!code) return "Global / unspecified";
    try {
      return new Intl.DisplayNames(["en"], { type: "region" }).of(code);
    } catch {
      return code;
    }
  }
  const currencyOf = (record) => record?.currency || "INR";
  const countryOf = (record) => record?.country ?? "IN";
  function money(amount, currency = get().currency) {
    return new Intl.NumberFormat(get().locale, {
      style: "currency",
      currency,
      currencyDisplay: "code",
    }).format(Number(amount) || 0);
  }
  function precision(currency) {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits;
  }
  function round(value, currency) {
    const scale = 10 ** precision(currency);
    return Math.round((Number(value) + Number.EPSILON) * scale) / scale;
  }
  function totals(records, field = "amount") {
    const result = {};
    records.forEach((record) => {
      const c = currencyOf(record),
        n = Number(record[field] || 0);
      if (Number.isFinite(n)) result[c] = round((result[c] || 0) + n, c);
    });
    return result;
  }
  function totalText(records, field = "amount") {
    const values = totals(records, field);
    return (
      Object.keys(values)
        .sort()
        .map((c) => money(values[c], c))
        .join(" · ") || money(0)
    );
  }
  function stamp(matter) {
    const s = get();
    return {
      country: matter ? countryOf(matter) : s.country,
      jurisdiction: matter ? matter.jurisdiction || "" : s.jurisdiction,
      currency: matter ? currencyOf(matter) : s.currency,
    };
  }
  function rateFor(currency) {
    return currency === get().currency ? get().hourlyRate : 0;
  }
  function dateKey(value = new Date()) {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
      return value;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: get().timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d);
    return ["year", "month", "day"]
      .map((t) => parts.find((p) => p.type === t).value)
      .join("-");
  }
  function daysUntil(value) {
    return Math.round(
      (Date.parse(value + "T00:00:00Z") -
        Date.parse(dateKey() + "T00:00:00Z")) /
        86400000,
    );
  }
  function date(
    value,
    options = { day: "numeric", month: "short", year: "numeric" },
  ) {
    if (!value) return "—";
    const onlyDate =
      typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
    const d = new Date(onlyDate ? value + "T12:00:00Z" : value);
    return Number.isNaN(d.getTime())
      ? "—"
      : new Intl.DateTimeFormat(get().locale, {
          ...options,
          timeZone: onlyDate ? "UTC" : get().timeZone,
        }).format(d);
  }
  function invoiceTotals(entries, currency, taxRate) {
    const rate = Number(taxRate);
    if (!entries.length) throw new Error("No time entries in this range.");
    if (!Number.isFinite(rate) || rate < 0 || rate > 100)
      throw new Error("Tax must be between 0% and 100%.");
    if (entries.some((e) => currencyOf(e) !== currency))
      throw new Error(
        "Choose one currency per invoice. Amounts are never converted.",
      );
    if (
      entries.some(
        (e) => !Number.isFinite(Number(e.amount)) || Number(e.amount) < 0,
      )
    )
      throw new Error("Check the amounts in the time entries.");
    const subtotal = round(
      entries.reduce((s, e) => s + Number(e.amount), 0),
      currency,
    );
    const tax = round((subtotal * rate) / 100, currency);
    return {
      subtotal,
      tax,
      total: round(subtotal + tax, currency),
      taxRate: rate,
    };
  }
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  function csv(rows) {
    return rows
      .map((row) =>
        row
          .map((value) => {
            let s = String(value ?? "");
            if (typeof value !== "number" && /^[\s]*[=+\-@]/.test(s))
              s = "'" + s;
            return '"' + s.replace(/"/g, '""') + '"';
          })
          .join(","),
      )
      .join("\r\n");
  }
  function download(content, name, type = "text/plain") {
    const url = URL.createObjectURL(
      new Blob([content], { type: type + ";charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  root.LHCGlobal = {
    KEY,
    COUNTRIES,
    currencies,
    LOCALES,
    get,
    save,
    validate,
    countryName,
    currencyOf,
    countryOf,
    money,
    precision,
    round,
    totals,
    totalText,
    stamp,
    rateFor,
    dateKey,
    date,
    daysUntil,
    invoiceTotals,
    escape,
    csv,
    download,
  };
  if (typeof module !== "undefined") module.exports = root.LHCGlobal;
  if (typeof document !== "undefined")
    document.addEventListener("DOMContentLoaded", () => {
      const settings = get();
      document.querySelectorAll("[data-regional-summary]").forEach((el) => {
        el.textContent =
          countryName(settings.country) + " · " + settings.currency;
      });
      if (document.querySelector(".lhc-workspace")) {
        const host = document.querySelector(".page, .case-layout");
        if (host) {
          const bar = document.createElement("div");
          bar.className = "regional-bar no-print";
          bar.innerHTML =
            '<svg class="ui-icon" aria-hidden="true"><use href="/static/site-icons.svg?v=20261206-global#globe"/></svg><span>' +
            escape(countryName(settings.country)) +
            " · " +
            escape(settings.currency) +
            ' <small>Saved in this browser</small></span><a href="/profile">Regional settings</a>';
          host.before(bar);
        }
      }
    });
})(typeof window !== "undefined" ? window : globalThis);
