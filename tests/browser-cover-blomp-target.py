from playwright.sync_api import sync_playwright, expect
from premium_neon_browser import open_library, open_studio, studio_button
from pathlib import Path
import os,json,hashlib
BASE='http://127.0.0.1:3000/'
out=Path(os.environ['COVER_BLOMP_EVIDENCE'])
folder=out/'fixture'/'Histoviva_The_Voynich_Manuscript'
results=[]
with sync_playwright() as p:
 for name,w,h in [('desktop',1440,1000),('mobile',390,844)]:
  b=p.chromium.launch(executable_path=os.environ['CHROMIUM_BIN'],args=['--no-sandbox','--no-zygote','--disable-gpu','--disable-dev-shm-usage','--single-process'])
  c=b.new_context(viewport={'width':w,'height':h},is_mobile=name=='mobile',has_touch=name=='mobile')
  external=[];errors=[]
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE) else (external.append(r.request.url),r.abort()))
  page=c.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(BASE,wait_until='domcontentloaded')
  studio_button(page,'Thumbnail Studio').click()
  def editor():
   page.locator('[data-v10-tabs="cover"]').get_by_role('button',name='Бейджи',exact=True).click()
   ed=page.locator('[data-cover-global-badge]');expect(ed).to_be_visible();return ed
  ed=editor()
  settings={'Общий цвет: Фон':'#123456','Общий цвет: Текст':'#fedcba','Общий цвет: Рамка':'#abcdef','Общая непрозрачность':'62','Общая толщина рамки':'4','Размер текста бейджа':'120','Скругление бейджа':'14','Второй цвет градиента':'#112233','Размер иконки':'120','Размер бейджей':'110'}
  ed.get_by_label('Бейдж для надписи и иконки').select_option('history')
  ed.get_by_label('Надпись бейджа').fill('HISTORY A')
  ed.get_by_label('Иконка бейджа',exact=True).select_option('crown')
  for label,value in settings.items():ed.get_by_label(label,exact=True).fill(value)
  ed.get_by_label('Шрифт бейджа').select_option('serif')
  ed.get_by_label('Градиент бейджа').check()
  ed.get_by_label('Положение иконки').select_option('right')
  ed.get_by_label('Цвет иконки как текст').uncheck();ed.get_by_label('Цвет иконки',exact=True).fill('#abcdef')
  def verify(ed):
   for slot in 'ABC':
    page.locator('[data-cover-slot="'+slot+'"]').click()
    for badge in ('history','custom','archive'):
     ed.get_by_label('Бейдж для надписи и иконки').select_option(badge)
     for label,value in settings.items():expect(ed.get_by_label(label,exact=True)).to_have_value(value)
     expect(ed.get_by_label('Шрифт бейджа')).to_have_value('serif')
     expect(ed.get_by_label('Градиент бейджа')).to_be_checked()
     expect(ed.get_by_label('Положение иконки')).to_have_value('right')
     expect(ed.get_by_label('Цвет иконки',exact=True)).to_have_value('#abcdef')
    ed.get_by_label('Бейдж для надписи и иконки').select_option('history')
    expect(ed.get_by_label('Надпись бейджа')).to_have_value('HISTORY A' if slot=='A' else 'HISTORY')
    expect(ed.get_by_label('Иконка бейджа',exact=True)).to_have_value('crown' if slot=='A' else 'history')
  verify(ed)
  page.wait_for_function("JSON.parse(localStorage.getItem('aether_thumb_abc_slots_v2') || '{}').A?.badgeStyle?.fill === '#123456'")
  page.reload(wait_until='domcontentloaded')
  studio_button(page,'Thumbnail Studio').click()
  ed=editor();verify(ed)
  ed.screenshot(path=str(out/('cover-'+name+'.png')))
  studio_button(page,'Montage Combine').click()
  panel=page.locator('[data-blomp-direct-uploader]');expect(panel).to_be_visible()
  expect(page.get_by_role('heading',name='1. Прямая загрузка исходных видеоклипов в текущую папку Google Drive Resumable API v3')).to_be_visible()
  if name=='mobile':
   # Each viewport uses the same folder but distinct mock storage state.
   (out/'remote'/'failed-once').unlink(missing_ok=True)
   import shutil
   shutil.rmtree(out/'remote'/'bucket',ignore_errors=True)
  panel.get_by_label('Загрузить папку в Blomp').set_input_files(str(folder))
  expect(panel.get_by_label('Папка проекта Blomp')).to_have_value(folder.name)
  expect(panel.get_by_text('Video/nested/b.mp4',exact=False)).to_be_visible()
  panel.get_by_role('button',name='Загрузить в Blomp',exact=True).click()
  expect(panel.get_by_role('status')).to_contain_text('Подтверждено SHA-256: 2 / 3',timeout=60000)
  expect(panel.get_by_role('status')).to_contain_text('Ошибок: 1')
  panel.get_by_role('button',name='Повторить неудачные загрузки в Blomp').click()
  expect(panel.get_by_role('status')).to_contain_text('Подтверждено SHA-256: 3 / 3',timeout=60000)
  for f in folder.rglob('*'):
   if f.is_file():
    target=out/'remote'/'bucket'/'Histoviva'/folder.name/f.relative_to(folder)
    assert target.read_bytes()==f.read_bytes()
    expect(panel.get_by_text(hashlib.sha256(f.read_bytes()).hexdigest(),exact=False)).to_be_visible()
  panel.screenshot(path=str(out/('blomp-'+name+'.png')))
  assert not errors,errors
  results.append({'viewport':[w,h],'global_style':'PASS','restore':'PASS','folder':'PASS','sha256':'PASS','retry':'PASS','external_blocked':external,'page_errors':errors,'transport':'offline rclone fixture'})
  print(results[-1],flush=True);b.close()
(out/'browser.json').write_text(json.dumps(results,indent=2))
