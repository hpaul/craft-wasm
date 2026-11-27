//! Headless PdfCraft documents for JavaScript, built for wasm32-wasip1 with plain C exports. Every
//! call goes through PdfCraft's own tool set (`Automation::call`), the same one its CLI and MCP
//! server use. Opening and saving use the two byte functions our patch adds (patches/pdfcraft);
//! tools that take a path (`doc_combine`, `page_insert_file` …) read and write the WASI file tree
//! the JavaScript side provides.
//!
//! The protocol: JavaScript copies a request into memory from `alloc` and passes it to a call,
//! which takes ownership of it. Each call returns 0 (ok) or 1 (error) and leaves its reply at
//! `out_ptr`/`out_len` until the next call. JSON calls reply `{"ok":true,"result":…}` or
//! `{"ok":false,"error":"…"}`; byte calls (render, save) reply with the bytes, or that error JSON.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as B64;
use pdfcraft_automation::{Automation, Content, tools};
use serde_json::{Value, json};
use std::cell::RefCell;
use std::collections::HashMap;

#[link(wasm_import_module = "craft")]
unsafe extern "C" {
    /// The local zone's seconds east of UTC, from JavaScript: WASI has a clock but no time zone.
    #[link_name = "utc_offset"]
    fn host_utc_offset() -> i64;
}

/// UTC seconds since the epoch, from the WASI clock.
fn clock() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// Asked each time, since daylight saving changes it.
fn utc_offset() -> i64 {
    unsafe { host_utc_offset() }
}

/// One open document: its own tool session, as `Pdf.open` made before, and the id the tools take.
struct Doc {
    auto: Automation,
    doc: u64,
}

thread_local! {
    static DOCS: RefCell<HashMap<u32, Doc>> = RefCell::new(HashMap::new());
    static NEXT: RefCell<u32> = const { RefCell::new(1) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

type Reply = Result<Vec<u8>, String>;

/// Stores a reply for `out_ptr`/`out_len` and returns the status.
fn reply(r: Reply) -> i32 {
    let (status, bytes) = match r {
        Ok(b) => (0, b),
        Err(e) => (1, json!({ "ok": false, "error": e }).to_string().into_bytes()),
    };
    OUT.with(|o| *o.borrow_mut() = bytes);
    status
}

fn ok_json(result: Value) -> Reply {
    Ok(json!({ "ok": true, "result": result }).to_string().into_bytes())
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// Takes back a buffer JavaScript filled from `alloc`.
fn take(ptr: *mut u8, len: usize) -> Vec<u8> {
    unsafe { Vec::from_raw_parts(ptr, len, len) }
}

fn with_doc<T>(handle: u32, f: impl FnOnce(&mut Doc) -> Result<T, String>) -> Result<T, String> {
    DOCS.with(|d| match d.borrow_mut().get_mut(&handle) {
        Some(doc) => f(doc),
        None => Err("this document is closed".to_string()),
    })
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

/// Memory for a request, which the call it is passed to takes over.
#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// Frees memory from `alloc` that was not passed to a call. (Not `free`: that is libc's.)
#[unsafe(no_mangle)]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    drop(unsafe { Vec::from_raw_parts(ptr, 0, len) });
}

/// Where the last call's reply is.
#[unsafe(no_mangle)]
pub extern "C" fn out_ptr() -> *const u8 {
    OUT.with(|o| o.borrow().as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn out_len() -> usize {
    OUT.with(|o| o.borrow().len())
}

/// Opens a PDF from its bytes. Request: `{name, password?}`. Result: `{handle, doc}`.
#[unsafe(no_mangle)]
pub extern "C" fn pdf_open(req: *mut u8, req_len: usize, bytes: *mut u8, bytes_len: usize) -> i32 {
    let req = take(req, req_len);
    let bytes = take(bytes, bytes_len);
    reply((|| {
        let req: Value = serde_json::from_slice(&req).map_err(err)?;
        let name = req.get("name").and_then(Value::as_str).unwrap_or("document.pdf");
        let password = req.get("password").and_then(Value::as_str);
        let mut auto = Automation::new().with_wall_clock(clock, utc_offset);
        let summary = auto.open_bytes(name, bytes, password).map_err(err)?;
        let doc = summary.get("doc").and_then(Value::as_u64).ok_or("the opened document has no id")?;
        let handle = NEXT.with(|n| {
            let mut n = n.borrow_mut();
            let h = *n;
            *n += 1;
            h
        });
        DOCS.with(|d| d.borrow_mut().insert(handle, Doc { auto, doc }));
        ok_json(json!({ "handle": handle, "doc": doc }))
    })())
}

/// Runs one PdfCraft tool. Request: `{tool, params?, cwd?}`; `doc` defaults to this document, and
/// relative paths resolve against `cwd` (default `/`). Result: the tool's output (PNG parts in base64).
#[unsafe(no_mangle)]
pub extern "C" fn pdf_execute(handle: u32, req: *mut u8, req_len: usize) -> i32 {
    let req = take(req, req_len);
    reply((|| {
        let req: Value = serde_json::from_slice(&req).map_err(err)?;
        let tool = req.get("tool").and_then(Value::as_str).unwrap_or("");
        let mut args = match req.get("params") {
            Some(v) if !v.is_null() => v.clone(),
            _ => json!({}),
        };
        let cwd = req.get("cwd").and_then(Value::as_str).unwrap_or("/");
        std::env::set_current_dir(cwd).map_err(|e| format!("cwd {cwd}: {e}"))?;
        with_doc(handle, |d| {
            // Only tools that take a document get it: the others refuse arguments they don't know.
            if let Some(map) = args.as_object_mut()
                && takes_doc(tool)
            {
                map.entry("doc").or_insert(json!(d.doc));
            }
            let parts = d.auto.call(tool, &args).map_err(err)?;
            ok_json(contents(parts))
        })
    })())
}

/// One page as PNG bytes. `page` counts from 0; `scale` is pixels per point (1 = 72 dpi, at most 600 dpi).
#[unsafe(no_mangle)]
pub extern "C" fn pdf_render(handle: u32, page: u32, scale: f64) -> i32 {
    reply(with_doc(handle, |d| {
        let dpi = (scale * 72.0).clamp(1.0, 600.0);
        let args = json!({ "doc": d.doc, "page": page + 1, "dpi": dpi });
        for part in d.auto.call("page_render", &args).map_err(err)? {
            if let Content::Png { data, .. } = part {
                return Ok(data);
            }
        }
        Err("page_render returned no image".to_string())
    }))
}

/// The bytes of this document, or of another open one in its session (`doc` ≥ 0, such as a tool's
/// new result): `full` (1) rewrites the file, otherwise changes are appended to the original.
#[unsafe(no_mangle)]
pub extern "C" fn pdf_save(handle: u32, full: i32, doc: i64) -> i32 {
    reply(with_doc(handle, |d| {
        let id = if doc < 0 { d.doc } else { doc as u64 };
        d.auto.save_bytes(id, full != 0).map_err(err)
    }))
}

/// Frees a document and its tool session.
#[unsafe(no_mangle)]
pub extern "C" fn pdf_close(handle: u32) {
    DOCS.with(|d| d.borrow_mut().remove(&handle));
}

/// Every tool: name, title, description and its JSON Schema (`input_schema`).
#[unsafe(no_mangle)]
pub extern "C" fn commands() -> i32 {
    let list: Vec<Value> =
        tools().iter().map(|t| json!({ "id": t.name, "title": t.title, "description": t.description, "input_schema": t.input_schema })).collect();
    reply(ok_json(Value::Array(list)))
}
