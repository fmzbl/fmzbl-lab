"""Verify the product pages load cleanly in the local preview on desktop and mobile."""
from playwright.sync_api import sync_playwright, expect
import sys
from shutil import which

base = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8349').rstrip('/') + '/'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("brave-browser"), args=['--no-sandbox', '--headless=new'])
    page = browser.new_page()
    page.set_default_timeout(16000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
    for width in [1280, 390, 320]:
        page.set_viewport_size({'width': width, 'height': 850})
        for name in ['index', 'cedron-lab', 'script', 'lite', 'plugins', 'playgrounds', 'about', 'platform', 'wiki', 'cedron-start', 'cedron', 'orbit']:
            page.goto(base + name + '.html')
            page.evaluate('document.fonts.ready')
            if page.evaluate('document.documentElement.scrollWidth > innerWidth'):
                errors.append((name, width, 'overflow'))
            if name == 'about':
                expect(page.locator('#contact a')).to_have_attribute('href', 'mailto:hello@fmzbl.com')
            if name == 'index':
                expect(page.locator('#art [role="button"]')).to_have_count(5)
                video = page.locator('#film video')
                video.evaluate('(v) => { v.muted = true; return v.play() }')
                assert abs(video.evaluate('v => v.duration') - 57.6) < .1
                video.evaluate('v => v.pause()')
                page.click('#shuffle')
                expect(page.locator('#answer')).to_contain_text('Suspension points')
            if name == 'cedron':
                page.click('#run')
                expect(page.locator('#result')).to_have_text('25', timeout=15000)
            print(width, name, flush=True)
    assert not errors, errors
    browser.close()
