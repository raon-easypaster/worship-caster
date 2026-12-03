#!/usr/bin/env python3
# 윈도우용 아이콘(assets/icon.ico) 만들기 — 맥 아이콘(assets/icon.icns)과 같은 그림
#   python3 tools/make-windows-icon.py   (맥에서: iconutil + Pillow 필요)
# 맥 아이콘은 둘레에 빈 여백이 넓어서, 윈도우에서 작아 보이지 않게 여백을 줄여 16·32·48·256 크기로 담음
import os, subprocess, sys, tempfile
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tmp = tempfile.mkdtemp()
subprocess.run(['iconutil', '-c', 'iconset', '-o', os.path.join(tmp, 'i.iconset'), os.path.join(ROOT, 'assets', 'icon.icns')], check=True)
src = Image.open(os.path.join(tmp, 'i.iconset', 'icon_512x512@2x.png')).convert('RGBA')
box = src.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()   # 그림이 있는 곳만
art = src.crop(box)
side = round(max(art.size) * 1.04)                                         # 둘레에 아주 조금만 여백
sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
sq.paste(art, ((side - art.width) // 2, (side - art.height) // 2))
out = os.path.join(ROOT, 'assets', 'icon.ico')
sq.resize((256, 256), Image.LANCZOS).save(out, format='ICO', sizes=[(16, 16), (32, 32), (48, 48), (256, 256)])
print('만듦:', out)
