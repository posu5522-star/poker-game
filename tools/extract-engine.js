// ゲームのページ（src/game/index.html）から、テスト用にスクリプト部分だけを取り出す
const fs=require('fs'), path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','src','game','index.html'),'utf8');
const m=html.match(/<script>([\s\S]*)<\/script>/);
if(!m){ console.error('スクリプトが見つかりません'); process.exit(1); }
fs.writeFileSync(path.join(__dirname,'..','test','engine.js'),m[1]);
console.log('test/engine.js を作りました');
