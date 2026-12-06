"use strict";
const G = LHCGlobal,
  $ = (id) => document.getElementById(id),
  esc = G.escape;
let timerRunning = false,
  timerIv = null,
  timerStarted = 0,
  timerContext = null,
  currentInvoice = null;
function read(key) {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}
function write(key, rows) {
  localStorage.setItem(key, JSON.stringify(rows));
}
function getCases() {
  return read("lhc_cases");
}
function getTimes() {
  return read("lhc_time");
}
function getInvoices() {
  return read("lhc_invoices");
}
function getTrust() {
  return read("lhc_trust");
}
function showToast(message) {
  const t = $("toast");
  $("toastMsg").textContent = message;
  t.style.transform = "translateX(-50%) translateY(0)";
  t.style.opacity = "1";
  setTimeout(() => {
    t.style.opacity = "0";
    t.style.transform = "translateX(-50%) translateY(80px)";
  }, 3500);
}
function perform(action) {
  try {
    action();
  } catch (e) {
    showToast(e.message || "Could not save in this browser.");
  }
}
function toggleTheme() {
  LHCTheme.toggle();
}
function openSidebar() {
  $("sidebar").classList.add("open");
  $("sidebarOv").classList.add("open");
  document.body.style.overflow = "hidden";
}
function closeSidebar() {
  $("sidebar").classList.remove("open");
  $("sidebarOv").classList.remove("open");
  document.body.style.overflow = "";
}
function matter(id) {
  return getCases().find((c) => String(c.id) === String(id));
}
function options(first) {
  return (
    '<option value="">' +
    first +
    "</option>" +
    getCases()
      .map(
        (c) =>
          '<option value="' +
          esc(c.id) +
          '">' +
          esc(c.clientName || c.title || "Matter") +
          " (" +
          esc(c.caseId) +
          ") · " +
          G.currencyOf(c) +
          "</option>",
      )
      .join("")
  );
}
function currencyOptions(select, value) {
  const codes = [
    ...new Set([
      G.get().currency,
      ...getTimes().map(G.currencyOf),
      ...getInvoices().map(G.currencyOf),
      ...G.currencies,
    ]),
  ];
  select.replaceChildren(...codes.map((c) => new Option(c, c)));
  select.value = value;
}
function populateCaseSels() {
  ["me_case", "mtm_case"].forEach(
    (id) => ($(id).innerHTML = options("Unassigned work")),
  );
  $("qi_case").innerHTML = options("Unassigned work");
  $("teFilterCase").innerHTML = options("All matters");
  $("timerSel").innerHTML = options("Select matter…");
}
function defaultRate(c) {
  return c
    ? (c.hourlyRate ?? (!c.currency ? 1500 : LHCGlobal.rateFor(c.currency)))
    : LHCGlobal.get().hourlyRate;
}
function updateTimerCase() {
  const c = matter($("timerSel").value);
  $("timerCaseName").textContent = c
    ? (c.title || c.clientName) + " · " + G.currencyOf(c)
    : "No matter selected";
  $("timer_rate").value = defaultRate(c);
}
function validRate(input) {
  const n = Number(input.value);
  if (!input.value.trim() || !Number.isFinite(n) || n < 0 || n > 1e9)
    throw new Error("Enter an hourly rate between 0 and 1,000,000,000.");
  return n;
}
function createEntry(cid, minutes, note, date, rate, context) {
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 525600)
    throw new Error("Duration must be between 1 and 525,600 minutes.");
  const c = matter(cid),
    meta = context || G.stamp(c);
  return {
    id: Date.now(),
    caseId: cid || "",
    caseName: c?.clientName || "Unassigned work",
    caseIdStr: c?.caseId || "",
    minutes,
    note,
    date,
    rate,
    amount: G.round((minutes / 60) * rate, meta.currency),
    ...meta,
  };
}
function saveEntry(entry) {
  const rows = getTimes();
  rows.push(entry);
  write("lhc_time", rows);
  updateStats();
  renderTimeTable();
  showToast("Time entry saved · " + G.money(entry.amount, entry.currency));
}
function toggleTimer() {
  if (timerRunning) {
    stopTimer();
    return;
  }
  perform(() => {
    const cid = $("timerSel").value;
    if (!cid) throw new Error("Select a matter first.");
    const rate = validRate($("timer_rate"));
    timerContext = { cid, rate, ...G.stamp(matter(cid)) };
    timerRunning = true;
    timerStarted = Date.now();
    $("timerSel").disabled = true;
    $("timer_rate").disabled = true;
    $("timerStartBtn").style.display = "none";
    $("timerStopBtn").style.display = "";
    timerIv = setInterval(() => {
      const sec = Math.floor((Date.now() - timerStarted) / 1000);
      $("timerDisp").textContent = [
        Math.floor(sec / 3600),
        Math.floor((sec % 3600) / 60),
        sec % 60,
      ]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
    }, 1000);
  });
}
function stopTimer() {
  if (!timerRunning) return;
  perform(() => {
    const minutes = Math.round((Date.now() - timerStarted) / 60000);
    if (minutes >= 1)
      saveEntry(
        createEntry(
          timerContext.cid,
          minutes,
          "Timer",
          new Date().toISOString(),
          timerContext.rate,
          timerContext,
        ),
      );
    else showToast("Under 1 minute; no entry saved.");
    clearInterval(timerIv);
    timerRunning = false;
    timerContext = null;
    $("timerSel").disabled = false;
    $("timer_rate").disabled = false;
    $("timerStartBtn").style.display = "";
    $("timerStopBtn").style.display = "none";
    $("timerDisp").textContent = "00:00:00";
  });
}
function logTimeEntry() {
  perform(() => {
    const date = $("me_date").value;
    if (!date) throw new Error("Choose the work date.");
    saveEntry(
      createEntry(
        $("me_case").value,
        Number($("me_mins").value),
        $("me_note").value.trim() || "Time entry",
        date,
        validRate($("me_rate")),
      ),
    );
    $("me_mins").value = "";
    $("me_note").value = "";
  });
}
function renderTimeTable() {
  let rows = getTimes();
  const cid = $("teFilterCase").value;
  if (cid) rows = rows.filter((e) => String(e.caseId) === cid);
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  $("timeTable").innerHTML =
    rows
      .map(
        (e) =>
          '<tr><td><input type="checkbox" class="entry-cb" value="' +
          esc(e.id) +
          '"' +
          (e.invoiceId ? " disabled" : "") +
          ' aria-label="Select time entry"></td><td>' +
          esc(G.date(e.date)) +
          "</td><td>" +
          esc(e.caseName || "Unassigned work") +
          "</td><td>" +
          esc(e.note || "Entry") +
          (e.invoiceId
            ? "<br><small>Invoiced: " + esc(e.invoiceId) + "</small>"
            : "") +
          "</td><td>" +
          esc(e.minutes) +
          "m</td><td>" +
          esc(G.money(e.amount, G.currencyOf(e))) +
          "</td><td>" +
          (e.invoiceId
            ? ""
            : '<button class="btn btn-d" aria-label="Delete time entry" onclick="delEntry(' +
              Number(e.id) +
              ')">Delete</button>') +
          "</td></tr>",
      )
      .join("") || '<tr><td colspan="7">No time entries yet.</td></tr>';
  $("selAll").checked = false;
}
function delEntry(id) {
  perform(() => {
    write(
      "lhc_time",
      getTimes().filter((e) => e.id !== id || e.invoiceId),
    );
    renderTimeTable();
    updateStats();
  });
}
function toggleSelAll(checked) {
  document
    .querySelectorAll(".entry-cb:not(:disabled)")
    .forEach((cb) => (cb.checked = checked));
}
function deleteSelectedEntries() {
  const ids = [...document.querySelectorAll(".entry-cb:checked")].map(
    (cb) => cb.value,
  );
  if (!ids.length || !confirm("Delete " + ids.length + " time entries?"))
    return;
  perform(() => {
    write(
      "lhc_time",
      getTimes().filter((e) => e.invoiceId || !ids.includes(String(e.id))),
    );
    renderTimeTable();
    updateStats();
  });
}
function updateStats() {
  const all = getTimes(),
    month = G.dateKey().slice(0, 7),
    rows = all.filter((e) => G.dateKey(e.date).startsWith(month));
  $("sBilled").textContent = G.totalText(rows);
  $("sEntries").textContent =
    rows.length + " entries · currencies shown separately";
  $("sHours").textContent =
    (all.reduce((s, e) => s + Number(e.minutes || 0), 0) / 60).toFixed(1) + "h";
  $("sAvgRate").textContent = "No currency conversion";
  const paid = getInvoices().filter((i) => i.status === "paid"),
    unpaid = getInvoices().filter((i) => i.status !== "paid");
  $("sCollected").textContent = G.totalText(paid, "total");
  $("sInvoicesPaid").textContent = paid.length + " marked paid";
  $("sOutstanding").textContent = G.totalText(unpaid, "total");
  $("sUnpaidInv").textContent = unpaid.length + " unpaid";
  const retainers = getTrust().map((e) => ({
    ...e,
    amount: (e.type === "credit" ? 1 : -1) * Number(e.amount || 0),
  }));
  $("trustBalance").textContent = G.totalText(retainers);
}
function prefillInvoice() {
  if (!$("qi_to").value) $("qi_to").value = G.dateKey();
  const prior = new Date(Date.now() - 30 * 86400000);
  if (!$("qi_from").value) $("qi_from").value = G.dateKey(prior);
  const c = matter($("qi_case").value);
  currencyOptions($("qi_currency"), G.stamp(c).currency);
  $("qi_currency").disabled = Boolean(c);
}
function focusInvoiceForm() {
  $("qi_case").scrollIntoView({ block: "center" });
  $("qi_case").focus();
}
function generateInvoice() {
  perform(() => {
    const cid = $("qi_case").value,
      c = matter(cid),
      currency = $("qi_currency").value,
      from = $("qi_from").value,
      to = $("qi_to").value;
    if (from && to && from > to)
      throw new Error("The start date must be before the end date.");
    const entries = getTimes()
      .filter(
        (e) =>
          String(e.caseId || "") === cid &&
          !e.invoiceId &&
          G.currencyOf(e) === currency &&
          (!from || G.dateKey(e.date) >= from) &&
          (!to || G.dateKey(e.date) <= to),
      )
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const amounts = G.invoiceTotals(entries, currency, $("qi_tax_rate").value),
      taxLabel = $("qi_tax_label").value.trim() || "Tax",
      firm = $("qi_firm").value.trim() || "Legal services",
      adv = $("qi_adv").value.trim(),
      bar = $("qi_bar").value.trim(),
      payment = $("qi_payment").value.trim();
    const invNo = "INV-" + String(getInvoices().length + 1).padStart(4, "0");
    const money = (n) => esc(G.money(n, currency));
    const rows = entries
      .map(
        (e) =>
          "<tr><td>" +
          esc(G.date(e.date)) +
          "</td><td>" +
          esc(e.note || "Legal services") +
          "</td><td>" +
          (e.minutes / 60).toFixed(2) +
          "</td><td>" +
          money(e.rate ?? 0) +
          "/hr</td><td>" +
          money(e.amount) +
          "</td></tr>",
      )
      .join("");
    const html =
      '<div class="inv-hd"><div><div class="inv-firm">' +
      esc(firm) +
      '</div><div class="inv-sub">' +
      esc(adv) +
      (bar ? " · Registration: " + esc(bar) : "") +
      '</div></div><div class="inv-meta"><div class="inv-no">' +
      invNo +
      '</div><div class="inv-date">Date: ' +
      esc(G.date(G.dateKey())) +
      '</div><div class="inv-date">Currency: ' +
      currency +
      '</div></div></div><div class="inv-parties"><div><div class="inv-party-lbl">Bill to</div><div class="inv-party-name">' +
      esc(c?.clientName || "Client") +
      '</div><div class="inv-party-detail">' +
      esc(c?.address || "") +
      '</div></div><div><div class="inv-party-lbl">Matter</div><div class="inv-party-name">' +
      esc(c?.title || "Unassigned work") +
      '</div><div class="inv-party-detail">' +
      esc(c?.jurisdiction || "") +
      '</div></div></div><table class="inv-tbl"><thead><tr><th>Date</th><th>Description</th><th>Hours</th><th>Rate</th><th>Amount</th></tr></thead><tbody>' +
      rows +
      '</tbody></table><div class="inv-total-section"><div class="inv-totals"><div class="inv-total-row"><span>Sub-total</span><span>' +
      money(amounts.subtotal) +
      "</span></div>" +
      (amounts.taxRate
        ? '<div class="inv-total-row"><span>' +
          esc(taxLabel) +
          " @ " +
          amounts.taxRate +
          "%</span><span>" +
          money(amounts.tax) +
          "</span></div>"
        : "") +
      '<div class="inv-total-row grand"><span>TOTAL DUE</span><span>' +
      money(amounts.total) +
      "</span></div></div></div>" +
      (payment
        ? '<div style="margin-top:24px"><strong>Payment instructions</strong><p style="white-space:pre-wrap">' +
          esc(payment) +
          "</p></div>"
        : "") +
      '<div class="inv-footer">Prepared using Legal Hash Checksum</div>';
    currentInvoice = {
      invNo,
      firm,
      adv,
      currency,
      country: c ? G.countryOf(c) : G.get().country,
      jurisdiction: c?.jurisdiction || G.get().jurisdiction,
      ...amounts,
      taxLabel,
      clientName: c?.clientName || "Client",
      caseId: c?.caseId || "",
      date: new Date().toISOString(),
      status: "unpaid",
      entryIds: entries.map((e) => e.id),
      entrySnapshot: JSON.stringify(entries),
      html,
    };
    showInvoice(html);
    window.gaEvent?.("invoice_prepared");
  });
}
function showInvoice(html) {
  $("invPaper").innerHTML = html;
  $("invoiceSection").style.display = "block";
  document.body.classList.add("invoice-preview-open");
  document.querySelector(".page").style.display = "none";
  $("invPaper").scrollIntoView({ block: "start" });
}
function hideInvoice() {
  document.body.classList.remove("invoice-preview-open");
  $("invoiceSection").style.display = "none";
  document.querySelector(".page").style.display = "block";
  currentInvoice = null;
}
function saveInvoiceToPast() {
  perform(() => {
    if (!currentInvoice) throw new Error("Prepare a new invoice first.");
    const times = getTimes(),
      selected = times
        .filter((e) => currentInvoice.entryIds.includes(e.id))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (JSON.stringify(selected) !== currentInvoice.entrySnapshot)
      throw new Error(
        "The time entries changed. Close and prepare the invoice again.",
      );
    const invs = getInvoices();
    if (invs.some((i) => i.invNo === currentInvoice.invNo))
      throw new Error(
        "This invoice number is already saved. Prepare it again.",
      );
    const saved = { ...currentInvoice };
    delete saved.entrySnapshot;
    invs.unshift(saved);
    write("lhc_invoices", invs);
    try {
      write(
        "lhc_time",
        times.map((e) =>
          saved.entryIds.includes(e.id) ? { ...e, invoiceId: saved.invNo } : e,
        ),
      );
    } catch (e) {
      write(
        "lhc_invoices",
        invs.filter((i) => i !== saved),
      );
      throw e;
    }
    hideInvoice();
    renderPastInvoices();
    renderTimeTable();
    updateStats();
    showToast("Invoice saved.");
  });
}
function printInvoice() {
  window.print();
}
function renderPastInvoices() {
  const invs = getInvoices().slice(0, 10);
  $("pastInvoicesList").innerHTML = invs.length
    ? '<table class="tbl"><thead><tr><th>Invoice</th><th>Client</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
      invs
        .map(
          (i, index) =>
            "<tr><td>" +
            esc(i.invNo) +
            "</td><td>" +
            esc(i.clientName) +
            "</td><td>" +
            esc(G.money(i.total, G.currencyOf(i))) +
            "</td><td>" +
            esc(i.status) +
            "</td><td>" +
            (i.html
              ? '<button class="btn" onclick="viewInvoice(' +
                index +
                ')">View</button>'
              : "") +
            (i.status !== "paid"
              ? '<button class="btn" onclick="markPaid(' +
                index +
                ')">Mark paid</button>'
              : "") +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table>"
    : '<p style="padding:16px">No saved invoices yet.</p>';
}
function viewInvoice(index) {
  const invoice = getInvoices()[index];
  if (invoice?.html) {
    currentInvoice = null;
    showInvoice(invoice.html);
  }
}
function markPaid(index) {
  perform(() => {
    const invs = getInvoices();
    if (!invs[index]) return;
    invs[index].status = "paid";
    write("lhc_invoices", invs);
    renderPastInvoices();
    updateStats();
  });
}
function exportInvoices() {
  const rows = [
    [
      "Invoice",
      "Client",
      "Matter",
      "Date",
      "Currency",
      "Subtotal",
      "Tax",
      "Total",
      "Status",
    ],
    ...getInvoices().map((i) => [
      i.invNo,
      i.clientName,
      i.caseId,
      G.dateKey(i.date),
      G.currencyOf(i),
      Number(i.subtotal || 0),
      Number(i.tax ?? i.gst ?? 0),
      Number(i.total || 0),
      i.status,
    ]),
  ];
  G.download(G.csv(rows), "Invoices.csv", "text/csv");
}
function addTrustEntry() {
  perform(() => {
    const amount = Number($("ta_amt").value);
    if (!Number.isFinite(amount) || amount <= 0)
      throw new Error("Enter an amount greater than 0.");
    const currency = $("ta_currency").value,
      entries = getTrust();
    entries.push({
      id: Date.now(),
      amount: G.round(amount, currency),
      currency,
      type: $("ta_type").value,
      note: $("ta_note").value.trim(),
      date: new Date().toISOString(),
    });
    write("lhc_trust", entries);
    $("ta_amt").value = "";
    $("ta_note").value = "";
    renderTrustLedger();
    updateStats();
  });
}
function renderTrustLedger() {
  $("trustLedger").innerHTML =
    getTrust()
      .slice()
      .reverse()
      .slice(0, 8)
      .map(
        (e) =>
          '<div style="padding:8px 0;border-bottom:1px solid var(--bd)">' +
          esc(e.note || "Retainer note") +
          " · " +
          esc(G.date(e.date)) +
          " · " +
          (e.type === "credit" ? "+" : "−") +
          esc(G.money(e.amount, G.currencyOf(e))) +
          "</div>",
      )
      .join("") || "<p>No retainer notes.</p>";
}
function closeTeModal() {
  $("teModal").classList.remove("open");
}
function saveTeModal() {
  perform(() => {
    const date = $("mtm_date").value;
    if (!date) throw new Error("Choose the work date.");
    saveEntry(
      createEntry(
        $("mtm_case").value,
        Number($("mtm_mins").value),
        $("mtm_note").value.trim() || "Time entry",
        date,
        validRate($("mtm_rate")),
      ),
    );
    closeTeModal();
  });
}
populateCaseSels();
prefillInvoice();
currencyOptions($("ta_currency"), G.get().currency);
$("me_date").value = G.dateKey();
$("mtm_date").value = G.dateKey();
$("me_rate").value = G.get().hourlyRate;
$("mtm_rate").value = G.get().hourlyRate;
["me_case", "mtm_case"].forEach((id) =>
  $(id).addEventListener("change", () => {
    $(id === "me_case" ? "me_rate" : "mtm_rate").value = defaultRate(
      matter($(id).value),
    );
  }),
);
try {
  $("qi_firm").value = localStorage.getItem("firmName") || "";
  $("qi_adv").value = localStorage.getItem("advName") || "";
  $("qi_bar").value = localStorage.getItem("advBar") || "";
} catch {}
updateStats();
renderTimeTable();
renderPastInvoices();
renderTrustLedger();
window.addEventListener("storage", (event) => {
  if (["lhc_time", "lhc_invoices", "lhc_trust"].includes(event.key)) {
    updateStats();
    renderTimeTable();
    renderPastInvoices();
    renderTrustLedger();
  }
});
window.addEventListener("beforeunload", (event) => {
  if (timerRunning) {
    event.preventDefault();
    event.returnValue = "";
  }
});
