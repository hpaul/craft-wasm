# Writes a test deck with python-pptx, a program other than DeckCraft.
# Run: uvx --with python-pptx python test/make-fixtures.py  → test/fixtures/python-pptx.pptx
from pathlib import Path

from pptx import Presentation
from pptx.util import Inches, Pt

out = Path(__file__).parent / "fixtures"
out.mkdir(exist_ok=True)

deck = Presentation()
deck.core_properties.author = "craft-wasm tests"
deck.core_properties.last_modified_by = "craft-wasm tests"

title = deck.slides.add_slide(deck.slide_layouts[0])
title.shapes.title.text = "Quarterly review"
title.placeholders[1].text = "Made with python-pptx"

bullets = deck.slides.add_slide(deck.slide_layouts[1])
bullets.shapes.title.text = "Highlights"
body = bullets.placeholders[1].text_frame
body.text = "Revenue up 12%"
for line in ("Two new markets", "Churn down to 3%"):
    p = body.add_paragraph()
    p.text = line
    p.level = 1

table_slide = deck.slides.add_slide(deck.slide_layouts[5])
table_slide.shapes.title.text = "Numbers"
rows, cols = 3, 3
table = table_slide.shapes.add_table(rows, cols, Inches(1), Inches(2), Inches(8), Inches(1.5)).table
for c, h in enumerate(("Quarter", "Revenue", "Margin")):
    table.cell(0, c).text = h
for r, row in enumerate((("Q1", "1.2M", "18%"), ("Q2", "1.4M", "21%")), start=1):
    for c, v in enumerate(row):
        table.cell(r, c).text = v
        table.cell(r, c).text_frame.paragraphs[0].runs[0].font.size = Pt(14)

deck.save(out / "python-pptx.pptx")
print("wrote", out / "python-pptx.pptx")
