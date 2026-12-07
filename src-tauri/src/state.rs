use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::{Deserialize, Serialize};

use crate::epub::normalize_cover_image;
use crate::error::{AppError, AppResult};

pub const STATE_DIR_NAME: &str = ".rsvpreader";
pub const STATE_FILE_NAME: &str = "state.json";
pub const COVERS_DIR_NAME: &str = "covers";
pub const STATE_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BookStatus {
    New,
    Reading,
    Completed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordAnchor {
    pub spine_index: usize,
    pub word_index: usize,
    pub char_offset: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadingProgress {
    pub anchor: WordAnchor,
    pub percentage: f64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookMetadataOverride {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_cover_file: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookStateEntry {
    pub sha256: String,
    pub last_known_relative_path: String,
    pub epub_title: String,
    pub epub_author: String,
    pub status: BookStatus,
    pub total_words: u64,
    pub chapter_word_counts: Vec<u64>,
    pub progress: Option<ReadingProgress>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub metadata_override: Option<BookMetadataOverride>,
    pub last_opened_at: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RsvpSettings {
    pub wpm: u32,
    pub font_size_px: u32,
    pub orp_color: String,
    pub show_reticle: bool,
    pub punctuation_pause_factor: f64,
    pub long_word_pause_factor: f64,
    pub ramp_up_enabled: bool,
    pub auto_pause_on_blur: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderSettings {
    pub view_mode: String,
    pub font_size_px: u32,
    pub font_family: String,
    pub line_height: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub language: String,
    pub startup_behavior: String,
    pub rsvp: RsvpSettings,
    pub reader: ReaderSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            language: "en".to_string(),
            startup_behavior: "home".to_string(),
            rsvp: RsvpSettings {
                wpm: 300,
                font_size_px: 48,
                orp_color: "#c83e2b".to_string(),
                show_reticle: true,
                punctuation_pause_factor: 1.8,
                long_word_pause_factor: 1.3,
                ramp_up_enabled: true,
                auto_pause_on_blur: true,
            },
            reader: ReaderSettings {
                view_mode: "scroll".to_string(),
                font_size_px: 18,
                font_family: "system-ui, -apple-system, sans-serif".to_string(),
                line_height: 1.65,
            },
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryStateFile {
    pub schema_version: u32,
    pub updated_at: String,
    #[serde(default)]
    pub settings: AppSettings,
    #[serde(default)]
    pub books: HashMap<String, BookStateEntry>,
}

impl Default for LibraryStateFile {
    fn default() -> Self {
        Self {
            schema_version: STATE_SCHEMA_VERSION,
            updated_at: Utc::now().to_rfc3339(),
            settings: AppSettings::default(),
            books: HashMap::new(),
        }
    }
}

/// Device-local configuration (stored in OS app_config_dir, never inside the synced library folder).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalAppConfig {
    pub library_directory: Option<String>,
    #[serde(default)]
    pub standalone_books: Vec<String>,
    pub last_opened_book_sha256: Option<String>,
}

pub fn state_dir_for_library(library_dir: &Path) -> PathBuf {
    library_dir.join(STATE_DIR_NAME)
}

pub fn state_file_for_library(library_dir: &Path) -> PathBuf {
    state_dir_for_library(library_dir).join(STATE_FILE_NAME)
}

pub fn covers_dir_for_library(library_dir: &Path) -> PathBuf {
    state_dir_for_library(library_dir).join(COVERS_DIR_NAME)
}

pub fn load_library_state(library_dir: &Path) -> AppResult<LibraryStateFile> {
    let path = state_file_for_library(library_dir);
    if !path.exists() {
        return Ok(LibraryStateFile::default());
    }
    let content = fs::read_to_string(&path)?;
    let parsed: LibraryStateFile = serde_json::from_str(&content)?;
    Ok(parsed)
}

/// Atomically writes `state.json` into `<library_dir>/.rsvpreader/state.json`.
pub fn save_library_state(library_dir: &Path, state: &mut LibraryStateFile) -> AppResult<()> {
    let state_dir = state_dir_for_library(library_dir);
    fs::create_dir_all(&state_dir)?;

    state.schema_version = STATE_SCHEMA_VERSION;
    state.updated_at = Utc::now().to_rfc3339();

    let payload = serde_json::to_string_pretty(state)?;
    let target = state_dir.join(STATE_FILE_NAME);
    atomic_write_bytes(&target, payload.as_bytes())
}

pub fn load_local_config(config_dir: &Path) -> AppResult<LocalAppConfig> {
    let path = config_dir.join("config.json");
    if !path.exists() {
        return Ok(LocalAppConfig::default());
    }
    let content = fs::read_to_string(path)?;
    Ok(serde_json::from_str(&content)?)
}

pub fn save_local_config(config_dir: &Path, config: &LocalAppConfig) -> AppResult<()> {
    fs::create_dir_all(config_dir)?;
    let target = config_dir.join("config.json");
    let payload = serde_json::to_string_pretty(config)?;
    atomic_write_bytes(&target, payload.as_bytes())
}

/// Validates a custom cover image, normalizes it to WebP, and stores it at
/// `<library_dir>/.rsvpreader/covers/<sha256>.webp`.
pub fn save_custom_cover(
    library_dir: &Path,
    sha256: &str,
    raw_image_bytes: &[u8],
) -> AppResult<String> {
    validate_sha256_key(sha256)?;
    let webp_bytes = normalize_cover_image(raw_image_bytes, 600, 900)?;

    let covers_dir = covers_dir_for_library(library_dir);
    fs::create_dir_all(&covers_dir)?;

    let file_name = format!("{sha256}.webp");
    let target = covers_dir.join(&file_name);
    atomic_write_bytes(&target, &webp_bytes)?;
    Ok(file_name)
}

pub fn remove_custom_cover(library_dir: &Path, sha256: &str) -> AppResult<()> {
    validate_sha256_key(sha256)?;
    let path = covers_dir_for_library(library_dir).join(format!("{sha256}.webp"));
    if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}

pub fn read_custom_cover(library_dir: &Path, file_name: &str) -> AppResult<Option<Vec<u8>>> {
    if file_name.contains('/') || file_name.contains('\\') || file_name.contains("..") {
        return Err(AppError::SecurityViolation(
            "Invalid custom cover filename".to_string(),
        ));
    }
    let path = covers_dir_for_library(library_dir).join(file_name);
    if !path.exists() {
        return Ok(None);
    }
    Ok(Some(fs::read(path)?))
}

/// Saves a cached extracted EPUB cover (separate from user custom covers).
pub fn save_cached_epub_cover(
    library_dir: &Path,
    sha256: &str,
    webp_bytes: &[u8],
) -> AppResult<()> {
    validate_sha256_key(sha256)?;
    let covers_dir = covers_dir_for_library(library_dir);
    fs::create_dir_all(&covers_dir)?;
    let target = covers_dir.join(format!("{sha256}.epub.webp"));
    atomic_write_bytes(&target, webp_bytes)
}

pub fn read_cached_epub_cover(library_dir: &Path, sha256: &str) -> AppResult<Option<Vec<u8>>> {
    validate_sha256_key(sha256)?;
    let path = covers_dir_for_library(library_dir).join(format!("{sha256}.epub.webp"));
    if !path.exists() {
        return Ok(None);
    }
    Ok(Some(fs::read(path)?))
}

pub fn remove_cached_epub_cover(library_dir: &Path, sha256: &str) -> AppResult<()> {
    validate_sha256_key(sha256)?;
    let path = covers_dir_for_library(library_dir).join(format!("{sha256}.epub.webp"));
    if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}

pub fn validate_sha256_key(sha256: &str) -> AppResult<()> {
    if sha256.len() != 64 || !sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(AppError::SecurityViolation(format!(
            "Invalid SHA-256 book identifier: {sha256}"
        )));
    }
    Ok(())
}

fn atomic_write_bytes(target: &Path, data: &[u8]) -> AppResult<()> {
    let parent = target
        .parent()
        .ok_or_else(|| AppError::Io(std::io::Error::other("Missing parent directory")))?;
    let file_name = target
        .file_name()
        .map(|f| f.to_string_lossy().into_owned())
        .unwrap_or_else(|| "tmp".to_string());
    let temp_path = parent.join(format!(".{file_name}.tmp.{}", std::process::id()));

    {
        let mut tmp = File::create(&temp_path)?;
        tmp.write_all(data)?;
        tmp.sync_all()?;
    }

    fs::rename(&temp_path, target)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::ImageFormat;
    use std::io::Cursor;
    use tempfile::tempdir;

    #[test]
    fn round_trips_library_state_atomically() {
        let dir = tempdir().unwrap();
        let mut state = LibraryStateFile::default();
        let sha = "a".repeat(64);
        state.books.insert(
            sha.clone(),
            BookStateEntry {
                sha256: sha.clone(),
                last_known_relative_path: "book.epub".to_string(),
                epub_title: "Original Title".to_string(),
                epub_author: "Author".to_string(),
                status: BookStatus::Reading,
                total_words: 1000,
                chapter_word_counts: vec![500, 500],
                progress: Some(ReadingProgress {
                    anchor: WordAnchor {
                        spine_index: 0,
                        word_index: 250,
                        char_offset: 0,
                    },
                    percentage: 25.0,
                    updated_at: Utc::now().to_rfc3339(),
                }),
                metadata_override: Some(BookMetadataOverride {
                    title: Some("Custom Title".to_string()),
                    author: None,
                    custom_cover_file: None,
                }),
                last_opened_at: None,
                updated_at: Utc::now().to_rfc3339(),
            },
        );

        save_library_state(dir.path(), &mut state).unwrap();
        let reloaded = load_library_state(dir.path()).unwrap();
        let entry = reloaded.books.get(&sha).unwrap();
        assert_eq!(entry.status, BookStatus::Reading);
        assert_eq!(
            entry.metadata_override.as_ref().unwrap().title.as_deref(),
            Some("Custom Title")
        );
        assert_eq!(reloaded.settings.theme, "system");
        assert_eq!(reloaded.settings.language, "en");
    }

    #[test]
    fn saves_and_reads_custom_cover_and_rejects_bad_sha() {
        let dir = tempdir().unwrap();
        let sha = "0123456789abcdef".repeat(4);

        let img = image::RgbaImage::from_pixel(10, 15, image::Rgba([20, 120, 200, 255]));
        let mut png_bytes = Cursor::new(Vec::new());
        img.write_to(&mut png_bytes, ImageFormat::Png).unwrap();

        let file_name = save_custom_cover(dir.path(), &sha, png_bytes.get_ref()).unwrap();
        assert_eq!(file_name, format!("{sha}.webp"));

        let loaded = read_custom_cover(dir.path(), &file_name).unwrap().unwrap();
        assert_eq!(image::guess_format(&loaded).unwrap(), ImageFormat::WebP);

        assert!(save_custom_cover(dir.path(), "../evil", png_bytes.get_ref()).is_err());
    }
}
