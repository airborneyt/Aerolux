//! src-tauri/src/model-registry.rs
//! framework for encoder-calibration and perception-encoder models

use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const MANIFEST_URL: &str =
    "https://github.com/airborneyt/Aerolux/releases/latest/download/ambience-models.json";
pub const MANIFEST_VERSION: u32 = 1;
pub const RUNNABLE_ARCHITECTURES: &[&str] = &["dsp-mel-1"];
pub const KNOWN_ARCHITECTURES: &[&str] = &["dsp-mel-1", "perception-encoder-v1"];

pub fn manifest_url() -> String {
    std::env::var("AEROLUX_MODEL_MANIFEST_URL")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| MANIFEST_URL.to_string())
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PackEntry {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub version: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub licence: String,
    pub file: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub model_arch: String,
    pub perception_schema_version: u32,
    pub measured_schema_version: u32,
    #[serde(default)]
    pub dependencies: Vec<String>,
}

impl PackEntry {
    pub fn validate(&self) -> Result<(), String> {
        let slug = |s: &str| {
            !s.is_empty()
                && s.chars().count() <= 64
                && s.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        };
        if !slug(&self.id) {
            return Err(format!("model id '{}' is not a safe slug", self.id));
        }
        if self.name.trim().is_empty() || self.name.chars().count() > 80 {
            return Err(format!(
                "model '{}' needs a name of 1–80 characters",
                self.id
            ));
        }
        if !matches!(
            self.kind.as_str(),
            "encoder-calibration" | "perception-encoder"
        ) {
            return Err(format!("model '{}': unknown kind '{}'", self.id, self.kind));
        }
        if !slug(&self.version) {
            return Err(format!(
                "model '{}': unsafe version '{}'",
                self.id, self.version
            ));
        }
        if self.file.is_empty()
            || self.file.contains('/')
            || self.file.contains('\\')
            || self.file.contains("..")
        {
            return Err(format!("model '{}': file must be a bare filename", self.id));
        }
        if self.size_bytes == 0 || self.size_bytes > 512 * 1024 * 1024 {
            return Err(format!(
                "model '{}': implausible size {}",
                self.id, self.size_bytes
            ));
        }
        if self.sha256.len() != 64
            || !self
                .sha256
                .chars()
                .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        {
            return Err(format!(
                "model '{}': sha256 must be 64 lowercase hex chars",
                self.id
            ));
        }
        if !KNOWN_ARCHITECTURES.contains(&self.model_arch.as_str()) {
            return Err(format!(
                "model '{}': unknown architecture '{}'",
                self.id, self.model_arch
            ));
        }
        Ok(())
    }

    pub fn compatibility(&self) -> (bool, Vec<String>, bool) {
        let mut warnings = Vec::new();
        let mut compatible = true;
        if self.perception_schema_version != crate::audio::perception::PERCEPTION_SCHEMA_VERSION {
            compatible = false;
            warnings.push(format!(
                "needs perception schema v{}, this build has v{}",
                self.perception_schema_version,
                crate::audio::perception::PERCEPTION_SCHEMA_VERSION
            ));
        }
        if self.measured_schema_version != crate::audio::measured::MEASURED_SCHEMA_VERSION {
            compatible = false;
            warnings.push(format!(
                "needs measured schema v{}, this build has v{}",
                self.measured_schema_version,
                crate::audio::measured::MEASURED_SCHEMA_VERSION
            ));
        }
        for dep in &self.dependencies {
            if !matches!(dep.as_str(), "base-perception-v1" | "base-mapping-v1") {
                warnings.push(format!("declares unknown dependency '{dep}'"));
            }
        }
        let runnable = RUNNABLE_ARCHITECTURES.contains(&self.model_arch.as_str());
        if compatible && !runnable {
            warnings.push("no encoder runtime for this architecture in this build yet. pack installs as verified data only".into());
        }
        (compatible, warnings, runnable)
    }

    pub fn is_runnable(&self) -> bool {
        self.compatibility().2
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Manifest {
    pub manifest: u32,
    #[serde(default)]
    pub models: Vec<PackEntry>,
}

impl Manifest {
    pub fn validate(&self) -> Result<(), String> {
        if self.manifest > MANIFEST_VERSION {
            return Err(format!(
                "manifest format {} is newer than this build ({MANIFEST_VERSION}); update Aerolux",
                self.manifest
            ));
        }
        if self.manifest != MANIFEST_VERSION {
            return Err(format!("unsupported manifest format {}", self.manifest));
        }
        let mut seen = std::collections::HashSet::new();
        for m in &self.models {
            m.validate()?;
            if !seen.insert((m.id.clone(), m.version.clone())) {
                return Err(format!("duplicate manifest entry {}@{}", m.id, m.version));
            }
        }
        Ok(())
    }
}

pub fn compare_versions(a: &str, b: &str) -> std::cmp::Ordering {
    use std::cmp::Ordering;
    let pa: Vec<&str> = a.split('.').collect();
    let pb: Vec<&str> = b.split('.').collect();
    for i in 0..pa.len().max(pb.len()) {
        let (x, y) = (
            pa.get(i).copied().unwrap_or("0"),
            pb.get(i).copied().unwrap_or("0"),
        );
        let ord = match (x.parse::<u64>(), y.parse::<u64>()) {
            (Ok(nx), Ok(ny)) => nx.cmp(&ny),
            _ => x.cmp(y),
        };
        if ord != Ordering::Equal {
            return ord;
        }
    }
    Ordering::Equal
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct InstalledModel {
    pub entry: PackEntry,
    pub path: String,
    pub verified: bool,
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn sha256_file(path: &Path) -> Result<String, String> {
    use std::io::Read;
    let mut file =
        std::fs::File::open(path).map_err(|e| format!("could not read {}: {e}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("could not read {}: {e}", path.display()))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex(&hasher.finalize()))
}

pub fn scan_installed(cache_root: &Path) -> Vec<InstalledModel> {
    let mut out = Vec::new();
    let Ok(ids) = std::fs::read_dir(cache_root) else {
        return out;
    };
    for id_dir in ids.flatten() {
        if !id_dir.path().is_dir() || id_dir.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        let Ok(versions) = std::fs::read_dir(id_dir.path()) else {
            continue;
        };
        for v_dir in versions.flatten() {
            if !v_dir.path().is_dir() {
                continue;
            }
            let Ok(files) = std::fs::read_dir(v_dir.path()) else {
                continue;
            };
            for f in files.flatten() {
                let name = f.file_name().to_string_lossy().to_string();
                if name.ends_with(".model.json") || name.ends_with(".sha256") {
                    continue;
                }
                let sidecar = {
                    let mut s = f.path().clone().into_os_string();
                    s.push(".model.json");
                    PathBuf::from(s)
                };
                let Ok(meta_text) = std::fs::read_to_string(&sidecar) else {
                    continue;
                };
                let Ok(entry) = serde_json::from_str::<PackEntry>(&meta_text) else {
                    continue;
                };
                let sidecar_ok = std::fs::read_to_string({
                    let mut s = f.path().clone().into_os_string();
                    s.push(".sha256");
                    PathBuf::from(s)
                })
                .map(|s| s.trim() == entry.sha256)
                .unwrap_or(false);
                let verified = sidecar_ok
                    && sha256_file(&f.path())
                        .map(|digest| digest == entry.sha256)
                        .unwrap_or(false);
                out.push(InstalledModel {
                    entry,
                    path: f.path().to_string_lossy().to_string(),
                    verified,
                });
            }
        }
    }
    out.sort_by(|a, b| a.entry.id.cmp(&b.entry.id));
    out
}

pub fn remove_model(cache_root: &Path, id: &str) -> Result<(), String> {
    if id.is_empty() || id.contains('/') || id.contains('\\') || id.contains("..") {
        return Err("invalid model id".into());
    }
    let dir = cache_root.join(id);
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| format!("could not remove {id}: {e}"))?;
    }
    Ok(())
}

async fn fetch_bytes_limited(url: &str, limit: usize) -> Result<Vec<u8>, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("manifest fetch failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("manifest fetch failed: HTTP {}", resp.status()));
    }
    if let Some(len) = resp.content_length() {
        if len as usize > limit {
            return Err("manifest exceeds size limit".into());
        }
    }
    let mut out: Vec<u8> = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| format!("manifest read failed: {e}"))?;
        if out.len() + chunk.len() > limit {
            return Err("manifest exceeds size limit".into());
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

pub async fn fetch_manifest(url: &str) -> Result<Manifest, String> {
    let bytes = fetch_bytes_limited(url, 1 << 20).await?;
    let m: Manifest =
        serde_json::from_slice(&bytes).map_err(|e| format!("malformed manifest: {e}"))?;
    m.validate()?;
    Ok(m)
}

fn resolve_asset_url(manifest_url: &str, file: &str) -> Result<reqwest::Url, String> {
    let base = reqwest::Url::parse(manifest_url).map_err(|e| format!("bad manifest URL: {e}"))?;
    base.join(file)
        .map_err(|e| format!("bad asset reference '{file}': {e}"))
}

pub async fn download_pack<F>(
    entry: &PackEntry,
    manifest_base_url: &str,
    cache_root: &Path,
    mut on_progress: F,
) -> Result<InstalledModel, String>
where
    F: FnMut(u64, u64),
{
    entry.validate()?;
    let url = resolve_asset_url(manifest_base_url, &entry.file)?;
    let partial_dir = cache_root.join(".partial");
    let part_path = partial_dir.join(format!("{}-{}.part", entry.id, entry.version));

    let setup_path = part_path.clone();
    let entry_size = entry.size_bytes;
    let resume_from = match tokio::task::spawn_blocking(move || -> Result<u64, String> {
        if let Some(parent) = setup_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let existing = std::fs::metadata(&setup_path).map(|m| m.len()).unwrap_or(0);
        Ok(if existing > 0 && existing < entry_size {
            existing
        } else {
            0
        })
    })
    .await
    {
        Ok(Ok(n)) => n,
        Ok(Err(e)) => return Err(e),
        Err(_) => return Err("download setup task failed".into()),
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = client.get(url.clone());
    if resume_from > 0 {
        req = req.header(reqwest::header::RANGE, format!("bytes={resume_from}-"));
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("download failed: {e}"))?;
    let status = resp.status();
    let append = if resume_from > 0 && status == reqwest::StatusCode::PARTIAL_CONTENT {
        true
    } else if status.is_success() {
        false 
    } else {
        return Err(format!("download failed: HTTP {status} for {}", entry.file));
    };
    let start_len = if append { resume_from } else { 0 };

    let (tx, rx) = std::sync::mpsc::channel::<Vec<u8>>();
    let writer_path = part_path.clone();
    let writer = tokio::task::spawn_blocking(move || -> Result<(), String> {
        use std::io::{Seek, Write};
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(!append)
            .open(&writer_path)
            .map_err(|e| e.to_string())?;
        if append {
            file.seek(std::io::SeekFrom::End(0))
                .map_err(|e| e.to_string())?;
        }
        while let Ok(chunk) = rx.recv() {
            file.write_all(&chunk).map_err(|e| e.to_string())?;
        }
        Ok(())
    });

    let mut downloaded = start_len;
    on_progress(downloaded, entry.size_bytes);
    let mut stream_err: Option<String> = None;
    let mut send_failed = false;
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = match chunk {
            Ok(c) => c,
            Err(e) => {
                stream_err = Some(format!("download interrupted: {e}"));
                break;
            }
        };
        if tx.send(chunk.to_vec()).is_err() {
            send_failed = true;
            break;
        }
        downloaded += chunk.len() as u64;
        on_progress(downloaded, entry.size_bytes);
    }
    drop(tx);
    let writer_result = match writer.await {
        Ok(r) => r,
        Err(_) => Err("download writer task failed".into()),
    };
    if let Some(e) = stream_err {
        return Err(e);
    }
    match writer_result {
        Ok(()) if !send_failed => {}
        Ok(()) => return Err("download writer stopped".into()),
        Err(e) => return Err(e),
    }

    let fin_entry = entry.clone();
    let fin_root = cache_root.to_path_buf();
    let fin_part = part_path.clone();
    let dest = match tokio::task::spawn_blocking(move || -> Result<PathBuf, String> {
        let actual_size = std::fs::metadata(&fin_part).map(|m| m.len()).unwrap_or(0);
        if actual_size != fin_entry.size_bytes {
            return Err(format!(
                "download incomplete for {}: {} of {} bytes (partial kept for resume)",
                fin_entry.id, actual_size, fin_entry.size_bytes
            ));
        }
        let digest = sha256_file(&fin_part)?;
        if digest != fin_entry.sha256 {
            let _ = std::fs::remove_file(&fin_part);
            return Err(format!(
                "checksum mismatch for {}: expected {}, got {}. download discarded",
                fin_entry.id, fin_entry.sha256, digest
            ));
        }
        let dest_dir = fin_root.join(&fin_entry.id).join(&fin_entry.version);
        std::fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
        let dest = dest_dir.join(&fin_entry.file);
        std::fs::rename(&fin_part, &dest).map_err(|e| format!("install failed: {e}"))?;
        let meta_text = serde_json::to_string(&fin_entry).unwrap_or_default();
        let mut sidecar = dest.clone().into_os_string();
        sidecar.push(".model.json");
        std::fs::write(PathBuf::from(sidecar), meta_text).map_err(|e| e.to_string())?;
        let mut sha_sidecar = dest.clone().into_os_string();
        sha_sidecar.push(".sha256");
        std::fs::write(PathBuf::from(sha_sidecar), &fin_entry.sha256).map_err(|e| e.to_string())?;
        Ok(dest)
    })
    .await
    {
        Ok(Ok(d)) => d,
        Ok(Err(e)) => return Err(e),
        Err(_) => return Err("download finalise task failed".into()),
    };

    Ok(InstalledModel {
        entry: entry.clone(),
        path: dest.to_string_lossy().to_string(),
        verified: true,
    })
}

// runnable pack payload: dsp mel calibration –––––––––––––––––––––––

pub fn load_calibration_gains(path: &Path) -> Result<[f32; 32], String> {
    #[derive(Deserialize)]
    struct Pack {
        format: u32,
        architecture: String,
        gains: Vec<f32>,
    }
    let text = std::fs::read_to_string(path).map_err(|e| format!("could not read pack: {e}"))?;
    let pack: Pack =
        serde_json::from_str(&text).map_err(|e| format!("malformed calibration pack: {e}"))?;
    if pack.format != 1 {
        return Err(format!("unsupported calibration format {}", pack.format));
    }
    if pack.architecture != "dsp-mel-1" {
        return Err(format!(
            "calibration architecture '{}' is not dsp-mel-1",
            pack.architecture
        ));
    }
    if pack.gains.len() != 32 {
        return Err(format!(
            "calibration needs 32 gains, has {}",
            pack.gains.len()
        ));
    }
    let mut out = [1.0f32; 32];
    for (i, g) in pack.gains.iter().enumerate() {
        if !g.is_finite() || *g < 0.25 || *g > 4.0 {
            return Err(format!("gain {i} ({g}) outside 0.25..=4"));
        }
        out[i] = *g;
    }
    Ok(out)
}

pub fn installed_calibration_gains(cache_root: &Path) -> Option<[f32; 32]> {
    let mut installed = scan_installed(cache_root);
    installed
        .retain(|m| m.entry.kind == "encoder-calibration" && m.verified && m.entry.is_runnable());
    installed.sort_by(|a, b| {
        a.entry
            .id
            .cmp(&b.entry.id)
            .then(compare_versions(&a.entry.version, &b.entry.version))
    });
    let newest = installed.last()?;
    load_calibration_gains(Path::new(&newest.path)).ok()
}

// tauri commands and calibration sync ––––––––––––––––––––––––––––––

fn cache_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    app.path()
        .app_data_dir()
        .map(|d| d.join("models"))
        .map_err(|e| e.to_string())
}

pub fn sync_calibration(app: &tauri::AppHandle) {
    use tauri::Manager;
    let Ok(root) = cache_root(app) else { return };
    let gains = installed_calibration_gains(&root).unwrap_or([1.0; 32]);
    if let Some(service) = app.try_state::<crate::audio::AudioService>() {
        service.set_encoder_calibration(gains);
    }
}

fn entry_json(entry: &PackEntry, installed: &[InstalledModel]) -> serde_json::Value {
    let (compatible, warnings, runnable) = entry.compatibility();
    let mine: Vec<&InstalledModel> = installed
        .iter()
        .filter(|m| m.entry.id == entry.id)
        .collect();
    let installed_version = mine
        .iter()
        .map(|m| m.entry.version.clone())
        .max_by(|a, b| compare_versions(a, b));
    let update_available = installed_version
        .as_ref()
        .map(|v| compare_versions(&entry.version, v) == std::cmp::Ordering::Greater)
        .unwrap_or(false);
    serde_json::json!({
        "id": entry.id,
        "name": entry.name,
        "kind": entry.kind,
        "version": entry.version,
        "description": entry.description,
        "licence": entry.licence,
        "file": entry.file,
        "size_bytes": entry.size_bytes,
        "sha256": entry.sha256,
        "model_arch": entry.model_arch,
        "compatible": compatible,
        "runnable": runnable,
        "warnings": warnings,
        "installed_version": installed_version,
        "update_available": update_available,
    })
}

async fn status_value(app: &tauri::AppHandle) -> Result<serde_json::Value, String> {
    let root = cache_root(app)?;
    let installed = scan_installed(&root);
    let installed_json: Vec<serde_json::Value> = installed
        .iter()
        .map(|m| {
            serde_json::json!({
                "id": m.entry.id,
                "name": m.entry.name,
                "kind": m.entry.kind,
                "version": m.entry.version,
                "size_bytes": m.entry.size_bytes,
                "verified": m.verified,
                "runnable": m.entry.is_runnable(),
            })
        })
        .collect();
    let url = manifest_url();
    match fetch_manifest(&url).await {
        Ok(manifest) => {
            let available: Vec<serde_json::Value> = manifest
                .models
                .iter()
                .map(|e| entry_json(e, &installed))
                .collect();
            Ok(serde_json::json!({
                "manifest_url": url,
                "manifest_error": null,
                "available": available,
                "installed": installed_json,
            }))
        }
        Err(e) => Ok(serde_json::json!({
            "manifest_url": url,
            "manifest_error": e,
            "available": [],
            "installed": installed_json,
        })),
    }
}

#[tauri::command]
pub async fn models_status(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    status_value(&app).await
}

#[tauri::command]
pub async fn models_download(
    app: tauri::AppHandle,
    id: String,
) -> Result<serde_json::Value, String> {
    use tauri::Emitter;
    let root = cache_root(&app)?;
    let root_for_mkdir = root.clone();
    match tokio::task::spawn_blocking(move || {
        std::fs::create_dir_all(&root_for_mkdir).map_err(|e| e.to_string())
    })
    .await
    {
        Ok(r) => r?,
        Err(_) => return Err("cache directory task failed".into()),
    }
    let url = manifest_url();
    let manifest = fetch_manifest(&url).await?;
    let entry = manifest
        .models
        .iter()
        .filter(|m| m.id == id)
        .max_by(|a, b| compare_versions(&a.version, &b.version))
        .ok_or_else(|| format!("no model '{id}' in the release manifest"))?
        .clone();
    let (compatible, warnings, _) = entry.compatibility();
    if !compatible {
        return Err(format!(
            "model '{id}' is incompatible with this build: {}",
            warnings.join("; ")
        ));
    }
    let progress_app = app.clone();
    let progress_id = id.clone();
    let _installed = download_pack(&entry, &url, &root, move |done, total| {
        let percent = (done * 100).checked_div(total).unwrap_or(0) as u32;
        let _ = progress_app.emit(
            "models:download-progress",
            serde_json::json!({ "id": progress_id, "downloaded": done, "total": total, "percent": percent }),
        );
    })
    .await?;
    sync_calibration(&app);
    let _ = app.emit("models:changed", ());
    status_value(&app).await
}

#[tauri::command]
pub async fn models_remove(app: tauri::AppHandle, id: String) -> Result<serde_json::Value, String> {
    use tauri::Emitter;
    let root = cache_root(&app)?;
    remove_model(&root, &id)?;
    sync_calibration(&app);
    let _ = app.emit("models:changed", ());
    status_value(&app).await
}
