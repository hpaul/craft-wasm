//! A headless GridCraft workbook for JavaScript. Every call goes through the engine's own
//! command registry (`Session::execute_headless`), the same one the CLI and MCP server use.

use gridcraft_engine::Session;
use gridcraft_engine::io::{base64_decode, base64_encode};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

#[wasm_bindgen]
pub struct Workbook {
    session: Session,
}

#[wasm_bindgen]
impl Workbook {
    /// A new, empty workbook.
    #[wasm_bindgen(constructor)]
    pub fn new() -> Result<Workbook, JsError> {
        let mut wb = Workbook { session: Session::new() };
        wb.run("file.new", json!({}))?;
        Ok(wb)
    }

    /// Opens a file from its bytes. `name` picks the format by extension (xlsx, xls, xlsb, ods, csv, tsv, json).
    pub fn open(name: &str, bytes: &[u8], password: Option<String>) -> Result<Workbook, JsError> {
        let mut wb = Workbook { session: Session::new() };
        let mut params = json!({ "name": name, "base64": base64_encode(bytes) });
        if let Some(p) = password {
            params["password"] = Value::String(p);
        }
        wb.run("file.open", params)?;
        Ok(wb)
    }

    /// Runs one engine command, such as `cell.set` with `{"cell":"A1","input":"=1+1"}`.
    /// Takes and returns JSON text.
    pub fn execute(&mut self, command: &str, params: &str) -> Result<String, JsError> {
        let params: Value = if params.trim().is_empty() { json!({}) } else { serde_json::from_str(params).map_err(err)? };
        Ok(self.run(command, params)?.to_string())
    }

    /// The workbook as file bytes: xlsx (default), csv, tsv, json, html or pdf. `options` is JSON
    /// text; for pdf it takes the print options of `file.exportPdf` (`sheets`, `range`, `fitToPage`).
    pub fn save(&mut self, format: Option<String>, options: Option<String>) -> Result<Vec<u8>, JsError> {
        let format = format.unwrap_or_else(|| "xlsx".into());
        let mut params: Value = match options.as_deref().map(str::trim) {
            Some(o) if !o.is_empty() => serde_json::from_str(o).map_err(err)?,
            _ => json!({}),
        };
        let command = if format == "pdf" {
            "file.exportPdf"
        } else {
            params["format"] = Value::String(format);
            "file.saveBytes"
        };
        let out = self.run(command, params)?;
        let b64 = out.get("base64").and_then(Value::as_str).ok_or_else(|| err(format!("{command} returned no data")))?;
        base64_decode(b64).ok_or_else(|| err(format!("{command} returned invalid base64")))
    }

    fn run(&mut self, command: &str, params: Value) -> Result<Value, JsError> {
        self.session.execute_headless(command, params).map_err(err)
    }
}

/// Every command the engine knows, as JSON text: id, label, params, enabled.
#[wasm_bindgen]
pub fn commands() -> String {
    serde_json::to_string(&Session::new().commands()).unwrap_or_else(|_| "[]".into())
}
