"""Targeted real-browser Histoviva V2 acceptance. Start the local app with approved assets; use an isolated test browser. No renders and no network requests outside loopback."""
from playwright.sync_api import sync_playwright, expect
import os, json
from pathlib import Path
from premium_neon_browser import open_library
BASE='http://127.0.0.1:3000/'
OUT=Path(os.environ.get('NEXUS_BRAND_BROWSER_EVIDENCE','brand-browser-evidence')); OUT.mkdir(parents=True,exist_ok=True)
results=[]
def run(p,device,viewport,mobile):
 local_executable=os.environ.get('NEXUS_BRAND_BROWSER_EXECUTABLE')
 b=p.chromium.launch(**({'executable_path':local_executable,'args':['--no-sandbox','--no-zygote','--disable-gpu','--disable-software-rasterizer','--disable-dev-shm-usage','--single-process']} if local_executable else {}))
 context=b.new_context(viewport=viewport,is_mobile=mobile,has_touch=mobile,device_scale_factor=1)
 errors=[]; blocked=[]; statuses=[]
 context.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE) else (blocked.append(r.request.url),r.abort()))
 page=context.new_page()
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('response',lambda r:statuses.append((r.status,r.json())) if r.url==BASE+'local/histoviva/brand-status' else None)
 page.goto(BASE,wait_until='domcontentloaded')
 def create(name):
  if not page.get_by_label('New project name').is_visible(): open_library(page)
  page.get_by_label('Isolated workspace').select_option('histoviva')
  page.get_by_label('New project name').fill(name)
  page.get_by_role('button',name='Создать документальный проект V2',exact=True).click()
  expect(page.locator('[data-histoviva-v2-blocked]')).to_be_visible()
  expect(page.locator('.nexus-project-card').filter(has_text=name).locator(':scope > button')).to_have_attribute('aria-pressed','true')
 def panel():
  outer=page.locator('[data-histoviva-media]')
  expect(outer).to_be_visible()
  if not outer.evaluate('x=>x.open'): outer.locator(':scope > summary').click()
  items=[outer.get_by_role('checkbox',name=n,exact=False) for n in ('Echoes of Time','Golden Subscribe','Фирменные плашки V8')]
  for cb in items:expect(cb).to_be_enabled(timeout=15000)
  return outer,items
 def save(outer):
  outer.get_by_role('button',name='Сохранить оформление проекта').click()
  expect(outer.get_by_role('status')).to_contain_text('Сохранено для этой версии проекта')
 def choose_project(name):
  if not page.get_by_label('New project name').is_visible(): open_library(page)
  card=page.locator('.nexus-project-card').filter(has_text=name).locator(':scope > button')
  expect(card).to_be_visible()
  if card.get_attribute('aria-pressed')!='true':card.click()
  expect(card).to_have_attribute('aria-pressed','true')
 name='Brand New '+device
 create(name);outer,items=panel()
 for item in items:expect(item).not_to_be_checked();item.check()
 outer.get_by_label('Кадр после крючка',exact=False).fill('180')
 outer.get_by_label('Кадр начала подписки',exact=False).fill('300')
 profile=outer.locator('details').filter(has_text='Общий профиль плашек').first
 profile.locator('summary').click()
 expect(outer.get_by_label('Badge fill',exact=True)).to_have_value('#af2d19')
 outer.get_by_label('Badge accent',exact=True).fill('#d3ab5f')
 save(outer)
 page.reload(wait_until='domcontentloaded');choose_project(name);outer,items=panel()
 for item in items:expect(item).to_be_checked()
 expect(outer.get_by_label('Кадр после крючка',exact=False)).to_have_value('180')
 expect(outer.get_by_label('Кадр начала подписки',exact=False)).to_have_value('300')
 profile=outer.locator('details').filter(has_text='Общий профиль плашек').first
 if not profile.evaluate('x=>x.open'):profile.locator('summary').click()
 expect(outer.get_by_label('Badge accent',exact=True)).to_have_value('#d3ab5f')
 outer.locator('fieldset').nth(1).screenshot(path=str(OUT/(device+'-panel.png')))
 bbox=outer.bounding_box();assert bbox and bbox['x']>=-1 and bbox['x']+bbox['width']<=viewport['width']+1,bbox
 for item in items:item.uncheck()
 save(outer)
 page.reload(wait_until='domcontentloaded');choose_project(name);outer,items=panel()
 for item in items:expect(item).not_to_be_checked()
 assert statuses and all(s==200 and data.get('intro') and data.get('subscribe') and data.get('badgeFont') for s,data in statuses),statuses
 assert not errors,errors
 assert not blocked,blocked
 result={'device':device,'viewport':viewport,'mobile_emulation':mobile,'new_switches':True,'placement_persisted':True,'v8_global_style_persisted':True,'real_asset_endpoint':len(statuses),'external_requests':len(blocked),'page_errors':len(errors)}
 results.append(result);print(json.dumps(result),flush=True)
 context.close();b.close()
with sync_playwright() as p:
 for name,view,mob in [('desktop',{'width':1440,'height':1000},False),('mobile',{'width':390,'height':844},True)]:run(p,name,view,mob)
(OUT/'browser-result.json').write_text(json.dumps({'base_commit':'ddb473dfdf62cf75aa627fa9963ff85a4ea5ed59','results':results},indent=2))
