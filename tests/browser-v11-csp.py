from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
class BaseHandler(SimpleHTTPRequestHandler):
    def translate_path(self,path):
        if path.startswith('/story-nexus-studio/'):
            path=path[len('/story-nexus-studio'):]
        return super().translate_path(path)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(BaseHandler,directory='dist'))
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch()
        page=browser.new_page()
        page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(f'http://127.0.0.1:{server.server_port}/') else route.abort())
        page.goto(f'http://127.0.0.1:{server.server_port}/story-nexus-studio/')
        assert page.locator('#root').count()==1
        page.wait_for_function("document.querySelector('#root').childElementCount > 0")
        assert page.locator('meta[http-equiv="Content-Security-Policy"]').count()==1
        result=page.evaluate("""async () => {const violations=[];document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));try{await fetch('http://127.0.0.1:1/probe')}catch{};await new Promise(r=>setTimeout(r,200));return violations;}""")
        assert 'connect-src' in result, result
        for name,studio in [('Script','verbaflow'),('Voice','voice'),('Art','art'),('Montage','combine'),('Ambient','loop'),('Cover','thumb'),('Growth','seo')]:
            button=page.locator('button[title="Nexus '+name+'"]')
            button.click()
            hero=page.locator('.neon-hero[data-studio="'+studio+'"]')
            hero.wait_for()
            page.wait_for_function("""s => {const img=document.querySelector('.neon-hero[data-studio="'+s+'"] img');return img && img.complete && img.naturalWidth>0}""",arg=studio)
        result=page.evaluate("""async () => {
          let fetchBlocked=false,xhrBlocked=false;
          try{await fetch('https://example.invalid/probe')}catch(e){fetchBlocked=e.message==='EXTERNAL_NETWORK_DISABLED'}
          try{new XMLHttpRequest().open('GET','https://example.invalid/probe')}catch(e){xhrBlocked=e.message==='EXTERNAL_NETWORK_DISABLED'}
          return {fetchBlocked,xhrBlocked};
        }""")
        assert result=={'fetchBlocked':True,'xhrBlocked':True},result
        browser.close()
finally:
    server.shutdown()
