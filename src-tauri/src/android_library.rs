#![cfg(target_os = "android")]

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Seek;
use std::path::Path;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri_plugin_android_fs::{AndroidFsExt, Entry, FsUri};

use crate::documents::{
    is_supported_file_name, load_document_chapter_from_reader,
    parse_document_metadata_from_reader, parse_document_structure_from_reader,
};
use crate::epub::{compute_reader_sha256, cover_bytes_to_data_url, LoadedChapter};
use crate::error::{AppError, AppResult};
use crate::library::{BookStructureView, LibraryBookView, LibraryOverview};
use crate::state::{
    load_library_state, read_cached_epub_cover, read_custom_cover, remove_cached_epub_cover,
    remove_custom_cover, save_cached_epub_cover, save_custom_cover, save_library_state,
    validate_sha256_key, AppSettings, BookMetadataOverride, BookStateEntry, BookStatus,
    ReadingProgress, WordAnchor, STATE_DIR_NAME,
};

const ANDROID_CONFIG_FILE: &str = "android_config.json";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AndroidLocalConfig {
    library_dir_uri: Option<FsUri>,
    library_dir_label: Option<String>,
    #[serde(default)]
    standalone_books: Vec<StandaloneUriEntry>,
    #[serde(default)]
    uri_by_sha256: HashMap<String, FsUri>,
    last_opened_book_sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StandaloneUriEntry {
    name: String,
    uri: FsUri,
}

fn load_android_config(config_dir: &Path) -> AppResult<AndroidLocalConfig> {
    let path = config_dir.join(ANDROID_CONFIG_FILE);
    if !path.exists() {
        return Ok(AndroidLocalConfig::default());
    }
    let raw = fs::read_to_string(path)?;
    Ok(serde_json::from_str(&raw)?)
}

fn save_android_config(config_dir: &Path, cfg: &AndroidLocalConfig) -> AppResult<()> {
    fs::create_dir_all(config_dir)?;
    let path = config_dir.join(ANDROID_CONFIG_FILE);
    let data = serde_json::to_string_pretty(cfg)?;
    fs::write(path, data)?;
    Ok(())
}

pub fn pick_and_set_library_directory(
    app: &tauri::AppHandle,
    config_dir: &Path,
) -> AppResult<Option<LibraryOverview>> {
    let api = app.android_fs();
    let picked = api
        .picker()
        .pick_dir(None, true)
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))?;

    let Some(dir_uri) = picked else {
        return Ok(None);
    };

    // Persist SAF permission so the chosen folder remains accessible across restarts.
    let _ = api.picker().persist_uri_permission(&dir_uri);

    let label = api
        .get_name(&dir_uri)
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Selected library folder".to_string());

    let mut cfg = load_android_config(config_dir)?;
    cfg.library_dir_uri = Some(dir_uri);
    cfg.library_dir_label = Some(label);
    save_android_config(config_dir, &cfg)?;

    scan_library(app, config_dir).map(Some)
}

pub fn pick_and_add_epub_file(
    app: &tauri::AppHandle,
    config_dir: &Path,
) -> AppResult<Option<LibraryOverview>> {
    let api = app.android_fs();
    let picked = api
        .picker()
        .pick_file(
            None,
            &[
                "application/epub+zip",
                "text/plain",
                "text/markdown",
                "text/html",
                "application/x-fictionbook+xml",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/vnd.oasis.opendocument.text",
                "application/zip",
                "*/*",
            ],
            true,
        )
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))?;

    let Some(file_uri) = picked else {
        return Ok(None);
    };

    let _ = api.picker().persist_uri_permission(&file_uri);
    let name = api
        .get_name(&file_uri)
        .unwrap_or_else(|_| "book.epub".to_string());
    if !is_supported_file_name(&name) {
        return Err(AppError::InvalidEpub(
            "Unsupported file format. Supported: .epub, .txt, .md, .fb2, .fb2.zip, .docx, .odt, .html, .htm".to_string(),
        ));
    }

    // Validate document safely before registering
    let file = api
        .open_file_readable(&file_uri)
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))?;
    let _ = parse_document_metadata_from_reader(file, &name)?;

    let mut cfg = load_android_config(config_dir)?;
    if !cfg
        .standalone_books
        .iter()
        .any(|item| item.name == name)
    {
        cfg.standalone_books.push(StandaloneUriEntry {
            name,
            uri: file_uri,
        });
        save_android_config(config_dir, &cfg)?;
    }

    scan_library(app, config_dir).map(Some)
}

pub fn pick_and_set_book_cover(
    app: &tauri::AppHandle,
    config_dir: &Path,
    sha256: &str,
) -> AppResult<Option<LibraryOverview>> {
    validate_sha256_key(sha256)?;
    let api = app.android_fs();
    let picked = api
        .picker()
        .pick_file(None, &["image/*"], true)
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))?;

    let Some(img_uri) = picked else {
        return Ok(None);
    };

    let raw_bytes = api
        .read(&img_uri)
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))?;

    let mut state = load_library_state(config_dir)?;
    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    let cover_file = save_custom_cover(config_dir, sha256, &raw_bytes)?;
    let ov = entry
        .metadata_override
        .get_or_insert_with(BookMetadataOverride::default);
    ov.custom_cover_file = Some(cover_file);
    entry.updated_at = Utc::now().to_rfc3339();

    save_library_state(config_dir, &mut state)?;
    scan_library(app, config_dir).map(Some)
}

pub fn scan_library(app: &tauri::AppHandle, config_dir: &Path) -> AppResult<LibraryOverview> {
    let api = app.android_fs();
    let mut cfg = load_android_config(config_dir)?;
    let mut state = load_library_state(config_dir)?;

    let mut discovered: Vec<(String, FsUri)> = Vec::new();
    let mut skipped_files: Vec<String> = Vec::new();

    if let Some(ref root_uri) = cfg.library_dir_uri {
        collect_epubs_recursive(app, root_uri, "", 0, &mut discovered, &mut skipped_files);
    }

    for standalone in &cfg.standalone_books {
        discovered.push((standalone.name.clone(), standalone.uri.clone()));
    }

    let mut books = Vec::new();
    let mut state_changed = false;
    let mut seen_hashes: HashSet<String> = HashSet::new();
    let mut new_uri_map: HashMap<String, FsUri> = HashMap::new();

    for (rel_path, uri) in discovered {
        let mut file = match api.open_file_readable(&uri) {
            Ok(f) => f,
            Err(err) => {
                skipped_files.push(format!("{rel_path}: {err}"));
                continue;
            }
        };

        let sha256 = match compute_reader_sha256(&mut file) {
            Ok(h) => h,
            Err(err) => {
                skipped_files.push(format!("{rel_path}: {err}"));
                continue;
            }
        };

        if !seen_hashes.insert(sha256.clone()) {
            continue;
        }
        new_uri_map.insert(sha256.clone(), uri.clone());

        if !state.books.contains_key(&sha256) {
            if let Err(err) = file.rewind() {
                skipped_files.push(format!("{rel_path}: {err}"));
                continue;
            }
            match parse_document_metadata_from_reader(file, &rel_path) {
                Ok(parsed) => {
                    if let Some(cover_bytes) = parsed.cover_webp_bytes {
                        let _ = save_cached_epub_cover(config_dir, &sha256, &cover_bytes);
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
            books.push(build_book_view(config_dir, entry));
        }
    }

    cfg.uri_by_sha256 = new_uri_map;
    save_android_config(config_dir, &cfg)?;

    if state_changed {
        save_library_state(config_dir, &mut state)?;
    }

    sort_books(&mut books);

    Ok(LibraryOverview {
        library_directory: cfg.library_dir_label,
        last_opened_book_sha256: cfg.last_opened_book_sha256,
        books,
        settings: state.settings,
        skipped_files,
    })
}

pub fn get_book_structure(
    app: &tauri::AppHandle,
    config_dir: &Path,
    sha256: &str,
) -> AppResult<BookStructureView> {
    validate_sha256_key(sha256)?;
    let mut cfg = load_android_config(config_dir)?;
    let uri = cfg
        .uri_by_sha256
        .get(sha256)
        .cloned()
        .ok_or_else(|| AppError::NotFound(format!("Android URI not found for book {sha256}")))?;

    let file = app
        .android_fs()
        .open_file_readable(&uri)
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))?;

    let mut state = load_library_state(config_dir)?;
    let (file_name, fallback) = state
        .books
        .get(sha256)
        .map(|b| (b.last_known_relative_path.clone(), b.epub_title.clone()))
        .unwrap_or_else(|| {
            let n = app
                .android_fs()
                .get_name(&uri)
                .unwrap_or_else(|_| "book.epub".to_string());
            (n, "Book".to_string())
        });
    let parsed = parse_document_structure_from_reader(file, &file_name, fallback)?;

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

    save_library_state(config_dir, &mut state)?;
    cfg.last_opened_book_sha256 = Some(sha256.to_string());
    save_android_config(config_dir, &cfg)?;

    Ok(BookStructureView {
        sha256: sha256.to_string(),
        title,
        author,
        chapters: parsed.chapters,
        toc: parsed.toc,
    })
}

pub fn get_book_chapter(
    app: &tauri::AppHandle,
    config_dir: &Path,
    sha256: &str,
    spine_index: usize,
) -> AppResult<LoadedChapter> {
    validate_sha256_key(sha256)?;
    let cfg = load_android_config(config_dir)?;
    let uri = cfg
        .uri_by_sha256
        .get(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Android URI not found for book {sha256}")))?;

    let file = app
        .android_fs()
        .open_file_readable(uri)
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))?;

    let file_name = load_library_state(config_dir)
        .ok()
        .and_then(|s| s.books.get(sha256).map(|b| b.last_known_relative_path.clone()))
        .or_else(|| app.android_fs().get_name(uri).ok())
        .unwrap_or_else(|| "book.epub".to_string());

    load_document_chapter_from_reader(file, &file_name, spine_index)
}

pub fn update_book_metadata(
    app: &tauri::AppHandle,
    config_dir: &Path,
    sha256: &str,
    title: Option<String>,
    author: Option<String>,
    reset_to_epub: bool,
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let mut state = load_library_state(config_dir)?;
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
    save_library_state(config_dir, &mut state)?;
    scan_library(app, config_dir)
}

pub fn clear_book_cover(
    app: &tauri::AppHandle,
    config_dir: &Path,
    sha256: &str,
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let mut state = load_library_state(config_dir)?;
    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    remove_custom_cover(config_dir, sha256)?;
    if let Some(ref mut ov) = entry.metadata_override {
        ov.custom_cover_file = None;
        if ov.title.is_none() && ov.author.is_none() {
            entry.metadata_override = None;
        }
    }
    entry.updated_at = Utc::now().to_rfc3339();
    save_library_state(config_dir, &mut state)?;
    scan_library(app, config_dir)
}

pub fn set_book_status(
    app: &tauri::AppHandle,
    config_dir: &Path,
    sha256: &str,
    status: BookStatus,
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let mut state = load_library_state(config_dir)?;
    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    let now = Utc::now().to_rfc3339();
    entry.status = status;
    match status {
        BookStatus::New => entry.progress = None,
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
    save_library_state(config_dir, &mut state)?;
    scan_library(app, config_dir)
}

pub fn update_reading_progress(
    app: &tauri::AppHandle,
    config_dir: &Path,
    sha256: &str,
    anchor: WordAnchor,
    reached_end: bool,
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let mut state = load_library_state(config_dir)?;
    let entry = state
        .books
        .get_mut(sha256)
        .ok_or_else(|| AppError::NotFound(format!("Book not found: {sha256}")))?;

    let words_before: u64 = entry
        .chapter_word_counts
        .iter()
        .take(anchor.spine_index)
        .copied()
        .sum();
    let cap = entry
        .chapter_word_counts
        .get(anchor.spine_index)
        .copied()
        .unwrap_or(0);
    let in_chapter = (anchor.word_index as u64).min(cap);
    let raw_pct = if reached_end || entry.total_words == 0 {
        100.0
    } else {
        ((words_before.saturating_add(in_chapter) as f64 / entry.total_words as f64) * 100.0)
            .clamp(0.0, 99.0)
    };

    let now = Utc::now().to_rfc3339();
    entry.status = if reached_end {
        BookStatus::Completed
    } else {
        BookStatus::Reading
    };
    entry.progress = Some(ReadingProgress {
        anchor,
        percentage: if reached_end { 100.0 } else { raw_pct },
        updated_at: now.clone(),
    });
    entry.last_opened_at = Some(now.clone());
    entry.updated_at = now;

    save_library_state(config_dir, &mut state)?;
    scan_library(app, config_dir)
}

pub fn save_app_settings(config_dir: &Path, settings: AppSettings) -> AppResult<AppSettings> {
    let mut state = load_library_state(config_dir)?;
    state.settings = settings.clone();
    save_library_state(config_dir, &mut state)?;
    Ok(settings)
}

pub fn delete_book(
    app: &tauri::AppHandle,
    config_dir: &Path,
    sha256: &str,
) -> AppResult<LibraryOverview> {
    validate_sha256_key(sha256)?;
    let mut cfg = load_android_config(config_dir)?;
    let mut state = load_library_state(config_dir)?;

    if let Some(uri) = cfg.uri_by_sha256.remove(sha256) {
        let _ = app.android_fs().remove_file(&uri);
        let uri_json = serde_json::to_string(&uri).unwrap_or_default();
        cfg.standalone_books
            .retain(|item| serde_json::to_string(&item.uri).unwrap_or_default() != uri_json);
    }

    if cfg.last_opened_book_sha256.as_deref() == Some(sha256) {
        cfg.last_opened_book_sha256 = None;
    }
    save_android_config(config_dir, &cfg)?;

    let _ = remove_custom_cover(config_dir, sha256);
    let _ = remove_cached_epub_cover(config_dir, sha256);
    state.books.remove(sha256);
    save_library_state(config_dir, &mut state)?;

    scan_library(app, config_dir)
}

fn collect_epubs_recursive(
    app: &tauri::AppHandle,
    dir_uri: &FsUri,
    prefix: &str,
    depth: usize,
    out: &mut Vec<(String, FsUri)>,
    skipped: &mut Vec<String>,
) {
    if depth > 6 {
        return;
    }
    let entries = match app.android_fs().read_dir(dir_uri) {
        Ok(list) => list,
        Err(err) => {
            skipped.push(format!("{prefix}: {err}"));
            return;
        }
    };

    for entry in entries {
        match entry {
            Entry::Dir { uri, name, .. } => {
                if name == STATE_DIR_NAME || name.starts_with('.') {
                    continue;
                }
                let next_prefix = if prefix.is_empty() {
                    name
                } else {
                    format!("{prefix}/{name}")
                };
                collect_epubs_recursive(app, &uri, &next_prefix, depth + 1, out, skipped);
            }
            Entry::File { uri, name, .. } => {
                if is_supported_file_name(&name) {
                    let rel = if prefix.is_empty() {
                        name
                    } else {
                        format!("{prefix}/{name}")
                    };
                    out.push((rel, uri));
                }
            }
        }
    }
}

fn build_book_view(state_root: &Path, entry: &BookStateEntry) -> LibraryBookView {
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

    let custom_cover_bytes =
        custom_cover_file.and_then(|file| read_custom_cover(state_root, file).ok().flatten());
    let has_custom_cover = custom_cover_bytes.is_some();

    let cover_data_url = custom_cover_bytes
        .or_else(|| {
            read_cached_epub_cover(state_root, &entry.sha256)
                .ok()
                .flatten()
        })
        .map(|bytes| cover_bytes_to_data_url(&bytes));

    let percentage = match entry.status {
        BookStatus::New => 0.0,
        BookStatus::Completed => 100.0,
        BookStatus::Reading => entry
            .progress
            .as_ref()
            .map(|p| p.percentage.clamp(0.0, 99.0))
            .unwrap_or(0.0),
    };

    LibraryBookView {
        sha256: entry.sha256.clone(),
        relative_path: entry.last_known_relative_path.clone(),
        absolute_path: entry.last_known_relative_path.clone(),
        title: custom_title
            .clone()
            .unwrap_or_else(|| entry.epub_title.clone()),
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

fn sort_books(books: &mut [LibraryBookView]) {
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
