use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("ZIP archive error: {0}")]
    Zip(#[from] zip::result::ZipError),

    #[error("JSON serialization error: {0}")]
    Json(#[from] serde_json::Error),

    #[error("XML parsing error: {0}")]
    Xml(String),

    #[error("Security violation: {0}")]
    SecurityViolation(String),

    #[error("Invalid EPUB file: {0}")]
    InvalidEpub(String),

    #[error("Invalid image file: {0}")]
    InvalidImage(String),

    #[error("Not found: {0}")]
    NotFound(String),
}

impl From<AppError> for String {
    fn from(err: AppError) -> Self {
        err.to_string()
    }
}

pub type AppResult<T> = Result<T, AppError>;
