export const model='@cf/ibm-granite/granite-4.0-h-micro';
export function reserveNeurons(id:string,output:number):number{
 if(id!==model||!Number.isSafeInteger(output)||output<1||output>128)throw Error('UNSUPPORTED_ROUTE');
 // Reserve entire documented context for input, not a heuristic token count.
 return Math.ceil((131000*1542+output*10158)/1000000);
}
export async function disabledCloudflareTransport():Promise<never>{throw Error('CLOUDFLARE_DISABLED');}
