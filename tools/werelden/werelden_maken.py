# Gebruik: python3 tools/werelden/werelden_maken.py tools/werelden/bron icons/werelden
# Eén tekening per wereld (staand 3:4), gemaakt via Hugging Face (dec. 2026): Qwen-Image (Apache 2.0),
# ruimte met FLUX.1-schnell (Apache 2.0). Snijdt in het midden bij tot de verhouding van de stempelkaart (100:116)
# en bewaart als webp van 900 px breed. Het Gouden Rijk komt (nog) uit werelden_vellen.py (oud vel van Claude Imagine).
import sys, pathlib
from PIL import Image
bron, uit = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
for f in sorted(bron.glob("*.webp")):
    im = Image.open(f).convert("RGB"); w, h = im.size; doel = 100 / 116
    if w / h > doel: nw = int(h * doel); vak = ((w - nw) // 2, 0, (w - nw) // 2 + nw, h)
    else: nh = int(w / doel); vak = (0, (h - nh) // 2, w, (h - nh) // 2 + nh)
    im.crop(vak).resize((900, 1044), Image.LANCZOS).save(uit / f.name, "WEBP", quality=80, method=6)
    print(f.stem, im.size, "->", vak)
