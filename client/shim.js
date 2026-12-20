/* ブラウザ側：claude.ai の db / user の代わりに、このサーバーと通信する */
(function(){
  if(window.claude) return;
  const ls=(k,v)=>{ try{ if(v===undefined) return localStorage.getItem(k); if(v===null) localStorage.removeItem(k); else localStorage.setItem(k,v); }catch(e){} return null; };
  const rnd=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
  let uid=ls('pk_uid'), tok=ls('pk_tok');
  if(!uid||!tok){ uid='u'+rnd(8); tok=rnd(16); ls('pk_uid',uid); ls('pk_tok',tok); }
  let admin=null;
  try{ const u=new URL(location.href); admin=u.searchParams.get('admin'); if(admin){ ls('pk_admin',admin); u.searchParams.delete('admin'); history.replaceState(null,'',u.pathname+u.search+u.hash); } else admin=ls('pk_admin'); }catch(e){}
  const store=new Map(), dl=new Map(), cl=new Map(); let ready=false, waiters=[];
  const clone=x=>x==null?x:JSON.parse(JSON.stringify(x));
  const dsnap=p=>({id:p.split('/').pop(),exists:store.has(p),data:()=>clone(store.get(p)),metadata:{fromCache:false}});
  const inCol=(c,p)=>p.startsWith(c+'/')&&p.indexOf('/',c.length+1)<0;
  const csnap=(c,ch)=>{ const docs=[...store.keys()].filter(k=>inCol(c,k)).map(dsnap); return {docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false},docChanges:()=>ch||docs.map(d=>({type:'added',doc:d}))}; };
  const fire=(p,type)=>{
    Array.from(dl.get(p)||[]).forEach(cb=>{ try{ cb(dsnap(p)); }catch(e){ console.error(e); } });
    const c=p.slice(0,p.lastIndexOf('/'));
    Array.from(cl.get(c)||[]).forEach(cb=>{ try{ cb(csnap(c,[{type,doc:dsnap(p)}])); }catch(e){ console.error(e); } });
  };
  const sub=(map,key,cb,first)=>{ if(!map.has(key)) map.set(key,new Set()); map.get(key).add(cb); const run=()=>{ try{ cb(first()); }catch(e){ console.error(e); } }; if(ready) setTimeout(run,0); else waiters.push(run); return ()=>{ const s=map.get(key); if(s) s.delete(cb); }; };
  const post=async(url,body)=>{ let r; try{ r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.assign({uid,tok,admin},body))}); }catch(e){ banner(true); throw e; } if(!r.ok) throw new Error('http '+r.status); return r.json().catch(()=>({})); };
  const api={
    doc:p=>({
      get:async()=>dsnap(p),
      set:async d=>{ await post('/write',{path:p,data:d}); },
      delete:async()=>{ await post('/write',{path:p,del:true}); },
      onSnapshot:(cb)=>sub(dl,p,cb,()=>dsnap(p)),
      acquire:async()=>({acquired:false})
    }),
    collection:c=>({
      get:async()=>csnap(c),
      onSnapshot:(cb)=>sub(cl,c,cb,()=>csnap(c))
    })
  };
  let es=null, lastMsg=Date.now(), bar=null, retry=0, timer=0;
  function banner(on){
    try{
      if(on&&!bar){ bar=document.createElement('div'); bar.textContent='接続が切れました。再接続しています…'; bar.style.cssText='position:fixed;left:0;right:0;top:0;z-index:99999;padding:calc(6px + env(safe-area-inset-top,0px)) 12px 6px;background:#b3261e;color:#fff;font:600 13px system-ui,sans-serif;text-align:center'; document.body.appendChild(bar); }
      else if(!on&&bar){ bar.remove(); bar=null; }
    }catch(e){}
  }
  function reopen(){ try{ if(es) es.close(); }catch(e){} es=null; clearTimeout(timer); timer=setTimeout(connect,Math.min(8000,500*Math.pow(2,retry++))); }
  setInterval(()=>{ if(Date.now()-lastMsg>40000){ banner(true); reopen(); } },5000);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&Date.now()-lastMsg>20000){ banner(true); retry=0; reopen(); } });
  window.addEventListener('online',()=>{ retry=0; reopen(); });
  function connect(){
    clearTimeout(timer); try{ if(es) es.close(); }catch(e){}
    es=new EventSource('/events?uid='+encodeURIComponent(uid)+'&tok='+encodeURIComponent(tok));
    es.onerror=()=>{ banner(true); if(es&&es.readyState===2) reopen(); };
    es.addEventListener('ping',()=>{ lastMsg=Date.now(); banner(false); });
    es.addEventListener('init',e=>{
      lastMsg=Date.now(); retry=0; banner(false);
      const d=JSON.parse(e.data); const old=new Set(store.keys()); store.clear();
      Object.keys(d).forEach(k=>store.set(k,d[k]));
      const first=!ready; ready=true;
      if(first){ waiters.splice(0).forEach(f=>f()); }
      const all=new Set([...old,...store.keys()]); all.forEach(k=>fire(k,store.has(k)?'modified':'removed'));
    });
    es.addEventListener('set',e=>{ lastMsg=Date.now(); const d=JSON.parse(e.data); const had=store.has(d.path); store.set(d.path,d.data); fire(d.path,had?'modified':'added'); });
    es.addEventListener('del',e=>{ lastMsg=Date.now(); const d=JSON.parse(e.data); if(store.delete(d.path)) fire(d.path,'removed'); });
  }
  connect();
  const userApi={ me:async()=>({id:uid,name:ls('pk_name')||''}), id:async()=>uid, isOwner:async()=>!!admin, canEdit:async()=>!!admin, can:async()=>true };
  window.__REMOTE__={admin:!!admin,uid,cmd:(name,args)=>post('/cmd',{name,args}).catch(e=>console.error(e))};
  window.claude={use:async n=>n==='db'?api:n==='user'?userApi:null};
})();
