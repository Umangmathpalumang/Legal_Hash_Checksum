# Global workspace foundation

Legal Hash Checksum now has a worldwide layer alongside its India collection. The original blue identity and layered SVG logo are retained. The interface is English; regional date/number formats do not translate the interface or legal content.

Hash PDF/CSV reports share one result pipeline for single files and batches. Changing files or algorithms invalidates previous results; report buttons stay disabled until current hashes are ready. The release checks include a real synthetic PDF, algorithm changes, duplicate filenames, replacement during a slow read, and read failures.

New or unsaved regional profiles default to **Global / unspecified · INR**. Explicitly saved regional settings are respected, and existing record currencies are unchanged.

## Working features

- `/profile`: professional identity, country/territory, free-text legal jurisdiction, supported billing currency, number/date format, IANA time zone and hourly rate. Existing `advName`, `advBar` and `advPhone` keys remain compatible with Indian forms.
- `/regions`: explicit coverage and limitations. `/tools?region=global` lists five worldwide tools; `region=india` lists fourteen India-specific tools. Region, category and search filters compose and support browser navigation. A plain HTML list remains available without JavaScript.
- `/hash`: neutral integrity report PDF/CSV with file names, sizes and computed hashes. Duplicate file names are retained as separate entries. The India BSA drafts remain available. The old US-law dropdown is removed because the underlying certificate was not a complete US workflow.
- `/document-draft`: general document editor with author, recipient, reference, date, context, printable preview, continuation pages and text download. Documents are not uploaded or autosaved.
- `/cases`: new matters carry country, jurisdiction, currency and hourly rate. Existing records without metadata mean INR/India. Currency is fixed after saving a matter; changing profile defaults never converts an existing balance.
- `/billing`: explicit currencies on time entries, invoices and retainer notes; separate totals for each currency; tax defaults to zero and is configured by the user. Invoices include one matter or unassigned work and one currency, excluding already-invoiced entries. Saved invoice previews retain their original currency and tax. CSV exports identify currency and protect text cells against spreadsheet formula interpretation.
- `/dashboard`: new intake uses profile defaults. Totals separate currencies. Timers preserve their starting matter, rate and currency.

## Storage and deployment

This release retains the FastAPI/static HTML architecture and existing VPS deployment. It adds no runtime Python dependencies or database migrations. Settings use `lhc-regional-v1`; matters, time entries and invoices remain in existing browser storage keys. Missing currency fields are interpreted as INR at read time; historical monetary amounts are not rewritten. The service-worker cache is bumped and changed assets have versioned URLs.

The workspace is local to one browser/device. It is not an authenticated cloud firm workspace, encrypted client vault, regulated trust-account system or shared client portal. Retainer entries are labelled notes. Paid plans remain a preview. India legal forms and research do not become UK/US/EU legal templates through country selection. No certification of GDPR, SRA or court admissibility is asserted.

## Validation

Use Node 22+ and Python with the application requirements plus `requirements-test.txt`. Install Chromium through Playwright, or supply an installed Chrome path with `--browser`.

```sh
node --test tests/global.test.cjs
python -c 'import main,uvicorn; main.RATE_LIMIT=10000; uvicorn.run(main.app,host="127.0.0.1",port=18510)'
```

In another terminal:

```sh
python tests/global_smoke.py --base-url http://127.0.0.1:18510 --output-dir tests/output/global-preview
python tests/print_smoke.py --base-url http://127.0.0.1:18510 --output-dir tests/output/india-print-regression
```

The higher request limit is an in-process test fixture, not a production configuration change. The global test refuses non-local origins, uses fictional records, blocks external traffic and sends no emails or feedback. It exercises settings → matter → time → invoice, legacy INR preservation after changing defaults, timer context, opt-in tax, saved invoices, duplicate evidence names, CSV downloads, continuation PDFs, escaped text, region filtering and mobile overflow. Existing print checks cover twenty Indian-form/invoice variants. Real PDFs are checked for selectable text and blank pages; rendered pages and desktop/mobile screenshots are reviewed locally. Generated files under `tests/output/` are ignored by Git. CI runs backend routing, request-limit, mocked feedback delivery and parameterized-query checks alongside both browser suites before a main-branch deployment. Static assets do not consume the dynamic page/API request allowance, and tool-library feedback length matches the backend limit.

## Next product stage

Before offering a team subscription, implement authenticated firm accounts, server-side tenant isolation and permissions, durable backups, audit trails and account data export/deletion. Add clients/intake and document collaboration against that storage. Then build each local-law pack with qualified review and suitable source licences, and implement merchant-approved subscriptions and verified entitlements. These capabilities are not represented as shipped features in this release.
