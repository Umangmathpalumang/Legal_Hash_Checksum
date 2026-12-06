"""Exercise actual hash-report PDF/CSV downloads with synthetic evidence files.

Local by default. --production-readonly explicitly permits the public product
domain while blocking all non-GET/HEAD traffic and third-party requests.
"""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright, TimeoutError as BrowserTimeout
from pypdf import PdfReader, PdfWriter


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-url', default='http://127.0.0.1:18510')
    parser.add_argument('--browser')
    parser.add_argument('--output-dir', type=Path, required=True)
    parser.add_argument('--production-readonly', action='store_true')
    parser.add_argument('--baseline', action='store_true')
    args = parser.parse_args()
    origin = urlsplit(args.base_url)
    if args.production_readonly:
        assert origin.scheme == 'https' and origin.netloc in ('legalhashchecksum.com', 'www.legalhashchecksum.com')
    else:
        assert origin.hostname in ('127.0.0.1', 'localhost'), 'Use an explicit read-only production check for the live domain.'
    allowed_hosts = {'legalhashchecksum.com', 'www.legalhashchecksum.com'} if args.production_readonly else {origin.netloc}
    out = args.output_dir
    out.mkdir(parents=True, exist_ok=True)
    buffer = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.add_metadata({'/Title':'Synthetic single-file evidence','/Subject':'Synthetic evidence fixture. '*3000})
    writer.write(buffer)
    evidence = buffer.getvalue()
    dialogs, js_errors, failures, checked = [], [], [], []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=args.browser)
        context = browser.new_context(service_workers='block', viewport={'width':1280,'height':900})

        def read_only(route):
            if urlsplit(route.request.url).netloc not in allowed_hosts or route.request.method not in ('GET', 'HEAD'):
                route.abort()
            else:
                route.continue_()

        context.route('**/*', read_only)
        context.add_init_script('window.printCalls=0; window.print=()=>{document.documentElement.dataset.testPrint=String(++window.printCalls)};')
        page = context.new_page()
        page.set_default_timeout(12000)
        page.on('pageerror', lambda error: js_errors.append(str(error)))
        page.on('dialog', lambda dialog: (dialogs.append(dialog.message), dialog.dismiss()))
        response = page.goto(args.base_url.rstrip('/')+'/hash')
        assert response.ok, response.status
        pdf_button = page.get_by_role('button',name='Print / Save report PDF',exact=True)
        csv_button = page.get_by_role('button',name='Download report CSV',exact=True)

        def select(files):
            page.locator('#fi').set_input_files(files)

        def generate(data):
            page.get_by_role('button',name='Generate Hash Values',exact=True).click()
            expect(page.locator('#hrows')).to_contain_text(hashlib.sha256(data).hexdigest(),timeout=20000)
            expect(page.locator('#hbtn')).to_be_enabled(timeout=20000)

        def export(label, expected, algorithms):
            before_dialogs = len(dialogs)
            try:
                with page.expect_download(timeout=4000) as event:
                    csv_button.click()
                target = out/(label+'.csv')
                event.value.save_as(target)
                with target.open(newline='') as stream:
                    rows = list(csv.DictReader(stream))
                assert len(rows) == len(expected)*len(algorithms), rows
                for filename, data in expected:
                    file_rows = [r for r in rows if r['File'] == filename]
                    assert {r['Algorithm'] for r in file_rows} == set(algorithms)
                    for row in file_rows:
                        algorithm = {'MD5':'md5','SHA-1':'sha1','SHA-256':'sha256','SHA-512':'sha512'}[row['Algorithm']]
                        assert row['Hash'] == hashlib.new(algorithm,data).hexdigest()
                        assert row['Size (bytes)'] == str(len(data))
            except BrowserTimeout:
                failures.append(label+': CSV download did not start')

            before_print = page.evaluate('window.printCalls')
            pdf_button.click()
            if page.evaluate('window.printCalls') == before_print:
                failures.append(label+': PDF print/export did not start')
            else:
                target = out/(label+'.pdf')
                page.pdf(path=target,format='A4',prefer_css_page_size=True,print_background=False)
                texts=[' '.join((p.extract_text() or '').split()) for p in PdfReader(target).pages]
                assert texts and all(texts), (label,'blank PDF page')
                text=' '.join(texts)
                assert 'File integrity report' in text
                for filename,data in expected:
                    assert filename in text, (label,filename)
                    assert hashlib.sha256(data).hexdigest() in text.replace(' ','')
                assert 'Generate Hash Values' not in text
                checked.append({'scenario':label,'pdf_pages':len(texts),'csv_rows':len(expected)*len(algorithms)})
            if len(dialogs)>before_dialogs:
                failures.extend(label+': '+message for message in dialogs[before_dialogs:])
            return not failures

        select({'name':'Single PDF evidence.pdf','mimeType':'application/pdf','buffer':evidence})
        generate(evidence)
        if not export('single-pdf-all-algorithms',[('Single PDF evidence.pdf',evidence)],['MD5','SHA-1','SHA-256','SHA-512']):
            print(json.dumps({'failures':failures,'dialogs':dialogs,'js_errors':js_errors},indent=2))
            browser.close()
            raise SystemExit(1)
        if args.baseline:
            print(json.dumps({'scenarios':checked,'failures':failures}))
            browser.close()
            return

        # Regenerate with fewer algorithms: exported and visible digests must agree.
        for algorithm in ('MD5','SHA-1','SHA-512'):
            page.locator('.atag:has(input[value="'+algorithm+'"])').click()
        generate(evidence)
        assert page.locator('#hrows .halgo').all_text_contents() == ['SHA-256']
        export('single-pdf-sha256',[('Single PDF evidence.pdf',evidence)],['SHA-256'])

        # A new selection cannot export the previous file, including its print preview.
        replacement=b'Synthetic replacement evidence.\x00\xff\n'
        replacement_name='Replacement & "sample", evidence.txt'
        select({'name':replacement_name,'mimeType':'text/plain','buffer':replacement})
        expect(pdf_button).to_be_disabled()
        expect(csv_button).to_be_disabled()
        expect(page.locator('#cpaper')).to_be_empty()
        generate(replacement)
        export('replacement-file',[(replacement_name,replacement)],['SHA-256'])
        assert hashlib.sha256(evidence).hexdigest() not in page.locator('#cpaper').inner_text()

        select([{'name':'same-evidence.txt','mimeType':'application/pdf','buffer':evidence},
                {'name':'same-evidence.txt','mimeType':'text/plain','buffer':replacement}])
        generate(replacement)
        export('batch-duplicate-names',[('same-evidence.txt',evidence),('same-evidence.txt (entry 2)',replacement)],['SHA-256'])
        expect(page.locator('#cert-file-select')).to_be_visible()
        # An old, slow file read must not repopulate reports after a new selection.
        page.evaluate("""() => {
          const original=File.prototype.arrayBuffer;
          File.prototype.arrayBuffer=function(){
            if(this.name==='Old reading file.txt'){
              document.documentElement.dataset.delayedReadStarted='true';
              return new Promise((resolve,reject)=>setTimeout(()=>original.call(this).then(resolve,reject),350));
            }
            if(this.name==='Unreadable file.pdf')return Promise.reject(new Error('Synthetic read failure'));
            return original.call(this);
          };
        }""")
        select({'name':'Old reading file.txt','mimeType':'text/plain','buffer':evidence})
        page.get_by_role('button',name='Generate Hash Values',exact=True).click()
        expect(page.locator('html')).to_have_attribute('data-delayed-read-started','true')
        select({'name':'Current evidence.txt','mimeType':'text/plain','buffer':replacement})
        page.wait_for_timeout(450)
        expect(pdf_button).to_be_disabled()
        expect(page.locator('#hrows')).to_be_empty()
        generate(replacement)
        export('superseded-selection',[('Current evidence.txt',replacement)],['SHA-256'])
        assert 'Old reading file.txt' not in page.locator('#cpaper').inner_text()

        select({'name':'Unreadable file.pdf','mimeType':'application/pdf','buffer':evidence})
        page.get_by_role('button',name='Generate Hash Values',exact=True).click()
        expect(page.locator('#hbtn')).to_be_enabled(timeout=20000)
        expect(pdf_button).to_be_disabled()
        expect(csv_button).to_be_disabled()
        expect(page.locator('#hash-report-status')).to_contain_text('No file could be read or hashed')
        expect(page.locator('#cpaper')).to_be_empty()
        expect(page.locator('#rcard')).not_to_be_visible()
        assert not dialogs, dialogs
        assert not js_errors, js_errors
        assert not failures, failures
        browser.close()
    print(json.dumps({'scenarios':checked,'dialogs':dialogs,'js_errors':js_errors,'failures':failures},indent=2))


if __name__ == '__main__':
    main()
