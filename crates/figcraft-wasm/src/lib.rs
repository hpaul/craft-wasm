//! A headless FigCraft design file for JavaScript. Every call goes through the engine's own
//! command registry (`Session::execute`), the same one the CLI and MCP server use.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as B64;
use figcraft_engine::Session;
use figcraft_engine::cmd::all_commands;
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

fn params(text: Option<String>) -> Result<Value, JsError> {
    match text.as_deref().map(str::trim) {
        Some(t) if !t.is_empty() => serde_json::from_str(t).map_err(err),
        _ => Ok(json!({})),
    }
}

fn data(out: &Value, command: &str) -> Result<Vec<u8>, JsError> {
    let b64 = out.get("data").and_then(Value::as_str).ok_or_else(|| err(format!("{command} returned no data")))?;
    B64.decode(b64).map_err(err)
}

#[wasm_bindgen]
pub struct Design {
    session: Session,
}

#[wasm_bindgen]
impl Design {
    /// A new design file with one empty page.
    #[wasm_bindgen(constructor)]
    pub fn new() -> Design {
        Design { session: Session::new() }
    }

    /// Opens a file from its bytes. `name` picks the format: .figcraft, .json (FigCraft or Figma
    /// REST API JSON), .fig, .penpot, .sketch (best effort), .svg, .png, .jpg.
    pub fn open(name: &str, bytes: &[u8]) -> Result<Design, JsError> {
        let mut design = Design { session: Session::empty() };
        design.run("file.open", json!({ "name": name, "data": B64.encode(bytes) }))?;
        Ok(design)
    }

    /// Runs one engine command, such as `shape.rectangle` with `{"x":0,"y":0,"width":100,"height":50}`.
    /// Takes and returns JSON text.
    pub fn execute(&mut self, command: &str, params_json: Option<String>) -> Result<String, JsError> {
        Ok(self.run(command, params(params_json)?)?.to_string())
    }

    /// The design file as `.figcraft` bytes (a zip of document.json and images).
    pub fn save(&mut self) -> Result<Vec<u8>, JsError> {
        let out = self.run("file.saveAs", json!({ "data": true }))?;
        data(&out, "file.saveAs")
    }

    /// Exports layers as png, jpg, webp, svg or pdf bytes. `options` is JSON text with the rest of
    /// `file.export`'s params: `ids` (default: the selection, else the page), `scale`, `size`, …
    pub fn export(&mut self, format: &str, options: Option<String>) -> Result<Vec<u8>, JsError> {
        let mut p = params(options)?;
        p["format"] = Value::String(format.into());
        let out = self.run("file.export", p)?;
        data(&out, "file.export")
    }

    fn run(&mut self, command: &str, params: Value) -> Result<Value, JsError> {
        self.session.execute(command, &params).map_err(err)
    }
}

/// Every command the engine knows, as JSON text: id, label, params, and whether it edits the document.
#[wasm_bindgen]
pub fn commands() -> String {
    let list: Vec<Value> = all_commands().iter().map(|c| json!({ "id": c.id, "label": c.label, "params": c.params, "history": c.history })).collect();
    Value::Array(list).to_string()
}

/// Adds a font (TTF, OTF or TTC bytes) for every design in this instance; returns the family names.
#[wasm_bindgen(js_name = addFont)]
pub fn add_font(bytes: &[u8]) -> Vec<String> {
    figcraft_text::load_font_bytes(bytes.to_vec())
}
