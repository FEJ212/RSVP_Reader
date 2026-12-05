use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Cursor, Read, Seek};
use std::path::{Component, Path, PathBuf};

use base64::Engine;
use image::imageops::FilterType;
use image::ImageFormat;
use quick_xml::events::Event;
use quick_xml::Reader;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zip::ZipArchive;

use crate::error::{AppError, AppResult};

/// Maximum number of ZIP entries allowed inside a single EPUB archive.
pub const MAX_ZIP_ENTRIES: usize = 2_000;
/// Maximum uncompressed size allowed for a single entry inside an EPUB (25 MiB).
pub const MAX_SINGLE_ENTRY_BYTES: u64 = 25 * 1024 * 1024;
/// Maximum total uncompressed bytes read while indexing an EPUB (150 MiB).
pub const MAX_TOTAL_READ_BYTES: u64 = 150 * 1024 * 1024;
/// Compression ratio threshold above which large entries are rejected as Zip Bombs.
pub const MAX_COMPRESSION_RATIO: u64 = 100;
/// Minimum uncompressed size before compression ratio check triggers (1 MiB).
pub const RATIO_CHECK_MIN_BYTES: u64 = 1024 * 1024;
/// Maximum cover image raw file size accepted (15 MiB).
pub const MAX_COVER_INPUT_BYTES: u64 = 15 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct ParsedEpubMetadata {
    pub title: String,
    pub author: String,
    pub language: Option<String>,
    pub total_words: u64,
    pub chapter_word_counts: Vec<u64>,
    pub cover_webp_bytes: Option<Vec<u8>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TocItem {
    pub title: String,
    pub spine_index: usize,
    pub href: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterSummary {
    pub spine_index: usize,
    pub title: String,
    pub word_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedBookStructure {
    pub title: String,
    pub author: String,
    pub chapters: Vec<ChapterSummary>,
    pub toc: Vec<TocItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedChapter {
    pub spine_index: usize,
    pub title: String,
    pub sanitized_html: String,
    pub word_count: u64,
}

#[derive(Debug, Clone)]
struct ManifestItem {
    href: String,
    media_type: String,
    properties: String,
}

#[derive(Debug, Default)]
struct OpfPackage {
    title: Option<String>,
    authors: Vec<String>,
    language: Option<String>,
    cover_meta_id: Option<String>,
    ncx_id: Option<String>,
    manifest: HashMap<String, ManifestItem>,
    spine_idrefs: Vec<String>,
}

/// Computes the streaming SHA-256 hex digest of any reader.
pub fn compute_reader_sha256<R: Read>(mut reader: R) -> AppResult<String> {
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = reader.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// Computes the streaming SHA-256 hex digest of a file on disk.
pub fn compute_file_sha256(path: &Path) -> AppResult<String> {
    let file = File::open(path)?;
    compute_reader_sha256(file)
}

/// Validates and normalizes an internal ZIP path to prevent Zip Slip attacks.
pub fn validate_zip_entry_path(raw_path: &str) -> AppResult<String> {
    if raw_path.is_empty() || raw_path.contains('\0') {
        return Err(AppError::SecurityViolation(
            "Empty or null-byte ZIP path".to_string(),
        ));
    }

    let normalized_slashes = raw_path.replace('\\', "/");
    if normalized_slashes.starts_with('/') {
        return Err(AppError::SecurityViolation(format!(
            "Absolute ZIP path rejected: {raw_path}"
        )));
    }

    let mut clean_parts: Vec<String> = Vec::new();
    for component in Path::new(&normalized_slashes).components() {
        match component {
            Component::Normal(part) => {
                let s = part.to_string_lossy();
                if s.contains(':') {
                    return Err(AppError::SecurityViolation(format!(
                        "Drive-prefixed ZIP path rejected: {raw_path}"
                    )));
                }
                clean_parts.push(s.into_owned());
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(AppError::SecurityViolation(format!(
                    "Path traversal rejected in ZIP entry: {raw_path}"
                )));
            }
        }
    }

    if clean_parts.is_empty() {
        return Err(AppError::SecurityViolation(format!(
            "Invalid empty normalized ZIP path: {raw_path}"
        )));
    }

    Ok(clean_parts.join("/"))
}

/// Resolves a relative href inside an EPUB against the directory of the OPF file,
/// rejecting any traversal outside the archive root.
pub fn resolve_epub_relative_path(base_dir: &str, href: &str) -> AppResult<String> {
    // Strip fragment/query from href
    let clean_href = href
        .split('#')
        .next()
        .unwrap_or(href)
        .split('?')
        .next()
        .unwrap_or(href);
    let decoded = percent_decode_simple(clean_href);
    let normalized = decoded.replace('\\', "/");
    if normalized.starts_with('/') {
        return Err(AppError::SecurityViolation(format!(
            "Absolute OPF href rejected: {href}"
        )));
    }

    let mut stack: Vec<String> = if base_dir.is_empty() {
        Vec::new()
    } else {
        base_dir
            .split('/')
            .filter(|p| !p.is_empty())
            .map(ToString::to_string)
            .collect()
    };

    for segment in normalized.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                if stack.pop().is_none() {
                    return Err(AppError::SecurityViolation(format!(
                        "OPF href escapes archive root: {href}"
                    )));
                }
            }
            other => {
                if other.contains('\0') || other.contains(':') {
                    return Err(AppError::SecurityViolation(format!(
                        "Unsafe OPF href segment: {href}"
                    )));
                }
                stack.push(other.to_string());
            }
        }
    }

    if stack.is_empty() {
        return Err(AppError::InvalidEpub(format!("Empty resolved href: {href}")));
    }

    Ok(stack.join("/"))
}

fn percent_decode_simple(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex_str, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Strictly sanitizes EPUB XHTML/HTML content for safe offline rendering.
/// Removes scripts, event handlers, iframes, embeds, and all external URL schemes.
pub fn sanitize_epub_xhtml(raw_html: &str) -> String {
    let allowed_tags: HashSet<&str> = HashSet::from([
        "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "div", "span", "em", "strong", "b",
        "i", "u", "s", "small", "sub", "sup", "blockquote", "q", "cite", "abbr", "code", "pre",
        "ul", "ol", "li", "dl", "dt", "dd", "table", "thead", "tbody", "tfoot", "tr", "th", "td",
        "figure", "figcaption", "img", "a", "section", "article", "aside", "header", "footer",
        "nav", "main",
    ]);

    let clean_content_tags: HashSet<&str> = HashSet::from([
        "script", "style", "iframe", "object", "embed", "noscript", "svg", "math", "form",
        "input", "button", "textarea", "select",
    ]);

    let mut tag_attributes: HashMap<&str, HashSet<&str>> = HashMap::new();
    tag_attributes.insert("a", HashSet::from(["href", "title", "id", "name"]));
    tag_attributes.insert("img", HashSet::from(["src", "alt", "title", "width", "height"]));
    tag_attributes.insert("td", HashSet::from(["colspan", "rowspan"]));
    tag_attributes.insert("th", HashSet::from(["colspan", "rowspan", "scope"]));

    let generic_attributes: HashSet<&str> = HashSet::from(["id", "class", "lang", "dir"]);

    ammonia::Builder::new()
        .tags(allowed_tags)
        .clean_content_tags(clean_content_tags)
        .tag_attributes(tag_attributes)
        .generic_attributes(generic_attributes)
        // Disallow ALL external URL schemes (http, https, javascript, vbscript, data:text/html).
        // Only relative paths & internal anchors survive; images are resolved safely by our reader.
        .url_schemes(HashSet::new())
        .url_relative(ammonia::UrlRelative::PassThrough)
        .clean(raw_html)
        .to_string()
}

/// Validates raw image bytes (by magic bytes / decoder), resizes to fit max dimensions,
/// and encodes safely into WebP bytes. Rejects SVG, corrupt files, and oversized inputs.
pub fn normalize_cover_image(raw_bytes: &[u8], max_width: u32, max_height: u32) -> AppResult<Vec<u8>> {
    if raw_bytes.is_empty() {
        return Err(AppError::InvalidImage("Empty image data".to_string()));
    }
    if raw_bytes.len() as u64 > MAX_COVER_INPUT_BYTES {
        return Err(AppError::SecurityViolation(
            "Cover image exceeds 15 MiB limit".to_string(),
        ));
    }

    let format = image::guess_format(raw_bytes)
        .map_err(|e| AppError::InvalidImage(format!("Unsupported or unrecognized image format: {e}")))?;

    if !matches!(
        format,
        ImageFormat::Jpeg | ImageFormat::Png | ImageFormat::WebP | ImageFormat::Gif
    ) {
        return Err(AppError::InvalidImage(format!(
            "Image format {format:?} is not allowed"
        )));
    }

    let decoded = image::load_from_memory_with_format(raw_bytes, format)
        .map_err(|e| AppError::InvalidImage(format!("Failed to decode image: {e}")))?;

    let resized = if decoded.width() > max_width || decoded.height() > max_height {
        decoded.resize(max_width, max_height, FilterType::Lanczos3)
    } else {
        decoded
    };

    let mut out = Cursor::new(Vec::new());
    resized
        .write_to(&mut out, ImageFormat::WebP)
        .map_err(|e| AppError::InvalidImage(format!("Failed to encode WebP cover: {e}")))?;

    Ok(out.into_inner())
}

pub fn cover_bytes_to_data_url(webp_bytes: &[u8]) -> String {
    let encoded = base64::engine::general_purpose::STANDARD.encode(webp_bytes);
    format!("data:image/webp;base64,{encoded}")
}

/// Parses an EPUB file safely (Zip Slip / Zip Bomb protected) and extracts metadata,
/// per-chapter word counts, and an optional normalized WebP cover thumbnail.
pub fn parse_epub_metadata(epub_path: &Path) -> AppResult<ParsedEpubMetadata> {
    let file = File::open(epub_path)?;
    parse_epub_metadata_from_reader(file, fallback_title_from_path(epub_path))
}

fn fallback_title_from_path(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Untitled Book".to_string())
}

pub fn parse_epub_metadata_from_reader<R: Read + Seek>(
    reader: R,
    fallback_title: String,
) -> AppResult<ParsedEpubMetadata> {
    let mut archive = ZipArchive::new(reader)?;

    if archive.len() > MAX_ZIP_ENTRIES {
        return Err(AppError::SecurityViolation(format!(
            "EPUB contains {} entries, exceeding max {}",
            archive.len(),
            MAX_ZIP_ENTRIES
        )));
    }

    // Validate all entry names up-front against Zip Slip and build lookup map.
    let mut entry_map: HashMap<String, usize> = HashMap::with_capacity(archive.len());
    for i in 0..archive.len() {
        let entry = archive.by_index(i)?;
        let raw_name = entry.name().to_string();
        if raw_name.ends_with('/') {
            continue;
        }
        let safe_name = validate_zip_entry_path(&raw_name)?;
        check_zip_bomb_headers(entry.size(), entry.compressed_size(), &safe_name)?;
        entry_map.insert(safe_name, i);
    }

    let mut total_bytes_read: u64 = 0;

    // 1. Read META-INF/container.xml
    let container_bytes = read_entry_bounded(
        &mut archive,
        &entry_map,
        "META-INF/container.xml",
        MAX_SINGLE_ENTRY_BYTES,
        &mut total_bytes_read,
    )?;
    let opf_raw_path = parse_container_opf_path(&container_bytes)?;
    let opf_path = validate_zip_entry_path(&opf_raw_path)?;

    // 2. Read and parse OPF package document
    let opf_bytes = read_entry_bounded(
        &mut archive,
        &entry_map,
        &opf_path,
        MAX_SINGLE_ENTRY_BYTES,
        &mut total_bytes_read,
    )?;
    let opf = parse_opf_package(&opf_bytes)?;

    let opf_dir = PathBuf::from(&opf_path)
        .parent()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();

    // 3. Extract optional cover image
    let cover_webp_bytes = extract_cover_image(
        &mut archive,
        &entry_map,
        &opf,
        &opf_dir,
        &mut total_bytes_read,
    );

    // 4. Count words across spine XHTML chapters
    let mut chapter_word_counts = Vec::with_capacity(opf.spine_idrefs.len());
    let mut total_words: u64 = 0;

    for idref in &opf.spine_idrefs {
        let Some(item) = opf.manifest.get(idref) else {
            continue;
        };
        let Ok(chapter_path) = resolve_epub_relative_path(&opf_dir, &item.href) else {
            continue;
        };
        let Ok(chapter_bytes) = read_entry_bounded(
            &mut archive,
            &entry_map,
            &chapter_path,
            MAX_SINGLE_ENTRY_BYTES,
            &mut total_bytes_read,
        ) else {
            continue;
        };

        let raw_xhtml = String::from_utf8_lossy(&chapter_bytes);
        let body_html = extract_body_inner_html(&raw_xhtml);
        let sanitized = sanitize_epub_xhtml(&body_html);
        let count = count_words_in_html(&sanitized);
        chapter_word_counts.push(count);
        total_words = total_words.saturating_add(count);
    }

    let title = opf
        .title
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or(fallback_title);

    let author = if opf.authors.is_empty() {
        "Unknown Author".to_string()
    } else {
        opf.authors.join(", ")
    };

    Ok(ParsedEpubMetadata {
        title,
        author,
        language: opf.language,
        total_words,
        chapter_word_counts,
        cover_webp_bytes,
    })
}

pub(crate) fn check_zip_bomb_headers(uncompressed: u64, compressed: u64, name: &str) -> AppResult<()> {
    if uncompressed > MAX_SINGLE_ENTRY_BYTES {
        return Err(AppError::SecurityViolation(format!(
            "ZIP entry '{name}' declares {uncompressed} bytes, exceeding limit"
        )));
    }
    if uncompressed >= RATIO_CHECK_MIN_BYTES {
        let denom = compressed.max(1);
        if uncompressed / denom > MAX_COMPRESSION_RATIO {
            return Err(AppError::SecurityViolation(format!(
                "Suspicious compression ratio in ZIP entry '{name}'"
            )));
        }
    }
    Ok(())
}

pub(crate) fn read_entry_bounded<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
    entry_map: &HashMap<String, usize>,
    safe_path: &str,
    entry_limit: u64,
    total_read: &mut u64,
) -> AppResult<Vec<u8>> {
    let &idx = entry_map
        .get(safe_path)
        .ok_or_else(|| AppError::InvalidEpub(format!("Missing EPUB entry: {safe_path}")))?;

    let entry = archive.by_index(idx)?;
    let compressed_size = entry.compressed_size();

    let remaining_total = MAX_TOTAL_READ_BYTES.saturating_sub(*total_read);
    let effective_limit = entry_limit.min(remaining_total);

    let mut buf = Vec::new();
    let mut limited = entry.take(effective_limit.saturating_add(1));
    limited.read_to_end(&mut buf)?;

    if buf.len() as u64 > effective_limit {
        return Err(AppError::SecurityViolation(format!(
            "Decompressed data exceeded safety limit while reading '{safe_path}'"
        )));
    }

    check_zip_bomb_headers(buf.len() as u64, compressed_size, safe_path)?;
    *total_read = total_read.saturating_add(buf.len() as u64);
    Ok(buf)
}

fn parse_container_opf_path(xml_bytes: &[u8]) -> AppResult<String> {
    let mut reader = Reader::from_reader(xml_bytes);
    reader.config_mut().trim_text(true);

    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Empty(ref e)) | Ok(Event::Start(ref e)) => {
                if local_name(e.name().as_ref()) == b"rootfile" {
                    for attr in e.attributes().flatten() {
                        if local_name(attr.key.as_ref()) == b"full-path" {
                            let val = attr
                                .unescape_value()
                                .map_err(|err| AppError::Xml(err.to_string()))?;
                            return Ok(val.into_owned());
                        }
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(AppError::Xml(e.to_string())),
            _ => {}
        }
        buf.clear();
    }

    Err(AppError::InvalidEpub(
        "No rootfile full-path found in META-INF/container.xml".to_string(),
    ))
}

fn parse_opf_package(xml_bytes: &[u8]) -> AppResult<OpfPackage> {
    let mut reader = Reader::from_reader(xml_bytes);
    reader.config_mut().trim_text(true);

    let mut pkg = OpfPackage::default();
    let mut buf = Vec::new();
    let mut current_tag: Option<Vec<u8>> = None;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) => {
                let name = local_name(e.name().as_ref()).to_vec();
                handle_opf_element(&name, e, &mut pkg);
                current_tag = Some(name);
            }
            Ok(Event::Empty(ref e)) => {
                let name = local_name(e.name().as_ref()).to_vec();
                handle_opf_element(&name, e, &mut pkg);
            }
            Ok(Event::Text(ref e)) => {
                if let Some(ref tag) = current_tag {
                    let text = e
                        .unescape()
                        .map_err(|err| AppError::Xml(err.to_string()))?
                        .trim()
                        .to_string();
                    if !text.is_empty() {
                        match tag.as_slice() {
                            b"title" if pkg.title.is_none() => pkg.title = Some(text),
                            b"creator" => pkg.authors.push(text),
                            b"language" if pkg.language.is_none() => pkg.language = Some(text),
                            _ => {}
                        }
                    }
                }
            }
            Ok(Event::End(_)) => {
                current_tag = None;
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(AppError::Xml(e.to_string())),
            _ => {}
        }
        buf.clear();
    }

    Ok(pkg)
}

fn handle_opf_element(
    name: &[u8],
    e: &quick_xml::events::BytesStart<'_>,
    pkg: &mut OpfPackage,
) {
    match name {
        b"meta" => {
            let mut meta_name = None;
            let mut meta_content = None;
            for attr in e.attributes().flatten() {
                let k = local_name(attr.key.as_ref());
                if let Ok(v) = attr.unescape_value() {
                    match k {
                        b"name" => meta_name = Some(v.into_owned()),
                        b"content" => meta_content = Some(v.into_owned()),
                        _ => {}
                    }
                }
            }
            if meta_name.as_deref() == Some("cover") {
                pkg.cover_meta_id = meta_content;
            }
        }
        b"item" => {
            let mut id = None;
            let mut href = None;
            let mut media_type = String::new();
            let mut properties = String::new();
            for attr in e.attributes().flatten() {
                let k = local_name(attr.key.as_ref());
                if let Ok(v) = attr.unescape_value() {
                    match k {
                        b"id" => id = Some(v.into_owned()),
                        b"href" => href = Some(v.into_owned()),
                        b"media-type" => media_type = v.into_owned(),
                        b"properties" => properties = v.into_owned(),
                        _ => {}
                    }
                }
            }
            if let (Some(id), Some(href)) = (id, href) {
                pkg.manifest.insert(
                    id,
                    ManifestItem {
                        href,
                        media_type,
                        properties,
                    },
                );
            }
        }
        b"spine" => {
            for attr in e.attributes().flatten() {
                if local_name(attr.key.as_ref()) == b"toc" {
                    if let Ok(v) = attr.unescape_value() {
                        pkg.ncx_id = Some(v.into_owned());
                    }
                }
            }
        }
        b"itemref" => {
            for attr in e.attributes().flatten() {
                if local_name(attr.key.as_ref()) == b"idref" {
                    if let Ok(v) = attr.unescape_value() {
                        pkg.spine_idrefs.push(v.into_owned());
                    }
                }
            }
        }
        _ => {}
    }
}

fn extract_cover_image<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
    entry_map: &HashMap<String, usize>,
    opf: &OpfPackage,
    opf_dir: &str,
    total_read: &mut u64,
) -> Option<Vec<u8>> {
    // Priority 1: EPUB 3 item with properties="cover-image"
    let epub3_cover = opf.manifest.values().find(|item| {
        item.properties
            .split_whitespace()
            .any(|p| p == "cover-image")
            && item.media_type.starts_with("image/")
    });

    // Priority 2: EPUB 2 <meta name="cover" content="item-id" />
    let epub2_cover = opf
        .cover_meta_id
        .as_ref()
        .and_then(|id| opf.manifest.get(id))
        .filter(|item| item.media_type.starts_with("image/"));

    let cover_item = epub3_cover.or(epub2_cover)?;
    let cover_path = resolve_epub_relative_path(opf_dir, &cover_item.href).ok()?;
    let raw_bytes = read_entry_bounded(
        archive,
        entry_map,
        &cover_path,
        MAX_COVER_INPUT_BYTES,
        total_read,
    )
    .ok()?;

    normalize_cover_image(&raw_bytes, 480, 720).ok()
}

pub(crate) fn local_name(full: &[u8]) -> &[u8] {
    match full.iter().rposition(|&b| b == b':') {
        Some(pos) => &full[pos + 1..],
        None => full,
    }
}

/// Counts visible words in already-sanitized HTML text.
pub fn count_words_in_html(sanitized_html: &str) -> u64 {
    let mut in_tag = false;
    let mut text = String::with_capacity(sanitized_html.len());
    for ch in sanitized_html.chars() {
        match ch {
            '<' => {
                in_tag = true;
                text.push(' ');
            }
            '>' => {
                in_tag = false;
            }
            _ if !in_tag => text.push(ch),
            _ => {}
        }
    }
    text.split_whitespace().count() as u64
}

/// Extracts the inner HTML of `<body>...</body>` if present, avoiding `<head>`/`<title>` leakage.
pub fn extract_body_inner_html(raw_xhtml: &str) -> String {
    let lower = raw_xhtml.to_ascii_lowercase();
    if let Some(body_start) = lower.find("<body") {
        if let Some(open_end_rel) = lower[body_start..].find('>') {
            let content_start = body_start + open_end_rel + 1;
            let content_end = lower[content_start..]
                .rfind("</body>")
                .map(|rel| content_start + rel)
                .unwrap_or(raw_xhtml.len());
            return raw_xhtml[content_start..content_end].to_string();
        }
    }
    raw_xhtml.to_string()
}

/// Extracts the first heading text (`<h1>`..`<h3>`) from sanitized HTML for chapter title fallback.
fn extract_first_heading(sanitized_html: &str) -> Option<String> {
    let lower = sanitized_html.to_ascii_lowercase();
    for tag in ["h1", "h2", "h3"] {
        let open_prefix = format!("<{tag}");
        let close_tag = format!("</{tag}>");
        if let Some(start) = lower.find(&open_prefix) {
            if let Some(open_end_rel) = lower[start..].find('>') {
                let inner_start = start + open_end_rel + 1;
                if let Some(close_rel) = lower[inner_start..].find(&close_tag) {
                    let raw_inner = &sanitized_html[inner_start..inner_start + close_rel];
                    let plain = strip_html_tags(raw_inner);
                    let trimmed = plain.split_whitespace().collect::<Vec<_>>().join(" ");
                    if !trimmed.is_empty() {
                        return Some(trimmed);
                    }
                }
            }
        }
    }
    None
}

fn strip_html_tags(input: &str) -> String {
    let mut in_tag = false;
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '<' => {
                in_tag = true;
                out.push(' ');
            }
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out
}

/// Loads full book structure (TOC + spine chapter summaries) safely from disk.
pub fn parse_epub_structure(epub_path: &Path) -> AppResult<ParsedBookStructure> {
    let file = File::open(epub_path)?;
    parse_epub_structure_from_reader(file, fallback_title_from_path(epub_path))
}

pub fn parse_epub_structure_from_reader<R: Read + Seek>(
    reader: R,
    fallback_title: String,
) -> AppResult<ParsedBookStructure> {
    let mut archive = ZipArchive::new(reader)?;
    let (entry_map, opf, opf_dir, mut total_bytes_read) = open_and_parse_opf(&mut archive)?;

    // Resolve spine chapter paths -> spineIndex lookup
    let mut spine_paths: Vec<(usize, String)> = Vec::new();
    let mut path_to_spine: HashMap<String, usize> = HashMap::new();
    for idref in &opf.spine_idrefs {
        let Some(item) = opf.manifest.get(idref) else {
            continue;
        };
        if let Ok(resolved) = resolve_epub_relative_path(&opf_dir, &item.href) {
            let idx = spine_paths.len();
            path_to_spine.entry(resolved.clone()).or_insert(idx);
            spine_paths.push((idx, resolved));
        }
    }

    // Parse TOC (EPUB 3 NAV preferred, fallback to EPUB 2 NCX)
    let mut toc = parse_toc_from_archive(
        &mut archive,
        &entry_map,
        &opf,
        &opf_dir,
        &path_to_spine,
        &mut total_bytes_read,
    );

    let mut toc_title_by_spine: HashMap<usize, String> = HashMap::new();
    for item in &toc {
        toc_title_by_spine
            .entry(item.spine_index)
            .or_insert_with(|| item.title.clone());
    }

    let mut chapters = Vec::with_capacity(spine_paths.len());
    for (spine_index, chapter_path) in &spine_paths {
        let chapter_bytes = read_entry_bounded(
            &mut archive,
            &entry_map,
            chapter_path,
            MAX_SINGLE_ENTRY_BYTES,
            &mut total_bytes_read,
        )
        .unwrap_or_default();
        let raw_xhtml = String::from_utf8_lossy(&chapter_bytes);
        let body_html = extract_body_inner_html(&raw_xhtml);
        let sanitized = sanitize_epub_xhtml(&body_html);
        let word_count = count_words_in_html(&sanitized);

        let chapter_title = toc_title_by_spine
            .get(spine_index)
            .cloned()
            .or_else(|| extract_first_heading(&sanitized))
            .unwrap_or_else(|| format!("Chapter {}", spine_index + 1));

        chapters.push(ChapterSummary {
            spine_index: *spine_index,
            title: chapter_title,
            word_count,
        });
    }

    if toc.is_empty() {
        toc = chapters
            .iter()
            .map(|c| TocItem {
                title: c.title.clone(),
                spine_index: c.spine_index,
                href: format!("#spine-{}", c.spine_index),
            })
            .collect();
    }

    let title = opf
        .title
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or(fallback_title);

    let author = if opf.authors.is_empty() {
        "Unknown Author".to_string()
    } else {
        opf.authors.join(", ")
    };

    Ok(ParsedBookStructure {
        title,
        author,
        chapters,
        toc,
    })
}

/// Loads one sanitized chapter from an EPUB file, embedding valid internal images as WebP data URLs.
pub fn load_epub_chapter(epub_path: &Path, spine_index: usize) -> AppResult<LoadedChapter> {
    let file = File::open(epub_path)?;
    load_epub_chapter_from_reader(file, spine_index)
}

pub fn load_epub_chapter_from_reader<R: Read + Seek>(
    reader: R,
    spine_index: usize,
) -> AppResult<LoadedChapter> {
    let mut archive = ZipArchive::new(reader)?;
    let (entry_map, opf, opf_dir, mut total_bytes_read) = open_and_parse_opf(&mut archive)?;

    let mut spine_paths: Vec<String> = Vec::new();
    let mut path_to_spine: HashMap<String, usize> = HashMap::new();
    for idref in &opf.spine_idrefs {
        let Some(item) = opf.manifest.get(idref) else {
            continue;
        };
        if let Ok(resolved) = resolve_epub_relative_path(&opf_dir, &item.href) {
            let idx = spine_paths.len();
            path_to_spine.entry(resolved.clone()).or_insert(idx);
            spine_paths.push(resolved);
        }
    }

    let chapter_path = spine_paths.get(spine_index).ok_or_else(|| {
        AppError::NotFound(format!(
            "Chapter spine index {spine_index} out of bounds (total {})",
            spine_paths.len()
        ))
    })?;

    let chapter_bytes = read_entry_bounded(
        &mut archive,
        &entry_map,
        chapter_path,
        MAX_SINGLE_ENTRY_BYTES,
        &mut total_bytes_read,
    )?;

    let raw_xhtml = String::from_utf8_lossy(&chapter_bytes);
    let body_html = extract_body_inner_html(&raw_xhtml);
    let sanitized = sanitize_epub_xhtml(&body_html);
    let word_count = count_words_in_html(&sanitized);
    let title =
        extract_first_heading(&sanitized).unwrap_or_else(|| format!("Chapter {}", spine_index + 1));

    let chapter_dir = PathBuf::from(chapter_path)
        .parent()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();

    let html_with_images = inline_safe_epub_images(
        &sanitized,
        &chapter_dir,
        &mut archive,
        &entry_map,
        &mut total_bytes_read,
    );

    let html_with_links = annotate_internal_epub_links(
        &html_with_images,
        spine_index,
        &chapter_dir,
        &path_to_spine,
    );

    Ok(LoadedChapter {
        spine_index,
        title,
        sanitized_html: html_with_links,
        word_count,
    })
}

fn open_and_parse_opf<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
) -> AppResult<(HashMap<String, usize>, OpfPackage, String, u64)> {
    if archive.len() > MAX_ZIP_ENTRIES {
        return Err(AppError::SecurityViolation(format!(
            "EPUB contains {} entries, exceeding max {}",
            archive.len(),
            MAX_ZIP_ENTRIES
        )));
    }

    let mut entry_map: HashMap<String, usize> = HashMap::with_capacity(archive.len());
    for i in 0..archive.len() {
        let entry = archive.by_index(i)?;
        let raw_name = entry.name().to_string();
        if raw_name.ends_with('/') {
            continue;
        }
        let safe_name = validate_zip_entry_path(&raw_name)?;
        check_zip_bomb_headers(entry.size(), entry.compressed_size(), &safe_name)?;
        entry_map.insert(safe_name, i);
    }

    let mut total_bytes_read: u64 = 0;

    let container_bytes = read_entry_bounded(
        archive,
        &entry_map,
        "META-INF/container.xml",
        MAX_SINGLE_ENTRY_BYTES,
        &mut total_bytes_read,
    )?;
    let opf_raw_path = parse_container_opf_path(&container_bytes)?;
    let opf_path = validate_zip_entry_path(&opf_raw_path)?;

    let opf_bytes = read_entry_bounded(
        archive,
        &entry_map,
        &opf_path,
        MAX_SINGLE_ENTRY_BYTES,
        &mut total_bytes_read,
    )?;
    let opf = parse_opf_package(&opf_bytes)?;

    let opf_dir = PathBuf::from(&opf_path)
        .parent()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();

    Ok((entry_map, opf, opf_dir, total_bytes_read))
}

fn parse_toc_from_archive<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
    entry_map: &HashMap<String, usize>,
    opf: &OpfPackage,
    opf_dir: &str,
    path_to_spine: &HashMap<String, usize>,
    total_read: &mut u64,
) -> Vec<TocItem> {
    // 1. Try EPUB 3 NAV document
    if let Some(nav_item) = opf
        .manifest
        .values()
        .find(|item| item.properties.split_whitespace().any(|p| p == "nav"))
    {
        if let Ok(nav_path) = resolve_epub_relative_path(opf_dir, &nav_item.href) {
            if let Ok(nav_bytes) = read_entry_bounded(
                archive,
                entry_map,
                &nav_path,
                MAX_SINGLE_ENTRY_BYTES,
                total_read,
            ) {
                let nav_dir = PathBuf::from(&nav_path)
                    .parent()
                    .map(|p| p.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_default();
                let items = parse_nav_toc(&nav_bytes, &nav_dir, path_to_spine);
                if !items.is_empty() {
                    return items;
                }
            }
        }
    }

    // 2. Try EPUB 2 NCX document
    let ncx_item = opf
        .ncx_id
        .as_ref()
        .and_then(|id| opf.manifest.get(id))
        .or_else(|| {
            opf.manifest
                .values()
                .find(|item| item.media_type == "application/x-dtbncx+xml")
        });

    if let Some(ncx) = ncx_item {
        if let Ok(ncx_path) = resolve_epub_relative_path(opf_dir, &ncx.href) {
            if let Ok(ncx_bytes) = read_entry_bounded(
                archive,
                entry_map,
                &ncx_path,
                MAX_SINGLE_ENTRY_BYTES,
                total_read,
            ) {
                let ncx_dir = PathBuf::from(&ncx_path)
                    .parent()
                    .map(|p| p.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_default();
                let items = parse_ncx_toc(&ncx_bytes, &ncx_dir, path_to_spine);
                if !items.is_empty() {
                    return items;
                }
            }
        }
    }

    Vec::new()
}

fn parse_nav_toc(
    xml_bytes: &[u8],
    nav_dir: &str,
    path_to_spine: &HashMap<String, usize>,
) -> Vec<TocItem> {
    let mut reader = Reader::from_reader(xml_bytes);
    reader.config_mut().trim_text(true);

    let mut items = Vec::new();
    let mut buf = Vec::new();
    let mut in_nav = false;
    let mut nav_depth: usize = 0;
    let mut current_href: Option<String> = None;
    let mut current_text = String::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) => {
                let qname = e.name();
                let name = local_name(qname.as_ref());
                if name == b"nav" {
                    let is_toc = e.attributes().flatten().any(|a| {
                        local_name(a.key.as_ref()) == b"type"
                            && a.unescape_value()
                                .map(|v| v.split_whitespace().any(|tok| tok == "toc"))
                                .unwrap_or(false)
                    });
                    if is_toc || !in_nav {
                        in_nav = true;
                        nav_depth = nav_depth.saturating_add(1);
                    }
                } else if in_nav && name == b"a" {
                    current_href = e.attributes().flatten().find_map(|a| {
                        if local_name(a.key.as_ref()) == b"href" {
                            a.unescape_value().ok().map(|v| v.into_owned())
                        } else {
                            None
                        }
                    });
                    current_text.clear();
                }
            }
            Ok(Event::Text(ref e)) => {
                if current_href.is_some() {
                    if let Ok(t) = e.unescape() {
                        if !current_text.is_empty() {
                            current_text.push(' ');
                        }
                        current_text.push_str(t.trim());
                    }
                }
            }
            Ok(Event::End(ref e)) => {
                let qname = e.name();
                let name = local_name(qname.as_ref());
                if name == b"a" {
                    if let Some(href) = current_href.take() {
                        let title = current_text.trim().to_string();
                        if !title.is_empty() {
                            if let Ok(resolved) = resolve_epub_relative_path(nav_dir, &href) {
                                if let Some(&spine_index) = path_to_spine.get(&resolved) {
                                    items.push(TocItem {
                                        title,
                                        spine_index,
                                        href,
                                    });
                                }
                            }
                        }
                    }
                    current_text.clear();
                } else if name == b"nav" && in_nav {
                    nav_depth = nav_depth.saturating_sub(1);
                    if nav_depth == 0 {
                        in_nav = false;
                        if !items.is_empty() {
                            break;
                        }
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    items
}

fn parse_ncx_toc(
    xml_bytes: &[u8],
    ncx_dir: &str,
    path_to_spine: &HashMap<String, usize>,
) -> Vec<TocItem> {
    let mut reader = Reader::from_reader(xml_bytes);
    reader.config_mut().trim_text(true);

    let mut items = Vec::new();
    let mut buf = Vec::new();
    let mut in_text = false;
    let mut pending_label = String::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) => {
                let qname = e.name();
                let name = local_name(qname.as_ref());
                if name == b"text" {
                    in_text = true;
                    pending_label.clear();
                } else if name == b"content" {
                    handle_ncx_content(e, ncx_dir, path_to_spine, &mut pending_label, &mut items);
                }
            }
            Ok(Event::Empty(ref e)) => {
                if local_name(e.name().as_ref()) == b"content" {
                    handle_ncx_content(e, ncx_dir, path_to_spine, &mut pending_label, &mut items);
                }
            }
            Ok(Event::Text(ref e)) => {
                if in_text {
                    if let Ok(t) = e.unescape() {
                        pending_label.push_str(t.trim());
                    }
                }
            }
            Ok(Event::End(ref e)) => {
                if local_name(e.name().as_ref()) == b"text" {
                    in_text = false;
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    items
}

fn handle_ncx_content(
    e: &quick_xml::events::BytesStart<'_>,
    ncx_dir: &str,
    path_to_spine: &HashMap<String, usize>,
    pending_label: &mut String,
    items: &mut Vec<TocItem>,
) {
    let src = e.attributes().flatten().find_map(|a| {
        if local_name(a.key.as_ref()) == b"src" {
            a.unescape_value().ok().map(|v| v.into_owned())
        } else {
            None
        }
    });
    if let Some(href) = src {
        let title = pending_label.trim().to_string();
        if !title.is_empty() {
            if let Ok(resolved) = resolve_epub_relative_path(ncx_dir, &href) {
                if let Some(&spine_index) = path_to_spine.get(&resolved) {
                    items.push(TocItem {
                        title,
                        spine_index,
                        href,
                    });
                }
            }
        }
        pending_label.clear();
    }
}

/// Replaces relative `src="..."` attributes on `<img>` tags in already-sanitized HTML
/// with validated, normalized WebP `data:image/webp;base64,...` URIs from inside the EPUB.
fn inline_safe_epub_images<R: Read + Seek>(
    sanitized_html: &str,
    chapter_dir: &str,
    archive: &mut ZipArchive<R>,
    entry_map: &HashMap<String, usize>,
    total_read: &mut u64,
) -> String {
    let mut output = String::with_capacity(sanitized_html.len());
    let mut rest = sanitized_html;
    let mut cache: HashMap<String, Option<String>> = HashMap::new();

    while let Some(img_pos) = rest.find("<img") {
        output.push_str(&rest[..img_pos]);
        let after_img = &rest[img_pos..];
        let Some(tag_end) = after_img.find('>') else {
            output.push_str(after_img);
            return output;
        };

        let img_tag = &after_img[..=tag_end];
        let rewritten = rewrite_img_tag_src(
            img_tag,
            chapter_dir,
            archive,
            entry_map,
            total_read,
            &mut cache,
        );
        output.push_str(&rewritten);
        rest = &after_img[tag_end + 1..];
    }

    output.push_str(rest);
    output
}

fn rewrite_img_tag_src<R: Read + Seek>(
    img_tag: &str,
    chapter_dir: &str,
    archive: &mut ZipArchive<R>,
    entry_map: &HashMap<String, usize>,
    total_read: &mut u64,
    cache: &mut HashMap<String, Option<String>>,
) -> String {
    let Some(src_attr_pos) = img_tag.find("src=\"") else {
        return img_tag.to_string();
    };
    let val_start = src_attr_pos + 5;
    let Some(val_end_rel) = img_tag[val_start..].find('"') else {
        return img_tag.to_string();
    };
    let val_end = val_start + val_end_rel;
    let rel_src = &img_tag[val_start..val_end];

    let data_url = cache
        .entry(rel_src.to_string())
        .or_insert_with(|| {
            let resolved = resolve_epub_relative_path(chapter_dir, rel_src).ok()?;
            let raw = read_entry_bounded(
                archive,
                entry_map,
                &resolved,
                MAX_COVER_INPUT_BYTES,
                total_read,
            )
            .ok()?;
            let webp = normalize_cover_image(&raw, 1200, 1600).ok()?;
            Some(cover_bytes_to_data_url(&webp))
        })
        .clone();

    match data_url {
        Some(url) => format!(
            "{}src=\"{}\"{}",
            &img_tag[..src_attr_pos],
            url,
            &img_tag[val_end + 1..]
        ),
        None => format!("{}{}", &img_tag[..src_attr_pos], &img_tag[val_end + 1..]),
    }
}

/// Annotates internal EPUB `<a href="...">` tags with `data-epub-spine` and optional
/// `data-epub-hash` attributes so the frontend reader can navigate cleanly without triggering
/// a WebView page reload.
fn annotate_internal_epub_links(
    sanitized_html: &str,
    current_spine: usize,
    chapter_dir: &str,
    path_to_spine: &HashMap<String, usize>,
) -> String {
    let mut output = String::with_capacity(sanitized_html.len());
    let mut rest = sanitized_html;

    while let Some(a_pos) = rest.find("<a ") {
        output.push_str(&rest[..a_pos]);
        let after_a = &rest[a_pos..];
        let Some(tag_end) = after_a.find('>') else {
            output.push_str(after_a);
            return output;
        };

        let a_tag = &after_a[..=tag_end];
        let rewritten = rewrite_anchor_tag(a_tag, current_spine, chapter_dir, path_to_spine);
        output.push_str(&rewritten);
        rest = &after_a[tag_end + 1..];
    }

    output.push_str(rest);
    output
}

fn rewrite_anchor_tag(
    a_tag: &str,
    current_spine: usize,
    chapter_dir: &str,
    path_to_spine: &HashMap<String, usize>,
) -> String {
    let Some(href_pos) = a_tag.find("href=\"") else {
        return a_tag.to_string();
    };
    let val_start = href_pos + 6;
    let Some(val_end_rel) = a_tag[val_start..].find('"') else {
        return a_tag.to_string();
    };
    let href = &a_tag[val_start..val_start + val_end_rel];

    let (target_spine, fragment) = if let Some(frag) = href.strip_prefix('#') {
        (Some(current_spine), if frag.is_empty() { None } else { Some(frag) })
    } else {
        let mut parts = href.splitn(2, '#');
        let path_part = parts.next().unwrap_or("");
        let frag_part = parts.next().filter(|f| !f.is_empty());
        let resolved = resolve_epub_relative_path(chapter_dir, path_part)
            .ok()
            .and_then(|p| path_to_spine.get(&p).copied());
        (resolved, frag_part)
    };

    let Some(spine) = target_spine else {
        return a_tag.to_string();
    };

    let mut extra = format!(" data-epub-spine=\"{spine}\"");
    if let Some(frag) = fragment {
        let safe_frag: String = frag
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
            .collect();
        if !safe_frag.is_empty() {
            extra.push_str(&format!(" data-epub-hash=\"{safe_frag}\""));
        }
    }

    format!("{}{extra}>", &a_tag[..a_tag.len() - 1])
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn build_test_epub(entries: &[(&str, &[u8])]) -> Cursor<Vec<u8>> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut cursor);
            let options = SimpleFileOptions::default();
            for (name, content) in entries {
                zip.start_file(*name, options).unwrap();
                zip.write_all(content).unwrap();
            }
            zip.finish().unwrap();
        }
        cursor.set_position(0);
        cursor
    }

    #[test]
    fn parses_valid_epub_metadata_and_word_counts() {
        let container = br#"<?xml version="1.0"?>
            <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                <rootfiles>
                    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
                </rootfiles>
            </container>"#;

        let opf = br#"<?xml version="1.0" encoding="utf-8"?>
            <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
                <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                    <dc:title>Dune Sample</dc:title>
                    <dc:creator>Frank Herbert</dc:creator>
                    <dc:language>en</dc:language>
                </metadata>
                <manifest>
                    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
                    <item id="ch2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
                </manifest>
                <spine>
                    <itemref idref="ch1"/>
                    <itemref idref="ch2"/>
                </spine>
            </package>"#;

        let ch1 = br#"<html><body><h1>Chapter One</h1><p>Hello world from RSVP reader.</p></body></html>"#;
        let ch2 = br#"<html><body><p>Second chapter has five words.</p></body></html>"#;

        let epub = build_test_epub(&[
            ("META-INF/container.xml", container),
            ("OEBPS/content.opf", opf),
            ("OEBPS/text/ch1.xhtml", ch1),
            ("OEBPS/text/ch2.xhtml", ch2),
        ]);

        let parsed = parse_epub_metadata_from_reader(epub, "Fallback".into()).unwrap();
        assert_eq!(parsed.title, "Dune Sample");
        assert_eq!(parsed.author, "Frank Herbert");
        assert_eq!(parsed.language.as_deref(), Some("en"));
        assert_eq!(parsed.chapter_word_counts, vec![7, 5]);
        assert_eq!(parsed.total_words, 12);
    }

    #[test]
    fn rejects_zip_slip_traversal_entries() {
        assert!(validate_zip_entry_path("../evil.txt").is_err());
        assert!(validate_zip_entry_path("OEBPS/../../etc/passwd").is_err());
        assert!(validate_zip_entry_path("/etc/passwd").is_err());
        assert!(validate_zip_entry_path("C:\\Windows\\win.ini").is_err());
        assert_eq!(
            validate_zip_entry_path("OEBPS/text/ch1.xhtml").unwrap(),
            "OEBPS/text/ch1.xhtml"
        );
    }

    #[test]
    fn sanitizes_scripts_event_handlers_and_external_urls() {
        let malicious = r#"
            <div>
                <p onclick="alert(1)">Safe text</p>
                <script>fetch('https://evil.test/steal')</script>
                <img src="https://evil.test/pixel.png" onerror="alert(2)" alt="tracker" />
                <a href="javascript:alert(3)">Bad link</a>
                <a href="chapter2.xhtml#top">Internal link</a>
                <iframe src="https://evil.test"></iframe>
            </div>
        "#;

        let clean = sanitize_epub_xhtml(malicious);
        assert!(clean.contains("Safe text"));
        assert!(clean.contains("chapter2.xhtml#top"));
        assert!(!clean.contains("<script"));
        assert!(!clean.contains("onclick"));
        assert!(!clean.contains("onerror"));
        assert!(!clean.contains("javascript:"));
        assert!(!clean.contains("https://evil.test"));
        assert!(!clean.contains("<iframe"));
    }

    #[test]
    fn normalizes_valid_png_cover_to_webp_and_rejects_svg() {
        // Generate a tiny 4x4 RGBA PNG in memory
        let img = image::RgbaImage::from_pixel(4, 4, image::Rgba([124, 58, 237, 255]));
        let mut png_bytes = Cursor::new(Vec::new());
        img.write_to(&mut png_bytes, ImageFormat::Png).unwrap();

        let webp = normalize_cover_image(png_bytes.get_ref(), 480, 720).unwrap();
        assert_eq!(image::guess_format(&webp).unwrap(), ImageFormat::WebP);

        // SVG with embedded script must be rejected
        let fake_svg = b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>";
        assert!(normalize_cover_image(fake_svg, 480, 720).is_err());
    }

    #[test]
    fn loads_sanitized_chapter_with_toc_and_inlined_epub_image() {
        let container = br#"<?xml version="1.0"?>
            <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                <rootfiles>
                    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
                </rootfiles>
            </container>"#;

        let opf = br#"<?xml version="1.0" encoding="utf-8"?>
            <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
                <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                    <dc:title>Illustrated Book</dc:title>
                    <dc:creator>Ada</dc:creator>
                </metadata>
                <manifest>
                    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
                    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
                    <item id="img1" href="images/fig.png" media-type="image/png"/>
                </manifest>
                <spine>
                    <itemref idref="ch1"/>
                </spine>
            </package>"#;

        let nav = br#"<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
            <body><nav epub:type="toc"><ol><li><a href="text/ch1.xhtml">Prologue</a></li></ol></nav></body>
        </html>"#;

        let ch1 = br#"<html><head><title>Hidden Head Title</title></head><body>
            <h1>Prologue</h1>
            <p>Read this sentence carefully.</p>
            <img src="../images/fig.png" alt="figure" />
            <script>alert('xss')</script>
        </body></html>"#;

        let img = image::RgbaImage::from_pixel(8, 8, image::Rgba([10, 200, 100, 255]));
        let mut png_bytes = Cursor::new(Vec::new());
        img.write_to(&mut png_bytes, ImageFormat::Png).unwrap();

        let entries: Vec<(&str, &[u8])> = vec![
            ("META-INF/container.xml", container),
            ("OEBPS/content.opf", opf),
            ("OEBPS/nav.xhtml", nav),
            ("OEBPS/text/ch1.xhtml", ch1),
            ("OEBPS/images/fig.png", png_bytes.get_ref()),
        ];

        let structure =
            parse_epub_structure_from_reader(build_test_epub(&entries), "Fallback".into()).unwrap();
        assert_eq!(structure.toc.len(), 1);
        assert_eq!(structure.toc[0].title, "Prologue");
        assert_eq!(structure.chapters.len(), 1);
        assert_eq!(structure.chapters[0].title, "Prologue");

        let chapter = load_epub_chapter_from_reader(build_test_epub(&entries), 0).unwrap();
        assert!(chapter.sanitized_html.contains("Read this sentence carefully."));
        assert!(chapter.sanitized_html.contains("data:image/webp;base64,"));
        assert!(!chapter.sanitized_html.contains("<script"));
        assert!(!chapter.sanitized_html.contains("Hidden Head Title"));
    }

    #[test]
    fn annotates_internal_epub_hyperlinks_with_target_spine_and_hash() {
        let container = br#"<?xml version="1.0"?>
            <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                <rootfiles>
                    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
                </rootfiles>
            </container>"#;

        let opf = br#"<?xml version="1.0" encoding="utf-8"?>
            <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
                <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                    <dc:title>Linked Book</dc:title>
                    <dc:creator>Author</dc:creator>
                </metadata>
                <manifest>
                    <item id="toc" href="text/toc.xhtml" media-type="application/xhtml+xml"/>
                    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
                </manifest>
                <spine>
                    <itemref idref="toc"/>
                    <itemref idref="ch1"/>
                </spine>
            </package>"#;

        let toc_page = br#"<html><body><p><a href="ch1.xhtml#start">Go to Chapter 1</a></p></body></html>"#;
        let ch1 = br#"<html><body><a name="legacy_anchor"></a><h1 id="start">Chapter 1</h1><p>Body text.</p></body></html>"#;

        let entries: Vec<(&str, &[u8])> = vec![
            ("META-INF/container.xml", container),
            ("OEBPS/content.opf", opf),
            ("OEBPS/text/toc.xhtml", toc_page),
            ("OEBPS/text/ch1.xhtml", ch1),
        ];

        let loaded = load_epub_chapter_from_reader(build_test_epub(&entries), 0).unwrap();
        assert!(loaded.sanitized_html.contains("data-epub-spine=\"1\""));
        assert!(loaded.sanitized_html.contains("data-epub-hash=\"start\""));

        let loaded_ch1 = load_epub_chapter_from_reader(build_test_epub(&entries), 1).unwrap();
        assert!(loaded_ch1.sanitized_html.contains("name=\"legacy_anchor\""));
    }
}
