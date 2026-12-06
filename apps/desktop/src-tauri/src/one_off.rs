//! Native-only, workspace-scoped preview capabilities. A file previews when it
//! exists and the OS lets this app read it; nothing here ever opens a dialog
//! on its own.
//! Keep grants outside the workspace/index. Read and verify the *same handle*;
//! replacing a link or its ancestor must not redirect the read to another file.
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};
use uuid::Uuid;

const MISSING: &str = "This file is unavailable.";
const MAX_TEXT: u64 = 1024 * 1024;
const MAX_RAW: u64 = 20 * 1024 * 1024;

#[derive(Serialize, Deserialize)]
struct Grant {
    path: PathBuf,
    identity: (u64, u64),
    #[serde(default)]
    created: Option<std::time::SystemTime>,
    #[serde(default)]
    expected: Option<PathBuf>,
}
#[derive(Serialize)]
pub struct Selection {
    id: String,
    name: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    path: String,
    name: String,
    size_bytes: u64,
    content: Option<String>,
    reason: Option<&'static str>,
}

// Export and other API writers may create files outside the Snaglet home. A
// JSON registry in an app-config or project directory would be forgeable.
// Use the active home (also honors relocation), protected by exportPaths.ts.
fn registry() -> Result<PathBuf, String> {
    let home = match crate::SIDECAR.get() {
        Some(state) => crate::sidecar::active_home(state),
        // The dev shell uses an external API; never fall back to the production home.
        #[cfg(debug_assertions)]
        None => dev_home(std::env::var_os("SNAGLET_HOME").map(PathBuf::from))?,
        #[cfg(not(debug_assertions))]
        None => return Err("A running desktop workspace is required.".into()),
    };
    Ok(home.join("runtime").join("selected-file-grants-v1"))
}

#[cfg(debug_assertions)]
fn dev_home(home: Option<PathBuf>) -> Result<PathBuf, String> {
    home.filter(|path| path.is_absolute() && path.is_dir())
        .ok_or_else(|| {
            "Start the dev shell with SNAGLET_HOME set to the dev server's workspace.".into()
        })
}
fn record(root: &Path, id: &str) -> Result<PathBuf, String> {
    let uuid = Uuid::parse_str(id).map_err(|_| "Unknown file reference")?;
    if uuid.to_string() != id {
        return Err("Unknown file reference".into());
    }
    Ok(root.join(uuid.to_string()))
}
#[cfg(unix)]
fn identity(f: &File) -> Result<(u64, u64), String> {
    use std::os::unix::fs::MetadataExt;
    let m = f.metadata().map_err(|_| MISSING)?;
    Ok((m.dev(), m.ino()))
}
#[cfg(windows)]
fn identity(f: &File) -> Result<(u64, u64), String> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
    };
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    if unsafe { GetFileInformationByHandle(f.as_raw_handle().cast(), &mut info) } == 0 {
        return Err(MISSING.into());
    }
    Ok((
        info.dwVolumeSerialNumber.into(),
        (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow),
    ))
}
fn open_regular(path: &Path) -> Result<File, String> {
    let mut opts = OpenOptions::new();
    opts.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    let file = opts.open(path).map_err(|_| MISSING)?;
    if !file.metadata().map_err(|_| MISSING)?.is_file() {
        return Err(MISSING.into());
    }
    Ok(file)
}
fn capture(path: PathBuf, expected: Option<&Path>) -> Result<(Grant, File), String> {
    let file = open_regular(&path)?;
    let grant = Grant {
        identity: identity(&file)?,
        created: file.metadata().map_err(|_| MISSING)?.created().ok(),
        expected: expected.map(Path::to_owned),
        path,
    };
    Ok((grant, file))
}
fn persist(root: &Path, grant: &Grant) -> Result<Selection, String> {
    let path = &grant.path;
    let name = path
        .file_name()
        .ok_or(MISSING)?
        .to_string_lossy()
        .into_owned();
    let id = Uuid::new_v4().to_string();
    let target = record(root, &id)?;
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let mut tmp = tempfile::NamedTempFile::new_in(root).map_err(|e| e.to_string())?;
    tmp.write_all(&serde_json::to_vec(grant).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    tmp.persist(target).map_err(|e| e.to_string())?;
    Ok(Selection { id, name })
}
fn authorized(root: &Path, id: &str) -> Result<(File, PathBuf), String> {
    let bytes = fs::read(record(root, id)?).map_err(|_| "Unknown file reference")?;
    let grant: Grant = serde_json::from_slice(&bytes).map_err(|_| "Invalid file reference")?;
    verify(&grant)
}
fn verify(grant: &Grant) -> Result<(File, PathBuf), String> {
    if grant.path.canonicalize().map_err(|_| MISSING)? != grant.path {
        return Err(MISSING.into());
    }
    if let Some(expected) = &grant.expected {
        if expected.canonicalize().map_err(|_| MISSING)? != grant.path {
            return Err(MISSING.into());
        }
    }
    let file = open_regular(&grant.path)?;
    if identity(&file)? != grant.identity
        || grant
            .created
            .is_some_and(|created| file.metadata().and_then(|m| m.created()).ok() != Some(created))
    {
        return Err(MISSING.into());
    }
    Ok((file, grant.path.clone()))
}

fn native_path(path: &Path) -> Result<String, String> {
    dunce::simplified(path)
        .to_str()
        .map(str::to_owned)
        .ok_or_else(|| "Cannot represent the selected path as text.".into())
}

/// The path behind a grant made by the file picker; copying it reads no contents.
#[tauri::command]
pub async fn one_off_file_path(id: String) -> Result<String, String> {
    composer_path(&registry()?, &id)
}
fn composer_path(root: &Path, id: &str) -> Result<String, String> {
    let (_, path) = read_scoped(root, id, None, None)?;
    native_path(&path)
}
// The index is private to the active home. Hash an unambiguous tuple so neither
// a message identifier nor its path can become a registry filename. The index
// is not a capability: only the shell creates the random UUID it points to.
fn binding(root: &Path, chip: &str, expected: &Path) -> Result<PathBuf, String> {
    use sha2::{Digest, Sha256};
    if chip.is_empty() || !expected.is_absolute() {
        return Err("Invalid chip context".into());
    }
    let bytes = serde_json::to_vec(&(chip, expected)).map_err(|e| e.to_string())?;
    Ok(root.join(format!("chip-{:x}", Sha256::digest(bytes))))
}
// Reject paths that cannot be faithfully displayed, including bidi overrides
// and line breaks.
fn display_path(path: &Path) -> Result<&str, String> {
    let text = path.to_str().ok_or(MISSING)?;
    let misleading = |c: char| {
        c.is_control()
            || matches!(c, '\u{061c}' | '\u{200e}' | '\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
    };
    if text.chars().any(misleading) {
        return Err(MISSING.into());
    }
    Ok(text)
}
// macOS serves /tmp, /var and /etc from /private through fixed system links,
// so a path written the short way is still the path it names.
#[cfg(target_os = "macos")]
fn system_alias(path: &Path) -> Option<PathBuf> {
    ["tmp", "var", "etc"].iter().find_map(|name| {
        let rest = path.strip_prefix(Path::new("/").join(name)).ok()?;
        Some(Path::new("/private").join(name).join(rest))
    })
}
#[cfg(not(target_os = "macos"))]
fn system_alias(_: &Path) -> Option<PathBuf> {
    None
}
fn approve(root: &Path, chip: &str, expected: &Path) -> Result<Selection, String> {
    let key = binding(root, chip, expected)?;
    let id = match recall(root, chip, expected)? {
        Some(id) => id,
        None => {
            let path = expected.canonicalize().map_err(|_| MISSING)?;
            // Don't reinterpret a link or '..' as authority to preview its target.
            if dunce::simplified(&path) != dunce::simplified(expected)
                && system_alias(expected).as_deref() != Some(path.as_path())
            {
                return Err(MISSING.into());
            }
            let (grant, _pinned) = capture(path, Some(expected))?;
            let id = persist(root, &grant)?.id;
            let mut tmp = tempfile::NamedTempFile::new_in(root).map_err(|e| e.to_string())?;
            tmp.write_all(id.as_bytes()).map_err(|e| e.to_string())?;
            tmp.persist(key).map_err(|e| e.to_string())?;
            id
        }
    };
    Ok(Selection {
        id,
        name: expected
            .file_name()
            .ok_or(MISSING)?
            .to_string_lossy()
            .into_owned(),
    })
}
fn recall(root: &Path, chip: &str, expected: &Path) -> Result<Option<String>, String> {
    let key = binding(root, chip, expected)?;
    let id = match fs::read_to_string(&key) {
        Ok(id) => id,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            display_path(expected)?;
            if !expected.is_file() {
                return Err(MISSING.into());
            }
            return Ok(None);
        }
        Err(e) => return Err(e.to_string()),
    };
    if authorized(root, &id).is_ok() {
        return Ok(Some(id));
    }
    // The file was replaced or moved. Drop the capability and its binding so
    // the chip goes through approval again for the file that is there now.
    if let Ok(path) = record(root, &id) {
        forget(&path)?;
    }
    forget(&key)?;
    display_path(expected)?;
    if !expected.is_file() {
        return Err(MISSING.into());
    }
    Ok(None)
}
fn forget(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
#[tauri::command]
pub async fn approve_one_off_file(
    chip_key: String,
    expected_path: PathBuf,
) -> Result<Selection, String> {
    approve(&registry()?, &chip_key, &expected_path)
}
#[tauri::command]
pub async fn pick_one_off_file() -> Result<Option<Selection>, String> {
    let root = registry()?;
    rfd::FileDialog::new()
        .set_title("Choose one file to link and preview in Snaglet")
        .pick_file()
        .map(|path| {
            persist(
                &root,
                &capture(path.canonicalize().map_err(|_| MISSING)?, None)?.0,
            )
        })
        .transpose()
}
fn bounded(file: File, limit: u64) -> Result<Vec<u8>, String> {
    if file.metadata().map_err(|_| MISSING)?.len() > limit {
        return Err("too_large".into());
    }
    let mut bytes = Vec::new();
    file.take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| MISSING)?;
    if bytes.len() as u64 > limit {
        return Err("too_large".into());
    }
    Ok(bytes)
}
// An opaque ID embedded in markdown is valid for a composer link, not a
// substitute for the native binding of a remembered message-path grant.
fn read_scoped(
    root: &Path,
    id: &str,
    chip: Option<&str>,
    expected: Option<&Path>,
) -> Result<(File, PathBuf), String> {
    let bytes = fs::read(record(root, id)?).map_err(|_| MISSING)?;
    let grant: Grant = serde_json::from_slice(&bytes).map_err(|_| MISSING)?;
    match (&grant.expected, chip, expected) {
        (None, None, None) => (),
        (Some(path), Some(chip), Some(expected))
            if path == expected
                && fs::read_to_string(binding(root, chip, expected)?)
                    .ok()
                    .as_deref()
                    == Some(id) =>
        {
            ()
        }
        _ => return Err(MISSING.into()),
    }
    verify(&grant)
}
#[tauri::command]
pub async fn read_one_off_file(
    id: String,
    chip_key: Option<String>,
    expected_path: Option<PathBuf>,
) -> Result<Preview, String> {
    let (file, path) = read_scoped(
        &registry()?,
        &id,
        chip_key.as_deref(),
        expected_path.as_deref(),
    )?;
    let size_bytes = file.metadata().map_err(|_| MISSING)?.len();
    let (content, reason) = match bounded(file, MAX_TEXT) {
        Ok(bytes) => match String::from_utf8(bytes) {
            Ok(s) if !s.contains('\0') => (Some(s), None),
            _ => (None, Some("binary")),
        },
        Err(e) if e == "too_large" => (None, Some("too_large")),
        Err(e) => return Err(e),
    };
    Ok(Preview {
        name: path
            .file_name()
            .ok_or(MISSING)?
            .to_string_lossy()
            .into_owned(),
        path: native_path(&path)?,
        size_bytes,
        content,
        reason,
    })
}
#[tauri::command]
pub async fn read_one_off_raw(
    id: String,
    chip_key: Option<String>,
    expected_path: Option<PathBuf>,
) -> Result<tauri::ipc::Response, String> {
    let (file, _) = read_scoped(
        &registry()?,
        &id,
        chip_key.as_deref(),
        expected_path.as_deref(),
    )?;
    bounded(file, MAX_RAW).map(tauri::ipc::Response::new)
}

/// Scheme the preview's audio and video players load a granted file from.
pub const MEDIA_SCHEME: &str = "snaglet-media";
/// Most bytes one response carries; the player asks for the rest in ranges.
const MEDIA_CHUNK: u64 = 4 * 1024 * 1024;

/// First and last byte for `bytes=a-b`, `bytes=a-` or `bytes=-n` in a file of
/// `len` bytes; the whole file with no header.
fn byte_range(header: Option<&str>, len: u64) -> Option<(u64, u64)> {
    if len == 0 {
        return None;
    }
    let Some(spec) = header else {
        return Some((0, len - 1));
    };
    let (start, end) = spec.trim().strip_prefix("bytes=")?.split_once('-')?;
    let (start, end) = match (start.trim(), end.trim()) {
        ("", suffix) => {
            let suffix: u64 = suffix.parse().ok()?;
            if suffix == 0 {
                return None;
            }
            (len.saturating_sub(suffix), len - 1)
        }
        (start, "") => (start.parse().ok()?, len - 1),
        (start, end) => (start.parse().ok()?, end.parse::<u64>().ok()?.min(len - 1)),
    };
    (start <= end && start < len).then_some((start, end))
}

struct MediaSlice {
    mime: String,
    bytes: Vec<u8>,
    start: u64,
    len: u64,
    partial: bool,
}

// Same authority as `read_one_off_raw`, read a range at a time so a large
// recording never sits in memory whole.
fn media_slice(root: &Path, uri: &str, range: Option<&str>) -> Option<MediaSlice> {
    use std::io::{Seek, SeekFrom};
    let url = tauri::Url::parse(uri).ok()?;
    let id = url.path_segments()?.next_back()?.to_owned();
    let param = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
    };
    let expected = param("path").map(PathBuf::from);
    let (mut file, _) =
        read_scoped(root, &id, param("chip").as_deref(), expected.as_deref()).ok()?;
    let mime = param("type").filter(|mime| {
        (mime.starts_with("audio/") || mime.starts_with("video/"))
            && mime
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "/.+-".contains(c))
    })?;
    let len = file.metadata().ok()?.len();
    let (start, end) = byte_range(range, len)?;
    let end = end.min(start + MEDIA_CHUNK - 1);
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut bytes = Vec::new();
    file.take(end - start + 1).read_to_end(&mut bytes).ok()?;
    Some(MediaSlice {
        mime,
        partial: range.is_some() || (bytes.len() as u64) < len,
        bytes,
        start,
        len,
    })
}

pub fn serve_media(request: &tauri::http::Request<Vec<u8>>) -> tauri::http::Response<Vec<u8>> {
    use tauri::http::{header, Response, StatusCode};
    let range = request
        .headers()
        .get(header::RANGE)
        .and_then(|value| value.to_str().ok());
    let slice = registry()
        .ok()
        .and_then(|root| media_slice(&root, &request.uri().to_string(), range));
    let Some(slice) = slice else {
        let mut missing = Response::new(Vec::new());
        *missing.status_mut() = StatusCode::NOT_FOUND;
        return missing;
    };
    let mut response = Response::builder()
        .header(header::CONTENT_TYPE, slice.mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, slice.bytes.len());
    if slice.partial {
        let last = slice.start + (slice.bytes.len() as u64).saturating_sub(1);
        response = response.status(StatusCode::PARTIAL_CONTENT).header(
            header::CONTENT_RANGE,
            format!("bytes {}-{}/{}", slice.start, last, slice.len),
        );
    }
    response
        .body(slice.bytes)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn media_is_served_in_ranges_only_to_its_grant() {
        assert_eq!(byte_range(None, 10), Some((0, 9)));
        assert_eq!(byte_range(Some("bytes=2-5"), 10), Some((2, 5)));
        assert_eq!(byte_range(Some("bytes=4-"), 10), Some((4, 9)));
        assert_eq!(byte_range(Some("bytes=-3"), 10), Some((7, 9)));
        assert_eq!(byte_range(Some("bytes=2-99"), 10), Some((2, 9)));
        assert_eq!(byte_range(Some("bytes=10-"), 10), None);
        assert_eq!(byte_range(Some("bytes=5-2"), 10), None);
        assert_eq!(byte_range(Some("lines=1-2"), 10), None);
        assert_eq!(byte_range(None, 0), None);

        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().canonicalize().unwrap();
        let root = home.join("registry");
        let path = home.join("talk.mp3");
        fs::write(&path, b"0123456789").unwrap();
        let id = approve(&root, "a", &path).unwrap().id;
        let uri = |id: &str, chip: &str, mime: &str| {
            let mut url = tauri::Url::parse(&format!("snaglet-media://localhost/{id}")).unwrap();
            url.query_pairs_mut()
                .append_pair("chip", chip)
                .append_pair("path", path.to_str().unwrap())
                .append_pair("type", mime);
            url.to_string()
        };
        let slice = media_slice(&root, &uri(&id, "a", "audio/mpeg"), Some("bytes=2-5")).unwrap();
        assert_eq!(
            (slice.bytes.as_slice(), slice.start, slice.len),
            (&b"2345"[..], 2, 10)
        );
        assert!(slice.partial);
        let whole = media_slice(&root, &uri(&id, "a", "audio/mpeg"), None).unwrap();
        assert_eq!(whole.bytes, b"0123456789");
        assert!(!whole.partial);
        assert!(media_slice(&root, &uri(&id, "b", "audio/mpeg"), None).is_none());
        assert!(media_slice(&root, &uri(&id, "a", "text/html"), None).is_none());
        assert!(media_slice(&root, &uri("nope", "a", "audio/mpeg"), None).is_none());
    }
    #[cfg(debug_assertions)]
    #[test]
    fn dev_shell_uses_only_an_explicit_existing_workspace() {
        let temp = tempfile::tempdir().unwrap();
        assert_eq!(dev_home(Some(temp.path().to_owned())).unwrap(), temp.path());
        assert!(dev_home(None).is_err());
        assert!(dev_home(Some(PathBuf::from("relative"))).is_err());
        assert!(dev_home(Some(temp.path().join("missing"))).is_err());
    }

    #[test]
    fn a_message_path_previews_without_a_prompt_and_stays_chip_scoped() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().canonicalize().unwrap();
        let root = home.join("registry");
        let path = home.join("notes");
        let outside = home.join("outside");
        fs::write(&path, "text").unwrap();
        fs::write(&outside, "other").unwrap();
        let id = approve(&root, "a", &path).unwrap().id;
        assert!(read_scoped(&root, &id, Some("a"), Some(&path)).is_ok());
        assert!(read_scoped(&root, &id, None, None).is_err());
        assert!(read_scoped(&root, &id, Some("b"), Some(&path)).is_err());
        assert!(read_scoped(&root, &id, Some("a"), Some(&outside)).is_err());
        assert_eq!(approve(&root, "a", &path).unwrap().id, id);
        assert!(approve(&root, "a", &home.join("missing")).is_err());
        assert!(approve(&root, "a", &home).is_err());
        #[cfg(unix)]
        {
            let link = home.join("escape");
            std::os::unix::fs::symlink(&outside, &link).unwrap();
            assert!(approve(&root, "b", &link).is_err());
        }
    }
    #[test]
    fn a_chip_recovers_after_its_file_is_replaced() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().canonicalize().unwrap();
        let root = home.join("registry");
        let dir = home.join("allowed");
        fs::create_dir(&dir).unwrap();
        let path = dir.join("report");
        fs::write(&path, "first").unwrap();
        let first = approve(&root, "a", &path).unwrap().id;
        // An editor's atomic save: a new file takes the old name.
        fs::write(dir.join("report.tmp"), "second").unwrap();
        fs::rename(dir.join("report.tmp"), &path).unwrap();
        assert!(read_scoped(&root, &first, Some("a"), Some(&path)).is_err());
        let second = approve(&root, "a", &path).unwrap().id;
        assert_ne!(first, second);
        let (file, _) = read_scoped(&root, &second, Some("a"), Some(&path)).unwrap();
        assert_eq!(bounded(file, 16).unwrap(), b"second");
        assert!(read_scoped(&root, &first, Some("a"), Some(&path)).is_err());
        // Gone entirely: nothing to approve.
        fs::remove_file(&path).unwrap();
        assert!(approve(&root, "a", &path).is_err());
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn a_system_alias_path_previews_the_real_location() {
        let tmp = tempfile::tempdir().unwrap();
        let real = tmp.path().canonicalize().unwrap();
        // tempdir() hands back the short /var form of a /private/var path.
        let written = tmp.path().join("notes");
        assert_ne!(written, real.join("notes"));
        fs::write(&written, "text").unwrap();
        let root = real.join("registry");
        let id = approve(&root, "a", &written).unwrap().id;
        assert!(read_scoped(&root, &id, Some("a"), Some(&written)).is_ok());
        assert_eq!(
            system_alias(Path::new("/tmp/a/b")),
            Some(PathBuf::from("/private/tmp/a/b"))
        );
        assert_eq!(system_alias(Path::new("/Users/a")), None);
        assert_eq!(system_alias(Path::new("/tmpfile")), None);
    }
    #[test]
    fn old_chip_and_composer_grants_do_not_authorize_neighbors() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().canonicalize().unwrap();
        let root = dir.join("registry");
        let path = dir.join("selected");
        let sibling = dir.join("other");
        fs::write(&path, "selected").unwrap();
        fs::write(&sibling, "other").unwrap();
        persist(&root, &capture(path.clone(), None).unwrap().0).unwrap();
        let id = persist(&root, &capture(path.clone(), Some(&path)).unwrap().0)
            .unwrap()
            .id;
        fs::write(binding(&root, "a", &path).unwrap(), &id).unwrap();
        assert_eq!(approve(&root, "a", &path).unwrap().id, id);
        assert_ne!(approve(&root, "b", &path).unwrap().id, id);
        let other = approve(&root, "a", &sibling).unwrap().id;
        assert!(read_scoped(&root, &other, Some("a"), Some(&path)).is_err());
    }
    #[test]
    fn composer_grant_reads_current_bytes_but_not_a_missing_or_replaced_file() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().canonicalize().unwrap();
        let path = dir.join("composed");
        let root = dir.join("registry");
        fs::write(&path, "before").unwrap();
        let id = persist(&root, &capture(path.clone(), None).unwrap().0)
            .unwrap()
            .id;
        assert_eq!(
            composer_path(&root, &id).unwrap(),
            native_path(&path).unwrap()
        );
        let read = || read_scoped(&root, &id, None, None);
        fs::write(&path, "after").unwrap();
        assert_eq!(bounded(read().unwrap().0, 8).unwrap(), b"after");
        fs::rename(&path, path.with_extension("bak")).unwrap();
        assert!(read().is_err());
        fs::write(&path, "new file").unwrap();
        assert!(read().is_err());
        assert!(record(&root, "../composed").is_err());
    }
    #[test]
    fn deceptive_paths_are_refused() {
        assert!(display_path(Path::new("/tmp/note\nYes")).is_err());
        assert!(display_path(Path::new("/tmp/\u{202e}txt.md")).is_err());
    }
    #[cfg(unix)]
    #[test]
    fn symlink_redirect_to_neighbor_is_denied() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("grants");
        let path = temp.path().join("file");
        fs::write(&path, "selected").unwrap();
        let id = persist(
            &root,
            &capture(path.canonicalize().unwrap(), None).unwrap().0,
        )
        .unwrap()
        .id;
        fs::rename(&path, path.with_file_name("moved")).unwrap();
        let neighbor = path.with_file_name("neighbor");
        fs::write(&neighbor, "private").unwrap();
        std::os::unix::fs::symlink(neighbor, path).unwrap();
        assert!(authorized(&root, &id).is_err());
    }
}
