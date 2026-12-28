"""Real Premium Neon browser acceptance on synthetic local data only."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = "http://127.0.0.1:8765/story-nexus-studio/"
with sync_playwright() as p:
    executable=os.environ.get("NEXUS_TEST_CHROMIUM")
    browser=p.chromium.launch(**({"executable_path":executable,"args":["--no-sandbox","--disable-dev-shm-usage"]} if executable else {}))
    context=browser.new_context(accept_downloads=True, permissions=["clipboard-read","clipboard-write"],viewport={"width":1440,"height":900})
    context.route("**/*",lambda route:route.continue_() if route.request.url.startswith(BASE) else route.abort())
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(BASE)
    page.locator("#crown-splash").wait_for(state="hidden",timeout=30000)
    page.get_by_role("button",name="Библиотека проектов",exact=True).click()
    page.get_by_label("New project name").fill("Nexus Prompts synthetic")
    page.get_by_role("button",name="Создать независимый проект",exact=True).click()
    expect(page.locator(".nexus-project-card").filter(has_text="Nexus Prompts synthetic").locator(":scope > button")).to_have_attribute("aria-pressed","true")
    tab=page.get_by_title("Nexus Prompts",exact=True)
    tab.click()
    panel=page.get_by_role("region",name="Nexus Prompts",exact=True)
    expect(panel).to_be_visible()
    expect(tab).to_have_attribute("aria-pressed","true")
    expect(panel.get_by_text("Найдено: 3 из 3",exact=True)).to_be_visible()
    expect(page.locator(".neon-dashboard-nav button[aria-pressed=true]")).to_have_count(1)
    # Snapshot only production stores, excluding the independent metadata record.
    snapshot="""async () => { const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('aether_studio_v9');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});try { const names=['projects','project_assets','project_revisions','migration_backups'];return JSON.stringify(await Promise.all(names.map(n=>new Promise((resolve,reject)=>{const r=db.transaction(n).objectStore(n).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);})))) }finally{db.close();} }"""
    before=page.evaluate(snapshot)
    panel.get_by_role("button",name="Добавить промпт").click()
    editor=panel.get_by_role("region",name="Редактор промпта")
    editor.get_by_label("Название промпта").fill("Synthetic prompt")
    raw='<img src="invalid" onerror="window.__promptExecuted=true">\nplain text'
    editor.get_by_label("Текст промпта").fill(raw)
    editor.get_by_label("Категория",exact=True).select_option("art")
    editor.get_by_label("Источник",exact=True).fill("Synthetic")
    editor.get_by_label("Лицензия / права").fill("Test only")
    editor.get_by_role("button",name="Сохранить промпт").click()
    item=panel.get_by_role("region",name="Synthetic prompt")
    expect(item).to_be_visible()
    item.get_by_text("Текст промпта",exact=True).click()
    expect(item.locator("pre")).to_have_text(raw)
    expect(item.locator("img")).to_have_count(0)
    assert page.evaluate("window.__promptExecuted") is None
    item.get_by_role("button",name="Копировать").click()
    expect(panel.get_by_text("Промпт скопирован.",exact=True)).to_be_visible()
    assert page.evaluate("navigator.clipboard.readText()")==raw
    item.get_by_role("button",name="☆ В избранное").click()
    expect(item.get_by_role("button",name="★ В избранном")).to_have_attribute("aria-pressed","true")
    panel.get_by_label("Только избранные").check()
    expect(panel.get_by_text("Найдено: 1 из 4",exact=True)).to_be_visible()
    panel.get_by_label("Только избранные").uncheck()
    panel.get_by_label("Фильтр категории").select_option("art")
    expect(panel.get_by_text("Найдено: 1 из 4",exact=True)).to_be_visible()
    panel.get_by_label("Фильтр категории").select_option("all")
    panel.get_by_label("Поиск промптов").fill("Synthetic prompt")
    expect(panel.get_by_text("Найдено: 1 из 4",exact=True)).to_be_visible()
    item.get_by_role("button",name="Редактировать").click()
    editor.get_by_label("Текст промпта").fill(raw+" updated")
    editor.get_by_role("button",name="Сохранить промпт").click()
    expect(item.get_by_text("Изображения и видео · v2.0",exact=True)).to_be_visible()
    panel.get_by_label("Поиск промптов").fill("")
    with page.expect_download() as download:
        panel.get_by_role("button",name="Экспорт JSON").click()
    exported=json.loads(Path(download.value.path()).read_text())
    assert len(exported["entries"])==4 and exported["schema"]=="nexus-prompts"
    orig=next(e for e in exported["entries"] if e["title"]=="Synthetic prompt")
    new={**orig,"title":"Imported prompt","text":"new text","status":"reviewed"}
    data={**exported,"entries":[orig,new,new]}
    def upload(obj):
        panel.get_by_label("Импорт промптов JSON").set_input_files({"name":"fixture.json","mimeType":"application/json","buffer":json.dumps(obj).encode()})
    upload(data)
    expect(panel.get_by_text("Импорт: добавлено 1, пропущено дубликатов 2. Новые записи требуют проверки.",exact=True)).to_be_visible()
    expect(panel.get_by_role("region",name="Imported prompt").get_by_text("Не проверен",exact=True)).to_be_visible()
    upload({**exported,"entries":[{**new,"execute":"forbidden"}]})
    expect(panel.get_by_role("alert")).to_be_visible()
    expect(panel.get_by_text("Найдено: 5 из 5",exact=True)).to_be_visible()
    assert page.evaluate(snapshot)==before
    # Navigation and hard reload retain the independent library and synthetic project.
    page.get_by_title("Nexus Script",exact=True).click()
    expect(panel).not_to_be_visible()
    tab.click()
    expect(item).to_be_visible()
    page.reload()
    page.locator("#crown-splash").wait_for(state="hidden",timeout=30000)
    tab.click()
    expect(panel.get_by_text("Найдено: 5 из 5",exact=True)).to_be_visible()
    expect(item.get_by_role("button",name="★ В избранном")).to_have_attribute("aria-pressed","true")
    page.set_viewport_size({"width":390,"height":844})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert panel.get_by_role("button",name="Добавить промпт").evaluate("(e)=>e.getBoundingClientRect().height")>=44
    item.get_by_role("button",name="Удалить").click()
    dialog=page.get_by_role("dialog",name="Удалить промпт?")
    expect(dialog).to_be_visible()
    dialog.get_by_role("button",name="Отмена").click()
    expect(item).to_be_visible()
    item.get_by_role("button",name="Удалить").click()
    dialog.get_by_role("button",name="Удалить",exact=True).click()
    expect(item).not_to_be_visible()
    expect(panel.get_by_text("Найдено: 4 из 4",exact=True)).to_be_visible()
    assert page.evaluate(snapshot)==before
    assert not errors,errors
    print("NEXUS_PROMPTS_BROWSER_PASS")
    browser.close()
