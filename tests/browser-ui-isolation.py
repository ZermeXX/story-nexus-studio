from playwright.sync_api import sync_playwright, expect
from premium_neon_browser import library_button, open_library, assert_isolated_preferences, open_studio, studio_button, script_field, assert_ndq_shell_geometry
with sync_playwright() as p:
    browser = p.chromium.launch()
    main_context = browser.new_context()
    page = main_context.new_page()
    audit = """() => {
      window.__storageAudit = [];
      window.__auditEnabled = true;
      for (const method of ['getItem','setItem','removeItem','clear','key']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function(...args) {
          if(window.__auditEnabled) window.__storageAudit.push({method,key:String(args[0]??''),area:this===sessionStorage?'session':'local'});
          return original.apply(this,args);
        };
      }
    }"""
    page.add_init_script("("+audit+")()")
    page.goto("http://127.0.0.1:8765/story-nexus-studio/?v9-project-preview=1")
    expect(library_button(page)).to_be_visible()
    assert_isolated_preferences(page.evaluate('window.__storageAudit'))
    page.evaluate("""() => {window.__auditEnabled=false;try{localStorage.setItem('aether_workspace_draft','legacy-fixture');localStorage.setItem('ac_youtube_seo_state_v1','seo-fixture');localStorage.setItem('ac_gh_token','synthetic-migration-fixture');}finally{window.__auditEnabled=true;}}""")
    open_library(page)
    ws=page.get_by_label("Isolated workspace")
    name=page.get_by_label("New project name")
    script=page.get_by_label("Сценарий VerbaFlow")
    expect(name).to_be_enabled()
    expect(page.get_by_role("navigation",name="Production modules")).to_have_count(0)
    # Two pages in one context share IndexedDB, but retain independent loaded revisions.
    conflict_context=browser.new_context()
    first=conflict_context.new_page()
    second=conflict_context.new_page()
    for tab in (first,second):
        tab.goto("http://127.0.0.1:8765/story-nexus-studio/?v9-project-preview=1")
        open_library(tab)
        expect(tab.get_by_label("New project name")).to_be_enabled()
        if tab==first:
            tab.get_by_label("New project name").fill("Conflict fixture")
            tab.get_by_role("button",name="Создать независимый проект").click()
        else:
            tab.locator(".nexus-project-card").filter(has_text="Conflict fixture").locator(":scope > button").click()
        open_studio(tab, "VerbaFlow")
        expect(script_field(tab)).to_have_value("")
    script_field(first).fill("Committed first tab")
    first.get_by_role("button",name="Сохранить проект").click()
    expect(first.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    script_field(second).fill("Unsaved second tab")
    second.get_by_role("button",name="Сохранить проект").click()
    expect(second.get_by_role("alert")).to_contain_text("Операция не выполнена. Текущие изменения сохранены в редакторе.")
    second.wait_for_timeout(6200)
    expect(second.get_by_role("alert")).to_contain_text("Операция не выполнена. Текущие изменения сохранены в редакторе.")
    # Storage conflicts use a persistent inline alert, not a dismissible toast.
    expect(second.get_by_role("alert")).to_be_visible()
    print("NEXUS_INLINE_ERROR_PERSISTENCE_PASS")
    expect(script_field(second)).to_have_value("Unsaved second tab")
    first.reload()
    open_library(first)
    first.locator(".nexus-project-card").filter(has_text="Conflict fixture").locator(":scope > button").click()
    open_studio(first, "VerbaFlow")
    expect(script_field(first)).to_have_value("Committed first tab")
    conflict_context.close()
    print("NEXUS_PROJECT_MULTITAB_CONFLICT_PASS")
    # Active archive must never discard an unsaved draft or leave modules bound to an archived project.
    ap=browser.new_page()
    ap.goto("http://127.0.0.1:8765/story-nexus-studio/?v9-project-preview=1")
    open_library(ap)
    expect(ap.get_by_label("New project name")).to_be_enabled()
    ap.get_by_label("New project name").fill("Active archive fixture")
    ap.get_by_role("button",name="Создать независимый проект").click()
    ac=ap.locator(".nexus-project-card").filter(has_text="Active archive fixture")
    expect(ac.locator(":scope > button")).to_have_attribute("aria-pressed","true")
    open_studio(ap, "VerbaFlow")
    draft=script_field(ap)
    draft.fill("Preserve active draft")
    open_library(ap)
    ac.locator(".nexus-card-menu summary").click()
    archive_action=ac.get_by_role("button",name="Архивировать проект")
    expect(archive_action).to_be_disabled()
    expect(draft).to_have_value("Preserve active draft")
    expect(ac).to_have_count(1)
    ap.get_by_role("button",name="Сохранить проект").click()
    expect(ap.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    if not ac.locator(".nexus-card-menu").evaluate("el => el.open"):
        ac.locator(".nexus-card-menu summary").click()
    archive_action.click()
    ap.get_by_role("dialog",name="Архивировать проект?").get_by_role("button",name="Архивировать",exact=True).click()
    expect(ac).to_have_count(0)
    expect(ap.get_by_role("navigation",name="Production modules")).to_have_count(0)
    ar=ap.locator("details").filter(has=ap.locator("summary",has_text="Архив проектов"))
    ar.locator("summary").click()
    for action in ("Восстановить проект", "Удалить архивный проект", "Экспорт проекта"):
        row = ar.locator(".nexus-help-row").filter(has=ap.get_by_role("button", name=action, exact=True))
        help_trigger = row.get_by_role("button", name="Справка", exact=True)
        help_trigger.scroll_into_view_if_needed()
        help_trigger.click()
        expect(help_trigger).to_have_attribute("aria-expanded", "true")
        popup = ap.get_by_role("dialog", name="Контекстная справка", exact=True)
        expect(popup).to_be_visible()
        popup.get_by_role("button", name="Подробнее", exact=True).click()
        expect(popup.get_by_text("Ограничения", exact=True)).to_be_visible()
        help_trigger.press("Escape")
        expect(popup).to_have_count(0)
        expect(help_trigger).to_have_attribute("aria-expanded", "false")
        expect(help_trigger).to_be_focused()
        help_trigger.press("Enter")
        expect(popup).to_be_visible()
        help_trigger.press("Escape")
        expect(popup).to_have_count(0)
    print("NEXUS_ARCHIVE_HELP_PASS")
    ar.get_by_role("button",name="Восстановить проект").click()
    expect(ac).to_have_count(1)
    ac.locator(":scope > button").click()
    open_studio(ap, "VerbaFlow")
    expect(draft).to_have_value("Preserve active draft")
    ap.close()
    print("NEXUS_ACTIVE_ARCHIVE_PASS")
    # Dedicated shell acceptance in an independent browser context.
    shell = browser.new_page(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True, reduced_motion="reduce")
    shell.goto("http://127.0.0.1:8765/story-nexus-studio/?v9-project-preview=1")
    open_library(shell)
    expect(shell.get_by_label("New project name")).to_be_enabled()
    assert_ndq_shell_geometry(shell)
    motion_header=library_button(shell)
    assert motion_header.evaluate("el => matchMedia('(prefers-reduced-motion: reduce)').matches && getComputedStyle(el).transitionDuration==='0s'")
    expect(shell.get_by_label("Project format").locator("option[value=ambient]")).to_have_count(0)
    expect(shell.get_by_role("button",name="Справка",exact=True).first).to_be_visible()
    help_button=shell.get_by_role("button",name="Справка",exact=True).first
    help_button.tap()
    expect(help_button).to_have_attribute("aria-expanded","true")
    shell.get_by_role("button",name="Подробнее",exact=True).click()
    expect(shell.get_by_text("Ограничения",exact=True)).to_be_visible()
    help_button.press("Escape")
    expect(help_button).to_have_attribute("aria-expanded","false")
    shell.reload()
    open_library(shell)
    expect(shell.get_by_role("button",name="Справка",exact=True).first).to_be_visible()
    shell.get_by_label("Isolated workspace").select_option("the_whisker_trio")
    expect(shell.get_by_label("New project name")).to_be_enabled()
    shell.get_by_label("Project format").select_option("shorts")
    shell.get_by_label("New project name").fill("Shell Shorts")
    shell.get_by_role("button",name="Создать независимый проект").click()
    nav=shell.get_by_role("navigation",name="Студии",exact=True)
    expect(nav).to_be_visible()
    expect(studio_button(shell, "Loop settings")).to_be_disabled()
    expect(nav.get_by_role("button")).to_have_count(8)
    expect(nav.locator('button:not([title="Nexus Prompts"])')).to_have_count(7)
    expect(nav.locator('button[title="Nexus Prompts"]')).to_be_enabled()
    expect(shell.locator(".nexus-smart-header")).to_contain_text("Shell Shorts")
    expect(shell.locator(".nexus-smart-header")).to_contain_text("The Whisker Trio")
    expect(shell.locator(".nexus-header-actions").get_by_role("button",name="Библиотека проектов")).to_be_visible()
    # NDQ-1.0: exercise the actual native Cover with touch, not synthetic DOM.
    shell.route("https://**/*", lambda route: route.abort())
    open_studio(shell, "Thumbnail Studio")
    mobile_cover=shell.get_by_role("group",name="Native Thumbnail Studio")
    mobile_slots=mobile_cover.get_by_role("group",name="Слоты A/B/C тестирования")
    mobile_b=mobile_slots.locator('[data-cover-slot="B"]')
    mobile_b.tap()
    expect(mobile_b).to_have_attribute("aria-pressed","true")
    expect(mobile_slots.locator('[aria-pressed="true"]')).to_have_count(1)
    # Actual Motion layout highlight must not travel between selected variants.
    highlight=mobile_b.locator(":scope > div").first
    expect(highlight).to_be_visible()
    assert highlight.evaluate("""el => new Promise(resolve => { let frames=0, ok=true; const sample=()=>{const t=getComputedStyle(el).transform;ok=ok && (t==='none'||new DOMMatrixReadOnly(t).isIdentity); if(++frames===8)resolve(ok);else requestAnimationFrame(sample);};sample(); })""")
    assert mobile_b.evaluate("el => getComputedStyle(el).transitionDuration==='0s' && getComputedStyle(el).transform==='none'")
    print("NDQ_REDUCED_MOTION_COVER_PASS", shell.viewport_size, flush=True)
    mobile_tools=mobile_cover.locator('[data-v10-tabs="cover"]')
    for control in mobile_tools.get_by_role("button").all():
        box=control.bounding_box()
        assert box and box["height"]>=44, box
    mobile_tools.get_by_role("button",name="Типографика",exact=True).tap()
    expect(mobile_tools.get_by_role("button",name="Типографика",exact=True)).to_have_attribute("aria-pressed","true")
    print("NDQ_TOUCH_COVER_PASS", shell.viewport_size, flush=True)
    shell.set_viewport_size({"width":1280,"height":900})
    shell.emulate_media(reduced_motion="no-preference")
    expect(studio_button(shell, "Montage Combine")).to_be_enabled()
    # Compare durations semantically: production CSS minification can serialize
    # 150ms as .15s. Wait for the actual media-query change before reading styles.
    shell.wait_for_function("matchMedia('(prefers-reduced-motion: no-preference)').matches")
    def motion_values():
        return motion_header.evaluate("""el => {
          const ms=v=>{v=v.trim();return Math.round(parseFloat(v)*(v.endsWith('ms')?1:1000));};
          const css=getComputedStyle(el), tokens=getComputedStyle(document.documentElement);
          return {fast:ms(tokens.getPropertyValue('--studio-motion-fast')),normal:ms(tokens.getPropertyValue('--studio-motion-normal')),duration:css.transitionDuration.split(',').map(ms)};
        }""")
    normal_motion=motion_values()
    assert normal_motion["fast"]==150 and normal_motion["normal"]==220 and all(v==150 for v in normal_motion["duration"]), normal_motion
    shell.emulate_media(reduced_motion="reduce")
    shell.wait_for_function("matchMedia('(prefers-reduced-motion: reduce)').matches")
    reduced_motion=motion_values()
    assert reduced_motion["fast"]==0 and reduced_motion["normal"]==0 and all(v==0 for v in reduced_motion["duration"]), reduced_motion
    print("NDQ_MOTION_TOKEN_SWITCH_PASS", flush=True)
    shell.emulate_media(reduced_motion="no-preference")
    shell.reload()
    open_library(shell)
    assert_ndq_shell_geometry(shell)
    shell.get_by_label("Isolated workspace").select_option("the_whisker_trio")
    expect(shell.get_by_label("New project name")).to_be_enabled()
    shell.locator(".nexus-project-cards").get_by_role("button",name="Shell Shorts",exact=False).click()
    expect(shell.locator(".nexus-smart-header")).to_contain_text("Shell Shorts")
    expect(studio_button(shell, "Loop settings")).to_be_disabled()
    expect(studio_button(shell, "Montage Combine")).to_be_enabled()
    shell.close()
    responsive=browser.new_page(viewport={"width":1280,"height":800})
    responsive.goto("http://127.0.0.1:8765/story-nexus-studio/?v9-project-preview=1")
    open_library(responsive)
    long_name="HISTOVIVA — Documentary " + "LongProjectTitle"*5
    expect(responsive.get_by_label("New project name")).to_be_enabled()
    responsive.get_by_label("New project name").fill(long_name)
    responsive.get_by_role("button",name="Создать независимый проект").click()
    rh=responsive.locator(".nexus-smart-header")
    expect(rh.locator(".nexus-header-item strong").last).to_have_attribute("title",long_name)
    for width,height in [(320,640),(390,844),(768,1024),(1280,800),(1920,1080)]:
        responsive.set_viewport_size({"width":width,"height":height})
        for lang in ["RU"]: # V1.0 shell is Russian-only
            expect(rh.get_by_role("button",name="Библиотека проектов")).to_be_visible()
            expect(rh.locator(".nexus-header-actions button").last).to_be_visible()
            responsive.evaluate("() => document.fonts.ready")
            print("HEADER_GEOMETRY", width, lang, rh.evaluate("""el => [el,...el.querySelectorAll("button"),...el.children].map(n=>({tag:n.tagName,cls:n.className,left:n.getBoundingClientRect().left,right:n.getBoundingClientRect().right,client:n.clientWidth,scroll:n.scrollWidth}))"""), flush=True)
            assert rh.evaluate("""el => {
                const r=el.getBoundingClientRect();
                return r.left>=-1 && r.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1 &&
                  [...el.querySelectorAll('button')].every(b=>{const q=b.getBoundingClientRect();return q.left>=r.left-1 && q.right<=r.right+1 && q.width>0 && q.height>0;});
            }"""), f"Header overflow at {width}x{height} {lang}"
            print(f"NEXUS_HEADER_LAYOUT_PASS {width}x{height} {lang}")
    # Geometry checks for all existing modules, with no external API calls.
    responsive.route("https://**/*", lambda route: route.abort())
    responsive.set_viewport_size({"width":1280,"height":800})
    responsive.get_by_label("Isolated workspace").select_option("the_whisker_trio")
    expect(responsive.get_by_label("New project name")).to_be_enabled()
    responsive.get_by_label("Project format").select_option("ambient")
    responsive.get_by_label("New project name").fill("Adaptive module fixture")
    responsive.get_by_role("button",name="Создать независимый проект").click()
    for module in ("Native VerbaFlow", "Native Voice Studio", "Native Image Art Editor",
                   "Native Montage Combine", "Scoped Loop settings", "Native Thumbnail Studio",
                   "Native YouTube SEO"):
        responsive.set_viewport_size({"width":1280,"height":800})
        open_studio(responsive, module.removeprefix("Native ").removeprefix("Scoped "))
        panel=responsive.locator('fieldset[aria-label="'+module+'"]')
        expect(panel).to_be_visible()
        for width,height in [(320,640),(390,844),(768,1024),(1280,800),(1920,1080)]:
            responsive.set_viewport_size({"width":width,"height":height})
            responsive.evaluate("() => document.fonts.ready")
            geometry=panel.evaluate("""el => {const r=el.getBoundingClientRect();return {left:r.left,right:r.right,viewport:innerWidth,client:el.clientWidth,scroll:el.scrollWidth}}""")
            print("NEXUS_MODULE_GEOMETRY",module,width,geometry,flush=True)
            assert geometry["left"]>=-1 and geometry["right"]<=width+1 and geometry["scroll"]<=geometry["client"]+1, f"Module overflow: {module} {width} {geometry}"
        responsive.set_viewport_size({"width":1280,"height":800})
        open_library(responsive)
    print("NEXUS_ADAPTIVE_MODULE_MATRIX_PASS")
    # Shell integration: distinct project payloads survive module navigation and reload.
    def select_fixture(channel, project):
        open_library(responsive)
        responsive.get_by_label("Isolated workspace").select_option(channel)
        card = responsive.locator(".nexus-project-card").filter(has_text=project).locator(":scope > button")
        card.click()
        expect(card).to_have_attribute("aria-pressed", "true")
        open_studio(responsive, "VerbaFlow")
    def save_fixture(text):
        script_field(responsive).fill(text)
        responsive.locator(".nexus-header-actions").get_by_role("button",name="Быстрое сохранение",exact=True).click()
        expect(responsive.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    select_fixture("the_whisker_trio", "Adaptive module fixture")
    save_fixture("Ambient shell integration fixture")
    select_fixture("histoviva", long_name)
    expect(script_field(responsive)).to_have_value("")
    save_fixture("History shell integration fixture")
    for module in ("VerbaFlow","Voice Studio","Image Art Editor","Montage Combine","Thumbnail Studio","YouTube SEO"):
        open_library(responsive)
        open_studio(responsive, module)
        expect(studio_button(responsive, "Loop settings")).to_be_disabled()
    select_fixture("histoviva", long_name)
    expect(script_field(responsive)).to_have_value("History shell integration fixture")
    select_fixture("the_whisker_trio", "Adaptive module fixture")
    expect(script_field(responsive)).to_have_value("Ambient shell integration fixture")
    expect(studio_button(responsive, "Loop settings")).to_be_enabled()
    responsive.reload()
    select_fixture("histoviva", long_name)
    expect(script_field(responsive)).to_have_value("History shell integration fixture")
    select_fixture("the_whisker_trio", "Adaptive module fixture")
    expect(script_field(responsive)).to_have_value("Ambient shell integration fixture")
    print("NEXUS_SHELL_CROSS_CHANNEL_MODULE_RELOAD_PASS")
    responsive.close()
    print("NEXUS_SHELL_LANGUAGE_HELP_NAV_PASS")
    name.fill("History UI")
    page.get_by_role("button",name="Создать независимый проект").click()
    open_studio(page, "VerbaFlow")
    script=script_field(page)
    expect(script).to_be_enabled()
    expect(studio_button(page, "Loop settings")).to_be_disabled()
    expect(studio_button(page, "Montage Combine")).to_be_enabled()
    header=page.locator(".nexus-smart-header")
    expect(header).to_contain_text("HISTOVIVA")
    expect(header).to_contain_text("History UI")
    expect(header.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    quick=header.get_by_role("button",name="Быстрое сохранение")
    expect(quick).to_be_disabled()
    script.fill("History narration")
    expect(header.locator(".nexus-header-status")).to_have_attribute("data-state","dirty")
    expect(quick).to_be_enabled()
    quick.click()
    expect(header.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    open_library(page)
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    open_library(page)
    expect(page.locator("#nexus-project-library")).to_be_visible()
    expect(header).to_contain_text("Сохранено локально")
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    open_library(page)
    card=page.locator(".nexus-project-card").filter(has=page.locator(".nexus-card-name").get_by_text("History UI",exact=True))
    menu=card.locator(".nexus-card-menu")
    if not menu.evaluate("el => el.open"):
        menu.locator("summary").click()
    expect(menu.get_by_role("button",name="Сохранить изменения")).to_be_disabled()
    open_studio(page, "VerbaFlow")
    script.fill("History narration updated")
    open_library(page)
    if not menu.evaluate("el => el.open"):
        menu.locator("summary").click()
    expect(menu.get_by_role("button",name="Сохранить изменения")).to_be_enabled()
    menu.get_by_role("button",name="Сохранить изменения").click()
    expect(header.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    open_library(page)
    open_studio(page, "VerbaFlow")
    script.fill("History narration")
    quick.click()
    expect(header.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    # Active project help must not execute its associated action.
    open_library(page)
    if not menu.evaluate("el => el.open"):
        menu.locator("summary").click()
    for action in ("Переименовать", "Дублировать", "Экспорт проекта", "Архивировать проект"):
        row = menu.locator(".nexus-help-row").filter(has=page.get_by_role("button", name=action, exact=True))
        trigger = row.get_by_role("button", name="Справка", exact=True)
        trigger.scroll_into_view_if_needed()
        trigger.click()
        expect(trigger).to_have_attribute("aria-expanded", "true")
        popup = page.get_by_role("dialog",name="Контекстная справка")
        popup.get_by_role("button",name="Подробнее",exact=True).click()
        expect(popup.get_by_text("Ограничения",exact=True)).to_be_visible()
        trigger.press("Escape")
        expect(trigger).to_have_attribute("aria-expanded","false")
        expect(trigger).to_be_focused()
        expect(page.get_by_role("dialog")).to_have_count(0)
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    open_library(page)
    if not menu.evaluate("el => el.open"):
        menu.locator("summary").click()
    print("NEXUS_ACTIVE_PROJECT_HELP_RU_PASS")
    menu.get_by_role("button",name="Переименовать").click()
    name_dialog=page.get_by_role("dialog",name="Переименовать проект")
    name_dialog.get_by_role("textbox",name="Название проекта").fill("History UI renamed")
    name_dialog.get_by_role("button",name="Переименовать",exact=True).click()
    expect(header).to_contain_text("History UI renamed")
    open_library(page)
    card=page.locator(".nexus-project-card").filter(has=page.get_by_text("History UI renamed",exact=True))
    expect(card).to_have_count(1)
    expect(page.locator(".nexus-project-card").filter(has=page.get_by_text("History UI",exact=True))).to_have_count(0)
    menu=card.locator(".nexus-card-menu")
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    open_library(page)
    if not menu.evaluate("el => el.open"):
        menu.locator("summary").click()
    menu.get_by_role("button",name="Переименовать").click()
    name_dialog=page.get_by_role("dialog",name="Переименовать проект")
    cancel=name_dialog.get_by_role("button",name="Отмена",exact=True)
    expect(cancel).to_be_focused()
    field=name_dialog.get_by_role("textbox",name="Название проекта")
    confirm=name_dialog.get_by_role("button",name="Переименовать",exact=True)
    expect(confirm).to_be_disabled()
    field.fill("   ")
    expect(confirm).to_be_disabled()
    field.fill("History UI renamed")
    original_viewport=page.viewport_size
    page.set_viewport_size({"width":390,"height":320})
    bounds=name_dialog.bounding_box()
    assert bounds and bounds["x"]>=0 and bounds["y"]>=0 and bounds["x"]+bounds["width"]<=391 and bounds["y"]+bounds["height"]<=321,bounds
    field.press("Escape")
    expect(name_dialog).to_have_count(0)
    if original_viewport:
        page.set_viewport_size(original_viewport)
    expect(menu.get_by_role("button",name="Переименовать")).to_be_focused()
    expect(header).to_contain_text("History UI renamed")
    print("NEXUS_DIALOG_ACCESSIBILITY_RESPONSIVE_PASS")
    menu.get_by_role("button",name="Переименовать").click()
    name_dialog=page.get_by_role("dialog",name="Переименовать проект")
    name_dialog.get_by_role("textbox",name="Название проекта").fill("History UI")
    name_dialog.get_by_role("button",name="Переименовать",exact=True).click()
    expect(header.locator(".nexus-header-item strong").last).to_have_text("History UI")
    open_library(page)
    card=page.locator(".nexus-project-card").filter(has=page.get_by_text("History UI",exact=True))
    expect(card).to_have_count(1)
    expect(page.locator(".nexus-project-card").filter(has=page.get_by_text("History UI renamed",exact=True))).to_have_count(0)
    menu=card.locator(".nexus-card-menu")
    open_studio(page, "VerbaFlow")
    import base64
    lifecycle_png=base64.b64decode(page.evaluate("""() => {const c=document.createElement('canvas');c.width=8;c.height=8;const ctx=c.getContext('2d');ctx.fillStyle='#123456';ctx.fillRect(0,0,8,8);return c.toDataURL('image/png').split(',')[1];}"""))
    page.get_by_label("Project image A",exact=True).set_input_files({"name":"lifecycle.png","mimeType":"image/png","buffer":lifecycle_png})
    expect(page.get_by_text("Изображение сохранено: A",exact=True)).to_be_visible()
    stored_image=page.get_by_role("region",name="Persistent project images").get_by_alt_text("Сохранённое изображение A",exact=True)
    expect(stored_image).to_be_visible()
    page.wait_for_function("""() => {const img=document.querySelector('img[alt="Сохранённое изображение A"]');return img?.complete && img.naturalWidth===8 && img.naturalHeight===8;}""")
    assert stored_image.evaluate("""async img => Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer()))""")==list(lifecycle_png)
    print("NEXUS_PROJECT_RENAME_PASS")
    open_library(page)
    if not menu.evaluate("el => el.open"):
        menu.locator("summary").click()
    menu.get_by_role("button",name="Дублировать").click()
    name_dialog=page.get_by_role("dialog",name="Дублировать проект")
    name_dialog.get_by_role("textbox",name="Название проекта").fill("Independent duplicate")
    name_dialog.get_by_role("button",name="Дублировать",exact=True).click()
    duplicate=page.locator(".nexus-project-card").filter(has_text="Independent duplicate")
    expect(duplicate).to_be_visible()
    expect(header.locator(".nexus-header-item strong").last).to_have_text("History UI")
    open_library(page)
    duplicate.locator(":scope > button").click()
    expect(duplicate.locator(":scope > button")).to_have_attribute("aria-pressed","true")
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    script.fill("Independent narration")
    quick.click()
    expect(header.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    open_library(page)
    card.locator(":scope > button").click()
    expect(card.locator(":scope > button")).to_have_attribute("aria-pressed","true")
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    open_library(page)
    duplicate.locator(":scope > button").click()
    expect(duplicate.locator(":scope > button")).to_have_attribute("aria-pressed","true")
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("Independent narration")
    open_library(page)
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_be_visible()
    open_library(page)
    card.locator(":scope > button").click()
    expect(card.locator(":scope > button")).to_have_attribute("aria-pressed","true")
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    print("NEXUS_PROJECT_DUPLICATION_PASS")
    open_library(page)
    import json
    if menu.locator("summary").get_attribute("aria-expanded") != "true" and not menu.evaluate("el => el.open"):
        menu.locator("summary").click()
    with page.expect_download() as exported:
        menu.get_by_role("button",name="Экспорт проекта").click()
    with open(exported.value.path(),encoding="utf-8") as f:
        backup=json.load(f)
    assert backup["format"]=="story-nexus-project" and backup["version"]==1
    assert backup["content"]["project"]["name"]=="History UI"
    assert backup["content"]["payload"]["script"]=="History narration"
    assert len(backup["sha256"])==64
    import hashlib
    asset=next(a for a in backup["content"]["assets"] if a["assetId"]=="project-image:A")
    assert base64.b64decode(asset["base64"])==lifecycle_png
    assert asset["sha256"]==hashlib.sha256(lifecycle_png).hexdigest()
    print("NEXUS_PROJECT_EXPORT_PASS")
    picker=page.get_by_label("Импорт резервной копии")
    picker.set_input_files(str(exported.value.path()))
    restored=page.locator(".nexus-project-card").filter(has_text="History UI — imported")
    expect(restored).to_have_count(1)
    open_library(page)
    restored.locator(":scope > button").click()
    expect(restored.locator(":scope > button")).to_have_attribute("aria-pressed","true")
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    open_library(page)
    project_count_before_tamper=page.locator(".nexus-project-card").count()
    backup["content"]["payload"]["script"]="tampered"
    picker.set_input_files({"name":"tampered.json","mimeType":"application/json","buffer":json.dumps(backup).encode()})
    expect(page.get_by_role("alert")).to_contain_text("Операция не выполнена. Текущие изменения сохранены в редакторе.")
    expect(page.locator(".nexus-project-card")).to_have_count(project_count_before_tamper)
    expect(restored).to_have_count(1)
    card=page.locator(".nexus-project-card").filter(has=page.locator(".nexus-card-name",has_text="History UI")).filter(has_not_text="imported")
    open_library(page)
    card.locator(":scope > button").click()
    expect(card.locator(":scope > button")).to_have_attribute("aria-pressed","true")
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    print("NEXUS_PROJECT_IMPORT_PASS")
    open_library(page)
    archived_menu=restored.locator(".nexus-card-menu")
    archived_menu.locator("summary").click()
    archived_menu.get_by_role("button",name="Архивировать проект").click()
    page.get_by_role("dialog",name="Архивировать проект?").get_by_role("button",name="Отмена",exact=True).click()
    expect(restored).to_have_count(1)
    archived_menu.get_by_role("button",name="Архивировать проект").click()
    page.get_by_role("dialog",name="Архивировать проект?").get_by_role("button",name="Архивировать",exact=True).click()
    expect(restored).to_have_count(0)
    archive=page.locator("details").filter(has=page.locator("summary",has_text="Архив проектов"))
    archive.locator("summary").click()
    expect(archive).to_contain_text("History UI — imported")
    with page.expect_download() as archived_export:
        archive.get_by_role("button",name="Экспорт проекта").click()
    with open(archived_export.value.path(),encoding="utf-8") as f:
        archived_backup=json.load(f)
    assert archived_backup["content"]["project"]["archived"] is True
    assert archived_backup["content"]["payload"]["script"]=="History narration"
    assert archived_backup["content"]["assets"]==backup["content"]["assets"]
    expect(header).to_contain_text("History UI")
    print("NEXUS_PROJECT_ARCHIVE_PASS")
    archive.get_by_role("button",name="Восстановить проект").click()
    expect(restored).to_have_count(1)
    expect(archive.get_by_role("button",name="Восстановить проект")).to_have_count(0)
    expect(header).to_contain_text("History UI")
    restored.locator(".nexus-card-menu summary").click()
    with page.expect_download() as restored_export:
        restored.get_by_role("button",name="Экспорт проекта").click()
    with open(restored_export.value.path(),encoding="utf-8") as f:
        restored_backup=json.load(f)
    assert restored_backup["content"]["project"]["projectId"]==archived_backup["content"]["project"]["projectId"]
    assert restored_backup["content"]["project"]["revision"]==archived_backup["content"]["project"]["revision"]+1
    assert restored_backup["content"]["project"]["archived"] is False
    assert restored_backup["content"]["payload"]==archived_backup["content"]["payload"]
    assert restored_backup["content"]["assets"]==archived_backup["content"]["assets"]
    print("NEXUS_PROJECT_RESTORE_PASS")
    restored.get_by_role("button",name="Архивировать проект").click()
    page.get_by_role("dialog",name="Архивировать проект?").get_by_role("button",name="Архивировать",exact=True).click()
    expect(restored).to_have_count(0)
    delete_button=archive.get_by_role("button",name="Удалить архивный проект")
    delete_button.click()
    warning=page.get_by_role("dialog",name="Удалить архивный проект?")
    warning.get_by_role("button",name="Отмена",exact=True).click()
    expect(delete_button).to_have_count(1)
    delete_button.click()
    warning.get_by_role("button",name="Продолжить",exact=True).click()
    confirmation=page.get_by_role("dialog",name="Подтвердите название проекта")
    confirmation.get_by_role("textbox",name="Точное название проекта").fill("wrong name")
    expect(confirmation.get_by_role("button",name="Удалить навсегда")).to_be_disabled()
    confirmation.press("Escape")
    expect(confirmation).to_have_count(0)
    expect(delete_button).to_have_count(1)
    delete_button.click()
    warning.get_by_role("button",name="Продолжить",exact=True).click()
    confirmation.get_by_role("textbox",name="Точное название проекта").fill("History UI — imported")
    confirmation.get_by_role("button",name="Удалить навсегда").click()
    expect(delete_button).to_have_count(0)
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    # Inspect committed IndexedDB records, not only the rendered card.
    deleted_id=restored_backup["content"]["project"]["projectId"]
    original_id=backup["content"]["project"]["projectId"]
    counts=page.evaluate("""async ({deleted,original}) => {
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('aether_studio_v9');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      try {
        const tx=db.transaction(['projects','project_assets','project_revisions'],'readonly');
        const read=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
        return await Promise.all([read(tx.objectStore('projects').count(deleted)),read(tx.objectStore('project_assets').index('projectId').count(deleted)),read(tx.objectStore('project_revisions').index('projectId').count(deleted)),read(tx.objectStore('projects').count(original))]);
      } finally {db.close();}
    }""",{"deleted":deleted_id,"original":original_id})
    assert counts==[0,0,0,1],counts
    page.reload()
    open_library(page)
    expect(restored).to_have_count(0)
    card.locator(":scope > button").click()
    open_studio(page, "VerbaFlow")
    expect(script).to_have_value("History narration")
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_be_visible()
    print("NEXUS_PROJECT_BINARY_LIFECYCLE_PASS")
    print("NEXUS_PROJECT_DELETE_PERSISTENCE_PASS")
    print("NEXUS_PROJECT_DELETE_PASS")
    print("NEXUS_PROJECT_CARD_MENU_PASS")
    print("NEXUS_SMART_HEADER_PASS")
    def edit_project_settings():
        open_library(page)
        edit=page.get_by_role("button",name="Редактировать общие настройки проекта",exact=True)
        if edit.is_visible():
            edit.click()
        expect(page.get_by_label("Настройки производства JSON",exact=True)).to_be_attached()
        for summary in ("Общие поля проекта","Расширенные настройки (JSON)"):
            details=page.locator("#nexus-project-library details").filter(has=page.get_by_text(summary,exact=True))
            if not details.evaluate("el => el.open"):
                details.locator("summary").click()
        expect(page.get_by_label("Настройки производства JSON",exact=True)).to_be_editable()
    edit_project_settings()
    production=page.get_by_label("Настройки производства JSON",exact=True)
    script=page.get_by_label("Сценарий VerbaFlow",exact=True)
    production.fill('{"fps":24,"codec":"libx264","resolution":"4k","loopHours":6,"scenes":[]}')
    ws.select_option("the_whisker_trio")
    expect(ws).to_have_value("the_whisker_trio")
    expect(name).to_be_enabled()
    name.fill("Ambient UI")
    page.get_by_label("Project format").select_option("ambient")
    page.get_by_role("button",name="Создать независимый проект").click()
    edit_project_settings()
    expect(script).to_be_enabled()
    expect(script).to_have_value("")
    expect(studio_button(page, "Loop settings")).to_be_enabled()
    expect(studio_button(page, "Montage Combine")).to_be_enabled()
    script.fill("Ambient narration")
    page.get_by_role("button",name="Сохранить проект",exact=True).click()
    expect(header.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    whisker_count=page.locator(".nexus-project-card").count()
    page.get_by_label("Импорт резервной копии").set_input_files(str(exported.value.path()))
    expect(page.get_by_role("alert")).to_contain_text("Операция не выполнена. Текущие изменения сохранены в редакторе.")
    expect(page.locator(".nexus-project-card")).to_have_count(whisker_count)
    edit_project_settings()
    expect(script).to_have_value("Ambient narration")
    expect(page.locator(".nexus-project-card").filter(has_text="History UI")).to_have_count(0)
    open_studio(page, "VerbaFlow")
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_have_count(0)
    open_library(page)
    ws.select_option("histoviva")
    expect(ws).to_have_value("histoviva")
    edit_project_settings()
    expect(page.locator(".nexus-project-card").filter(has_text="Ambient UI")).to_have_count(0)
    expect(script).to_have_value("History narration")
    assert '"loopHours": 6' in production.input_value()
    open_studio(page, "VerbaFlow")
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_be_visible()
    print("NEXUS_PROJECT_CROSS_CHANNEL_LIFECYCLE_PASS")
    edit_project_settings()
    production.fill('{"invalid":true}')
    ws.select_option("the_whisker_trio")
    expect(page.get_by_role("alert")).to_be_visible()
    expect(ws).to_have_value("histoviva")
    expect(script).to_have_value("History narration")
    expect(production).to_have_value('{"invalid":true}')
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('aether_workspace_draft')}finally{window.__auditEnabled=true}}")=="legacy-fixture"
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('ac_youtube_seo_state_v1')}finally{window.__auditEnabled=true}}")=="seo-fixture"
    production.fill('{"fps":24,"codec":"libx264","resolution":"4k","loopHours":6,"scenes":[]}')
    open_studio(page, "VerbaFlow")
    native=page.get_by_role("group",name="Native VerbaFlow")
    expect(native).to_be_visible()
    expect(native.get_by_role("heading",name="Nexus Script",exact=True)).to_be_visible()
    expect(native.get_by_role("region",name="Nexus Script analytics")).to_be_visible()
    tools=native.get_by_role("group",name="Nexus Script tools")
    expect(tools).to_be_visible()
    expect(tools.locator('button[aria-pressed="true"]')).to_have_count(1)
    source=native.get_by_label("Nexus Script source text",exact=True)
    result=native.get_by_label("Nexus Script working text",exact=True)
    expect(source).to_be_editable()
    expect(result).to_be_editable()
    expect(source).to_have_value("History narration")
    print("NEXUS_SCRIPT_PREMIUM_UI_PASS")
    # Advanced editor: exercise actual controls, not just their presence.
    result.fill("Rome Rome")
    native.get_by_label("Find in working text").fill("Rome")
    native.get_by_label("Replacement text").fill("Troy")
    native.get_by_role("button",name="Найти далее",exact=True).click()
    assert result.evaluate("el => el.value.slice(el.selectionStart,el.selectionEnd)") == "Rome"
    page.once("dialog",lambda dialog: dialog.accept())
    native.get_by_role("button",name="Заменить всё",exact=True).click()
    expect(result).to_have_value("Troy Troy")
    native.get_by_label("Undo working text",exact=True).click()
    expect(result).to_have_value("Rome Rome")
    native.get_by_label("Redo working text",exact=True).click()
    expect(result).to_have_value("Troy Troy")
    native.get_by_role("button",name="Полноэкранный редактор",exact=True).click()
    focus=page.get_by_role("dialog",name="Nexus Script focus editor")
    expect(focus).to_be_visible()
    focus.get_by_label("Nexus Script focus working text").fill("one two three four")
    page.keyboard.press("Escape")
    expect(focus).to_be_hidden()
    expect(result).to_have_value("one two three four")
    native.get_by_role("button",name="100",exact=True).click()
    expect(native.get_by_role("group",name="Nexus Script narration estimate")).to_contain_text("100")
    result.focus()
    result.press("Control+a")
    expect(native.get_by_role("status",name="Nexus Script selection analytics")).to_contain_text("4 слов")
    expect(native.get_by_role("group",name="Nexus Script recovery controls")).to_contain_text("отличается")
    with page.expect_download() as recovery:
        native.get_by_role("button",name="Скачать резервный текст",exact=True).click()
    from pathlib import Path
    assert Path(recovery.value.path()).read_text(encoding="utf-8") == "one two three four"
    transfer=native.get_by_role("group",name="Nexus Script import export")
    transfer.get_by_label("Import working script").set_input_files({"name":"bad.json","mimeType":"application/json","buffer":b"{}"})
    expect(transfer.get_by_role("status")).to_contain_text("корректного сценария")
    expect(result).to_have_value("one two three four")
    page.once("dialog",lambda dialog: dialog.accept())
    transfer.get_by_label("Import working script").set_input_files({"name":"script.txt","mimeType":"text/plain","buffer":b"Imported script"})
    expect(result).to_have_value("Imported script")
    with page.expect_download() as script_export:
        transfer.get_by_role("button",name="Экспорт JSON",exact=True).click()
    payload=json.loads(Path(script_export.value.path()).read_text(encoding="utf-8"))
    assert payload["workingText"]=="Imported script" and payload["words"]==2 and payload["narrationWpm"]==100
    expect(source).to_have_value("History narration")
    print("NEXUS_SCRIPT_ADVANCED_EDITOR_PASS")

    def switch_channel(channel):
        open_library(page)
        expect(ws).to_be_enabled()
        ws.select_option(channel)
        expect(ws).to_have_value(channel)
        expect(ws).to_be_enabled()
    source.fill("Native history narration")
    open_studio(page, "YouTube SEO")
    expect(page.get_by_role("group",name="Native YouTube SEO")).to_be_visible()
    switch_channel("the_whisker_trio")
    edit_project_settings()
    expect(script).to_have_value("Ambient narration")
    switch_channel("histoviva")
    edit_project_settings()
    expect(script).to_have_value("Native history narration")
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('aether_workspace_draft')}finally{window.__auditEnabled=true}}")=="legacy-fixture"
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('ac_youtube_seo_state_v1')}finally{window.__auditEnabled=true}}")=="seo-fixture"
    switch_channel("the_whisker_trio")
    edit_project_settings()
    production.fill('{"fps":24,"codec":"libx264","resolution":"4k","loopHours":6,"scenes":[]}')
    open_studio(page, "Loop settings")
    expect(page.get_by_label("Loop loopHours")).to_have_value("6")
    preset10=page.get_by_role("button",name="Loop preset 10 hours")
    expect(preset10).to_have_attribute("aria-pressed","false")
    preset10.press("Space")
    expect(preset10).to_have_attribute("aria-pressed","true")
    expect(preset10).to_be_focused()
    loop_viewport=page.viewport_size
    try:
        page.set_viewport_size({"width":390,"height":844})
        exact_hours=page.get_by_label("Exact loop hours")
        expect(exact_hours).to_be_visible()
        box=exact_hours.bounding_box()
        assert box and box["height"]>=44, box
    finally:
        if loop_viewport: page.set_viewport_size(loop_viewport)
    print("NDQ_AMBIENT_KEYBOARD_TOUCH_PASS", flush=True)
    page.get_by_label("Render crf").fill("20")
    page.get_by_label("Render bitrate preset").select_option("cinema")
    switch_channel("histoviva")
    expect(studio_button(page, "Loop settings")).to_be_disabled()
    switch_channel("the_whisker_trio")
    edit_project_settings()
    expect(script).to_have_value("Ambient narration")
    open_studio(page, "Loop settings")
    expect(page.get_by_label("Loop loopHours")).to_have_value("10")
    expect(page.get_by_label("Loop project name")).to_have_value("Ambient UI")
    expect(page.get_by_label("Render crf")).to_have_value("20")
    expect(page.get_by_label("Render bitrate preset")).to_have_value("cinema")
    page.get_by_role("button",name="Добавить слот таймлайна").click()
    page.get_by_label("Slot title 1").fill("Ambient slot")
    page.get_by_label("Slot filename 1").fill("scene.mp4")
    preset5=page.get_by_role("button",name="Loop preset 5 hours")
    preset5.click()
    expect(preset5).to_have_attribute("aria-pressed","true")
    expect(preset10).to_have_attribute("aria-pressed","false")
    expect(page.get_by_label("Slot duration 1")).to_have_value("18000")
    page.get_by_label("Slot source duration 1").fill("12")
    page.get_by_label("Slot loop seam 1").fill("2")
    page.get_by_role("button",name="Add insert to slot 1").click()
    page.get_by_label("Insert filename 1.1").fill("cutaway.mp4")
    page.get_by_label("Insert trigger_at_sec 1.1").fill("120")
    page.get_by_label("Insert duration_sec 1.1").fill("12")
    page.get_by_label("Insert transition_in seconds 1.1").fill("1.5")
    page.get_by_label("Insert duration_sec 1.1").fill("20000")
    expect(page.get_by_text("Недопустимые параметры времени вставки или слота. Прежние значения сохранены.")).to_be_visible()
    expect(page.get_by_label("Insert duration_sec 1.1")).to_have_value("12")
    # A late insert fits five hours but must prevent shrinking to three hours.
    page.get_by_label("Insert trigger_at_sec 1.1").fill("15000")
    expect(page.get_by_label("Insert trigger_at_sec 1.1")).to_have_value("15000")
    page.get_by_label("Loop loopHours").select_option("3")
    warning=page.get_by_role("region",name="Внимание",exact=True)
    expect(warning).to_contain_text("Недопустимая настройка цикла или обрезка существующего таймлайна. Изменения не сохранены.")
    page.mouse.move(0,0)
    page.evaluate("() => document.activeElement?.blur()")
    page.wait_for_timeout(6500)
    expect(warning).to_be_visible()
    expect(page.get_by_label("Loop loopHours")).to_have_value("5")
    expect(page.get_by_label("Slot duration 1")).to_have_value("18000")
    expect(page.get_by_label("Insert trigger_at_sec 1.1")).to_have_value("15000")
    warning.get_by_role("button",name="Закрыть уведомление").click()
    expect(warning).to_have_count(0)
    page.get_by_label("Insert trigger_at_sec 1.1").fill("120")
    print("NEXUS_TOAST_WARNING_PERSISTENCE_PASS")
    page.get_by_label("integrated_lufs").fill("-14.5")
    page.get_by_role("button",name="Сохранить проект",exact=True).click()
    expect(header.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
    open_library(page)
    open_studio(page, "Loop settings")
    expect(page.get_by_label("Slot title 1")).to_have_value("Ambient slot")
    expect(page.get_by_label("Slot source duration 1")).to_have_value("12")
    expect(page.get_by_label("Slot loop seam 1")).to_have_value("2")
    expect(page.get_by_label("Insert filename 1.1")).to_have_value("cutaway.mp4")
    expect(page.get_by_label("Insert trigger_at_sec 1.1")).to_have_value("120")
    expect(page.get_by_label("Insert duration_sec 1.1")).to_have_value("12")
    expect(page.get_by_label("Insert transition_in seconds 1.1")).to_have_value("1.5")
    print("SCOPED_INSERT_ROUNDTRIP_PASS")
    # Temporary compatible export fixture; restore the original production data afterwards.
    import json
    edit_project_settings()
    original=production.input_value()
    export_fixture=json.loads(original)
    export_fixture.pop("audio_mastering",None)
    export_fixture["render"].update({"finalBlackEnabled":False,"transitionMode":"crossfade","useEmbeddedAudio":True,"bitratePreset":"standard"})
    production.fill(json.dumps(export_fixture))
    open_studio(page, "Loop settings")
    page.get_by_label("Export Drive folder ID").fill("synthetic-folder")
    with page.expect_download() as download_info:
        page.get_by_role("button",name="Скачать манифест цикла JSON").click()
    downloaded=download_info.value
    assert downloaded.suggested_filename=="loop_manifest.json"
    with open(downloaded.path(),encoding="utf-8") as handle:
        exported=json.load(handle)
    assert exported["cloud_export"]["target_folder_id"]=="synthetic-folder"
    assert exported["timeline_slots"][0]["slot_duration_sec"]==18000
    assert exported["timeline_slots"][0]["inserts"][0]["transition_duration_sec"]==1.5
    assert exported["timeline_slots"][0]["inserts"][0]["trigger_at_sec"]==120
    print("NATIVE_MANIFEST_DOWNLOAD_PASS")
    page.get_by_label("Preflight Drive folder ID").fill("synthetic-folder")
    page.get_by_role("button",name="Проверить готовность к производству").click()
    report=page.get_by_label("Production preflight report")
    expect(report).to_contain_text('"dispatchAllowed": false')
    preflight=json.loads(report.inner_text())
    assert preflight["assets"]
    assert all(not asset["runnerVerified"] for asset in preflight["assets"])
    assert preflight["blockers"]
    page.get_by_label("Preflight Drive folder ID").fill("different-folder")
    expect(report).to_have_count(0)
    print("PRODUCTION_PREFLIGHT_BROWSER_PASS")
    # Intercept all GitHub API calls; never dispatch a real cloud job in browser CI.
    requests=[]
    evidence_valid=[True]
    side_effect_executed=[False]
    def github_fixture(route):
        req=route.request
        headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"authorization, accept, content-type, x-github-api-version"}
        if req.method=="OPTIONS":
            route.fulfill(status=204,headers=headers)
            return
        assert req.headers.get("authorization")=="Bearer synthetic-preflight-token"
        if "/git/ref/heads/" in req.url:
            route.fulfill(status=200,headers=headers,json={"object":{"sha":preflight["rendererCandidate"]}})
        elif req.url.endswith("/dispatches"):
            body=req.post_data_json
            assert body["inputs"]["preflight_only"]=="true"
            assert body["inputs"]["strict_project_contract"]=="true"
            assert body["inputs"]["expected_renderer_sha"]==preflight["rendererCandidate"]
            assert "synthetic-preflight-token" not in body["inputs"]["manifest_payload"]
            requests.append(body)
            route.fulfill(status=204,headers=headers)
        elif "/runs/42/jobs?" in req.url:
            names=["Strict Project Dispatch Identity Guard","Preflight Asset Check","Download Source Clips (only needed files)","Strict Project Media Verification","Build and Run FFmpeg Pipeline","Upload Output Video, Shorts & Metadata to Google Drive","Generate Vertical Shorts & Release Card","Upload QC artifacts","Send Telegram Notification"]
            steps=[{"name":name,"status":"completed","conclusion":"success" if i<4 else "skipped"} for i,name in enumerate(names)]
            if not evidence_valid[0]:
                steps=[s for s in steps if s["name"]!="Strict Project Media Verification"]
            if side_effect_executed[0]:
                next(s for s in steps if s["name"]=="Send Telegram Notification")["conclusion"]="success"
            route.fulfill(status=200,headers=headers,json={"jobs":[{"run_id":42,"head_sha":preflight["rendererCandidate"],"name":"render_and_upload","status":"completed","conclusion":"success","steps":steps}]})
        elif "/runs?" in req.url:
            route.fulfill(status=200,headers=headers,json={"workflow_runs":[{"id":42,"display_title":"Strict preflight "+requests[0]["inputs"]["request_id"],"head_sha":preflight["rendererCandidate"],"head_branch":"fix/loop-timestamp-boundaries-v81","event":"workflow_dispatch","status":"completed","conclusion":"success"}]})
        else:
            route.abort()
    page.route("https://api.github.com/**",github_fixture)
    token=page.get_by_label("Preflight GitHub token")
    dispatch=page.get_by_role("button",name="Запустить только предварительную проверку")
    lookup=page.get_by_role("button",name="Проверить соответствующий запуск")
    expect(dispatch).to_be_disabled()
    token.fill("synthetic-preflight-token")
    dispatch.click()
    expect(page.get_by_text("Запрос принят; выполнение раннера ещё не подтверждено",exact=True)).to_be_visible()
    expect(token).to_have_value("")
    assert len(requests)==1
    expect(lookup).to_be_disabled()
    token.fill("synthetic-preflight-token")
    lookup.click()
    expect(page.get_by_text("Run 42: completed / success; strict runner evidence verified; production dispatch blocked",exact=True)).to_be_visible()
    expect(token).to_have_value("")
    evidence_valid[0]=False
    token.fill("synthetic-preflight-token")
    lookup.click()
    expect(page.get_by_text("Run 42: completed / success; strict runner evidence not verified",exact=True)).to_be_visible()
    evidence_valid[0]=True
    side_effect_executed[0]=True
    token.fill("synthetic-preflight-token")
    lookup.click()
    expect(page.get_by_text("Run 42: completed / success; strict runner evidence not verified",exact=True)).to_be_visible()
    expect(token).to_have_value("")
    print("STRICT_EVIDENCE_UI_BROWSER_PASS")
    print("EXTENDED_EVIDENCE_SIDE_EFFECT_BROWSER_PASS")
    expect(token).to_have_value("")
    token.fill("synthetic-preflight-token")
    page.get_by_label("Preflight Drive folder ID").fill("another-folder")
    expect(token).to_have_value("")
    expect(lookup).to_be_disabled()
    page.unroute("https://api.github.com/**",github_fixture)
    print("NATIVE_AUTH_PREFLIGHT_BROWSER_PASS")
    edit_project_settings()
    production.fill(original)
    open_studio(page, "Loop settings")

    page.get_by_label("Attach referenced file").set_input_files({"name":"scene.mp4","mimeType":"video/mp4","buffer":b"fixture media"})
    expect(page.get_by_text("Файл прикреплён и проверен",exact=True)).to_be_visible()
    switch_channel("histoviva")
    expect(studio_button(page, "Loop settings")).to_be_disabled()
    expect(page.get_by_label("Slot title 1")).to_have_count(0)
    switch_channel("the_whisker_trio")
    open_studio(page, "Loop settings")
    expect(page.get_by_label("integrated_lufs")).to_have_value("-14.5")
    expect(page.get_by_text("scene.mp4: Прикреплён локально",exact=True)).to_be_visible()
    switch_channel("histoviva")
    expect(studio_button(page, "Loop settings")).to_be_disabled()
    print("WORKSPACE_ADAPTIVE_NAVIGATION_PASS")
    # Seed a nonempty scene through the validated project editor, then edit via native UI.
    import json
    edit_project_settings()
    fixture=json.loads(production.input_value())
    fixture["narrative_scenes"]=[{"scene_id":"native-scene-1","scene_index":1,"file_name":"scene.mp4","text_overlay":"History","duration":8,"start_time":0,"transition":{"type":"fade","duration_sec":0.5},"brand_identity_visible":True,"cta_config":{"enabled":True,"style":"subscribe_bell","show_sec":[1,7],"click_sec":2,"bell_sec":4,"sfx_enabled":True,"sfx_volume":1}}]
    production.fill(json.dumps(fixture))
    open_studio(page, "Montage Combine")
    montage=page.get_by_role("group",name="Native Montage Combine")
    expect(montage).to_be_visible()
    timeline_tab=montage.locator('[data-v10-tabs="montage"]').get_by_role("button",name="Таймлайн",exact=True)
    motion_tab=montage.locator('[data-v10-tabs="montage"]').get_by_role("button",name="Nexus Motion",exact=True)
    motion_panel=montage.locator('[data-v10-panel="motion"]')
    expect(page.get_by_role("button",name="Облачные хранилища",exact=True)).to_have_count(0)
    expect(motion_panel).to_be_hidden()
    motion_tab.click()
    expect(motion_tab).to_have_attribute("aria-pressed","true")
    expect(motion_panel).to_be_visible()
    expect(montage.locator('[data-v10-panel]:visible')).to_have_count(1)
    scene_selector=motion_panel.get_by_label("HyperFrames scene")
    expect(scene_selector).to_be_visible()
    scene_selector.select_option("native-scene-1")
    timeline_tab.click()
    expect(motion_panel).to_be_hidden()
    motion_tab.click()
    expect(scene_selector).to_have_value("native-scene-1")
    montage.locator('[data-v10-tabs="montage"]').get_by_role("button",name="Все",exact=True).click()
    expect(motion_panel).to_be_visible()
    expect(motion_panel.locator("details")).to_have_count(1)
    timeline_tab.click()
    print("NEXUS_MOTION_NAVIGATION_PASS")
    expect(timeline_tab).to_have_attribute("aria-pressed","true")
    timeline_panel=montage.locator('[data-v10-panel="timeline"]')
    expect(timeline_panel).to_be_visible()
    timeline_panel.get_by_text("Настройки сцены V8.1 · Video / Audio / Branding / CTA",exact=True).click()
    expect(montage.get_by_label("CTA SFX volume")).to_have_value("1")
    montage.get_by_label("CTA SFX volume").fill("0.75")
    montage.get_by_label("Видимость бренда").select_option("hide")
    page.get_by_role("button",name="Сохранить проект").click()
    expect(montage).to_have_count(0)
    switch_channel("the_whisker_trio")
    switch_channel("histoviva")
    open_studio(page, "Montage Combine")
    expect(montage).to_be_visible()
    timeline_tab=montage.locator('[data-v10-tabs="montage"]').get_by_role("button",name="Таймлайн",exact=True)
    timeline_tab.click()
    expect(timeline_tab).to_have_attribute("aria-pressed","true")
    timeline_panel=montage.locator('[data-v10-panel="timeline"]')
    expect(timeline_panel).to_be_visible()
    timeline_panel.get_by_text("Настройки сцены V8.1 · Video / Audio / Branding / CTA",exact=True).click()
    expect(montage.get_by_label("CTA SFX volume")).to_have_value("0.75")
    expect(montage.get_by_label("Видимость бренда")).to_have_value("hide")
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('aether_workspace_draft')}finally{window.__auditEnabled=true}}")=="legacy-fixture"
    import base64
    open_library(page)
    # Generate a valid PNG using Chromium's own encoder rather than a hardcoded fixture.
    png=base64.b64decode(page.evaluate("""() => {const c=document.createElement('canvas');c.width=16;c.height=16;const ctx=c.getContext('2d');ctx.fillStyle='#d4a64e';ctx.fillRect(0,0,16,16);return c.toDataURL('image/png').split(',')[1];}"""))
    expect(page.get_by_label("Project image A",exact=True)).to_be_enabled()
    page.get_by_label("Project image A",exact=True).set_input_files({"name":"cover.png","mimeType":"image/png","buffer":png})
    expect(page.get_by_text("Изображение сохранено: A",exact=True)).to_be_visible()
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_be_visible()
    # Hold the actual decoder, attempt a competing upload in the same JS turn,
    # then reject the first operation and verify the lock is released.
    page.evaluate("""() => {
      window.__realDecode = window.createImageBitmap;
      window.createImageBitmap = (...args) => new Promise((resolve,reject) => {
        window.__rejectDecode = reject;
      });
      const upload = label => {
        const input=document.querySelector('input[aria-label="'+label+'"]');
        const dt=new DataTransfer();dt.items.add(new File(['bad'],'bad.png',{type:'image/png'}));
        input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
      };
      upload('Project image B');upload('Project image C');
    }""")
    expect(ws).to_be_disabled()
    expect(page.get_by_label("Project image C",exact=True)).to_be_disabled()
    page.evaluate("""() => {window.createImageBitmap=window.__realDecode;window.__rejectDecode(new Error('synthetic decode failure'));}""")
    expect(page.get_by_text("Изображение отклонено",exact=True)).to_be_visible()
    expect(ws).to_be_enabled()
    expect(page.get_by_alt_text("Сохранённое изображение B")).to_have_count(0)
    expect(page.get_by_alt_text("Сохранённое изображение C")).to_have_count(0)
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_be_visible()
    page.get_by_label("Project image B",exact=True).set_input_files({"name":"recovery.png","mimeType":"image/png","buffer":png})
    expect(page.get_by_text("Изображение сохранено: B",exact=True)).to_be_visible()
    print("ASSET_WRITE_FAILURE_RECOVERY_PASS")
    switch_channel("the_whisker_trio")
    open_studio(page, "VerbaFlow")
    expect(page.get_by_role("region",name="Persistent project images")).to_be_visible()
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_have_count(0)
    switch_channel("histoviva")
    open_studio(page, "Thumbnail Studio")
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_be_visible()
    expect(page.get_by_role("group",name="Native Thumbnail Studio")).to_be_visible()
    page.get_by_label("Native thumbnail background").set_input_files({"name":"native.png","mimeType":"image/png","buffer":png})
    expect(page.get_by_text("Изображение сохранено: A",exact=True)).to_be_visible()
    copy_trigger=page.get_by_role("button",name="📋 Скопировать настройки в...")
    expect(copy_trigger).to_have_attribute("aria-expanded","false")
    copy_trigger.press("Enter")
    expect(copy_trigger).to_have_attribute("aria-expanded","true")
    copy_target=page.get_by_role("button",name="Скопировать в Вариант C")
    expect(copy_target).to_be_visible()
    assert copy_target.evaluate("el => el.parentElement.id")==copy_trigger.get_attribute("aria-controls")
    copy_target.press("Escape")
    expect(copy_trigger).to_have_attribute("aria-expanded","false")
    expect(copy_trigger).to_be_focused()
    copy_trigger.press("Space")
    copy_target.press("Enter")
    expect(copy_trigger).to_have_attribute("aria-expanded","false")
    expect(copy_trigger).to_be_focused()
    print("NDQ_COVER_COPY_KEYBOARD_PASS", flush=True)
    expect(page.get_by_text("Изображение сохранено: C",exact=True)).to_be_visible()
    expect(page.get_by_alt_text("Сохранённое изображение C")).to_be_visible()
    print("NATIVE_THUMBNAIL_COPY_PASS")
    # CI322.3: the new header and slot cards reflect actual scoped image state.
    cover=page.get_by_role("group",name="Native Thumbnail Studio")
    expect(cover.locator("[data-cover-header]")).to_be_visible()
    expect(cover.get_by_role("heading",name="Nexus Cover",exact=True)).to_be_visible()
    expect(cover.locator("[data-cover-image-count]")).to_have_text("Фоны: 3/3")
    cards=cover.locator("[data-cover-slot]")
    expect(cards).to_have_count(3)
    for slot in ("A","B","C"):
        card=cover.locator('[data-cover-slot="'+slot+'"]')
        expect(card).to_have_attribute("data-cover-source","own")
        card.press("Space")
        expect(card).to_be_focused()
        expect(card).to_have_attribute("aria-pressed","true")
        expect(cover.locator("[data-cover-active]")).to_have_text("Вариант "+slot)
        expect(cover.locator('[data-cover-slot][aria-pressed="true"]')).to_have_count(1)
    print("CI322_COVER_HEADER_BROWSER_PASS")
    def open_cover_all_tools():
        all_tools=cover.locator('[data-v10-tabs="cover"]').get_by_role("button",name="Все",exact=True)
        all_tools.click()
        expect(all_tools).to_have_attribute("aria-pressed","true")
        expect(cover.locator("[data-cover-export-panel]")).to_be_visible()
        expect(cover.locator("[data-cover-local-tools]")).to_be_visible()
        expect(cover.locator("[data-cover-gallery]")).to_be_visible()
    open_cover_all_tools()
    # Preview mode, real canvas and export controls survive responsive layout changes.
    preview=cover.locator("[data-cover-preview-panel]")
    export_panel=cover.locator("[data-cover-export-panel]")
    canvas=preview.locator("[data-cover-main-canvas]")
    toggle=cover.locator("[data-cover-compare-toggle]")
    expect(canvas).to_be_visible()
    expect(canvas).to_have_attribute("width","1280")
    expect(canvas).to_have_attribute("height","720")
    expect(export_panel.locator("[data-cover-export-state]")).to_have_text("Готово")
    for label in ("4K JPEG (3840×2160)","4K PNG (3840×2160)","720p JPEG (1280×720)","720p PNG (1280×720)"):
        expect(export_panel.get_by_role("button",name=label,exact=True)).to_be_enabled()
    viewport=page.viewport_size
    try:
        for width in (320,390,768,1280):
            page.set_viewport_size({"width":width,"height":900})
            for selector in ("[data-cover-header]","[data-cover-preview-panel]","[data-cover-export-panel]","[data-cover-main-canvas]"):
                element=cover.locator(selector)
                expect(element).to_be_visible()
                assert element.evaluate("""el=>{const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1;}"""), (width,selector)
            toggle.click()
            expect(toggle).to_have_attribute("aria-pressed","true")
            expect(preview.locator("[data-cover-canvas-mode]")).to_have_text("Сравнение A/B/C")
            expect(canvas).to_have_count(0)
            for mode,count in (("desktop",3),("mobile",3),("both",6)):
                preview.locator('[data-cover-feed-mode="'+mode+'"]').click()
                expect(preview.locator("[data-cover-feed-card]")).to_have_count(count)
                for card in preview.locator("[data-cover-feed-card]").all():
                    assert card.evaluate("""el=>{const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1;}"""), (width,mode)
            preview.locator('[data-cover-feed-card="desktop-B"]').click()
            expect(cover.locator('[data-cover-slot="B"]')).to_have_attribute("aria-pressed","true")
            toggle.click()
            expect(canvas).to_be_visible()
            expect(preview.locator("[data-cover-canvas-mode]")).to_have_text("Вариант B")
            cover.locator('[data-cover-slot="C"]').click()
    finally:
        if viewport: page.set_viewport_size(viewport)
    print("CI322_COVER_RESPONSIVE_PREVIEW_PASS")


    # Hold the first IndexedDB asset read during a native refresh, then fail it.
    old_urls=page.evaluate("""() => Object.fromEntries(['A','B','C'].map(s=>[s,document.querySelector('img[alt="Сохранённое изображение '+s+'"]').src]))""")
    page.evaluate("""() => {
        const original=IDBObjectStore.prototype.get;
        window.ci322ReadHeld=false;
        window.ci322RestoreRead=()=>{IDBObjectStore.prototype.get=original;};
        IDBObjectStore.prototype.get=function(key){
            const request=original.call(this,key);
            if(this.name==='project_assets' && this.transaction.mode==='readonly' && !window.ci322ReadHeld){
                window.ci322ReadHeld=true;
                this.transaction.abort();
            }
            return request;
        };
    }""")
    try:
        page.get_by_label("Native thumbnail background").set_input_files({"name":"refresh-failure.png","mimeType":"image/png","buffer":png})
        expect(page.get_by_text("Не удалось восстановить изображения",exact=True)).to_be_visible()
        assert page.evaluate("""async urls=>{for(const url of Object.values(urls)){try{if(!(await fetch(url)).ok)return false;}catch{return false;}}return true;}""",old_urls)
        for slot,url in old_urls.items():
            expect(page.get_by_alt_text("Сохранённое изображение "+slot)).to_have_attribute("src",url)
    finally:
        page.evaluate("window.ci322RestoreRead()")
    page.get_by_label("Native thumbnail background").set_input_files({"name":"refresh-recovery.png","mimeType":"image/png","buffer":png})
    page.wait_for_function("""urls=>Object.entries(urls).every(([slot,url])=>document.querySelector('img[alt="Сохранённое изображение '+slot+'"]')?.src!==url)""",arg=old_urls)
    assert page.evaluate("""async urls=>{for(const url of Object.values(urls)){try{await fetch(url);return false;}catch{}}return true;}""",old_urls)
    print("CI322_COVER_BLOB_LIFECYCLE_PASS")

    cover.locator('[data-cover-slot="C"]').click()
    expect(page.get_by_role("button",name="Remove native thumbnail C")).to_be_visible()
    # Force only programmatically created images to fail decoding; stored DOM previews remain intact.
    page.evaluate("""() => {
        window.ci322OriginalImage = window.Image;
        const Original = window.Image;
        const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
        window.Image = function(...args) {
            const image = new Original(...args);
            Object.defineProperty(image, 'src', {
                get() { return descriptor.get.call(image); },
                set(value) { descriptor.set.call(image, String(value).startsWith('blob:') ? 'data:image/png;base64,AAAA' : value); }
            });
            return image;
        };
    }""")
    try:
        page.get_by_label("Native thumbnail background").set_input_files({"name":"decode-failure.png","mimeType":"image/png","buffer":png})
        expect(page.get_by_text("Изображение сохранено: C",exact=True)).to_be_visible()
        expect(page.get_by_role("button",name="Remove native thumbnail C")).to_have_count(0)
        expect(page.get_by_alt_text("Сохранённое изображение C")).to_be_visible()
    finally:
        page.evaluate("() => {window.Image = window.ci322OriginalImage; delete window.ci322OriginalImage;}")
    page.get_by_label("Native thumbnail background").set_input_files({"name":"decode-recovery.png","mimeType":"image/png","buffer":png})
    expect(page.get_by_role("button",name="Remove native thumbnail C")).to_be_visible()
    print("CI322_COVER_DECODE_INVALIDATION_PASS")
    page.get_by_role("button",name="Remove native thumbnail C").click()
    expect(page.get_by_text("Изображение удалено: C",exact=True)).to_be_visible()
    expect(page.get_by_alt_text("Сохранённое изображение C")).to_have_count(0)
    expect(page.get_by_role("button",name="Remove native thumbnail C")).to_have_count(0)
    expect(page.get_by_alt_text("Сохранённое изображение A")).to_be_visible()
    expect(page.get_by_alt_text("Сохранённое изображение B")).to_be_visible()
    print("NATIVE_THUMBNAIL_REMOVAL_PASS")
    expect(cover.locator('[data-cover-slot="C"]')).to_have_attribute("data-cover-source","shared")
    expect(cover.locator("[data-cover-image-count]")).to_have_text("Фоны: 2/3")
    print("CI322_COVER_SLOT_CARDS_BROWSER_PASS")

    source_dimensions=page.get_by_alt_text("Сохранённое изображение A").evaluate("(img) => [img.naturalWidth,img.naturalHeight]")
    page.get_by_role("button",name="1920×1080 Full HD",exact=False).click()
    expect(page.get_by_text("Изображение сохранено: C",exact=True)).to_be_visible()
    page.wait_for_function("() => {const i=document.querySelector('img[alt=\"Сохранённое изображение C\"]');return i?.naturalWidth===1920 && i?.naturalHeight===1080}")
    assert page.get_by_alt_text("Сохранённое изображение A").evaluate("(img) => [img.naturalWidth,img.naturalHeight]")==source_dimensions
    print("NATIVE_THUMBNAIL_RESAMPLE_ISOLATION_PASS")
    from pathlib import Path
    for label,ext,width,height in [
        ("4K JPEG (3840×2160)","jpg",3840,2160),
        ("4K PNG (3840×2160)","png",3840,2160),
        ("720p JPEG (1280×720)","jpg",1280,720),
        ("720p PNG (1280×720)","png",1280,720),
    ]:
        with page.expect_download(timeout=60000) as exported:
            page.get_by_role("button",name=label,exact=True).click()
        download=exported.value
        assert download.failure() is None
        assert download.suggested_filename==f"thumbnail_{'4k' if width==3840 else '720p'}_{width}x{height}_C.{ext}"
        data=Path(download.path()).read_bytes()
        assert data.startswith(bytes.fromhex("89504e470d0a1a0a" if ext=="png" else "ffd8ff")), data[:8].hex()
        import base64
        mime="image/png" if ext=="png" else "image/jpeg"
        dimensions=page.evaluate("""async ({data,mime}) => {const img=new Image();img.src='data:'+mime+';base64,'+data;await img.decode();return [img.naturalWidth,img.naturalHeight]}""",{"data":base64.b64encode(data).decode(),"mime":mime})
        assert dimensions==[width,height],dimensions
        if width==1280 and ext=="jpg": assert len(data)<2_000_000,len(data)
        print("NATIVE_THUMBNAIL_EXPORT_PASS",ext,width,height,len(data))
    print("NATIVE_THUMBNAIL_EXPORT_ALL_FORMATS_PASS")
    # Force the JPEG encoder to return an oversized result even at minimum quality.
    page.evaluate("""() => {
        window.ci322OriginalToBlob=HTMLCanvasElement.prototype.toBlob;
        window.ci322OversizeCalls=0;
        window.ci322DownloadClicks=0;
        window.ci322OriginalAnchorClick=HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click=function(){if(this.download){window.ci322DownloadClicks++;return;}return window.ci322OriginalAnchorClick.call(this);};
        HTMLCanvasElement.prototype.toBlob=function(cb,type,quality){
            if(type==='image/jpeg'){window.ci322OversizeCalls++;queueMicrotask(()=>cb(new Blob([new Uint8Array(2000001)],{type:'image/jpeg'})));return;}
            return window.ci322OriginalToBlob.call(this,cb,type,quality);
        };
    }""")
    try:
        jpeg=page.get_by_role("button",name="720p JPEG (1280×720)",exact=True)
        jpeg.click()
        page.wait_for_function("window.ci322OversizeCalls===10")
        expect(jpeg).to_be_enabled()
        assert page.evaluate("window.ci322DownloadClicks")==0
    finally:
        page.evaluate("""() => {HTMLCanvasElement.prototype.toBlob=window.ci322OriginalToBlob;HTMLAnchorElement.prototype.click=window.ci322OriginalAnchorClick;}""")
    # 2,000,001 bytes exceeds the decimal 2 MB contract, even though it is below 2 MiB.
    print("CI322_COVER_EXPORT_LIMIT_PASS")

    page.get_by_role("button",name="Attach active thumbnail to project release").click()
    expect(page.get_by_text("Обложка проекта сохранена",exact=True)).to_be_visible()
    release=page.get_by_alt_text("Сохранённая обложка проекта")
    expect(release).to_be_visible()
    page.wait_for_function("() => {const i=document.querySelector('img[alt=\"Сохранённая обложка проекта\"]');return i?.naturalWidth===3840 && i?.naturalHeight===2160}")
    print("PROJECT_RELEASE_ATTACHMENT_PASS")
    # Hold a real PNG encoder callback, close Cover, reopen it, then deliver the old result.
    page.evaluate("""() => {
        const encode=HTMLCanvasElement.prototype.toBlob;
        const click=HTMLAnchorElement.prototype.click;
        window.ci322PendingExports=[];
        window.ci322DetachedDownloads=0;
        HTMLCanvasElement.prototype.toBlob=function(cb,...args){
            return encode.call(this,blob=>window.ci322PendingExports.push(()=>cb(blob)),...args);
        };
        HTMLAnchorElement.prototype.click=function(){
            if(this.download){window.ci322DetachedDownloads++;return;}
            return click.call(this);
        };
        window.ci322RestoreExport=()=>{
            HTMLCanvasElement.prototype.toBlob=encode;
            HTMLAnchorElement.prototype.click=click;
        };
    }""")
    try:
        page.get_by_role("button",name="4K PNG (3840×2160)",exact=True).click()
        page.wait_for_function("window.ci322PendingExports.length===1")
        expect(cover.locator("[data-cover-export-state]")).to_have_text("Экспорт…")
        expect(cover.get_by_role("button",name="720p JPEG (1280×720)",exact=True)).to_be_disabled()
        # Opening the library alongside the studio does not unmount it.
        edit_project_settings()
        expect(page.get_by_role("group",name="Native Thumbnail Studio")).to_have_count(0)
        open_studio(page, "Thumbnail Studio")
        expect(page.get_by_role("group",name="Native Thumbnail Studio")).to_be_visible()
        open_cover_all_tools()
        page.evaluate("""async () => {
            window.ci322PendingExports.shift()();
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        }""")
        assert page.evaluate("window.ci322DetachedDownloads")==0
    finally:
        page.evaluate("window.ci322RestoreExport()")
    cover.locator('[data-cover-slot="C"]').click()
    expect(page.get_by_role("button",name="Remove native thumbnail C")).to_be_visible()
    with page.expect_download(timeout=60000) as fresh_export:
        page.get_by_role("button",name="4K PNG (3840×2160)",exact=True).click()
    assert fresh_export.value.failure() is None
    assert fresh_export.value.suggested_filename=="thumbnail_4k_3840x2160_C.png"
    print("CI322_COVER_EXPORT_UNMOUNT_PASS")
    expect(cover.locator("[data-cover-export-state]")).to_have_text("Готово")
    print("CI322_COVER_EXPORT_PANEL_PASS")
    # Local sources and gallery apply to the selected project slot only.
    sources=cover.locator("[data-cover-local-tools]")
    gallery=cover.locator("[data-cover-gallery]")
    expect(sources.get_by_role("heading",name="Источники обложки")).to_be_visible()
    expect(sources.get_by_role("button",name="Локальные фоны",exact=True)).to_be_enabled()
    expect(cover.get_by_placeholder("Bearer API Token")).to_have_count(0)
    expect(gallery.get_by_role("button",name="Flux.1 AI Horde (2×2)",exact=True)).to_have_count(0)
    expect(gallery.locator("[data-cover-scene]")).to_have_count(4)
    with page.expect_file_chooser() as chooser:
        sources.get_by_role("button",name="Кадр из видео / арта").click()
    chooser.value.set_files({"name":"cover-source.png","mimeType":"image/png","buffer":png})
    expect(page.get_by_text("Изображение сохранено: C",exact=True)).to_be_visible()
    expect(gallery.locator("[data-cover-gallery-count]")).to_have_text("Кадры: 4")
    expect(gallery.locator("[data-cover-gallery-target]")).to_have_text("Вариант C")
    expect(gallery.get_by_text("Оригинальный кадр 16:9",exact=True).first).to_be_visible()
    def stored_bytes(slot):
        image=page.get_by_alt_text("Сохранённое изображение "+slot,exact=True)
        expect(image).to_be_visible()
        # Wait for the committed image and read that exact URL. A replacement during
        # the read is retried; an unreadable stable URL must still fail the test.
        snapshot=page.wait_for_function("""slot=>{const el=document.querySelector('img[alt="Сохранённое изображение '+slot+'"]');return el?.complete&&el.naturalWidth>0?el.src:false}""",arg=slot).json_value()
        return image.evaluate("""async (el,first)=>{let url=first;for(let i=0;i<5;i++){try{const response=await fetch(url);if(!response.ok)throw Error('Image fetch failed');const bytes=Array.from(new Uint8Array(await response.arrayBuffer()));if(el.src===url)return bytes;}catch(error){if(el.src===url)throw error;}url=el.src;}throw Error('Image URL did not stabilize');}""",snapshot)
    before_a=stored_bytes("A")
    before_b=stored_bytes("B")
    before_c=stored_bytes("C")
    gallery.locator('[data-cover-apply-scene="1"]').click()
    page.wait_for_function("""async before=>{const el=document.querySelector('img[alt="Сохранённое изображение C"]');if(!el)return false;try{const bytes=new Uint8Array(await (await fetch(el.src)).arrayBuffer());return bytes.length!==before.length||bytes.some((v,i)=>v!==before[i]);}catch{return false;}}""",arg=before_c)
    assert stored_bytes("A")==before_a and stored_bytes("B")==before_b
    print("CI322_COVER_LOCAL_SOURCES_PASS")
    sources.get_by_role("button",name="Локальные фоны",exact=True).click()
    expect(gallery.locator("[data-cover-scene]")).to_have_count(4)
    expect(page.get_by_text("Изображение сохранено: C",exact=True)).to_be_visible()
    page.wait_for_function("""async () => {const el=document.querySelector('img[alt="Сохранённое изображение C"]');const scene=document.querySelector('[data-cover-scene="0"] img');if(!el||!scene||!el.complete||el.naturalWidth!==3840||el.naturalHeight!==2160)return false;try{const a=new Uint8Array(await(await fetch(el.src)).arrayBuffer());const b=new Uint8Array(await(await fetch(scene.src)).arrayBuffer());return a.length===b.length&&a.every((v,i)=>v===b[i])}catch{return false}}""")
    expect(gallery.locator('[data-cover-apply-scene="2"]')).to_be_enabled()
    assert stored_bytes("A")==before_a and stored_bytes("B")==before_b
    print("CI322_COVER_LOCAL_GALLERY_PASS")
    # Give every slot distinct title, color, layout and badge settings.
    cover_profiles={
        "A":("ARCHIVE A","FIRST ERA","#f1f2f3","#aabbcc","Левый верхний угол","25","24","100","104","HISTORY A","Слева","HISTORY"),
        "B":("ARCHIVE B","SECOND ERA","#123456","#fedcba","Левый нижний угол","25","76","112","116","HISTORY B","Справа","DOCUMENTARY"),
        "C":("ARCHIVE C","THIRD ERA","#654321","#abcdef","Правый нижний угол","75","76","124","128","HISTORY C","Слева","TRUE STORY"),
    }
    def check_cover_profile(slot, profile, edit=False):
        top,bottom,top_color,bottom_color,corner,x,y,scale1,scale2,custom,position,preset=profile
        cover.locator('[data-cover-slot="'+slot+'"]').click()
        typography=cover.locator("[data-cover-typography]")
        badges=cover.locator("[data-cover-badges]")
        expect(typography.locator("[data-cover-typography-slot]")).to_have_text("Вариант "+slot)
        for label,value in (("Верхняя строка заголовка",top),("Нижняя строка заголовка",bottom),("Цвет Строки 1",top_color),("Цвет Строки 2",bottom_color),("Размер строки 1",scale1),("Размер строки 2",scale2)):
            control=typography.get_by_label(label,exact=True)
            if edit: control.fill(value)
            expect(control).to_have_value(value)
        corner_button=typography.get_by_role("button",name=corner,exact=True)
        if edit: corner_button.click()
        expect(corner_button).to_have_attribute("aria-pressed","true")
        expect(typography.get_by_label("Позиция X",exact=True)).to_have_value(x)
        expect(typography.get_by_label("Позиция Y",exact=True)).to_have_value(y)
        master=badges.get_by_role("button",name="Показать бейджи",exact=True)
        if edit and master.get_attribute("aria-pressed")=="false": master.click()
        expect(master).to_have_attribute("aria-pressed","true")
        search=badges.get_by_label("Поиск бейджей",exact=True)
        search.fill("")
        if edit: badges.get_by_role("button",name="Выключить все",exact=True).click()
        search.fill(preset)
        preset_card=badges.get_by_role("group",name="Позиция бейджа "+preset,exact=True).locator("..")
        toggle=preset_card.locator("button[aria-pressed]").first
        if edit: toggle.click()
        expect(toggle).to_have_attribute("aria-pressed","true")
        expect(badges.get_by_text("Включено: 1 / 20",exact=True)).to_be_visible()
        custom_input=badges.get_by_label("Текст собственного бейджа",exact=True)
        if edit: custom_input.fill(custom)
        expect(custom_input).to_have_value(custom)
        pos=badges.get_by_role("group",name="Позиция кастомного бейджа").get_by_role("button",name=position,exact=True)
        if edit: pos.click()
        expect(pos).to_have_attribute("aria-pressed","true")
        search.fill("CI322_NO_SUCH_BADGE")
        expect(badges.get_by_text("Нет бейджей, подходящих под",exact=False)).to_be_visible()
        search.fill("")
    for slot,profile in cover_profiles.items():
        check_cover_profile(slot,profile,edit=True)
    for slot,profile in cover_profiles.items():
        check_cover_profile(slot,profile)
    badge_fills={"A":("#f59e0b","#0a0e18","100"),"B":("#991b1b","#ffffff","75"),"C":("#1d4ed8","#ffffff","40")}
    def check_badge_fill(slot, edit=False):
        cover.locator('[data-cover-slot="'+slot+'"]').click()
        fill=cover.locator("[data-cover-badge-fill]")
        for name,value in zip(("Цвет заливки бейджей","Цвет текста бейджей","Непрозрачность заливки бейджей"),badge_fills[slot]):
            control=fill.get_by_label(name,exact=True)
            if edit: control.fill(value)
            expect(control).to_have_value(value)
    for slot in badge_fills: check_badge_fill(slot,True)
    for slot in badge_fills: check_badge_fill(slot)
    print("CI322_COVER_BADGE_FILL_ISOLATION_PASS")
    individual_profiles={
        "A":{"history":("#aa1100","#ffffff","#22ff00","100","4"),"custom":("#222222","#ffcc00","#ff0000","30","0")},
        "B":{"history":("#1133aa","#eeeeee","#00ffff","65","3"),"custom":("#551122","#ffffff","#ff55aa","85","2")},
        "C":{"history":("#008855","#ffffff","#aa00ff","40","6"),"custom":("#552288","#ffffff","#ffffff","90","1")}
    }
    individual_labels=("Индивидуальный цвет: Фон","Индивидуальный цвет: Текст","Индивидуальный цвет: Рамка","Индивидуальная непрозрачность","Индивидуальная толщина рамки")
    def check_individual_badges(slot,edit=False):
        cover.locator('[data-cover-slot="'+slot+'"]').click()
        editor=cover.locator("[data-cover-individual-badge]")
        chooser=editor.get_by_label("Бейдж для оформления")
        for badge,values in individual_profiles[slot].items():
            chooser.select_option(badge)
            for label,value in zip(individual_labels,values):
                control=editor.get_by_label(label,exact=True)
                if edit: control.fill(value)
                expect(control).to_have_value(value)
        chooser.select_option("documentary")
        for label,value in zip(individual_labels,(badge_fills[slot][0],badge_fills[slot][1],"#f59e0b",badge_fills[slot][2],"2")):
            expect(editor.get_by_label(label,exact=True)).to_have_value(value)
        if edit:
            editor.get_by_label(individual_labels[0],exact=True).fill("#abcdef")
            editor.get_by_role("button",name="Вернуть общий стиль").click()
            expect(editor.get_by_label(individual_labels[0],exact=True)).to_have_value(badge_fills[slot][0])
    for slot in individual_profiles: check_individual_badges(slot,True)
    for slot in individual_profiles: check_individual_badges(slot)
    print("CI322_COVER_INDIVIDUAL_BADGE_ISOLATION_PASS")
    # Shared paint must also override existing per-badge styles in this slot.
    check_badge_fill("A")
    shared=cover.locator("[data-cover-badge-fill]")
    editor=cover.locator("[data-cover-individual-badge]")
    picker=editor.get_by_label("Бейдж для оформления")
    picker.select_option("history")
    editor.get_by_label("Градиент бейджа",exact=True).check()
    shared.get_by_role("button",name="Синяя",exact=True).click()
    for badge in ("history","custom","documentary"):
        picker.select_option(badge)
        expect(editor.get_by_label(individual_labels[0],exact=True)).to_have_value("#1d4ed8")
        expect(editor.get_by_label(individual_labels[1],exact=True)).to_have_value("#ffffff")
        expect(editor.get_by_label(individual_labels[3],exact=True)).to_have_value("100")
        expect(editor.get_by_label("Градиент бейджа",exact=True)).not_to_be_checked()
        if badge in individual_profiles["A"]:
            expect(editor.get_by_label(individual_labels[2],exact=True)).to_have_value(individual_profiles["A"][badge][2])
    for other in ("B","C"):
        check_badge_fill(other)
        check_individual_badges(other)
    check_badge_fill("A",True)
    check_individual_badges("A",True)
    print("COVER_SHARED_BADGE_FILL_PASS")
    badge_panel=cover.locator("[data-cover-badges]")
    badge_panel.get_by_label("Поиск бейджей",exact=True).fill("")
    editor=badge_panel.locator("[data-cover-individual-badge]")
    picker=editor.get_by_label("Бейдж для оформления")
    controls=editor.locator("[data-cover-badge-icon-editor]")
    library=controls.locator("button[aria-label^='Выбрать иконку ']")
    expect(library).to_have_count(60)
    ids=library.locator("svg").evaluate_all("els=>els.map(e=>e.getAttribute('data-cover-badge-icon'))")
    paths=library.locator("svg path").evaluate_all("els=>els.map(e=>e.getAttribute('d'))")
    assert len(set(ids))==60 and len(set(paths))==60 and all(paths),ids
    picker.select_option("archive")
    selector=controls.get_by_label("Иконка бейджа",exact=True)
    for icon_id,path in zip(ids,paths):
        selector.select_option(icon_id)
        preview=editor.locator("[data-cover-individual-preview]")
        expect(preview.locator("svg")).to_have_attribute("data-cover-badge-icon",icon_id)
        expect(preview.locator("svg path")).to_have_attribute("d",path)
    selector.select_option("archive")
    print("CI322_COVER_BADGE_ICONS_PASS")
    icon_profiles={
        "A":{"history":("archive","#ff3300","125"),"custom":("none","#ffffff","100")},
        "B":{"history":("fireplace","#00ffcc","75"),"custom":("history","#eeffaa","150")},
        "C":{"history":("none","#ffffff","100"),"custom":("deep_sleep","#aa55ff","50")}
    }
    def check_badge_icon_profile(slot,edit=False):
        cover.locator('[data-cover-slot="'+slot+'"]').click()
        editor=cover.locator("[data-cover-individual-badge]")
        picker=editor.get_by_label("Бейдж для оформления")
        controls=editor.locator("[data-cover-badge-icon-editor]")
        for badge,(icon_id,color,scale) in icon_profiles[slot].items():
            picker.select_option(badge)
            selector=controls.get_by_label("Иконка бейджа",exact=True)
            inherit=controls.get_by_label("Цвет иконки как текст",exact=True)
            color_input=controls.get_by_label("Цвет иконки",exact=True)
            size_input=controls.get_by_label("Размер иконки",exact=True)
            if edit:
                selector.select_option(icon_id if icon_id!="none" else "custom")
                inherit.uncheck()
                color_input.fill(color)
                size_input.fill(scale)
                selector.select_option(icon_id)
            expect(selector).to_have_value(icon_id)
            expect(inherit).not_to_be_checked()
            expect(color_input).to_have_value(color)
            expect(size_input).to_have_value(scale)
            preview=editor.locator("[data-cover-individual-preview]")
            if icon_id=="none":
                expect(preview.locator("svg")).to_have_count(0)
                expect(color_input).to_be_disabled()
                expect(size_input).to_be_disabled()
            else:
                expect(preview.locator("svg")).to_have_attribute("data-cover-badge-icon",icon_id)
                expect(preview.locator("svg")).to_have_attribute("stroke",color)
                assert abs(float(preview.locator("svg").get_attribute("width"))-14*int(scale)/100)<0.01
        picker.select_option("documentary")
        expect(controls.get_by_label("Иконка бейджа",exact=True)).to_have_value("documentary")
        expect(controls.get_by_label("Цвет иконки как текст",exact=True)).to_be_checked()
        expect(controls.get_by_label("Размер иконки",exact=True)).to_have_value("100")
    for slot in icon_profiles: check_badge_icon_profile(slot,True)
    for slot in icon_profiles: check_badge_icon_profile(slot)
    print("CI322_COVER_ICON_CUSTOMIZATION_PASS")
    pro_profiles={"A":("FORBIDDEN HISTORY","serif","125","18","#f5db91","right","crown"),"B":("SECRET ARCHIVE","mono","95","0","#001122","left","fingerprint"),"C":("ANCIENT WORLD","sans","110","12","#44aaff","right","atom")}
    pro_extra_ids={}
    def check_badge_pro(slot,edit=False):
        cover.locator('[data-cover-slot="'+slot+'"]').click()
        editor=cover.locator("[data-cover-individual-badge]")
        picker=editor.get_by_label("Бейдж для оформления")
        controls=editor.locator("[data-cover-badge-pro]")
        icon_controls=editor.locator("[data-cover-badge-icon-editor]")
        assert icon_controls.locator("button[aria-label^='Выбрать иконку ']").count()==60
        picker.select_option("archive")
        label,font,scale,radius,end,side,icon=pro_profiles[slot]
        if edit:
            controls.get_by_role("button",name="Cinematic Gold",exact=True).click()
            expect(controls.get_by_label("Градиент бейджа")).to_be_checked()
            for name,value in (("Надпись бейджа",label),("Размер текста бейджа",scale),("Скругление бейджа",radius),("Второй цвет градиента",end)):
                controls.get_by_label(name,exact=True).fill(value)
            controls.get_by_label("Шрифт бейджа").select_option(font)
            controls.get_by_label("Положение иконки").select_option(side)
            icon_controls.get_by_label("Иконка бейджа",exact=True).select_option(icon)
        for name,value in (("Надпись бейджа",label),("Размер текста бейджа",scale),("Скругление бейджа",radius),("Второй цвет градиента",end),("Шрифт бейджа",font),("Положение иконки",side)):
            expect(controls.get_by_label(name,exact=True)).to_have_value(value)
        expect(controls.get_by_label("Градиент бейджа")).to_be_checked()
        expect(editor.locator("[data-cover-individual-preview]")).to_contain_text(label)
        expect(icon_controls.get_by_label("Иконка бейджа",exact=True)).to_have_value(icon)
        extras=editor.locator("[data-cover-extra-badges]")
        if edit:
            expect(extras.locator("[data-cover-extra-badge]")).to_have_count(0)
            extras.get_by_role("button",name="Добавить бейдж",exact=False).click()
            pro_extra_ids[slot]=picker.input_value()
            assert pro_extra_ids[slot].startswith("extra_")
            controls.get_by_label("Надпись бейджа").fill("EXTRA "+slot)
            extras.get_by_label("Позиция дополнительного бейджа").select_option("right")
        expect(extras.locator("[data-cover-extra-badge]")).to_have_count(1)
        picker.select_option(pro_extra_ids[slot])
        expect(controls.get_by_label("Надпись бейджа")).to_have_value("EXTRA "+slot)
        expect(extras.get_by_label("Позиция дополнительного бейджа")).to_have_value("right")
    for slot in pro_profiles: check_badge_pro(slot,True)
    assert len(set(pro_extra_ids.values()))==3
    for slot in pro_profiles: check_badge_pro(slot)
    print("CI322_COVER_BADGE_PRO_ISOLATION_PASS")




    print("CI322_COVER_TYPOGRAPHY_ISOLATION_PASS")

    # Encode real, distinguishable video frames using the pinned FFmpeg on the runner.
    import subprocess
    import tempfile
    import hashlib
    tools=cover.locator("[data-cover-advanced-tools]")
    video_toggle=tools.locator('[data-cover-tool="video"]')
    prompt_toggle=tools.locator('[data-cover-tool="prompt"]')
    video_toggle.click()
    expect(video_toggle).to_have_attribute("aria-expanded","true")
    extractor=tools.locator("#cover-video-extractor")
    with tempfile.TemporaryDirectory() as temp:
        fixture=temp+"/cover-frames.webm"
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","lavfi","-i","color=c=red:s=320x240:r=10:d=1","-f","lavfi","-i","color=c=blue:s=320x240:r=10:d=1","-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0","-c:v","libvpx","-pix_fmt","yuv420p",fixture],check=True,timeout=60)
        extractor.get_by_label("Видео для стоп-кадра").set_input_files(fixture)
        video=extractor.locator("video")
        expect(extractor.locator('[data-cover-capture="C"]')).to_be_enabled(timeout=15000)
        assert video.evaluate("v=>v.videoWidth===320&&v.videoHeight===240&&v.duration>=1.9")
        def cover_asset_digest(slot):
            return page.get_by_alt_text("Сохранённое изображение "+slot).evaluate("""async el=>{const b=await(await fetch(el.src)).arrayBuffer();return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(x=>x.toString(16).padStart(2,'0')).join('')}""")
        untouched={s:cover_asset_digest(s) for s in ("A","B")}
        def capture_and_check(time,channel):
            extractor.get_by_label("Таймкод стоп-кадра",exact=True).fill(str(time))
            page.wait_for_function("""t=>{const v=document.querySelector('#cover-video-extractor video');return v&&!v.seeking&&v.readyState>=2&&Math.abs(v.currentTime-t)<0.05}""",arg=time)
            # Decode the source frame first, then await the actual matching stored frame,
            # not merely a changed URL/digest (a prior asynchronous refresh may still be pending).
            source_pixel=video.evaluate("""v=>{const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(v,0,0,1,1);return Array.from(x.getImageData(0,0,1,1).data)}""")
            assert source_pixel[channel]>180 and source_pixel[2-channel]<60,source_pixel
            previous=cover_asset_digest("C")
            extractor.locator('[data-cover-capture="C"]').click()
            page.wait_for_function("""({old,channel})=>{const el=document.querySelector('img[alt="Сохранённое изображение C"]');if(!el||!el.complete||el.naturalWidth!==3840||el.naturalHeight!==2160)return false;const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(el,0,0,1,1);const p=x.getImageData(0,0,1,1).data;return p[channel]>180&&p[2-channel]<60}""",arg={"old":previous,"channel":channel})
            assert cover_asset_digest("C")!=previous
            assert {s:cover_asset_digest(s) for s in ("A","B")}==untouched
        capture_and_check(0.4,0)
        capture_and_check(1.4,2)
        with page.expect_download(timeout=60000) as keyframe:
            extractor.locator('[data-cover-capture="download"]').click()
        assert keyframe.value.failure() is None
        assert keyframe.value.suggested_filename.startswith("keyframe_4k_3840x2160_")
    print("CI322_COVER_VIDEO_KEYFRAME_PASS")
    prompt_toggle.click()
    expect(prompt_toggle).to_have_attribute("aria-expanded","true")
    lab=tools.locator("#cover-prompt-lab")
    preset=lab.get_by_role("button",name="Anomalous Signal",exact=False)
    preset.click()
    expect(preset).to_have_attribute("aria-pressed","true")
    lab.get_by_label("Визуальный промпт").fill("CI322 LOCAL STYLE")
    expect(lab.get_by_label("Визуальный промпт")).to_have_value("CI322 LOCAL STYLE")
    previous=cover_asset_digest("C")
    lab.get_by_role("button",name="Создать 4 локальных фона",exact=True).click()
    page.wait_for_function("""async old=>{const el=document.querySelector('img[alt="Сохранённое изображение C"]');if(!el||el.naturalWidth!==3840||el.naturalHeight!==2160)return false;try{const b=await(await fetch(el.src)).arrayBuffer();return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(x=>x.toString(16).padStart(2,'0')).join('')!==old}catch{return false}}""",arg=previous)
    expect(gallery.locator("[data-cover-scene]")).to_have_count(4)
    assert {s:cover_asset_digest(s) for s in ("A","B")}==untouched
    viewport=page.viewport_size
    try:
        for width in (320,390,768,1280):
            page.set_viewport_size({"width":width,"height":900})
            for panel in (tools,extractor,lab):
                expect(panel).to_be_visible()
                assert panel.evaluate("""el=>{const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1}"""),width
    finally:
        if viewport: page.set_viewport_size(viewport)
    prompt_toggle.click()
    video_toggle.click()
    expect(lab).to_have_count(0)
    expect(extractor).to_have_count(0)
    print("CI322_COVER_STYLE_LAB_PASS")




    page.get_by_role("button",name="Remove native thumbnail C").click()
    expect(page.get_by_alt_text("Сохранённое изображение C")).to_have_count(0)
    page.get_by_label("Project image art",exact=True).set_input_files({"name":"art.png","mimeType":"image/png","buffer":png})
    expect(page.get_by_text("Изображение сохранено: art",exact=True)).to_be_visible()
    page.evaluate("""() => {window.__auditEnabled=false;localStorage.setItem('aether_voice_settings','voice-fixture');localStorage.setItem('favorite_voices','favorites-fixture');localStorage.setItem('aether_thumb_abc_slots_v2','thumb-fixture');window.__auditEnabled=true;}""")
    open_studio(page, "Voice Studio")
    expect(page.get_by_role("group",name="Native Voice Studio")).to_be_visible()
    # Premium Voice UI: exercise navigation, live statistics and isolated generation.
    voice=page.get_by_role("group",name="Native Voice Studio")
    expect(voice.get_by_role("heading",name="Nexus Voice",exact=True)).to_be_visible()
    voice_nav=voice.get_by_role("navigation",name="Nexus Voice navigation")
    expect(voice_nav.get_by_role("button")).to_have_count(5)
    voice_sections={
        "overview":("Обзор / Overview","Nexus Voice Control Center"),
        "accounts":("Аккаунты / Accounts","Voice accounts"),
        "library":("Дикторы / Voice Library","Voice library"),
        "script":("Сценарий / Script","Voice script"),
        "generation":("Генерация и аудио / Generation & Audio","Voice generation and audio output"),
    }
    def voice_panel(target, keyboard=False):
        label,region=voice_sections[target]
        tab=voice_nav.get_by_role("button",name=label,exact=True)
        if keyboard:
            tab.focus()
            tab.press("Enter")
        else:
            tab.click()
        expect(tab).to_have_attribute("aria-pressed","true")
        expect(voice_nav.locator('button[aria-pressed="true"]')).to_have_count(1)
        expect(tab).to_be_focused()
        expect(voice.get_by_role("region",name=region,exact=True)).to_be_visible()
    for target in voice_sections:
        voice_panel(target,keyboard=True)
    voice_panel("overview")
    center=voice.get_by_role("region",name="Nexus Voice Control Center")
    expect(center).to_be_visible()
    expect(center.locator("li").filter(has_text="Generation mode")).to_contain_text("Не готово")
    expect(center.locator("li").filter(has_text="Key entered")).to_contain_text("Не готово")
    voice_panel("script")
    narration=voice.get_by_label("Nexus Voice narration script")
    original_narration=narration.input_value()
    stats=voice.get_by_role("group",name="Nexus Voice script statistics")
    def check_voice_ready(label,status):
        voice_panel("overview")
        expect(center.locator("li").filter(has_text=label)).to_contain_text(status)
    narration.fill("")
    check_voice_ready("Текст / Script","Не готово")
    voice_panel("script")
    narration.fill("Rome Troy")
    expect(stats.locator("div").filter(has_text="Слова / Words")).to_have_text("Слова / Words2")
    expect(stats.locator("div").filter(has_text="Символы / Characters")).to_have_text("Символы / Characters9")
    check_voice_ready("Текст / Script","OK")
    voice_panel("script")
    narration.fill("a"*4001)
    check_voice_ready("Текст / Script","OK")
    voice_panel("generation")
    expect(voice.get_by_text("Сегментов: 2",exact=False)).to_be_visible()
    voice.get_by_role("button",name="Сгенерировать master_voiceover.mp3",exact=False).click()
    expect(voice.locator("audio")).to_have_count(0)
    print("NEXUS_VOICE_LONG_SCRIPT_ISOLATION_PASS")
    voice_panel("script")
    narration.fill(original_narration)
    voice_panel("generation")
    output=voice.get_by_role("region",name="Voice generation and audio output")
    expect(output.get_by_text("Аудио ещё не создано / No audio generated yet.",exact=True)).to_be_visible()
    output.get_by_role("button",name="Сгенерировать master_voiceover.mp3",exact=False).click()
    expect(output.locator("audio")).to_have_count(0)
    expect(output.get_by_text("Аудио ещё не создано / No audio generated yet.",exact=True)).to_be_visible()
    print("NEXUS_VOICE_PREMIUM_UI_PASS")
    voice_panel("accounts")
    expect(page.get_by_placeholder("sk_... (введите ElevenLabs API Key #1)")).to_be_disabled()
    expect(page.get_by_placeholder("sk_... (введите ElevenLabs API Key #2)")).to_be_disabled()
    for slot in range(1,5):
        key_input=voice.get_by_placeholder(f"sk_... (введите ElevenLabs API Key #{slot})")
        expect(key_input).to_be_disabled()
        expect(key_input).to_have_attribute("type","password")
        expect(key_input).to_have_value("")
    radios=voice.locator('input[name="eleven_account"]')
    expect(radios).to_have_count(4)
    print("NEXUS_VOICE_FOUR_SLOT_ISOLATION_PASS")
    balance_buttons=voice.get_by_role("button",name="Проверить баланс",exact=True)
    expect(balance_buttons).to_have_count(4)
    for slot in range(4):
        expect(balance_buttons.nth(slot)).to_be_disabled()
    expect(voice.locator("progress")).to_have_count(0)
    expect(voice.get_by_text("10,000",exact=False)).to_have_count(0)
    print("NEXUS_VOICE_CREDIT_MONITOR_ISOLATION_PASS")
    voice_panel("library")
    engine=voice.locator("#voice_engine_select")
    original_engine=engine.input_value()
    def select_voice_provider(provider):
        label="ElevenLabs API" if provider=="elevenlabs" else "Microsoft Edge TTS"
        button=voice.get_by_role("button",name=label,exact=False)
        button.click()
        expect(button).to_have_attribute("aria-pressed","true")
        expect(engine).to_have_value(provider)
    select_voice_provider("elevenlabs")
    search=voice.get_by_role("textbox",name="Search voices")
    expect(search).to_be_visible()
    expect(voice.get_by_text("Каталог не загружен",exact=True)).to_be_visible()
    expect(voice.get_by_role("button",name="Загрузить голоса",exact=True)).to_be_disabled()
    search.fill("zz-no-matching-voice-fixture-279")
    expect(voice.get_by_role("status",name="Matching voice count")).to_have_text("Подходящих голосов: 0")
    expect(voice.get_by_text("Выберите язык и пол, подключите аккаунт и нажмите «Загрузить голоса».",exact=True)).to_be_visible()
    print("NEXUS_VOICE_STRICT_FILTER_UI_PASS")
    expect(voice.get_by_title("Добавить / убрать из Избранного")).to_have_count(0)
    expect(voice.get_by_role("region",name="Original voice preview player")).to_have_count(0)
    search.fill("")
    demo_buttons=voice.locator('button[title="Оригинальное демо отсутствует"], button[title="Оригинальное демо ElevenLabs"]')
    # An ungranted ElevenLabs account must expose no catalog or preview controls.
    expect(demo_buttons).to_have_count(0)
    expect(voice.get_by_role('region',name='Original voice preview player')).to_have_count(0)
    select_voice_provider("edgetts")
    voice.locator("#voice_lang_select").select_option("Русский")
    voice.locator("#voice_gender_select").select_option("male")
    expect(voice.locator("#voice_id_select option[value='ru-RU-DmitryNeural']")).to_have_count(1)
    expect(demo_buttons).not_to_have_count(0)
    for demo_index in range(demo_buttons.count()):
        expect(demo_buttons.nth(demo_index)).to_be_disabled()
    print("NEXUS_VOICE_PREVIEW_ISOLATION_PASS")
    search.fill("")
    favorites=voice.get_by_role("checkbox",name="Только избранное")
    favorites.check()
    expect(favorites).to_be_checked()
    favorites.uncheck()
    expect(favorites).not_to_be_checked()
    check_voice_ready("Voice selected","Не готово")
    print("NEXUS_VOICE_SMART_LIBRARY_ISOLATION_PASS")
    for provider in ("elevenlabs","edgetts"):
        select_voice_provider(provider)
        check_voice_ready("Generation mode","Не готово")
        expect(center.locator("li").filter(has_text="Voice selected")).to_contain_text("Не готово")
        voice_panel("generation")
        output.get_by_role("button",name="Сгенерировать master_voiceover.mp3",exact=False).click()
        expect(output.locator("audio")).to_have_count(0)
        expect(voice.get_by_role("region",name="Original voice preview player")).to_have_count(0)
    select_voice_provider(original_engine)
    print("NEXUS_VOICE_MULTI_PROVIDER_ISOLATION_PASS")


    voice_panel("library")
    page.locator("#voice_lang_select").select_option("English UK")
    page.locator("#voice_gender_select").select_option("female")
    page.get_by_role("button",name="Сохранить проект").click()
    expect(page.get_by_role("group",name="Native Voice Studio")).to_have_count(0)
    entries = page.evaluate('window.__storageAudit')
    assert_isolated_preferences(entries)
    page.reload()
    expect(library_button(page)).to_be_visible()
    assert_isolated_preferences(page.evaluate('window.__storageAudit'))
    edit_project_settings()
    expect(page.get_by_label("Сценарий VerbaFlow",exact=True)).to_have_value("Native history narration")
    open_studio(page, "Thumbnail Studio")
    expect(cover).to_be_visible()
    open_cover_all_tools()
    for slot,profile in cover_profiles.items():
        check_cover_profile(slot,profile)
    for slot in badge_fills: check_badge_fill(slot)
    print("CI322_COVER_BADGE_FILL_RELOAD_PASS")
    for slot in individual_profiles: check_individual_badges(slot)
    print("CI322_COVER_INDIVIDUAL_BADGE_RELOAD_PASS")
    for slot in icon_profiles: check_badge_icon_profile(slot)
    print("CI322_COVER_ICON_CUSTOMIZATION_RELOAD_PASS")
    for slot in pro_profiles: check_badge_pro(slot)
    print("CI322_COVER_BADGE_PRO_RELOAD_PASS")



    print("CI322_COVER_TYPOGRAPHY_RELOAD_PASS")
    open_studio(page, "Voice Studio")
    voice_panel("library")
    expect(page.locator("#voice_lang_select")).to_have_value("English UK")
    expect(page.locator("#voice_gender_select")).to_have_value("female")
    open_studio(page, "Image Art Editor")
    expect(page.get_by_role("group",name="Native Image Art Editor")).to_be_visible()
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('aether_workspace_draft')}finally{window.__auditEnabled=true}}")=="legacy-fixture"
    expect(page.get_by_alt_text("Сохранённое изображение C")).to_have_count(0)
    expect(page.get_by_alt_text("Сохранённое изображение B")).to_be_visible()
    expect(page.get_by_alt_text("Сохранённое изображение art")).to_be_visible()
    print("NATIVE_THUMBNAIL_REMOVAL_RELOAD_PASS")
    expect(page.get_by_alt_text("Сохранённая обложка проекта")).to_be_visible()
    print("PROJECT_RELEASE_ATTACHMENT_RELOAD_PASS")
    page.get_by_role("button",name="Применить к Обложке A").click()
    expect(page.get_by_text("Изображение сохранено: art, A",exact=True)).to_be_visible()
    # Real success notification: viewport bounds, hover/focus pause, automatic and manual dismissal.
    toast=page.get_by_role("region",name="Успешно",exact=True)
    dismiss=toast.get_by_role("button",name="Закрыть уведомление")
    expect(toast).to_be_visible()
    dismiss.focus()
    for width,height in [(320,640),(390,844),(768,1024),(1280,800)]:
        page.set_viewport_size({"width":width,"height":height})
        assert toast.evaluate("""el => {const r=el.getBoundingClientRect();return r.left>=0 && r.top>=0 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1;}"""), f"Toast outside viewport {width}x{height}"
    page.wait_for_timeout(6200)
    expect(toast).to_be_visible()
    toast.hover()
    dismiss.evaluate("el => el.blur()")
    page.wait_for_timeout(6200)
    expect(toast).to_be_visible()
    page.mouse.move(0,0)
    expect(toast).to_be_hidden(timeout=8500)
    # Applying art switches to the cover module; reopen art before a second application.
    open_studio(page, "Image Art Editor")
    expect(page.get_by_role("group",name="Native Image Art Editor")).to_be_visible()
    page.get_by_role("button",name="Применить к Обложке A").click()
    expect(toast).to_be_visible()
    dismiss.click()
    expect(toast).to_have_count(0)
    print("NEXUS_TOAST_SUCCESS_TIMER_LAYOUT_PASS")
    # Invalid file type exercises the actual Art validation and error toast.
    open_studio(page, "Image Art Editor")
    art=page.get_by_role("group",name="Native Image Art Editor")
    art.locator('input[type="file"][accept="image/*"]').set_input_files({"name":"invalid.txt","mimeType":"text/plain","buffer":b"not an image"})
    error_toast=page.get_by_role("region",name="Ошибка",exact=True)
    expect(error_toast.get_by_role("alert")).to_contain_text("Пожалуйста, выберите файл изображения")
    page.mouse.move(0,0)
    page.evaluate("() => document.activeElement?.blur()")
    page.wait_for_timeout(6500)
    expect(error_toast).to_be_visible()
    error_toast.get_by_role("button",name="Закрыть уведомление").click()
    expect(error_toast).to_have_count(0)
    expect(page.get_by_alt_text("Сохранённое изображение A",exact=True)).to_be_visible()
    print("NEXUS_TOAST_ERROR_PERSISTENCE_PASS")
    # CI308: exercise actual canvas exports before refactoring, without changing saved slots.
    import struct
    workspace=art.locator("[data-art-workspace]")
    def art_all_tools():
        toggle=workspace.locator("[data-art-compact-toggle]")
        if toggle.get_attribute("aria-pressed")=="true":
            toggle.click()
        expect(toggle).to_have_attribute("aria-pressed","false")
        expect(workspace.locator("[data-art-inspector]").first).to_be_visible()
        expect(workspace.locator('[data-art-tool="export"]')).to_be_visible()
    art_all_tools()
    canvas=art.locator("canvas")
    expect(canvas).to_have_count(1)
    expect(canvas).to_be_visible()
    art.get_by_role("button",name="Flip H",exact=True).click()
    art.get_by_role("button",name="Flip H",exact=True).click()
    art.get_by_role("button",name="+90°",exact=True).click()
    art.get_by_role("button",name="-90°",exact=True).click()
    with page.expect_download() as png_download:
        art.get_by_role("button",name="Скачать PNG (Lossless)",exact=True).click()
    with open(png_download.value.path(),"rb") as f:
        image_bytes=f.read()
    assert image_bytes[:8]==bytes.fromhex("89504e470d0a1a0a")
    width,height=struct.unpack(">II",image_bytes[16:24])
    assert width>0 and height>0
    with page.expect_download() as webp_download:
        art.get_by_role("button",name="Скачать WebP",exact=True).click()
    with open(webp_download.value.path(),"rb") as f:
        webp=f.read()
    assert webp[:4]==b"RIFF" and webp[8:12]==b"WEBP"
    print("CI308_ART_FUNCTIONAL_BASELINE_PASS",width,height)
    # Delay actual canvas encoding callbacks, then invalidate via a real edit.
    page.evaluate("""() => {
      const original=HTMLCanvasElement.prototype.toBlob;
      window.__ci319Pending=[];
      window.__ci319Restore=()=>{HTMLCanvasElement.prototype.toBlob=original;};
      HTMLCanvasElement.prototype.toBlob=function(cb,...args){
        original.call(this,blob=>window.__ci319Pending.push(()=>cb(blob)),...args);
      };
    }""")
    downloads=[]
    page.on("download",lambda download: downloads.append(download))
    try:
        art.get_by_role("button",name="Скачать PNG (Lossless)",exact=True).click()
        page.wait_for_function("window.__ci319Pending.length === 1")
        art.get_by_role("button",name="Flip H",exact=True).click()
        # Allow the committed React edit and effects to run before releasing encoding.
        page.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        page.evaluate("window.__ci319Pending.shift()()")
        page.wait_for_timeout(500)
        assert not downloads, "Stale PNG export downloaded"
        art.get_by_role("button",name="Flip H",exact=True).click()
        art.get_by_role("button",name="Скачать WebP",exact=True).click()
        page.wait_for_function("window.__ci319Pending.length === 1")
        with page.expect_download() as fresh:
            page.evaluate("window.__ci319Pending.shift()()")
        assert fresh.value.failure() is None
        assert fresh.value.suggested_filename.endswith(".webp")
    finally:
        page.evaluate("window.__ci319Restore()")
    print("CI319_ART_EXPORT_RACE_BROWSER_PASS")

    # CI309: navigation and help must not remount the live canvas.
    workspace=art.locator("[data-art-workspace]")
    expect(workspace).to_be_visible()
    canvas.evaluate("el => el.dataset.ci309Identity = 'retained'")
    workspace.locator('[data-art-language="en"]').click()
    workspace.locator("[data-art-help-toggle]").click()
    for tool in ("import","geometry","transform","mask","effects","timeline","export"):
        nav=workspace.locator(f'[data-art-nav="{tool}"]')
        nav.click()
        expect(nav).to_have_attribute("aria-pressed","true")
        panel=workspace.locator(f'[data-art-tool="{tool}"]')
        expect(panel).to_be_visible()
        if tool=="import":
            expect(panel).to_be_focused()
        else:
            expect(nav).to_be_focused()
        expect(workspace.locator("[data-art-help]")).not_to_be_empty()
    expect(workspace.locator("[data-art-help]")).to_contain_text("Downloading a file")
    workspace.locator('[data-art-language="ru"]').click()
    expect(workspace.locator("[data-art-help]")).to_contain_text("Скачивание")
    workspace.locator("[data-art-help-toggle]").click()
    expect(canvas).to_have_attribute("data-ci309-identity","retained")
    art_all_tools()
    for viewport_width in (320,390,768,1280):
        page.set_viewport_size({"width":viewport_width,"height":800})
        expect(workspace.locator("[data-art-viewport]")).to_be_visible()
        expect(workspace.locator("[data-art-inspector]")).to_be_visible()
        assert workspace.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), f"Art workspace overflow at {viewport_width}"
    page.set_viewport_size({"width":1280,"height":800})
    print("CI309_ART_PREMIUM_WORKSPACE_PASS")
    # CI310: compact inspector and collapse must preserve canvas and controls.
    workspace.locator('[data-art-nav="mask"]').click()
    expect(workspace.locator("[data-art-compact-toggle]")).to_have_attribute("aria-pressed","true")
    expect(workspace.locator('[data-art-tool="mask"]')).to_be_visible()
    expect(workspace.locator('[data-art-tool="effects"]')).to_be_hidden()
    workspace.locator('[data-art-nav="transform"]').click()
    expect(workspace.locator('[data-art-tool="transform"]')).to_be_visible()
    workspace.locator("[data-art-collapse-toggle]").click()
    expect(workspace.locator("[data-art-inspector]")).to_be_hidden()
    expect(canvas).to_be_visible()
    workspace.locator('[data-art-nav="effects"]').click()
    expect(workspace.locator('[data-art-tool="effects"]')).to_be_visible()
    expect(canvas).to_have_attribute("data-ci309-identity","retained")
    workspace.locator("[data-art-compact-toggle]").click()
    expect(workspace.locator('[data-art-tool="mask"]')).to_be_visible()
    for viewport_width in (320,768,1280):
        page.set_viewport_size({"width":viewport_width,"height":800})
        assert workspace.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    page.set_viewport_size({"width":1280,"height":800})
    print("CI310_ART_ADVANCED_UI_PASS")
    workspace.locator('[data-art-language="en"]').click()
    expect(art.get_by_role("button",name="Upload image",exact=True)).to_be_visible()
    expect(art.get_by_role("button",name="Download PNG (Lossless)",exact=True)).to_be_visible()
    expect(art.get_by_text("Visual effects and color correction",exact=True)).to_be_visible()
    workspace.locator('[data-art-language="ru"]').click()
    expect(art.get_by_role("button",name="Загрузить изображение",exact=True)).to_be_visible()
    expect(canvas).to_have_attribute("data-ci309-identity","retained")
    print("CI311_ART_LOCALIZATION_PASS")
    workspace.locator('[data-art-language="en"]').click()
    expect(art.get_by_text("History:",exact=False)).to_be_visible()
    expect(art.get_by_text("Rotation:",exact=False)).to_be_visible()
    expect(art.get_by_text("Download JPEG (",exact=False)).to_be_visible()
    for viewport_width in (320,390,768,1280):
        page.set_viewport_size({"width":viewport_width,"height":800})
        assert workspace.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    page.set_viewport_size({"width":1280,"height":800})
    workspace.locator('[data-art-language="ru"]').click()
    expect(canvas).to_have_attribute("data-ci309-identity","retained")
    print("CI312_ART_UI_ACCEPTANCE_PASS")
    # CI316: use a deterministic asymmetric raster, not the symmetric project fixture.
    import zlib
    def png_chunk(kind, payload):
        return struct.pack(">I",len(payload))+kind+payload+struct.pack(">I",zlib.crc32(kind+payload)&0xffffffff)
    w,h=96,64
    rows=b"".join(b"\x00"+b"".join(bytes((240,20,30,255)) if x<32 and y<24 else bytes((20,180,90,255)) if x>60 else bytes((30,50,210,255)) for x in range(w)) for y in range(h))
    fixture=bytes.fromhex("89504e470d0a1a0a")+png_chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,6,0,0,0))+png_chunk(b"IDAT",zlib.compress(rows))+png_chunk(b"IEND",b"")
    revision=workspace.locator("[data-art-document-version]")
    old_revision=revision.get_attribute("data-art-source-revision")
    art.locator('input[type="file"][accept="image/*"]').set_input_files({"name":"ci316-asymmetric.png","mimeType":"image/png","buffer":fixture})
    page.wait_for_function("(old) => document.querySelector('[data-art-document-version]')?.getAttribute('data-art-source-revision') !== old",arg=old_revision)
    expect(workspace.locator("[data-art-global-undo]")).to_be_disabled()
    workspace.locator('[data-art-nav="transform"]').click()
    before=canvas.evaluate("el => el.toDataURL()")
    art.get_by_role("button",name="+90°",exact=True).click()
    page.wait_for_function("(before) => document.querySelector('[data-art-workspace] canvas').toDataURL() !== before",arg=before)
    rotated=canvas.evaluate("el => el.toDataURL()")
    assert rotated!=before
    workspace.locator("[data-art-global-undo]").click()
    page.wait_for_function("(before) => document.querySelector('[data-art-workspace] canvas').toDataURL() === before",arg=before)
    workspace.locator("[data-art-global-redo]").click()
    page.wait_for_function("(rotated) => document.querySelector('[data-art-workspace] canvas').toDataURL() === rotated",arg=rotated)
    workspace.locator("[data-art-original-restore]").click()
    page.wait_for_function("(before) => document.querySelector('[data-art-workspace] canvas').toDataURL() === before",arg=before)
    expect(canvas).to_have_attribute("data-ci309-identity","retained")
    print("CI316_ART_HISTORY_BROWSER_PASS")
    # Delay the real encoder callback, then replace the source before releasing it.
    workspace.locator('[data-art-nav="export"]').click()
    page.evaluate("""() => {
      const original=HTMLCanvasElement.prototype.toBlob;
      window.__artExportCallbacks=[];
      window.__artExportClicks=0;
      const click=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){if(this.download)window.__artExportClicks++;return click.call(this);};
      HTMLCanvasElement.prototype.toBlob=function(cb,...args){
        original.call(this,blob=>window.__artExportCallbacks.push(()=>cb(blob)),...args);
      };
      window.__restoreArtEncoder=()=>{HTMLCanvasElement.prototype.toBlob=original;HTMLAnchorElement.prototype.click=click;};
    }""")
    for export_name,extension in (("Скачать WebP",".webp"),("Скачать JPEG (",".jpg")):
        previous_clicks=page.evaluate("window.__artExportClicks")
        art.get_by_role("button",name=export_name,exact=extension==".webp").click()
        page.wait_for_function("window.__artExportCallbacks.length === 1")
        old_revision=revision.get_attribute("data-art-source-revision")
        art.locator('input[type="file"][accept="image/*"]').set_input_files({"name":"ci319-new-source.png","mimeType":"image/png","buffer":fixture})
        page.wait_for_function("(old) => document.querySelector('[data-art-document-version]')?.getAttribute('data-art-source-revision') !== old",arg=old_revision)
        page.evaluate("window.__artExportCallbacks.shift()()")
        assert page.evaluate("window.__artExportClicks") == previous_clicks
        art.get_by_role("button",name=export_name,exact=extension==".webp").click()
        page.wait_for_function("window.__artExportCallbacks.length === 1")
        with page.expect_download() as fresh_export:
            page.evaluate("window.__artExportCallbacks.shift()()")
        assert fresh_export.value.failure() is None
        assert fresh_export.value.suggested_filename.endswith(extension)

    page.evaluate("window.__restoreArtEncoder()")
    print("CI319_ART_SOURCE_EXPORT_RACE_BROWSER_PASS")

    # Exercise both remaining asynchronous export paths using the actual encoder.
    for tool,button,prefix in (("export","YouTube Optimized","aether_art_"),("timeline","Скачать .PNG (FFmpeg)","timeline_overlay_")):
        workspace.locator(f'[data-art-nav="{tool}"]').click()
        page.evaluate("""() => {
          const original=HTMLCanvasElement.prototype.toBlob;
          const click=HTMLAnchorElement.prototype.click;
          window.__ci319Async=[];
          window.__ci319Clicks=0;
          HTMLCanvasElement.prototype.toBlob=function(cb,...args){original.call(this,blob=>window.__ci319Async.push(()=>cb(blob)),...args);};
          HTMLAnchorElement.prototype.click=function(){if(this.download)window.__ci319Clicks++;return click.call(this);};
          window.__ci319RestoreAsync=()=>{HTMLCanvasElement.prototype.toBlob=original;HTMLAnchorElement.prototype.click=click;};
        }""")
        try:
            art.get_by_role("button",name=button,exact=tool=="timeline").click()
            page.wait_for_function("window.__ci319Async.length === 1",timeout=60000)
            old_revision=revision.get_attribute("data-art-source-revision")
            art.locator('input[type="file"][accept="image/*"]').set_input_files({"name":"ci319-async-source.png","mimeType":"image/png","buffer":fixture})
            page.wait_for_function("(old) => document.querySelector('[data-art-document-version]')?.getAttribute('data-art-source-revision') !== old",arg=old_revision)
            page.evaluate("window.__ci319Async.shift()()")
            page.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            assert page.evaluate("window.__ci319Clicks") == 0
        finally:
            page.evaluate("window.__ci319RestoreAsync()")
        with page.expect_download(timeout=60000) as fresh:
            art.get_by_role("button",name=button,exact=tool=="timeline").click()
        assert fresh.value.failure() is None
        assert fresh.value.suggested_filename.startswith(prefix)
        if tool=="export":
            assert Path(fresh.value.path()).stat().st_size <= int(5.8*1024*1024)
        else:
            assert Path(fresh.value.path()).read_bytes()[:8] == bytes.fromhex("89504e470d0a1a0a")
    print("CI319_ART_OPTIMIZED_TIMELINE_RACE_BROWSER_PASS")
    # Check the new catalog controls in both languages without remounting.
    for lang,summary,load,session in (("en","Visual asset library","Load project catalogs","Session only"),("ru","Библиотека ресурсов","Загрузить каталоги проектов","Только сессия")):
        workspace.locator(f'[data-art-language="{lang}"]').click()
        lib=workspace.locator("[data-art-library]")
        expect(lib.locator(":scope > summary")).to_have_text(summary)
        lib.locator(":scope > summary").click()
        expect(lib.get_by_role("button",name=load,exact=True)).to_be_visible()
        expect(lib.locator("[data-art-library-project] option").first).to_have_text(session)
        lib.locator(":scope > summary").click()
    print("CI319_ART_CATALOG_LOCALIZATION_BROWSER_PASS")
    workspace.locator('[data-art-nav="timeline"]').click()
    title_field=art.locator("[data-art-timeline-title]")
    events_field=art.locator("[data-art-timeline-events]")
    preview=art.locator("[data-art-timeline-preview]")
    expect(title_field).to_have_value("ХРОНОЛОГИЯ СОБЫТИЙ")
    expect(events_field).to_have_value("1908 — Находка алмазов -> 1920 — Расцвет города -> 1956 — Исход жителей")
    workspace.locator('[data-art-language="en"]').click()
    expect(title_field).to_have_value("EVENT TIMELINE")
    expect(events_field).to_have_value("1908 — Diamond discovery -> 1920 — City growth -> 1956 — Residents depart")
    expect(preview).to_contain_text("Diamond discovery")
    title_field.fill("Мой заголовок")
    events_field.fill("Моё событие")
    expect(preview).to_contain_text("STAGE 1")
    workspace.locator('[data-art-language="ru"]').click()
    expect(title_field).to_have_value("Мой заголовок")
    expect(events_field).to_have_value("Моё событие")
    expect(preview).to_contain_text("ЭТАП 1")
    events_field.fill("")
    expect(preview).to_contain_text("Находка алмазов")
    workspace.locator('[data-art-language="en"]').click()
    expect(events_field).to_have_value("")
    expect(title_field).to_have_value("Мой заголовок")
    expect(preview).to_contain_text("Diamond discovery")
    workspace.locator('[data-art-language="ru"]').click()
    print("CI319_ART_TIMELINE_LOCALIZATION_BROWSER_PASS")



    library=workspace.locator("[data-art-library]")
    library.locator(":scope > summary").click()
    library.locator("[data-art-library-import]").set_input_files({"name":"ci317-library.png","mimeType":"image/png","buffer":fixture})
    expect(library.locator("[data-art-library-open]")).to_have_count(1)
    library.locator("[data-art-library-search]").fill("missing")
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    library.locator("[data-art-library-search]").fill("ci317")
    old_revision=revision.get_attribute("data-art-source-revision")
    library.locator("[data-art-library-open]").click()
    page.wait_for_function("(old) => document.querySelector('[data-art-document-version]')?.getAttribute('data-art-source-revision') !== old",arg=old_revision)
    expect(canvas).to_have_attribute("data-ci309-identity","retained")
    library.locator(":scope > summary").click()
    print("CI317_ART_LIBRARY_BROWSER_PASS")
    library.locator(":scope > summary").click()
    expect(library.locator("[data-art-library-thumbnail]")).to_have_count(1)
    library.locator("[data-art-library-search]").fill("")
    library.locator("[data-art-library-import]").set_input_files({"name":"broken.png","mimeType":"image/png","buffer":b"invalid"})
    expect(library.get_by_role("alert")).to_be_visible()
    expect(library.locator("[data-art-library-open]")).to_have_count(1)
    # Real 4096x2160 RGBA image; solid rows compress efficiently.
    lw,lh=4096,2160
    large=bytes.fromhex("89504e470d0a1a0a")+png_chunk(b"IHDR",struct.pack(">IIBBBBB",lw,lh,8,6,0,0,0))+png_chunk(b"IDAT",zlib.compress((b"\x00"+bytes((40,80,120,255))*lw)*lh))+png_chunk(b"IEND",b"")
    library.locator("[data-art-library-import]").set_input_files({"name":"large.png","mimeType":"image/png","buffer":large})
    expect(library.locator("[data-art-library-thumbnail]")).to_have_count(2,timeout=20000)
    library.locator("[data-art-library-search]").fill("large.png")
    old_revision=revision.get_attribute("data-art-source-revision")
    library.locator("[data-art-library-open]").click()
    page.wait_for_function("(old) => document.querySelector('[data-art-document-version]')?.getAttribute('data-art-source-revision') !== old",arg=old_revision,timeout=30000)
    expect(canvas).to_have_attribute("data-ci309-identity","retained")
    library.locator(":scope > summary").click()
    print("CI318_ART_LIBRARY_SAFETY_BROWSER_PASS")
    library.locator(":scope > summary").click()
    library.locator("[data-art-library-search]").fill("")
    library.get_by_role("button",name="Загрузить каталоги проектов").click()
    selector=library.locator("[data-art-library-project]")
    expect(selector.locator("option",has_text="History UI")).to_have_count(1)
    expect(selector.locator("option",has_text="Ambient UI")).to_have_count(0)
    selector.select_option(label="History UI")
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    library.locator("[data-art-library-import]").set_input_files({"name":"ci319-persistent.png","mimeType":"image/png","buffer":fixture})
    expect(library.locator("[data-art-library-open]")).to_have_count(1)
    selector.select_option(value="")
    expect(library.locator("[data-art-library-open]")).to_have_count(2)
    selector.select_option(label="History UI")
    expect(library.locator("[data-art-library-open]")).to_have_count(1)
    # Explicitly unmount Art; opening the project library alone retains the live editor.
    edit_project_settings()
    expect(page.get_by_role("group",name="Native Image Art Editor")).to_have_count(0)
    open_studio(page, "Image Art Editor")
    library=page.locator("[data-art-library]")
    expect(library).to_be_visible()
    if not library.evaluate("el => el.open"):
        library.locator(":scope > summary").click()
    expect(library).to_have_attribute("open","")
    library.get_by_role("button",name="Загрузить каталоги проектов",exact=True).click()
    selector=library.locator("[data-art-library-project]")
    expect(selector.locator("option",has_text="History UI")).to_have_count(1)
    selector.select_option(label="History UI")
    expect(library.locator("[data-art-library-open]")).to_have_count(1)
    library.get_by_role("button",name="Удалить",exact=True).click()
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    print("CI319_ART_PERSISTENCE_BROWSER_PASS")
    open_library(page)
    # Reload the actual origin and verify committed deletion, then isolate two real projects.
    page.reload()
    open_library(page)
    open_studio(page, "Image Art Editor")
    library=page.locator("[data-art-library]")
    if not library.evaluate("el => el.open"):
        library.locator(":scope > summary").click()
    expect(library).to_have_attribute("open","")
    library.get_by_role("button",name="Загрузить каталоги проектов",exact=True).click()
    selector=library.locator("[data-art-library-project]")
    expect(selector.locator("option",has_text="History UI")).to_have_count(1)
    selector.select_option(label="History UI")
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    library.locator("[data-art-library-import]").set_input_files({"name":"ci319-reload.png","mimeType":"image/png","buffer":fixture})
    expect(library.locator("[data-art-library-open]")).to_have_count(1)
    page.reload()
    open_library(page)
    open_studio(page, "Image Art Editor")
    library=page.locator("[data-art-library]")
    if not library.evaluate("el => el.open"):
        library.locator(":scope > summary").click()
    expect(library).to_have_attribute("open","")
    library.get_by_role("button",name="Загрузить каталоги проектов",exact=True).click()
    selector=library.locator("[data-art-library-project]")
    expect(selector.locator("option",has_text="History UI")).to_have_count(1)
    selector.select_option(label="History UI")
    expect(library.get_by_text("ci319-reload.png",exact=False)).to_be_visible()
    library.get_by_role("button",name="Удалить",exact=True).click()
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    open_library(page)
    print("CI319_ART_RELOAD_BROWSER_PASS")

    # Exercise real project catalogs through the native editor, not mocked storage.
    ws=page.get_by_label("Isolated workspace")
    page.get_by_label("New project name").fill("CI319 second catalog")
    page.get_by_role("button",name="Создать независимый проект").click()
    expect(page.locator(".nexus-project-card").filter(has_text="CI319 second catalog")).to_have_count(1)
    def open_catalog(label):
        open_studio(page, "Image Art Editor")
        lib=page.locator("[data-art-library]")
        if not lib.evaluate("el => el.open"):
            lib.locator(":scope > summary").click()
        expect(lib).to_have_attribute("open","")
        lib.get_by_role("button",name="Загрузить каталоги проектов",exact=True).click()
        sel=lib.locator("[data-art-library-project]")
        expect(sel.locator("option",has_text=label)).to_have_count(1)
        sel.select_option(label=label)
        expect(lib.get_by_text("Сохранённые ресурсы проекта",exact=False)).to_be_visible()
        return lib,sel
    library,selector=open_catalog("History UI")
    library.locator("[data-art-library-import]").set_input_files({"name":"history-only.png","mimeType":"image/png","buffer":fixture})
    expect(library.get_by_text("history-only.png",exact=False)).to_be_visible()
    original=library.locator('[data-art-asset-kind="original"]')
    original.locator("[data-art-library-open]").click()
    expect(library.locator("[data-art-save-derivative]")).to_be_enabled()
    async_catalog="""async key=>{const db=await new Promise((ok,no)=>{const r=indexedDB.open('nexus-art-assets-v1',3);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});try{const items=await new Promise((ok,no)=>{const r=db.transaction('catalogs').objectStore('catalogs').get(key);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});return await Promise.all(items.map(async a=>{const b=await createImageBitmap(a.file);const c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);b.close();return {id:a.id,kind:a.metadata.kind,hash:a.metadata.sha256,actual:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await a.file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join(''),pixels:Array.from(ctx.getImageData(0,0,c.width,c.height).data)};}));}finally{db.close();}}"""
    catalog_key=selector.input_value()
    before=page.evaluate(async_catalog,catalog_key)[0]
    page.locator('[data-art-nav="transform"]').click()
    page.get_by_role("button",name="Flip H",exact=True).click()
    library.locator("[data-art-save-derivative]").click()
    derivative=library.locator('[data-art-asset-kind="derivative"]')
    expect(derivative).to_have_count(1)
    expect(original).to_have_count(1)
    after=page.evaluate(async_catalog,catalog_key)
    saved_original=next(a for a in after if a["kind"]=="original")
    saved_derived=next(a for a in after if a["kind"]=="derivative")
    assert saved_original==before and before["hash"]==before["actual"]
    assert saved_derived["hash"]==saved_derived["actual"] and saved_derived["pixels"]!=before["pixels"]
    open_library(page)
    page.reload()
    open_library(page)
    library,selector=open_catalog("History UI")
    expect(library.locator('[data-art-asset-kind="derivative"]')).to_have_count(1)
    assert page.evaluate(async_catalog,catalog_key)==after
    print("CI320_ART_STORAGE_COMPATIBILITY_PASS")
    expect(page.locator("[data-art-workspace]")).to_have_attribute("data-art-compact","true")
    expect(page.locator("section[data-art-inspector]")).to_be_hidden()
    inspector=library.locator('[data-art-asset-kind="original"] [data-art-inspector]')
    expect(inspector.locator("summary")).to_be_visible()
    inspector.locator("summary").click()
    inspector.locator("[data-art-provenance-type]").select_option("archival")
    inspector.locator('[data-art-provenance-field="author"]').fill("CI320 author")
    inspector.locator('[data-art-provenance-field="sourceUrl"]').fill("javascript:alert(1)")
    inspector.locator("[data-art-provenance-save]").click()
    expect(inspector.get_by_role("alert")).to_be_visible()
    inspector.locator('[data-art-provenance-field="sourceUrl"]').fill("https://example.org/archive")
    inspector.locator('[data-art-provenance-field="license"]').fill("Unverified license")
    inspector.locator('[data-art-provenance-field="comment"]').fill("Historical context")
    inspector.locator("[data-art-provenance-reconstruction]").check()
    inspector.locator("[data-art-provenance-save]").click()
    expect(inspector.locator("[data-art-provenance-save]")).to_be_enabled()
    inspector.get_by_role("button",name="Проверить SHA-256").click()
    expect(inspector.locator("[data-art-integrity]")).to_have_text("Целостность подтверждена")
    open_library(page)
    page.reload()
    open_library(page)
    library,selector=open_catalog("History UI")
    inspector=library.locator('[data-art-asset-kind="original"] [data-art-inspector]')
    inspector.locator("summary").click()
    expect(inspector.locator('[data-art-provenance-field="author"]')).to_have_value("CI320 author")
    expect(inspector.locator('[data-art-provenance-field="sourceUrl"]')).to_have_value("https://example.org/archive")
    expect(inspector.locator('[data-art-provenance-field="license"]')).to_have_value("Unverified license")
    expect(inspector.locator('[data-art-provenance-field="comment"]')).to_have_value("Historical context")
    expect(inspector.locator("[data-art-provenance-type]")).to_have_value("archival")
    expect(inspector.locator("[data-art-provenance-reconstruction]")).to_be_checked()
    assert page.evaluate(async_catalog,catalog_key)==after
    expect(inspector.get_by_text("Производная:",exact=False)).to_be_visible()
    page.locator('[data-art-language="en"]').click()
    expect(inspector.locator("summary")).to_have_text("Asset Inspector")
    expect(inspector.get_by_text("Historical Provenance",exact=True)).to_be_visible()
    expect(inspector.get_by_role("button",name="Save provenance")).to_be_visible()
    expect(inspector.locator('[data-art-provenance-field="author"]')).to_have_value("CI320 author")
    page.locator('[data-art-language="ru"]').click()
    expect(inspector.locator("summary")).to_have_text("Инспектор ресурса")
    help_button=inspector.get_by_role("button",name="Справка",exact=True)
    help_button.focus()
    page.keyboard.press("Enter")
    expect(help_button).to_have_attribute("aria-expanded","true")
    page.keyboard.press("Escape")
    expect(help_button).to_have_attribute("aria-expanded","false")
    expect(help_button).to_be_focused()
    summary=inspector.locator("summary")
    summary.focus()
    page.keyboard.press("Space")
    expect(inspector).not_to_have_attribute("open","")
    page.keyboard.press("Enter")
    expect(inspector).to_have_attribute("open","")
    for language,help_name,more,summary_text in [("en","Help","Learn more","Visual asset provenance."),("ru","Справка","Подробнее","Происхождение визуального ресурса.")]:
        page.locator(f'[data-art-language="{language}"]').click()
        trigger=inspector.get_by_role("button",name=help_name,exact=True)
        summary.focus()
        page.keyboard.press("Tab")
        expect(trigger).to_be_focused()
        page.keyboard.press("Enter")
        popup=page.get_by_role("dialog",name="Context help" if language=="en" else "Контекстная справка",exact=True)
        expect(popup).to_be_visible()
        expect(popup).to_have_attribute("id",trigger.get_attribute("aria-controls"))
        expect(popup.get_by_text(summary_text,exact=True)).to_be_visible()
        page.keyboard.press("Tab")
        expect(popup.get_by_role("button",name=more,exact=True)).to_be_focused()
        page.keyboard.press("Shift+Tab")
        expect(trigger).to_be_focused()
        page.keyboard.press("Tab")
        expect(popup.get_by_role("button",name=more,exact=True)).to_be_focused()
        page.keyboard.press("Enter")
        expect(popup.locator("dl")).to_be_visible()
        expect(popup.get_by_text("Limitations" if language=="en" else "Ограничения",exact=True)).to_be_visible()
        page.keyboard.press("Escape")
        expect(popup).to_have_count(0)
        expect(trigger).to_be_focused()
        for field_selector in ["[data-art-provenance-type]",'[data-art-provenance-field="sourceUrl"]','[data-art-provenance-field="author"]','[data-art-provenance-field="license"]','[data-art-provenance-field="comment"]',"[data-art-provenance-reconstruction]","[data-art-provenance-save]"]:
            page.keyboard.press("Tab")
            expect(inspector.locator(field_selector)).to_be_focused()
        page.keyboard.press("Tab")
        expect(inspector.get_by_role("button",name="Verify SHA-256" if language=="en" else "Проверить SHA-256")).to_be_focused()
    viewport=page.viewport_size
    try:
        for width in [360,390,768,1440]:
            page.set_viewport_size({"width":width,"height":844})
            expect(inspector.locator('[data-art-provenance-field="author"]')).to_be_visible()
            assert inspector.evaluate("(e)=>e.scrollWidth<=e.clientWidth+2")
            assert inspector.evaluate("(e)=>Array.from(e.querySelectorAll('input,select,button')).filter(x=>x.getClientRects().length).every(x=>x.getBoundingClientRect().width<=e.clientWidth+2)")
    finally:
        if viewport: page.set_viewport_size(viewport)
    print("CI320_ART_INSPECTOR_UI_BROWSER_PASS")
    print("CI320_ART_LOCALIZATION_BROWSER_PASS")
    # Two independent pages share the same origin and persisted catalog.
    peer_page=main_context.new_page()
    try:
        peer_page.goto(page.url)
        assert peer_page.context == page.context
        assert peer_page != page
        open_library(peer_page)
        open_studio(peer_page, "Image Art Editor")
        peer_lib=peer_page.locator("[data-art-library]")
        peer_lib.locator(":scope > summary").click()
        peer_lib.get_by_role("button",name="Загрузить каталоги проектов").click()
        peer_lib.locator("[data-art-library-project]").select_option(label="History UI")
        peer_inspector=peer_lib.locator('[data-art-asset-kind="original"] [data-art-inspector]')
        peer_inspector.locator("summary").click()
        author_field='[data-art-provenance-field="author"]'
        expect(peer_inspector.locator(author_field)).to_have_value("CI320 author")
        peer_inspector.locator(author_field).fill("Stale tab")
        inspector.locator(author_field).fill("Winning tab")
        inspector.locator("[data-art-provenance-save]").click()
        expect(inspector.locator("[data-art-provenance-save]")).to_be_enabled()
        peer_inspector.locator("[data-art-provenance-save]").click()
        expect(peer_lib.get_by_role("alert")).to_be_visible()
        expect(peer_inspector.locator(author_field)).to_have_value("Winning tab")
    finally:
        peer_page.close()
    print("CI320_ART_PROVENANCE_BROWSER_PASS")
    original=library.locator('[data-art-asset-kind="original"]')
    derivative=library.locator('[data-art-asset-kind="derivative"]')
    original.get_by_role("button",name="Удалить",exact=True).click()
    expect(library.get_by_role("alert")).to_be_visible()
    expect(original).to_have_count(1)
    derivative.get_by_role("button",name="Удалить",exact=True).click()
    expect(derivative).to_have_count(0)
    original.locator("[data-art-library-open]").click()
    expect(library.locator("[data-art-save-derivative]")).to_be_enabled()
    page.evaluate("""() => {const original=HTMLCanvasElement.prototype.toBlob;window.__ci320Callbacks=[];HTMLCanvasElement.prototype.toBlob=function(cb,...args){original.call(this,b=>window.__ci320Callbacks.push(()=>cb(b)),...args)};window.__ci320Restore=()=>{HTMLCanvasElement.prototype.toBlob=original}}""")
    try:
        library.locator("[data-art-save-derivative]").click()
        page.wait_for_function("window.__ci320Callbacks.length===1")
        page.locator('[data-art-document-version]').get_attribute("data-art-source-revision")
        old=page.locator('[data-art-document-version]').get_attribute("data-art-source-revision")
        page.locator('input[type="file"][accept="image/*"]').set_input_files({"name":"ci320-replacement.png","mimeType":"image/png","buffer":fixture})
        page.wait_for_function("(old)=>document.querySelector('[data-art-document-version]')?.getAttribute('data-art-source-revision')!==old",arg=old)
        page.evaluate("window.__ci320Callbacks.shift()()")
        expect(library.get_by_role("alert")).to_be_visible()
        expect(derivative).to_have_count(0)
        assert page.evaluate(async_catalog,catalog_key)==[before]
    finally:
        page.evaluate("window.__ci320Restore()")
    print("CI320_ART_SOURCE_RACE_BROWSER_PASS")
    print("CI320_ART_LIFECYCLE_BROWSER_PASS")
    selector.select_option(label="CI319 second catalog")
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    library.locator("[data-art-library-import]").set_input_files({"name":"second-only.png","mimeType":"image/png","buffer":fixture})
    expect(library.get_by_text("second-only.png",exact=False)).to_be_visible()
    selector.select_option(label="History UI")
    expect(library.get_by_text("history-only.png",exact=False)).to_be_visible()
    expect(library.get_by_text("second-only.png",exact=False)).to_have_count(0)
    switch_channel("the_whisker_trio")
    library,selector=open_catalog("Ambient UI")
    expect(selector.locator("option",has_text="History UI")).to_have_count(0)
    expect(selector.locator("option",has_text="CI319 second catalog")).to_have_count(0)
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    switch_channel("histoviva")
    library,selector=open_catalog("CI319 second catalog")
    expect(library.get_by_text("second-only.png",exact=False)).to_be_visible()
    expect(library.get_by_text("history-only.png",exact=False)).to_have_count(0)
    library.get_by_role("button",name="Удалить",exact=True).click()
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    selector.select_option(label="History UI")
    expect(library.get_by_text("history-only.png",exact=False)).to_be_visible()
    library.get_by_role("button",name="Удалить",exact=True).click()
    expect(library.locator("[data-art-library-open]")).to_have_count(0)
    open_library(page)
    print("CI319_ART_CATALOG_ISOLATION_BROWSER_PASS")




    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('aether_voice_settings')}finally{window.__auditEnabled=true}}")=="voice-fixture"
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('favorite_voices')}finally{window.__auditEnabled=true}}")=="favorites-fixture"
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('aether_thumb_abc_slots_v2')}finally{window.__auditEnabled=true}}")=="thumb-fixture"
    entries = page.evaluate('window.__storageAudit')
    assert_isolated_preferences(entries)
    assert page.evaluate("() => {window.__auditEnabled=false;try{return localStorage.getItem('ac_gh_token')==='synthetic-migration-fixture'}finally{window.__auditEnabled=true}}")
    print('ISOLATED_COLD_START_STORAGE_PASS')
    print('ISOLATED_PRODUCTION_STORAGE_ACCESS_PASS')
    # Independent legacy browser context, synthetic token only. No OAuth popup or external API calls.
    legacy = browser.new_page(reduced_motion="reduce")
    legacy_errors = []
    legacy.on("pageerror", lambda error: legacy_errors.append(str(error).splitlines()[0][:160]))
    legacy.route("https://**/*", lambda route: route.abort())
    legacy.goto("http://127.0.0.1:8765/story-nexus-studio/?v9-project-preview=1")
    expect(legacy.get_by_role("button",name="Производственный черновик",exact=True)).to_be_visible()
    # Seed on the actual application origin before opening the production draft.
    legacy.evaluate("""() => {
      sessionStorage.removeItem('aether_secrets_purged_v1');
      localStorage.setItem('ac_gh_token','synthetic-legacy-boot-token');
      localStorage.setItem('aether_ambient_shader_mode','live');
    }""")
    assert legacy.evaluate("localStorage.getItem('ac_gh_token')==='synthetic-legacy-boot-token'")
    legacy.get_by_role("button",name="Производственный черновик",exact=True).click()
    try:
        expect(legacy.locator("footer")).to_contain_text("Story Nexus Studio",timeout=10000)
        legacy.wait_for_function("""() => localStorage.getItem('ac_gh_token')===null && JSON.parse(sessionStorage.getItem('aether_github_token_session')||'{}').github_token==='synthetic-legacy-boot-token'""",timeout=10000)
    except Exception:
        print("LEGACY_BOOT_DIAGNOSTICS", legacy.evaluate("""() => ({
          sourcePresent:localStorage.getItem('ac_gh_token')!==null,
          destinationPresent:sessionStorage.getItem('aether_github_token_session')!==null,
          destinationMatches:JSON.parse(sessionStorage.getItem('aether_github_token_session')||'{}').github_token==='synthetic-legacy-boot-token',
          migrationFlag:sessionStorage.getItem('aether_secrets_purged_v1')==='1',
          footerPresent:!!document.querySelector('footer')
        })"""), "page_error_count",len(legacy_errors))
        raise
    print("LEGACY_BOOT_MIGRATION_PASS")
    # Existing isolated production UI fixture: reduced motion overrides only the
    # decorative backdrop, retaining explicit stored preference and gate behavior.
    backdrop=legacy.locator("[data-production-root] > div[aria-hidden=true] canvas")
    expect(backdrop).to_have_count(0)
    legacy.emulate_media(reduced_motion="no-preference")
    expect(backdrop).to_have_count(1)
    legacy.emulate_media(reduced_motion="reduce")
    expect(backdrop).to_have_count(0)
    assert legacy.evaluate("localStorage.getItem('aether_ambient_shader_mode')==='live'")
    print("NDQ_REDUCED_MOTION_BACKDROP_PASS", flush=True)
    legacy.locator('button[title="Nexus Montage"]').click()
    cloud_button=legacy.get_by_role("button",name="Облачные хранилища",exact=True)
    for width in (1280,390):
        legacy.set_viewport_size({"width":width,"height":844})
        expect(cloud_button).to_be_visible()
        cloud_button.scroll_into_view_if_needed()
        bounds=cloud_button.bounding_box()
        assert bounds and bounds["height"]>=44 and bounds["x"]>=0 and bounds["x"]+bounds["width"]<=width+1
        cloud_button.click()
        cloud_dialog=legacy.locator("#gh-modal")
        expect(cloud_dialog).to_be_visible()
        provider=cloud_dialog.get_by_label("Output cloud provider")
        expect(provider).to_be_visible()
        expect(provider.locator('option[value="blomp"]')).to_have_count(1)
        cloud_dialog.get_by_role("button",name="Закрыть",exact=True).click()
        expect(cloud_dialog).to_have_count(0)
    legacy.locator('button[title="Nexus Growth"]').click()
    reference_tab=legacy.get_by_role("button",name="Анализ видео",exact=True)
    expect(reference_tab).to_be_visible()
    reference_tab.click()
    expect(legacy.get_by_role("region",name="Nexus Reference")).to_be_visible()
    print("NEXUS_CLOUD_NAVIGATION_LEGACY_GATE_PASS")
    legacy.close()
    # CI323: independent actual UI acceptance, no external API calls or existing project mutations.
    import json
    sub_context=browser.new_context(accept_downloads=True)
    sub_context.route("https://**/*",lambda route: route.abort())
    sub=sub_context.new_page()
    preview_url="http://127.0.0.1:8765/story-nexus-studio/?v9-project-preview=1"
    sub.goto(preview_url)
    open_library(sub)
    sub_ws=sub.get_by_label("Isolated workspace")
    sub_name=sub.get_by_label("New project name")
    def create_sub_project(workspace,title):
        open_library(sub)
        sub_ws.select_option(workspace)
        expect(sub_ws).to_have_value(workspace)
        expect(sub_name).to_be_enabled()
        sub.get_by_label("Project format").select_option("shorts")
        sub_name.fill(title)
        sub.get_by_role("button",name="Создать независимый проект").click()
        expect(sub.locator(".nexus-project-card").filter(has_text=title).locator(":scope > button")).to_have_attribute("aria-pressed","true")
    def open_subtitle_editor():
        open_studio(sub, "Montage Combine")
        view=sub.get_by_role("group",name="Native Montage Combine")
        expect(view).to_be_visible()
        tab=view.locator('[data-v10-tabs="montage"]').get_by_role("button",name="Субтитры",exact=True)
        tab.click()
        expect(tab).to_have_attribute("aria-pressed","true")
        panel=view.locator('[data-v10-panel="subtitles"]')
        expect(panel).to_be_visible()
        editor=panel.locator('textarea[placeholder="Содержимое .SRT файла титров..."]')
        expect(editor).to_be_visible()
        return view,editor,panel.locator('input[type=file][accept=".srt"]'),panel.locator('select').filter(has=sub.locator('option[value="original"]'))
    def import_subtitle(view,upload,name,raw):
        upload.set_input_files({"name":name,"mimeType":"application/x-subrip","buffer":raw})
        expect(sub.get_by_text("SRT загружен без изменения текста и таймкодов. Перевод не выполнялся.",exact=True)).to_be_visible()
    def verify_subtitle_export(view,raw,name):
        with sub.expect_download() as result:
            view.get_by_role("button",name="Скачать .SRT файл",exact=False).click()
        download=result.value
        assert download.suggested_filename==name
        with open(download.path(),"rb") as f:
            assert f.read()==raw
    def save_sub_project():
        sub.get_by_role("button",name="Сохранить проект",exact=True).click()
        expect(sub.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
        expect(sub.get_by_role("group",name="Native Montage Combine")).to_have_count(0)
    # DOM textarea normalizes CRLF; downloads and manifest are the byte-exact evidence.
    first_text="\ufeff7\r\n00:00:01,123 --> 00:00:03,456\r\nТроя — древний город.\r\nTroy line two.\r\n\r\n9\r\n00:00:10,001 --> 00:00:12,999\r\nTroie\r\n"
    first_raw=first_text.encode("utf-8")
    second_text="1\n00:00:00,050 --> 00:00:02,600\nWhisker private fixture\n"
    second_raw=second_text.encode("utf-8")
    create_sub_project("histoviva","CI323 subtitle A")
    view,editor,upload,language=open_subtitle_editor()
    import_subtitle(view,upload,"history.srt",first_raw)
    expect(editor).to_have_value(first_text.replace("\r\n","\n"))
    expect(language).to_have_value("original")
    verify_subtitle_export(view,first_raw,"history.srt")
    for lang in ("en-US","ru-RU","es-ES","de-DE","fr-FR","original"):
        language.select_option(lang)
        expect(editor).to_have_value(first_text.replace("\r\n","\n"))
    language.select_option("fr-FR")
    # Reject malformed timing without overwriting the valid track.
    upload.set_input_files({"name":"invalid.srt","mimeType":"application/x-subrip","buffer":b"1\n00:00:04,000 --> 00:00:02,000\nbad"})
    expect(sub.get_by_text("Invalid SRT cue timing",exact=True)).to_be_visible()
    expect(editor).to_have_value(first_text.replace("\r\n","\n"))
    verify_subtitle_export(view,first_raw,"history.srt")
    # The local full JSON export must preserve the original text and chosen metadata.
    view.get_by_label("Выгрузить .SRT файл на Google Диск").check()
    with sub.expect_download() as result:
        view.get_by_role("button",name="Экспорт JSON",exact=True).click()
    with open(result.value.path(),encoding="utf-8") as f:
        manifest=json.load(f)
    assert manifest["subtitles_burn_in"]["srt_content"]==first_text
    assert manifest["subtitles_burn_in"]["target_language"]=="fr-FR"
    assert manifest["subtitles_burn_in"]["srt_filename"]=="history.srt"
    print("CI323_SRT_BROWSER_IMPORT_EXPORT_PASS")
    save_sub_project()
    create_sub_project("histoviva","CI323 subtitle B")
    view,editor,upload,language=open_subtitle_editor()
    assert "Троя" not in editor.input_value()
    import_subtitle(view,upload,"second.srt",second_raw)
    save_sub_project()
    create_sub_project("the_whisker_trio","CI323 subtitle C")
    view,editor,upload,language=open_subtitle_editor()
    assert "Whisker private fixture" not in editor.input_value()
    third_raw=b"1\n00:00:00,100 --> 00:00:01,900\nWorkspace C\n"
    import_subtitle(view,upload,"third.srt",third_raw)
    save_sub_project()
    sub.reload()
    open_library(sub)
    for workspace,title,raw,filename,lang in (
        ("histoviva","CI323 subtitle A",first_raw,"history.srt","fr-FR"),
        ("histoviva","CI323 subtitle B",second_raw,"second.srt","original"),
        ("the_whisker_trio","CI323 subtitle C",third_raw,"third.srt","original"),
    ):
        open_library(sub)
        sub_ws.select_option(workspace)
        expect(sub_ws).to_have_value(workspace)
        card=sub.locator(".nexus-project-card").filter(has_text=title).locator(":scope > button")
        expect(card).to_be_visible()
        if card.get_attribute("aria-pressed")!="true":
            card.click()
        view,editor,upload,language=open_subtitle_editor()
        expect(editor).to_have_value(raw.decode("utf-8").replace("\r\n","\n"))
        expect(language).to_have_value(lang)
        verify_subtitle_export(view,raw,filename)
        open_library(sub)
    print("CI323_SRT_BROWSER_RELOAD_ISOLATION_PASS")
    sub_context.close()
    # CI323 Phase 2: actual exported document, same-origin storage, no external network.
    import re
    sec_context=browser.new_context(accept_downloads=True)
    sec_context.route("https://**/*",lambda route: route.abort())
    sec=sec_context.new_page()
    sec.goto(preview_url)
    open_library(sec)
    sec_ws=sec.get_by_label("Isolated workspace")
    sec_name=sec.get_by_label("New project name")
    shared="CI323 identical title"
    hostile='<img src=x onerror="window.__sbUnexpected=1"> & </script>'
    def new_security_project(workspace,title):
        open_library(sec)
        sec_ws.select_option(workspace)
        expect(sec_ws).to_have_value(workspace)
        expect(sec_name).to_be_enabled()
        sec.get_by_label("Project format").select_option("shorts")
        sec_name.fill(title)
        sec.get_by_role("button",name="Создать независимый проект").click()
        expect(sec.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
        expect(sec.locator(".nexus-project-card").filter(has_text=title).locator(":scope > button")).to_have_attribute("aria-pressed","true")
    def open_security_montage():
        open_studio(sec, "Montage Combine")
        v=sec.get_by_role("group",name="Native Montage Combine")
        expect(v).to_be_visible()
        return v
    def save_security():
        sec.get_by_role("button",name="Сохранить проект",exact=True).click()
        expect(sec.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
        expect(sec.get_by_role("group",name="Native Montage Combine")).to_have_count(0)
    def scenario_bytes(title,order=("alpha","beta")):
        return json.dumps({"project_name":title,"scenes":[{"scene_id":i,"scene_index":n+1,"file_name":i+".mp4","text_overlay":hostile if i=="alpha" else "Second scene","duration":8,"start_time":n*8,"transition":{"type":"fade","duration_sec":0.5}} for n,i in enumerate(order)]},ensure_ascii=False).encode()
    def import_security(v,title,order=("alpha","beta")):
        v.locator('input[type=file][accept=".json,application/json"]:not([aria-label])').set_input_files({"name":"security.json","mimeType":"application/json","buffer":scenario_bytes(title,order)})
        expect(v.locator('input[type="text"][placeholder="Narrative Movie 4K"]')).to_have_value(title)
    documents={}
    def export_storyboard(v,alias):
        with sec.expect_download() as info:
            v.get_by_role("button",name="Скачать интерактивную раскадровку (.html)",exact=False).click()
        with open(info.value.path(),encoding="utf-8") as f:
            raw=f.read()
        key=re.search(r'var storageKey = "([^"]+)";',raw).group(1)
        assert re.fullmatch(r'nexus_sb_v2:(histoviva|the_whisker_trio):[0-9a-f-]{36}',key)
        assert "aether_sb_" not in raw
        url="http://127.0.0.1:8765/story-nexus-studio/ci323-fixture-"+alias+".html"
        documents[url]=raw
        return url,key
    sec_context.route("**/ci323-fixture-*.html",lambda route: route.fulfill(status=200,content_type="text/html; charset=utf-8",body=documents[route.request.url]))
    review=sec_context.new_page()
    def read_storyboard(url):
        review.goto(url)
        expect(review.locator("#sbProgress")).to_have_text("Проверено: 0/2")
        expect(review.locator('script')).to_have_count(1)
    def checkbox(scene):
        return review.locator('input[data-scene-check="'+scene+'"]')
    new_security_project("histoviva",shared)
    v=open_security_montage()
    import_security(v,hostile)
    url_a,key_a=export_storyboard(v,"a")
    read_storyboard(url_a)
    expect(review.locator("h1")).to_have_text(hostile)
    expect(review.locator(".scene-voice p").first).to_have_text(hostile)
    expect(review.locator("img")).to_have_count(0)
    assert review.evaluate("window.__sbUnexpected===undefined")
    policy=review.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute("content")
    assert "default-src 'none'" in policy and "connect-src 'none'" in policy and "'unsafe-inline'" not in policy.split("script-src ")[1].split(";")[0]
    # Test actual browser CSP enforcement with a harmless local sentinel.
    review.evaluate("""() => {const s=document.createElement('script');s.textContent='window.__sbUnexpected=2';document.body.append(s);}""")
    assert review.evaluate("window.__sbUnexpected===undefined")
    assert review.evaluate("""async () => {try{await fetch('/ci323-blocked');return false}catch{return true}}""")
    checkbox("alpha").check()
    expect(review.locator("#sbProgress")).to_have_text("Проверено: 1/2")
    assert review.evaluate("(k)=>JSON.parse(localStorage.getItem(k)).alpha===true",key_a)
    review.reload()
    expect(checkbox("alpha")).to_be_checked()
    expect(checkbox("beta")).not_to_be_checked()
    review.locator("#sbSearch").fill("Second scene")
    expect(review.locator("#scene-1")).not_to_be_visible()
    expect(review.locator("#scene-2")).to_be_visible()
    print("CI323_STORYBOARD_XSS_CSP_BROWSER_PASS")
    save_security()
    # Same title in another workspace: both project identities and review data are independent.
    new_security_project("the_whisker_trio",shared)
    v=open_security_montage()
    import_security(v,hostile)
    url_b,key_b=export_storyboard(v,"b")
    assert key_a!=key_b
    read_storyboard(url_b)
    expect(checkbox("alpha")).not_to_be_checked()
    checkbox("beta").check()
    save_security()
    open_library(sec)
    sec_ws.select_option("histoviva")
    expect(sec_ws).to_have_value("histoviva")
    expect(sec.locator(".nexus-project-card").filter(has_text=shared).locator(":scope > button")).to_have_attribute("aria-pressed","true")
    # Duplicate the project in the same workspace with a different registry title, then give
    # its Montage export the exact same title. The key still cannot collide.
    menu=sec.locator(".nexus-project-card").filter(has_text=shared).locator(".nexus-card-menu")
    menu.locator("summary").click()
    menu.get_by_role("button",name="Дублировать",exact=True).click()
    dialog=sec.get_by_role("dialog",name="Дублировать проект")
    dialog.get_by_role("textbox",name="Название проекта").fill("CI323 independent copy")
    dialog.get_by_role("button",name="Дублировать",exact=True).click()
    copy=sec.locator(".nexus-project-card").filter(has_text="CI323 independent copy")
    expect(copy).to_be_visible()
    copy.locator(":scope > button").click()
    v=open_security_montage()
    expect(v.locator('input[type="text"][placeholder="Narrative Movie 4K"]')).to_have_value(hostile)
    url_c,key_c=export_storyboard(v,"c")
    assert len({key_a,key_b,key_c})==3
    read_storyboard(url_c)
    expect(checkbox("alpha")).not_to_be_checked()
    expect(checkbox("beta")).not_to_be_checked()
    # Duplicate was only read/exported; no draft mutation, so Save is correctly disabled.
    expect(sec.get_by_role("button",name="Сохранить проект",exact=True)).to_be_disabled()
    open_library(sec)
    original_card=sec.locator(".nexus-project-card").filter(has_text=shared)
    original_card.locator(":scope > button").click()
    expect(sec.get_by_role("group",name="Native Montage Combine")).to_have_count(0)
    expect(original_card.locator(":scope > button")).to_have_attribute("aria-pressed","true")
    expect(original_card.locator(":scope > button")).to_be_enabled()
    menu=original_card.locator(".nexus-card-menu")
    # The earlier Duplicate action can leave this details menu open.
    if not menu.evaluate("el => el.open"):
        menu.locator("summary").click()
    expect(menu).to_have_attribute("open","")
    rename=menu.get_by_role("button",name="Переименовать",exact=True)
    expect(rename).to_be_enabled()
    rename.click()
    dialog=sec.get_by_role("dialog",name="Переименовать проект")
    dialog.get_by_role("textbox",name="Название проекта").fill("CI323 renamed original")
    dialog.get_by_role("button",name="Переименовать",exact=True).click()
    expect(sec.locator(".nexus-project-card").filter(has_text="CI323 renamed original")).to_be_visible()
    sec.reload()
    open_library(sec)
    expect(sec.locator(".nexus-project-card").filter(has_text="CI323 renamed original").locator(":scope > button")).to_have_attribute("aria-pressed","true")
    v=open_security_montage()
    import_security(v,"Renamed export",("beta","alpha"))
    url_d,key_d=export_storyboard(v,"d")
    assert key_d==key_a
    review.goto(url_d)
    expect(review.locator("#sbProgress")).to_have_text("Проверено: 1/2")
    expect(checkbox("alpha")).to_be_checked()
    expect(checkbox("beta")).not_to_be_checked()
    assert review.locator("#scene-2 input").get_attribute("data-scene-check")=="alpha"
    review.goto(url_b)
    expect(checkbox("beta")).to_be_checked()
    expect(checkbox("alpha")).not_to_be_checked()
    print("CI323_STORYBOARD_UUID_RELOAD_BROWSER_PASS")
    # Deterministic race: hold actual File.text completion; newer import must win.
    sec.evaluate("""() => {
      window.__ci323OriginalText=File.prototype.text;
      window.__ci323Held={};
      File.prototype.text=function(){
        if(this.name.startsWith('held-'))return new Promise(resolve=>{window.__ci323Held[this.name]=resolve;});
        return window.__ci323OriginalText.call(this);
      };
    }""")
    json_input=v.locator('input[type=file][accept=".json,application/json"]:not([aria-label])')
    json_input.set_input_files({"name":"held-old.json","mimeType":"application/json","buffer":b"{}"})
    sec.wait_for_function("typeof window.__ci323Held['held-old.json']==='function'")
    import_security(v,"Newest JSON")
    sec.evaluate("(data)=>window.__ci323Held['held-old.json'](data)",scenario_bytes("Stale JSON").decode())
    sec.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    expect(v.locator('input[type="text"][placeholder="Narrative Movie 4K"]')).to_have_value("Newest JSON")
    json_input.set_input_files({"name":"held-unmount.json","mimeType":"application/json","buffer":b"{}"})
    sec.wait_for_function("typeof window.__ci323Held['held-unmount.json']==='function'")
    save_security()
    open_library(sec)
    sec.locator(".nexus-project-card").filter(has_text="CI323 independent copy").locator(":scope > button").click()
    v=open_security_montage()
    sec.evaluate("(data)=>window.__ci323Held['held-unmount.json'](data)",scenario_bytes("Wrong project").decode())
    sec.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    expect(v.locator('input[type="text"][placeholder="Narrative Movie 4K"]')).to_have_value(hostile)
    sec.evaluate("() => {File.prototype.text=window.__ci323OriginalText;}")
    print("CI323_SCENARIO_RACE_BROWSER_PASS")
    # Hold metadata callbacks and explicitly deliver stale and current events.
    sec.evaluate("""() => {
      window.__ci323Audio=[];
      window.__ci323Revoked=[];
      const orig=URL.revokeObjectURL;
      URL.revokeObjectURL=function(u){window.__ci323Revoked.push(u);return orig.call(URL,u);};
      window.Audio=function(){
        const a={duration:0,src:'',onloadedmetadata:null,onerror:null,removeAttribute(){this.src='';},load(){}};
        window.__ci323Audio.push(a);return a;
      };
    }""")
    audio_input=v.locator('input[type=file][accept=".mp3,.wav,.aac,.flac,audio/*"]')
    audio_input.set_input_files({"name":"first.wav","mimeType":"audio/wav","buffer":b"first"})
    sec.wait_for_function("window.__ci323Audio.length===1")
    sec.evaluate("() => {window.__ci323OldAudio=window.__ci323Audio[0].onloadedmetadata;window.__ci323FirstUrl=window.__ci323Audio[0].src;}")
    audio_input.set_input_files({"name":"second.wav","mimeType":"audio/wav","buffer":b"second"})
    sec.wait_for_function("window.__ci323Audio.length===2")
    assert sec.evaluate("window.__ci323Revoked.includes(window.__ci323FirstUrl)")
    sec.evaluate("""() => {
      const a=window.__ci323Audio[1];a.duration=23.4;window.__ci323SecondUrl=a.src;a.onloadedmetadata();
      window.__ci323Audio[0].duration=99;window.__ci323OldAudio();
    }""")
    assert sec.evaluate("window.__ci323Revoked.includes(window.__ci323SecondUrl)")
    with sec.expect_download() as info:
        v.get_by_role("button",name="Экспорт JSON",exact=True).click()
    with open(info.value.path(),encoding="utf-8") as f:
        exported=json.load(f)
    assert exported["master_audio"]["file_name"]=="second.wav"
    assert exported["master_audio"]["duration_sec"]==23.4
    print("CI323_AUDIO_RACE_BROWSER_PASS")
    sec_context.close()
    # Cloud candidate UI: isolated, explicit session credentials, exact run correlation.
    cloud_context=browser.new_context()
    cloud=cloud_context.new_page()
    cloud_context.route("https://**/*",lambda route:route.abort())
    cloud.goto(preview_url)
    open_library(cloud)
    def cloud_project(name):
        open_library(cloud)
        cloud.get_by_label("New project name").fill(name)
        cloud.get_by_label("Project format").select_option("shorts")
        cloud.get_by_role("button",name="Создать независимый проект").click()
        expect(cloud.locator(".nexus-project-card").filter(has_text=name).locator(":scope > button")).to_have_attribute("aria-pressed","true")
        expect(cloud.get_by_role("group",name="Native Montage Combine")).to_have_count(0)
        open_studio(cloud, "Montage Combine")
        view=cloud.get_by_role("group",name="Native Montage Combine")
        expect(view).to_be_visible()
        view.locator('input[type=file][accept=".json,application/json"]:not([aria-label])').set_input_files({"name":"cloud.json","mimeType":"application/json","buffer":json.dumps({"project_name":"CloudFixture","scenes":[{"scene_id":"one","file_name":"one.mp4","text_overlay":"Fixture","duration":8,"start_time":0,"transition":{"type":"cut","duration_sec":0}}]}).encode()})
        expect(view.locator('input[type="text"][placeholder="Narrative Movie 4K"]')).to_have_value("CloudFixture")
        # Persist the imported draft before dispatch: opening a module saves dirty drafts and advances revision.
        cloud.get_by_role("button",name="Сохранить проект",exact=True).click()
        expect(view).to_have_count(0)
        expect(cloud.locator(".nexus-header-status")).to_have_attribute("data-state","saved")
        open_library(cloud)
        expect(cloud.locator(".nexus-project-card").filter(has_text=name).locator(":scope > button")).to_have_attribute("aria-pressed","true")
        open_studio(cloud, "Montage Combine")
        expect(view.locator('input[type="text"][placeholder="Narrative Movie 4K"]')).to_have_value("CloudFixture")
        return open_cloud_panel()
    def open_cloud_panel():
        view=cloud.get_by_role("group",name="Native Montage Combine")
        tab=view.locator('[data-v10-tabs="montage"]').get_by_role("button",name="Рендер",exact=True)
        tab.click()
        expect(tab).to_have_attribute("aria-pressed","true")
        panel=view.get_by_role("region",name="Nexus Cloud preflight")
        expect(panel).to_be_visible()
        return panel
    calls=[]
    ids=[]
    statuses={}
    sha="0b62c41f59d7dfc444bda606b567d5db4e9c4972"
    branch="feature/ci323-narrative-identity"
    cors={"access-control-allow-origin":"*","access-control-allow-headers":"authorization,content-type,accept,x-github-api-version","access-control-allow-methods":"GET,POST,OPTIONS"}
    def remote(route):
        request=route.request
        if request.method=="OPTIONS":
            route.fulfill(status=204,headers=cors);return
        assert request.headers.get("authorization")=="Bearer ci323-fixture-token"
        calls.append((request.method,request.url))
        if "/git/ref/heads/" in request.url:
            route.fulfill(json={"object":{"sha":sha}},headers=cors)
        elif request.url.endswith("/dispatches"):
            payload=request.post_data_json["inputs"]
            assert payload["preflight_only"]=="true" and payload["expected_renderer_sha"]==sha
            manifest=json.loads(payload["manifest_payload"])
            assert manifest["gdrive_folder_id"]=="fixture_folder_12345"
            assert "ci323-fixture-token" not in payload["manifest_payload"]
            ids.append(payload["request_id"]);statuses[ids[-1]]="in_progress"
            route.fulfill(status=204,headers=cors)
        elif request.url.endswith("/cancel"):
            assert request.url.endswith("/101/cancel")
            statuses[ids[0]]="completed"
            route.fulfill(status=202,headers=cors)
        else:
            runs=[{"id":999,"display_title":"Unrelated","head_sha":sha,"head_branch":branch,"event":"workflow_dispatch","status":"in_progress"}]
            for i,rid in enumerate(ids):
                runs.append({"id":101+i,"display_title":"Nexus narrative "+rid,"head_sha":sha,"head_branch":branch,"event":"workflow_dispatch","status":statuses[rid],"conclusion":"cancelled" if statuses[rid]=="completed" else None})
            route.fulfill(json={"workflow_runs":runs},headers=cors)
    cloud_context.route("https://api.github.com/repos/ZermeXX/story-nexus-render/**",remote)
    drive_scope={}
    def drive_metadata(route):
        if route.request.method=="OPTIONS":
            route.fulfill(status=204,headers=cors);return
        assert route.request.headers.get("authorization")=="Bearer ci323-drive-fixture"
        route.fulfill(json={"id":"fixture_folder_12345","mimeType":"application/vnd.google-apps.folder","trashed":False,"capabilities":{"canListChildren":True},"appProperties":drive_scope},headers=cors)
    cloud_context.route("https://www.googleapis.com/drive/v3/files/**",drive_metadata)
    panel=cloud_project("Cloud A")
    expect(panel.get_by_role("button",name="Cancel exact run")).to_be_disabled()
    def submit(panel):
        drive_scope.update(nexusProjectId=panel.get_attribute("data-project-id"),nexusWorkspaceId=panel.get_attribute("data-workspace-id"))
        panel.get_by_label("Narrative session token").fill("ci323-fixture-token")
        panel.get_by_label("Narrative Drive token").fill("ci323-drive-fixture")
        panel.get_by_label("Narrative Drive folder").fill("fixture_folder_12345")
        panel.get_by_role("button",name="Start narrative preflight").click()
        expect(panel.get_by_label("Narrative request ID")).to_be_visible()
        expect(panel.get_by_label("Narrative session token")).to_have_value("")
        expect(panel.get_by_role("button",name="Refresh exact run")).to_be_enabled()
        panel.get_by_role("button",name="Refresh exact run").click()
        expect(panel.get_by_label("Narrative task state")).to_have_text("Confirmed: in_progress")
    submit(panel)
    expect(panel.get_by_role("link",name="Run 101")).to_be_visible()
    rid=panel.get_by_label("Narrative request ID").inner_text()
    # Reload the saved revision; only identity is recovered, never credentials.
    cloud.reload()
    open_library(cloud)
    expect(cloud.locator(".nexus-project-card").filter(has_text="Cloud A").locator(":scope > button")).to_have_attribute("aria-pressed","true")
    open_studio(cloud, "Montage Combine")
    panel=open_cloud_panel()
    expect(panel.get_by_label("Narrative request ID")).to_have_text(rid)
    expect(panel.get_by_label("Narrative task state")).to_have_text("Reauthorize to recover exact run")
    expect(panel.get_by_label("Narrative session token")).to_have_value("")
    panel.get_by_label("Narrative session token").fill("ci323-fixture-token")
    panel.get_by_role("button",name="Recover exact run").click()
    expect(panel.get_by_role("link",name="Run 101")).to_be_visible()
    assert len(ids)==1
    print("CI323_CLOUD_RECOVERY_BROWSER_PASS")
    panel.get_by_role("button",name="Cancel exact run").click()
    expect(panel.get_by_label("Narrative task state")).to_have_text("Cancellation accepted; awaiting confirmation")
    panel.get_by_role("button",name="Refresh exact run").click()
    expect(panel.get_by_label("Narrative task state")).to_have_text("Completed: cancelled")
    assert not any("/999/cancel" in url for _,url in calls)
    assert "ci323-fixture-token" not in cloud.evaluate("JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)])")
    print("CI323_CLOUD_EXACT_CANCEL_BROWSER_PASS")
    open_library(cloud)
    panel=cloud_project("Cloud B")
    expect(panel.get_by_label("Narrative task")).to_have_count(0)
    submit(panel)
    expect(panel.get_by_role("link",name="Run 102")).to_be_visible()
    assert len(set(ids))==2
    open_library(cloud)
    cloud.locator(".nexus-project-card").filter(has_text="Cloud A").locator(":scope > button").click()
    open_studio(cloud, "Montage Combine")
    panel=open_cloud_panel()
    expect(panel.get_by_label("Narrative request ID")).to_have_text(ids[0])
    expect(panel.get_by_label("Narrative task state")).to_have_text("Reauthorize to recover exact run")
    expect(panel.get_by_label("Narrative session token")).to_have_value("")
    expect(panel.get_by_role("button",name="Cancel exact run")).to_be_disabled()
    print("CI323_CLOUD_PROJECT_SCOPE_BROWSER_PASS")
    open_library(cloud)
    panel=cloud_project("Cloud Security")
    # Negative Drive fixtures: independent metadata, not derived from submitted values.
    def fill_credentials(panel):
        panel.get_by_label("Narrative session token").fill("ci323-fixture-token")
        panel.get_by_label("Narrative Drive token").fill("ci323-drive-fixture")
        panel.get_by_label("Narrative Drive folder").fill("fixture_folder_12345")
    drive_scope.update(nexusProjectId=panel.get_attribute("data-project-id"),nexusWorkspaceId=panel.get_attribute("data-workspace-id"))
    cloud_context.unroute("https://www.googleapis.com/drive/v3/files/**",drive_metadata)
    negative={"status":403,"properties":dict(drive_scope)}
    def denied_drive(route):
        if route.request.method=="OPTIONS":
            route.fulfill(status=204,headers=cors);return
        route.fulfill(status=negative["status"],json={"id":"fixture_folder_12345","mimeType":"application/vnd.google-apps.folder","trashed":False,"capabilities":{"canListChildren":True},"appProperties":negative["properties"]},headers=cors)
    cloud_context.route("https://www.googleapis.com/drive/v3/files/**",denied_drive)
    before_calls=len(calls)
    for status in (401,403,404):
        negative["status"]=status
        fill_credentials(panel)
        panel.get_by_role("button",name="Start narrative preflight").click()
        expect(panel.get_by_text("Drive authorization or folder scope rejected",exact=True)).to_be_visible()
        expect(panel.get_by_role("button",name="Start narrative preflight")).to_be_enabled()
        expect(panel.get_by_label("Narrative task")).to_have_count(0)
        assert len(calls)==before_calls
    print("CI323_CLOUD_DRIVE_DENIED_BROWSER_PASS")
    negative["status"]=200
    for properties in ({"nexusProjectId":"11111111-1111-4111-8111-111111111111","nexusWorkspaceId":drive_scope["nexusWorkspaceId"]},{"nexusProjectId":drive_scope["nexusProjectId"],"nexusWorkspaceId":"wrong-workspace"}):
        negative["properties"]=properties
        fill_credentials(panel)
        panel.get_by_role("button",name="Start narrative preflight").click()
        expect(panel.get_by_text("Drive authorization or folder scope rejected",exact=True)).to_be_visible()
        expect(panel.get_by_role("button",name="Start narrative preflight")).to_be_enabled()
        expect(panel.get_by_label("Narrative task")).to_have_count(0)
        assert len(calls)==before_calls
    print("CI323_CLOUD_DRIVE_UUID_TAMPER_BROWSER_PASS")
    cloud_context.unroute("https://www.googleapis.com/drive/v3/files/**",denied_drive)
    cloud_context.route("https://www.googleapis.com/drive/v3/files/**",drive_metadata)
    # Hold the actual fetch promise, deliberately ignoring AbortSignal, then release it.
    cloud.evaluate("""() => {
      const original=window.fetch;
      window.__cloudHeld={};window.__cloudReleased=[];
      window.fetch=function(url,init){
        const target=String(url);
        if(target.includes('/git/ref/heads/') && !window.__cloudHeld.ref){
          return new Promise(resolve=>{window.__cloudHeld.ref=()=>{window.__cloudReleased.push('ref');resolve(new Response(JSON.stringify({object:{sha:'0b62c41f59d7dfc444bda606b567d5db4e9c4972'}}),{status:200}));};});
        }
        return original.call(this,url,init);
      };
    }""")
    fill_credentials(panel)
    panel.get_by_role("button",name="Start narrative preflight").click()
    cloud.wait_for_function("typeof window.__cloudHeld.ref==='function'")
    expect(panel.get_by_label("Narrative request ID")).to_be_visible()
    panel.get_by_role("button",name="Clear local tracking").click()
    expect(panel.get_by_label("Narrative task")).to_have_count(0)
    expect(panel.get_by_role("button",name="Start narrative preflight")).to_be_enabled()
    cloud.evaluate("() => window.__cloudHeld.ref()")
    cloud.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    assert cloud.evaluate("window.__cloudReleased.includes('ref')")
    assert len(ids)==2
    expect(panel.get_by_label("Narrative task")).to_have_count(0)
    submit(panel)
    expect(panel.get_by_role("link",name="Run 103")).to_be_visible()
    current_id=ids[-1]
    # Deliver a stale poll result after leaving the project.
    cloud.evaluate("""() => {
      const original=window.fetch;
      window.fetch=function(url,init){
        if(String(url).includes('/runs?')&&!window.__cloudHeld.poll){
          return new Promise(resolve=>{window.__cloudHeld.poll=(body)=>{window.__cloudReleased.push('poll');resolve(new Response(JSON.stringify(body),{status:200}));};});
        }
        return original.call(this,url,init);
      };
    }""")
    panel.get_by_role("button",name="Refresh exact run").click()
    cloud.wait_for_function("typeof window.__cloudHeld.poll==='function'")
    open_library(cloud)
    cloud.locator(".nexus-project-card").filter(has_text="Cloud A").locator(":scope > button").click()
    open_studio(cloud, "Montage Combine")
    panel=open_cloud_panel()
    expect(panel.get_by_label("Narrative request ID")).to_have_text(ids[0])
    cloud.evaluate("(body)=>window.__cloudHeld.poll(body)",{"workflow_runs":[{"id":103,"display_title":"Nexus narrative "+current_id,"head_sha":sha,"head_branch":branch,"event":"workflow_dispatch","status":"completed","conclusion":"success"}]})
    cloud.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    expect(panel.get_by_label("Narrative request ID")).to_have_text(ids[0])
    expect(panel.get_by_label("Narrative task state")).to_have_text("Reauthorize to recover exact run")
    expect(panel.get_by_role("link",name="Run 103")).to_have_count(0)
    expect(panel.get_by_role("button",name="Cancel exact run")).to_be_disabled()
    print("CI323_CLOUD_DELAYED_API_BROWSER_PASS")
    cloud_context.close()
    main_context.close()
    browser.close()
    print("BROWSER_UI_ISOLATION_PASS")
