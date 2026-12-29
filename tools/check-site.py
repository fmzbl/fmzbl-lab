"""Check local links, layouts and interactions on the assembled site."""
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
from html.parser import HTMLParser
from playwright.sync_api import sync_playwright
import sys

root = Path(__file__).resolve().parents[1]
base = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000').rstrip('/') + '/'
pages = sorted(root.glob('*.html'))

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.links = []

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if tag == 'a' and 'href' in data and 'download' not in data:
            link = urlsplit(data['href'])
            external = link.scheme in ('http', 'https') and link.netloc.lower() not in ('fmzbl.com', 'www.fmzbl.com')
            if external:
                assert data.get('target') == '_blank' and 'noopener' in data.get('rel', ''), (path, data)
            else:
                assert 'target' not in data, (path, data)
                assert not data.get('rel'), (path, data)
        for key, value in attrs:
            if key == 'id':
                assert value not in self.ids, value
                self.ids.add(value)
            if key in ('src', 'href') and value:
                self.links.append(value)

docs = {}
for path in pages:
    info = Links()
    info.feed(path.read_text())
    docs[path.name] = info
for name, doc in docs.items():
    for link in doc.links:
        url = urlsplit(urljoin(base + name, link))
        if url.netloc != urlsplit(base).netloc:
            continue
        filename = unquote(url.path.lstrip('/')) or 'index.html'
        if filename.endswith("/"): filename += "index.html"
        assert (root / filename).is_file(), (name, link)
        if url.fragment and filename in docs:
            assert unquote(url.fragment) in docs[filename].ids, (name, link)

with sync_playwright() as pw:
    import os
    brave = "/usr/bin/brave-browser"
    if os.path.exists(brave):
        browser = pw.chromium.launch(executable_path=brave, args=["--no-sandbox", "--headless=new"])
    else:
        browser = pw.chromium.launch()
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
    for name in docs:
        page.goto(base + name)
        page.evaluate('document.fonts.ready')
        for width in [320, 390, 760, 851, 1280]:
            page.set_viewport_size({'width': width, 'height': 850})
            assert page.evaluate('document.documentElement.scrollWidth') <= width, (name,width)
        if name == 'index.html':
            page.emulate_media(reduced_motion='reduce')
            page.locator('#pause').click()
            piece = page.locator('#art [role="button"]').first
            original = page.text_content('#program')
            piece.press('Enter')
            assert page.text_content('#program') != original
            page.click('#inspect')
            assert page.locator('#source').get_attribute('open') is not None
            with page.expect_download() as download:
                page.click('#save')
            assert '<svg' in download.value.path().read_text()
            page.emulate_media(reduced_motion='no-preference')
        if name == 'cedron-start.html':
            page.fill('#trial input','APP-42 Round up')
            assert 'OK' in page.inner_text('#trial output')
        if page.locator('.layout aside').count():
            assert page.locator('aside [aria-current]').count() == 1, name
        print(name, 'ok')
    assert not errors, errors
    browser.close()
