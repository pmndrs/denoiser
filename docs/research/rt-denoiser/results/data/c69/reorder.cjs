// reorder.cjs <source dir> <dest dir> <frame list as JSON>  : a capture made of another one's frames, in this order
const fs=require('fs'),[,,s,d,o]=process.argv,ord=eval(o),m=JSON.parse(fs.readFileSync(s+'/capture.json'));const p=i=>'/frame_'+String(i).padStart(4,'0');
fs.mkdirSync(d,{recursive:true});m.frames=ord.map((x,i)=>({...m.frames[x],index:i,reset:i===0}));m.reordered='frames of '+s.split('/').pop()+': '+o;fs.writeFileSync(d+'/capture.json',JSON.stringify(m));
ord.forEach((x,i)=>fs.cpSync(s+p(x),d+p(i),{recursive:true}));console.log(d,ord.length);
