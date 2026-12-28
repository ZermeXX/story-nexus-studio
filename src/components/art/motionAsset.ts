import {inspectHeader} from './assetHeader';
import {motionAsset,type MotionAsset} from '../../utils/nexusMotion';
import {verifyAssetIntegrity,validateProvenance} from './assetMetadata';
import type {VisualAsset} from './visualAssets';

/** Explicit handoff only; does not transfer library blobs or another project's state. */
export async function motionAssetFromLibrary(asset:VisualAsset):Promise<MotionAsset>{
 const m=asset.metadata;
 if(!m?.provenance||m.provenance.sourceType==='unknown'||!m.provenance.license.trim()||(!m.provenance.sourceUrl.trim()&&!m.provenance.author.trim()))
  throw new Error('Nexus Motion: first record source and license in the asset inspector');
 validateProvenance(m.provenance);
 await verifyAssetIntegrity(asset);
 const [width,height]=inspectHeader(new Uint8Array(await asset.file.slice(0,1024*1024).arrayBuffer()),asset.file.type);
 if(!['image/jpeg','image/png'].includes(asset.file.type)||width!==asset.width||height!==asset.height||width*9!==height*16)
  throw new Error('Nexus Motion: use a 16:9 JPG or transparent PNG');
 return motionAsset({file_name:asset.file.name,sha256:m.sha256});
}
