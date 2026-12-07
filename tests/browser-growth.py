"""Independent real-browser Growth acceptance. Synthetic projects only."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from premium_neon_browser import open_library, open_studio

with sync_playwright() as p:
    browser=p.chromium.launch()
    context=browser.new_context(accept_downloads=True)
    page=context.new_page()
    base="http://127.0.0.1:8765/story-nexus-studio/"
    context.route("**/*",lambda route:route.continue_() if route.request.url.startswith(base) else route.abort())
    page.goto(base)
    def create(channel,name):
        open_library(page)
        ws=page.get_by_label("Isolated workspace")
        ws.select_option(channel)
        expect(ws).to_have_value(channel)
        page.get_by_label("Project format").select_option("shorts")
        page.get_by_label("New project name").fill(name)
        page.get_by_role("button",name="Создать независимый проект",exact=True).click()
        expect(page.locator(".nexus-project-card").filter(has_text=name).locator(":scope > button")).to_have_attribute("aria-pressed","true")
    def growth():
        open_studio(page,"YouTube SEO")
        view=page.get_by_role("group",name="Native YouTube SEO")
        nav=view.get_by_role("navigation",name="Nexus Growth tools")
        for label,panel in (("Заголовки A/B/C","titles"),("Описание","description"),("Главы","chapters"),("Теги","tags"),("Карточка релиза","release"),("Экспорт","export"),("Shorts","shorts")):
            tab=nav.get_by_role("button",name=label,exact=True)
            tab.click()
            expect(tab).to_have_attribute("aria-pressed","true")
            expect(view.locator('[data-growth-panel="'+panel+'"]')).to_be_visible()
        nav.get_by_role("button",name="Заголовки A/B/C",exact=True).click()
        title=view.get_by_placeholder("Заголовок из манифеста video_title или собственное название релиза…")
        expect(title).to_be_editable()
        return view,title
    def export(view,title,excluded):
        with page.expect_download() as download:
            view.get_by_role("button",name="Скачать metadata.txt",exact=False).first.click()
        assert download.value.suggested_filename=="metadata.txt"
        data=Path(download.value.path()).read_text(encoding="utf-8")
        assert title in data and excluded not in data
        assert "SEO DESCRIPTION" in data and "YOUTUBE CHAPTERS" in data and "YOUTUBE TAGS" in data
    def save():
        page.get_by_role("button",name="Сохранить проект",exact=True).click()
        expect(page.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
        expect(page.get_by_role("group",name="Native YouTube SEO")).to_have_count(0)
    title_a="History fixture unique release A"
    title_b="Whisker fixture unique release B"
    create("histoviva","Growth fixture A")
    view,title=growth()
    title.fill(title_a)
    expect(title).to_have_value(title_a)
    export(view,title_a,title_b)
    save()
    create("the_whisker_trio","Growth fixture B")
    view,title=growth()
    expect(title).not_to_have_value(title_a)
    title.fill(title_b)
    export(view,title_b,title_a)
    save()
    page.reload()
    for channel,name,value,other in (("histoviva","Growth fixture A",title_a,title_b),("the_whisker_trio","Growth fixture B",title_b,title_a)):
        open_library(page)
        ws=page.get_by_label("Isolated workspace")
        ws.select_option(channel)
        expect(ws).to_have_value(channel)
        card=page.locator(".nexus-project-card").filter(has_text=name).locator(":scope > button")
        expect(card).to_be_visible()
        if card.get_attribute("aria-pressed")!="true": card.click()
        view,title=growth()
        expect(title).to_have_value(value)
        export(view,value,other)
    print("NEXUS_GROWTH_METADATA_EXPORT_RELOAD_ISOLATION_PASS")
    context.close()
    browser.close()
