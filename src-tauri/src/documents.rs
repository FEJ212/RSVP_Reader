use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek};
use std::path::Path;

use base64::Engine;
use pulldown_cmark::{html as md_html, Options as MdOptions, Parser as MdParser};
use quick_xml::events::Event;
use quick_xml::Reader;
use zip::ZipArchive;

use crate::epub::{
    check_zip_bomb_headers, count_words_in_html, cover_bytes_to_data_url, extract_body_inner_html,
    load_epub_chapter_from_reader, local_name, normalize_cover_image,
    parse_epub_metadata_from_reader, parse_epub_structure_from_reader, read_entry_bounded,
    sanitize_epub_xhtml, validate_zip_entry_path, ChapterSummary, LoadedChapter,
    ParsedBookStructure, ParsedEpubMetadata, TocItem, MAX_COVER_INPUT_BYTES,
    MAX_SINGLE_ENTRY_BYTES, MAX_ZIP_ENTRIES,
};
use crate::error::{AppError, AppResult};

const VIRTUAL_CHAPTER_TARGET_WORDS: u64 = 2_500;
const MAX_INLINE_IMAGES_PER_DOC: usize = 128;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DocumentFormat {
    Epub,
    Txt,
    Markdown,
    Fb2,
    Fb2Zip,
    Docx,
    Odt,
    Html,
}

impl DocumentFormat {
    pub fn from_file_name(name: &str) -> Option<Self> {
        let lower = name.trim().to_ascii_lowercase();
        if lower.ends_with(".epub") {
            Some(Self::Epub)
        } else if lower.ends_with(".fb2.zip") {
            Some(Self::Fb2Zip)
        } else if lower.ends_with(".fb2") {
            Some(Self::Fb2)
        } else if lower.ends_with(".txt") {
            Some(Self::Txt)
        } else if lower.ends_with(".md") || lower.ends_with(".markdown") {
            Some(Self::Markdown)
        } else if lower.ends_with(".docx") {
            Some(Self::Docx)
        } else if lower.ends_with(".odt") {
            Some(Self::Odt)
        } else if lower.ends_with(".html") || lower.ends_with(".htm") {
            Some(Self::Html)
        } else {
            None
        }
    }

    pub fn from_path(path: &Path) -> Option<Self> {
        let name = path.file_name()?.to_string_lossy();
        Self::from_file_name(&name)
    }

    pub fn badge_label(self) -> &'static str {
        match self {
            Self::Epub => "EPUB",
            Self::Txt => "TXT",
            Self::Markdown => "MD",
            Self::Fb2 | Self::Fb2Zip => "FB2",
            Self::Docx => "DOCX",
            Self::Odt => "ODT",
            Self::Html => "HTML",
        }
    }
}

pub fn is_supported_file_name(name: &str) -> bool {
    DocumentFormat::from_file_name(name).is_some()
}

pub fn is_supported_path(path: &Path) -> bool {
    DocumentFormat::from_path(path).is_some()
}

pub fn fallback_title_from_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or(name);
    let lower = base.to_ascii_lowercase();
    let stripped = if lower.ends_with(".fb2.zip") {
        &base[..base.len().saturating_sub(8)]
    } else if let Some(dot) = base.rfind('.') {
        &base[..dot]
    } else {
        base
    };
    let cleaned = stripped.replace(['_', '-'], " ");
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        "Untitled Document".to_string()
    } else {
        trimmed.to_string()
    }
}

#[derive(Debug, Clone)]
struct RenderedChapter {
    title: String,
    sanitized_html: String,
    word_count: u64,
}

#[derive(Debug, Clone)]
struct ParsedDocument {
    title: String,
    author: String,
    language: Option<String>,
    cover_webp_bytes: Option<Vec<u8>>,
    chapters: Vec<RenderedChapter>,
}

pub fn parse_document_metadata(path: &Path) -> AppResult<ParsedEpubMetadata> {
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let file = File::open(path)?;
    parse_document_metadata_from_reader(file, &file_name)
}

pub fn parse_document_metadata_from_reader<R: Read + Seek>(
    reader: R,
    file_name: &str,
) -> AppResult<ParsedEpubMetadata> {
    let format = DocumentFormat::from_file_name(file_name)
        .ok_or_else(|| AppError::InvalidEpub(format!("Unsupported document format: {file_name}")))?;
    let fallback_title = fallback_title_from_name(file_name);

    if format == DocumentFormat::Epub {
        return parse_epub_metadata_from_reader(reader, fallback_title);
    }

    let doc = parse_non_epub_document(reader, format, fallback_title)?;
    let chapter_word_counts: Vec<u64> = doc.chapters.iter().map(|c| c.word_count).collect();
    let total_words = chapter_word_counts.iter().copied().sum();

    Ok(ParsedEpubMetadata {
        title: doc.title,
        author: doc.author,
        language: doc.language,
        total_words,
        chapter_word_counts,
        cover_webp_bytes: doc.cover_webp_bytes,
    })
}

pub fn parse_document_structure(path: &Path) -> AppResult<ParsedBookStructure> {
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let fallback_title = fallback_title_from_name(&file_name);
    let file = File::open(path)?;
    parse_document_structure_from_reader(file, &file_name, fallback_title)
}

pub fn parse_document_structure_from_reader<R: Read + Seek>(
    reader: R,
    file_name: &str,
    fallback_title: String,
) -> AppResult<ParsedBookStructure> {
    let format = DocumentFormat::from_file_name(file_name)
        .ok_or_else(|| AppError::InvalidEpub(format!("Unsupported document format: {file_name}")))?;

    if format == DocumentFormat::Epub {
        return parse_epub_structure_from_reader(reader, fallback_title);
    }

    let doc = parse_non_epub_document(reader, format, fallback_title)?;
    let chapters: Vec<ChapterSummary> = doc
        .chapters
        .iter()
        .enumerate()
        .map(|(idx, ch)| ChapterSummary {
            spine_index: idx,
            title: ch.title.clone(),
            word_count: ch.word_count,
        })
        .collect();
    let toc: Vec<TocItem> = chapters
        .iter()
        .map(|ch| TocItem {
            title: ch.title.clone(),
            spine_index: ch.spine_index,
            href: format!("chapter-{}", ch.spine_index),
        })
        .collect();

    Ok(ParsedBookStructure {
        title: doc.title,
        author: doc.author,
        chapters,
        toc,
    })
}

pub fn load_document_chapter(path: &Path, spine_index: usize) -> AppResult<LoadedChapter> {
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let file = File::open(path)?;
    load_document_chapter_from_reader(file, &file_name, spine_index)
}

pub fn load_document_chapter_from_reader<R: Read + Seek>(
    reader: R,
    file_name: &str,
    spine_index: usize,
) -> AppResult<LoadedChapter> {
    let format = DocumentFormat::from_file_name(file_name)
        .ok_or_else(|| AppError::InvalidEpub(format!("Unsupported document format: {file_name}")))?;

    if format == DocumentFormat::Epub {
        return load_epub_chapter_from_reader(reader, spine_index);
    }

    let fallback_title = fallback_title_from_name(file_name);
    let doc = parse_non_epub_document(reader, format, fallback_title)?;
    let ch = doc.chapters.into_iter().nth(spine_index).ok_or_else(|| {
        AppError::InvalidEpub(format!("Chapter spine index {spine_index} out of range"))
    })?;

    Ok(LoadedChapter {
        spine_index,
        title: ch.title,
        sanitized_html: ch.sanitized_html,
        word_count: ch.word_count,
    })
}

fn parse_non_epub_document<R: Read + Seek>(
    reader: R,
    format: DocumentFormat,
    fallback_title: String,
) -> AppResult<ParsedDocument> {
    let doc = match format {
        DocumentFormat::Epub => unreachable!("EPUB handled separately"),
        DocumentFormat::Txt => parse_txt_document(reader, fallback_title)?,
        DocumentFormat::Markdown => parse_markdown_document(reader, fallback_title)?,
        DocumentFormat::Fb2 => {
            let bytes = read_bounded_bytes(reader, MAX_SINGLE_ENTRY_BYTES)?;
            parse_fb2_bytes(&bytes, fallback_title)?
        }
        DocumentFormat::Fb2Zip => parse_fb2_zip_document(reader, fallback_title)?,
        DocumentFormat::Docx => parse_docx_document(reader, fallback_title)?,
        DocumentFormat::Odt => parse_odt_document(reader, fallback_title)?,
        DocumentFormat::Html => parse_html_document(reader, fallback_title)?,
    };

    if doc.chapters.is_empty() {
        return Err(AppError::InvalidEpub(
            "Document contains no readable text content".to_string(),
        ));
    }

    Ok(doc)
}

// ---------------------------------------------------------------------------
// Shared safety, encoding, HTML & image helpers
// ---------------------------------------------------------------------------

fn read_bounded_bytes<R: Read>(mut reader: R, limit: u64) -> AppResult<Vec<u8>> {
    let mut buf = Vec::new();
    let mut limited = reader.by_ref().take(limit.saturating_add(1));
    limited.read_to_end(&mut buf)?;
    if buf.len() as u64 > limit {
        return Err(AppError::SecurityViolation(format!(
            "Document exceeds maximum allowed size of {} MiB",
            limit / (1024 * 1024)
        )));
    }
    Ok(buf)
}

fn build_safe_zip_entry_map<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
) -> AppResult<HashMap<String, usize>> {
    if archive.len() > MAX_ZIP_ENTRIES {
        return Err(AppError::SecurityViolation(format!(
            "Archive contains {} entries, exceeding limit of {}",
            archive.len(),
            MAX_ZIP_ENTRIES
        )));
    }

    let mut map = HashMap::with_capacity(archive.len());
    for i in 0..archive.len() {
        let entry = archive.by_index(i)?;
        let raw_name = entry.name().to_string();
        let safe_name = validate_zip_entry_path(&raw_name)?;
        check_zip_bomb_headers(entry.size(), entry.compressed_size(), &safe_name)?;
        map.insert(safe_name, i);
    }
    Ok(map)
}

fn decode_text_bytes(bytes: &[u8], sniff_markup_charset: bool) -> String {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8_lossy(&bytes[3..]).into_owned();
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        return cow.into_owned();
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let (cow, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        return cow.into_owned();
    }

    if sniff_markup_charset {
        if let Some(label) = sniff_declared_encoding(bytes) {
            if let Some(enc) = encoding_rs::Encoding::for_label(label.as_bytes()) {
                let (cow, _, _) = enc.decode(bytes);
                return cow.into_owned();
            }
        }
    }

    if let Ok(utf8) = std::str::from_utf8(bytes) {
        return utf8.to_string();
    }

    // Fallback for legacy Central European files (e.g. Czech Windows-1250)
    let (cow, _, _) = encoding_rs::WINDOWS_1250.decode(bytes);
    cow.into_owned()
}

fn sniff_declared_encoding(bytes: &[u8]) -> Option<String> {
    let head_len = bytes.len().min(2048);
    let head = String::from_utf8_lossy(&bytes[..head_len]);
    let lower = head.to_ascii_lowercase();

    // XML prolog: <?xml version="1.0" encoding="windows-1250"?>
    if let Some(pos) = lower.find("encoding=") {
        let after = &head[pos + "encoding=".len()..];
        let trimmed = after.trim_start();
        if let Some(quote) = trimmed.chars().next().filter(|&c| c == '"' || c == '\'') {
            let rest = &trimmed[1..];
            if let Some(end) = rest.find(quote) {
                let enc = rest[..end].trim();
                if !enc.is_empty() && enc.len() <= 40 {
                    return Some(enc.to_string());
                }
            }
        }
    }

    // HTML <meta charset="..."> or content="text/html; charset=..."
    if let Some(pos) = lower.find("charset=") {
        let after = &head[pos + "charset=".len()..];
        let trimmed = after.trim_start_matches(['"', '\'', ' ']);
        let enc: String = trimmed
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        if !enc.is_empty() && enc.len() <= 40 {
            return Some(enc);
        }
    }

    None
}

fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn finalize_chapter_html(
    title: String,
    raw_html: &str,
    inline_images: &HashMap<String, String>,
) -> Option<RenderedChapter> {
    let mut sanitized = sanitize_epub_xhtml(raw_html);
    for (token, data_url) in inline_images {
        if sanitized.contains(token) {
            sanitized = sanitized.replace(token, data_url);
        }
    }
    let word_count = count_words_in_html(&sanitized);
    if word_count == 0 && !sanitized.contains("<img ") {
        return None;
    }
    Some(RenderedChapter {
        title,
        sanitized_html: sanitized,
        word_count,
    })
}

fn strip_html_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                out.push(' ');
            }
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Splits an HTML body into chapters on `<h1>` (or `<h2>` if <2 `<h1>` headings exist).
fn split_html_by_headings(
    body_html: &str,
    default_title: &str,
    inline_images: &HashMap<String, String>,
) -> Vec<RenderedChapter> {
    let split_tag = if count_heading_tags(body_html, "h1") >= 2 {
        Some("h1")
    } else if count_heading_tags(body_html, "h2") >= 2 {
        Some("h2")
    } else {
        None
    };

    let Some(tag) = split_tag else {
        return finalize_chapter_html(default_title.to_string(), body_html, inline_images)
            .into_iter()
            .collect();
    };

    let starts = find_opening_tag_positions(body_html, tag);
    if starts.len() < 2 {
        return finalize_chapter_html(default_title.to_string(), body_html, inline_images)
            .into_iter()
            .collect();
    }

    let mut chapters = Vec::new();
    // Optional intro content before first heading
    if starts[0] > 0 {
        let preamble = &body_html[..starts[0]];
        if let Some(ch) = finalize_chapter_html(default_title.to_string(), preamble, inline_images)
        {
            chapters.push(ch);
        }
    }

    for i in 0..starts.len() {
        let start = starts[i];
        let end = starts.get(i + 1).copied().unwrap_or(body_html.len());
        let slice = &body_html[start..end];
        let heading_title = extract_first_heading_text(slice, tag)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("Section {}", chapters.len() + 1));
        if let Some(ch) = finalize_chapter_html(heading_title, slice, inline_images) {
            chapters.push(ch);
        }
    }

    if chapters.is_empty() {
        if let Some(ch) = finalize_chapter_html(default_title.to_string(), body_html, inline_images)
        {
            chapters.push(ch);
        }
    }

    chapters
}

fn count_heading_tags(html: &str, tag: &str) -> usize {
    find_opening_tag_positions(html, tag).len()
}

fn find_opening_tag_positions(html: &str, tag: &str) -> Vec<usize> {
    let lower = html.to_ascii_lowercase();
    let needle = format!("<{tag}");
    let mut positions = Vec::new();
    let mut offset = 0;
    while let Some(rel) = lower[offset..].find(&needle) {
        let pos = offset + rel;
        let next_idx = pos + needle.len();
        let valid_boundary = lower[next_idx..]
            .chars()
            .next()
            .is_some_and(|c| c == '>' || c.is_ascii_whitespace() || c == '/');
        if valid_boundary {
            positions.push(pos);
        }
        offset = next_idx;
    }
    positions
}

fn extract_first_heading_text(slice: &str, tag: &str) -> Option<String> {
    let lower = slice.to_ascii_lowercase();
    let open_end = slice.find('>')?;
    let close_needle = format!("</{tag}>");
    let close_pos = lower[open_end + 1..].find(&close_needle)?;
    let inner = &slice[open_end + 1..open_end + 1 + close_pos];
    let text = strip_html_tags(inner);
    let trimmed = text.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.chars().take(120).collect())
    }
}

/// Groups sequential HTML blocks into virtual chapters (~2 500 words each) when
/// a long document has no explicit heading structure.
fn chunk_blocks_into_chapters(
    blocks: Vec<String>,
    default_title: &str,
    inline_images: &HashMap<String, String>,
) -> Vec<RenderedChapter> {
    let mut chapters = Vec::new();
    let mut current_html = String::new();
    let mut current_words: u64 = 0;

    for block in blocks {
        let block_words = count_words_in_html(&block);
        if current_words > 0
            && current_words.saturating_add(block_words) > VIRTUAL_CHAPTER_TARGET_WORDS
        {
            let title = if chapters.is_empty() {
                default_title.to_string()
            } else {
                format!("Section {}", chapters.len() + 1)
            };
            if let Some(ch) = finalize_chapter_html(title, &current_html, inline_images) {
                chapters.push(ch);
            }
            current_html.clear();
            current_words = 0;
        }
        current_html.push_str(&block);
        current_html.push('\n');
        current_words = current_words.saturating_add(block_words);
    }

    if !current_html.is_empty() {
        let title = if chapters.is_empty() {
            default_title.to_string()
        } else {
            format!("Section {}", chapters.len() + 1)
        };
        if let Some(ch) = finalize_chapter_html(title, &current_html, inline_images) {
            chapters.push(ch);
        }
    }

    chapters
}

// ---------------------------------------------------------------------------
// 1. Plain Text (.txt)
// ---------------------------------------------------------------------------

fn is_txt_chapter_heading(line: &str) -> bool {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.len() > 90 {
        return false;
    }
    let lower = trimmed.to_ascii_lowercase();
    let prefixes = [
        "chapter ",
        "kapitola ",
        "part ",
        "část ",
        "cast ",
        "book ",
        "kniha ",
        "prologue",
        "prolog",
        "epilogue",
        "epilog",
    ];
    prefixes.iter().any(|p| lower.starts_with(p))
}

fn parse_txt_document<R: Read>(reader: R, fallback_title: String) -> AppResult<ParsedDocument> {
    let bytes = read_bounded_bytes(reader, MAX_SINGLE_ENTRY_BYTES)?;
    let text = decode_text_bytes(&bytes, false).replace("\r\n", "\n").replace('\r', "\n");

    let mut raw_paragraphs: Vec<String> = Vec::new();
    let mut acc = Vec::new();
    for line in text.lines() {
        if line.trim().is_empty() {
            if !acc.is_empty() {
                raw_paragraphs.push(acc.join(" "));
                acc.clear();
            }
        } else {
            acc.push(line.trim());
        }
    }
    if !acc.is_empty() {
        raw_paragraphs.push(acc.join(" "));
    }

    let empty_images = HashMap::new();
    let heading_count = raw_paragraphs
        .iter()
        .filter(|p| is_txt_chapter_heading(p))
        .count();

    let chapters = if heading_count >= 2 {
        let mut out = Vec::new();
        let mut current_title = fallback_title.clone();
        let mut current_html = String::new();

        for para in raw_paragraphs {
            if is_txt_chapter_heading(&para) {
                if !current_html.is_empty() {
                    if let Some(ch) =
                        finalize_chapter_html(current_title.clone(), &current_html, &empty_images)
                    {
                        out.push(ch);
                    }
                    current_html.clear();
                }
                current_title = para.clone();
                current_html.push_str(&format!("<h2>{}</h2>\n", escape_html(&para)));
            } else {
                current_html.push_str(&format!("<p>{}</p>\n", escape_html(&para)));
            }
        }
        if !current_html.is_empty() {
            if let Some(ch) = finalize_chapter_html(current_title, &current_html, &empty_images) {
                out.push(ch);
            }
        }
        out
    } else {
        let blocks: Vec<String> = raw_paragraphs
            .into_iter()
            .map(|p| format!("<p>{}</p>", escape_html(&p)))
            .collect();
        chunk_blocks_into_chapters(blocks, &fallback_title, &empty_images)
    };

    Ok(ParsedDocument {
        title: fallback_title,
        author: "Unknown Author".to_string(),
        language: None,
        cover_webp_bytes: None,
        chapters,
    })
}

// ---------------------------------------------------------------------------
// 2. Markdown (.md)
// ---------------------------------------------------------------------------

fn parse_yaml_frontmatter(input: &str) -> (Option<String>, Option<String>, &str) {
    let trimmed = input.strip_prefix('\u{feff}').unwrap_or(input);
    let Some(rest) = trimmed
        .strip_prefix("---\n")
        .or_else(|| trimmed.strip_prefix("---\r\n"))
    else {
        return (None, None, input);
    };

    let mut title = None;
    let mut author = None;
    let mut offset = 0;

    for line in rest.split_inclusive('\n') {
        offset += line.len();
        let clean = line.trim();
        if clean == "---" || clean == "..." {
            return (title, author, &rest[offset..]);
        }
        if let Some((k, v)) = clean.split_once(':') {
            let key = k.trim().to_ascii_lowercase();
            let val = v.trim().trim_matches(['"', '\'']).trim().to_string();
            if !val.is_empty() {
                if key == "title" && title.is_none() {
                    title = Some(val);
                } else if key == "author" && author.is_none() {
                    author = Some(val);
                }
            }
        }
    }

    (None, None, input)
}

fn parse_markdown_document<R: Read>(reader: R, fallback_title: String) -> AppResult<ParsedDocument> {
    let bytes = read_bounded_bytes(reader, MAX_SINGLE_ENTRY_BYTES)?;
    let text = decode_text_bytes(&bytes, false);
    let (fm_title, fm_author, body_md) = parse_yaml_frontmatter(&text);

    let mut options = MdOptions::empty();
    options.insert(MdOptions::ENABLE_TABLES);
    options.insert(MdOptions::ENABLE_STRIKETHROUGH);
    options.insert(MdOptions::ENABLE_TASKLISTS);
    options.insert(MdOptions::ENABLE_FOOTNOTES);

    let parser = MdParser::new_ext(body_md, options);
    let mut raw_html = String::new();
    md_html::push_html(&mut raw_html, parser);

    let h1_title = extract_first_heading_text(&raw_html, "h1");
    let title = fm_title
        .or(h1_title)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(fallback_title);
    let author = fm_author
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Unknown Author".to_string());

    let empty_images = HashMap::new();
    let chapters = split_html_by_headings(&raw_html, &title, &empty_images);

    Ok(ParsedDocument {
        title,
        author,
        language: None,
        cover_webp_bytes: None,
        chapters,
    })
}

// ---------------------------------------------------------------------------
// 3. HTML / HTM (.html, .htm)
// ---------------------------------------------------------------------------

fn extract_html_title_and_author(raw_html: &str) -> (Option<String>, Option<String>) {
    let lower = raw_html.to_ascii_lowercase();
    let title = lower.find("<title").and_then(|start| {
        let open_end = raw_html[start..].find('>')? + start + 1;
        let close = lower[open_end..].find("</title>")? + open_end;
        let txt = strip_html_tags(&raw_html[open_end..close]);
        let trimmed = txt.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    });

    let mut author = None;
    let mut pos = 0;
    while let Some(rel) = lower[pos..].find("<meta") {
        let start = pos + rel;
        let Some(end_rel) = raw_html[start..].find('>') else {
            break;
        };
        let tag_str = &raw_html[start..=start + end_rel];
        let tag_lower = tag_str.to_ascii_lowercase();
        if tag_lower.contains("name=\"author\"") || tag_lower.contains("name='author'") {
            if let Some(c_idx) = tag_lower.find("content=") {
                let after = tag_str[c_idx + "content=".len()..].trim_start();
                if let Some(q) = after.chars().next().filter(|&c| c == '"' || c == '\'') {
                    if let Some(end_q) = after[1..].find(q) {
                        let val = after[1..1 + end_q].trim();
                        if !val.is_empty() {
                            author = Some(val.to_string());
                            break;
                        }
                    }
                }
            }
        }
        pos = start + end_rel + 1;
    }

    (title, author)
}

/// Extracts safe raster `data:image/*;base64,...` URIs before ammonia runs, validates and
/// normalizes them to WebP, and replaces them with placeholders restored after sanitization.
fn extract_safe_data_uri_images(raw_html: &str) -> (String, HashMap<String, String>) {
    let mut out = String::with_capacity(raw_html.len());
    let mut placeholders = HashMap::new();
    let mut cursor = 0;

    while let Some(rel) = raw_html[cursor..].find("data:image/") {
        if placeholders.len() >= MAX_INLINE_IMAGES_PER_DOC {
            break;
        }
        let start = cursor + rel;
        let end = raw_html[start..]
            .find(['"', '\'', ' ', '>', ')'])
            .map(|e| start + e)
            .unwrap_or(raw_html.len());
        let candidate = &raw_html[start..end];

        if let Some((prefix, b64_part)) = candidate.split_once(";base64,") {
            let prefix_lower = prefix.to_ascii_lowercase();
            let allowed_mime = matches!(
                prefix_lower.as_str(),
                "data:image/png"
                    | "data:image/jpeg"
                    | "data:image/jpg"
                    | "data:image/webp"
                    | "data:image/gif"
            );
            if allowed_mime {
                let compact_b64: String =
                    b64_part.chars().filter(|c| !c.is_ascii_whitespace()).collect();
                if let Ok(decoded) = base64::engine::general_purpose::STANDARD.decode(&compact_b64)
                {
                    if let Ok(webp) = normalize_cover_image(&decoded, 1200, 1200) {
                        let token = format!("__rsvp_inline_img_{}__", placeholders.len());
                        placeholders.insert(token.clone(), cover_bytes_to_data_url(&webp));
                        out.push_str(&raw_html[cursor..start]);
                        out.push_str(&token);
                        cursor = end;
                        continue;
                    }
                }
            }
        }

        out.push_str(&raw_html[cursor..end]);
        cursor = end;
    }

    out.push_str(&raw_html[cursor..]);
    (out, placeholders)
}

fn parse_html_document<R: Read>(reader: R, fallback_title: String) -> AppResult<ParsedDocument> {
    let bytes = read_bounded_bytes(reader, MAX_SINGLE_ENTRY_BYTES)?;
    let raw_html = decode_text_bytes(&bytes, true);
    let (meta_title, meta_author) = extract_html_title_and_author(&raw_html);
    let body = extract_body_inner_html(&raw_html);
    let (body_with_placeholders, inline_images) = extract_safe_data_uri_images(&body);

    let title = meta_title
        .or_else(|| extract_first_heading_text(&body, "h1"))
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(fallback_title);
    let author = meta_author
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Unknown Author".to_string());

    let chapters = split_html_by_headings(&body_with_placeholders, &title, &inline_images);

    Ok(ParsedDocument {
        title,
        author,
        language: None,
        cover_webp_bytes: None,
        chapters,
    })
}

// ---------------------------------------------------------------------------
// 4. FictionBook 2 (.fb2 and .fb2.zip)
// ---------------------------------------------------------------------------

fn parse_fb2_zip_document<R: Read + Seek>(
    reader: R,
    fallback_title: String,
) -> AppResult<ParsedDocument> {
    let mut archive = ZipArchive::new(reader)?;
    let entry_map = build_safe_zip_entry_map(&mut archive)?;

    let fb2_entry = entry_map
        .keys()
        .find(|k| k.to_ascii_lowercase().ends_with(".fb2"))
        .cloned()
        .ok_or_else(|| AppError::InvalidEpub("Archive does not contain an .fb2 file".to_string()))?;

    let mut total_read = 0u64;
    let fb2_bytes = read_entry_bounded(
        &mut archive,
        &entry_map,
        &fb2_entry,
        MAX_SINGLE_ENTRY_BYTES,
        &mut total_read,
    )?;

    parse_fb2_bytes(&fb2_bytes, fallback_title)
}

fn parse_fb2_bytes(bytes: &[u8], fallback_title: String) -> AppResult<ParsedDocument> {
    let xml = decode_text_bytes(bytes, true);
    let mut reader = Reader::from_str(&xml);
    reader.config_mut().trim_text(false);

    let mut title: Option<String> = None;
    let mut authors: Vec<String> = Vec::new();
    let mut language: Option<String> = None;
    let mut cover_href: Option<String> = None;
    let mut binaries: HashMap<String, Vec<u8>> = HashMap::new();

    // Active metadata state
    let mut in_title_info = false;
    let mut in_author = false;
    let mut in_coverpage = false;
    let mut author_first = String::new();
    let mut author_middle = String::new();
    let mut author_last = String::new();
    let mut active_meta_tag: Option<String> = None;
    let mut meta_text_buf = String::new();

    // Active binary state
    let mut active_binary_id: Option<String> = None;
    let mut binary_b64_buf = String::new();

    // Body / section rendering state
    let mut in_body = false;
    let mut body_count = 0usize;
    let mut section_depth = 0usize;
    let mut in_title_tag = false;
    let mut current_section_title_buf = String::new();
    let mut capture_top_section_title = false;
    let mut current_chapter_title: Option<String> = None;
    let mut current_chapter_html = String::new();
    let mut raw_chapters: Vec<(String, String)> = Vec::new();

    // Track inline image references as placeholders (`__rsvp_fb2_img_<id>__`)
    let mut referenced_binary_ids: Vec<String> = Vec::new();

    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let tag = String::from_utf8_lossy(local_name(e.name().as_ref())).to_string();
                match tag.as_str() {
                    "title-info" => in_title_info = true,
                    "author" if in_title_info => {
                        in_author = true;
                        author_first.clear();
                        author_middle.clear();
                        author_last.clear();
                    }
                    "coverpage" if in_title_info => in_coverpage = true,
                    "book-title" | "lang" if in_title_info => {
                        active_meta_tag = Some(tag);
                        meta_text_buf.clear();
                    }
                    "first-name" | "middle-name" | "last-name" if in_title_info && in_author => {
                        active_meta_tag = Some(tag);
                        meta_text_buf.clear();
                    }
                    "binary" => {
                        let mut id_val = None;
                        for attr in e.attributes().flatten() {
                            if local_name(attr.key.as_ref()) == b"id" {
                                if let Ok(v) = attr.unescape_value() {
                                    id_val = Some(v.into_owned());
                                }
                            }
                        }
                        active_binary_id = id_val;
                        binary_b64_buf.clear();
                    }
                    "body" => {
                        body_count += 1;
                        // Skip footnotes-only secondary bodies if main body already parsed,
                        // or include them as trailing sections.
                        in_body = true;
                    }
                    "section" if in_body => {
                        section_depth += 1;
                        if section_depth == 1 {
                            if !current_chapter_html.trim().is_empty() {
                                let ch_title = current_chapter_title
                                    .take()
                                    .unwrap_or_else(|| format!("Section {}", raw_chapters.len() + 1));
                                raw_chapters.push((ch_title, std::mem::take(&mut current_chapter_html)));
                            }
                            current_chapter_title = None;
                            current_section_title_buf.clear();
                        }
                    }
                    "title" if in_body => {
                        in_title_tag = true;
                        if section_depth <= 1 && current_chapter_title.is_none() {
                            capture_top_section_title = true;
                            current_section_title_buf.clear();
                        }
                        let heading = if section_depth <= 1 { "h1" } else { "h2" };
                        current_chapter_html.push_str(&format!("<{heading}>"));
                    }
                    "subtitle" if in_body => current_chapter_html.push_str("<h3>"),
                    "p" if in_body => {
                        if !in_title_tag {
                            current_chapter_html.push_str("<p>");
                        }
                    }
                    "emphasis" if in_body => current_chapter_html.push_str("<em>"),
                    "strong" if in_body => current_chapter_html.push_str("<strong>"),
                    "strikethrough" if in_body => current_chapter_html.push_str("<s>"),
                    "sub" if in_body => current_chapter_html.push_str("<sub>"),
                    "sup" if in_body => current_chapter_html.push_str("<sup>"),
                    "code" if in_body => current_chapter_html.push_str("<code>"),
                    "epigraph" | "cite" if in_body => current_chapter_html.push_str("<blockquote>"),
                    "poem" | "stanza" if in_body => current_chapter_html.push_str("<blockquote>"),
                    "v" if in_body => current_chapter_html.push_str("<p>"),
                    "image" => {
                        let href = extract_href_attr(&e);
                        if in_coverpage {
                            if cover_href.is_none() {
                                cover_href = href;
                            }
                        } else if in_body {
                            if let Some(h) = href {
                                let id = h.trim_start_matches('#').to_string();
                                if !id.is_empty() && referenced_binary_ids.len() < MAX_INLINE_IMAGES_PER_DOC {
                                    let token = format!("__rsvp_fb2_img_{id}__");
                                    referenced_binary_ids.push(id);
                                    current_chapter_html.push_str(&format!(
                                        "<figure><img src=\"{}\" alt=\"\"></figure>",
                                        escape_html(&token)
                                    ));
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let tag = String::from_utf8_lossy(local_name(e.name().as_ref())).to_string();
                match tag.as_str() {
                    "empty-line" if in_body => current_chapter_html.push_str("<hr>"),
                    "image" => {
                        let href = extract_href_attr(&e);
                        if in_coverpage {
                            if cover_href.is_none() {
                                cover_href = href;
                            }
                        } else if in_body {
                            if let Some(h) = href {
                                let id = h.trim_start_matches('#').to_string();
                                if !id.is_empty() && referenced_binary_ids.len() < MAX_INLINE_IMAGES_PER_DOC {
                                    let token = format!("__rsvp_fb2_img_{id}__");
                                    referenced_binary_ids.push(id);
                                    current_chapter_html.push_str(&format!(
                                        "<figure><img src=\"{}\" alt=\"\"></figure>",
                                        escape_html(&token)
                                    ));
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) => {
                let decoded = e.unescape().unwrap_or_default();
                if active_binary_id.is_some() {
                    if binary_b64_buf.len() < (MAX_COVER_INPUT_BYTES as usize) * 2 {
                        binary_b64_buf.push_str(&decoded);
                    }
                } else if active_meta_tag.is_some() {
                    meta_text_buf.push_str(&decoded);
                } else if in_body {
                    if capture_top_section_title {
                        current_section_title_buf.push_str(&decoded);
                        current_section_title_buf.push(' ');
                    }
                    current_chapter_html.push_str(&escape_html(&decoded));
                }
            }
            Ok(Event::End(e)) => {
                let tag = String::from_utf8_lossy(local_name(e.name().as_ref())).to_string();
                match tag.as_str() {
                    "title-info" => in_title_info = false,
                    "coverpage" => in_coverpage = false,
                    "author" if in_title_info => {
                        in_author = false;
                        let parts: Vec<&str> = [
                            author_first.trim(),
                            author_middle.trim(),
                            author_last.trim(),
                        ]
                        .into_iter()
                        .filter(|s| !s.is_empty())
                        .collect();
                        if !parts.is_empty() {
                            authors.push(parts.join(" "));
                        }
                    }
                    "book-title" if active_meta_tag.as_deref() == Some("book-title") => {
                        let val = meta_text_buf.trim().to_string();
                        if !val.is_empty() && title.is_none() {
                            title = Some(val);
                        }
                        active_meta_tag = None;
                    }
                    "lang" if active_meta_tag.as_deref() == Some("lang") => {
                        let val = meta_text_buf.trim().to_string();
                        if !val.is_empty() && language.is_none() {
                            language = Some(val);
                        }
                        active_meta_tag = None;
                    }
                    "first-name" if active_meta_tag.as_deref() == Some("first-name") => {
                        author_first = meta_text_buf.trim().to_string();
                        active_meta_tag = None;
                    }
                    "middle-name" if active_meta_tag.as_deref() == Some("middle-name") => {
                        author_middle = meta_text_buf.trim().to_string();
                        active_meta_tag = None;
                    }
                    "last-name" if active_meta_tag.as_deref() == Some("last-name") => {
                        author_last = meta_text_buf.trim().to_string();
                        active_meta_tag = None;
                    }
                    "binary" => {
                        if let Some(id) = active_binary_id.take() {
                            let compact: String = binary_b64_buf
                                .chars()
                                .filter(|c| !c.is_ascii_whitespace())
                                .collect();
                            if let Ok(decoded) =
                                base64::engine::general_purpose::STANDARD.decode(&compact)
                            {
                                binaries.insert(id, decoded);
                            }
                        }
                        binary_b64_buf.clear();
                    }
                    "body" => {
                        in_body = false;
                        if !current_chapter_html.trim().is_empty() {
                            let ch_title = current_chapter_title.take().unwrap_or_else(|| {
                                if body_count > 1 {
                                    "Notes".to_string()
                                } else {
                                    format!("Section {}", raw_chapters.len() + 1)
                                }
                            });
                            raw_chapters.push((ch_title, std::mem::take(&mut current_chapter_html)));
                        }
                        section_depth = 0;
                    }
                    "section" if in_body => {
                        if section_depth == 1 && !current_chapter_html.trim().is_empty() {
                            let ch_title = current_chapter_title
                                .take()
                                .unwrap_or_else(|| format!("Section {}", raw_chapters.len() + 1));
                            raw_chapters.push((ch_title, std::mem::take(&mut current_chapter_html)));
                        }
                        section_depth = section_depth.saturating_sub(1);
                    }
                    "title" if in_body => {
                        let heading = if section_depth <= 1 { "h1" } else { "h2" };
                        current_chapter_html.push_str(&format!("</{heading}>\n"));
                        if capture_top_section_title {
                            let clean = current_section_title_buf
                                .split_whitespace()
                                .collect::<Vec<_>>()
                                .join(" ");
                            if !clean.is_empty() {
                                current_chapter_title = Some(clean.chars().take(120).collect());
                            }
                            capture_top_section_title = false;
                        }
                        in_title_tag = false;
                    }
                    "subtitle" if in_body => current_chapter_html.push_str("</h3>\n"),
                    "p" if in_body => {
                        if in_title_tag {
                            current_chapter_html.push(' ');
                        } else {
                            current_chapter_html.push_str("</p>\n");
                        }
                    }
                    "emphasis" if in_body => current_chapter_html.push_str("</em>"),
                    "strong" if in_body => current_chapter_html.push_str("</strong>"),
                    "strikethrough" if in_body => current_chapter_html.push_str("</s>"),
                    "sub" if in_body => current_chapter_html.push_str("</sub>"),
                    "sup" if in_body => current_chapter_html.push_str("</sup>"),
                    "code" if in_body => current_chapter_html.push_str("</code>"),
                    "epigraph" | "cite" | "poem" | "stanza" if in_body => {
                        current_chapter_html.push_str("</blockquote>\n")
                    }
                    "v" if in_body => current_chapter_html.push_str("</p>\n"),
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => {
                return Err(AppError::InvalidEpub(format!("Invalid FB2 XML: {e}")));
            }
            _ => {}
        }
        buf.clear();
    }

    let cover_webp_bytes = cover_href
        .as_deref()
        .map(|h| h.trim_start_matches('#'))
        .and_then(|id| binaries.get(id))
        .and_then(|raw| normalize_cover_image(raw, 480, 720).ok());

    let mut inline_images = HashMap::new();
    for id in referenced_binary_ids {
        let token = format!("__rsvp_fb2_img_{id}__");
        if inline_images.contains_key(&token) {
            continue;
        }
        if let Some(raw) = binaries.get(&id) {
            if let Ok(webp) = normalize_cover_image(raw, 1200, 1200) {
                inline_images.insert(token, cover_bytes_to_data_url(&webp));
            }
        }
    }

    let doc_title = title.unwrap_or(fallback_title);
    let doc_author = if authors.is_empty() {
        "Unknown Author".to_string()
    } else {
        authors.join(", ")
    };

    let chapters: Vec<RenderedChapter> = raw_chapters
        .into_iter()
        .filter_map(|(ch_title, html)| finalize_chapter_html(ch_title, &html, &inline_images))
        .collect();

    Ok(ParsedDocument {
        title: doc_title,
        author: doc_author,
        language,
        cover_webp_bytes,
        chapters,
    })
}

fn extract_href_attr(e: &quick_xml::events::BytesStart<'_>) -> Option<String> {
    for attr in e.attributes().flatten() {
        if local_name(attr.key.as_ref()) == b"href" {
            if let Ok(v) = attr.unescape_value() {
                return Some(v.into_owned());
            }
        }
    }
    None
}

// ---------------------------------------------------------------------------
// 5. Microsoft Word (.docx)
// ---------------------------------------------------------------------------

fn parse_docx_document<R: Read + Seek>(
    reader: R,
    fallback_title: String,
) -> AppResult<ParsedDocument> {
    let mut archive = ZipArchive::new(reader)?;
    let entry_map = build_safe_zip_entry_map(&mut archive)?;
    let mut total_read = 0u64;

    // Metadata from docProps/core.xml
    let (meta_title, meta_author) = if entry_map.contains_key("docProps/core.xml") {
        let core_bytes = read_entry_bounded(
            &mut archive,
            &entry_map,
            "docProps/core.xml",
            2 * 1024 * 1024,
            &mut total_read,
        )?;
        parse_dublin_core_xml(&core_bytes)
    } else {
        (None, None)
    };

    // Relationships for embedded images: word/_rels/document.xml.rels
    let mut rel_images: HashMap<String, String> = HashMap::new();
    if entry_map.contains_key("word/_rels/document.xml.rels") {
        let rels_bytes = read_entry_bounded(
            &mut archive,
            &entry_map,
            "word/_rels/document.xml.rels",
            2 * 1024 * 1024,
            &mut total_read,
        )?;
        rel_images = parse_docx_image_rels(&rels_bytes);
    }

    let doc_bytes = read_entry_bounded(
        &mut archive,
        &entry_map,
        "word/document.xml",
        MAX_SINGLE_ENTRY_BYTES,
        &mut total_read,
    )?;

    let xml = decode_text_bytes(&doc_bytes, true);
    let mut xml_reader = Reader::from_str(&xml);
    xml_reader.config_mut().trim_text(false);

    let mut blocks: Vec<(Option<u8>, String)> = Vec::new();
    let mut inline_images: HashMap<String, String> = HashMap::new();
    let mut in_paragraph = false;
    let mut para_heading_level: Option<u8> = None;
    let mut para_html = String::new();
    let mut in_run = false;
    let mut run_bold = false;
    let mut run_italic = false;
    let mut in_text = false;
    let mut buf = Vec::new();

    loop {
        match xml_reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let qname = e.name();
                let tag = local_name(qname.as_ref());
                match tag {
                    b"p" => {
                        in_paragraph = true;
                        para_heading_level = None;
                        para_html.clear();
                    }
                    b"r" if in_paragraph => {
                        in_run = true;
                        run_bold = false;
                        run_italic = false;
                    }
                    b"b" if in_run => run_bold = !is_w_val_false(&e),
                    b"i" if in_run => run_italic = !is_w_val_false(&e),
                    b"t" if in_run => in_text = true,
                    b"pStyle" if in_paragraph => {
                        if let Some(level) = docx_heading_level_from_style(&e) {
                            para_heading_level = Some(level);
                        }
                    }
                    b"blip" if in_paragraph => {
                        handle_docx_blip(
                            &e,
                            &rel_images,
                            &mut archive,
                            &entry_map,
                            &mut total_read,
                            &mut inline_images,
                            &mut para_html,
                        );
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let qname = e.name();
                let tag = local_name(qname.as_ref());
                match tag {
                    b"pStyle" if in_paragraph => {
                        if let Some(level) = docx_heading_level_from_style(&e) {
                            para_heading_level = Some(level);
                        }
                    }
                    b"b" if in_run => run_bold = !is_w_val_false(&e),
                    b"i" if in_run => run_italic = !is_w_val_false(&e),
                    b"br" | b"cr" if in_paragraph => para_html.push_str("<br>"),
                    b"tab" if in_paragraph => para_html.push(' '),
                    b"blip" if in_paragraph => {
                        handle_docx_blip(
                            &e,
                            &rel_images,
                            &mut archive,
                            &entry_map,
                            &mut total_read,
                            &mut inline_images,
                            &mut para_html,
                        );
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) if in_text => {
                let txt = e.unescape().unwrap_or_default();
                let escaped = escape_html(&txt);
                match (run_bold, run_italic) {
                    (true, true) => {
                        para_html.push_str("<strong><em>");
                        para_html.push_str(&escaped);
                        para_html.push_str("</em></strong>");
                    }
                    (true, false) => {
                        para_html.push_str("<strong>");
                        para_html.push_str(&escaped);
                        para_html.push_str("</strong>");
                    }
                    (false, true) => {
                        para_html.push_str("<em>");
                        para_html.push_str(&escaped);
                        para_html.push_str("</em>");
                    }
                    (false, false) => para_html.push_str(&escaped),
                }
            }
            Ok(Event::End(e)) => {
                let qname = e.name();
                let tag = local_name(qname.as_ref());
                match tag {
                    b"t" => in_text = false,
                    b"r" => {
                        in_run = false;
                        run_bold = false;
                        run_italic = false;
                    }
                    b"p" => {
                        in_paragraph = false;
                        if !para_html.trim().is_empty() {
                            let wrapped = match para_heading_level {
                                Some(1) => format!("<h1>{}</h1>", para_html.trim()),
                                Some(2) => format!("<h2>{}</h2>", para_html.trim()),
                                Some(_) => format!("<h3>{}</h3>", para_html.trim()),
                                None => format!("<p>{}</p>", para_html.trim()),
                            };
                            blocks.push((para_heading_level, wrapped));
                        }
                        para_html.clear();
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(AppError::InvalidEpub(format!("Invalid DOCX XML: {e}"))),
            _ => {}
        }
        buf.clear();
    }

    let doc_title = meta_title.unwrap_or(fallback_title);
    let doc_author = meta_author.unwrap_or_else(|| "Unknown Author".to_string());
    let chapters = build_chapters_from_blocks(blocks, &doc_title, &inline_images);

    Ok(ParsedDocument {
        title: doc_title,
        author: doc_author,
        language: None,
        cover_webp_bytes: None,
        chapters,
    })
}

fn is_w_val_false(e: &quick_xml::events::BytesStart<'_>) -> bool {
    for attr in e.attributes().flatten() {
        if local_name(attr.key.as_ref()) == b"val" {
            if let Ok(v) = attr.unescape_value() {
                let lower = v.to_ascii_lowercase();
                if lower == "0" || lower == "false" || lower == "off" {
                    return true;
                }
            }
        }
    }
    false
}

fn docx_heading_level_from_style(e: &quick_xml::events::BytesStart<'_>) -> Option<u8> {
    for attr in e.attributes().flatten() {
        if local_name(attr.key.as_ref()) == b"val" {
            if let Ok(v) = attr.unescape_value() {
                let lower = v.to_ascii_lowercase();
                if lower == "title"
                    || lower == "heading1"
                    || lower == "heading 1"
                    || lower == "nadpis1"
                    || lower == "nadpis 1"
                {
                    return Some(1);
                }
                if lower == "subtitle"
                    || lower == "heading2"
                    || lower == "heading 2"
                    || lower == "nadpis2"
                    || lower == "nadpis 2"
                {
                    return Some(2);
                }
                if lower.starts_with("heading") || lower.starts_with("nadpis") {
                    return Some(3);
                }
            }
        }
    }
    None
}

fn parse_docx_image_rels(rels_bytes: &[u8]) -> HashMap<String, String> {
    let xml = decode_text_bytes(rels_bytes, true);
    let mut reader = Reader::from_str(&xml);
    let mut map = HashMap::new();
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) | Ok(Event::Empty(e)) => {
                if local_name(e.name().as_ref()) == b"Relationship" {
                    let mut id = None;
                    let mut target = None;
                    let mut is_image = false;
                    for attr in e.attributes().flatten() {
                        match local_name(attr.key.as_ref()) {
                            b"Id" => id = attr.unescape_value().ok().map(|v| v.into_owned()),
                            b"Target" => {
                                target = attr.unescape_value().ok().map(|v| v.into_owned())
                            }
                            b"Type" => {
                                if let Ok(v) = attr.unescape_value() {
                                    is_image = v.ends_with("/image");
                                }
                            }
                            _ => {}
                        }
                    }
                    if is_image {
                        if let (Some(id), Some(target)) = (id, target) {
                            let clean = target.trim_start_matches('/');
                            let full = if clean.starts_with("word/") {
                                clean.to_string()
                            } else {
                                format!("word/{clean}")
                            };
                            if let Ok(safe) = validate_zip_entry_path(&full) {
                                map.insert(id, safe);
                            }
                        }
                    }
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    map
}

fn handle_docx_blip<R: Read + Seek>(
    e: &quick_xml::events::BytesStart<'_>,
    rel_images: &HashMap<String, String>,
    archive: &mut ZipArchive<R>,
    entry_map: &HashMap<String, usize>,
    total_read: &mut u64,
    inline_images: &mut HashMap<String, String>,
    para_html: &mut String,
) {
    if inline_images.len() >= MAX_INLINE_IMAGES_PER_DOC {
        return;
    }
    let mut embed_id = None;
    for attr in e.attributes().flatten() {
        if local_name(attr.key.as_ref()) == b"embed" {
            embed_id = attr.unescape_value().ok().map(|v| v.into_owned());
        }
    }
    let Some(rid) = embed_id else {
        return;
    };
    let Some(media_path) = rel_images.get(&rid) else {
        return;
    };
    let token = format!("__rsvp_docx_img_{rid}__");
    if !inline_images.contains_key(&token) {
        if let Ok(raw) = read_entry_bounded(
            archive,
            entry_map,
            media_path,
            MAX_COVER_INPUT_BYTES,
            total_read,
        ) {
            if let Ok(webp) = normalize_cover_image(&raw, 1200, 1200) {
                inline_images.insert(token.clone(), cover_bytes_to_data_url(&webp));
            } else {
                return;
            }
        } else {
            return;
        }
    }
    para_html.push_str(&format!("<img src=\"{}\" alt=\"\">", escape_html(&token)));
}

// ---------------------------------------------------------------------------
// 6. LibreOffice OpenDocument Text (.odt)
// ---------------------------------------------------------------------------

fn parse_odt_document<R: Read + Seek>(
    reader: R,
    fallback_title: String,
) -> AppResult<ParsedDocument> {
    let mut archive = ZipArchive::new(reader)?;
    let entry_map = build_safe_zip_entry_map(&mut archive)?;
    let mut total_read = 0u64;

    let (meta_title, meta_author) = if entry_map.contains_key("meta.xml") {
        let meta_bytes = read_entry_bounded(
            &mut archive,
            &entry_map,
            "meta.xml",
            2 * 1024 * 1024,
            &mut total_read,
        )?;
        parse_dublin_core_xml(&meta_bytes)
    } else {
        (None, None)
    };

    let content_bytes = read_entry_bounded(
        &mut archive,
        &entry_map,
        "content.xml",
        MAX_SINGLE_ENTRY_BYTES,
        &mut total_read,
    )?;

    let xml = decode_text_bytes(&content_bytes, true);
    let mut xml_reader = Reader::from_str(&xml);
    xml_reader.config_mut().trim_text(false);

    let mut blocks: Vec<(Option<u8>, String)> = Vec::new();
    let mut inline_images: HashMap<String, String> = HashMap::new();
    let mut in_text_body = false;
    let mut in_block = false;
    let mut block_heading: Option<u8> = None;
    let mut block_html = String::new();
    let mut buf = Vec::new();

    loop {
        match xml_reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let qname = e.name();
                let tag = local_name(qname.as_ref());
                match tag {
                    b"text" => in_text_body = true,
                    b"h" if in_text_body => {
                        in_block = true;
                        let mut level = 1u8;
                        for attr in e.attributes().flatten() {
                            if local_name(attr.key.as_ref()) == b"outline-level" {
                                if let Ok(v) = attr.unescape_value() {
                                    level = v.parse::<u8>().unwrap_or(1).clamp(1, 6);
                                }
                            }
                        }
                        block_heading = Some(level);
                        block_html.clear();
                    }
                    b"p" if in_text_body => {
                        in_block = true;
                        block_heading = None;
                        block_html.clear();
                    }
                    b"image" if in_block => {
                        handle_odt_image(
                            &e,
                            &mut archive,
                            &entry_map,
                            &mut total_read,
                            &mut inline_images,
                            &mut block_html,
                        );
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let qname = e.name();
                let tag = local_name(qname.as_ref());
                match tag {
                    b"line-break" if in_block => block_html.push_str("<br>"),
                    b"tab" if in_block => block_html.push(' '),
                    b"s" if in_block => block_html.push(' '),
                    b"image" if in_block => {
                        handle_odt_image(
                            &e,
                            &mut archive,
                            &entry_map,
                            &mut total_read,
                            &mut inline_images,
                            &mut block_html,
                        );
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) if in_block => {
                let txt = e.unescape().unwrap_or_default();
                block_html.push_str(&escape_html(&txt));
            }
            Ok(Event::End(e)) => {
                let qname = e.name();
                let tag = local_name(qname.as_ref());
                match tag {
                    b"text" => in_text_body = false,
                    b"h" | b"p" if in_block => {
                        in_block = false;
                        if !block_html.trim().is_empty() {
                            let wrapped = match block_heading {
                                Some(1) => format!("<h1>{}</h1>", block_html.trim()),
                                Some(2) => format!("<h2>{}</h2>", block_html.trim()),
                                Some(_) => format!("<h3>{}</h3>", block_html.trim()),
                                None => format!("<p>{}</p>", block_html.trim()),
                            };
                            blocks.push((block_heading, wrapped));
                        }
                        block_html.clear();
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(AppError::InvalidEpub(format!("Invalid ODT XML: {e}"))),
            _ => {}
        }
        buf.clear();
    }

    let doc_title = meta_title.unwrap_or(fallback_title);
    let doc_author = meta_author.unwrap_or_else(|| "Unknown Author".to_string());
    let chapters = build_chapters_from_blocks(blocks, &doc_title, &inline_images);

    Ok(ParsedDocument {
        title: doc_title,
        author: doc_author,
        language: None,
        cover_webp_bytes: None,
        chapters,
    })
}

fn handle_odt_image<R: Read + Seek>(
    e: &quick_xml::events::BytesStart<'_>,
    archive: &mut ZipArchive<R>,
    entry_map: &HashMap<String, usize>,
    total_read: &mut u64,
    inline_images: &mut HashMap<String, String>,
    block_html: &mut String,
) {
    if inline_images.len() >= MAX_INLINE_IMAGES_PER_DOC {
        return;
    }
    let Some(href) = extract_href_attr(e) else {
        return;
    };
    let Ok(safe_path) = validate_zip_entry_path(&href) else {
        return;
    };
    let token = format!("__rsvp_odt_img_{}__", inline_images.len());
    if let Ok(raw) = read_entry_bounded(
        archive,
        entry_map,
        &safe_path,
        MAX_COVER_INPUT_BYTES,
        total_read,
    ) {
        if let Ok(webp) = normalize_cover_image(&raw, 1200, 1200) {
            inline_images.insert(token.clone(), cover_bytes_to_data_url(&webp));
            block_html.push_str(&format!("<img src=\"{}\" alt=\"\">", escape_html(&token)));
        }
    }
}

fn parse_dublin_core_xml(xml_bytes: &[u8]) -> (Option<String>, Option<String>) {
    let xml = decode_text_bytes(xml_bytes, true);
    let mut reader = Reader::from_str(&xml);
    let mut title = None;
    let mut author = None;
    let mut active: Option<&'static str> = None;
    let mut text_buf = String::new();
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                match local_name(e.name().as_ref()) {
                    b"title" => {
                        active = Some("title");
                        text_buf.clear();
                    }
                    b"creator" | b"initial-creator" => {
                        active = Some("author");
                        text_buf.clear();
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) if active.is_some() => {
                text_buf.push_str(&e.unescape().unwrap_or_default());
            }
            Ok(Event::End(_)) if active.is_some() => {
                let val = text_buf.trim().to_string();
                if !val.is_empty() {
                    if active == Some("title") && title.is_none() {
                        title = Some(val);
                    } else if active == Some("author") && author.is_none() {
                        author = Some(val);
                    }
                }
                active = None;
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    (title, author)
}

fn build_chapters_from_blocks(
    blocks: Vec<(Option<u8>, String)>,
    default_title: &str,
    inline_images: &HashMap<String, String>,
) -> Vec<RenderedChapter> {
    let h1_count = blocks.iter().filter(|(lvl, _)| *lvl == Some(1)).count();
    let h2_count = blocks.iter().filter(|(lvl, _)| *lvl == Some(2)).count();
    let split_level = if h1_count >= 2 {
        Some(1u8)
    } else if h2_count >= 2 {
        Some(2u8)
    } else {
        None
    };

    if let Some(target_lvl) = split_level {
        let mut chapters = Vec::new();
        let mut current_title = default_title.to_string();
        let mut current_html = String::new();

        for (lvl, html) in blocks {
            if lvl == Some(target_lvl) {
                if !current_html.is_empty() {
                    if let Some(ch) =
                        finalize_chapter_html(current_title.clone(), &current_html, inline_images)
                    {
                        chapters.push(ch);
                    }
                    current_html.clear();
                }
                let clean_heading = strip_html_tags(&html);
                current_title = if clean_heading.is_empty() {
                    format!("Section {}", chapters.len() + 1)
                } else {
                    clean_heading.chars().take(120).collect()
                };
            }
            current_html.push_str(&html);
            current_html.push('\n');
        }

        if !current_html.is_empty() {
            if let Some(ch) = finalize_chapter_html(current_title, &current_html, inline_images) {
                chapters.push(ch);
            }
        }
        return chapters;
    }

    let plain_blocks: Vec<String> = blocks.into_iter().map(|(_, h)| h).collect();
    chunk_blocks_into_chapters(plain_blocks, default_title, inline_images)
}

// ---------------------------------------------------------------------------
// Unit tests covering all 8 new formats + security invariants
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Write};
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn make_zip_bytes(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut cursor);
            let opts = SimpleFileOptions::default();
            for (name, content) in entries {
                zip.start_file(*name, opts).unwrap();
                zip.write_all(content).unwrap();
            }
            zip.finish().unwrap();
        }
        cursor.into_inner()
    }

    #[test]
    fn detects_all_supported_extensions_and_strips_fb2_zip_title() {
        assert_eq!(DocumentFormat::from_file_name("book.epub"), Some(DocumentFormat::Epub));
        assert_eq!(DocumentFormat::from_file_name("note.TXT"), Some(DocumentFormat::Txt));
        assert_eq!(DocumentFormat::from_file_name("guide.md"), Some(DocumentFormat::Markdown));
        assert_eq!(DocumentFormat::from_file_name("novel.fb2"), Some(DocumentFormat::Fb2));
        assert_eq!(DocumentFormat::from_file_name("novel.fb2.zip"), Some(DocumentFormat::Fb2Zip));
        assert_eq!(DocumentFormat::from_file_name("paper.docx"), Some(DocumentFormat::Docx));
        assert_eq!(DocumentFormat::from_file_name("thesis.odt"), Some(DocumentFormat::Odt));
        assert_eq!(DocumentFormat::from_file_name("article.html"), Some(DocumentFormat::Html));
        assert_eq!(DocumentFormat::from_file_name("page.HTM"), Some(DocumentFormat::Html));
        assert_eq!(DocumentFormat::from_file_name("scan.pdf"), None);
        assert_eq!(fallback_title_from_name("folder/My_Novel.fb2.zip"), "My Novel");
    }

    #[test]
    fn parses_txt_with_czech_windows_1250_and_chapters() {
        let raw_czech = "Kapitola 1: Úvod\n\nPříliš žluťoučký kůň úpěl ďábelské ódy.\n\nKapitola 2: Pokračování\n\nDruhá kapitola textu.";
        let (encoded, _, _) = encoding_rs::WINDOWS_1250.encode(raw_czech);
        let bytes = encoded.into_owned();

        let structure = parse_document_structure_from_reader(
            Cursor::new(&bytes),
            "czech_story.txt",
            "Czech Story".to_string(),
        )
        .unwrap();
        assert_eq!(structure.chapters.len(), 2);
        assert!(structure.chapters[0].title.contains("Úvod"));

        let ch0 = load_document_chapter_from_reader(Cursor::new(&bytes), "czech_story.txt", 0).unwrap();
        assert!(ch0.sanitized_html.contains("žluťoučký"));
        assert!(ch0.word_count >= 8);
    }

    #[test]
    fn parses_markdown_with_frontmatter_toc_and_strips_xss() {
        let md = b"---\ntitle: Rust RSVP Guide\nauthor: Jan Novak\n---\n\n# First Part\n\nHello **world** <script>alert(1)</script>.\n\n# Second Part\n\nMore clean text here.\n";
        let meta = parse_document_metadata_from_reader(Cursor::new(md), "guide.md").unwrap();
        assert_eq!(meta.title, "Rust RSVP Guide");
        assert_eq!(meta.author, "Jan Novak");
        assert_eq!(meta.chapter_word_counts.len(), 2);

        let ch0 = load_document_chapter_from_reader(Cursor::new(md), "guide.md", 0).unwrap();
        assert!(!ch0.sanitized_html.contains("<script"));
        assert!(ch0.sanitized_html.contains("<strong>world</strong>"));
    }

    #[test]
    fn parses_html_and_strips_scripts_while_preserving_text() {
        let html = b"<!doctype html><html><head><title>Web Article</title><meta name=\"author\" content=\"Alice\"></head><body><h1>Intro</h1><p onclick=\"evil()\">Safe paragraph.</p><script>bad()</script><h1>Details</h1><p>Second section content.</p></body></html>";
        let meta = parse_document_metadata_from_reader(Cursor::new(html), "article.html").unwrap();
        assert_eq!(meta.title, "Web Article");
        assert_eq!(meta.author, "Alice");
        assert_eq!(meta.chapter_word_counts.len(), 2);

        let ch0 = load_document_chapter_from_reader(Cursor::new(html), "article.htm", 0).unwrap();
        assert!(!ch0.sanitized_html.contains("script"));
        assert!(!ch0.sanitized_html.contains("onclick"));
        assert!(ch0.sanitized_html.contains("Safe paragraph."));
    }

    #[test]
    fn parses_fb2_and_fb2_zip_with_metadata_sections_and_cover() {
        // Minimal valid 1x1 PNG encoded in base64
        let mut png_bytes = Vec::new();
        let img = image::RgbaImage::from_pixel(2, 2, image::Rgba([200, 62, 43, 255]));
        img.write_to(&mut Cursor::new(&mut png_bytes), image::ImageFormat::Png)
            .unwrap();
        let png_b64 = base64::engine::general_purpose::STANDARD.encode(&png_bytes);

        let fb2 = format!(
            r##"<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <author><first-name>Karel</first-name><last-name>Čapek</last-name></author>
      <book-title>R.U.R.</book-title>
      <coverpage><image l:href="#cover.png"/></coverpage>
      <lang>cs</lang>
    </title-info>
  </description>
  <body>
    <section><title><p>Akt 1</p></title><p>První věta v knize.</p><image l:href="#cover.png"/></section>
    <section><title><p>Akt 2</p></title><p>Druhá kapitola textu.</p></section>
  </body>
  <binary id="cover.png" content-type="image/png">{png_b64}</binary>
</FictionBook>"##
        );

        let meta = parse_document_metadata_from_reader(Cursor::new(fb2.as_bytes()), "rur.fb2").unwrap();
        assert_eq!(meta.title, "R.U.R.");
        assert_eq!(meta.author, "Karel Čapek");
        assert!(meta.cover_webp_bytes.is_some());
        assert_eq!(meta.chapter_word_counts.len(), 2);

        let zip_bytes = make_zip_bytes(&[("rur.fb2", fb2.as_bytes())]);
        let ch0 = load_document_chapter_from_reader(Cursor::new(&zip_bytes), "rur.fb2.zip", 0).unwrap();
        assert_eq!(ch0.title, "Akt 1");
        assert!(ch0.sanitized_html.contains("data:image/webp;base64,"));
    }

    #[test]
    fn parses_docx_and_rejects_zip_slip() {
        let core = br#"<?xml version="1.0" encoding="UTF-8"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>Thesis Draft</dc:title>
  <dc:creator>Petr Svoboda</dc:creator>
</cp:coreProperties>"#;
        let doc = br#"<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Introduction</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Important</w:t></w:r><w:r><w:t> opening text.</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Methods</w:t></w:r></w:p>
    <w:p><w:r><w:t>Detailed methodology paragraph.</w:t></w:r></w:p>
  </w:body>
</w:document>"#;

        let docx_bytes = make_zip_bytes(&[
            ("docProps/core.xml", core),
            ("word/document.xml", doc),
        ]);

        let meta = parse_document_metadata_from_reader(Cursor::new(&docx_bytes), "thesis.docx").unwrap();
        assert_eq!(meta.title, "Thesis Draft");
        assert_eq!(meta.author, "Petr Svoboda");
        assert_eq!(meta.chapter_word_counts.len(), 2);

        let ch0 = load_document_chapter_from_reader(Cursor::new(&docx_bytes), "thesis.docx", 0).unwrap();
        assert_eq!(ch0.title, "Introduction");
        assert!(ch0.sanitized_html.contains("<strong>Important</strong>"));

        // Security: Zip Slip inside docx must be rejected
        let evil_zip = make_zip_bytes(&[("../evil.xml", b"oops")]);
        let err = parse_document_metadata_from_reader(Cursor::new(&evil_zip), "evil.docx").unwrap_err();
        assert!(matches!(err, AppError::SecurityViolation(_)));
    }

    #[test]
    fn parses_odt_with_headings_and_metadata() {
        let meta_xml = br#"<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <office:meta>
    <dc:title>LibreOffice Notes</dc:title>
    <dc:creator>Eva Kralova</dc:creator>
  </office:meta>
</office:document-meta>"#;
        let content_xml = br#"<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
  <office:body>
    <office:text>
      <text:h text:outline-level="1">Chapter One</text:h>
      <text:p>Hello from OpenDocument text.</text:p>
      <text:h text:outline-level="1">Chapter Two</text:h>
      <text:p>Second chapter in ODT.</text:p>
    </office:text>
  </office:body>
</office:document-content>"#;

        let odt_bytes = make_zip_bytes(&[
            ("meta.xml", meta_xml),
            ("content.xml", content_xml),
        ]);

        let meta = parse_document_metadata_from_reader(Cursor::new(&odt_bytes), "notes.odt").unwrap();
        assert_eq!(meta.title, "LibreOffice Notes");
        assert_eq!(meta.author, "Eva Kralova");
        assert_eq!(meta.chapter_word_counts.len(), 2);

        let ch1 = load_document_chapter_from_reader(Cursor::new(&odt_bytes), "notes.odt", 1).unwrap();
        assert_eq!(ch1.title, "Chapter Two");
        assert!(ch1.sanitized_html.contains("Second chapter in ODT."));
    }
}
