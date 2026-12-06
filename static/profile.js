"use strict";
(function () {
  const G = LHCGlobal,
    form = document.querySelector("#regional-form"),
    s = G.get();
  const field = (id) => document.getElementById(id);
  const country = field("region-country"),
    currency = field("region-currency"),
    locale = field("region-locale");
  country.add(new Option("Global / unspecified", ""));
  G.COUNTRIES.map((c) => [G.countryName(c), c])
    .sort((a, b) => a[0].localeCompare(b[0]))
    .forEach(([name, c]) => country.add(new Option(name, c)));
  G.currencies.forEach((c) => currency.add(new Option(c, c)));
  const names = {
    "en-GB": "English (UK)",
    "en-US": "English (US)",
    "en-IN": "English (India)",
    "en-CA": "English (Canada)",
    "en-AU": "English (Australia)",
    "de-DE": "German format",
    "fr-FR": "French format",
    "es-ES": "Spanish format",
    "pt-BR": "Brazilian Portuguese format",
    "ja-JP": "Japanese format",
  };
  G.LOCALES.forEach((l) => locale.add(new Option(names[l], l)));
  ["advName", "advBar", "advPhone", "firmName"].forEach((id) => {
    try {
      field(id).value = localStorage.getItem(id) || "";
    } catch {}
  });
  country.value = s.country;
  currency.value = s.currency;
  locale.value = s.locale;
  field("region-jurisdiction").value = s.jurisdiction;
  field("region-zone").value = s.timeZone;
  field("region-rate").value = s.hourlyRate;
  const zones =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : [
          "UTC",
          "Asia/Kolkata",
          "Europe/London",
          "America/New_York",
          "Australia/Sydney",
        ];
  ["UTC", ...zones].forEach((zone) =>
    field("region-zones").append(new Option(zone, zone)),
  );
  function preview() {
    try {
      field("region-preview").textContent =
        "Format preview: " +
        new Intl.NumberFormat(locale.value, {
          style: "currency",
          currency: currency.value,
          currencyDisplay: "code",
        }).format(1234.56) +
        " · " +
        new Intl.DateTimeFormat(locale.value, {
          dateStyle: "medium",
          timeZone: field("region-zone").value,
        }).format(new Date());
    } catch {
      field("region-preview").textContent =
        "Choose a valid time zone to preview your format.";
    }
  }
  form.addEventListener("input", preview);
  preview();
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const next = G.validate({
        country: country.value,
        jurisdiction: field("region-jurisdiction").value,
        currency: currency.value,
        locale: locale.value,
        timeZone: field("region-zone").value,
        hourlyRate: field("region-rate").value,
      });
      ["advName", "advBar", "advPhone", "firmName"].forEach((id) =>
        localStorage.setItem(id, field(id).value.trim()),
      );
      G.save(next);
      field("settings-status").textContent =
        "Saved. New matters use these defaults; existing amounts keep their currency.";
    } catch (e) {
      field("settings-status").textContent = "Could not save: " + e.message;
    }
  });
})();
