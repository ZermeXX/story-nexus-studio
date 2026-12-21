import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legacyExtras} from '../src/utils/legacyExtras';
test('global Cover style survives scoped save/restore; individual style overrides are stripped',()=>{
 const style={fill:'#123456',text:'#fedcba',border:'#abcdef',opacity:62,borderWidth:4,iconColor:'#abcdef',iconScalePct:120,font:'serif',fontScale:120,radius:14,gradient:true,gradientEnd:'#112233',iconSide:'right'};
 const slot={badgeStyle:style,badgeScalePct:110,badgeAppearances:{history:{label:' HISTORY ',iconId:'crown',fill:'#998877',font:'mono',opacity:5}}};
 const p=legacyExtras({thumbnails:{A:slot,B:slot,C:slot}});
 for(const id of ['A','B','C'] as const){
  assert.deepEqual(p.thumbnails?.[id]?.badgeStyle,style);
  assert.deepEqual(p.thumbnails?.[id]?.badgeAppearances,{history:{label:' HISTORY ',iconId:'crown'}});
 }
 assert.deepEqual(legacyExtras(JSON.parse(JSON.stringify(p))),p);
 assert.throws(()=>legacyExtras({thumbnails:{A:{badgeStyle:{font:'external'}}}}));
});
