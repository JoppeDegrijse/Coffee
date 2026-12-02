# Gebruik: pip install potracer pillow; python3 tools/iconen/iconen_maken.py icons/i
# De vellen (vel1-3.jpg) zijn gemaakt met Claude Imagine (gpt-image-2.6). Nieuw icoon: nieuw vel maken in dezelfde stijl,
# naam toevoegen aan NAMEN, script draaien, en "css/iconen.css" bijwerken (één regel .ic-naam per icoon).
# Knipt de drie icoonvellen van Claude Imagine in 48 iconen, maakt de lijndikte gelijk en zet ze om naar SVG.
import sys, pathlib
from PIL import Image, ImageFilter
import potrace

HIER = pathlib.Path(__file__).parent
UIT = pathlib.Path(sys.argv[1])
UIT.mkdir(parents=True, exist_ok=True)

NAMEN = [
  ["koffie", "kalender", "afvinken", "menu", "klembord", "snoep", "grafiek", "doel",
   "mappen", "tandwiel", "contrast", "zon", "maan", "potlood", "rugzak", "zonsopgang"],
  ["zoeken", "wekker", "map", "paperclip", "document", "presentatie", "scherm", "link",
   "golven", "printer", "leerlingen", "boek", "plus", "installeren", "feest", "cadeau"],
  ["zetel", "zon-wolk", "slot", "palet", "proef", "regenboog", "ster", "fonkel",
   "nummers", "notitie", "afspelen", "lijst", "kruis", "vink", "klok", "naar-buiten"],
]

def zwart(im):  # True = inkt
    g = im.convert("L")
    return g.point(lambda v: 255 if v < 140 else 0, "L")   # wit = inkt in dit masker

def dikte(masker):
    """Geschatte lijndikte in pixels: hoe vaak kan je de inkt 1 px afknabbelen voor ze grotendeels weg is."""
    tel = lambda m: sum(1 for v in m.getdata() if v)
    begin = tel(masker); m = masker; n = 0
    while tel(m) > begin * 0.12 and n < 30:
        m = m.filter(ImageFilter.MinFilter(3)); n += 1
    return 2 * n

DOEL = 12   # lijndikte van vel 1 (zoals gemeten); dunnere vellen worden tot daar verdikt
for v, namen in enumerate(NAMEN, 1):
    m = zwart(Image.open(HIER / f"vel{v}.jpg"))
    d = dikte(m)
    extra = max(0, round((DOEL - d) / 2))
    for _ in range(extra):
        m = m.filter(ImageFilter.MaxFilter(3))
    print(f"vel {v}: lijndikte ~{d}px, verdikt met {extra}px per kant")
    cel = m.size[0] // 4
    for i, naam in enumerate(namen):
        r, k = divmod(i, 4)
        stuk = m.crop((k * cel, r * cel, (k + 1) * cel, (r + 1) * cel))
        box = stuk.getbbox()
        if not box:
            print("LEEG", naam); continue
        stuk = stuk.crop(box)
        w, h = stuk.size
        z = max(w, h)
        vak = int(z * 1.12)                      # kleine rand rond het icoon
        vierkant = Image.new("L", (vak, vak), 0)
        vierkant.paste(stuk, ((vak - w) // 2, (vak - h) // 2))
        vierkant = vierkant.resize((480, 480), Image.LANCZOS).point(lambda x: 255 if x > 127 else 0)
        bits = [[vierkant.getpixel((x, y)) == 0 for x in range(480)] for y in range(480)]
        pad = potrace.Bitmap(bits).trace(turdsize=12, alphamax=1.0, opticurve=True, opttolerance=0.3)
        d_attr = []
        for curve in pad:
            s = curve.start_point
            d_attr.append(f"M{s.x:.0f} {s.y:.0f}")
            for seg in curve.segments:
                if seg.is_corner:
                    d_attr.append(f"L{seg.c.x:.0f} {seg.c.y:.0f}L{seg.end_point.x:.0f} {seg.end_point.y:.0f}")
                else:
                    d_attr.append(f"C{seg.c1.x:.0f} {seg.c1.y:.0f} {seg.c2.x:.0f} {seg.c2.y:.0f} {seg.end_point.x:.0f} {seg.end_point.y:.0f}")
            d_attr.append("Z")
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">'
               f'<path fill="#000" fill-rule="evenodd" d="{"".join(d_attr)}"/></svg>\n')
        (UIT / f"{naam}.svg").write_text(svg)
print("klaar")
