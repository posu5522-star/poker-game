// 15種類の性格を1人ずつ同じ大会に入れて、順位とプレイ傾向を比べる
const fs=require('fs'),vm=require('vm'),nodeCrypto=require('crypto');
const code=fs.readFileSync(__dirname+'/engine.js','utf8');
let NOW=1_800_000_000_000; class FDate extends Date{ static now(){return NOW;} }
const fake=()=>new Proxy(function(){},{get:(t,k)=>k==='length'?0:(k===Symbol.toPrimitive?()=>'':fake()),apply:()=>fake(),set:()=>true});
let api=null;
const ctx={console,setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,Date:FDate,Math,JSON,Object,Array,Set,Uint32Array,Promise,String,Number,crypto:{getRandomValues:x=>nodeCrypto.randomFillSync(x)},document:{getElementById:()=>fake(),createElement:()=>fake(),querySelectorAll:()=>[],createTextNode:()=>fake()},window:{__POKER_TEST__:x=>{api=x;}}};
ctx.window.document=ctx.document;ctx.window.crypto=ctx.crypto;vm.createContext(ctx);vm.runInContext(code,ctx);
const NP=15,RUNS=+process.argv[2]||150, live=['preflop','flop','turn','river'];
const names=api.PERS.map(p=>p.n), sum=Array(NP).fill(0), win=Array(NP).fill(0), dealt=Array(NP).fill(0), vp=Array(NP).fill(0), rz=Array(NP).fill(0);
for(let run=0;run<RUNS;run++){
  NOW=1_800_000_000_000; api.setT(api.newTourney({start:10000,levelMin:3,clockSec:30}));
  const list=[]; for(let i=0;i<NP;i++) list.push({id:'cpu_'+i,name:'C'+i,bot:true,agg:api.PERS[i].agg,pi:i});
  api.core_startTournament(list); let steps=0, lh={};
  while(api.T.phase==='running'&&steps<200000){
    steps++; NOW+=6000; if(NOW>=api.T.levelEndsAt) api.nextLevel();
    for(const k in api.TB){ const c=api.TB[k]; if(c.S.closed) continue; const S=c.S;
      if(live.includes(S.phase)){
        if(S.phase==='preflop'&&lh[k]!==S.handNo){ lh[k]=S.handNo; S.seats.forEach(s=>{ if(s.inHand) dealt[+s.id.slice(4)]++; }); c.vp={}; }
        const id=S.toAct, ph=S.phase; api.core_botAct(c); const line=c.S.log[c.S.log.length-1]||'';
        if(ph==='preflop'&&/(コール|レイズ|ベット)/.test(line)&&!c.vp[id]){ c.vp[id]=1; vp[+id.slice(4)]++; if(/レイズ/.test(line)) rz[+id.slice(4)]++; }
      } else if((S.phase==='result'&&NOW>=S.nextAt)||S.phase==='lobby') api.core_nextHand(c);
    }
  }
  const P=api.T.players; for(let i=0;i<NP;i++){ const pl=P['cpu_'+i].place||1; sum[i]+=pl; if(pl===1) win[i]++; }
}
console.log('性格 | 平均順位(8.0が中間) | 優勝/'+RUNS+' | VPIP | レイズ率');
names.forEach((n,i)=>console.log(n.padEnd(10,'　'),(sum[i]/RUNS).toFixed(2),String(win[i]).padStart(3),(vp[i]/dealt[i]*100).toFixed(0)+'%',(rz[i]/dealt[i]*100).toFixed(0)+'%'));
