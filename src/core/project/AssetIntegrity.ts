import type {ProjectStorage} from '../../utils/projectStorage';
import type {ProjectScope} from '../../utils/workspaceProjectContext';
export async function verifyAssets(storage:ProjectStorage,scope:ProjectScope,expectedIds:string[]=[]){
 const assets=await storage.listAssets(scope.workspaceId,scope.projectId);
 const issues:string[]=[];
 for(const id of new Set([...expectedIds,...assets.map(a=>a.assetId)])){
  try{if(!await storage.getAsset(scope.workspaceId,scope.projectId,id))issues.push(id);}catch{issues.push(id);}
 }
 return issues;
}
