import { invoke } from "@tauri-apps/api/core";

export interface HealthCheckResult {
  status: string;
  runtime: "tauri" | "browser-mock";
  appVersion: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function checkBackendHealth(): Promise<HealthCheckResult> {
  if (!isTauriRuntime()) {
    return {
      status: "ok",
      runtime: "browser-mock",
      appVersion: "0.1.0",
    };
  }

  return invoke<HealthCheckResult>("health_check");
}
