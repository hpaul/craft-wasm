# Writes a test document with python-docx, a program other than WordCraft.
# Run: uvx --with python-docx python test/make-fixtures.py  → test/fixtures/python-docx.docx
# The encrypted copy: uvx --from msoffcrypto-tool msoffcrypto-tool -e -p secret test/fixtures/python-docx.docx test/fixtures/password.docx
from pathlib import Path

from docx import Document

out = Path(__file__).parent / "fixtures"
out.mkdir(exist_ok=True)

doc = Document()
doc.core_properties.author = "craft-wasm tests"
doc.core_properties.last_modified_by = "craft-wasm tests"

doc.add_heading("Field trip letter", level=1)
doc.add_paragraph("Dear parents, the class goes to the science museum on Friday.")
doc.add_heading("What to bring", level=2)
for item in ("A packed lunch", "A water bottle", "25 euro for the ticket"):
    doc.add_paragraph(item, style="List Bullet")
table = doc.add_table(rows=3, cols=2)
table.style = "Table Grid"
for r, (a, b) in enumerate((("Leave", "08:30"), ("Arrive", "09:15"), ("Back", "15:00"))):
    table.cell(r, 0).text = a
    table.cell(r, 1).text = b
doc.add_page_break()
doc.add_paragraph("Second page: the consent slip.")

doc.save(out / "python-docx.docx")
print("wrote", out / "python-docx.docx")
