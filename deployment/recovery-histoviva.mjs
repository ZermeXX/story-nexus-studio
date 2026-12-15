import {runHistovivaMasterUI} from './histoviva-master-ui.mjs';
import {runHistovivaMasterStorage} from './histoviva-master-storage.mjs';
import {runHistovivaPcmMedia} from './histoviva-pcm-media.mjs';
import {runHistovivaPcmMemory} from './histoviva-pcm-memory.mjs';
import {runHistovivaPcmMemorySameDocument} from './histoviva-pcm-memory-same-document.mjs';
import {chromium} from 'playwright';
import {runHistovivaVoiceInput} from './histoviva-voice-input.mjs';
import {runHistovivaContract} from './histoviva-contract.mjs';
const browser=await chromium.launch();
let failed=false;
try{
 for(const run of [runHistovivaVoiceInput,runHistovivaContract,runHistovivaMasterStorage,runHistovivaMasterUI,runHistovivaPcmMedia]){
  try{await run(browser)}catch(e){failed=true;console.error(e)}
 }
}finally{await browser.close()}
try{await runHistovivaPcmMemory()}catch(e){failed=true;console.error(e)}
try{await runHistovivaPcmMemorySameDocument()}catch(e){failed=true;console.error(e)}
if(failed)process.exitCode=1;
