const fs=require('fs'),vm=require('vm'),nc=require('crypto');
const code=fs.readFileSync(require('path').join(__dirname,'engine.js'),'utf8');
let NOW=1_800_000_000_000; class FD extends Date{static now(){return NOW;}}
const fake=()=>new Proxy(function(){},{get:(t,k)=>k==='length'?0:(k===Symbol.toPrimitive?()=>'':fake()),apply:()=>fake(),set:()=>true});
let api=null;
const ctx={console,setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,Date:FD,Math,JSON,Object,Array,Set,Uint32Array,Promise,String,Number,crypto:{getRandomValues:a=>nc.randomFillSync(a)},document:{getElementById:()=>fake(),createElement:()=>fake(),querySelectorAll:()=>[],createTextNode:()=>fake()},window:{__POKER_TEST__:a=>{api=a;}}};
ctx.window.document=ctx.document;ctx.window.crypto=ctx.crypto;
vm.createContext(ctx);vm.runInContext(code,ctx);
api.setT(api.newTourney({start:1500,levelMin:5,clockSec:30,anteMode:0}));
api.core_startTournament([{id:'h1',name:'H'}].concat([1,2,3,4,5].map(i=>({id:'c'+i,name:'C'+i,bot:true,agg:1}))));
const c=Object.values(api.TB)[0];
// advance until h1 to act
let g=0;while(c.S.toAct!=='h1'&&g++<500){NOW+=3000;if(['preflop','flop','turn','river'].includes(c.S.phase))api.core_botAct(c);else{c.S.nextAt=0;api.core_nextHand(c);}}
const s=c.S.seats.find(x=>x.id==='h1');const d0=c.S.deadline;
console.log('turn',c.S.toAct,'tb',s.tb);
let r=[];for(let i=0;i<6;i++)r.push(api.core_action('h1',{type:'tb',h:c.S.handNo}));
console.log(r.join(),'tb left',s.tb,'extended',(c.S.deadline-d0)/1000,'s still my turn',c.S.toAct==='h1');
// bot cannot
const bs=c.S.seats.find(x=>x.bot); console.log('bot tb refused',api.core_action(bs.id,{type:'tb',h:c.S.handNo}));
