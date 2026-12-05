use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::{Deserialize, Serialize};
use walkdir::WalkDir;

use crate::documents::{
    is_supported_path, load_document_chapter, parse_document_metadata, parse_document_structure,
};
use crate::epub::{
    compute_file_sha256, cover_bytes_to_data_url, ChapterSummary, LoadedChapter, TocItem,
};
use crate::error::{AppError, AppResult};
use crate::state::{
    load_library_state, load_local_config, read_cached_epub_cover, read_custom_cover,
    remove_cached_epub_cover, remove_custom_cover, save_cached_epub_cover, save_custom_cover,
    save_library_state, save_local_config, validate_sha256_key, AppSettings, BookMetadataOverride,
    BookStateEntry, BookStatus, LibraryStateFile, ReadingProgress, WordAnchor, STATE_DIR_NAME,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryBookView {
    pub sha256: String,
    pub relative_path: String,
    pub absolute_path: String,
    pub title: String,
    pub author: String,
    pub epub_title: String,
    pub epub_author: String,
    pub has_custom_title: bool,
    pub has_custom_author: bool,
    pub has_custom_cover: bool,
    pub cover_data_url: Option<String>,
    pub status: BookStatus,
    pub percentage: f64,
    pub total_words: u64,
    pub chapter_word_counts: Vec<u64>,
    pub progress: Option<ReadingProgress>,
    pub last_opened_at: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryOverview {
    pub library_directory: Option<String>,
    pub last_opened_book_sha256: Option<String>,
    pub books: Vec<LibraryBookView>,
    pub settings: AppSettings,
    pub skipped_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookStructureView {
    pub sha256: String,
    pub title: String,
    pub author: String,
    pub chapters: Vec<ChapterSummary>,
    pub toc: Vec<TocItem>,
}

/// Resolves the storage root for `.rsvpreader/state.json`:
/// uses the connected library directory if configured, otherwise falls back to `config_dir`.
fn effective_state_root(config_dir: &Path, library_dir: Option<&Path>) -> PathBuf {
    library_dir
        .map(Path::to_path_buf)
        .unwrap_or_else(|| config_dir.to_path_buf())
}

pub fn set_library_directory(config_dir: &Path, dir_path: &Path) -> AppResult<LibraryOverview> {
    if !dir_path.exists() || !dir_path.is_dir() {
        return Err(AppError::NotFound(format!(
            "Directory does not exist: {}",
            dir_path.display()
        )));
    }
    let canonical = fs::canonicalize(dir_path)?;
    let mut cfg = load_local_config(config_dir)?;
    cfg.library_directory = Some(canonical.to_string_lossy().into_owned());
    save_local_config(config_dir, &cfg)?;

    scan_library(config_dir)
}

pub fn scan_library(config_dir: &Path) -> AppResult<LibraryOverview> {
    let cfg = load_local_config(config_dir)?;
    let library_dir = cfg
        .library_directory
        .as_deref()
        .map(PathBuf::from)
        .filter(|p| p.exists() && p.is_dir());

    let state_root = effective_state_root(config_dir, library_dir.as_deref());
    let mut state = load_library_state(&state_root)?;

    let mut discovered: Vec<(PathBuf, String)> = Vec::new();
    let mut seen_paths: HashSet<PathBuf> = HashSet::new();

    if let Some(ref root) = library_dir {
        for entry in WalkDir::new(root)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                if e.depth() == 0 {
                    return true;
                }
                let name = e.file_name().to_string_lossy();
                name != STATE_DIR_NAME && !name.starts_with('.')
            })
            .flatten()
        {
            if entry.file_type().is_file() && is_supported_path(entry.path()) {
                let rel = entry
                    .path()
                    .strip_prefix(root)
                    .unwrap_or(entry.path())
                    .to_string_lossy()
                    .replace('\\', "/");
                if seen_paths.insert(entry.path().to_path_buf()) {
                    discovered.push((entry.path().to_path_buf(), rel));
                }
            }
        }
    }

    // Also include any standalone books added outside the library folder.
    for standalone in &cfg.standalone_books {
        let path = PathBuf::from(standalone);
        if path.exists() && path.is_file() && is_supported_path(&path) && seen_paths.insert(path.clone())
        {
            let name = path
                .file_name()
                .map(|f| f.to_string_lossy().into_owned())
                .unwrap_or_else(|| standalone.clone());
            discovered.push((path, name));
        }
    }

    let mut books = Vec::new();
    let mut skipped_files = Vec::new();
    let mut state_changed = false;
    let mut seen_hashes: HashSet<String> = HashSet::new();

    for (abs_path, rel_path) in discovered {
        let sha256 = match compute_file_sha256(&abs_path) {
            Ok(h) => h,
            Err(err) => {
                skipped_files.push(format!("{rel_path}: {err}"));
                continue;
            }
        };

        if !seen_hashes.insert(sha256.clone()) {
            // Duplicate copy of an already-discovered identical EPUB.
            continue;
        }

        let needs_parse = !state.books.contains_key(&sha256);
        if needs_parse {
            match parse_document_metadata(&abs_path) {
                Ok(parsed) => {
                    if let Some(cover_bytes) = parsed.cover_webp_bytes {
                        let _ = save_cached_epub_cover(&state_root, &sha256, &cover_bytes);
                    }
                    let now = Utc::now().to_rfc3339();
                    state.books.insert(
                        sha256.clone(),
                        BookStateEntry {
                            sha256: sha256.clone(),
                            last_known_relative_path: rel_path.clone(),
                            epub_title: parsed.title,
                            epub_author: parsed.author,
                            status: BookStatus::New,
                            total_words: parsed.total_words,
                            chapter_word_counts: parsed.chapter_word_counts,
                            progress: None,
                            metadata_override: None,
                            last_opened_at: None,
                            updated_at: now,
                        },
                    );
                    state_changed = true;
                }
                Err(err) => {
                    skipped_files.push(format!("{rel_path}: {err}"));
                    continue;
                }
            }
        } else if let Some(existing) = state.books.get_mut(&sha256) {
            if existing.last_known_relative_path != rel_path {
                existing.last_known_relative_path = rel_path.clone();
                existing.updated_at = Utc::now().to_rfc3339();
                state_changed = true;
            }
        }

        if let Some(entry) = state.books.get(&sha256) {
            books.push(build_book_view(
                &state_root,
                entry,
                abs_path.to_string_lossy().into_owned(),
            ));
        }
    }

    if state_changed || (library_dir.is_some() && !crate::state::state_file_for_library(&state_root).exists()) {
        save_library_state(&state_root, &mut state)?;
    }

    sort_books_for_library(&mut books);

    Ok(LibraryOverview {
        library_directory: library_dir.map(|p| p.to_string_lossy().into_owned()),
        last_opened_book_sha256: cfg.last_opened_book_sha256,
        books,
        settings: state.settings,
        skipped_files,
    })
}

pub fn add_epub_file(config_dir: &Path, source_path: &Path) -> AppResult<LibraryOverview> {
    if !source_path.exists() || !source_path.is_file() {
        return Err(AppError::NotFound(format!(
            "Document file not found: {}",
            source_path.display()
        )));
    }
    if !is_supported_path(source_path) {
        return Err(AppError::InvalidEpub(
            "Unsupported file format. Supported formats: .epub, .txt, .md, .fb2, .fb2.zip, .docx, .odt, .html, .htm".to_string(),
        ));
    }

    // Validate the document safely BEFORE copying or registering.
    let _ = parse_document_metadata(source_path)?;

    let mut cfg = load_local_config(config_dir)?;
    if let Some(ref lib_dir_str) = cfg.library_directory {
        let lib_dir = PathBuf::from(lib_dir_str);
        if lib_dir.exists() && lib_dir.is_dir() {
            let file_name = source_path
                .file_name()
                .ok_or_else(|| AppError::InvalidEpub("Invalid file name".to_string()))?;
            let dest = unique_destination_path(&lib_dir, file_name);
            // Skip copy if source is already inside the library directory.
            let src_canon = fs::canonicalize(source_path)?;
            let lib_canon = fs::canonicalize(&lib_dir)?;
            if !src_canon.starts_with(&lib_canon) {
                fs::copy(&src_canon, &dest)?;
            }
            return scan_library(config_dir);
        }
    }

    let canon_str = fs::canonicalize(source_path)?
        .to_string_lossy()
        .into_owned();
    if !cfg.standalone_books.contains(&canon_str) {
        cfg.standalone_books.push(canon_str);
        save_local_config(config_dir, &cfg)?;
    }

    scan_library(config_dir)
}

pub fn update_book_metadata(
    config_dir: &Path,
    sha256: &str,
    title: Option<String>,
    author: Option<String>,
    reset_to_epub: bool,
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let (state_root, mut state) = load_active_state(config_dir)?;

    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    if reset_to_epub {
        if let Some(ref mut ov) = entry.metadata_override {
            ov.title = None;
            ov.author = None;
            if ov.custom_cover_file.is_none() {
                entry.metadata_override = None;
            }
        }
    } else {
        let ov = entry
            .metadata_override
            .get_or_insert_with(BookMetadataOverride::default);
        ov.title = title
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty() && t != &entry.epub_title);
        ov.author = author
            .map(|a| a.trim().to_string())
            .filter(|a| !a.is_empty() && a != &entry.epub_author);
        if ov.title.is_none() && ov.author.is_none() && ov.custom_cover_file.is_none() {
            entry.metadata_override = None;
        }
    }

    entry.updated_at = Utc::now().to_rfc3339();
    save_library_state(&state_root, &mut state)?;
    scan_library(config_dir)
}

pub fn set_book_cover_from_path(
    config_dir: &Path,
    sha256: &str,
    image_path: &Path,
) -> AppResult<LibraryOverview> {
    let bytes = fs::read(image_path)?;
    set_book_cover_from_bytes(config_dir, sha256, &bytes)
}

pub fn set_book_cover_from_bytes(
    config_dir: &Path,
    sha256: &str,
    raw_bytes: &[u8],
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let (state_root, mut state) = load_active_state(config_dir)?;

    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    let cover_file = save_custom_cover(&state_root, sha256, raw_bytes)?;
    let ov = entry
        .metadata_override
        .get_or_insert_with(BookMetadataOverride::default);
    ov.custom_cover_file = Some(cover_file);
    entry.updated_at = Utc::now().to_rfc3339();

    save_library_state(&state_root, &mut state)?;
    scan_library(config_dir)
}

pub fn clear_book_cover(config_dir: &Path, sha256: &str) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let (state_root, mut state) = load_active_state(config_dir)?;

    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    remove_custom_cover(&state_root, sha256)?;
    if let Some(ref mut ov) = entry.metadata_override {
        ov.custom_cover_file = None;
        if ov.title.is_none() && ov.author.is_none() {
            entry.metadata_override = None;
        }
    }
    entry.updated_at = Utc::now().to_rfc3339();

    save_library_state(&state_root, &mut state)?;
    scan_library(config_dir)
}

pub fn set_book_status(
    config_dir: &Path,
    sha256: &str,
    status: BookStatus,
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let (state_root, mut state) = load_active_state(config_dir)?;

    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    let now = Utc::now().to_rfc3339();
    entry.status = status;
    match status {
        BookStatus::New => {
            entry.progress = None;
        }
        BookStatus::Completed => {
            let last_spine = entry.chapter_word_counts.len().saturating_sub(1);
            let last_word = entry
                .chapter_word_counts
                .last()
                .copied()
                .unwrap_or(0)
                .saturating_sub(1) as usize;
            entry.progress = Some(ReadingProgress {
                anchor: WordAnchor {
                    spine_index: last_spine,
                    word_index: last_word,
                    char_offset: 0,
                },
                percentage: 100.0,
                updated_at: now.clone(),
            });
        }
        BookStatus::Reading => {
            if entry.progress.is_none() {
                entry.progress = Some(ReadingProgress {
                    anchor: WordAnchor {
                        spine_index: 0,
                        word_index: 0,
                        char_offset: 0,
                    },
                    percentage: 0.0,
                    updated_at: now.clone(),
                });
            }
        }
    }
    entry.updated_at = now;

    save_library_state(&state_root, &mut state)?;
    scan_library(config_dir)
}

pub fn save_app_settings(config_dir: &Path, settings: AppSettings) -> AppResult<AppSettings> {
    let (state_root, mut state) = load_active_state(config_dir)?;
    state.settings = settings.clone();
    save_library_state(&state_root, &mut state)?;
    Ok(settings)
}

pub fn delete_book(config_dir: &Path, sha256: &str) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let mut cfg = load_local_config(config_dir)?;
    let (state_root, mut state) = load_active_state(config_dir)?;

    if let Ok(book_path) = resolve_book_path(config_dir, sha256) {
        let canon_book = fs::canonicalize(&book_path).unwrap_or_else(|_| book_path.clone());
        let book_str = canon_book.to_string_lossy().into_owned();

        // Remove from standalone list if registered there
        cfg.standalone_books.retain(|p| p != &book_str);

        // Delete the .epub file on disk if it still exists
        if canon_book.exists() && canon_book.is_file() {
            fs::remove_file(&canon_book)?;
        }
    }

    if cfg.last_opened_book_sha256.as_deref() == Some(sha256) {
        cfg.last_opened_book_sha256 = None;
    }
    save_local_config(config_dir, &cfg)?;

    let _ = remove_custom_cover(&state_root, sha256);
    let _ = remove_cached_epub_cover(&state_root, sha256);
    state.books.remove(sha256);
    save_library_state(&state_root, &mut state)?;

    scan_library(config_dir)
}

pub fn get_book_structure(config_dir: &Path, sha256: &str) -> AppResult<BookStructureView> {
    validate_sha256_key(sha256)?;
    let doc_path = resolve_book_path(config_dir, sha256)?;
    let parsed = parse_document_structure(&doc_path)?;

    let (state_root, mut state) = load_active_state(config_dir)?;
    let now = Utc::now().to_rfc3339();
    let (title, author) = if let Some(entry) = state.books.get_mut(sha256) {
        entry.last_opened_at = Some(now.clone());
        entry.updated_at = now;
        let t = entry
            .metadata_override
            .as_ref()
            .and_then(|o| o.title.clone())
            .unwrap_or_else(|| parsed.title.clone());
        let a = entry
            .metadata_override
            .as_ref()
            .and_then(|o| o.author.clone())
            .unwrap_or_else(|| parsed.author.clone());
        (t, a)
    } else {
        (parsed.title.clone(), parsed.author.clone())
    };
    save_library_state(&state_root, &mut state)?;

    let mut cfg = load_local_config(config_dir)?;
    cfg.last_opened_book_sha256 = Some(sha256.to_string());
    save_local_config(config_dir, &cfg)?;

    Ok(BookStructureView {
        sha256: sha256.to_string(),
        title,
        author,
        chapters: parsed.chapters,
        toc: parsed.toc,
    })
}

pub fn get_book_chapter(
    config_dir: &Path,
    sha256: &str,
    spine_index: usize,
) -> AppResult<LoadedChapter> {
    validate_sha256_key(sha256)?;
    let doc_path = resolve_book_path(config_dir, sha256)?;
    load_document_chapter(&doc_path, spine_index)
}

pub fn update_reading_progress(
    config_dir: &Path,
    sha256: &str,
    anchor: WordAnchor,
    reached_end: bool,
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let (state_root, mut state) = load_active_state(config_dir)?;

    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    let percentage = compute_global_percentage(
        &entry.chapter_word_counts,
        entry.total_words,
        &anchor,
        reached_end,
    );
    let now = Utc::now().to_rfc3339();
    let is_completed = reached_end;

    entry.status = if is_completed {
        BookStatus::Completed
    } else {
        BookStatus::Reading
    };
    entry.progress = Some(ReadingProgress {
        anchor,
        percentage: if is_completed {
            100.0
        } else {
            percentage.min(99.0)
        },
        updated_at: now.clone(),
    });
    entry.last_opened_at = Some(now.clone());
    entry.updated_at = now;

    save_library_state(&state_root, &mut state)?;
    scan_library(config_dir)
}

fn compute_global_percentage(
    chapter_word_counts: &[u64],
    total_words: u64,
    anchor: &WordAnchor,
    reached_end: bool,
) -> f64 {
    if reached_end || total_words == 0 {
        return 100.0;
    }
    let words_before: u64 = chapter_word_counts
        .iter()
        .take(anchor.spine_index)
        .copied()
        .sum();
    let current_chapter_cap = chapter_word_counts
        .get(anchor.spine_index)
        .copied()
        .unwrap_or(0);
    let words_in_chapter = (anchor.word_index as u64).min(current_chapter_cap);
    let read_words = words_before.saturating_add(words_in_chapter);
    ((read_words as f64 / total_words as f64) * 100.0).clamp(0.0, 100.0)
}

fn resolve_book_path(config_dir: &Path, sha256: &str) -> AppResult<PathBuf> {
    let overview = scan_library(config_dir)?;
    overview
        .books
        .into_iter()
        .find(|b| b.sha256 == sha256)
        .map(|b| PathBuf::from(b.absolute_path))
        .ok_or_else(|| AppError::NotFound(format!("EPUB file not found for book {sha256}")))
}

fn load_active_state(config_dir: &Path) -> AppResult<(PathBuf, LibraryStateFile)> {
    let cfg = load_local_config(config_dir)?;
    let library_dir = cfg
        .library_directory
        .as_deref()
        .map(PathBuf::from)
        .filter(|p| p.exists() && p.is_dir());
    let state_root = effective_state_root(config_dir, library_dir.as_deref());
    let state = load_library_state(&state_root)?;
    Ok((state_root, state))
}

fn build_book_view(
    state_root: &Path,
    entry: &BookStateEntry,
    absolute_path: String,
) -> LibraryBookView {
    let custom_title = entry
        .metadata_override
        .as_ref()
        .and_then(|o| o.title.clone());
    let custom_author = entry
        .metadata_override
        .as_ref()
        .and_then(|o| o.author.clone());
    let custom_cover_file = entry
        .metadata_override
        .as_ref()
        .and_then(|o| o.custom_cover_file.as_deref());

    let custom_cover_bytes = custom_cover_file
        .and_then(|file| read_custom_cover(state_root, file).ok().flatten());
    let has_custom_cover = custom_cover_bytes.is_some();

    let cover_data_url = custom_cover_bytes
        .or_else(|| read_cached_epub_cover(state_root, &entry.sha256).ok().flatten())
        .map(|bytes| cover_bytes_to_data_url(&bytes));

    let percentage = match entry.status {
        BookStatus::New => 0.0,
        BookStatus::Completed => 100.0,
        BookStatus::Reading => entry
            .progress
            .as_ref()
            .map(|p| p.percentage.clamp(0.0, 100.0))
            .unwrap_or(0.0),
    };

    LibraryBookView {
        sha256: entry.sha256.clone(),
        relative_path: entry.last_known_relative_path.clone(),
        absolute_path,
        title: custom_title.clone().unwrap_or_else(|| entry.epub_title.clone()),
        author: custom_author
            .clone()
            .unwrap_or_else(|| entry.epub_author.clone()),
        epub_title: entry.epub_title.clone(),
        epub_author: entry.epub_author.clone(),
        has_custom_title: custom_title.is_some(),
        has_custom_author: custom_author.is_some(),
        has_custom_cover,
        cover_data_url,
        status: entry.status,
        percentage,
        total_words: entry.total_words,
        chapter_word_counts: entry.chapter_word_counts.clone(),
        progress: entry.progress.clone(),
        last_opened_at: entry.last_opened_at.clone(),
        updated_at: entry.updated_at.clone(),
    }
}

fn sort_books_for_library(books: &mut [LibraryBookView]) {
    books.sort_by(|a, b| {
        let rank = |s: BookStatus| match s {
            BookStatus::Reading => 0,
            BookStatus::New => 1,
            BookStatus::Completed => 2,
        };
        rank(a.status)
            .cmp(&rank(b.status))
            .then_with(|| b.last_opened_at.cmp(&a.last_opened_at))
            .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
    });
}

fn unique_destination_path(dir: &Path, file_name: &std::ffi::OsStr) -> PathBuf {
    let initial = dir.join(file_name);
    if !initial.exists() {
        return initial;
    }
    let raw = file_name.to_string_lossy();
    let lower = raw.to_ascii_lowercase();
    let (stem, ext) = if lower.ends_with(".fb2.zip") {
        (raw[..raw.len().saturating_sub(8)].to_string(), ".fb2.zip".to_string())
    } else if let Some(dot) = raw.rfind('.') {
        (raw[..dot].to_string(), raw[dot..].to_string())
    } else {
        (raw.into_owned(), String::new())
    };
    let stem = if stem.is_empty() { "document".to_string() } else { stem };
    for i in 1..10_000 {
        let candidate = dir.join(format!("{stem}-{i}{ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{stem}-{}{ext}", Utc::now().timestamp()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::ImageFormat;
    use std::io::{Cursor, Write};
    use tempfile::tempdir;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn write_sample_epub(path: &Path, title: &str, author: &str, body: &str) {
        let file = fs::File::create(path).unwrap();
        let mut zip = ZipWriter::new(file);
        let opts = SimpleFileOptions::default();

        zip.start_file("META-INF/container.xml", opts).unwrap();
        zip.write_all(
            br#"<?xml version="1.0"?>
            <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                <rootfiles>
                    <rootfile full-path="content.opf" media-type="application/oebps-package+xml"/>
                </rootfiles>
            </container>"#,
        )
        .unwrap();

        zip.start_file("content.opf", opts).unwrap();
        let opf = format!(
            r#"<?xml version="1.0" encoding="utf-8"?>
            <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
                <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                    <dc:title>{title}</dc:title>
                    <dc:creator>{author}</dc:creator>
                </metadata>
                <manifest>
                    <item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/>
                </manifest>
                <spine><itemref idref="c1"/></spine>
            </package>"#
        );
        zip.write_all(opf.as_bytes()).unwrap();

        zip.start_file("c1.xhtml", opts).unwrap();
        let xhtml = format!("<html><body><p>{body}</p></body></html>");
        zip.write_all(xhtml.as_bytes()).unwrap();

        zip.finish().unwrap();
    }

    #[test]
    fn preserves_metadata_override_cover_and_status_across_file_rename() {
        let config_dir = tempdir().unwrap();
        let lib_dir = tempdir().unwrap();

        let original_path = lib_dir.path().join("book_one.epub");
        write_sample_epub(
            &original_path,
            "Original EPUB Title",
            "Original Author",
            "One two three four five six.",
        );

        // 1. Connect directory and scan
        let overview = set_library_directory(config_dir.path(), lib_dir.path()).unwrap();
        assert_eq!(overview.books.len(), 1);
        let book = &overview.books[0];
        assert_eq!(book.status, BookStatus::New);
        assert_eq!(book.title, "Original EPUB Title");
        assert_eq!(book.total_words, 6);
        let sha = book.sha256.clone();

        // 2. Edit metadata, add custom cover, and mark as completed
        let _ = update_book_metadata(
            config_dir.path(),
            &sha,
            Some("My Custom Title".to_string()),
            Some("My Custom Author".to_string()),
            false,
        )
        .unwrap();

        let img = image::RgbaImage::from_pixel(16, 24, image::Rgba([250, 100, 50, 255]));
        let mut png_bytes = Cursor::new(Vec::new());
        img.write_to(&mut png_bytes, ImageFormat::Png).unwrap();
        let _ = set_book_cover_from_bytes(config_dir.path(), &sha, png_bytes.get_ref()).unwrap();
        let _ = set_book_status(config_dir.path(), &sha, BookStatus::Completed).unwrap();

        // 3. Rename & move EPUB into a subfolder without modifying its contents
        let subfolder = lib_dir.path().join("sci-fi");
        fs::create_dir_all(&subfolder).unwrap();
        let moved_path = subfolder.join("renamed_book.epub");
        fs::rename(&original_path, &moved_path).unwrap();

        // 4. Rescan and verify SHA-256 preserved every override & status
        let after = scan_library(config_dir.path()).unwrap();
        assert_eq!(after.books.len(), 1);
        let moved_book = &after.books[0];
        assert_eq!(moved_book.sha256, sha);
        assert_eq!(moved_book.relative_path, "sci-fi/renamed_book.epub");
        assert_eq!(moved_book.title, "My Custom Title");
        assert_eq!(moved_book.author, "My Custom Author");
        assert!(moved_book.has_custom_title);
        assert!(moved_book.has_custom_cover);
        assert!(moved_book
            .cover_data_url
            .as_deref()
            .unwrap()
            .starts_with("data:image/webp;base64,"));
        assert_eq!(moved_book.status, BookStatus::Completed);
        assert_eq!(moved_book.percentage, 100.0);
    }

    #[test]
    fn updates_reading_progress_and_auto_completes_at_end() {
        let config_dir = tempdir().unwrap();
        let lib_dir = tempdir().unwrap();

        let epub_path = lib_dir.path().join("story.epub");
        write_sample_epub(
            &epub_path,
            "Short Story",
            "Author",
            "One two three four five six seven eight nine ten.",
        );

        let initial = set_library_directory(config_dir.path(), lib_dir.path()).unwrap();
        let sha = initial.books[0].sha256.clone();

        // Mid-chapter progress transitions New -> Reading
        let mid = update_reading_progress(
            config_dir.path(),
            &sha,
            WordAnchor {
                spine_index: 0,
                word_index: 5,
                char_offset: 0,
            },
            false,
        )
        .unwrap();
        assert_eq!(mid.books[0].status, BookStatus::Reading);
        assert!((mid.books[0].percentage - 50.0).abs() < 0.5);

        // Reaching end automatically transitions Reading -> Completed (100%)
        let done = update_reading_progress(
            config_dir.path(),
            &sha,
            WordAnchor {
                spine_index: 0,
                word_index: 9,
                char_offset: 0,
            },
            true,
        )
        .unwrap();
        assert_eq!(done.books[0].status, BookStatus::Completed);
        assert_eq!(done.books[0].percentage, 100.0);
    }

    #[test]
    fn deletes_book_file_state_and_custom_cover() {
        let config_dir = tempdir().unwrap();
        let lib_dir = tempdir().unwrap();

        let epub_path = lib_dir.path().join("to_delete.epub");
        write_sample_epub(&epub_path, "Temp Book", "Author", "Hello world.");

        let initial = set_library_directory(config_dir.path(), lib_dir.path()).unwrap();
        assert_eq!(initial.books.len(), 1);
        let sha = initial.books[0].sha256.clone();

        let img = image::RgbaImage::from_pixel(8, 8, image::Rgba([200, 62, 43, 255]));
        let mut png_bytes = Cursor::new(Vec::new());
        img.write_to(&mut png_bytes, ImageFormat::Png).unwrap();
        let _ = set_book_cover_from_bytes(config_dir.path(), &sha, png_bytes.get_ref()).unwrap();

        let after = delete_book(config_dir.path(), &sha).unwrap();
        assert!(after.books.is_empty());
        assert!(!epub_path.exists());
    }
}
