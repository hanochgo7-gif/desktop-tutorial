# Locking-system engineering animation

A deterministic Three.js cutaway animation of the KAUFER HAMMER locking system: cable, take-up spring,
tri-lobe plugs, spring latches, and an over-centre cam with a Belleville stack. It has Hebrew captions and
renders to `../higgsfield/site/mechanism.mp4` (132 s, 1080p, 24 fps).

Rebuild:

1. `npm pack three@0.170.0 && tar xzf three-0.170.0.tgz && mv package three` in this folder.
2. `python3 -m http.server 8765 --bind 127.0.0.1` here.
3. `node render.js out.mp4 0 3168 24` renders every frame (split the range across workers and concat).
   `node shot.js <dir> 12 43 70` captures stills at given seconds.

`renderAt(t)` in `index.html` holds the whole storyboard: state tracks (`K`), camera (`CAM`),
captions (`CAP`), callouts (`CO`), and the load-path list (`LOADS`).
