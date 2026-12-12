#!/usr/bin/env python3
"""Erzeugt das RetroPaint-Logo und alle Icon-Größen.

Grundlage sind die zwei Entwürfe in icons/:
  - „RetroPaint mit grüner Pixel-Hügellandschaft.png“  (Hintergrund, Fenster, Schriftzug)
  - „RetroPaint Pixelkunst-Logo.png“                   (Farbpalette und Pinsel im Vordergrund)
Palette und Pinsel werden aus dem zweiten Bild ausgeschnitten und an die Stelle der Palette im ersten gesetzt.
Das Ergebnis liegt als Arbeitsdatei in icons/logo-master.png (1254×1254) – die darf von Hand nachbearbeitet werden.

Aufruf (braucht nur Pillow):
  python3 tools/make_icons.py            alle Icon-Größen aus icons/logo-master.png erzeugen
                                         (fehlt die Datei, wird sie erst aus den Entwürfen zusammengesetzt)
  python3 tools/make_icons.py --neu      logo-master.png neu aus den Entwürfen zusammensetzen
                                         (überschreibt Handarbeit daran!) und Icons erzeugen
  python3 tools/make_icons.py --vorschau ORDNER   Masken und Icons nur in ORDNER schreiben
"""
import os, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
ICONS = os.path.join(ROOT, 'icons')
SRC_A = os.path.join(ICONS, 'RetroPaint mit grüner Pixel-Hügellandschaft.png')
SRC_B = os.path.join(ICONS, 'RetroPaint Pixelkunst-Logo.png')
MASTER = os.path.join(ICONS, 'logo-master.png')

DARK = 90  # Pixel, deren hellster Kanal darunter liegt, gelten als Kontur


def dark_mask(im):
    r, g, b = im.split()
    return ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda v: 255 if v < DARK else 0)


def flood_regions(im, seeds, close=5):
    """Füllt von den Startpunkten aus alle hellen Flächen, die nicht durch Konturen getrennt sind.
    Ergebnis (Modus L): 255 = Kontur, 0 = nicht erreicht, sonst der Wert des Startpunkts."""
    lab = dark_mask(im).filter(ImageFilter.MaxFilter(close))  # kleine Lücken in Konturen schließen
    for xy, val in seeds:
        if lab.getpixel(xy) == 0:
            ImageDraw.floodfill(lab, xy, val)
    return lab


def object_mask(lab, bbox, inside, close=5):
    """Zusammenhängendes Objekt (alles, was nicht Hintergrund ist) um den Punkt `inside`, begrenzt auf bbox."""
    m = Image.new('L', lab.size, 0)
    obj = lab.point(lambda v: 255 if v in (0, 255) else 0)
    m.paste(obj.crop(bbox), bbox[:2])
    ImageDraw.floodfill(m, inside, 128)
    m = m.point(lambda v: 255 if v == 128 else 0)
    return m.filter(ImageFilter.MinFilter(close))  # die beim Schließen gewonnene Randbreite wieder abziehen


def compose():
    A = Image.open(SRC_A).convert('RGB')
    B = Image.open(SRC_B).convert('RGB')
    W, H = A.size

    # --- Palette im Hügelbild (wird ersetzt)
    seedsA = [((x, y), 128) for x, y in [(100, 50), (600, 50), (1000, 30), (1200, 30), (1245, 600), (1245, 300), (1240, 840),
                                          (560, 300), (520, 250), (1150, 820), (1000, 830), (800, 840), (1250, 150)]]
    labA = flood_regions(A, seedsA)
    maskA = object_mask(labA, (505, 80, W, 852), (750, 450))

    # --- Palette + Pinsel im bunten Bild (wird übernommen); das Daumenloch bekommt einen eigenen Wert
    seedsB = [((x, y), 128) for x, y in [(500, 100), (700, 40), (1000, 40), (1215, 230), (1220, 700), (900, 740), (1100, 760),
                                          (470, 650), (480, 740), (1180, 120), (640, 760), (780, 770)]] + [((1080, 440), 64)]
    labB = flood_regions(B, seedsB)
    BBOX_B = (440, 30, 1232, 786)          # unten nur bis zur Unterkante der Palette, ohne den Rahmen darunter
    maskB = object_mask(labB, BBOX_B, (760, 330))
    holeB = labB.point(lambda v: 255 if v == 64 else 0)

    # --- Platzierung: Ausschnitt skalieren und so setzen, dass er die alte Palette überdeckt
    S, OX, OY = 0.96, 505, 128
    crop = lambda im: im.crop(BBOX_B)
    size = (round((BBOX_B[2] - BBOX_B[0]) * S), round((BBOX_B[3] - BBOX_B[1]) * S))
    partB = crop(B).resize(size, Image.LANCZOS)
    mB = crop(maskB).resize(size, Image.BILINEAR).point(lambda v: 255 if v >= 128 else 0)
    hB = crop(holeB).resize(size, Image.BILINEAR).point(lambda v: 255 if v >= 128 else 0)
    placedB = Image.new('L', (W, H), 0); placedB.paste(mB, (OX, OY))
    placedHole = Image.new('L', (W, H), 0); placedHole.paste(hB, (OX, OY))

    # --- Was von der alten Palette (samt dunklem Randsaum) noch hervorschaut, neu malen
    todo = maskA.filter(ImageFilter.MaxFilter(9))
    clip = Image.new('L', (W, H), 0); clip.paste(255, (505, 0, W, BAR_TOP)); todo = ImageChops.multiply(todo, clip)
    todo = ImageChops.subtract(todo, placedB)
    out = A.copy()
    repaint_background(out, todo, placedB)
    out.paste(BG['G'], mask=placedHole)     # Daumenloch: grüne Wiese dahinter
    out.paste(partB, (OX, OY), mB)
    return out, {'maskA': maskA, 'maskB': maskB, 'todo': todo}


# Hintergrund des Hügelbilds: Karo-Himmel, Wiese, graue Fensterseite
BAR_TOP = 847                                   # erste Zeile des schwarzen Rahmens um den Schriftzug
BG = {'S0': (0, 48, 252), 'S1': (20, 249, 253), 'G': (52, 236, 4), 'P': (133, 132, 133)}
CHECK = (17.5, 46.83, 13.5, 44.08)            # Karo: x-Versatz, Breite, y-Versatz, Höhe


def bg_class(c):
    r, g, b = c
    if b > 150 and r < 120: return 'S'
    if g > 150 and r < 150 and b < 100: return 'G'
    if abs(r - g) < 15 and abs(g - b) < 15 and 90 < r < 200: return 'P'
    return None


def sky(x, y):
    col = int((x - CHECK[0]) // CHECK[1]); row = int((y - CHECK[2]) // CHECK[3])
    return BG['S0'] if (col + row) % 2 == 0 else BG['S1']


def repaint_background(img, todo_mask, blocked_mask):
    """Jeder Pixel in todo_mask übernimmt die Hintergrundart (Himmel/Wiese/Fensterseite) seiner Nachbarn
    und wird dann sauber neu gemalt – der Himmel als exaktes Karomuster."""
    W, H = img.size
    px, todo, blk = img.load(), todo_mask.load(), blocked_mask.load()
    pending = {(x, y) for y in range(H) for x in range(W) if todo[x, y]}
    got = {}                                   # Pixel -> (Art, Farbe)
    def kind(q):
        if q in got: return got[q]
        x, y = q
        if not (0 <= x < W and 0 <= y < H) or q in pending or blk[x, y]: return None
        k = bg_class(px[q]); return (k, px[q]) if k else None
    while pending:
        step = {}
        for q in pending:
            x, y = q
            ks = [k for k in (kind((x - 1, y)), kind((x + 1, y)), kind((x, y - 1)), kind((x, y + 1))) if k]
            if ks:
                names = [k[0] for k in ks]; best = max(set(names), key=names.count)
                step[q] = next(k for k in ks if k[0] == best)   # Wiese/Fenster: Farbe des Nachbarn übernehmen
        if not step: break
        got.update(step); pending -= step.keys()
    for q in pending: got[q] = ('G', BG['G'])
    for (x, y), (k, c) in got.items():
        px[x, y] = sky(x, y) if k == 'S' else c


def save_all(master, preview=None):
    sq = lambda im, s: im.resize((s, s), Image.LANCZOS)
    out = preview or ICONS
    os.makedirs(out, exist_ok=True)
    sq(master, 512).save(os.path.join(out, 'icon-512.png'), optimize=True)
    sq(master, 192).save(os.path.join(out, 'icon-192.png'), optimize=True)
    sq(master, 512).save(os.path.join(out, 'logo.png'), optimize=True)
    # Kleine Größen (Favicon, Info-Dialog): nur das Bild ohne Schriftzug, sonst wird es Matsch
    f = master.width / 1254                     # Ausschnitt gilt für 1254 px, bei anderer Größe mitskalieren
    scene = master.crop(tuple(round(v * f) for v in (500, 93, 1254, 847)))   # Palette + Pinsel vor Himmel und Wiese, ohne Schriftzug
    sq(scene, 64).save(os.path.join(out, 'icon-64.png'), optimize=True)
    sq(scene, 32).save(os.path.join(out, 'icon-32.png'), optimize=True)
    # „maskable“ (Android/ChromeOS schneiden rund oder abgerundet zu): Motiv auf 80 % verkleinert, schwarzer Rand
    for s in (192, 512):
        m = Image.new('RGB', (s, s), (0, 0, 0))
        inner = round(s * 0.8); m.paste(sq(master, inner), ((s - inner) // 2,) * 2)
        m.save(os.path.join(out, f'icon-maskable-{s}.png'), optimize=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    if args[:1] == ['--vorschau']:
        d = args[1]; os.makedirs(d, exist_ok=True)
        master, dbg = compose()
        master.save(os.path.join(d, 'master.png'))
        for k, v in dbg.items(): v.save(os.path.join(d, k + '.png'))
        save_all(master, d)
    else:
        if '--neu' in args or not os.path.exists(MASTER):
            compose()[0].save(MASTER, optimize=True)
            print('zusammengesetzt:', MASTER)
        master = Image.open(MASTER).convert('RGB')
        if master.size[0] != master.size[1]:
            sys.exit(f'{MASTER} muss quadratisch sein (ist {master.size[0]}×{master.size[1]})')
        save_all(master)
    print('ok')
