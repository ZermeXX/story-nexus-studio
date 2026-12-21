from playwright.sync_api import sync_playwright, expect
from premium_neon_browser import studio_button
from pathlib import Path
import os,json
out=Path(os.environ['NEXUS_UI_EVIDENCE']);out.mkdir(parents=True,exist_ok=True)
base=os.environ['NEXUS_UI_URL']; folder=Path(os.environ['NEXUS_UI_FOLDER'])
results=[]
with sync_playwright() as p:
 for name,w,h in [('desktop',1440,1000),('mobile',390,844)]:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),args=['--no-sandbox','--no-zygote','--disable-gpu','--disable-dev-shm-usage','--single-process'])
  c=b.new_context(viewport={'width':w,'height':h},is_mobile=name=='mobile',has_touch=name=='mobile')
  page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base,wait_until='domcontentloaded')
  studio_button(page,'Thumbnail Studio').click()
  page.locator('[data-v10-tabs="cover"]').get_by_role('button',name='Бейджи',exact=True).click()
  ed=page.locator('[data-cover-global-badge]');expect(ed).to_be_visible()
  ed.get_by_label('Общий цвет: Фон').fill('#123456')
  ed.get_by_role('button',name='+ Добавить бейдж',exact=False).click()
  expect(ed.get_by_label('Общий цвет: Фон')).to_have_value('#123456')
  for slot in 'ABC':
   page.locator('[data-cover-slot="'+slot+'"]').click()
   for option in ('history','custom','archive'):
    ed.get_by_label('Бейдж для надписи и иконки').select_option(option)
    expect(ed.get_by_label('Общий цвет: Фон')).to_have_value('#123456')
  ed.screenshot(path=str(out/('cover-'+name+'.png')))
  studio_button(page,'Montage Combine').click()
  panel=page.locator('[data-montage-source-upload]');expect(panel).to_be_visible()
  expect(panel.get_by_role('button',name='Blomp S3',exact=True)).to_have_attribute('aria-pressed','true')
  panel.get_by_label('Загрузить папку в Blomp').set_input_files(str(folder))
  expect(panel.locator('[data-blomp-direct-uploader]').get_by_text('Video/nested/b.mp4',exact=False)).to_be_visible()
  expect(panel.get_by_role('button',name='Загрузить в Blomp',exact=True)).to_be_disabled()
  panel.screenshot(path=str(out/('montage-blomp-'+name+'.png')))
  panel.get_by_role('button',name='Google Drive',exact=True).click()
  expect(panel.get_by_role('heading',name='1. Прямая загрузка исходных видеоклипов в текущую папку Google Drive Resumable API v3')).to_be_visible()
  panel.screenshot(path=str(out/('montage-drive-'+name+'.png')))
  panel.get_by_role('button',name='Локальная папка',exact=True).click()
  panel.get_by_label('Выбрать локальную папку').set_input_files(str(folder))
  expect(panel.get_by_text(folder.name+'/Video/nested/b.mp4',exact=False)).to_be_visible()
  expect(panel.get_by_role('status').filter(has_text='Выбрано: 3 файлов')).to_be_visible()
  panel.screenshot(path=str(out/('montage-local-'+name+'.png')))
  panel.get_by_role('button',name='Blomp S3',exact=True).click()
  expect(panel.locator('[data-blomp-direct-uploader]').get_by_text('Video/nested/b.mp4',exact=False)).to_be_visible()
  assert not errors,errors
  results.append({'device':name,'cover':'PASS','unified_source_tabs':'PASS','nested_paths':'PASS','queue_retained':'PASS','static_blomp_guard':'PASS','page_errors':errors})
  b.close()
(out/'result.json').write_text(json.dumps(results,indent=2))
print(results)
