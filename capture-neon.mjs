import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('screenshots',{recursive:true});
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1600,height:1000}});
const results=[];
try {
  for(let i=0;i<30;i++){try{await page.goto('http://127.0.0.1:4173');break;}catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,1000));}}
  await page.screenshot({path:'screenshots/home.png',fullPage:true});
  // Requires a real active project; do not fabricate successful studio captures.
  for(const name of ['Script','Voice','Art','Montage','Ambient','Cover','Growth']){
    try{
      const button=page.locator(`button[title="Nexus ${name}"]`);
      await button.click({timeout:5000});
      await page.waitForTimeout(500);
      if(await button.getAttribute('aria-pressed')!=='true')throw Error('Studio not active');
      await page.screenshot({path:`screenshots/${name}.png`,fullPage:true});
      results.push({name,status:'captured'});
    }catch(e){results.push({name,status:'failed',error:String(e)});}
  }
}finally{await browser.close();await writeFile('screenshots/report.json',JSON.stringify(results,null,2));}
if(results.some(r=>r.status==='failed'))process.exitCode=1;
