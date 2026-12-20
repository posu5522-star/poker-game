const fs=require('fs'),vm=require('vm'),nodeCrypto=require('crypto');
const code=fs.readFileSync(__dirname+'/engine.js','utf8');
const fake=()=>new Proxy(function(){},{get:(t,k)=>k==='length'?0:(k===Symbol.toPrimitive?()=>'':fake()),apply:()=>fake(),set:()=>true});
let api=null;
const ctx={console,setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,Date,Math,JSON,Object,Array,Set,Uint32Array,Promise,String,Number,crypto:{getRandomValues:a=>nodeCrypto.randomFillSync(a)},document:{getElementById:()=>fake(),createElement:()=>fake(),querySelectorAll:()=>[],createTextNode:()=>fake()},window:{__POKER_TEST__:a=>{api=a;}}};
ctx.window.document=ctx.document;ctx.window.crypto=ctx.crypto;vm.createContext(ctx);vm.runInContext(code,ctx);
// 1) fast7 vs bestOf ordering
let bad=0;const R=()=>Math.floor(Math.random()*52);
function hand(){const s=new Set();while(s.size<7)s.add(R());return [...s];}
for(let i=0;i<20000;i++){const a=hand(),b=hand();const ea=api.bestOf(a).sc,eb=api.bestOf(b).sc;const fa=api.fast7(a),fb=api.fast7(b);
 if(Math.sign(ea-eb)!==Math.sign(fa-fb)) bad++;}
console.log('fast7 ordering mismatches',bad,'/20000');
// 2) equities
const c=(r,s)=>(r-2)+13*s;
console.log('AA vs 1 random',api.mcEq([c(14,0),c(14,1)],[],1,1,3000).toFixed(3),'(expect ~.85)');
console.log('72o vs 1 random',api.mcEq([c(7,0),c(2,1)],[],1,1,3000).toFixed(3),'(~.35)');
console.log('AA vs 5 random',api.mcEq([c(14,0),c(14,1)],[],5,1,3000).toFixed(3),'(~.49)');
console.log('AKs vs top12% range',api.mcEq([c(14,0),c(13,0)],[],1,0.12,3000).toFixed(3));
console.log('flush draw flop vs 1',api.mcEq([c(14,0),c(9,0)],[c(5,0),c(10,0),c(2,1)],1,1,3000).toFixed(3),'(~.62 vs random)');
let t=Date.now();for(let i=0;i<200;i++)api.mcEq([c(10,0),c(9,1)],[c(5,0),c(10,2),c(2,1)],3,0.5,80);
console.log('ms per mcEq(80,3opp)',((Date.now()-t)/200).toFixed(2));
// percentile calibration
console.log('psThr top10/25/50%',[0.1,0.25,0.5].map(x=>api.psThr(x).toFixed(2)).join(' '));
