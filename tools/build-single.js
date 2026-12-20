// スマホだけで置けるように、サーバー一式を server.js 1ファイル（＋package.json）にまとめる
const fs=require('fs'), path=require('path');
const root=path.join(__dirname,'..');
let srv=fs.readFileSync(path.join(root,'server','server.js'),'utf8');
const page=fs.readFileSync(path.join(root,'src','game','index.html'),'utf8');
const shim=fs.readFileSync(path.join(root,'client','shim.js'),'utf8');
const local=fs.readFileSync(path.join(root,'client','local.js'),'utf8');
const rep=(a,b)=>{ if(!srv.includes(a)) throw new Error('置換対象が見つかりません: '+a); srv=srv.replace(a,()=>b); };
rep("const PAGE=path.join(__dirname,'..','src','game','index.html');","const PAGE_SRC="+JSON.stringify(page)+";\nconst SHIM_SRC="+JSON.stringify(shim)+";");
rep("let html=fs.readFileSync(PAGE,'utf8');","let html=PAGE_SRC;");
rep("const shim=fs.readFileSync(path.join(__dirname,'..','client','shim.js'),'utf8');","const shim=SHIM_SRC;");
rep("const localShim=fs.readFileSync(path.join(__dirname,'..','client','local.js'),'utf8');","const localShim="+JSON.stringify(local)+";");
rep("const page=fs.readFileSync(PAGE,'utf8');","const page=PAGE_SRC;");
const out=path.join(root,'deploy','single-file'); fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'server.js'),srv);
fs.writeFileSync(path.join(out,'package.json'),JSON.stringify({name:'holdem-online-single',version:'1.0.0',private:true,main:'server.js',scripts:{start:'node server.js'},engines:{node:'>=18'}},null,2)+'\n');
console.log('deploy/single-file/ に server.js と package.json を作りました');
