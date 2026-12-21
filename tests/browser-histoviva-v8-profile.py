from playwright.sync_api import sync_playwright, expect
from premium_neon_browser import open_library
from pathlib import Path
import os,json
BASE='http://127.0.0.1:3000/'
out=Path(os.environ['V8_EVIDENCE']);out.mkdir(parents=True,exist_ok=True)
results=[]
with sync_playwright() as p:
 for name,w,h in [('desktop',1440,1000),('mobile',390,844)]:
  b=p.chromium.launch(executable_path=os.environ['CHROMIUM_BIN'],args=['--no-sandbox','--no-zygote','--disable-gpu','--disable-dev-shm-usage','--single-process'])
  c=b.new_context(viewport={'width':w,'height':h},is_mobile=name=='mobile',has_touch=name=='mobile')
  errors=[];external=[]
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE) else (external.append(r.request.url),r.abort()))
  page=c.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(BASE,wait_until='domcontentloaded')
  if not page.get_by_label('New project name').is_visible():open_library(page)
  page.get_by_label('Isolated workspace').select_option('histoviva')
  project='V8 shared profile '+name
  page.get_by_label('New project name').fill(project)
  page.get_by_role('button',name='Создать документальный проект V2',exact=True).click()
  def panel():
   x=page.locator('[data-histoviva-media]');expect(x).to_be_visible()
   if not x.evaluate('v=>v.open'):x.locator(':scope > summary').click()
   expect(x.get_by_label('Badge fill')).to_be_enabled()
   return x
  x=panel();expect(x.get_by_label('Badge fill')).to_have_value('#af2d19')
  settings={'Badge fill':'#112233','Badge text':'#fedcba','Badge accent':'#abcdef','Badge background':'#334455','Badge font scale':'0.8','Badge opacity':'0.6','Badge textOpacity':'0.4','Badge accentOpacity':'0.7','Badge backgroundOpacity':'0.2'}
  for label,value in settings.items():x.get_by_label(label,exact=True).fill(value)
  preview=x.locator('[data-v8-style-preview] div')
  assert preview.count()==2
  assert preview.nth(0).locator('span').nth(0).evaluate('x=>x.style.background')==preview.nth(1).locator('span').nth(0).evaluate('x=>x.style.background')=='rgba(17, 34, 51, 0.6)'
  assert preview.nth(0).locator('span').nth(1).evaluate('x=>x.style.color')==preview.nth(1).locator('span').nth(1).evaluate('x=>x.style.color')=='rgba(254, 220, 186, 0.4)'
  x.get_by_role('checkbox',name='Фирменные плашки V8').check()
  x.get_by_role('button',name='Сохранить оформление проекта').click()
  expect(x.get_by_role('status')).to_contain_text('Сохранено')
  page.reload(wait_until='domcontentloaded')
  if not page.get_by_label('New project name').is_visible():open_library(page)
  card=page.locator('.nexus-project-card').filter(has_text=project).locator(':scope > button')
  if card.get_attribute('aria-pressed')!='true':card.click()
  x=panel()
  for label,value in settings.items():expect(x.get_by_label(label,exact=True)).to_have_value(value)
  expect(x.get_by_role('checkbox',name='Фирменные плашки V8')).to_be_checked()
  x.locator('fieldset').nth(1).screenshot(path=str(out/(name+'.png')))
  x.get_by_role('button',name='Восстановить утверждённый профиль V8').click()
  expect(x.get_by_label('Badge fill')).to_have_value('#af2d19')
  expect(x.get_by_label('Badge font scale')).to_have_value('1')
  assert not errors and not external,(errors,external)
  results.append({'viewport':[w,h],'profile_before_toggle':'PASS','shared_preview':'PASS','saved_restored':'PASS','reset':'PASS','external':external,'errors':errors})
  b.close()
(out/'browser.json').write_text(json.dumps(results,indent=2))
print(json.dumps(results))
