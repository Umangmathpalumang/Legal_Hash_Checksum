"use strict";
(function () {
  const G = LHCGlobal,
    field = (id) => document.getElementById(id),
    form = field("draft-form");
  field("draft-date").value = G.dateKey();
  field("draft-jurisdiction").value = G.get().jurisdiction;
  try {
    field("draft-author").value = localStorage.getItem("advName") || "";
  } catch {}
  function values() {
    return Object.fromEntries(
      [
        "title",
        "reference",
        "date",
        "author",
        "recipient",
        "jurisdiction",
        "text",
      ].map((key) => [key, field("draft-" + key).value.trim()]),
    );
  }
  function content() {
    if (!form.reportValidity()) return null;
    const v = values();
    if (!v.title || !v.text) {
      field("draft-status").textContent = "Enter a title and document text.";
      return null;
    }
    return v;
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const v = content();
    if (!v) return;
    const meta = [
      ["Reference", v.reference],
      ["Date", G.date(v.date)],
      ["Prepared by", v.author],
      ["Recipient", v.recipient],
      ["Jurisdiction / context", v.jurisdiction],
    ].filter(([, value]) => value);
    field("document-paper").innerHTML =
      "<h1>" +
      G.escape(v.title) +
      "</h1><dl>" +
      meta
        .map(
          ([key, value]) =>
            "<div><dt>" + key + "</dt><dd>" + G.escape(value) + "</dd></div>",
        )
        .join("") +
      '</dl><div class="document-body">' +
      v.text
        .split(/\n\s*\n/)
        .map((p) => "<p>" + G.escape(p) + "</p>")
        .join("") +
      "</div>";
    field("draft-preview").hidden = false;
    document.body.classList.add("document-preview-open");
    field("draft-print").focus();
    window.scrollTo(0, 0);
  });
  field("draft-edit").addEventListener("click", () => {
    document.body.classList.remove("document-preview-open");
    field("draft-preview").hidden = true;
    field("draft-title").focus();
  });
  field("draft-print").addEventListener("click", () => window.print());
  field("draft-download").addEventListener("click", () => {
    const v = content();
    if (!v) return;
    const text =
      v.title +
      "\n\n" +
      [
        ["Reference", v.reference],
        ["Date", G.date(v.date)],
        ["Prepared by", v.author],
        ["Recipient", v.recipient],
        ["Jurisdiction / context", v.jurisdiction],
      ]
        .filter(([, x]) => x)
        .map(([k, x]) => k + ": " + x)
        .join("\n") +
      "\n\n" +
      v.text;
    G.download(text, "Document-draft.txt");
    field("draft-status").textContent = "Text download prepared.";
  });
})();
