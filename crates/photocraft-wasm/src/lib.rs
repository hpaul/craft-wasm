//! A headless PhotoCraft document for JavaScript. Every edit goes through the engine's own
//! command registry (`Session::execute`), the same one the CLI and MCP server use. Opening and
//! saving use the engine's byte functions (`photocraft_io::import_with_options` and `export`),
//! which its browser build uses too, so the upstream source needs no patch.

use photocraft_engine::{Session, file_cmds, inspect};
use photocraft_io::{ExportOptions, ImportOptions};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

fn options(text: Option<String>) -> Result<Value, JsError> {
    match text.as_deref().map(str::trim) {
        Some(t) if !t.is_empty() => serde_json::from_str(t).map_err(err),
        _ => Ok(json!({})),
    }
}

#[wasm_bindgen]
pub struct Photo {
    session: Session,
    /// Notes from opening and saving (approximations, missing fonts), until `warnings()` takes them.
    warnings: Vec<String>,
}

impl Photo {
    fn active(&self) -> Result<&photocraft_engine::DocState, JsError> {
        self.session.active().ok_or_else(|| err("no document is open"))
    }
}

#[wasm_bindgen]
impl Photo {
    /// A new document. `options` is JSON text with `file.new`'s parameters
    /// (`width`, `height`, `resolution`, `colorMode`, `bitDepth`, `background`, `name` …).
    pub fn create(options_json: Option<String>) -> Result<Photo, JsError> {
        let mut session = Session::new();
        session.execute("file.new", options(options_json)?).map_err(err)?;
        Ok(Photo { session, warnings: Vec::new() })
    }

    /// Opens a file from its bytes; `name` picks the format by extension (psd, psb, png, jpg,
    /// webp, tif, heic, svg, kra, xcf, ora, pdn, af…, exr, pcraft …). `options` is JSON text:
    /// `approveHighMemory` (large PSD/PSB), `pdfDpi`.
    pub fn open(name: &str, bytes: &[u8], options_json: Option<String>) -> Result<Photo, JsError> {
        let o = options(options_json)?;
        let session = Session::new();
        let (mut document, mut warnings) = if name.rsplit('.').next().is_some_and(|e| e.eq_ignore_ascii_case(photocraft_format::EXTENSION)) {
            let document = photocraft_format::load_from_bytes(bytes).map_err(err)?;
            let warnings = photocraft_io::open_warnings(&document);
            (document, warnings)
        } else {
            let opts = ImportOptions {
                psd_high_memory_approved: o.get("approveHighMemory").and_then(Value::as_bool).unwrap_or(false),
                pdf_dpi: o.get("pdfDpi").and_then(Value::as_f64).map(|d| d as f32).unwrap_or(300.0),
                ..Default::default()
            };
            let r = photocraft_io::import_with_options(name, bytes, &opts).map_err(err)?;
            (r.document, r.warnings)
        };
        // Preferences › Raw Defaults › Resolution, as File › Open applies it.
        file_cmds::raw_defaults(&session, &warnings, &mut document);
        let mut photo = Photo { session, warnings: Vec::new() };
        photo.session.add_document(document, None);
        warnings.extend(photocraft_engine::type_extra_cmds::missing_font_warnings(&photo.active()?.doc));
        photo.warnings = warnings;
        Ok(photo)
    }

    /// Runs one engine command, such as `image.imageSize` with `{"width":1080}`. Takes and
    /// returns JSON text.
    pub fn execute(&mut self, command: &str, params: &str) -> Result<String, JsError> {
        let params: Value = if params.trim().is_empty() { json!({}) } else { serde_json::from_str(params).map_err(err)? };
        Ok(self.session.execute(command, params).map_err(err)?.to_string())
    }

    /// The document as file bytes in `format` (png, jpg, webp, tif, psd, psb, ora, pcraft, gif,
    /// bmp …). `options` is JSON text: `quality` (1–100, JPEG and lossy WebP), `lossless` (WebP),
    /// `tiffLayers`.
    pub fn save(&mut self, format: &str, options_json: Option<String>) -> Result<Vec<u8>, JsError> {
        let o = options(options_json)?;
        let ext = format.trim_start_matches('.').to_ascii_lowercase();
        let doc = self.active()?.doc.clone();
        if ext == photocraft_format::EXTENSION {
            return photocraft_format::save_to_bytes(&doc, &Default::default()).map_err(err);
        }
        // Nothing outside the bytes is read: a linked smart object is written as its pixels.
        let mut opts = ExportOptions { read_linked_files: false, ..Default::default() };
        if let Some(q) = o.get("quality").and_then(Value::as_u64) {
            let q = q.clamp(1, 100) as u8;
            opts.encode.jpeg_quality = q;
            opts.encode.webp_quality = q;
            opts.encode.webp_lossless = false;
        }
        if let Some(l) = o.get("lossless").and_then(Value::as_bool) {
            opts.encode.webp_lossless = l;
        }
        if let Some(t) = o.get("tiffLayers").and_then(Value::as_bool) {
            opts.tiff_layers = t;
        }
        let r = photocraft_io::export(&doc, &ext, &opts).map_err(err)?;
        self.warnings.extend(r.warnings);
        Ok(r.bytes)
    }

    /// The flattened image as PNG, scaled to fit `max_side` pixels (0 = full size).
    pub fn render(&self, max_side: u32) -> Result<Vec<u8>, JsError> {
        let doc = &self.active()?.doc;
        let side = if max_side == 0 { doc.size.width.max(doc.size.height) } else { max_side };
        let img = photocraft_compose::thumbnail(doc, side.max(1));
        let image = photocraft_codecs::Image::from_u8(img.width, img.height, photocraft_codecs::ChannelLayout::Rgba, img.pixels).map_err(err)?;
        photocraft_codecs::encode(&image, photocraft_codecs::Format::Png, &Default::default()).map_err(err)
    }

    /// The document as JSON text: size, mode, depth, resolution and its layers.
    pub fn info(&self) -> Result<String, JsError> {
        Ok(inspect::document(self.active()?).to_string())
    }

    /// Notes gathered since the last call (JSON array text), then cleared.
    pub fn warnings(&mut self) -> String {
        serde_json::to_string(&std::mem::take(&mut self.warnings)).unwrap_or_else(|_| "[]".into())
    }
}

/// Every command the engine knows, as JSON text: id, label, menu, params, enabled.
#[wasm_bindgen]
pub fn commands() -> String {
    Session::new().execute("command.list", json!({})).map(|v| v.to_string()).unwrap_or_else(|_| "[]".into())
}
