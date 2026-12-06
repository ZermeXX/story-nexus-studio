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
