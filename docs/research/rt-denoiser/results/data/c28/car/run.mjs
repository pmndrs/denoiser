// node run.mjs <energy|measure> <outdir> <method> <pose> [frames] [spp] [w] [h]
import fs from 'node:fs'; import path from 'node:path';
const H='file:///C:/Users/denni/Documents/GitHub/pmndrs/denoiser/den-fixes/tools/rt-capture/lib/headless.mjs';
const { openPage, ensureVite, sleep } = await import(H);
const [mode,out,method='ours-denoised',pose='hero',frames='64',spp='64',w='1280',h='720']=process.argv.slice(2); fs.mkdirSync(out,{recursive:true});
const base='http://127.0.0.1:5377/'; process.env.REFLECTIONS_PORT='5377';
const server=await ensureVite({root:'E:/dev/reflections/examples',base});
const right=mode==='measure'?'pathtraced':method;
const page=await openPage(`${base}showcase/compare.html?manual&scene=carConcept&pose=${pose}&left=${method}&right=${right}&w=${w}&h=${h}`,{windowSize:'1400,900'});
const {cdp}=page; const ev=async(x)=>{const s=await cdp.evalJs(`(async()=>JSON.stringify(await (${x})))()`,true);return s===undefined?undefined:JSON.parse(s);};
const t0=Date.now(), log=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(0)+' s',...a);
try{
 for(let i=0;;i++){ if(await cdp.evalJs('!!window.__p').catch(()=>false))break; if(i>400)throw new Error('page not ready: '+await cdp.evalJs("document.querySelector('#status')?.textContent")); await sleep(500);}
 log('ready', await ev('({poses:__p.poses(),view:__p.view()})'));
 const cfgs=[['lobe1-ffx','1','0'],['lobe1-keep','1','1'],['lobe0-ffx','0','0'],['lobe0-keep','0','1']];
 const res={mode,method,pose,frames:+frames,spp:+spp,size:[+w,+h],date:new Date().toISOString(),rows:{}};
 const b64='(a)=>{const u=new Uint8Array(a.buffer);let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}';
 if(mode==='energy') await ev(`(async()=>{const m=await __p.method('${method}');m.renderMask(__p.camera());const d=__p.read(m.canvas);await m.idle();window.__mask=new Uint8Array(d.length/4);for(let i=0;i<__mask.length;i++)__mask[i]=d[i*4]>127?1:0;return 1})()`), fs.writeFileSync(path.join(out,'mask.u8'),Buffer.from(await ev(`(${b64})(__mask)`),'base64'));
 for(const [name,lobe,keep] of cfgs){
  log(name, await ev(`(async()=>{const m=await __p.method('${method}');return [m.set('lobeFilter','${lobe}'),m.set('dn.preserveEnergy','${keep}'),m.get('s.hitLobeFilter')]})()`));
  if(mode==='energy'){
   const r=await ev(`(async()=>{const m=await __p.method('${method}'),cam=__p.camera();m.reset();for(let f=0;f<48;f++){m.frame(cam);await m.idle();}
    const n=${w}*${h};const S=new Float64Array(n),D=new Float64Array(n),D2=new Float64Array(n),S2=new Float64Array(n);let meta=null;
    for(let f=0;f<${frames};f++){m.frame(cam);const s=await m.readSignal(),d=await m.readDenoised();if(!d)throw new Error('denoiser off');const a=s.data??s.rgba,b=d.data??d.rgba;if(!a||!b)throw new Error('keys '+Object.keys(s));meta??={w:s.width,h:s.height,len:a.length};const c=a.length/n,e=b.length/n;
     for(let i=0;i<n;i++){const x=.2126*a[i*c]+.7152*a[i*c+1]+.0722*a[i*c+2],y=.2126*b[i*e]+.7152*b[i*e+1]+.0722*b[i*e+2];S[i]+=x;S2[i]+=x*x;D[i]+=y;D2[i]+=y*y;}}
    const K=${frames},o={};o.sig=Float32Array.from(S,v=>v/K);o.den=Float32Array.from(D,v=>v/K);o.dstd=Float32Array.from(D2,(v,i)=>Math.sqrt(Math.max(0,v/K-(D[i]/K)**2)));o.sstd=Float32Array.from(S2,(v,i)=>Math.sqrt(Math.max(0,v/K-(S[i]/K)**2)));window.__o=o;
    let a=0,b=0;for(let i=0;i<n;i++)if(__mask[i]){a+=o.sig[i];b+=o.den[i];}
    return {meta,kept:b/a,glossy:__mask.reduce((x,y)=>x+y,0),info:m.info().denoiser??m.info()};})()`);
   for(const k of ['sig','den','dstd','sstd']) fs.writeFileSync(path.join(out,`${name}.${k}.f32`),Buffer.from(await ev(`(${b64})(__o.${k})`),'base64'));
   log(name,'kept over glossy px',(100*r.kept).toFixed(1)+'%',r.meta,r.glossy); res.rows[name]={kept:r.kept,glossy:r.glossy};
  } else {
   const r=await ev(`__p.measure({samples:${spp},warmup:48,frames:${frames},methods:['${method}']${name==='lobe1-ffx'?'':''}})`); const x=r.rows[0]; res.reference=r.referenceSamples;res.glossy=r.glossyPixels;
   res.rows[name]={mad:x.mad,psnr:x.psnr,bias:x.bias,std:x.stdMean,p99:x.stdP99,orbit:x.orbit}; log(name,JSON.stringify(res.rows[name]),r.referenceSamples+' spp');
  }
  fs.writeFileSync(path.join(out,`${name}.png`),Buffer.from((await ev(`__p.shotOf('${method}')`)).split(',')[1],'base64'));
  fs.writeFileSync(path.join(out,`${mode}.json`),JSON.stringify(res,null,1));
 }
 if(mode==='measure') fs.writeFileSync(path.join(out,'reference.png'),Buffer.from((await ev(`__p.shotOf('pathtraced')`)).split(',')[1],'base64'));
 log('gpu errors',await ev(`(async()=>(await __p.method('${method}')).gpuErrors())()`));
}finally{await page.close();await server.stop();}
