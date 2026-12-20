'use strict';
/* テキサスホールデム・トーナメント 単体サーバー（外部ライブラリ不要・Node 18+） */
const zlib=require('zlib'), http=require('http'), fs=require('fs'), path=require('path'), vm=require('vm'), crypto=require('crypto');
const PORT=+process.env.PORT||3000;
const DATA_DIR=process.env.DATA_DIR||path.join(__dirname,'data');
const PAGE=path.join(__dirname,'..','src','game','index.html');
fs.mkdirSync(DATA_DIR,{recursive:true});

/* ---------- 管理キー ---------- */
let ADMIN=process.env.ADMIN_KEY||'';
const keyFile=path.join(DATA_DIR,'admin.key');
if(!ADMIN){ try{ ADMIN=fs.readFileSync(keyFile,'utf8').trim(); }catch(e){} }
let adminGenerated=false;
if(!ADMIN){ ADMIN=crypto.randomBytes(12).toString('hex'); adminGenerated=true; fs.writeFileSync(keyFile,ADMIN,{mode:0o600}); }
const sha=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
const safeEq=(a,b)=>{ const x=Buffer.from(sha(a)), y=Buffer.from(sha(b)); return crypto.timingSafeEqual(x,y); };

/* ---------- 利用者の本人確認（uid と秘密トークンの組） ---------- */
const authFile=path.join(DATA_DIR,'auth.json');
let auth={}; try{ auth=JSON.parse(fs.readFileSync(authFile,'utf8')); }catch(e){}
let authDirty=false;
const UID_RE=/^[A-Za-z0-9_-]{6,40}$/;
function checkUser(uid,tok){
  if(typeof uid!=='string'||typeof tok!=='string'||!UID_RE.test(uid)||tok.length<8||tok.length>80) return false;
  const h=sha(tok);
  if(!auth[uid]){ if(Object.keys(auth).length>5000) return false; auth[uid]=h; authDirty=true; return true; }
  return auth[uid]===h;
}

/* ---------- データストア ---------- */
const stateFile=path.join(DATA_DIR,'state.json');
const store=new Map(); let dirty=false;
try{ const o=JSON.parse(fs.readFileSync(stateFile,'utf8')); Object.keys(o).forEach(k=>store.set(k,o[k])); }catch(e){}
const clone=x=>x==null?x:JSON.parse(JSON.stringify(x));
const inCol=(c,p)=>p.startsWith(c+'/')&&p.indexOf('/',c.length+1)<0;
const listeners=new Set();   // サーバー内のゲーム進行用
const clients=new Set();     // ブラウザ（SSE）
const visible=(p,uid)=>{
  if(p.startsWith('game/')||p.startsWith('tables/')||p.startsWith('players/')) return true;
  if(p.startsWith('hands/')) return p==='hands/'+uid;
  return false;
};
const dsnap=p=>({id:p.split('/').pop(),exists:store.has(p),data:()=>clone(store.get(p)),metadata:{fromCache:false}});
const csnap=(c,ch)=>{ const docs=[...store.keys()].filter(k=>inCol(c,k)).map(dsnap); return {docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false},docChanges:()=>ch||docs.map(d=>({type:'added',doc:d}))}; };
let bytesOut=0;
function sse(c,ev,data){
  const txt='event: '+ev+'\ndata: '+JSON.stringify(data)+'\n\n';
  if(c.gz){ c.gz.write(txt); c.gz.flush(); } else { c.res.write(txt); bytesOut+=Buffer.byteLength(txt); }
}
function commit(p,data,del){
  const had=store.has(p);
  if(del){ if(!had) return; store.delete(p); } else store.set(p,clone(data));
  dirty=true;
  const type=del?'removed':(had?'modified':'added');
  listeners.forEach(l=>{
    if(l.p&&l.p===p) setImmediate(()=>{ try{ l.cb(dsnap(p)); }catch(e){ console.error(e); } });
    else if(l.c&&inCol(l.c,p)) setImmediate(()=>{ try{ l.cb(csnap(l.c,[{type,doc:dsnap(p)}])); }catch(e){ console.error(e); } });
  });
  clients.forEach(c=>{ if(!visible(p,c.uid)) return; try{ if(del) sse(c,'del',{path:p}); else sse(c,'set',{path:p,data:store.get(p)}); }catch(e){} });
}
function saveAll(){
  try{
    if(dirty){ dirty=false; const o={}; store.forEach((v,k)=>{ o[k]=v; }); fs.writeFileSync(stateFile+'.tmp',JSON.stringify(o)); fs.renameSync(stateFile+'.tmp',stateFile); }
    if(authDirty){ authDirty=false; fs.writeFileSync(authFile+'.tmp',JSON.stringify(auth),{mode:0o600}); fs.renameSync(authFile+'.tmp',authFile); }
  }catch(e){ console.error('保存に失敗',e.message); }
}
setInterval(saveAll,2000);
let closing=false;
function shutdown(sig){
  if(closing) return; closing=true;
  console.log(sig+' を受け取りました。保存して終了します');
  saveAll();
  clients.forEach(c=>{ try{ if(c.gz) c.gz.end(); else c.res.end(); }catch(e){} });
  setTimeout(()=>process.exit(0),300);
}
process.on('SIGTERM',()=>shutdown('SIGTERM'));
process.on('SIGINT',()=>shutdown('SIGINT'));
process.on('uncaughtException',e=>{ console.error('uncaught',e&&e.stack||e); });

/* ---------- ゲーム進行役（ページのスクリプトをそのままサーバーで動かす） ---------- */
const procDb={
  doc:p=>({
    get:async()=>dsnap(p), set:async d=>{ commit(p,d); }, delete:async()=>{ commit(p,null,true); },
    onSnapshot:(cb)=>{ const l={p,cb}; listeners.add(l); setImmediate(()=>cb(dsnap(p))); return ()=>listeners.delete(l); },
    acquire:async()=>({acquired:true})
  }),
  collection:c=>({
    get:async()=>csnap(c),
    onSnapshot:(cb)=>{ const l={c,cb}; listeners.add(l); setImmediate(()=>cb(csnap(c))); return ()=>listeners.delete(l); }
  })
};
let win=null;
function startEngine(){
  let html=fs.readFileSync(PAGE,'utf8');
  const m=html.match(/<script>([\s\S]*)<\/script>/); if(!m) throw new Error('ページのスクリプトが見つかりません');
  let code=m[1].replace("function render(){\n  if(rq) return; rq=true;","function render(){\n  if(window.__HEADLESS__) return; if(rq) return; rq=true;");
  const fake=()=>new Proxy(function(){},{get:(t,k)=>k==='length'?0:(k===Symbol.toPrimitive?()=>'':fake()),apply:()=>fake(),set:()=>true});
  const user={me:async()=>({id:'__server__',name:''}),id:async()=>'__server__',isOwner:async()=>true,canEdit:async()=>true,can:async()=>true};
  win={__HEADLESS__:true,claude:{use:async n=>n==='db'?procDb:n==='user'?user:null}};
  const ctx={console,setTimeout,clearTimeout,setInterval:(fn,ms)=>(fn&&(fn.name==='renderNotices'||fn.name==='updateClocks'))?0:setInterval(fn,ms),clearInterval,Date,Math,JSON,Object,Array,Set,Map,Promise,String,Number,Uint8Array,Uint32Array,crypto:crypto.webcrypto,
    document:{getElementById:()=>fake(),createElement:()=>fake(),querySelectorAll:()=>[],querySelector:()=>fake(),createTextNode:()=>fake(),documentElement:fake()},window:win};
  win.document=ctx.document; win.crypto=crypto.webcrypto;
  vm.createContext(ctx);
  vm.runInContext(code,ctx,{filename:'game-engine.js'});
}
process.on('unhandledRejection',e=>console.error('unhandled',e&&e.stack||e));

/* ---------- HTTP ---------- */
const shim=fs.readFileSync(path.join(__dirname,'..','client','shim.js'),'utf8');
const localShim=fs.readFileSync(path.join(__dirname,'..','client','local.js'),'utf8');
const SOLOCSS='html:not(.play){--rail:#1c1642;--btn:#2d2766;--panel:rgba(18,12,48,.82);--mute:#a9a4d6;--line:rgba(232,230,255,.2)}html:not(.play) body{background-image:radial-gradient(120% 70% at 50% 0%,#3a2d82 0%,var(--rail) 62%)}.soloTag{display:block;margin:0;padding:calc(5px + env(safe-area-inset-top,0px)) 12px 5px;background:#e5b14c;color:#2b1e05;font:800 12px system-ui,sans-serif;text-align:center;letter-spacing:.04em}html.play .soloTag{display:none}';
function pageHtml(solo){
  const page=fs.readFileSync(PAGE,'utf8');
  return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b3b33"><meta name="description" content="スマホで遊べるテキサスホールデム・トーナメント（最大36人）"><meta property="og:title" content="テキサスホールデム・トーナメント"><meta property="og:description" content="URLを開くだけ。スマホで遊べる最大36人のポーカー大会"><meta property="og:type" content="website"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon.svg"><link rel="manifest" href="/manifest.webmanifest"><style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style>'+(solo?'<style>'+SOLOCSS+'</style>':'')+'</head><body>'+(solo?'<div class="soloTag">ソロ版・お試し（一人でCPUと対戦／通信なし）</div>':'')+'<script>'+(solo?localShim:shim)+'</script>'+page+'</body></html>';
}
const MAX_CLIENTS=+process.env.MAX_CLIENTS||400, MAX_PER_IP=+process.env.MAX_PER_IP||60, MAX_PLAYER_DOCS=150;
function ipOf(req){ const xf=String(req.headers['x-forwarded-for']||'').split(',').map(x=>x.trim()).filter(Boolean); return xf.length?xf[xf.length-1]:(req.socket&&req.socket.remoteAddress)||'?'; }
const ipConn=new Map(), ipRate=new Map();
function ipLimited(ip){ const now=Date.now(), r=ipRate.get(ip)||{t:now,n:0}; if(now-r.t>10000){ r.t=now; r.n=0; } r.n++; ipRate.set(ip,r); return r.n>240; }
setInterval(()=>{ const now=Date.now(); ipRate.forEach((r,k)=>{ if(now-r.t>60000) ipRate.delete(k); }); },60000);
const rate=new Map();
function limited(uid){ const now=Date.now(), r=rate.get(uid)||{t:now,n:0}; if(now-r.t>5000){ r.t=now; r.n=0; } r.n++; rate.set(uid,r); return r.n>60; }
setInterval(()=>{ const now=Date.now(); rate.forEach((r,k)=>{ if(now-r.t>60000) rate.delete(k); }); },60000);
function body(req){ return new Promise((res,rej)=>{ let b='',n=0; req.on('data',d=>{ n+=d.length; if(n>20000){ rej(new Error('too large')); req.destroy(); return; } b+=d; }); req.on('end',()=>{ try{ res(JSON.parse(b||'{}')); }catch(e){ rej(e); } }); req.on('error',rej); }); }
const num=x=>typeof x==='number'&&isFinite(x)?x:undefined;
const TYPES=['fold','check','call','raise','back','tb','auth'];
function cleanWrite(p,uid,d,del){
  if(p==='players/'+uid){
    if(del) return {del:true};
    return {data:{name:String(d&&d.name||'').slice(0,12),t:num(d&&d.t)||Date.now()}};
  }
  if(p==='actions/'+uid){
    if(del||!d||TYPES.indexOf(d.type)<0) return null;
    const o={type:d.type}; ['h','n','to'].forEach(k=>{ if(num(d[k])!==undefined) o[k]=d[k]; });
    if(typeof d.P==='string'&&d.P.length<=64) o.P=d.P;
    return {data:o};
  }
  return null;
}
const CMDS=['hostStart','hostSettings','hostPause','hostLevelUp','hostReset','hostSetBots','hostSetPw','hostClearBots','hostAddBots'];
const ICON='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="20" fill="#0b3b33"/><rect x="26" y="14" width="44" height="64" rx="7" fill="#f6f1e4"/><path d="M48 28c-8 9-15 14-15 21 0 5 4 8 8 8 3 0 5-1 7-4-1 6-3 10-6 13h12c-3-3-5-7-6-13 2 3 4 4 7 4 4 0 8-3 8-8 0-7-7-12-15-21z" fill="#1b1b1b"/></svg>';
const MANIFEST=JSON.stringify({name:'テキサスホールデム',short_name:'ホールデム',start_url:'/',display:'standalone',background_color:'#0b3b33',theme_color:'#0b3b33',icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]});
const SEC={'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'SAMEORIGIN'};
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://x');
    Object.keys(SEC).forEach(k=>res.setHeader(k,SEC[k]));
    if(req.method==='GET'&&url.pathname==='/icon.svg'){ res.writeHead(200,{'content-type':'image/svg+xml','cache-control':'public, max-age=86400'}); return res.end(ICON); }
    if(req.method==='GET'&&url.pathname==='/manifest.webmanifest'){ res.writeHead(200,{'content-type':'application/manifest+json','cache-control':'public, max-age=3600'}); return res.end(MANIFEST); }
    if(req.method==='GET'&&url.pathname==='/status'){ res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}); const t=store.get('game/tourney')||{}; return res.end(JSON.stringify({ok:true,clients:clients.size,phase:t.phase||'none',sentKB:Math.round(bytesOut/1024)})); }
    if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/index.html')){
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}); return res.end(pageHtml());
    }
    if(req.method==='GET'&&(url.pathname==='/solo'||url.pathname==='/solo/')){
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}); return res.end(pageHtml(true));
    }
    if(req.method==='GET'&&url.pathname==='/healthz'){ res.writeHead(200); return res.end('ok'); }
    if(req.method==='GET'&&url.pathname==='/events'){
      const uid=url.searchParams.get('uid'), tok=url.searchParams.get('tok');
      if(!checkUser(uid,tok)){ res.writeHead(403); return res.end(); }
      const ip=ipOf(req);
      if(clients.size>=MAX_CLIENTS||(ipConn.get(ip)||0)>=MAX_PER_IP){ res.writeHead(503,{'retry-after':'10'}); return res.end(); }
      ipConn.set(ip,(ipConn.get(ip)||0)+1);
      const wantGz=/\bgzip\b/.test(String(req.headers['accept-encoding']||''));
      res.writeHead(200,Object.assign({'content-type':'text/event-stream','cache-control':'no-store, no-transform','x-accel-buffering':'no'},wantGz?{'content-encoding':'gzip'}:{}));
      const init={}; store.forEach((v,k)=>{ if(visible(k,uid)) init[k]=v; });
      const c={res,uid,gz:null}; clients.add(c);
      if(/\bgzip\b/.test(String(req.headers['accept-encoding']||''))){ c.gz=zlib.createGzip(); c.gz.on('data',d=>{ bytesOut+=d.length; try{ res.write(d); }catch(e){} }); }
      sse(c,'init',init);
      const hb=setInterval(()=>{ try{ sse(c,'ping',Date.now()); }catch(e){} },15000);
      req.on('close',()=>{ clearInterval(hb); clients.delete(c); if(c.gz){ try{ c.gz.destroy(); }catch(e){} } const n=(ipConn.get(ip)||1)-1; if(n<=0) ipConn.delete(ip); else ipConn.set(ip,n); });
      return;
    }
    if(req.method==='POST'&&url.pathname==='/write'){
      const b=await body(req);
      if(!checkUser(b.uid,b.tok)){ res.writeHead(403); return res.end('{}'); }
      if(limited(b.uid)||ipLimited(ipOf(req))){ res.writeHead(429,{'retry-after':'5'}); return res.end('{}'); }
      const w=cleanWrite(String(b.path||''),b.uid,b.data,!!b.del);
      if(!w){ res.writeHead(403); return res.end('{}'); }
      if(!w.del&&b.path.startsWith('players/')&&!store.has(b.path)&&[...store.keys()].filter(k=>k.startsWith('players/')).length>=MAX_PLAYER_DOCS){ res.writeHead(409); return res.end('{}'); }
      if(w.del) commit(b.path,null,true); else commit(b.path,w.data);
      res.writeHead(200,{'content-type':'application/json'}); return res.end('{}');
    }
    if(req.method==='POST'&&url.pathname==='/cmd'){
      const b=await body(req);
      if(!checkUser(b.uid,b.tok)||typeof b.admin!=='string'||!safeEq(b.admin,ADMIN)){ res.writeHead(403); return res.end('{}'); }
      if(CMDS.indexOf(b.name)<0||!win||!win.__HOSTCMD||!win.__HOSTCMD[b.name]){ res.writeHead(400); return res.end('{}'); }
      const args=(Array.isArray(b.args)?b.args:[]).slice(0,5).map(a=>typeof a==='number'||typeof a==='string'?a:0);
      if(b.name==='hostSetPw'){ args.length=1; args.push(b.uid); }
      win.__HOSTCMD[b.name](...args);
      res.writeHead(200,{'content-type':'application/json'}); return res.end('{}');
    }
    res.writeHead(404); res.end('not found');
  }catch(e){ try{ res.writeHead(400); res.end('{}'); }catch(_){} }
});
server.on('error',e=>{ console.error('サーバーを起動できません:',e.message); process.exit(1); });
server.listen(PORT,()=>{
  startEngine();
  console.log('起動しました  http://localhost:'+PORT+'/');
  console.log('進行役（配信者）用のURL（他の人には教えないでください）:');
  console.log('  http://localhost:'+PORT+'/?admin='+ADMIN);
  if(adminGenerated) console.log('※ 環境変数 ADMIN_KEY が未設定のため、合言葉を自動で作りました。保存先が消える環境では再起動のたびに変わります。公開時は ADMIN_KEY を設定してください。');
});
