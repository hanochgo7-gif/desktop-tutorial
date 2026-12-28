# Hail as a physical simulation over the net-opening clip: level camera, vanishing point VP, focal F (px at 1600x900), metres, y up from the camera.
import numpy as np, cv2
F,VX,VY=1250.,806.,712.; G=9.81; FPS=24; SH=1/55.; HN=2.72; GY=-1.72; W,H=1600,900
rng=np.random.default_rng(7)
def world(T0,dur,rate=1.0,gap=lambda z,t:np.clip((t)*2.2,0,.5)):
    """T0: time the nearest clip opens. returns arrays of stones: t0,x,y,z,vx,vy,vz,d"""
    out=[]
    zs=np.arange(2.6,46,.35)
    for z in zs:                                   # the store of hail along the seam, lumpy, let go bay by bay
        tb=T0+.05*np.floor((z-2.2)/3.9)+rng.uniform(0,.05)
        lump=np.clip(rng.gamma(2.2,.45),.15,2.6)
        n=int(300*lump*rate*(1 if z<20 else .6))
        k=rng.random(n)
        dt=np.where(k<.5,np.abs(rng.normal(0,.16,n)),np.where(k<.88,rng.exponential(.55,n),rng.uniform(0,3.4,n)))
        s=np.sign(rng.random(n)-.5); g=gap(z,dt)
        x=s*(g*rng.uniform(.75,1.05,n))+rng.normal(0,.05,n)
        out.append(np.c_[tb+dt, x, HN-.10*rng.random(n)-.12*np.clip(dt*4,0,1), z+rng.uniform(-.2,.2,n), s*rng.normal(-.1,.35,n), -rng.uniform(0,1.1,n), rng.normal(0,.25,n), np.clip(rng.lognormal(np.log(.0105),.33,n),.005,.024)])
    n=int(1500*(dur-T0)*rate)                       # hail still falling from the cloud, straight through the opening
    t=rng.uniform(T0+.15,dur,n); t=np.where(rng.random(n)<np.clip((dur-.8-t)/1.1,0,1),t,-99); z=2.6+40*rng.random(n)**1.3
    out.append(np.c_[t, rng.uniform(-.42,.42,n), HN+2.5+0*t, z, rng.normal(.5,.25,n)*.4, -rng.uniform(10,14,n), rng.normal(0,.3,n), np.clip(rng.lognormal(np.log(.011),.3,n),.005,.022)])
    o=np.concatenate(out); return o[(o[:,0]>-50)&(o[:,0]<dur-1.1)]
def pos(S,t):
    """position at time t, with up to three hops on the grass; alive mask"""
    a=np.maximum(t-S[:,0],0); x=S[:,1]+S[:,4]*a; z=S[:,3]+S[:,6]*a; v=S[:,5]; y0=S[:,2]
    th=(v+np.sqrt(v*v+2*G*(y0-GY)))/G                 # time to the ground
    y=y0+v*a-.5*G*a*a; on=a>0; b=a-th; hit=b>0
    r=S[:,8]; vb=np.sqrt(v*v+2*G*(y0-GY))*r; ang=S[:,9]; hv=S[:,10]
    dead=np.zeros(len(S),bool); y=np.where(hit,GY,y)
    for i in range(3):
        T=2*vb/G; m=hit&(b>=0)&(b<T); y=np.where(m,GY+vb*b-.5*G*b*b,y)
        x=np.where(hit,x+np.cos(ang)*hv*np.clip(b,0,T),x); z=np.where(hit,z+np.sin(ang)*hv*np.clip(b,0,T),z)
        b=np.where(hit,b-T,b); vb=vb*.35; hv=hv*.5; 
    return x,y,z,on&~(hit&(b>0))
def prep(S):
    n=len(S); return np.c_[S,np.clip(rng.normal(.2,.09,n),.03,.42),rng.uniform(0,6.283,n),rng.gamma(2,.45,n)]
def cover(S,t,ss=1):
    """coverage image 0..1 of the stones at time t with the shutter open for SH seconds"""
    th=S[(S[:,0]<t+SH)&(S[:,0]>t-2.2)]; acc=np.zeros((4,H*W))
    if not len(th): return np.zeros((H,W),np.float32)
    N=44; P=[pos(th,t+SH*(i+.5)/N) for i in range(N)]
    d=th[:,7]
    for x,y,z,al in P:
        ok=al&(z>1.6); s=F/z; u=VX+x*s; v=VY-y*s; px=d*s; ok&=(u>1)&(u<W-2)&(v>1)&(v<H-2)
        u,v,p,zz=u[ok],v[ok],px[ok],z[ok]; area=np.pi/4*p*p/N*np.exp(-zz/60)
        b=np.digitize(p,[2.2,3.6,5.5]); iu=u.astype(int); iv=v.astype(int); fu=u-iu; fv=v-iv
        for du,dv,w in ((0,0,(1-fu)*(1-fv)),(1,0,fu*(1-fv)),(0,1,(1-fu)*fv),(1,1,fu*fv)):
            for k in range(4):
                m=b==k; acc[k]+=np.bincount((iv[m]+dv)*W+iu[m]+du,weights=area[m]*w[m],minlength=H*W)
    c=sum(cv2.GaussianBlur(acc[k].reshape(H,W),(0,0),sg) for k,sg in enumerate((.45,.75,1.2,2.0)))
    return (1-np.exp(-c)).astype(np.float32)
if __name__=='__main__':
    import time
    st=cv2.resize(cv2.imread('hail-clean.jpg'),(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)
    S=prep(world(0,4)); print(len(S)); fr=[]; q=time.time()
    for t in (.25,.55,.95,1.6): 
        c=cover(S,t)[...,None]*.92; fr.append(st*(1-c)+np.float32([196,190,184])*c)
    print(time.time()-q)
    cv2.imwrite('v.jpg',np.vstack([np.hstack(fr[:2]),np.hstack(fr[2:])]).clip(0,255).astype(np.uint8)); cv2.imwrite('v1.jpg',fr[2].astype(np.uint8))
