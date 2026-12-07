"""Visual audit of the published e3a3eee build; no external API or user data."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json
import re
import time

OUT=Path("audit-output")
OUT.mkdir(exist_ok=True)
BASE="https://zermexx.github.io/story-nexus-studio/"
SAMPLE=("Тестовый сценарий для проверки интерфейса. В современном мире часто встречаются повторения. "
        "Это пример текста, а не утверждение о реальном историческом событии.\n\n"
        "Глава 2. Камера показывает макет города. Герой проходит 3 км за 45 минут. "
        "На экране появляется название главы. Затем наступает тишина.\n\n"
        "Глава 3. Рассказчик объясняет ход работы. Редактор проверяет исходный текст, "
        "подготавливает голос и распределяет материал по сценам.")
records=[]
def capture(page,tag,kind,full=True):
    path=OUT/f"{tag}-{kind}.png"
    page.screenshot(path=str(path),full_page=full,animations="disabled")
    records.append({"file":path.name,"viewport":page.viewport_size,"url":page.url})
def route_public(route):
    req=route.request
    if req.method=="GET" and req.url.startswith(BASE):
        route.continue_()
    else:
        route.abort()
with sync_playwright() as p:
    browser=p.chromium.launch()
    for tag,width,height in (("desktop",1600,1000),("mobile",390,844)):
        context=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,accept_downloads=True)
        context.route("**/*",route_public)
        page=context.new_page()
        page.goto(BASE+"?script-audit="+str(time.time()),wait_until="domcontentloaded")
        # Confirm deployed asset identities against the exact release's Pages artifact.
        expect(page.locator('script[src*="index-DTl4p9dB.js"]')).to_have_count(1)
        expect(page.locator('link[href*="index-8AjE40nI.css"]')).to_have_count(1)
        page.get_by_role("button",name="Библиотека проектов",exact=True).click()
        name="Nexus Script visual fixture"
        page.get_by_label("New project name").fill(name)
        page.get_by_label("Project format").select_option("shorts")
        page.get_by_role("button",name="Создать независимый проект",exact=True).click()
        card=page.locator(".nexus-project-card").filter(has_text=name).locator(":scope > button")
        expect(card).to_have_attribute("aria-pressed","true")
        page.locator('.neon-dashboard-nav button[title="Nexus Script"]').click()
        view=page.get_by_role("group",name="Native VerbaFlow")
        expect(view).to_be_visible(timeout=15000)
        page.evaluate("window.scrollTo(0,0)")
        capture(page,tag,"01-empty")
        source=view.get_by_label("Nexus Script source text",exact=True)
        source.fill(SAMPLE)
        view.get_by_role("button",name=re.compile("Разбить на главы и таймкоды")).click()
        expect(view.get_by_text(re.compile("Главы сценария \\(\\d+\\)"))).to_be_visible()
        capture(page,tag,"02-rewrite-chapters")
        view.get_by_role("button",name="Полноэкранный редактор",exact=True).click()
        focus=page.get_by_role("dialog",name="Nexus Script focus editor")
        expect(focus).to_be_visible()
        capture(page,tag,"03-focus",False)
        focus.get_by_role("button",name="Закрыть",exact=True).click()
        expect(focus).to_have_count(0) if focus.count()==0 else expect(focus).to_be_hidden()
        tools=view.get_by_role("group",name="Nexus Script tools")
        def select(index,heading):
            tab=tools.get_by_role("button").nth(index)
            tab.click()
            expect(tab).to_have_attribute("aria-pressed","true")
            expect(heading).to_be_visible(timeout=15000)
        hook=view.get_by_role("button",name="Сгенерировать хуки",exact=True)
        select(1,hook)
        capture(page,tag,"04-hooks")
        hook.click()
        expect(hook).to_be_enabled(timeout=15000)
        capture(page,tag,"05-hooks-local")
        voice=view.get_by_role("button",name="Подготовить текст для диктора",exact=True)
        select(2,voice)
        voice.click()
        expect(view.get_by_text("Чисел прописью:",exact=False)).to_be_visible()
        capture(page,tag,"06-voice-prep")
        scenes=view.get_by_role("button",name="Разбить текст на сцены",exact=True)
        select(3,scenes)
        capture(page,tag,"07-scenes-empty")
        scenes.click()
        expect(view.get_by_text("Сцена #1",exact=True)).to_be_visible(timeout=15000)
        capture(page,tag,"08-scenes-local")
        xray=view.get_by_role("heading",name="Цветовой рентген текста",exact=True)
        select(4,xray)
        capture(page,tag,"09-xray")
        # Explicitly open the project settings without changing any fields.
        for i,label in enumerate(("Общие поля проекта","Расширенные настройки (JSON)")):
            detail=page.locator("details").filter(has=page.get_by_text(label,exact=True))
            expect(detail).to_have_count(1)
            if not detail.evaluate("el=>el.open"):
                detail.locator("summary").click()
            capture(page,tag,f"10-settings-{i+1}")
        # Create actual timeline for the subtitle editor from the synthetic script.
        select(3,scenes)
        view.get_by_role("button",name="Отправить в Повествовательный монтаж",exact=True).click()
        expect(page.get_by_role("group",name="Native Montage Combine")).to_be_visible(timeout=15000)
        page.locator('.neon-dashboard-nav button[title="Nexus Script"]').click()
        expect(view).to_be_visible(timeout=15000)
        expect(view.get_by_text("Редактор реплик",exact=False)).to_be_visible()
        capture(page,tag,"11-subtitle-editor")
        (OUT/"report.json").write_text(json.dumps({"release":"e3a3eee606ac6cb6a581bc2b6bc58faec95920ba","source":"public GitHub Pages; synthetic local projects; external requests blocked","captures":records},ensure_ascii=False,indent=2))
        context.close()
    browser.close()
