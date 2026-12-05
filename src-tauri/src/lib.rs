#[cfg(target_os = "android")]
pub mod android_library;
pub mod documents;
pub mod epub;
pub mod error;
pub mod library;
pub mod state;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthCheckResult {
    pub status: String,
    pub runtime: String,
    pub platform: String,
    pub app_version: String,
}

pub mod commands {
    #[cfg(not(target_os = "android"))]
    use std::path::Path;
    use std::path::PathBuf;

    use tauri::Manager;

    #[cfg(target_os = "android")]
    use crate::android_library;
    use crate::epub::LoadedChapter;
    #[cfg(not(target_os = "android"))]
    use crate::library;
    use crate::library::{BookStructureView, LibraryOverview};
    use crate::state::{AppSettings, BookStatus, WordAnchor};
    use crate::HealthCheckResult;

    fn resolve_config_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
        app.path()
            .app_config_dir()
            .map_err(|e| format!("Unable to resolve app config directory: {e}"))
    }

    #[tauri::command]
    pub fn health_check() -> HealthCheckResult {
        #[cfg(target_os = "android")]
        let platform = "android".to_string();
        #[cfg(not(target_os = "android"))]
        let platform = "desktop".to_string();

        HealthCheckResult {
            status: "ok".to_string(),
            runtime: "tauri".to_string(),
            platform,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        }
    }

    #[tauri::command]
    pub fn get_library_overview(app: tauri::AppHandle) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::scan_library(&app, &cfg_dir).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::scan_library(&cfg_dir).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn set_library_directory(
        app: tauri::AppHandle,
        directory_path: String,
    ) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            let _ = directory_path;
            android_library::scan_library(&app, &cfg_dir).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::set_library_directory(&cfg_dir, Path::new(&directory_path)).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn pick_android_library_directory(
        app: tauri::AppHandle,
    ) -> Result<Option<LibraryOverview>, String> {
        #[cfg(target_os = "android")]
        {
            let cfg_dir = resolve_config_dir(&app)?;
            android_library::pick_and_set_library_directory(&app, &cfg_dir).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = app;
            Err("Android SAF picker is only available on Android".to_string())
        }
    }

    #[tauri::command]
    pub fn pick_android_epub_file(
        app: tauri::AppHandle,
    ) -> Result<Option<LibraryOverview>, String> {
        #[cfg(target_os = "android")]
        {
            let cfg_dir = resolve_config_dir(&app)?;
            android_library::pick_and_add_epub_file(&app, &cfg_dir).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = app;
            Err("Android SAF picker is only available on Android".to_string())
        }
    }

    #[tauri::command]
    pub fn pick_android_book_cover(
        app: tauri::AppHandle,
        sha256: String,
    ) -> Result<Option<LibraryOverview>, String> {
        #[cfg(target_os = "android")]
        {
            let cfg_dir = resolve_config_dir(&app)?;
            android_library::pick_and_set_book_cover(&app, &cfg_dir, &sha256).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = (app, sha256);
            Err("Android SAF picker is only available on Android".to_string())
        }
    }

    #[tauri::command]
    pub fn rescan_library(app: tauri::AppHandle) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::scan_library(&app, &cfg_dir).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::scan_library(&cfg_dir).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn add_epub_file(
        app: tauri::AppHandle,
        file_path: String,
    ) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            let _ = file_path;
            android_library::scan_library(&app, &cfg_dir).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::add_epub_file(&cfg_dir, Path::new(&file_path)).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn update_book_metadata(
        app: tauri::AppHandle,
        sha256: String,
        title: Option<String>,
        author: Option<String>,
        reset_to_epub: bool,
    ) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::update_book_metadata(
                &app,
                &cfg_dir,
                &sha256,
                title,
                author,
                reset_to_epub,
            )
            .map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::update_book_metadata(&cfg_dir, &sha256, title, author, reset_to_epub)
                .map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn set_book_cover_from_path(
        app: tauri::AppHandle,
        sha256: String,
        image_path: String,
    ) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            let _ = (sha256, image_path);
            android_library::scan_library(&app, &cfg_dir).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::set_book_cover_from_path(&cfg_dir, &sha256, Path::new(&image_path))
                .map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn clear_book_cover(
        app: tauri::AppHandle,
        sha256: String,
    ) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::clear_book_cover(&app, &cfg_dir, &sha256).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::clear_book_cover(&cfg_dir, &sha256).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn set_book_status(
        app: tauri::AppHandle,
        sha256: String,
        status: BookStatus,
    ) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::set_book_status(&app, &cfg_dir, &sha256, status).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::set_book_status(&cfg_dir, &sha256, status).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn save_app_settings(
        app: tauri::AppHandle,
        settings: AppSettings,
    ) -> Result<AppSettings, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::save_app_settings(&cfg_dir, settings).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::save_app_settings(&cfg_dir, settings).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn get_book_structure(
        app: tauri::AppHandle,
        sha256: String,
    ) -> Result<BookStructureView, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::get_book_structure(&app, &cfg_dir, &sha256).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::get_book_structure(&cfg_dir, &sha256).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn get_book_chapter(
        app: tauri::AppHandle,
        sha256: String,
        spine_index: usize,
    ) -> Result<LoadedChapter, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::get_book_chapter(&app, &cfg_dir, &sha256, spine_index)
                .map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::get_book_chapter(&cfg_dir, &sha256, spine_index).map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn update_reading_progress(
        app: tauri::AppHandle,
        sha256: String,
        anchor: WordAnchor,
        reached_end: bool,
    ) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::update_reading_progress(&app, &cfg_dir, &sha256, anchor, reached_end)
                .map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::update_reading_progress(&cfg_dir, &sha256, anchor, reached_end)
                .map_err(Into::into)
        }
    }

    #[tauri::command]
    pub fn delete_book(app: tauri::AppHandle, sha256: String) -> Result<LibraryOverview, String> {
        let cfg_dir = resolve_config_dir(&app)?;
        #[cfg(target_os = "android")]
        {
            android_library::delete_book(&app, &cfg_dir, &sha256).map_err(Into::into)
        }
        #[cfg(not(target_os = "android"))]
        {
            library::delete_book(&cfg_dir, &sha256).map_err(Into::into)
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());

    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_android_fs::init());

    #[cfg(target_os = "linux")]
    let builder = builder.setup(|app| {
        use tauri::Manager;
        if let (Some(window), Some(icon)) = (
            app.get_webview_window("main"),
            app.default_window_icon().cloned(),
        ) {
            let _ = window.set_icon(icon);
        }
        Ok(())
    });

    builder
        .invoke_handler(tauri::generate_handler![
            commands::health_check,
            commands::get_library_overview,
            commands::set_library_directory,
            commands::pick_android_library_directory,
            commands::pick_android_epub_file,
            commands::pick_android_book_cover,
            commands::rescan_library,
            commands::add_epub_file,
            commands::update_book_metadata,
            commands::set_book_cover_from_path,
            commands::clear_book_cover,
            commands::set_book_status,
            commands::save_app_settings,
            commands::get_book_structure,
            commands::get_book_chapter,
            commands::update_reading_progress,
            commands::delete_book,
        ])
        .run(tauri::generate_context!())
        .expect("error while running RSVPreader");
}

#[cfg(test)]
mod tests {
    use super::commands::health_check;

    #[test]
    fn health_check_returns_ok_and_version() {
        let result = health_check();
        assert_eq!(result.status, "ok");
        assert_eq!(result.runtime, "tauri");
        assert_eq!(result.app_version, env!("CARGO_PKG_VERSION"));
        assert!(!result.app_version.is_empty());
    }
}
