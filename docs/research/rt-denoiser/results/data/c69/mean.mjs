// mean.mjs <capture> <outputs dir> <frames> <arms>: mean diffuse value per frame
import {readBuffer,readF32,frameDir,readManifest} from '../../../../../../tools/rt-capture/lib/capture.mjs';
const [,,c,o,fr,arms]=process.argv;const mean=a=>{let s=0;for(const v of a)s+=v;return s/a.length};
console.log(c.split('/').pop());for(const a of ['ref','raw',...arms.split(',')])console.log(a.padEnd(14),fr.split(',').map(f=>f+':'+mean(a==='ref'?readBuffer(c,+f,'diffuse_ref'):a==='raw'?readBuffer(c,+f,'diffuse'):readF32(o+'/'+a+'/'+frameDir(+f)+'/diffuse.f32')).toFixed(4)).join('  '));
