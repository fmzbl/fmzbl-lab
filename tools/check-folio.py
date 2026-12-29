"""Exercise the local Folio workspace and WebAssembly app bookmarks."""
from shutil import which
import sys

from playwright.sync_api import sync_playwright, expect

base = sys.argv[1].rstrip("/")
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=which("brave-browser"))
    page = browser.new_page()
    page.goto(base + "/folio/")
    page.fill("#title", "The winter crossing")
    page.fill("#draft", "At sea")
    page.fill("#goal", "12")
    page.fill("#sessions", "2")
    page.fill("#task", "Review charts")
    page.press("#task", "Enter")
    page.check("input[type=checkbox]")
    expect(page.locator("#pace")).to_have_text("5 words this session", timeout=20000)
    bookmark = page.url
    page.click("#create")
    assert page.url != bookmark
    page.goto(bookmark)
    page.reload()
    expect(page.locator("#draft")).to_have_value("At sea")
    with page.expect_download() as download:
        page.click("#export")
    assert "- [x] Review charts" in download.value.path().read_text()
    page.click("#fullscreen")
    expect(page.locator("#fullscreen")).to_have_text("Exit full screen")
    page.click("#fullscreen")
    for width in (320, 390, 768, 820, 1024, 1440):
        page.set_viewport_size({"width": width, "height": 820})
        assert page.evaluate("document.body.scrollWidth <= innerWidth"), width
    for path in ("/cedron.html?example=app", "/agent.html"):
        page.goto(base + path)
        with page.expect_popup() as popup:
            page.click("#open-app")
        app = popup.value
        app.wait_for_selector(".vp-panels")
        app.reload()
        app.wait_for_selector(".vp-panels")
        app.close()
    browser.close()
