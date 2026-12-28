"""Verify the product demos in the local preview on desktop and mobile."""
from playwright.sync_api import sync_playwright, expect
import sys,os
base=(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8349').rstrip('/')+'/'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path="/usr/bin/brave-browser",args=['--no-sandbox','--headless=new'])
 page=browser.new_page()
 page.set_default_timeout(16000)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
 for width in [1280,390,320]:
  page.set_viewport_size({'width':width,'height':850})
  for name in ['index','cedron-lab','script','lite','plugins','playgrounds','about','platform','wiki','cedron-start','cedron']:
   page.goto(base+name+'.html')
   demo=page.locator('[data-demo]')
   if demo.count() and name!='cedron-lab':
    expect(demo.locator('.status')).to_contain_text('Ran in this tab',timeout=24000)
   page.evaluate('document.fonts.ready')
   if os.getenv('PREVIEW'):page.screenshot(path=f'/tmp/see-{width}-{name}.jpg')
   if page.evaluate('document.documentElement.scrollWidth > innerWidth'): errors.append((name,width,'overflow'))
   if demo.count():
    second=demo.locator('button').nth(1)
    second.click()
    expect(demo).to_contain_text({'cedron-lab':'0 changes','script':'5 → 125','index':'5 → 125','lite':'forward','plugins':'1,760 ms','playgrounds':'5 → 125'}[name])
    if name=="lite":expect(demo).not_to_contain_text('mediator')
    if name=='plugins':
     demo.locator('button').last.click()
     expect(demo).to_contain_text('3,510 ms')
    demo.locator('button').first.click()
    expect(demo).to_contain_text({'cedron-lab':'11 changes','script':'5 → 25','index':'5 → 25','lite':'mediator','plugins':'1,200 ms','playgrounds':'5 → 25'}[name])
   if name=='about':
    page.locator('video').evaluate('(v)=>{v.muted=true;return v.play()}')
    assert page.locator('video').evaluate('v=>Math.abs(v.duration-57.6)<0.03')
   if name=='cedron':
    page.click('#run')
    expect(page.locator('#result')).to_have_text('25')
   print(width,name,flush=True)
 assert not errors, errors
 browser.close()
