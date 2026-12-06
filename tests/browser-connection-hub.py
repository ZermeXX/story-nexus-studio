from playwright.sync_api import sync_playwright, expect
from premium_neon_browser import open_library
import subprocess
import json
with sync_playwright() as p:
    browser=p.chromium.launch()
    page=browser.new_page(viewport={"width":390,"height":844})
    base="http://127.0.0.1:8765/story-nexus-studio/"
    page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    page.add_init_script("""const NativeAudio=window.Audio; window.Audio=function(...args){const audio=new NativeAudio(...args);window.__ci302Preview=audio;return audio;};window.Audio.prototype=NativeAudio.prototype;""")
    page.goto(base+"?v9-project-preview=1")
    open_library(page)
    dialog=page.get_by_role("dialog",name="Connection Hub")
    toggle=page.get_by_role("button",name="Разрешения и доступ проекта",exact=True)
    def open_hub():
        if not dialog.is_visible():
            open_library(page)
            toggle.click()
        expect(dialog).to_be_visible()
    def close_hub():
        dialog.get_by_role("button",name="Закрыть",exact=True).click()
        expect(dialog).to_have_count(0)
    open_hub()
    panel=page.get_by_role("region",name="Nexus Connection Hub")
    key=panel.get_by_label("Connection credential")
    expect(key).to_have_attribute("type","password")
    sentinel="fixture-secret-ci294-not-real"
    requests=[]
    page.on("request",lambda r:requests.append(r.url+" "+(r.post_data or "")))
    key.fill(sentinel)
    panel.get_by_role("button",name="Add session account").or_(panel.get_by_role("button",name="Добавить сессионный аккаунт")).click()
    expect(key).to_have_value("")
    expect(panel.get_by_role("button",name="Revoke account 1")).to_be_visible()
    assert sentinel not in page.content()
    assert sentinel not in page.evaluate("JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)])")
    assert not any(sentinel in r for r in requests)
    close_hub()
    open_hub()
    expect(panel.get_by_role("button",name="Revoke account 1")).to_be_visible()
    grant=panel.get_by_role("button",name="Grant project account 1")
    deny=panel.get_by_role("button",name="Deny project account 1")
    expect(grant).to_be_disabled()
    def create(name):
        close_hub()
        open_library(page)
        page.get_by_label("New project name").fill(name)
        page.get_by_role("button",name="Создать независимый проект").click()
        expect(page.locator(".nexus-project-card").filter(has_text=name).locator(":scope > button")).to_have_attribute("aria-pressed","true")
        open_hub()
    create("Permission A")
    check=panel.get_by_role("button",name="Test connection 1")
    expect(check).to_be_disabled()
    diagnostic_calls=[]
    def subscription(route):
        if route.request.method=="OPTIONS":
            route.fulfill(status=204,headers={"access-control-allow-origin":"*","access-control-allow-headers":"xi-api-key","access-control-allow-methods":"GET,OPTIONS"})
            return
        diagnostic_calls.append(route.request.method)
        assert route.request.headers.get("xi-api-key")==sentinel
        route.fulfill(json={"character_count":12,"character_limit":100,"private":sentinel},headers={"access-control-allow-origin":"*"})
    page.route("https://api.elevenlabs.io/v1/user/subscription",subscription)
    grant.click()
    expect(deny).to_be_enabled()
    check.click()
    expect(panel.get_by_text("12 / 100",exact=False)).to_be_visible()
    assert diagnostic_calls==["GET"]
    assert sentinel not in page.content()
    create("Permission B")
    expect(check).to_be_disabled()
    expect(panel.get_by_text("12 / 100",exact=False)).to_have_count(0)
    expect(deny).to_be_disabled()
    expect(grant).to_be_enabled()
    page.locator(".nexus-project-card").filter(has_text="Permission A").locator(":scope > button").click()
    expect(deny).to_be_enabled()
    deny.click()
    expect(grant).to_be_enabled()
    grant.click()
    page.get_by_role("button",name="Open native Voice Studio").or_(page.get_by_role("button",name="Открыть Voice Studio")).click()
    page.get_by_role("button",name="ElevenLabs API",exact=False).first.click()
    selector=page.get_by_label("Project voice account")
    expect(selector.locator("option")).to_have_count(2)
    selector.select_option(index=1)
    expect(selector).not_to_have_value("")
    assert sentinel not in page.content()
    assert sentinel not in page.evaluate("JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)])")
    deny.click()
    expect(selector.locator("option")).to_have_count(1)
    grant.click()
    expect(selector.locator("option")).to_have_count(2)
    mp3=subprocess.check_output(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=440:duration=8","-ar","22050","-ac","1","-b:a","24k","-f","mp3","pipe:1"])
    cors={"access-control-allow-origin":"*","access-control-allow-headers":"xi-api-key,content-type,accept","access-control-allow-methods":"GET,POST,OPTIONS"}
    catalog_calls=[]
    def catalog(route):
        if route.request.method=="OPTIONS":
            route.fulfill(status=204,headers=cors)
            return
        assert route.request.headers.get("xi-api-key")==sentinel
        catalog_calls.append(route.request.method)
        route.fulfill(json={"voices":[{"voice_id":"ci302-fixture","name":"CI302 Fixture","labels":{"language":"en","accent":"american","gender":"male"},"preview_url":"https://api.elevenlabs.io/ci302-preview.mp3"}]},headers=cors)
    synth_calls=[]
    def synth(route):
        if route.request.method=="OPTIONS":
            route.fulfill(status=204,headers=cors)
            return
        assert route.request.headers.get("xi-api-key")==sentinel
        synth_calls.append(route.request.method)
        route.fulfill(body=mp3,content_type="audio/mpeg",headers=cors)
    page.route("https://api.elevenlabs.io/v1/voices",catalog)
    page.route("https://api.elevenlabs.io/v1/text-to-speech/ci302-fixture",synth)
    page.route("https://api.elevenlabs.io/ci302-preview.mp3",lambda r:r.fulfill(body=mp3,content_type="audio/mpeg",headers=cors))
    expect(selector).to_have_value("")
    selector.select_option(index=1)
    page.locator("#voice_lang_select").select_option("all")
    page.get_by_label("Пол диктора").select_option("all")
    voice=page.locator("#voice_id_select")
    try:
        expect(voice.locator("option[value=ci302-fixture]")).to_have_count(1,timeout=15000)
    except AssertionError:
        print("CI304 catalog requests:", len(catalog_calls), "selected account:", bool(selector.input_value()), "voice options:", voice.locator("option").count(), flush=True)
        raise
    voice.select_option("ci302-fixture")
    preview=page.locator('button[title="Оригинальное демо ElevenLabs"]').first
    expect(preview).to_be_enabled()
    preview.click()
    page.wait_for_function("window.__ci302Preview && !window.__ci302Preview.paused")
    deny.evaluate("(button)=>{button.click();if(!window.__ci302Preview.paused)throw Error('Preview not stopped synchronously');}")
    expect(selector.locator("option")).to_have_count(1)
    grant.click()
    selector.select_option(index=1)
    expect(voice.locator("option[value=ci302-fixture]")).to_have_count(1,timeout=15000)
    voice.select_option("ci302-fixture")
    page.get_by_label("Nexus Voice narration script").fill("History preserves remarkable discoveries.")
    page.get_by_role("button",name="Сгенерировать master_voiceover.mp3",exact=False).click()
    stored=page.get_by_label("Stored master voiceover")
    try:
        expect(stored).to_be_visible(timeout=60000)
    except AssertionError:
        print("CI305 synthesis requests:",len(synth_calls),"account selected:",bool(selector.input_value()),flush=True)
        print("CI305 notices:",[s.replace(sentinel,"[redacted]") for s in page.get_by_role("alert").all_text_contents()],flush=True)
        raise
    assert synth_calls==["POST"]
    print("CI305_UI_SYNTHESIS_STORAGE_PASS",flush=True)
    page.wait_for_function("document.querySelector('[aria-label=\\\"Stored master voiceover\\\"]').readyState >= 1")
    page.locator(".nexus-project-card").filter(has_text="Permission B").locator(":scope > button").click()
    expect(page.locator(".nexus-project-card").filter(has_text="Permission B").locator(":scope > button")).to_have_attribute("aria-pressed","true")
    page.get_by_role("button",name="Open native Voice Studio").or_(page.get_by_role("button",name="Открыть Voice Studio")).click()
    expect(stored).to_have_count(0)
    page.locator(".nexus-project-card").filter(has_text="Permission A").locator(":scope > button").click()
    expect(page.locator(".nexus-project-card").filter(has_text="Permission A").locator(":scope > button")).to_have_attribute("aria-pressed","true")
    card=page.locator(".nexus-project-card").filter(has_text="Permission A")
    card.locator("summary").click()
    with page.expect_download() as download:
        card.get_by_role("button",name="Экспорт проекта",exact=True).click()
    backup=json.loads(download.value.path().read_text())
    assert sentinel not in json.dumps(backup)
    assert "master_voiceover.mp3" in json.dumps(backup)
    page.get_by_role("button",name="Open native Voice Studio").or_(page.get_by_role("button",name="Открыть Voice Studio")).click()
    expect(stored).to_be_visible(timeout=15000)
    print("CI302_UI_VOICE_ASSET_PASS")
    page.get_by_label("Isolated workspace").select_option("the_whisker_trio")
    expect(deny).to_be_disabled()
    expect(panel.get_by_role("button",name="Revoke account 1")).to_be_visible()
    assert sentinel not in page.content()
    assert sentinel not in page.evaluate("JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)])")
    assert not any(sentinel in r for r in requests)
    page.reload()
    open_library(page)
    toggle.click()
    expect(panel.get_by_role("button",name="Revoke account 1")).to_have_count(0)
    page.get_by_label("Isolated workspace").select_option("histoviva")
    page.locator(".nexus-project-card").filter(has_text="Permission A").locator(":scope > button").click()
    page.get_by_role("button",name="Open native Voice Studio").or_(page.get_by_role("button",name="Открыть Voice Studio")).click()
    expect(stored).to_be_visible(timeout=15000)
    expect(panel.get_by_role("button",name="Revoke account 1")).to_have_count(0)
    print("CI302_RELOAD_RECOVERY_PASS")
    print("CI301_GRANT_REVOCATION_BROWSER_PASS")
    print("CI298_VOICE_ACCOUNT_BROWSER_PASS")
    print("CI297_DIAGNOSTICS_BROWSER_PASS")
    print("CI296_PROJECT_PERMISSIONS_BROWSER_PASS")
    print("CI294_CONNECTION_HUB_BROWSER_PASS")
    browser.close()
