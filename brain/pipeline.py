"""
Local offline PDF RAG pipeline — ported from notebooks/sred-pdf-rag.ipynb.

Use this on a consultant laptop with Tesseract + Ollama for full OCR / FAISS /
Mistral QA. The published Next.js Brain uses the TypeScript port in src/lib/pdf-rag.ts.
"""

from __future__ import annotations

import os
from datetime import datetime
from io import BytesIO

import faiss
import fitz  # pymupdf
import pdfplumber
import pytesseract
import requests
from PIL import Image, ImageEnhance, ImageFilter
from sentence_transformers import SentenceTransformer


def extract_pdf_content(pdf_path: str):
    text_blocks = []
    tables = []
    images = []

    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            text = page.extract_text()
            if text:
                text_blocks.append({"page": i + 1, "text": text})
            for tbl in page.extract_tables():
                tables.append({"page": i + 1, "table": tbl})

    pdf_doc = fitz.open(pdf_path)
    for page_num in range(len(pdf_doc)):
        page = pdf_doc[page_num]
        for img in page.get_images(full=True):
            xref = img[0]
            base_image = pdf_doc.extract_image(xref)
            image = Image.open(BytesIO(base_image["image"])).convert("RGB")
            images.append({"page": page_num + 1, "image": image})

    return text_blocks, tables, images


def preprocess_image_for_ocr(img: Image.Image) -> Image.Image:
    img = img.convert("L")
    img = ImageEnhance.Contrast(img).enhance(2.0)
    img = img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
    img = img.filter(ImageFilter.SHARPEN)
    return img


def ocr_images(images):
    img_text_blocks = []
    for img_obj in images:
        processed = preprocess_image_for_ocr(img_obj["image"])
        text = pytesseract.image_to_string(processed)
        if text.strip():
            img_text_blocks.append(
                {
                    "page": img_obj["page"],
                    "text": f"[OCR from Image Page {img_obj['page']}]\n{text.strip()}",
                }
            )
    return img_text_blocks


def tables_to_blocks(tables):
    blocks = []
    for t in tables:
        rows = []
        for row in t["table"]:
            cells = [str(c).strip() if c is not None else "" for c in row]
            rows.append(" | ".join(cells))
        text = "\n".join(rows)
        if text.strip():
            blocks.append(
                {
                    "page": t["page"],
                    "text": f"[Table from Page {t['page']}]\n{text}",
                }
            )
    return blocks


def query_ollama_http(question: str, context: str, model: str = "mistral") -> str:
    base = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
    prompt = f"""You are a helpful and intelligent and smart assistant. Use the following context to answer the question.

Context:
{context}

Question:
{question}

Answer:"""
    response = requests.post(
        f"{base}/api/generate",
        json={"model": model, "prompt": prompt, "stream": False},
        timeout=120,
    )
    response.raise_for_status()
    return response.json().get("response", "").strip()


class PDFIndex:
    def __init__(self):
        self.model = SentenceTransformer("all-MiniLM-L6-v2")
        self.texts = []
        self.embeddings = None
        self.index = None

    def add_documents(self, docs):
        self.texts = [doc["text"] for doc in docs]
        self.embeddings = self.model.encode(self.texts, convert_to_tensor=True)
        embeddings_np = self.embeddings.cpu().detach().numpy().astype("float32")
        dim = embeddings_np.shape[1]
        self.index = faiss.IndexFlatL2(dim)
        self.index.add(embeddings_np)

    def retrieve_context(self, question: str, top_k: int = 4) -> str:
        q_embedding = (
            self.model.encode([question], convert_to_tensor=True)
            .cpu()
            .detach()
            .numpy()
            .astype("float32")
        )
        _, indices = self.index.search(q_embedding, top_k)
        return "\n\n".join(self.texts[i] for i in indices[0])


def run_pipeline(pdf_path: str):
    print("Extracting from PDF...")
    text_blocks, tables, images = extract_pdf_content(pdf_path)
    print("Running OCR on images...")
    ocr_blocks = ocr_images(images)
    table_blocks = tables_to_blocks(tables)
    all_blocks = text_blocks + ocr_blocks + table_blocks
    print(
        f"Blocks to index: {len(text_blocks)} text, {len(ocr_blocks)} OCR, {len(table_blocks)} tables"
    )
    print("Indexing documents...")
    index = PDFIndex()
    index.add_documents(all_blocks)
    print("System ready for QA.")
    return index, tables


def format_log_entry(serial: int, timestamp: str, question: str, answer: str) -> str:
    return f"{serial}. {timestamp}\nQuestion: {question}\nAnswer: {answer}\n\n"


def run_qa_interface(pdf_path: str):
    index, _tables = run_pipeline(pdf_path)
    base_name = os.path.splitext(os.path.basename(pdf_path))[0]
    log_file = f"{base_name}_qa_log.txt"
    serial = 1
    if os.path.exists(log_file):
        with open(log_file, "r", encoding="utf-8") as f:
            serial = f.read().count("Question:") + 1

    print("PDF loaded. Ask your questions below. Type 'exit' to quit.\n")
    while True:
        question = input(" Your question: ")
        if question.strip().lower() == "exit":
            print("Exiting. Goodbye!")
            break
        context = index.retrieve_context(question)
        answer = query_ollama_http(question, context)
        print(f"\n Answer: {answer}\n")
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with open(log_file, "a", encoding="utf-8") as f:
            f.write(format_log_entry(serial, timestamp, question, answer) + "\n")
        serial += 1


if __name__ == "__main__":
    import sys

    path = sys.argv[1] if len(sys.argv) > 1 else "./sample.pdf"
    run_qa_interface(path)
