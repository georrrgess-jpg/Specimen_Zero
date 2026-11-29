from PIL import Image, ImageDraw, ImageFont
import numpy as np, os

ROOT = '/home/user/Specimen_Zero/assets'
RC = ROOT + '/raw/creatures'
RS = ROOT + '/raw/scenes'
OC = ROOT + '/creatures'
OS = ROOT + '/scenes'
OF = ROOT + '/fx'
for d in (OC, OS, OF, OS + '/arenas'):
    os.makedirs(d, exist_ok=True)


def load(p):
    im = Image.open(p).convert('RGBA')
    a = np.array(im)
    a[..., 3][a[..., 3] < 6] = 0  # kill near-zero alpha noise
    return Image.fromarray(a)


def bbox(im):
    return im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()


def fit_scale(im, size, maxw=0.90, maxh=0.76):
    l, t, r, b = bbox(im)
    return min(size * maxw / (r - l), size * maxh / (b - t))


def place(im, size, scale, foot=0.82):
    """Trim, scale, centre horizontally, bottom of bbox (shadow) at foot*size."""
    l, t, r, b = bbox(im)
    c = im.crop((l, t, r, b))
    w, h = max(1, round(c.width * scale)), max(1, round(c.height * scale))
    c = c.resize((w, h), Image.LANCZOS)
    can = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    x = (size - w) // 2
    y = round(size * foot) - h
    if y < 0:
        raise SystemExit(f'overflow top {y}')
    can.alpha_composite(c, (x, y))
    return can


def save(im, path):
    im.save(path, optimize=True)
    a = np.array(im)[..., 3]
    print(os.path.basename(path), im.size, 'alpha', a.min(), a.max(),
          'corner', a[0, 0], a[-1, -1])


# --- creatures (512 canvas) ---
S = 512
src = {k: load(f'{RC}/{v}') for k, v in dict(
    splitjaw='splitjaw_a.png', crouch='splitjaw_crouch_a.png',
    offspring='splitjaw_offspring_a.png', skitter='skitter_b.png',
    crawler='crawler_a.png', titan='titan_a.png', titan_open='titan_open_a.png',
    sj_hero='splitjaw_hero_a.png').items()}

sj = fit_scale(src['splitjaw'], S)
save(place(src['splitjaw'], S, sj), f'{OC}/splitjaw.png')
save(place(src['crouch'], S, min(sj, fit_scale(src['crouch'], S))), f'{OC}/splitjaw_crouch.png')
save(place(src['offspring'], S, fit_scale(src['offspring'], S)), f'{OC}/splitjaw_offspring.png')
save(place(src['skitter'], S, fit_scale(src['skitter'], S)), f'{OC}/skitter.png')
save(place(src['crawler'], S, fit_scale(src['crawler'], S)), f'{OC}/crawler.png')

T = 768
ts = min(fit_scale(src['titan'], T), fit_scale(src['titan_open'], T))
save(place(src['titan'], T, ts), f'{OC}/titan_closed.png')
save(place(src['titan_open'], T, ts), f'{OC}/titan_open.png')

# heroes
save(place(src['sj_hero'], 1024, fit_scale(src['sj_hero'], 1024, .9, .8), .86), f'{OC}/splitjaw_hero.png')
save(place(src['skitter'], 768, fit_scale(src['skitter'], 768, .9, .8), .86), f'{OC}/skitter_hero.png')
save(place(src['crawler'], 768, fit_scale(src['crawler'], 768, .9, .8), .86), f'{OC}/crawler_hero.png')
save(place(src['titan_open'], 768, fit_scale(src['titan_open'], 768, .9, .8), .86), f'{OC}/titan_hero.png')

# --- fx ---
FX = RC + '/fx'
ice = load(f'{FX}/ice_shell_a.png')
a = np.array(ice).astype(float)
a[..., 3] *= 0.82  # a touch more see-through so the frozen creature reads
ice = Image.fromarray(a.clip(0, 255).astype('uint8'))
# sized to wrap the 512 Splitjaw: same baseline (82%), slightly wider than its bbox
l, t, r, b = bbox(place(src['splitjaw'], S, sj))
save(place(ice, S, (r - l + 24) / (bbox(ice)[2] - bbox(ice)[0]), 0.84), f'{OF}/ice_shell.png')
# small: rounder shell for skitter-sized sprites on a 256 canvas
l, t, r, b = bbox(ice)
c = ice.crop((l, t, r, b))
c = c.resize((round(c.width * 0.78), c.height), Image.LANCZOS)
ca = np.array(c).astype(float); ca[..., 3] *= 0.8; c = Image.fromarray(ca.clip(0, 255).astype('uint8'))
save(place(c, 256, fit_scale(c, 256, .94, .7), 0.86), f'{OF}/ice_shell_small.png')
for n in ('frost_burst', 'ice_shards', 'explosion_orange', 'core_glow'):
    im = load(f'{FX}/{n}_a.png')
    save(place(im, 256, fit_scale(im, 256, .94, .94), 0.97), f'{OF}/{n}.png')

# --- logo ---
lg = load(f'{RS}/logo_a.png')
save((lambda c: c.resize((1024, round(c.height * 1024 / c.width)), Image.LANCZOS))(lg.crop(bbox(lg))), f'{OS}/logo.png')

# --- scenes ---
for name, f in dict(command_deck='command_deck_a', sector_chart='sector_chart_a', loadout='loadout_a',
                    specimen_log='specimen_log_a', tower_mastery='tower_mastery_a').items():
    Image.open(f'{RS}/{f}.png').convert('RGB').resize((1920, 1080), Image.LANCZOS).save(
        f'{OS}/{name}.webp', quality=88, method=6)
for name, f in dict(specimen_bay='arena_bay_a', hydroponics='arena_hydro_a', exterior_array='arena_exterior_a').items():
    Image.open(f'{RS}/{f}.png').convert('RGB').resize((1920, 1080), Image.LANCZOS).save(
        f'{OS}/arenas/{name}.webp', quality=88, method=6)

# --- contact sheets ---
FLOOR = (0x8A, 0x97, 0xA8)
INK = (10, 20, 35)
names = ['skitter', 'splitjaw_offspring', 'splitjaw', 'splitjaw_crouch', 'crawler', 'titan_closed', 'titan_open']
phone = dict(skitter=40, splitjaw_offspring=44, splitjaw=52, splitjaw_crouch=52, crawler=56, titan_closed=104, titan_open=104)
sheet = Image.new('RGB', (10 + 132 * len(names), 640), FLOOR)
d = ImageDraw.Draw(sheet)
d.text((6, 2), 'A) each sprite at 128 px', fill=INK)
for i, n in enumerate(names):
    im = Image.open(f'{OC}/{n}.png').resize((128, 128), Image.LANCZOS)
    sheet.paste(im, (10 + i * 132, 16), im)
    d.text((12 + i * 132, 146), n, fill=INK)
y = 170
d.text((6, y), 'B) phone scale (suggested draw size: canvas side px, shown left to right)', fill=INK)
x = 12
for n in names:
    s = phone[n]
    im = Image.open(f'{OC}/{n}.png').resize((s, s), Image.LANCZOS)
    sheet.paste(im, (x, y + 124 - s), im)
    d.text((x, y + 128), str(s), fill=INK)
    x += s + 30
y = 330
d.text((6, y), 'C) every sprite at exactly 48 px', fill=INK)
for i, n in enumerate(names):
    im = Image.open(f'{OC}/{n}.png').resize((48, 48), Image.LANCZOS)
    sheet.paste(im, (12 + i * 60, y + 16), im)
y = 410
d.text((6, y), 'D) frozen splitjaw 128/52, frozen skitter 128/40, fx at 96', fill=INK)
fz = Image.open(f'{OC}/splitjaw.png').copy()
fz.alpha_composite(Image.open(f'{OF}/ice_shell.png'))
sk = Image.open(f'{OC}/skitter.png').resize((256, 256), Image.LANCZOS)
sk.alpha_composite(Image.open(f'{OF}/ice_shell_small.png'))
x = 12
for im, s in ((fz, 128), (fz, 52), (sk, 128), (sk, 40)):
    t = im.resize((s, s), Image.LANCZOS)
    sheet.paste(t, (x, y + 16 + 128 - s), t)
    x += s + 16
for n in ['frost_burst', 'ice_shards', 'explosion_orange', 'core_glow']:
    t = Image.open(f'{OF}/{n}.png').resize((96, 96), Image.LANCZOS)
    sheet.paste(t, (x, y + 48), t)
    x += 104
sheet.save(f'{OC}/_contact.png')

# scenes contact
files = [f'{OS}/{n}.webp' for n in ('command_deck', 'sector_chart', 'loadout', 'specimen_log', 'tower_mastery')] + \
        [f'{OS}/arenas/{n}.webp' for n in ('specimen_bay', 'hydroponics', 'exterior_array')]
cs = Image.new('RGB', (3 * 480 + 40, 3 * 290 + 20), (14, 22, 34))
dd = ImageDraw.Draw(cs)
for i, f in enumerate(files):
    t = Image.open(f).resize((480, 270), Image.LANCZOS)
    x, y = 10 + (i % 3) * 490, 10 + (i // 3) * 290
    cs.paste(t, (x, y + 14))
    dd.text((x, y), os.path.relpath(f, OS), fill=(200, 220, 240))
lg = Image.open(f'{OS}/logo.png')
lg.thumbnail((440, 250))
cs.paste(lg, (10 + 2 * 490 + 20, 10 + 2 * 290 + 20), lg)
dd.text((10 + 2 * 490, 10 + 2 * 290), 'logo.png', fill=(200, 220, 240))
cs.save(f'{OS}/_contact.png')
print('done')
