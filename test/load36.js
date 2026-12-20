// 36人が同時に接続して参加登録し、大会を最後まで流せるかの負荷試験（ブラウザなし）
// 使い方: PORT=3777 ADMIN_KEY=loadtest node server/server.js  →  BASE=http://localhost:3777 ADMIN=loadtest node test/load36.js
const BASE=process.env.BASE||'http://localhost:3777', ADMIN=process.env.ADMIN||'loadtest', N=+process.env.N||36;
const rnd=()=>Math.random().toString(36).slice(2,12);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
class Client{
  constructor(i){ this.uid='load'+i+rnd(); this.tok=rnd()+rnd(); this.store={}; this.msgs=0; this.bytes=0; this.lat=[]; this.i=i; }
  async open(){
    const ctrl=new AbortController(); this.ctrl=ctrl;
    const res=await fetch(BASE+'/events?uid='+this.uid+'&tok='+this.tok,{signal:ctrl.signal});
    if(res.status!==200) throw new Error('events '+res.status);
    this.t0=Date.now(); const dec=new TextDecoder(); let buf='';
    this.ready=new Promise(r=>{ this._r=r; });
    (async()=>{ try{ for await(const ch of res.body){ buf+=dec.decode(ch,{stream:true}); this.bytes+=ch.length; let k; while((k=buf.indexOf('\n\n'))>=0){ const blk=buf.slice(0,k); buf=buf.slice(k+2); const ev=/event: (.*)/.exec(blk), da=/data: (.*)/.exec(blk); if(!ev||!da) continue; const d=JSON.parse(da[1]); this.msgs++; if(ev[1]==='init'){ this.store=d; this._r(); } else if(ev[1]==='set'){ this.store[d.path]=d.data; if(d.path==='game/tourney'&&d.data.sentAt) this.lat.push(Date.now()-d.data.sentAt); } else if(ev[1]==='del') delete this.store[d.path]; } } }catch(e){} })();
    await this.ready; this.initMs=Date.now()-this.t0;
  }
  async write(path,data){ const r=await fetch(BASE+'/write',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({uid:this.uid,tok:this.tok,path,data})}); return r.status; }
  async act(){
    const hand=this.store['hands/'+this.uid]; if(!hand) return false;
    const t=this.store['tables/'+hand.tid]; if(!t||t.toAct!==this.uid||t.handNo!==hand.handNo) return false;
    const me=t.seats.find(s=>s.id===this.uid); const need=t.currentBet-me.bet;
    const type=need>0?(Math.random()<0.25?'fold':'call'):'check';
    await this.write('actions/'+this.uid,{type,h:t.handNo,n:Date.now()}); return true;
  }
}
(async()=>{
  const cs=Array.from({length:N},(_,i)=>new Client(i));
  const t0=Date.now(); await Promise.all(cs.map(c=>c.open()));
  console.log('接続',N,'台  最大の初回表示まで',Math.max(...cs.map(c=>c.initMs)),'ms  (接続に',Date.now()-t0,'ms)');
  const sts=await Promise.all(cs.map((c,i)=>c.write('players/'+c.uid,{name:'P'+i,t:Date.now()+i})));
  console.log('参加登録の結果',[...new Set(sts)].join(','));
  await sleep(800);
  const adminC=cs[0];
  const cmd=async(name,args)=>(await fetch(BASE+'/cmd',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({uid:adminC.uid,tok:adminC.tok,admin:ADMIN,name,args:args||[]})})).status;
  console.log('設定',await cmd('hostSettings',[10000,2,20,1]),'開始',await cmd('hostStart'));
  const start=Date.now(); let last=0, acts=0;
  while(Date.now()-start<240000){
    await sleep(250);
    const t=cs[1].store['game/tourney']; if(t&&t.phase==='finished'){ console.log('大会終了 経過',Math.round((Date.now()-start)/1000),'秒'); break; }
    const r=await Promise.all(cs.map(c=>c.act().catch(()=>false))); acts+=r.filter(Boolean).length;
    if(Date.now()-last>30000){ last=Date.now(); const t2=cs[1].store['game/tourney']||{}; console.log(Math.round((Date.now()-start)/1000)+'秒  段階',t2.phase,'生存',Object.values(t2.players||{}).filter(p=>!p.out).length,'操作回数',acts); }
  }
  const lat=cs.flatMap(c=>c.lat).sort((a,b)=>a-b);
  const pick=q=>lat.length?lat[Math.min(lat.length-1,Math.floor(lat.length*q))]:null;
  console.log('配信遅延（大会の状態の更新）件数',lat.length,'中央値',pick(.5),'ms  95%',pick(.95),'ms  最大',lat[lat.length-1],'ms');
  console.log('受信量 1台あたり',Math.round(cs.reduce((a,c)=>a+c.bytes,0)/N/1024),'KB  メッセージ',Math.round(cs.reduce((a,c)=>a+c.msgs,0)/N));
  const t=cs[1].store['game/tourney']||{}; console.log('最終',t.phase,'勝者',t.winner,'順位の件数',(t.rank||[]).length);
  process.exit(0);
})().catch(e=>{ console.error('負荷試験が失敗',e); process.exit(1); });
