const fs=require('fs'),path=require('path'),cp=require('child_process');
const root=path.resolve(__dirname,'..');
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const files=walk(root).filter(f=>f.endsWith('.js'));
const failures=[];
for(const f of files){const r=cp.spawnSync(process.execPath,['--check',f],{encoding:'utf8'});if(r.status!==0)failures.push(`${path.relative(root,f)}: ${r.stderr.trim()}`);}
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const refs=[...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m=>m[1]).filter(x=>!/^https?:\/\//i.test(x));
for(const ref of refs){const file=path.join(root,ref.split('?')[0]);if(!fs.existsSync(file))failures.push(`Missing script: ${ref}`);}
if(failures.length){console.error(failures.join('\n'));process.exit(1);}
console.log(`Build check passed: ${files.length} JavaScript files syntax-valid; ${refs.length} local script references resolved.`);
