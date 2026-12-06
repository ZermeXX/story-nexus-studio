"""Serve the real production build under a renamed Pages subdirectory and exercise the shell."""
import os
import sys
import tempfile
import threading
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

def check(url):
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        errors = []
        assets = {"script": [], "stylesheet": []}
        origin = urlsplit(url).netloc
        def response(r):
            kind = r.request.resource_type
            if urlsplit(r.url).netloc == origin and kind in assets:
                assets[kind].append((r.url, r.status))
        page.on("response", response)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("requestfailed", lambda r: errors.append("Asset request failed: " + r.url) if urlsplit(r.url).netloc == origin and r.resource_type in assets else None)
        # Prevent accidental dispatch or writes; this test only exercises UI.
        page.route("https://api.github.com/**", lambda route: route.abort() if route.request.method != "GET" else route.continue_())
        page.goto(url, wait_until="load", timeout=60000)
        expect(page.locator("#tab-combine")).to_be_visible(timeout=30000)
        for tab, view in [("combine", "combine"), ("loop", "loop")]:
            page.locator("#tab-" + tab).click()
            panel = page.locator("#view-" + view)
            expect(panel).to_be_visible()
            selector = panel.get_by_label("Хранилище результата", exact=True)
            expect(selector).to_have_value("drive")
            selector.select_option("blomp")
            bucket = panel.get_by_label("Bucket / папка Blomp", exact=True)
            expect(bucket).to_be_visible()
            bucket.fill("bucket/Histoviva/Exports")
            selector.select_option("drive")
            expect(bucket).to_have_count(0)
        assert not errors, errors
        for kind, responses in assets.items():
            assert responses, "Missing " + kind
            assert all(200 <= status < 400 for _, status in responses), responses
            print(kind, responses)
        print("PRODUCTION_UI_PASS", url)
        browser.close()

if __name__ == "__main__":
    if len(sys.argv) > 1:
        check(sys.argv[1])
    else:
        with tempfile.TemporaryDirectory() as root:
            (Path(root) / "renamed-studio").symlink_to(Path("dist").resolve(), target_is_directory=True)
            handler = partial(SimpleHTTPRequestHandler, directory=root)
            with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
                threading.Thread(target=server.serve_forever, daemon=True).start()
                try:
                    check(f"http://127.0.0.1:{server.server_port}/renamed-studio/?smoke=1")
                finally:
                    server.shutdown()
