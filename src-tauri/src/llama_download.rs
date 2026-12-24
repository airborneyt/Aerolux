// ════════════════════════════════════════════════════════════════════
// llama_download.rs
// Downloads and extracts the llama-server binary, and downloads the
// Gemma 4 E4B model + mmproj pair, on first AI use.
//
// Two independently-retryable downloads (binary vs model+mmproj), each
// streamed with progress events for a split progress bar on the
// frontend ('llama:download-progress' with a target field).
//
// No resume support yet (restart-from-scratch on failure/retry) —
// deliberately deferred to 2.1. The streaming-with-known-total-size
// approach here is structured so resume can be added later as an
// additive change (Range header + append-instead-of-overwrite) rather
// than a rework.
//
// Files land in:
//   app_data_dir/bin/llama-server(.exe)      — extracted from archive
//   app_data_dir/models/<model file>.gguf
//   app_data_dir/models/<mmproj file>.gguf
// ════════════════════════════════════════════════════════════════════

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use tauri::{AppHandle, Emitter, Manager, Runtime};

// ── pinned release ───────────────────────────────────────────────────
// IMPORTANT: re-verify this tag against the real current release at
// https://github.com/ggml-org/llama.cpp/releases immediately before
// shipping — it WILL be out of date by the time 2.0 actually ships,
// llama.cpp cuts releases multiple times a day. This value must be
// updated deliberately at ship time, not trusted as "current" just
// because it was correct when this file was written.
const LLAMA_CPP_TAG: &str = "b9740";

// ── model source (Hugging Face, ggml-org first-party GGUF release) ──
// Pinned to an exact repo revision (not the moving `main` branch) plus
// SHA-256 digests of both files at that revision (HF tree API `lfs.oid`
// values). A mismatch fails the download closed and deletes the partial
// file — bump revision + digests together, deliberately.
const HF_MODEL_BASE: &str = "https://huggingface.co/ggml-org/gemma-4-E2B-it-GGUF/resolve/2a8538c2e2d4687953a86c422c7c623cfd022880";
const MODEL_FILENAME: &str = "gemma-4-E2B-it-Q4_0.gguf";
const MODEL_SHA256: &str = "8e30dff3ac4c8434c49a7036fa15564bdbb6044e42bf04550bf1a096ad7e6a52";
const MMPROJ_FILENAME: &str = "mmproj-gemma-4-E2B-it-Q8_0.gguf";
const MMPROJ_SHA256: &str = "042cc2561806cd3b5cb5efb25cab76911e3100c43cc09d854904f921924b1429";

#[derive(serde::Serialize, Clone)]
pub struct LlamaPaths {
    pub binary_path: Option<String>,
    pub model_path: Option<String>,
    pub mmproj_path: Option<String>,
}

// ── confirmed real asset names (verified against the live release
// page for tag b9740 — see naming pattern, not just this one tag) ───

#[derive(Debug, Clone, Copy, PartialEq)]
enum ArchiveKind {
    TarGz,
    Zip,
}

/// SHA-256 digests for LLAMA_CPP_TAG's assets, from the GitHub release
/// API (`assets[].digest`) for tag b9740, fetched 2026-12-17. When the
/// tag above is bumped, these pins must be refreshed from the new
/// release in the same change — a mismatch fails downloads closed.
fn binary_asset() -> Result<(String, ArchiveKind, &'static str), String> {
    let combo = (std::env::consts::OS, std::env::consts::ARCH);
    let (filename, kind, sha256) = match combo {
        ("macos", "aarch64") => (
            format!("llama-{LLAMA_CPP_TAG}-bin-macos-arm64.tar.gz"),
            ArchiveKind::TarGz,
            "cc976ae81bd5716d1b55efc5de14327c41957be2d6b7bf767f15ea965e61e8d1",
        ),
        ("macos", "x86_64") => (
            format!("llama-{LLAMA_CPP_TAG}-bin-macos-x64.tar.gz"),
            ArchiveKind::TarGz,
            "944d152b3c5860605cc4b701a5722613458f4a11d0d331be2f21940913a31165",
        ),
        ("windows", "x86_64") => (
            format!("llama-{LLAMA_CPP_TAG}-bin-win-vulkan-x64.zip"),
            ArchiveKind::Zip,
            "6a74f46aa247746d16612e9203542bef2ce95e46d2d89c9c41b775687e6a5415",
        ),
        ("linux", "x86_64") => (
            format!("llama-{LLAMA_CPP_TAG}-bin-ubuntu-vulkan-x64.tar.gz"),
            ArchiveKind::TarGz,
            "586862d7b364605d45d6da98b5ba3ecf7fa67af560a32e1fd4c94c00520bc32c",
        ),
        ("linux", "aarch64") => (
            format!("llama-{LLAMA_CPP_TAG}-bin-ubuntu-vulkan-arm64.tar.gz"),
            ArchiveKind::TarGz,
            "f3415e7cd580bca9844641128a2c32007185195a005aeb30c5e8d1355d8899b0",
        ),
        _ => {
            return Err(format!(
                "No supported llama-server build for OS={}, ARCH={}",
                combo.0, combo.1
            ))
        }
    };
    Ok((filename, kind, sha256))
}

fn binary_asset_url() -> Result<(String, ArchiveKind, &'static str), String> {
    let (filename, kind, sha256) = binary_asset()?;
    Ok((
        format!(
            "https://github.com/ggml-org/llama.cpp/releases/download/{LLAMA_CPP_TAG}/{filename}"
        ),
        kind,
        sha256,
    ))
}

/// Case-insensitive SHA-256 comparison for pinned-digest verification.
fn sha256_matches(actual_hex: &str, expected_hex: &str) -> bool {
    actual_hex.trim().eq_ignore_ascii_case(expected_hex.trim())
}

fn hex_lower(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

// ── paths ────────────────────────────────────────────────────────────

fn bin_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("bin");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn models_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("models");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn binary_filename() -> &'static str {
    if cfg!(target_os = "windows") {
        "llama-server.exe"
    } else {
        "llama-server"
    }
}

#[tauri::command]
pub fn get_llama_paths<R: Runtime>(app: AppHandle<R>) -> Result<LlamaPaths, String> {
    // The binary is intentionally left wherever the archive extracted
    // it (see download_llama_binary's doc comment — moving it away
    // from sibling shared libraries breaks library resolution), so we
    // can't check one fixed path here. Search recursively, same logic
    // download_llama_binary itself uses to find it right after
    // extraction.
    let bin_root = bin_dir(&app)?;
    let bin_path = find_extracted_binary(&bin_root, binary_filename());

    let model_path = models_dir(&app)?.join(MODEL_FILENAME);
    let mmproj_path = models_dir(&app)?.join(MMPROJ_FILENAME);

    Ok(LlamaPaths {
        binary_path: bin_path.map(|p| p.to_string_lossy().to_string()),
        model_path: model_path
            .exists()
            .then(|| model_path.to_string_lossy().to_string()),
        mmproj_path: mmproj_path
            .exists()
            .then(|| mmproj_path.to_string_lossy().to_string()),
    })
}

// ── streaming download with progress events ─────────────────────────

/// Best-effort removal of a partial download, off the async runtime.
async fn remove_partial_file(dest: &Path) {
    let dest = dest.to_path_buf();
    let _ = tokio::task::spawn_blocking(move || {
        let _ = fs::remove_file(&dest);
    })
    .await;
}

async fn download_with_progress<R: Runtime>(
    app: &AppHandle<R>,
    url: &str,
    dest: &Path,
    target: &str,
    expected_sha256: Option<&str>,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        // GitHub Releases and HF both redirect; reqwest follows
        // redirects by default, this is just explicit about it.
        .redirect(reqwest::redirect::Policy::limited(10))
        .build()
        .map_err(|e| e.to_string())?;

    let response = client.get(url).send().await.map_err(|e| e.to_string())?;

    if !response.status().is_success() {
        return Err(format!(
            "Download failed for {target}: HTTP {} ({url})",
            response.status()
        ));
    }

    // Integrity: when `expected_sha256` is pinned (all current call
    // sites), the writer thread hashes the stream as it writes and the
    // result is verified below; a mismatch deletes the file and fails.
    // The streamed byte count must also match a declared
    // Content-Length when the server sends one, and any failure
    // removes the partial destination file so a truncated download
    // can never be mistaken for a complete model/binary
    // (get_llama_paths existence checks).

    let total_size = response.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;

    // A blocking writer thread owns the destination file and drains
    // chunks from a channel (tokio has no "fs" feature in this
    // build, so no tokio::fs::File); the async loop only forwards
    // network chunks and emits progress. Collecting every chunk in
    // memory before writing was rejected: the model download is
    // multiple GiB. The channel is unbounded, so sends never block
    // the runtime thread.
    let (tx, rx) = std::sync::mpsc::channel::<Vec<u8>>();
    let writer_dest = dest.to_path_buf();
    let writer = tokio::task::spawn_blocking(move || -> Result<String, String> {
        use sha2::{Digest, Sha256};
        let mut file = File::create(&writer_dest).map_err(|e| e.to_string())?;
        let mut hasher = Sha256::new();
        while let Ok(chunk) = rx.recv() {
            hasher.update(&chunk);
            file.write_all(&chunk).map_err(|e| e.to_string())?;
        }
        let digest = hasher.finalize();
        Ok(hex_lower(&digest))
    });

    let mut stream = response.bytes_stream();
    let mut last_emitted_pct = u32::MAX; // force the first emit
    let mut stream_err: Option<String> = None;
    let mut send_failed = false;

    while let Some(chunk) = stream.next().await {
        let chunk = match chunk {
            Ok(c) => c,
            Err(e) => {
                stream_err = Some(e.to_string());
                break;
            }
        };
        if tx.send(chunk.to_vec()).is_err() {
            // Writer thread is gone (its error is reported below).
            send_failed = true;
            break;
        }
        downloaded += chunk.len() as u64;

        let pct = if total_size > 0 {
            ((downloaded as f64 / total_size as f64) * 100.0) as u32
        } else {
            0
        };

        // Avoid flooding the frontend with an event per chunk — only
        // emit when the integer percentage actually changes.
        if pct != last_emitted_pct {
            last_emitted_pct = pct;
            let _ = app.emit(
                "llama:download-progress",
                serde_json::json!({
                    "target":     target,
                    "downloaded": downloaded,
                    "total":      total_size,
                    "percent":    pct,
                }),
            );
        }
    }

    drop(tx);
    let writer_result = match writer.await {
        Ok(r) => r,
        Err(_) => Err("download writer task failed".to_string()),
    };

    // Every failure path below deletes the partial destination
    // (after the writer has finished, so the file is closed).
    if let Some(e) = stream_err {
        remove_partial_file(dest).await;
        return Err(e);
    }
    let actual_sha256 = match writer_result {
        Ok(hex) if !send_failed => hex,
        Ok(_) => {
            remove_partial_file(dest).await;
            return Err("download writer stopped".into());
        }
        Err(e) => {
            remove_partial_file(dest).await;
            return Err(e);
        }
    };
    if let Some(expected) = expected_sha256 {
        if !sha256_matches(&actual_sha256, expected) {
            remove_partial_file(dest).await;
            return Err(format!(
                "Checksum mismatch for {target}: expected sha256 {expected}, got {actual_sha256} — download deleted"
            ));
        }
    }
    if total_size > 0 && downloaded != total_size {
        remove_partial_file(dest).await;
        return Err(format!(
            "Download incomplete for {target}: {downloaded} of {total_size} bytes"
        ));
    }

    let _ = app.emit(
        "llama:download-complete",
        serde_json::json!({ "target": target }),
    );
    Ok(())
}

// ── archive extraction ───────────────────────────────────────────────
// llama.cpp's release assets are archives containing several binaries
// and shared libraries (llama-server, llama-cli, llama-bench, .so/.dll
// dependencies), not a single standalone executable. We extract the
// WHOLE archive contents into app_data_dir/bin/ (not just llama-server
// in isolation) because llama-server typically depends on sibling
// shared libraries (e.g. libggml*.so/.dylib, ggml-vulkan backend libs)
// being present alongside it — extracting only the one file would
// likely produce a binary that fails to launch with a missing-library
// error.

fn extract_tar_gz(archive_path: &Path, dest_dir: &Path) -> Result<(), String> {
    let file = File::open(archive_path).map_err(|e| e.to_string())?;
    let decoder = flate2::read::GzDecoder::new(file);
    let mut archive = tar::Archive::new(decoder);
    archive.unpack(dest_dir).map_err(|e| e.to_string())?;
    Ok(())
}

fn extract_zip(archive_path: &Path, dest_dir: &Path) -> Result<(), String> {
    let file = File::open(archive_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let out_path = match entry.enclosed_name() {
            Some(p) => dest_dir.join(p),
            None => continue, // skip entries with unsafe/invalid paths
        };

        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out_file = File::create(&out_path).map_err(|e| e.to_string())?;
            io::copy(&mut entry, &mut out_file).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// After extraction, the actual llama-server executable may sit inside
/// a subdirectory (archives are not guaranteed to extract flat) —
/// search recursively for it rather than assuming a fixed layout,
/// since the internal archive structure differs across llama.cpp
/// releases and was not exhaustively verified for every platform here.
fn find_extracted_binary(search_root: &Path, expected_name: &str) -> Option<PathBuf> {
    let entries = fs::read_dir(search_root).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if let Some(found) = find_extracted_binary(&path, expected_name) {
                return Some(found);
            }
        } else if path.file_name().and_then(|n| n.to_str()) == Some(expected_name) {
            return Some(path);
        }
    }
    None
}

// ── commands ─────────────────────────────────────────────────────────

#[tauri::command]
pub async fn download_llama_binary<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    let (url, kind, binary_sha256) = binary_asset_url()?;
    let bin_destination_dir = bin_dir(&app)?;

    let archive_ext = match kind {
        ArchiveKind::TarGz => "tar.gz",
        ArchiveKind::Zip => "zip",
    };
    let archive_path = bin_destination_dir.join(format!("download.{archive_ext}"));

    download_with_progress(&app, &url, &archive_path, "binary", Some(binary_sha256)).await?;

    let _ = app.emit(
        "llama:download-progress",
        serde_json::json!({
            "target": "binary", "percent": 100, "extracting": true,
        }),
    );

    // Extraction is blocking file IO; keep it off the async runtime.
    let extract_archive = archive_path.clone();
    let extract_dir = bin_destination_dir.clone();
    let extract_result = match tokio::task::spawn_blocking(move || match kind {
        ArchiveKind::TarGz => extract_tar_gz(&extract_archive, &extract_dir),
        ArchiveKind::Zip => extract_zip(&extract_archive, &extract_dir),
    })
    .await
    {
        Ok(r) => r,
        Err(_) => Err("archive extraction task failed".to_string()),
    };
    if let Err(e) = extract_result {
        remove_partial_file(&archive_path).await;
        return Err(e);
    }

    let _ = fs::remove_file(&archive_path); // archive itself is no longer needed once extracted

    let expected_name = binary_filename();
    let found = find_extracted_binary(&bin_destination_dir, expected_name)
        .ok_or_else(|| format!(
            "Extracted archive but could not locate '{expected_name}' inside it — \
             the archive's internal layout may differ from what was expected for this release/platform."
        ))?;

    // CRITICAL: do NOT move the binary out of its extracted directory.
    // llama-server depends on sibling .dylib/.so files sitting next to
    // it (libllama-server-impl, libggml*, libmtmd, etc.) via @rpath-
    // relative lookups on macOS (and equivalent relative lookups on
    // Linux/Windows) — moving only the executable leaves those
    // libraries behind and the binary fails to launch with a
    // "Library not loaded" error. The binary stays wherever the
    // archive put it; llama_server.rs's spawn logic sets the child
    // process's working directory to this same folder so the relative
    // library lookups resolve correctly.
    let final_path = found;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(metadata) = fs::metadata(&final_path) {
            let mut perms = metadata.permissions();
            perms.set_mode(0o755);
            let _ = fs::set_permissions(&final_path, perms);
        }
    }

    Ok(final_path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn download_llama_model<R: Runtime>(
    app: AppHandle<R>,
) -> Result<(String, String), String> {
    let model_url = format!("{HF_MODEL_BASE}/{MODEL_FILENAME}");
    let mmproj_url = format!("{HF_MODEL_BASE}/{MMPROJ_FILENAME}");
    let model_dest = models_dir(&app)?.join(MODEL_FILENAME);
    let mmproj_dest = models_dir(&app)?.join(MMPROJ_FILENAME);

    download_with_progress(&app, &model_url, &model_dest, "model", Some(MODEL_SHA256)).await?;
    download_with_progress(
        &app,
        &mmproj_url,
        &mmproj_dest,
        "mmproj",
        Some(MMPROJ_SHA256),
    )
    .await?;

    Ok((
        model_dest.to_string_lossy().to_string(),
        mmproj_dest.to_string_lossy().to_string(),
    ))
}

// delete –––––––––––––––––––––––––––––––––––––––––––––––––––––––––––

#[tauri::command]
pub fn delete_llama_model<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    app.state::<std::sync::Mutex<crate::llama_server::LlamaServerState>>()
        .lock()
        .map_err(|e| e.to_string())?
        .stop();
    let dir = models_dir(&app)?;
    for name in [MODEL_FILENAME, MMPROJ_FILENAME] {
        let path = dir.join(name);
        if path.exists() {
            fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
    }
    let _ = app.emit("llama:server-stopped", ());
    Ok(())
}
