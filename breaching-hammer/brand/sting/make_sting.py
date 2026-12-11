"""Build sting.html: the KAUFER HAMMER logo reveal (deterministic, window.renderAt(t)).
The handle segments lock in, the head drops, the K arms grow, the hexagon arrives,
then the wordmark and the tagline. Render with render_sting.js."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from brand import text_path, hexagon, wordmark, ORANGE, GRAPH, STEEL, BONE

HERE = os.path.dirname(os.path.abspath(__file__))
S = 3.4                      # mark scale (120 units -> 408 px)
MX, MY = 520, 336            # mark origin
wm_paths, w = wordmark(BONE, ORANGE, 0, 0, h=150)
WX, WY = MX + 130 * S, 520   # wordmark origin
k1 = text_path('KAUFER', 800, 150, 0, 0, track=0.02)[0]
# HAMMER tracked to KAUFER width (same as brand.wordmark)
import brand
d2, w2 = text_path('HAMMER', 700, 63, 0, 0)
tr = (w - w2) / (63 * 5)
k2 = text_path('HAMMER', 700, 63, 0, 78, track=tr)[0]
tag = [text_path(t, 700, 40, 0, 0, track=0.14) for t in ('FOLD.', 'DEPLOY.', 'BREACH.')]

html = f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{{margin:0;background:{GRAPH};overflow:hidden}}
svg{{display:block}}
</style></head><body>
<svg id="s" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080">
<defs>
 <pattern id="hx" width="48.497" height="84" patternUnits="userSpaceOnUse">
  <path d="{hexagon(0,0,25)} {hexagon(48.497,0,25)} {hexagon(24.2485,42,25)} {hexagon(0,84,25)} {hexagon(48.497,84,25)}" fill="none" stroke="#24282d" stroke-width="2"/>
 </pattern>
 <radialGradient id="vg" cx="50%" cy="50%" r="70%"><stop offset="55%" stop-color="{GRAPH}" stop-opacity="0"/><stop offset="100%" stop-color="#0b0c0e" stop-opacity="1"/></radialGradient>
 <linearGradient id="sweep" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
 <clipPath id="hexclip"><path d="{hexagon(60,60,58)}"/></clipPath>
 <clipPath id="wmclip"><rect id="wmr" x="0" y="-160" width="0" height="300"/></clipPath>
</defs>
<rect width="1920" height="1080" fill="url(#hx)" id="pat"/>
<rect width="1920" height="1080" fill="url(#vg)"/>
<g id="mark" transform="translate({MX} {MY}) scale({S})">
 <g id="hexg" transform="translate(60 60) scale(0)"><path transform="translate(-60 -60)" d="{hexagon(60,60,58)}" fill="{ORANGE}"/></g>
 <circle id="ring" cx="60" cy="60" r="58" fill="none" stroke="{ORANGE}" stroke-width="1.2" opacity="0"/>
 <g id="kparts" fill="{BONE}">
  <g id="arms"><path d="M50 64 L78 28 H92 L50 80 Z"/><path d="M62 71 L90 98 H74 L50 79 Z"/></g>
  <rect id="sg3" x="37" y="84" width="13" height="14"/>
  <rect id="sg2" x="37" y="64" width="13" height="16"/>
  <rect id="sg1" x="37" y="44" width="13" height="16"/>
  <path id="head" d="M24 28 L28 24 H58 L62 28 V40 L58 44 H28 L24 40 Z"/>
 </g>
 <g clip-path="url(#hexclip)"><rect id="sw" x="-80" y="-10" width="60" height="140" fill="url(#sweep)" transform="skewX(-20)" opacity="0"/></g>
</g>
<g id="flash1" opacity="0"><circle cx="{MX+43.5*S}" cy="{MY+62*S}" r="30" fill="none" stroke="#ffd04a" stroke-width="4"/></g>
<g id="flash2" opacity="0"><circle cx="{MX+43.5*S}" cy="{MY+82*S}" r="30" fill="none" stroke="#ffd04a" stroke-width="4"/></g>
<g transform="translate({WX} {WY})" clip-path="url(#wmclip)">
 <g id="w1"><path d="{k1}" fill="{BONE}"/></g>
 <g id="w2"><path d="{k2}" fill="{ORANGE}"/></g>
</g>
<g id="tagg" transform="translate({WX} {WY + 170})" fill="{STEEL}">
 <path id="t0" d="{tag[0][0]}" opacity="0"/>
 <g transform="translate({tag[0][1] + 40} 0)"><path id="t1" d="{tag[1][0]}" opacity="0"/></g>
 <g transform="translate({tag[0][1] + tag[1][1] + 80} 0)"><path id="t2" d="{tag[2][0]}" opacity="0"/></g>
</g>
<rect id="bar" x="0" y="1066" width="0" height="14" fill="{ORANGE}"/>
<rect id="fade" width="1920" height="1080" fill="{GRAPH}" opacity="1"/>
</svg>
<script>
const W={w:.1f};
const $=id=>document.getElementById(id);
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const seg=(t,a,b)=>cl((t-a)/(b-a));
const eo=x=>1-Math.pow(1-x,3);
const eio=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const back=x=>{{const c1=1.9,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2)}};
const eIn=x=>x*x*x;
function mix(a,b,k){{const pa=[1,3,5].map(i=>parseInt(a.substr(i,2),16)),pb=[1,3,5].map(i=>parseInt(b.substr(i,2),16));return 'rgb('+pa.map((v,i)=>Math.round(v+(pb[i]-v)*k)).join(',')+')'}}
window.renderAt=function(t){{
  $('fade').setAttribute('opacity',1-seg(t,0,.35));
  $('pat').setAttribute('opacity',.35+.65*seg(t,0,1.6));
  // segments: 3 rises first, then 2, then 1 locks; click at 0.95 and 1.25
  const s1=eio(seg(t,.15,.75)), s2=eIn(seg(t,.35,.95)), s3=eIn(seg(t,.55,1.25));
  $('sg1').setAttribute('transform',`translate(0 ${{(1-s1)*-70}})`); $('sg1').setAttribute('opacity',seg(t,.15,.4));
  $('sg2').setAttribute('transform',`translate(0 ${{(1-s2)*60}})`); $('sg2').setAttribute('opacity',seg(t,.35,.55));
  $('sg3').setAttribute('transform',`translate(0 ${{(1-s3)*110}})`); $('sg3').setAttribute('opacity',seg(t,.55,.75));
  for(const [id,tc] of [['flash1',.95],['flash2',1.25]]){{const k=seg(t,tc,tc+.35);const e=$(id);e.setAttribute('opacity',k>0&&k<1?(1-k):0);
    e.querySelector('circle').setAttribute('r',20+k*60)}}
  // head drops, hits at 1.6, small rebound
  const hd=eIn(seg(t,1.3,1.6)); const rb=t>1.6?Math.sin(seg(t,1.6,1.85)*Math.PI)*-3:0;
  $('head').setAttribute('transform',`translate(0 ${{(1-hd)*-140+rb}})`); $('head').setAttribute('opacity',seg(t,1.3,1.42));
  // camera shake on impact
  const sk=t>1.6&&t<1.85?Math.sin(t*90)*(1-seg(t,1.6,1.85))*6:0;
  $('s').style.transform=`translate(${{sk}}px,${{sk*.6}}px)`;
  // arms grow from the middle joint
  const am=back(seg(t,1.75,2.15));
  $('arms').setAttribute('transform',`translate(50 72) scale(${{am}}) translate(-50 -72)`); $('arms').setAttribute('opacity',seg(t,1.75,1.8));
  // hexagon arrives, K turns graphite
  const hx=back(seg(t,2.0,2.5));
  $('hexg').setAttribute('transform',`translate(60 60) scale(${{hx}})`);
  $('kparts').setAttribute('fill',mix('{BONE}','{GRAPH}',seg(t,2.1,2.4)));
  const rg=seg(t,2.2,2.9); $('ring').setAttribute('opacity',rg>0&&rg<1?(1-rg)*.9:0);
  $('ring').setAttribute('transform',`translate(60 60) scale(${{1+rg*.5}}) translate(-60 -60)`);
  // wordmark wipe
  {{const e=eo(seg(t,2.55,3.25));$('wmr').setAttribute('width',e>0?W*e+30:0);}}
  $('w1').setAttribute('transform',`translate(${{(1-eo(seg(t,2.55,3.25)))*-60}} 0)`);
  $('w2').setAttribute('transform',`translate(${{(1-eo(seg(t,2.8,3.45)))*-90}} 0)`);
  // tagline words
  ['t0','t1','t2'].forEach((id,i)=>{{const k=eo(seg(t,3.5+i*.28,3.8+i*.28));const e=$(id);e.setAttribute('opacity',k);
    e.style.transform=`translateY(${{(1-k)*18}}px)`}});
  // light sweep and bottom bar
  const swk=seg(t,4.1,4.9); $('sw').setAttribute('opacity',swk>0&&swk<1?1:0); $('sw').setAttribute('x',-80+swk*230);
  $('bar').setAttribute('width',1920*eio(seg(t,3.3,4.2)));
}};
window.READY=true;
renderAt(0);
</script></body></html>'''
open(os.path.join(HERE, 'sting.html'), 'w').write(html)
print('ok', round(w))
