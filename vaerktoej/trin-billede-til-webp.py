# Malede trinbilleder (v22): PNG med hvid bund -> grafik/verbum-<id>.webp og grafik/trin-<id>.webp, 640 px med gennemsigtig bund.
# Brug (Git Bash i D:/Claude/Kogebog):
#   py -I vaerktoej/trin-billede-til-webp.py hel <png> grafik/verbum-<id>.webp [zoom] [ned]
#       hele tegningen, som den er. zoom < 1 gør den mindre, og ned flytter den (i 256-dele), når den runde ramme klipper noget af
#   py -I vaerktoej/trin-billede-til-webp.py kar <png> grafik/trin-<id>.webp [del]
#       et tomt kar: skåret ud og stillet i den nederste halvdel, så ingredienserne har plads over det (.kar-ting i app.css).
#       del vælger karret, når tegningen har flere: «0/2» er det øverste af to, og «3/4» det nederste højre af fire (2 × 2)
# Læg så id'et i MALET i js/katalog.js og filen i FILER i sw.js. Kræver Pillow i den globale py (ikke i appen).
import sys
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

sys.stdout.reconfigure(encoding='utf-8')
sys.dont_write_bytecode = True  # ingen vaerktoej/__pycache__ i repoet
STR = 640
E = STR / 256  # appens tegninger og CSS-mål er i 256-dele
MAKS_KB = 95
KAR_TOP = 114      # ingredienserne står på 108 (.kar-ting), så karret begynder lidt under
KAR_BUND = 246
KAR_BREDDE = 204   # som de gamle SVG-kar (196) med håndtag
RAMME = 125        # den runde rammes radius (128) med luft til kanten

spec = spec_from_file_location('ret_billede', Path(__file__).with_name('ret-billede-til-webp.py'))
ret_billede = module_from_spec(spec)
spec.loader.exec_module(ret_billede)


def synlig(img):
    return img.getchannel('A').point(lambda v: 255 if v > 40 else 0)


def uden_smuld(img):
    """Kun den største sammenhængende ting: et hjørne af naboen eller en løs plet følger ikke med."""
    maske = synlig(img)
    bedst, areal = None, 0
    while (boks := maske.point(lambda v: 255 if v == 255 else 0).getbbox()):
        x = next(x for x in range(boks[0], boks[2]) if maske.getpixel((x, boks[1])) == 255)
        ImageDraw.floodfill(maske, (x, boks[1]), 100)
        ting = maske.point(lambda v: 255 if v == 100 else 0)
        n = ting.histogram()[255]
        if n > areal:
            bedst, areal = ting, n
        maske = maske.point(lambda v: 0 if v == 100 else v)
    if bedst is None:
        sys.exit('intet motiv fundet (hele billedet blev gennemsigtigt)')
    alfa = ImageChops.darker(img.getchannel('A'), bedst.resize(img.size))
    ud = img.copy()
    ud.putalpha(alfa)
    return ud.crop(bedst.getbbox())


def rund_ramme():
    ramme = Image.new('L', (STR, STR), 0)
    m, r = STR / 2, RAMME * E
    ImageDraw.Draw(ramme).ellipse((m - r, m - r, m + r, m + r), fill=255)
    return ramme


def udenfor(img):
    """Hvor stor en del af motivet den runde ramme klipper af (0-1)."""
    motiv = synlig(img)
    ude = ImageChops.darker(motiv, ImageChops.invert(rund_ramme()))
    return ude.histogram()[255] / max(1, motiv.histogram()[255])


def hel(png, zoom=1.0, ned=0.0):
    img = ret_billede.fjern_bund(Image.open(png)).resize((round(STR * zoom),) * 2, Image.LANCZOS)
    ud = Image.new('RGBA', (STR, STR), (0, 0, 0, 0))
    ud.paste(img, ((STR - img.width) // 2, round((STR - img.height) / 2 + ned * E)))
    return ud


def felt(img, del_):
    """«0/2» er det øverste af to felter, og «3/4» det nederste højre af fire (2 × 2)."""
    nr, antal = (int(x) for x in del_.split('/'))
    kolonner = 2 if antal == 4 else 1
    b, h = img.width / kolonner, img.height / (antal / kolonner)
    x, y = (nr % kolonner) * b, (nr // kolonner) * h
    return img.crop((round(x), round(y), round(x + b), round(y + h)))


def kar(png, del_='0/1'):
    ting = uden_smuld(felt(ret_billede.fjern_bund(Image.open(png)), del_))
    # Så stort som muligt under ingredienserne og inden for den runde ramme
    skala = min(KAR_BREDDE * E / ting.width, (KAR_BUND - KAR_TOP) * E / ting.height)
    while True:
        lille = ting.resize((round(ting.width * skala), round(ting.height * skala)), Image.LANCZOS)
        for y in range(round(KAR_BUND * E) - lille.height, round(KAR_TOP * E) - 1, -4):
            ud = Image.new('RGBA', (STR, STR), (0, 0, 0, 0))
            ud.paste(lille, ((STR - lille.width) // 2, y))
            if udenfor(ud) < 0.002:
                return ud
        skala *= 0.97


def main():
    if len(sys.argv) < 4 or sys.argv[1] not in ('hel', 'kar'):
        sys.exit('Brug: py -I vaerktoej/trin-billede-til-webp.py hel|kar <png> <ud.webp> [zoom] [ned] | [del]')
    slags, png, ud = sys.argv[1], sys.argv[2], Path(sys.argv[3])
    img = hel(png, *(float(x) for x in sys.argv[4:6])) if slags == 'hel' else kar(png, *sys.argv[4:5])
    boks = synlig(img).getbbox()
    if boks is None:
        sys.exit(f'{png}: intet motiv fundet (hele billedet blev gennemsigtigt)')
    kvalitet = 84
    while True:
        img.save(ud, 'WEBP', quality=kvalitet, alpha_quality=90, method=6)
        kb = ud.stat().st_size / 1024
        if kb <= MAKS_KB or kvalitet <= 60:
            break
        kvalitet -= 4
    print(f'{ud.name}: {kb:.0f} kB (kvalitet {kvalitet}), motiv {[round(x / E) for x in boks]} af 256, {udenfor(img):.1%} uden for den runde ramme')


main()
