import ts from 'typescript';
import {readdirSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,relative} from 'node:path';
const root=process.cwd();
function walk(dir:string):string[]{return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);}
const paths=walk(join(root,'src')).filter(p=>/\.[jt]sx?$/.test(p)).sort();
const config=ts.readConfigFile(join(root,'tsconfig.json'),ts.sys.readFile);
const options=ts.parseJsonConfigFileContent(config.config,ts.sys,root).options;
const modules=paths.map(p=>{
 const source=readFileSync(p,'utf8'),sf=ts.createSourceFile(p,source,ts.ScriptTarget.Latest,true);
 const imports=ts.preProcessFile(source,true,true).importedFiles.map(i=>({specifier:i.fileName,resolved:ts.resolveModuleName(i.fileName,p,options,ts.sys).resolvedModule?.resolvedFileName}));
 const findings:{line:number;kind:string}[]=[];
 const pattern=/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|GoogleGenAI|Worker|importScripts|postMessage|eval|Function)\b|https?:\/\/|\b(src|href|action)\s*=/g;
 source.split('\n').forEach((line,i)=>{for(const m of line.matchAll(pattern))findings.push({line:i+1,kind:m[1]||'url-or-resource'});});
 return {path:relative(root,p),imports:imports.map(i=>({specifier:i.specifier,resolved:i.resolved?relative(root,i.resolved):null})),findings};
});
const map=new Map(modules.map(m=>[m.path,m]));
const closure=(entry:string)=>{const seen=new Set<string>();function visit(p:string){if(seen.has(p))return;seen.add(p);for(const i of map.get(p)?.imports??[])if(i.resolved&&map.has(i.resolved))visit(i.resolved);}visit(entry);return [...seen].sort();};
const studios=['Script','Ambient','Cover','Art','Voice','Montage','Growth'].map(name=>({name,entry:'src/App.tsx',reachable:closure('src/App.tsx'),scope:'shared app conservative superset'}));
mkdirSync('reports/v1.1',{recursive:true});writeFileSync('reports/v1.1/dependency-audit.json',JSON.stringify({schema:1,complete:false,method:'static import resolution and lexical network indicators; manual review and package internals pending',modules,studios},null,2));
console.log('Scanned',modules.length,'source modules');
