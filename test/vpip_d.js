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
const mode=+process.argv[3]||0;
api.setT(api.newTourney({start:20000,levelMin:5,clockSec:30,anteMode:mode}));
const AG=[1,0.8,1.25,0.9,1.1,0.7];
api.core_startTournament(AG.map((a,i)=>({id:'cpu_'+i,name:'B'+i,bot:true,agg:a})));
const c=Object.values(api.TB)[0];
let opp=0,tb=0; const dealt={},vp={},pf={}; let hands=0, lastHand=0;
const live=['preflop','flop','turn','river'];
const HANDS=+process.argv[2]||3000;
const seenFlop={},flopHands={};
let it=0; while(hands<HANDS&&it++<300000&&api.T.phase==='running'){
  NOW+=3000;
  const S=c.S;
  if(live.includes(S.phase)){
    if(S.handNo!==lastHand){ lastHand=S.handNo; hands++; S.seats.forEach(s=>{ if(s.inHand){ dealt[s.id]=(dealt[s.id]||0)+1; } }); c.vp={}; }
    const id=S.toAct, ph=S.phase; const cb=S.currentBet, bbv=S.bb; const facingOpen=ph==='preflop'&&cb>bbv*1.01&&cb<=bbv*5&&S.board.length===0&&S.seats.filter(x=>x.bet>bbv*1.01).length===1&&cb/bbv<=5; const before=S.log.length;
    api.core_botAct(c);
    const line=c.S.log[c.S.log.length-1]||'';
    if(facingOpen){ opp++; if(/レイズ/.test(line)) tb++; } if(ph==='preflop'&&/(コール|レイズ|ベット)/.test(line)&&!c.vp[id]){ c.vp[id]=1; vp[id]=(vp[id]||0)+1; }
  } else { c.S.nextAt=0; api.core_nextHand(c); }
}
let tv=0,td=0; Object.keys(dealt).forEach(k=>{ tv+=vp[k]||0; td+=dealt[k]; console.log(k,'VPIP',((vp[k]||0)/dealt[k]*100).toFixed(0)+'%'); });
console.log('avg VPIP',(tv/td*100).toFixed(1)+'%','hands',hands);

console.log('3bet',tb,'/',opp,(tb/opp*100).toFixed(1)+'%');
