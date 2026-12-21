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
  logo=outer.get_by_role('checkbox',name='Золотой логотип')
  end=outer.get_by_role('checkbox',name='Конечная заставка',exact=False)
  expect(logo).to_be_enabled(timeout=15000);expect(end).to_be_enabled()
  for name in ('Echoes of Time','Golden Subscribe','Фирменные плашки V8'):
   cb=outer.get_by_role('checkbox',name=name,exact=False);expect(cb).to_be_enabled();expect(cb).not_to_be_checked()
  profile=outer.locator('details').filter(has_text='Общий профиль плашек').first
  if not profile.evaluate('x=>x.open'): profile.locator('summary').click()
  return outer,logo,end
 def save(outer):
  outer.get_by_role('button',name='Сохранить оформление проекта').click()
  expect(outer.get_by_role('status')).to_contain_text('Сохранено для этой версии проекта')
 def check_values(outer,colors,ranges,duration):
  for k,v in colors.items():expect(outer.get_by_label('Badge '+k,exact=True)).to_have_value(v)
  for k,v in ranges.items():expect(outer.get_by_label('Badge '+k,exact=True)).to_have_value(v)
  expect(outer.get_by_label('Длительность',exact=False)).to_have_value(duration)
 def choose_project(name):
  if not page.get_by_label('New project name').is_visible(): open_library(page)
  card=page.locator('.nexus-project-card').filter(has_text=name).locator(':scope > button')
  expect(card).to_be_visible()
  if card.get_attribute('aria-pressed')!='true':card.click()
  expect(card).to_have_attribute('aria-pressed','true')
 name='Brand V2 '+device+' A'; other='Brand V2 '+device+' B'
 create(name);outer,logo,end=panel()
 expect(logo).not_to_be_checked();expect(end).not_to_be_checked()
 variant=outer.get_by_role('combobox',name='Вариант',exact=True);expect(variant).to_have_value('primary')
 logo.check();end.check();variant.select_option('reserve');expect(logo).to_be_checked()
 colors={'text':'#e7e1d1','fill':'#203040','accent':'#c8a951','background':'#122334'};ranges={'textOpacity':'0.81','opacity':'0.67','accentOpacity':'0.73','backgroundOpacity':'0.29'}
 for k,v in colors.items():outer.get_by_label('Badge '+k,exact=True).fill(v)
 for k,v in ranges.items():outer.get_by_label('Badge '+k,exact=True).fill(v)
 outer.get_by_label('Длительность',exact=False).fill('4.7')
 check_values(outer,colors,ranges,'4.7');save(outer)
 # Reload actual same-origin page: new React mount, same IndexedDB.
 page.reload(wait_until='domcontentloaded')
 choose_project(name);outer,logo,end=panel()
 expect(logo).to_be_checked();expect(end).to_be_checked();expect(outer.get_by_role('combobox',name='Вариант',exact=True)).to_have_value('reserve');check_values(outer,colors,ranges,'4.7')
 # screenshot the actual scoped panel and visible viewport, not a drawing.
 outer.locator('fieldset').nth(1).screenshot(path=str(OUT/(device+'-panel.png')))
 outer.locator(':scope > summary').scroll_into_view_if_needed()
 page.screenshot(path=str(OUT/(device+'-viewport.png')))
 bbox=outer.bounding_box();assert bbox and bbox['x']>=-1 and bbox['x']+bbox['width']<=viewport['width']+1, bbox
 # Different project defaults and switch-back persistence.
 create(other);other_panel,other_logo,other_end=panel()
 expect(other_logo).not_to_be_checked();expect(other_end).not_to_be_checked()
 expect(other_panel.get_by_role('combobox',name='Вариант',exact=True)).to_have_value('primary')
 choose_project(name);outer,logo,end=panel();expect(logo).to_be_checked();expect(end).to_be_checked();check_values(outer,colors,ranges,'4.7')
 # Save off + primary selection and restore off across second reload.
 outer.get_by_role('combobox',name='Вариант',exact=True).select_option('primary');logo.uncheck();end.uncheck();save(outer)
 page.reload(wait_until='domcontentloaded');choose_project(name);outer,logo,end=panel()
 expect(logo).not_to_be_checked();expect(end).not_to_be_checked();expect(outer.get_by_role('combobox',name='Вариант',exact=True)).to_have_value('primary');check_values(outer,colors,ranges,'4.7')
 assert statuses and all(s==200 and data=={'primary':True,'reserve':True,'outro':True,'intro':True,'subscribe':True,'badgeFont':True} for s,data in statuses),statuses
 assert not errors,errors
 assert not blocked,blocked
 result={'device':device,'viewport':viewport,'mobile_emulation':mobile,'switches':True,'profile_9_fields':True,'reload_enabled_and_disabled':True,'project_isolation':True,'new_components_default_off':True,'real_asset_endpoint':len(statuses),'external_requests':len(blocked),'page_errors':len(errors),'panel_within_viewport':True}
 results.append(result);print(json.dumps(result),flush=True)
 context.close();b.close()
with sync_playwright() as p:
 for name,view,mob in [('desktop',{'width':1440,'height':1000},False),('mobile',{'width':390,'height':844},True)]:run(p,name,view,mob)
(OUT/'browser-result.json').write_text(json.dumps({'base_commit':'be6ce53571070263b38e0e29bb7cf8913ddc85a4','results':results},indent=2))
