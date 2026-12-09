const { chromium } = require('playwright');
(async()=>{
 const times=process.argv.slice(3).map(Number), out=process.argv[2];
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 p.on('console',m=>console.log('console:',m.text())); p.on('pageerror',e=>console.log('pageerror:',e.message));
 await p.goto('http://127.0.0.1:8765/index.html'); await p.waitForFunction('window.READY===true',{timeout:60000});
 for(const t of times){const s=Date.now();await p.evaluate(t=>window.renderAt(t),t);await p.screenshot({path:`${out}/f${String(t).padStart(6,'0')}.jpg`,type:'jpeg',quality:85});console.log(t,Date.now()-s,'ms')}
 await b.close();})();
