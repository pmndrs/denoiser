import fs from 'fs';
const ev=JSON.parse(fs.readFileSync(process.argv[2])).def, O='C:/dev/sprint-work/jb/outputs/pt-sponza-white-still-jitter/', C='C:/dev/pt-shootout/captures/pt-sponza-white-still-jitter/';
const f32=p=>{const b=fs.readFileSync(p);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))};
const fd=f=>'frame_'+String(f).padStart(4,'0');const man=JSON.parse(fs.readFileSync(C+'capture.json'));const W=man.width,H=man.height;
const cells=new Set(Object.entries(ev).filter(([f])=>+f>=16).flatMap(([,v])=>v.map(x=>x[0]+','+x[1])));
const D=1280/W,px=[];for(const c of cells){const [x,y]=c.split(',').map(Number);for(let j=0;j<8/D;j++)for(let i=0;i<8/D;i++)px.push((y*8/D+j)*W+x*8/D+i)}
const lum=(a,list)=>{const ch=Math.round(a.length/(W*H));let s=0;const L=i=>ch<3?a[i]:.2126*a[ch*i]+.7152*a[ch*i+1]+.0722*a[ch*i+2];if(list){for(const i of list)s+=L(i);return s/list.length}for(let i=0;i<W*H;i++)s+=L(i);return s/(W*H)};
const fs_=[0,1,2,4,6,8,12,16,20,24,32,40,48,63];console.log(W,H,'ramp cells',cells.size,'px',px.length);console.log('frame',fs_.join(' '));
const row=(n,p)=>{const A=[],B=[];for(const f of fs_){const q=p(f);if(!fs.existsSync(q)){A.push('-');B.push('-');continue}const a=f32(q);A.push(lum(a,px).toFixed(4));B.push(lum(a).toFixed(3))}console.log(n,'RAMP',A.join(' '));console.log(n,'ALL ',B.join(' '))};
row('input',f=>C+fd(f)+'/diffuse.f32');row('ref',f=>C+fd(f)+'/diffuse_ref.f32');
for(const a of ['asvgf-final--svgf-auto','def','ff','jgfn','nolag','nostab','nrd-relax'])row(a,f=>O+a+'/'+fd(f)+'/diffuse.f32');
