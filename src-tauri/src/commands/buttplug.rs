use tauri::State;

use crate::services::buttplug::{ButtplugService, ButtplugStatus};

#[tauri::command]
pub async fn connect_buttplug(service: State<'_, ButtplugService>) -> Result<(), String> {
    service.connect().await
}

#[tauri::command]
pub async fn disconnect_buttplug(service: State<'_, ButtplugService>) -> Result<(), String> {
    service.disconnect().await
}

#[tauri::command]
pub async fn start_buttplug_scanning(service: State<'_, ButtplugService>) -> Result<(), String> {
    service.start_scanning().await
}

#[tauri::command]
pub async fn stop_buttplug_scanning(service: State<'_, ButtplugService>) -> Result<(), String> {
    service.stop_scanning().await
}

#[tauri::command]
pub async fn create_buttplug_virtual_device(
    service: State<'_, ButtplugService>,
    name: String,
) -> Result<(), String> {
    service.create_virtual_device(&name).await
}

#[tauri::command]
pub async fn remove_buttplug_virtual_device(
    service: State<'_, ButtplugService>,
    id: String,
) -> Result<(), String> {
    service.remove_virtual_device(&id).await
}

#[tauri::command]
pub async fn set_buttplug_device_events_enabled(
    service: State<'_, ButtplugService>,
    index: u32,
    enabled: bool,
) -> Result<(), String> {
    service.set_device_receives_events(index, enabled).await
}

#[tauri::command]
pub async fn set_buttplug_device_intensity(
    service: State<'_, ButtplugService>,
    index: u32,
    intensity: f64,
) -> Result<(), String> {
    service.set_device_intensity(index, intensity).await
}

#[tauri::command]
pub async fn stop_all_buttplug_outputs(service: State<'_, ButtplugService>) -> Result<(), String> {
    service.stop_all_outputs().await
}

#[tauri::command]
pub async fn enqueue_buttplug_action(
    service: State<'_, ButtplugService>,
    intensity: f64,
    duration_ms: f64,
) -> Result<(), String> {
    service.enqueue_action(intensity, duration_ms).await
}

#[tauri::command]
pub async fn get_buttplug_status(
    service: State<'_, ButtplugService>,
) -> Result<ButtplugStatus, String> {
    Ok(service.status().await)
}
