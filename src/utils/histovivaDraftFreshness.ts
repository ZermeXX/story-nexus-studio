// Read-only, fail-closed draft guard. Never grants persistence authority.
export async function checkDraftFreshness<T>(read:()=>Promise<T>,matches:(value:T)=>boolean,timeoutMs=3000):Promise<boolean>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([Promise.resolve().then(read).then(matches),new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs)})])===true}
 catch{return false}finally{if(timer!==undefined)clearTimeout(timer)}
}
