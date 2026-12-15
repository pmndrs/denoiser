// CPU copy of despikePass on a still capture: how much light the clamp lets through, per frame, with young-history variants
import fs from 'fs';
const ev=JSON.parse(fs.readFileSync(process.argv[2])).def,C='C:/dev/pt-shootout/captures/pt-sponza-white-still-jitter/';
const rd=p=>{const b=fs.readFileSync(p);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))};
const W=640,H=360,N=W*H,K=16,fd=f=>'frame_'+String(f).padStart(4,'0');
const inCell=new Uint8Array(N);for(const c of new Set(Object.entries(ev).filter(([f])=>+f>=16).flatMap(([,v])=>v.map(x=>x[0]+','+x[1])))){const [x,y]=c.split(',').map(Number);for(let j=0;j<4;j++)for(let i=0;i<4;i++)inCell[(y*4+j)*W+x*4+i]=1}
const V={'now':{},'cut8 young':{cut:8},'9x9 young':{r:4},'9x9+cut8 young':{r:4,cut:8},'17x17 young':{r:8},'no clamp young':{cut:1}};
const st={};for(const k in V)st[k]={m1:new Float64Array(N),m2:new Float64Array(N),out:[],peak:[]};
const F=48,YOUNG=16;const lum=new Float64Array(N);const raw=[],rawPk=[];
const I1=new Float64Array((W+1)*(H+1)),I2=new Float64Array((W+1)*(H+1));
for(let f=0;f<F;f++){const a=rd(C+fd(f)+'/diffuse.f32'),ch=a.length/N;for(let i=0;i<N;i++){const l=.2126*a[ch*i]+.7152*a[ch*i+1]+.0722*a[ch*i+2];lum[i]=l>0&&l<3e38?l:0}
 for(let y=0;y<H;y++){let r1=0,r2=0;for(let x=0;x<W;x++){const v=lum[y*W+x];r1+=v;r2+=v*v;I1[(y+1)*(W+1)+x+1]=I1[y*(W+1)+x+1]+r1;I2[(y+1)*(W+1)+x+1]=I2[y*(W+1)+x+1]+r2}}
 const box=(x,y,r,l)=>{const x0=Math.max(0,x-r),x1=Math.min(W-1,x+r)+1,y0=Math.max(0,y-r),y1=Math.min(H-1,y+r)+1,n=(x1-x0)*(y1-y0)-1;const s=I=>I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0];const s1=(s(I1)-l)/n,s2=(s(I2)-l*l)/n;return s1+K*Math.sqrt(Math.max(s2-s1*s1,0))};
 let rs=0,rn=0,ra=0;for(let i=0;i<N;i++){ra+=lum[i];if(inCell[i]){rs+=lum[i];rn++}}raw.push([rs/rn,ra/N]);
 for(const k in V){const v=V[k],s=st[k],m1=s.m1.slice(),m2=s.m2.slice();let t=0,ta=0,flash=0;const al=1/(f+1);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x,l=lum[i];const young=f<YOUNG;let lim=box(x,y,2,l);if(young&&v.r)lim=Math.max(lim,box(x,y,v.r,l));
   if(f>=4){let a1=0,a2=0;for(let j=-1;j<=1;j++)for(let q=-1;q<=1;q++){const n=Math.min(H-1,Math.max(0,y+j))*W+Math.min(W-1,Math.max(0,x+q));a1+=m1[n];a2+=m2[n]}a1/=9;a2/=9;lim=Math.max(lim,a1+K*Math.sqrt(Math.max(a2-a1*a1,0)))}
   lim=Math.max(lim,l/(young&&v.cut?v.cut:64));const o=Math.min(l,lim);s.m1[i]=m1[i]+al*(o-m1[i]);s.m2[i]=m2[i]+al*(o*o-m2[i]);ta+=o;if(inCell[i])t+=o;if(o>16.2)flash++}
  s.out.push([t/rn,ta/N]);s.peak.push(flash)}}
const bins=[[0,2],[2,4],[4,8],[8,16],[16,24],[24,48]];const p=(g)=>bins.map(([a,b])=>{let x=0;for(let f=a;f<b;f++)x+=g(f);return x/(b-a)});
console.log('share of input light kept, frames',bins.map(b=>b.join('-')).join(' '));
for(const k in V){const s=st[k];const r=j=>bins.map(([a,b])=>{let x=0,y=0;for(let f=a;f<b;f++){x+=s.out[f][j];y+=raw[f][j]}return (100*x/y).toFixed(0)+'%'}).join(' ');console.log(k.padEnd(16),'ramp cells',r(0),'| whole frame',r(1),'| samples > 50x mean per frame',p(f=>s.peak[f]).map(v=>v.toFixed(0)).join(' '))}
