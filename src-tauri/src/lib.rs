pub mod commands;
pub mod models;
pub mod services;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let lol_api_service =
        services::lol_api::LolApiService::new().expect("failed to initialize LoL HTTP client");

    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let buttplug_service = services::buttplug::ButtplugService::new(app_data_dir)?;
            app.manage(buttplug_service);
            Ok(())
        })
        .manage(lol_api_service)
        .invoke_handler(tauri::generate_handler![
            commands::profiles::get_profiles,
            commands::profiles::create_profile,
            commands::profiles::update_profile,
            commands::profiles::delete_profile,
            commands::profiles::set_active_profile,
            commands::lol::get_lol_events,
            commands::lol::get_active_player_identity,
            commands::lol::get_lol_players,
            commands::buttplug::connect_buttplug,
            commands::buttplug::disconnect_buttplug,
            commands::buttplug::start_buttplug_scanning,
            commands::buttplug::stop_buttplug_scanning,
            commands::buttplug::create_buttplug_virtual_device,
            commands::buttplug::remove_buttplug_virtual_device,
            commands::buttplug::set_buttplug_device_events_enabled,
            commands::buttplug::set_buttplug_device_intensity,
            commands::buttplug::stop_all_buttplug_outputs,
            commands::buttplug::enqueue_buttplug_action,
            commands::buttplug::get_buttplug_status,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
