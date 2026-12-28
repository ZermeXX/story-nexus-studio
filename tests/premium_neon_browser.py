"""Real Premium Neon library navigation; no bypass of application state."""
from playwright.sync_api import expect

def library_button(page):
    return page.locator(".nexus-header-actions").get_by_role("button", name="Библиотека проектов", exact=True)

def open_library(page):
    library_button(page).click()
    expect(page.get_by_label("New project name")).to_be_visible()

def assert_isolated_preferences(entries):
    # The unified shell reads the channel and sets its Russian display preference
    # on mount. No production draft, credential or session-storage access is allowed.
    allowed = {
        ("local", "aether_v9_workspace_selection", "getItem"),
        ("local", "story-nexus.ui-language.v1", "getItem"),
        ("local", "story-nexus.ui-language.v1", "setItem"),
        ("local", "story-nexus.ui-navigation.v1", "getItem"),
        ("local", "story-nexus.ui-navigation.v1", "setItem"),
    }
    assert all((e["area"], e["key"], e["method"]) in allowed for e in entries), [
        {"area": e["area"], "key": e["key"], "method": e["method"]} for e in entries
        if (e["area"], e["key"], e["method"]) not in allowed
    ]

STUDIOS = {"VerbaFlow": "Script", "Voice Studio": "Voice", "Image Art Editor": "Art", "Montage Combine": "Montage", "Thumbnail Studio": "Cover", "YouTube SEO": "Growth", "Loop settings": "Ambient"}

def studio_button(page, name):
    return page.locator('.neon-dashboard-nav').locator('button[title="Nexus '+STUDIOS[name]+'"]')

def open_studio(page, name):
    # Select an existing project from the actual library before entering a scoped editor.
    button = studio_button(page, name)
    expect(button).to_be_enabled()
    button.click()
    panel = "Scoped Loop settings" if name == "Loop settings" else "Native "+name
    expect(page.locator('fieldset[aria-label="'+panel+'"]')).to_be_visible()

def open_shared_fields(page):
    open_studio(page, "VerbaFlow")
    details = page.locator("details").filter(has=page.locator("summary", has_text="Общие поля проекта"))
    if not details.evaluate("el => el.open"):
        details.locator("summary").click()
    expect(page.get_by_label("Сценарий VerbaFlow", exact=True)).to_be_visible()

def script_field(page):
    # Native Script source is editable; the shared field is disabled in a native module.
    return page.get_by_label("Nexus Script source text", exact=True)

def assert_ndq_shell_geometry(page):
    """Verify the real compiled Premium Neon cascade, not CSS source strings."""
    trigger = page.locator(".nexus-help-trigger:visible").first
    field = page.get_by_label("Project format")
    expect(trigger).to_be_visible()
    expect(field).to_be_visible()
    # The existing shared token must control both button dimensions and form height.
    # Restore the temporary style even if an assertion fails.
    def geometry():
        return page.evaluate("""() => {
          const help = [...document.querySelectorAll('.nexus-help-trigger')].find(e => e.getClientRects().length);
          const select = document.querySelector('select[aria-label="Project format"]');
          const picker = document.querySelector('.nexus-project-picker');
          const hs = getComputedStyle(help), fs = getComputedStyle(select), ps = getComputedStyle(picker);
          return {width:hs.width, height:hs.height, minHeight:fs.minHeight, radius:ps.borderTopLeftRadius};
        }""")
    baseline = geometry()
    assert baseline == {"width":"44px","height":"44px","minHeight":"44px","radius":"12px"}, baseline
    page.evaluate("document.documentElement.style.setProperty('--studio-touch-height', '46px')")
    try:
        changed = geometry()
        assert changed == {"width":"46px","height":"46px","minHeight":"46px","radius":"12px"}, changed
    finally:
        page.evaluate("document.documentElement.style.removeProperty('--studio-touch-height')")
    assert geometry() == baseline
    print("NDQ_PREMIUM_NEON_CASCADE_PASS", page.viewport_size, flush=True)
