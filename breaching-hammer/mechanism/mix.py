import json,subprocess
plan=json.load(open('plan.json'))
inputs=[];filt=[];labels=[]
for k,(i,st,tempo,end) in enumerate(plan):
    inputs+=['-i',f't{i:02d}.wav']
    f=f'[{k}:a]'+(f'atempo={tempo},' if tempo>1.001 else '')+f'adelay={int(st*1000)}:all=1,apad=whole_dur=133[n{k}]'
    filt.append(f);labels.append(f'[n{k}]')
n=len(plan)
inputs+=['-i','click.wav','-i','clack.wav','-i','bed.wav']
sfx=[('click',40.91,n),('click',53.72,n),('clack',70.6,n+1),('clack',99.6,n+1),('click',104.6,n)]
for j,(nm,t,idx) in enumerate(sfx):
    filt.append(f'[{idx}:a]adelay={int(t*1000)}:all=1,volume=0.55,apad=whole_dur=133[s{j}]');labels.append(f'[s{j}]')
voice=''.join(labels[:n]);fx=''.join(labels[n:])
filt.append(f'{voice}amix=inputs={n}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=7[v]')
filt.append(f'{fx}amix=inputs={len(sfx)}:normalize=0[fx]')
filt.append(f'[v][fx][{n+2}:a]amix=inputs=3:normalize=0,atrim=0:132,alimiter=limit=0.95[out]')
cmd=['ffmpeg','-y','-v','error']+inputs+['-filter_complex',';'.join(filt),'-map','[out]','-ar','48000','-ac','2','narr.wav']
r=subprocess.run(cmd,capture_output=True,text=True);print(r.stderr[-800:])
