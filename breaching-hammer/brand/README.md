# KAUFER HAMMER: brand kit

Identity for the folding breaching sledgehammer.

- **Mark:** an orange hexagon (a bolt head) holding a graphite "hammer-K". The hammer head
  sits on top of the K. The K's stem is the handle, cut into three segments; the two gaps are
  joints A and B. The arms of the K leave from the middle joint.
- **Wordmark:** `KAUFER` in Barlow Condensed 800, with `HAMMER` in 700 below it, tracked to
  the same width, in orange.
- **Colours:**
  - Kaufer Orange `#F26A1B`
  - Graphite `#16181B`
  - Steel `#8D949C`
  - Bone `#EDEBE6`
  - Signal Red `#D7261E`, used only for the "not locked" indicator
- **Type:** Barlow Condensed for the brand and headings, Barlow for English text, Heebo for
  Hebrew.
- **Taglines:**
  - FOLD. DEPLOY. BREACH.
  - ONE PULL. ZERO PLAY.
  - 40 CM TO CARRY. 88 CM TO HIT.

`python3 brand.py` regenerates every file in `assets/` as SVG and PNG, with text converted
to outlines, so no fonts are needed to use the logos. It needs `fontTools` and `cairosvg`.
The Barlow fonts in `fonts/` are under the SIL Open Font License.
