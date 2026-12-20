const {chromium}=require('playwright');
const BASE='http://localhost:3111/';
(async()=>{
  const b=await chromium.launch();
  const mk=async(admin)=>{ const ctx=await b.newContext({viewport:{width:375,height:667},deviceScaleFactor:1,isMobile:true,hasTouch:true}); const p=await ctx.newPage(); p.on('pageerror',e=>console.log('PAGEERR',e.message)); p.on('console',m=>{ if(m.type()==='error') console.log('CONSOLE',m.text().slice(0,200)); }); await p.goto(BASE+(admin?'?admin=testadmin':'')); return p; };
  const A=await mk(true), P=await mk(false);
  await A.waitForSelector('#hostbar:not([hidden])',{timeout:8000}); console.log('host bar ok');
  // password
  await A.fill('#selpw','abc123'); await A.click('text=設定'); await A.waitForTimeout(800);
  // admin registers (auto-authed)
  await A.fill('#nick','配信者'); await A.click('text=参加登録する'); await A.waitForTimeout(800);
  console.log('admin registered:',await A.evaluate(()=>document.getElementById('roster').textContent.slice(0,60)));
  // player wrong pw
  await P.waitForSelector('#nick'); await P.fill('#nick','視聴者'); await P.fill('#pw','nope'); await P.click('text=参加登録する'); await P.waitForTimeout(400);
  console.log('wrong:',await P.evaluate(()=>(document.querySelector('.warnmsg')||{}).textContent));
  await P.fill('#pw','abc123'); await P.click('text=参加登録する'); await P.waitForTimeout(1500);
  console.log('player roster:',await P.evaluate(()=>document.getElementById('roster').textContent.slice(0,80)));
  // CPU
  await A.selectOption('#selcpu','34'); await A.waitForTimeout(800);
  console.log('after cpu:',await A.evaluate(()=>document.getElementById('roster').textContent.slice(0,90)));
  await A.click('text=大会を開始'); await A.waitForTimeout(4000);
  console.log('A play class:',await A.evaluate(()=>document.documentElement.className),'P:',await P.evaluate(()=>document.documentElement.className));
  await P.screenshot({path:'/tmp/e2e_player.png'}); await A.screenshot({path:'/tmp/e2e_admin.png'});
  // play some actions on player for 40s
  let acted=0;
  for(let i=0;i<60;i++){
    await P.waitForTimeout(700);
    const st=await P.evaluate(()=>({st:(document.querySelector('#dock .status')||{}).textContent||'',btns:[...document.querySelectorAll('#dock .btns .btn')].map(x=>x.textContent)}));
    if(st.btns.length&&/あなたの番/.test(st.st)){ const lab=st.btns[1]; await P.click('#dock .btns .btn:nth-child(2)'); acted++; if(acted<=2) console.log('acted:',lab); }
  }
  console.log('actions taken:',acted);
  await P.screenshot({path:'/tmp/e2e_player2.png'});
  console.log('player seat chips:',await P.evaluate(()=>(document.querySelector('.panel.me')||{}).textContent));
  await b.close();
})().catch(e=>{ console.error('E2E FAIL',e.message); process.exit(1); });
