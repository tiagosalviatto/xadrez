# gerar.py: renders everything and writes the final files to arcade/img/marca/. Needs node, Chrome and Pillow.
#   python arcade/marca/gerar.py            (about 1 min)
#   python arcade/marca/gerar.py --so-junta DIR   reuses the raw PNGs in DIR
import subprocess, sys, tempfile
from pathlib import Path
from PIL import Image
AQUI = Path(__file__).resolve().parent; SAI = AQUI.parent / 'img' / 'marca'; SAI.mkdir(parents=True, exist_ok=True)
if '--so-junta' in sys.argv: BRUTO = Path(sys.argv[-1])
else:
    BRUTO = Path(tempfile.mkdtemp(prefix='marca-'))
    subprocess.run(['node', str(AQUI / 'gerar.mjs'), str(BRUTO), 'logo|s=logo&w=3400&h=1000', 'capa|s=capa&w=2400&h=1260', 'frente|s=icone&w=2048&h=2048&v=frente', 'fundo|s=icone&w=2048&h=2048&v=fundo', 'icone|s=icone&w=2048&h=2048&z=0.68'], check=True)
def reduz(im, tam):  # premultiplied resize: no dark or light fringe on the transparent edge
    return im.convert('RGBa').resize(tam, Image.LANCZOS).convert('RGBA') if im.mode == 'RGBA' else im.resize(tam, Image.LANCZOS)
logo = Image.open(BRUTO / 'logo.png').convert('RGBA'); logo = logo.crop(logo.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())
for larg, nome, op in [(1600, 'logo.png', dict(optimize=True)), (800, 'logo-800.webp', dict(quality=90, method=6))]:
    m = round(larg * 0.01); w = larg - 2 * m; h = round(logo.height * w / logo.width); q = Image.new('RGBA', (larg, h + 2 * m), (0, 0, 0, 0)); q.paste(reduz(logo, (w, h)), (m, m)); q.save(SAI / nome, **op)
reduz(Image.open(BRUTO / 'frente.png').convert('RGBA'), (1024, 1024)).save(SAI / 'icone-frente.png', optimize=True)
reduz(Image.open(BRUTO / 'fundo.png').convert('RGB'), (1024, 1024)).save(SAI / 'icone-fundo.png', optimize=True)
ic = Image.open(BRUTO / 'icone.png').convert('RGB')
for t in (1024, 512, 192, 180): reduz(ic, (t, t)).save(SAI / f'icone-{t}.png', optimize=True)
reduz(Image.open(BRUTO / 'capa.png').convert('RGB'), (1200, 630)).save(SAI / 'capa.jpg', quality=90, optimize=True)
for f in sorted(SAI.iterdir()): print(f.name, Image.open(f).size, Image.open(f).mode, f.stat().st_size // 1024, 'KB')
