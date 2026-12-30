"""Independent real-browser Growth acceptance. Synthetic projects only."""
from pathlib import Path
import json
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
        for label,panel in (("Заголовки A/B/C","titles"),("Описание","description"),("Главы","chapters"),("Теги","tags"),("Карточка релиза","release"),("Экспорт","export"),("Shorts","shorts"),("Анализ видео","reference")):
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
    def reference(view):
        view.get_by_role("navigation",name="Nexus Growth tools").get_by_role("button",name="Анализ видео",exact=True).click()
        return view.get_by_role("region",name="Nexus Reference")
    def export_reference(panel):
        with page.expect_download() as download:
            panel.get_by_role("button",name="Скачать JSON").click()
        assert download.value.suggested_filename=="reference-report.json"
        return json.loads(Path(download.value.path()).read_text())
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
    panel=reference(view)
    panel.get_by_label("Ссылка YouTube").fill("https://youtu.be/abcdefghijk?si=fixture")
    panel.get_by_role("button",name="Анализ ссылки").click()
    expect(panel.get_by_label("Reference report")).to_contain_text("недоступны")
    panel.get_by_label("Импорт разрешённой расшифровки",exact=False).set_input_files({"name":"reference.srt","mimeType":"application/x-subrip","buffer":b"1\n00:00:00,000 --> 00:00:10,000\nWhy now? Fixture only.\n"})
    expect(panel.get_by_label("Reference report")).to_contain_text("Слов: 4")
    report_a=export_reference(panel)
    assert report_a["source"]["videoId"]=="abcdefghijk" and report_a["transcript"]["wordsPerMinute"]==24
    assert "Fixture only" not in json.dumps(report_a)
    with page.expect_download() as download:
        panel.get_by_role("button",name="Скачать Markdown").click()
    assert download.value.suggested_filename=="reference-report.md"
    assert "HCQS-1.0" in Path(download.value.path()).read_text()
    save()
    create("the_whisker_trio","Growth fixture B")
    view,title=growth()
    expect(title).not_to_have_value(title_a)
    title.fill(title_b)
    export(view,title_b,title_a)
    panel=reference(view)
    expect(panel.get_by_label("Reference report")).to_have_count(0)
    panel.get_by_label("Импорт разрешённой расшифровки",exact=False).set_input_files({"name":"reference.txt","mimeType":"text/plain","buffer":b"Other project text."})
    expect(panel.get_by_label("Reference report")).to_contain_text("Слов: 3")
    report_b=export_reference(panel)
    assert report_b["source"] is None and report_b["transcript"]["wordsPerMinute"] is None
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
        panel=reference(view)
        assert export_reference(panel)==(report_a if channel=="histoviva" else report_b)
    print("NEXUS_REFERENCE_EXPORT_RELOAD_ISOLATION_PASS")
    print("NEXUS_GROWTH_METADATA_EXPORT_RELOAD_ISOLATION_PASS")
    # The explicitly opened production draft may use Reference without a project.
    # It has its own in-memory reports, never the scoped IndexedDB record.
    def production_reference():
        page.locator('button[title="Nexus Growth"]').click()
        production=page.locator("#view-seo")
        expect(production).to_be_visible()
        result=reference(production)
        expect(result).to_be_visible()
        expect(result.get_by_text("Отчёт временный",exact=False)).to_be_visible()
        return result
    page.get_by_role("button",name="Производственный черновик",exact=True).click()
    channel=page.get_by_label("Канал производственного черновика")
    channel.select_option("histoviva")
    panel=production_reference()
    expect(panel.get_by_label("Reference report")).to_have_count(0)
    expect(panel.get_by_label("Ссылка YouTube")).to_have_value("")
    panel.get_by_label("Ссылка YouTube").fill("https://youtu.be/zyxwvutsrqp?si=fixture")
    panel.get_by_role("button",name="Анализ ссылки").click()
    expect(panel.get_by_label("Reference report")).to_contain_text("недоступны")
    panel.get_by_label("Импорт разрешённой расшифровки",exact=False).set_input_files({"name":"production.srt","mimeType":"application/x-subrip","buffer":b"1\n00:00:00,000 --> 00:00:10,000\nProduction fixture only.\n"})
    expect(panel.get_by_label("Reference report")).to_contain_text("Слов: 3")
    production_a=export_reference(panel)
    assert production_a["source"]["videoId"]=="zyxwvutsrqp" and production_a["transcript"]["wordsPerMinute"]==18
    assert "Production fixture only" not in json.dumps(production_a)
    with page.expect_download() as download:
        panel.get_by_role("button",name="Скачать Markdown").click()
    assert download.value.suggested_filename=="reference-report.md"
    assert "HCQS-1.0" in Path(download.value.path()).read_text()
    channel.select_option("the_whisker_trio")
    panel=production_reference()
    expect(panel.get_by_label("Reference report")).to_have_count(0)
    expect(panel.get_by_label("Ссылка YouTube")).to_have_value("")
    panel.get_by_label("Импорт разрешённой расшифровки",exact=False).set_input_files({"name":"production.txt","mimeType":"text/plain","buffer":b"Separate production channel."})
    expect(panel.get_by_label("Reference report")).to_contain_text("Слов: 3")
    production_b=export_reference(panel)
    assert production_b["source"] is None and production_b["transcript"]["wordsPerMinute"] is None
    channel.select_option("histoviva")
    panel=production_reference()
    assert export_reference(panel)==production_a
    assert "zyxwvutsrqp" not in page.evaluate("JSON.stringify(Object.entries(localStorage))")
    assert "zyxwvutsrqp" not in page.evaluate("JSON.stringify(Object.entries(sessionStorage))")
    # Switching back to each independent project must recover only that project's saved report.
    for workspace,name,expected in (("histoviva","Growth fixture A",report_a),("the_whisker_trio","Growth fixture B",report_b)):
        open_library(page)
        page.get_by_label("Isolated workspace").select_option(workspace)
        card=page.locator(".nexus-project-card").filter(has_text=name).locator(":scope > button")
        expect(card).to_be_visible()
        if card.get_attribute("aria-pressed")!="true": card.click()
        open_studio(page,"YouTube SEO")
        assert export_reference(reference(page.get_by_role("group",name="Native YouTube SEO")))==expected
    page.reload()
    page.get_by_role("button",name="Производственный черновик",exact=True).click()
    page.get_by_label("Канал производственного черновика").select_option("histoviva")
    page.set_viewport_size({"width":390,"height":844})
    panel=production_reference()
    expect(panel.get_by_label("Reference report")).to_have_count(0)
    expect(panel.get_by_label("Ссылка YouTube")).to_have_value("")
    reference_button=page.locator("#view-seo").get_by_role("button",name="Анализ видео",exact=True)
    bounds=reference_button.bounding_box()
    assert bounds and bounds["height"]>=44 and bounds["x"]>=0 and bounds["x"]+bounds["width"]<=391
    print("NEXUS_REFERENCE_PRODUCTION_SESSION_CHANNEL_ISOLATION_PASS")
    context.close()
    browser.close()
