import sys, os, cairosvg
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import os; D=os.path.dirname(os.path.abspath(__file__))+'/'
F={w:TTFont(D+f'fonts/barlowc-{w}.ttf') for w in (600,700,800)}
F['b500']=TTFont(D+'fonts/barlow-500.ttf')
def text_path(txt,font,size,x,y,track=0.0,anchor='start'):
    f=F[font];gs=f.getGlyphSet();cmap=f.getBestCmap();upm=f['head'].unitsPerEm;s=size/upm
    names=[cmap[ord(c)] for c in txt]
    w=sum(f['hmtx'][n][0] for n in names)*s+track*size*(len(names)-1)
    if anchor=='middle':x-=w/2
    if anchor=='end':x-=w
    d='';cx=x
    for n in names:
        pen=SVGPathPen(gs);tp=TransformPen(pen,(s,0,0,-s,cx,y));gs[n].draw(tp);d+=pen.getCommands()
        cx+=f['hmtx'][n][0]*s+track*size
    return d,w
ORANGE='#F26A1B';GRAPH='#16181B';STEEL='#8D949C';BONE='#EDEBE6';RED='#D7261E'
def hexagon(cx,cy,r,rot=90):
    import math
    pts=[(cx+r*math.cos(math.radians(rot+60*i)),cy+r*math.sin(math.radians(rot+60*i))) for i in range(6)]
    return 'M'+' L'.join(f'{a:.2f} {b:.2f}' for a,b in pts)+'Z'
def arm(a,b,w,yend):
    import math
    dx,dy=b[0]-a[0],b[1]-a[1];L=math.hypot(dx,dy);nx,ny=-dy/L*w/2,dx/L*w/2
    p1=(a[0]+nx,a[1]+ny);p2=(a[0]-nx,a[1]-ny)
    def at_y(p,y): t=(y-p[1])/dy; return (p[0]+dx*t,y)
    q1=at_y(p1,yend);q2=at_y(p2,yend)
    return f'M{p1[0]:.2f} {p1[1]:.2f} L{q1[0]:.2f} {q1[1]:.2f} L{q2[0]:.2f} {q2[1]:.2f} L{p2[0]:.2f} {p2[1]:.2f} Z'
def mark(fg=GRAPH,bg=ORANGE,x=0,y=0,s=1.0):
    # 120-unit mark: hexagon badge + hammer-K
    g=f'<g transform="translate({x} {y}) scale({s})">'
    g+=f'<path d="{hexagon(60,60,58)}" fill="{bg}"/>'
    # hammer head (with striking-face chamfers)
    g+=f'<path d="M24 28 L28 24 H58 L62 28 V40 L58 44 H28 L24 40 Z" fill="{fg}"/>'
    # stem in three folding segments (gaps = joints)
    for y0,y1 in ((44,60),(64,80),(84,98)):
        g+=f'<rect x="37" y="{y0}" width="13" height="{y1-y0}" fill="{fg}"/>'
    # K arms
    g+=f'<path d="M50 64 L78 28 H92 L50 80 Z" fill="{fg}"/>'
    g+=f'<path d="M62 71 L90 98 H74 L50 79 Z" fill="{fg}"/>'
    return g+'</g>'
def wordmark(fg,acc,x,y,h=60):
    # KAUFER big, HAMMER tracked below
    d1,w1=text_path('KAUFER',800,h,x,y,track=0.02)
    d2,w2=text_path('HAMMER',700,h*0.42,x,y+h*0.52,track=0.0)
    # stretch HAMMER to match KAUFER width via tracking
    n=6;base=w2;tr=(w1-base)/(h*0.42*(n-1))
    d2,w2=text_path('HAMMER',700,h*0.42,x,y+h*0.52,track=tr)
    return f'<path d="{d1}" fill="{fg}"/><path d="{d2}" fill="{acc}"/>',w1
def svg(w,h,body,bgc=None):
    b=f'<rect width="{w}" height="{h}" fill="{bgc}"/>' if bgc else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{b}{body}</svg>'
def save(name,s,png_w=None):
    os.makedirs(D+'assets',exist_ok=True)
    open(D+'assets/'+name+'.svg','w').write(s)
    cairosvg.svg2png(bytestring=s.encode(),write_to=D+'assets/'+name+'.png',output_width=png_w)
def main():
    # variants
    save('mark',svg(120,120,mark()),480)
    save('mark-dark',svg(120,120,mark(fg=GRAPH,bg=ORANGE)),480)
    save('mark-mono-white',svg(120,120,mark(fg=GRAPH,bg=BONE)),480)
    for nm,fg,acc,bgc,mfg,mbg in [('logo-dark',BONE,ORANGE,GRAPH,GRAPH,ORANGE),('logo-light',GRAPH,ORANGE,BONE,BONE,ORANGE)]:
        wm,w=wordmark(fg,acc,140,72)
        body=mark(fg=mfg,bg=mbg,x=10,y=10,s=0.95)+wm
        save(nm,svg(int(140+w+16),124,body,bgc),1200)
        save(nm+'-transparent',svg(int(140+w+16),124,body),1200)
    # stacked
    wm,w=wordmark(BONE,ORANGE,0,0)
    st=f'<g transform="translate({(260-w)/2} 214)">{wm}</g>'
    save('logo-stacked-dark',svg(260,262,mark(GRAPH,ORANGE,70,10,1.0)+st,GRAPH),780)
    print('ok')
    # favicons & social
    save('favicon',svg(120,120,mark()),64)
    cairosvg.svg2png(bytestring=svg(120,120,mark()).encode(),write_to=D+'assets/apple-touch-icon.png',output_width=180)
    # wordmark only
    wm,w=wordmark(BONE,ORANGE,4,64)
    save('wordmark-dark',svg(int(w+8),100,wm),1000)
    # logo sheet for AI reference: big logo on white
    wm,w=wordmark(GRAPH,ORANGE,150,80)
    save('logo-ref',svg(int(150+w+30),140,mark(GRAPH,ORANGE,15,10,1.0)+wm,'#ffffff'),1600)
    # social card 1200x630
    wm,w=wordmark(BONE,ORANGE,0,0,h=110)
    body=f'<rect width="1200" height="630" fill="{GRAPH}"/>'+mark(GRAPH,ORANGE,120,190,2.1)+f'<g transform="translate(430 300)">{wm}</g>'
    tg,tw=text_path('FOLD.  DEPLOY.  BREACH.',700,34,430,420,track=0.12)
    body+=f'<path d="{tg}" fill="{STEEL}"/>'+f'<rect x="0" y="610" width="1200" height="20" fill="{ORANGE}"/>'
    save('social-card',svg(1200,630,body),1200)

if __name__=='__main__':
    main()
