//! A headless PdfCraft document for JavaScript. Every call goes through PdfCraft's own tool set
//! (`Automation::call`), the same one its CLI and MCP server use. Opening and saving use the two
//! byte functions our patch adds (patches/pdfcraft), since `doc_open` and `doc_save` take paths.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as B64;
use pdfcraft_automation::{Automation, Content, tools};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

/// UTC seconds since the epoch, from the JavaScript clock (wasm32 has none of its own).
fn clock() -> i64 {
    (js_sys::Date::now() / 1000.0) as i64
}

/// The local zone's seconds east of UTC, asked each time (daylight saving changes it).
fn utc_offset() -> i64 {
    -(js_sys::Date::new_0().get_timezone_offset() * 60.0) as i64
}

/// A tool's output parts as JSON: data parts as they are, a PNG as `{type, width, height, data}` (base64).
fn contents(parts: Vec<Content>) -> Value {
    let mut list: Vec<Value> = parts
        .into_iter()
        .map(|p| match p {
            Content::Json(v) => v,
            Content::Png { data, width, height } => json!({ "type": "image/png", "width": width, "height": height, "data": B64.encode(data) }),
        })
        .collect();
    if list.len() == 1 { list.pop().unwrap_or(Value::Null) } else { Value::Array(list) }
}

/// Whether `tool` has a `doc` parameter, from its schema (read once).
fn takes_doc(tool: &str) -> bool {
    static WITH_DOC: std::sync::OnceLock<std::collections::HashSet<&'static str>> = std::sync::OnceLock::new();
    WITH_DOC.get_or_init(|| tools().into_iter().filter(|t| t.input_schema.pointer("/properties/doc").is_some()).map(|t| t.name).collect()).contains(tool)
}

#[wasm_bindgen]
pub struct Pdf {
    auto: Automation,
    doc: u64,
}

#[wasm_bindgen]
impl Pdf {
    /// Opens a PDF from its bytes. `password` opens an encrypted one.
    pub fn open(name: &str, bytes: Vec<u8>, password: Option<String>) -> Result<Pdf, JsError> {
        let mut auto = Automation::new().with_wall_clock(clock, utc_offset);
        let summary = auto.open_bytes(name, bytes, password.as_deref()).map_err(err)?;
        let doc = summary.get("doc").and_then(Value::as_u64).ok_or_else(|| err("the opened document has no id"))?;
        Ok(Pdf { auto, doc })
    }

    /// The id the tools take for this document (`doc`).
    #[wasm_bindgen(getter)]
    pub fn doc(&self) -> u64 {
        self.doc
    }

    /// Runs one PdfCraft tool, such as `text_extract` or `form_fill`. `params` is JSON text; `doc`
    /// defaults to this document. Returns the tool's output as JSON text (PNG parts in base64).
    pub fn execute(&mut self, tool: &str, params: Option<String>) -> Result<String, JsError> {
        let mut args: Value = match params.as_deref().map(str::trim) {
            Some(t) if !t.is_empty() => serde_json::from_str(t).map_err(err)?,
            _ => json!({}),
        };
        // Only tools that take a document get it: the others refuse arguments they don't know.
        if let Some(map) = args.as_object_mut()
            && takes_doc(tool)
        {
            map.entry("doc").or_insert(json!(self.doc));
        }
        let parts = self.auto.call(tool, &args).map_err(err)?;
        Ok(contents(parts).to_string())
    }

    /// One page as PNG bytes. `page` counts from 0; `scale` is pixels per point (1 = 72 dpi, at most 600 dpi).
    pub fn render(&mut self, page: Option<u32>, scale: Option<f64>) -> Result<Vec<u8>, JsError> {
        let dpi = (scale.unwrap_or(2.0) * 72.0).clamp(1.0, 600.0);
        let args = json!({ "doc": self.doc, "page": page.unwrap_or(0) + 1, "dpi": dpi });
        for part in self.auto.call("page_render", &args).map_err(err)? {
            if let Content::Png { data, .. } = part {
                return Ok(data);
            }
        }
        Err(err("page_render returned no image"))
    }

    /// The bytes of this document, or of another open one (`doc`, such as a tool's new result):
    /// `full` rewrites the file, otherwise changes are appended to the original.
    pub fn save(&mut self, full: Option<bool>, doc: Option<u64>) -> Result<Vec<u8>, JsError> {
        self.auto.save_bytes(doc.unwrap_or(self.doc), full.unwrap_or(false)).map_err(err)
    }
}

/// Every tool, as JSON text: name, title, description and its JSON Schema (`input_schema`).
#[wasm_bindgen]
pub fn commands() -> String {
    let list: Vec<Value> =
        tools().iter().map(|t| json!({ "id": t.name, "title": t.title, "description": t.description, "input_schema": t.input_schema })).collect();
    Value::Array(list).to_string()
}
