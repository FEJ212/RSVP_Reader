use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthCheckResult {
    pub status: String,
    pub runtime: String,
    pub app_version: String,
}

pub mod commands {
    use super::HealthCheckResult;

    #[tauri::command]
    pub fn health_check() -> HealthCheckResult {
        HealthCheckResult {
            status: "ok".to_string(),
            runtime: "tauri".to_string(),
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![commands::health_check])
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
        assert_eq!(result.app_version, "0.1.0");
    }
}
