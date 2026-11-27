# Writes test PDFs with programs other than PdfCraft: reportlab draws a two-page form, pypdf
# encrypts a copy. Run: uvx --with reportlab --with pypdf --with cryptography python test/make-fixtures.py
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

out = Path(__file__).parent / "fixtures"
out.mkdir(exist_ok=True)
form = out / "reportlab-form.pdf"

c = canvas.Canvas(str(form), pagesize=A4)
c.setAuthor("craft-wasm tests")
c.setTitle("Consent slip")
c.setFont("Helvetica-Bold", 20)
c.drawString(72, 770, "Consent slip")
c.setFont("Helvetica", 12)
c.drawString(72, 740, "Science museum trip on Friday. Account number 4821-7736.")
c.drawString(72, 700, "Parent name:")
c.acroForm.textfield(name="parent", x=170, y=692, width=250, height=20, borderStyle="inset")
c.drawString(72, 660, "I agree:")
c.acroForm.checkbox(name="consent", x=170, y=655, size=16)
c.showPage()
c.setFont("Helvetica", 12)
c.drawString(72, 770, "Page two: what to bring.")
c.showPage()
c.save()

writer = PdfWriter(clone_from=PdfReader(form))
writer.encrypt(user_password="secret", owner_password="owner-secret", algorithm="AES-256")
with open(out / "password.pdf", "wb") as f:
    writer.write(f)
print("wrote", form, "and", out / "password.pdf")
