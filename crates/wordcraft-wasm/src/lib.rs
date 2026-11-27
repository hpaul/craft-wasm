//! A headless WordCraft document for JavaScript. Edits go through the engine's own command
//! registry (`Session::run`), the same one the CLI and MCP server use; opening, saving and page
//! images use the engine's byte functions, since its file commands take paths.

use serde_json::{Value, json};
use wasm_bindgen::prelude::*;
use wordcraft_engine::Session;
use wordcraft_engine::doc::Document as Doc;
use wordcraft_engine::io;
use wordcraft_engine::render::{RenderOptions, render_page};

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

#[wasm_bindgen]
pub struct Document {
    session: Session,
}

#[wasm_bindgen]
impl Document {
    /// A new, empty document.
    #[wasm_bindgen(constructor)]
    pub fn new() -> Document {
        Document { session: Session::new(Doc::new()) }
    }

    /// Opens a document from its bytes. `name` picks the format by extension: docx, dotx, docm,
    /// doc, odt, rtf, html, md, txt, json. `password` opens an encrypted Word or ODT file.
    pub fn open(name: &str, bytes: &[u8], password: Option<String>) -> Result<Document, JsError> {
        let (doc, _encrypted) = io::open_bytes_with(name, bytes, password.as_deref()).map_err(err)?;
        let mut session = Session::new(doc);
        session.file_name = Some(name.to_string());
        Ok(Document { session })
    }

    /// Runs one engine command, such as `text.insert` with `{"text":"Hello"}`. Takes and returns JSON text.
    pub fn execute(&mut self, command: &str, params: Option<String>) -> Result<String, JsError> {
        let params: Value = match params.as_deref().map(str::trim) {
            Some(t) if !t.is_empty() => serde_json::from_str(t).map_err(err)?,
            _ => json!({}),
        };
        let out = self.session.run(command, &params).map_err(|e| err(format!("{e:?}")))?;
        Ok(out.to_string())
    }

    /// The document as file bytes: docx (default), pdf, odt, rtf, html, md, txt, json …
    pub fn save(&mut self, format: Option<String>) -> Result<Vec<u8>, JsError> {
        let name = format!("document.{}", format.unwrap_or_else(|| "docx".into()));
        io::save_bytes(&name, &self.session.doc).map_err(err)
    }

    /// The number of pages, as laid out for printing.
    #[wasm_bindgen(js_name = pageCount)]
    pub fn page_count(&self) -> usize {
        self.session.export_layout().pages.len()
    }

    /// One page as PNG bytes, as `file.exportPng` draws it. `page` counts from 0; `scale` is
    /// pixels per point (default 2).
    pub fn render(&self, page: Option<usize>, scale: Option<f32>) -> Result<Vec<u8>, JsError> {
        let layout = self.session.export_layout();
        let index = page.unwrap_or(0);
        let pg = layout.pages.get(index).ok_or_else(|| err(format!("no page {} (the document has {})", index + 1, layout.pages.len())))?;
        // A page image is the printed page: headers and footers at full strength.
        let mut opts = RenderOptions::default();
        opts.display.dim_header = false;
        Ok(render_page(&self.session.doc, pg, scale.unwrap_or(2.0).clamp(0.1, 8.0), &opts).to_png())
    }
}

/// Every command the engine knows, as JSON text: id, label, location, shortcut, params, mutates.
#[wasm_bindgen]
pub fn commands() -> String {
    Session::new(Doc::new()).registry.describe().to_string()
}

/// Adds a font (TTF, OTF or TTC bytes) for every document in this instance.
#[wasm_bindgen(js_name = addFont)]
pub fn add_font(bytes: &[u8]) -> usize {
    wordcraft_fonts::FontDb::global().add_font(bytes.to_vec())
}
