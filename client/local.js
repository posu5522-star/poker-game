/* お試し版：通信しない。この端末の中だけで db / user を再現し、あなたが進行役になる */
(function(){
  if(window.claude) return;
  const uid='solo-'+Math.random().toString(36).slice(2,10);
  const store=new Map(), dl=new Map(), cl=new Map();
  const clone=x=>x==null?x:JSON.parse(JSON.stringify(x));
  const dsnap=p=>({id:p.split('/').pop(),exists:store.has(p),data:()=>clone(store.get(p)),metadata:{fromCache:false}});
  const inCol=(c,p)=>p.startsWith(c+'/')&&p.indexOf('/',c.length+1)<0;
  const csnap=(c,ch)=>{ const docs=[...store.keys()].filter(k=>inCol(c,k)).map(dsnap); return {docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false},docChanges:()=>ch||docs.map(d=>({type:'added',doc:d}))}; };
  const fire=(p,type)=>{
    Array.from(dl.get(p)||[]).forEach(cb=>{ try{ cb(dsnap(p)); }catch(e){ console.error(e); } });
    const c=p.slice(0,p.lastIndexOf('/'));
    Array.from(cl.get(c)||[]).forEach(cb=>{ try{ cb(csnap(c,[{type,doc:dsnap(p)}])); }catch(e){ console.error(e); } });
  };
  const sub=(map,key,cb,first)=>{ if(!map.has(key)) map.set(key,new Set()); map.get(key).add(cb); setTimeout(()=>{ try{ cb(first()); }catch(e){ console.error(e); } },0); return ()=>{ const s=map.get(key); if(s) s.delete(cb); }; };
  const api={
    doc:p=>({
      get:async()=>dsnap(p),
      set:async d=>{ const had=store.has(p); store.set(p,clone(d)); setTimeout(()=>fire(p,had?'modified':'added'),0); },
      delete:async()=>{ if(store.delete(p)) setTimeout(()=>fire(p,'removed'),0); },
      onSnapshot:cb=>sub(dl,p,cb,()=>dsnap(p)),
      acquire:async()=>({acquired:true})
    }),
    collection:c=>({ get:async()=>csnap(c), onSnapshot:cb=>sub(cl,c,cb,()=>csnap(c)) })
  };
  const ls=k=>{ try{ return localStorage.getItem(k); }catch(e){ return null; } };
  const userApi={ me:async()=>({id:uid,name:ls('pk_name')||''}), id:async()=>uid, isOwner:async()=>true, canEdit:async()=>true, can:async()=>true };
  window.claude={use:async n=>n==='db'?api:n==='user'?userApi:null};
})();
