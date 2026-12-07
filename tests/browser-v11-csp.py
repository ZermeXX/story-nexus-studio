from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='dist'))
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch()
        page=browser.new_page()
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        assert page.locator('meta[http-equiv="Content-Security-Policy"]').count()==1
        result=page.evaluate("""async () => {const violations=[];document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));try{await fetch('http://127.0.0.1:1/probe')}catch{};await new Promise(r=>setTimeout(r,200));return violations;}""")
        assert 'connect-src' in result, result
        browser.close()
finally:
    server.shutdown()
