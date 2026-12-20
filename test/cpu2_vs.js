// 新CPU(v2) と 旧CPU(v1) を同じ大会に混ぜて、平均順位を比べる
const fs=require('fs'),vm=require('vm'),nodeCrypto=require('crypto');
const oldHtml=fs.readFileSync(process.env.OLD||'/tmp/index.before_cpu2.html','utf8');
const oldCode=oldHtml.match(/<script>([\s\S]*)<\/script>/)[1];
const a=oldCode.indexOf('function botDecide(s){'), b=oldCode.indexOf('const PRE_THR=0.48;');
const oldFn=oldCode.slice(a,b).replace('function botDecide(s){','function botDecideV1(s){');
let code=fs.readFileSync(__dirname+'/engine.js','utf8');
code=code.replace('const PRE_THR=0.48;',oldFn+'\nconst PRE_THR=0.48;').replace('setT:v=>{T=v;},','setT:v=>{T=v;}, v1:botDecideV1,');
let NOW=1_800_000_000_000; class FDate extends Date{ static now(){return NOW;} }
const fake=()=>new Proxy(function(){},{get:(t,k)=>k==='length'?0:(k===Symbol.toPrimitive?()=>'':fake()),apply:()=>fake(),set:()=>true});
let api=null;
const ctx={console,setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,Date:FDate,Math,JSON,Object,Array,Set,Uint32Array,Promise,String,Number,crypto:{getRandomValues:x=>nodeCrypto.randomFillSync(x)},document:{getElementById:()=>fake(),createElement:()=>fake(),querySelectorAll:()=>[],createTextNode:()=>fake()},window:{__POKER_TEST__:x=>{api=x;}}};
ctx.window.document=ctx.document;ctx.window.crypto=ctx.crypto;vm.createContext(ctx);vm.runInContext(code,ctx);
const newFn=api.botDecide, oldF=api.v1;
api.setBot(s=>/_L$/.test(s.id)?oldF(s):newFn(s));
const RUNS=+process.argv[2]||30, NP=+process.argv[3]||12, start=+(process.env.ST||10000), LM=+(process.env.LM||3);
const live=['preflop','flop','turn','river'];
let sumNew=0,nNew=0,sumOld=0,nOld=0,winNew=0,winOld=0,tt=0;
const t00=Date.now();
for(let run=0;run<RUNS;run++){
  NOW=1_800_000_000_000;
  api.setT(api.newTourney({start,levelMin:LM,clockSec:30}));
  const list=[]; for(let i=0;i<NP;i++){ const old=i%2===1; list.push({id:'cpu_'+(i+1)+(old?'_L':'_N'),name:'C'+i,bot:true,agg:[1,0.8,1.25,0.9,1.1,0.7][(i>>1)%6]}); }
  api.core_startTournament(list);
  const T=()=>api.T,TB=()=>api.TB; let steps=0; const t0=NOW;
  while(T().phase==='running'&&steps<200000){
    steps++; NOW+=6000; if(NOW>=T().levelEndsAt&&!T().paused) api.nextLevel();
    for(const k in TB()){ const c=TB()[k]; if(c.S.closed) continue; const S=c.S;
      if(live.includes(S.phase)){ api.core_botAct(c); }
      else if((S.phase==='result'&&NOW>=S.nextAt)||S.phase==='lobby') api.core_nextHand(c); }
  }
  tt+=(NOW-t0)/60000;
  const P=T().players; Object.keys(P).forEach(id=>{ const pl=P[id].place||1; if(/_L$/.test(id)){ sumOld+=pl; nOld++; if(pl===1) winOld++; } else { sumNew+=pl; nNew++; if(pl===1) winNew++; } });
}
console.log('NP',NP,'runs',RUNS,'平均所要',(tt/RUNS).toFixed(1)+'分','新 平均順位',(sumNew/nNew).toFixed(2),'優勝',winNew,'| 旧 平均順位',(sumOld/nOld).toFixed(2),'優勝',winOld,'| 計算',((Date.now()-t00)/1000).toFixed(0)+'s');
