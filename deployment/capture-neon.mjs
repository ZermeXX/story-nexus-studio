import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('screenshots',{recursive:true});
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1600,height:1000}});
const results=[];
const studios=['Script','Voice','Art','Montage','Cover','Growth'];
try {
  await page.goto('http://127.0.0.1:4173');
  await page.getByLabel('New project name',{exact:true}).waitFor();
  const icons=await page.evaluate(async()=>{
    return Promise.all(['help','export','storage','ai-models','settings'].map(async name=>{
      const image=new Image(); const base=new URL(document.querySelector('link[rel="icon"]').href); image.src=new URL('premium-neon/'+name+'.png',base).href;
      try{await image.decode();return {name,loaded:true,width:image.naturalWidth,height:image.naturalHeight};}
      catch{return {name,loaded:false};}
    }));
  });
  await writeFile('screenshots/icons.json',JSON.stringify(icons,null,2));
  if(icons.some(i=>!i.loaded))throw new Error('Original PNG decode failed');
  await page.screenshot({path:'screenshots/home.png',fullPage:true});
  for(const [workspace,format,name,modules] of [
    ['histoviva','video','HISTOVIVA CI Preview',studios],
    ['the_whisker_trio','video','The Whisker Trio CI Preview',studios],
    ['the_whisker_trio','ambient','The Whisker Trio Ambient CI Preview',['Ambient']]
  ]){
    try {
      await page.getByLabel('Isolated workspace',{exact:true}).selectOption(workspace);
      await page.getByLabel('Project format',{exact:true}).selectOption(format);
      await page.getByLabel('New project name',{exact:true}).fill(name);
      await page.getByRole('button',{name:/Create isolated project|Создать независимый проект/}).click();
      await page.locator('.nexus-header-context strong').filter({hasText:name}).waitFor();
      for(const studio of modules){
        try {
          const button=page.locator('button[title="Nexus '+studio+'"]');
          await button.focus();
          await page.keyboard.press('Tab');
          const forward=await button.evaluate(el=>document.activeElement!==document.body&&document.activeElement!==el);
          await page.keyboard.press('Shift+Tab');
          const returned=await button.evaluate(el=>el===document.activeElement);
          if(!forward||!returned)throw new Error('Keyboard focus roundtrip failed: '+studio);
          await page.keyboard.press('Enter');
          await page.waitForFunction(s=>document.querySelector('button[title="Nexus '+s+'"]')?.getAttribute('aria-pressed')==='true',studio);
          await page.screenshot({path:'screenshots/'+workspace+'-'+format+'-'+studio+'.png',fullPage:true});
          const layout=await page.evaluate(()=>{
            const el=document.querySelector('.nexus-workspace-content > fieldset');
            const rect=el?.getBoundingClientRect();
            return {pageHeight:document.documentElement.scrollHeight,viewportHeight:innerHeight,studioTop:rect?Math.round(rect.top+scrollY):null,studioHeight:rect?Math.round(rect.height):null,horizontalOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
          });
          results.push({name,studio,status:'captured',layout,keyboard:{tab:forward,shiftTab:returned,enter:true}});
          console.log(JSON.stringify({name,studio,layout}));
        }catch(e){results.push({name,studio,status:'failed',error:String(e)});}
      }
    }catch(e){results.push({name,status:'failed',error:String(e)});}
  }
}catch(e){results.push({status:'failed',error:String(e)});}
finally{await browser.close();await writeFile('screenshots/report.json',JSON.stringify(results,null,2));}
if(results.length!==13||results.some(r=>r.status==='failed'))process.exitCode=1;
