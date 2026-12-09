const { chromium } = require('playwright');
const { spawn } = require('child_process');
(async()=>{
 const [out,f0,f1,fps]=[process.argv[2],+process.argv[3],+process.argv[4],+process.argv[5]];
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 p.on('pageerror',e=>console.log('pageerror:',e.message));
 await p.goto('http://127.0.0.1:8765/index.html'); await p.waitForFunction('window.READY===true',{timeout:60000});
 const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg','-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-preset','medium','-r',String(fps),out]);
 ff.stderr.on('data',d=>process.stderr.write(d));
 const st=Date.now();
 for(let f=f0;f<f1;f++){await p.evaluate(t=>window.renderAt(t),f/fps);const buf=await p.screenshot({type:'jpeg',quality:94});
   if(!ff.stdin.write(buf)) await new Promise(r=>ff.stdin.once('drain',r));
   if((f-f0)%100===0) console.log(out,f,((Date.now()-st)/1000).toFixed(0)+'s');}
 ff.stdin.end(); await new Promise(r=>ff.on('close',r)); await b.close(); console.log('DONE',out);})();
