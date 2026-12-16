import fs from 'node:fs';import zlib from 'node:zlib';import path from 'node:path';
const W=1280,H=720,R={door:[520,345,690,385],skirt:[560,402,700,432],'wheel refl. front':[385,465,460,550],'wheel refl. rear':[800,485,890,565]};
const C=['lobe1-ffx','lobe1-keep','lobe0-ffx','lobe0-keep'];
const f32=f=>new Float32Array(new Uint8Array(fs.readFileSync(f)).buffer);
function png(f){const b=fs.readFileSync(f);let p=8,id=[],w,h,ct;while(p<b.length){const n=b.readUInt32BE(p),t=b.toString('latin1',p+4,p+8),d=b.subarray(p+8,p+8+n);if(t==='IHDR'){w=d.readUInt32BE(0);h=d.readUInt32BE(4);ct=d[9];}if(t==='IDAT')id.push(d);p+=12+n;}const c=ct===6?4:3,r=zlib.inflateSync(Buffer.concat(id)),o=new Uint8Array(w*h*c),s=w*c;for(let y=0;y<h;y++){const t=r[y*(s+1)];for(let i=0;i<s;i++){const x=r[y*(s+1)+1+i],a=i>=c?o[y*s+i-c]:0,u=y?o[(y-1)*s+i]:0,q=i>=c&&y?o[(y-1)*s+i-c]:0;let v=x;if(t===1)v+=a;else if(t===2)v+=u;else if(t===3)v+=(a+u)>>1;else if(t===4){const e=a+u-q,A=Math.abs(e-a),B=Math.abs(e-u),Q=Math.abs(e-q);v+=A<=B&&A<=Q?a:B<=Q?u:q;}o[y*s+i]=v;}}return{w,h,c,d:o};}
const each=(m,r,fn)=>{for(let y=r[1];y<r[3];y++)for(let x=r[0];x<r[2];x++){const i=y*W+x;if(!m||m[i])fn(i);}};
for(const dir of process.argv.slice(2)){ if(!fs.existsSync(dir))continue; console.log('\n## '+path.basename(dir));
 if(fs.existsSync(dir+'/energy.json')){const m=fs.readFileSync(dir+'/mask.u8');console.log('| region | glossy px | '+C.map(c=>c+': kept, denoised std/mean, raw mean').join(' | '));
  for(const [n,r] of [...Object.entries(R),['whole frame',[0,0,W,H]]]){const row=[];let px=0;each(m,r,()=>px++);for(const c of C){const s=f32(`${dir}/${c}.sig.f32`),d=f32(`${dir}/${c}.den.f32`),t=f32(`${dir}/${c}.dstd.f32`);let a=0,b=0,e=0;each(m,r,i=>{a+=s[i];b+=d[i];e+=t[i];});row.push(`${(100*b/a).toFixed(1)}%, ${(e/b).toFixed(3)}, ${(a/px).toFixed(4)}`);}console.log('|',n,'|',px,'|',row.join(' | '));}}
 if(fs.existsSync(dir+'/reference.png')){const ref=png(dir+'/reference.png');console.log('| region | '+C.map(c=>c+': MAD, mean diff').join(' | '));const ims=C.map(c=>png(`${dir}/${c}.png`));
  for(const [n,r] of Object.entries(R))console.log('|',n,'|',ims.map(im=>{let a=0,b=0,k=0;each(null,r,i=>{for(let j=0;j<3;j++){const e=im.d[i*im.c+j]-ref.d[i*ref.c+j];a+=Math.abs(e);b+=e;k++;}});return `${(a/k).toFixed(1)}, ${(b/k).toFixed(1)}`}).join(' | '));
  console.log(JSON.stringify(JSON.parse(fs.readFileSync(dir+'/measure.json','utf8')).rows,(k,v)=>typeof v==='number'?+v.toFixed(2):v));}
}
