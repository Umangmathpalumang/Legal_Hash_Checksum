"""Local browser regression: global settings, legacy money, billing and real PDFs.

Uses synthetic data and blocks external traffic. No feedback or email is sent.
Run against a local preview only; use --browser for an installed Chrome executable.
"""
import argparse
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect
from pypdf import PdfReader


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-url', default='http://127.0.0.1:18510')
    parser.add_argument('--browser')
    parser.add_argument('--output-dir', type=Path, required=True)
    args = parser.parse_args()
    assert urlsplit(args.base_url).hostname in ('localhost', '127.0.0.1'), 'Synthetic test is local only'
    out = args.output_dir
    out.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=args.browser)
        ctx = browser.new_context(viewport={'width':1440,'height':1000}, locale='en-US', timezone_id='America/Los_Angeles', service_workers='block')
        ctx.route(lambda url: urlsplit(url).netloc != urlsplit(args.base_url).netloc, lambda route: route.abort())
        ctx.add_init_script('window.print=()=>{window.printed=true};')
        page = ctx.new_page()
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.set_default_timeout(12000)

        def go(path):
            response=page.goto(args.base_url+path)
            assert response.ok, (path,response.status)

        def pdf(name, required, absent=(), multiple=False):
            path=out/(name+'.pdf')
            page.pdf(path=path, format='A4', prefer_css_page_size=True, print_background=False)
            texts=[' '.join((p.extract_text() or '').split()) for p in PdfReader(path).pages]
            joined=' '.join(texts)
            assert all(texts), (name,'blank page')
            for text in required: assert text in joined, (name,'missing',text,joined[:600])
            for text in absent: assert text not in joined, (name,'leaked',text)
            if multiple: assert len(texts)>1, (name,'expected continuation')
            print(name, len(texts),'pages; text checked')

        go('/profile')
        page.locator('#advName').fill('Alex Example')
        page.locator('#firmName').fill('Example Legal')
        page.locator('#region-country').select_option('GB')
        page.locator('#region-jurisdiction').fill('England & Wales')
        page.locator('#region-currency').select_option('GBP')
        page.locator('#region-locale').select_option('en-GB')
        page.locator('#region-zone').fill('Europe/London')
        page.locator('#region-rate').fill('120')
        page.get_by_role('button', name='Save settings', exact=True).click()
        expect(page.locator('#settings-status')).to_contain_text('Saved.')
        page.screenshot(path=out/'settings-desktop.png', full_page=True)

        go('/cases')
        page.evaluate('openModal()')
        page.locator('#f_cn').fill('Example Global Client')
        page.locator('#f_ct').fill('Example cross-border matter')
        expect(page.locator('#f_country')).to_have_value('GB')
        expect(page.locator('#f_currency')).to_have_value('GBP')
        page.locator('#f_fee').fill('1000')
        page.locator('#f_ret').fill('100')
        page.locator('#f_hd').fill('2026-12-07')
        page.locator('.m-save').click()
        records=page.evaluate('getCases()')
        record=records[0]
        assert (record['country'],record['currency'],record['jurisdiction'])==('GB','GBP','England & Wales')
        page.get_by_role('button', name='Time', exact=False).filter(has_text='Time').first.click()
        page.locator('#te_m').fill('60')
        page.locator('#te_n').fill('Example global work')
        page.get_by_role('button',name='+Add',exact=True).click()
        entry=page.evaluate('getTimes()[0]')
        assert (entry['currency'],entry['amount'])==('GBP',120)
        page.screenshot(path=out/'matter-desktop.png',full_page=True)
        page.evaluate("""() => {const cases=JSON.parse(localStorage.lhc_cases);cases.push({id:444,clientName:'Legacy India client',caseId:'OLD1',fee:5000,status:'Active'});localStorage.lhc_cases=JSON.stringify(cases);const time=JSON.parse(localStorage.lhc_time);time.push({id:890,caseId:444,minutes:60,amount:1500,date:LHCGlobal.dateKey(),note:'Legacy India work'});localStorage.lhc_time=JSON.stringify(time);} """)

        # Switching to another matter cannot redirect an active timer or change its currency.
        page.evaluate('startTimer('+str(record['id'])+');timerStarted=Date.now()-60000;stopTimer(444)')
        timed=page.evaluate('getTimes().at(-1)')
        assert timed['caseId']==record['id'] and timed['currency']=='GBP' and timed['amount']==2, (timed,record)
        page.evaluate('saveTimes(getTimes().filter(e=>e.note!=="Timer"))')
        go('/dashboard')
        page.locator('#timerCaseSelect').select_option(str(record['id']))
        page.evaluate('toggleTimer();timerStarted=Date.now()-60000;stopTimer()')
        timed=page.evaluate('getTimeEntries().at(-1)')
        assert timed['caseId']==record['id'] and timed['currency']=='GBP' and timed['amount']==2, (timed,record)
        page.evaluate('saveTime(getTimeEntries().filter(e=>e.note!=="Timer entry"))')
        go('/billing')
        expect(page.locator('#sBilled')).to_contain_text('GBP 120.00')
        expect(page.locator('#sBilled')).to_contain_text('INR 1,500.00')
        page.locator('#me_case').select_option(str(record['id']))
        expect(page.locator('#me_rate')).to_have_value('120')
        page.locator('#qi_case').select_option(str(record['id']))
        expect(page.locator('#qi_tax_rate')).to_have_value('0')
        page.locator('#qi_firm').fill('Example & <Firm>')
        page.get_by_role('button',name='Generate Invoice',exact=True).click()
        expect(page.locator('#invPaper')).to_contain_text('GBP 120.00')
        assert 'GST @ 18%' not in page.locator('#invPaper').inner_text()
        page.evaluate('hideInvoice()')
        page.locator('#qi_tax_label').fill('VAT')
        page.locator('#qi_tax_rate').fill('20')
        page.get_by_role('button',name='Generate Invoice',exact=True).click()
        expect(page.locator('#invPaper')).to_contain_text('GBP 144.00')
        assert page.locator('#invPaper').locator('firm').count()==0
        page.get_by_role('button',name='Print / Save PDF',exact=True).click()
        pdf('global-gbp-invoice',('GBP 144.00','VAT @ 20%','Example & <Firm>','Example global work'),('Legacy India work','Log Time Entry'))
        page.get_by_role('button',name='Save Invoice',exact=True).click()
        saved=page.evaluate('getInvoices()[0]')
        assert saved['currency']=='GBP' and saved['tax']==24 and saved['total']==144
        page.get_by_role('button',name='Generate Invoice',exact=True).click()
        expect(page.locator('#toastMsg')).to_contain_text('No time entries')
        page.evaluate('scrollTo(0,0)')
        page.screenshot(path=out/'billing-desktop.png',full_page=True)

        go('/profile')
        page.locator('#region-country').select_option('US')
        page.locator('#region-currency').select_option('USD')
        page.locator('#region-zone').fill('America/Los_Angeles')
        page.get_by_role('button',name='Save settings',exact=True).click()
        go('/billing')
        page.get_by_role('button',name='View',exact=True).click()
        expect(page.locator('#invPaper')).to_contain_text('GBP 144.00')
        assert 'USD 144.00' not in page.locator('#invPaper').inner_text()
        go('/cases')
        page.evaluate('openModal(444)')
        expect(page.locator('#f_currency')).to_have_value('INR')
        expect(page.locator('#f_currency')).to_be_disabled()
        page.locator('#f_cn').fill('Legacy India client updated')
        page.locator('.m-save').click()
        assert page.evaluate('getCases().find(c=>c.id===444).currency')=='INR'

        go('/document-draft')
        page.locator('#draft-title').fill('Example Matter Note')
        page.locator('#draft-author').fill('Alex & Example')
        body='\n\n'.join(f'Paragraph {n}. Example text to check page continuation, readable type and complete exports.' for n in range(1,81))+'\n\nEnd of worldwide document test. <script>window.unexpected=true</script>'
        page.locator('#draft-text').fill(body)
        page.get_by_role('button',name='Preview document',exact=True).click()
        assert not page.evaluate('Boolean(window.unexpected)')
        page.get_by_role('button',name='Print / Save PDF',exact=True).click()
        pdf('global-document-continuation',('Example Matter Note','Alex & Example','Paragraph 1.','End of worldwide document test.'),('Give your draft','Download text'),multiple=True)

        go('/hash')
        first,second=b'Example original evidence',b'Example different evidence'
        page.locator('#fi').set_input_files([{'name':'same-name.txt','mimeType':'text/plain','buffer':first},{'name':'same-name.txt','mimeType':'text/plain','buffer':second}])
        page.get_by_role('button',name='Generate Hash Values',exact=True).click()
        expect(page.locator('#hrows')).to_contain_text(sha256(second).hexdigest(),timeout=20000)
        assert page.evaluate('Object.keys(allResults).length')==2
        with page.expect_download() as download:
            page.get_by_role('button',name='Download report CSV',exact=True).click()
        download.value.save_as(out/'integrity-report.csv')
        csv=(out/'integrity-report.csv').read_text()
        assert sha256(first).hexdigest() in csv and sha256(second).hexdigest() in csv
        page.get_by_role('button',name='Print / Save report PDF',exact=True).click()
        pdf('worldwide-integrity-report',('File integrity report','same-name.txt','entry 2',sha256(first).hexdigest(),sha256(second).hexdigest()),('PART A','SECTION 63','Generate Hash Values'))

        go('/tools?region=global')
        assert page.locator('.directory-card:visible').count()==5
        assert page.locator('.directory-card:visible [class=tool-region]').all_inner_texts()==['Worldwide']*5
        page.locator('#tool-region').select_option('india')
        assert page.locator('.directory-card:visible').count()==14
        page.locator('#tool-query').fill('bail')
        assert page.locator('.directory-card:visible').count()==1
        page.locator('#tool-region').select_option('global')
        expect(page.locator('#directory-empty')).to_be_visible()
        page.get_by_role('button',name='Show all tools',exact=True).click()
        assert page.locator('.directory-card:visible').count()==19

        for width,tag in [(1440,'desktop'),(390,'mobile')]:
            page.set_viewport_size({'width':width,'height':900})
            for path,name in [('/','home'),('/tools?region=global','tools'),('/regions','regions'),('/profile','settings'),('/document-draft','document')]:
                go(path)
                assert not page.evaluate('document.documentElement.scrollWidth > innerWidth+1'), (path,width,'horizontal overflow')
                if name in ('home','tools'):
                    page.screenshot(path=out/(name+'-'+tag+'.png'),full_page=True)
        # Copied client/matter text must not execute markup in either workspace view.
        go('/cases')
        page.evaluate('''() => {const rows=getCases();rows[0].title='<img src=x onerror="window.unexpected=true">';saveCases(rows);renderList();selectCase(rows[0].id);}''')
        assert not page.evaluate('Boolean(window.unexpected)')
        go('/dashboard')
        assert not page.evaluate('Boolean(window.unexpected)')
        assert not errors, errors
        browser.close()
    print('Global browser flow passed; no JavaScript errors or external requests.')


if __name__=='__main__':
    main()
