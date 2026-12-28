# Used for the clip use-out-hail: falling and bouncing stones (cover), stones already on the ground (ground, lay), drawn over the picture (paint).
# Hail outside as physics, periodic in time so that the clip loops: metres, camera 1.84 m above ground, horizon at VY, focal F (px at 1600x900)
import numpy as np, cv2, sys
F,CX,VY,HC,G=1250.,800.,536.,1.84,9.81; W,H=1600,900; SH=1/70.
rng=np.random.default_rng(11)
edge=lambda x,z:(x<2.35-.595*(z-11))|(z<10.2)              # open ground beside the net house
def make(T,rho=3.4):
    zmax=46; n=int(rho*13.5*T*1700); z=1.3+zmax*rng.random(n)**.55; x=(rng.random(n)-.5)*1.36*z
    # equal density on the ground: thin out by the area each depth band has
    keep=rng.random(n)<np.clip(z/ (z**(.8182)*46**.1818),0,1); x,z=x[keep],z[keep]; n=len(z)
    d=np.clip(rng.lognormal(np.log(.0125),.30,n),.006,.026); v=13.5*np.sqrt(d/.0125); op=edge(x,z)
    return dict(x=x,z=z,d=d,v=v,op=op,t0=rng.uniform(0,T,n),wx=rng.normal(1.3,.25,n),r=rng.uniform(.06,.30,n),ang=rng.uniform(0,6.283,n),hv=rng.gamma(2,.45,n))
def cover(S,t,T):
    ytop=9.0; g=np.where(S['op'],-HC,4.15); acc=np.zeros((5,H*W)); N=22
    for i in range(N):
        a=(t+SH*(i+.5)/N-S['t0'])%T; th=(ytop-g)/S['v']; b=a-th
        m=(b<1.0)
        x=S['x']+S['wx']*np.minimum(a-th,0); y=np.maximum(ytop-S['v']*a,g); z=S['z'].copy(); al=m&(b<=0)
        vb=np.where(S['op'],1,.3)*S['v']*S['r']; hv=S['hv'].copy(); bb=b.copy(); hit=b>0
        for k in range(3):
            TT=2*vb/G; on=hit&(bb>=0)&(bb<TT); y=np.where(on,g+vb*bb-.5*G*bb*bb,y); al|=on
            q=np.clip(bb,0,TT)*hit; x=x+np.cos(S['ang'])*hv*q; z=z+np.sin(S['ang'])*hv*q; bb=bb-TT; vb=vb*.36; hv=hv*.5
        z=np.maximum(z,.9); s=F/z; u=CX+x*s; w=VY-y*s; p=S['d']*s; ok=al&(u>1)&(u<W-2)&(w>1)&(w<H-2); u,w,p,zz=u[ok],w[ok],p[ok],z[ok]
        ar=np.pi/4*p*p/N*np.exp(-zz/70); b_=np.digitize(p,[1.6,3,5,8]); iu=u.astype(int); iw=w.astype(int); fu=u-iu; fw=w-iw
        for du,dv,q in ((0,0,(1-fu)*(1-fw)),(1,0,fu*(1-fw)),(0,1,(1-fu)*fw),(1,1,fu*fw)):
            for k in range(5):
                m=b_==k; acc[k]+=np.bincount((iw[m]+dv)*W+iu[m]+du,weights=ar[m]*q[m],minlength=H*W)
    c=sum(cv2.GaussianBlur(acc[k].reshape(H,W),(0,0),sg) for k,sg in enumerate((.42,.7,1.1,1.8,3.0)))
    return (1-np.exp(-1.9*c)).astype(np.float32)
def paint(a,c):
    a=a.astype(np.float32); l=cv2.GaussianBlur(a,(0,0),3).mean(2,keepdims=True); k=np.clip((l-150)/60,0,1)
    col=np.float32([238,236,232])*(1-k)+np.float32([150,146,142])*k; c=(c*.95)[...,None]; return a*(1-c)+col*c
def ground(scale=1.0,seed=4,ss=3):
    """hail that already lies on the road and the grass: coverage at scale x (1600x900), drawn at ss x and reduced"""
    r=np.random.default_rng(seed); w,h=int(W*scale),int(H*scale); k=scale*ss; n=230000; z=2.6+34*r.random(n)**.62; x=(r.random(n)-.5)*1.36*z; ok=edge(x-.8,z)|(z<10.8)
    lump=cv2.GaussianBlur(r.random((240,240)).astype(np.float32),(0,0),4); lump=(lump-lump.mean())/lump.std()
    ok&=r.random(n)<np.clip(.13+.10*lump[(z*4).astype(int)%240,(x*4+100).astype(int)%240],.01,1); x,z=x[ok],z[ok]
    d=np.clip(r.lognormal(np.log(.0125),.34,len(z)),.005,.026); s=F/z*k; im=np.zeros((h*ss,w*ss),np.float32); sh=np.zeros_like(im); sq=r.uniform(.62,.95,len(z)); br=r.uniform(.62,1,len(z)); an=r.uniform(0,180,len(z))
    for u,v,p,q,b,a in sorted(zip(CX*k+x*s,VY*k+(HC-d/2)*s,d*s,sq,br,an),key=lambda t:t[1]):
        if 9<u<w*ss-9 and v<h*ss-3:
            R=max(p/2,.7); c=(int(u*16),int(v*16))
            cv2.ellipse(sh,(int((u+R*.8)*16),int((v+R*.55)*16)),(int(R*18),int(R*12)),0,0,360,.42,-1,cv2.LINE_AA,4); cv2.ellipse(im,c,(int(R*16),int(R*16*q)),a if q>.8 else a*.12,0,360,float(b),-1,cv2.LINE_AA,4)
    f=lambda m:cv2.resize(m,(w,h),interpolation=cv2.INTER_AREA); return f(im),f(sh)
def lay(a,im,sh):
    a=a.astype(np.float32); dark=np.clip(a.mean(2)/85,.35,1); im=im*dark; sh=sh*dark; a=a*(1-sh[...,None]*(1-im[...,None])); g=im[...,None]*.92; return a*(1-g)+np.float32([232,230,226])*g
