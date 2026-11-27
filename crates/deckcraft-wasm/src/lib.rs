//! A headless DeckCraft presentation for JavaScript. Every call goes through the engine's own
//! command registry (`Session::execute`), the same one the CLI and MCP server use.

use deckcraft_engine::Session;
use deckcraft_engine::cmd::{base64_decode, base64_encode};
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

#[wasm_bindgen]
pub struct Deck {
    session: Session,
}

#[wasm_bindgen]
impl Deck {
    /// A new presentation. `options` is JSON text for `file.new`, such as `{"theme":"Nocturne"}`.
    #[wasm_bindgen(constructor)]
    pub fn new(options: Option<String>) -> Result<Deck, JsError> {
        let mut deck = Deck { session: Session::new() };
        deck.run("file.new", params(options)?)?;
        Ok(deck)
    }

    /// Opens a presentation from its bytes: pptx, potx, ppsx, ppt (import) or deckcraft.
    pub fn open(name: &str, bytes: &[u8]) -> Result<Deck, JsError> {
        let mut deck = Deck { session: Session::new() };
        deck.run("file.openBytes", json!({ "name": name, "data": base64_encode(bytes) }))?;
        Ok(deck)
    }

    /// Runs one engine command, such as `slide.new` with `{"layout":"titleOnly","title":"Q3"}`.
    /// Takes and returns JSON text.
    pub fn execute(&mut self, command: &str, params_json: Option<String>) -> Result<String, JsError> {
        Ok(self.run(command, params(params_json)?)?.to_string())
    }

    /// The presentation as file bytes: pptx (default), potx, ppsx, pdf, deckcraft, outline or rtf.
    pub fn save(&mut self, format: Option<String>) -> Result<Vec<u8>, JsError> {
        let out = self.run("file.saveBytes", json!({ "format": format.unwrap_or_else(|| "pptx".into()) }))?;
        let b64 = out.get("data").and_then(Value::as_str).ok_or_else(|| err("file.saveBytes returned no data"))?;
        base64_decode(b64).ok_or_else(|| err("file.saveBytes returned invalid base64"))
    }

    /// One slide as PNG bytes. `slide` counts from 0; `scale` is pixels per point (1 = 72 dpi).
    pub fn render(&mut self, slide: Option<u32>, scale: Option<f64>) -> Result<Vec<u8>, JsError> {
        let mut p = json!({});
        if let Some(i) = slide {
            p["slide"] = json!(i);
        }
        if let Some(s) = scale {
            p["scale"] = json!(s);
        }
        let out = self.run("file.render", p)?;
        let b64 = out.get("png").and_then(Value::as_str).ok_or_else(|| err("file.render returned no image"))?;
        base64_decode(b64).ok_or_else(|| err("file.render returned invalid base64"))
    }

    fn run(&mut self, command: &str, params: Value) -> Result<Value, JsError> {
        self.session.execute(command, &params).map_err(err)
    }
}

/// Every command the engine knows, as JSON text: id, label, params, enabled.
#[wasm_bindgen]
pub fn commands() -> String {
    serde_json::to_string(&Session::new().commands()).unwrap_or_else(|_| "[]".into())
}

/// Adds a font (TTF, OTF or TTC bytes) for every presentation in this instance. The web build
/// carries only Inter and BIZ UDPGothic; add the fonts a deck names to render it faithfully.
#[wasm_bindgen(js_name = addFont)]
pub fn add_font(bytes: &[u8]) -> usize {
    deckcraft_fonts::FontDb::global().add_font(bytes.to_vec())
}
