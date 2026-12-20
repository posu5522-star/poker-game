const fs=require('fs'),vm=require('vm'),nodeCrypto=require('crypto');
const code=fs.readFileSync(require('path').join(__dirname,'engine.js'),'utf8');
let NOW=1_800_000_000_000;
class FDate extends Date{ static now(){return NOW;} }
const fake=()=>new Proxy(function(){},{get:(t,k)=>k==='length'?0:(k===Symbol.toPrimitive?()=>'':fake()),apply:()=>fake(),set:()=>true});
let api=null;
const ctx={console,setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,Date:FDate,Math,JSON,Object,Array,Set,Uint32Array,Promise,String,Number,
  crypto:{getRandomValues:a=>nodeCrypto.randomFillSync(a)},
  document:{getElementById:()=>fake(),createElement:()=>fake(),querySelectorAll:()=>[],createTextNode:()=>fake()},
  window:{__POKER_TEST__:a=>{api=a;}}};
ctx.window.document=ctx.document; ctx.window.crypto=ctx.crypto;
vm.createContext(ctx); vm.runInContext(code,ctx);
const HUMANS=+process.argv[2]||1, BOTS=+process.argv[3]||35, start=+(process.env.ST||20000);
api.setT(api.newTourney({start,levelMin:+(process.env.LM||5),clockSec:30}));
const list=[];
for(let i=0;i<HUMANS;i++) list.push({id:'h'+i,name:'You'+i});
for(let i=0;i<BOTS;i++) list.push({id:'cpu_'+(i+1),name:'CPU'+i,bot:true,agg:[1,0.8,1.25,0.9,1.1,0.7][i%6]});
api.core_startTournament(list);
const N=list.length, T=()=>api.T, TB=()=>api.TB, t0=NOW;
const live=['preflop','flop','turn','river'];
function total(){ let s=0; for(const k in TB()){ const c=TB()[k]; if(c.S.closed) continue; const b=live.includes(c.S.phase); c.S.seats.forEach(x=>{ s+=x.chips+(b?x.total:0); }); } return s; }
let steps=0, DT=+process.env.DT||6000;
while(T().phase==='running'&&steps<300000){
  steps++; NOW+=DT;
  if(NOW>=T().levelEndsAt&&!T().paused) api.nextLevel();
  for(const k in TB()){
    const c=TB()[k]; if(c.S.closed) continue; const S=c.S;
    if(live.includes(S.phase)){
      const sd=S.seats.find(x=>x.id===S.toAct); if(!sd) throw new Error('no toAct');
      if(sd.bot) api.core_botAct(c);
      else { const need=S.currentBet-sd.bet, r=Math.random(); // human: call-station
        const a=r<0.1?{type:'fold'}:{type:need>0?'call':'check'}; if(!api.core_action(sd.id,{...a,h:S.handNo})) api.core_timeout(c); }
    } else if((S.phase==='result'&&NOW>=S.nextAt)||S.phase==='lobby') api.core_nextHand(c);
  }
  if(T().phase==='running'&&total()!==N*start) throw new Error('chip mismatch '+total()+' step '+steps);
}
const t=T();
console.log('N',N,'phase',t.phase,'min',((NOW-t0)/60000).toFixed(1),'level',t.levelIdx+1,'winner',t.winner,'final@',t.finalAt?((t.finalAt-t0)/60000).toFixed(1):'-','uniqueRanks',new Set(t.rank.map(r=>r.place)).size);
