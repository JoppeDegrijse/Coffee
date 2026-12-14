# Gebruik: python3 tools/werelden/werelden_maken.py tools/werelden icons/werelden
# De vellen zijn gemaakt met Claude Imagine (z-image, 16:9, telkens twee werelden naast elkaar).
# Knipt elk vel in twee, snijdt bij tot de verhouding van de stempelkaart (100:116) en bewaart als webp.
# Nieuwe wereld: nieuw vel in dezelfde stijl, naam toevoegen aan VELLEN, en S.WERELDEN / WERELD_STIJL / css bijwerken.
import sys, pathlib
from PIL import Image
src = pathlib.Path(sys.argv[1]); uit = pathlib.Path(sys.argv[2])
vellen = {"vel1": ["jungle", "woestijn"], "vel2": ["onderwater", "paddenstoelen"], "vel3": ["ijs", "lava"], "vel4": ["ruimte", "goud"]}
for f in src.glob("*.jpg"):
    namen = next(v for k, v in vellen.items() if k in f.name)
    im = Image.open(f).convert("RGB"); W, H = im.size; px = im.load()
    wit = lambda x, y: min(px[x, y]) > 238
    colwit = [sum(wit(x, y) for y in range(0, H, 4)) / (H / 4) > .9 for x in range(W)]
    rijwit = lambda x0, x1, y: sum(wit(x, y) for x in range(x0, x1, 4)) / ((x1 - x0) / 4) > .9
    # panelen = aaneengesloten niet-witte kolommen
    panelen, start = [], None
    for x, w in enumerate(colwit + [True]):
        if not w and start is None: start = x
        if w and start is not None:
            if x - start > 100: panelen.append((start, x))
            start = None
    assert len(panelen) == 2, (f, panelen)
    for naam, (x0, x1) in zip(namen, panelen):
        ys = [y for y in range(H) if not rijwit(x0, x1, y)]
        y0, y1 = ys[0], ys[-1] + 1
        m = int(min(x1 - x0, y1 - y0) * .03)  # afgeronde hoeken wegknippen
        x0, x1, y0, y1 = x0 + m, x1 - m, y0 + m, y1 - m
        # naar verhouding 100:116 (bijsnijden in het midden)
        w, h = x1 - x0, y1 - y0; doel = 100 / 116
        if w / h > doel: nw = int(h * doel); x0 += (w - nw) // 2; x1 = x0 + nw
        else: nh = int(w / doel); y0 += (h - nh) // 2; y1 = y0 + nh
        p = im.crop((x0, y0, x1, y1)).resize((600, 696), Image.LANCZOS)
        p.save(uit / (naam + ".webp"), "WEBP", quality=80, method=6)
        print(naam, (x0, y0, x1, y1))
