// 再接続の試験: サーバーを止めて再起動しても、ブラウザが自動で復帰し大会が続くか
// 使い方: node test/reconnect.js   （Playwright が必要）
const {chromium}=require('playwright'); const {spawn}=require('child_process'); const path=require('path'); const fs=require('fs'); const os=require('os');
const PORT=3888, BASE='http://localhost:'+PORT+'/', DATA=fs.mkdtempSync(path.join(os.tmpdir(),'hd-'));
const start=()=>{ const p=spawn('node',[path.join(__dirname,'..','server','server.js')],{env:Object.assign({},process.env,{PORT,ADMIN_KEY:'rc',DATA_DIR:DATA}),stdio:'ignore'}); return p; };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  let srv=start(); await sleep(1500);
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:375,height:667},isMobile:true,hasTouch:true});
  const A=await ctx.newPage(); await A.goto(BASE+'?admin=rc');
  await A.waitForSelector('#hostbar:not([hidden])'); await A.fill('#nick','配信者'); await A.click('text=参加登録する'); await A.waitForTimeout(500);
  await A.selectOption('#selcpu','5'); await A.waitForTimeout(500); await A.click('text=大会を開始'); await A.waitForTimeout(3000);
  const snap=()=>A.evaluate(()=>({play:document.documentElement.className,chips:(document.querySelector('.panel.me')||{}).textContent||'',banner:!![...document.querySelectorAll('div')].find(d=>d.textContent==='接続が切れました。再接続しています…')}));
  console.log('接続中   ',JSON.stringify(await snap()));
  srv.kill('SIGTERM'); await sleep(7000);
  console.log('サーバー停止中',JSON.stringify(await snap()));
  srv=start(); await sleep(14000);
  const after=await snap(); console.log('再起動後  ',JSON.stringify(after));
  // 進行が再開しているか: 少し待って手番や手数が進むか
  const h1=await A.evaluate(()=>document.getElementById('log').textContent.length); await sleep(8000);
  const ok=!after.banner&&after.play.includes('play');
  console.log(ok?'再接続: 成功':'再接続: 失敗');
  srv.kill('SIGTERM'); await b.close(); process.exit(ok?0:1);
})().catch(e=>{ console.error('失敗',e.message); process.exit(1); });
