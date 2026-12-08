from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont

directory = Path(sys.argv[1])
out = Path(__file__).parent
fonts = ["NotoSerifSC[wght].ttf", "NotoSansSC[wght].ttf", "Tinos-Regular.ttf", "Arimo[wght].ttf"]
page = Image.new("RGB", (750, 8 * 3 * 68), "#faf8f1")
draw = ImageDraw.Draw(page)
for i, filename in enumerate(fonts):
    for j, weight in enumerate((400, 700)):
        for k, size in enumerate((24, 36, 48)):
            path = filename.replace("Regular", "Bold") if weight == 700 else filename
            face = ImageFont.truetype(str(directory / path), size)
            if "[wght]" in filename:
                face.set_variation_by_axes([weight])
            y = ((i * 2 + j) * 3 + k) * 68
            sample = (["合同条款及交付日期", "采购合同编号及金额", "商品数量和单价"] if i < 2 else ["Contract No. 2026", "Payment 1234.50", "Item 23 Total 480"])[k]
            draw.text((8, y + 52), sample, font=face, fill="#27374b", anchor="ls")
page.save(out / "lines.png")

from fontTools import subset
from fontTools.ttLib import TTFont

for filename in [*fonts, "Tinos-Bold.ttf"]:
    font = TTFont(directory / filename)
    subsetter = subset.Subsetter()
    subsetter.populate(text="合同条款及交付日期采购编号金额商品数量和单价修改付款" + "".join(chr(i) for i in range(32, 127)))
    subsetter.subset(font)
    font.save(out / filename)
