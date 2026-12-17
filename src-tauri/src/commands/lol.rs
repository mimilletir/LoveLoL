use tauri::State;

use crate::models::active_player::{ActivePlayerIdentity, PlayerInfo};
use crate::models::GameEvent;
use crate::services::lol_api::LolApiService;

#[tauri::command]
pub async fn get_lol_events(service: State<'_, LolApiService>) -> Result<Vec<GameEvent>, String> {
    service.get_events().await
}

#[tauri::command]
pub async fn get_active_player_identity(
    service: State<'_, LolApiService>,
) -> Result<ActivePlayerIdentity, String> {
    service.get_active_player_identity().await
}

#[tauri::command]
pub async fn get_lol_players(service: State<'_, LolApiService>) -> Result<Vec<PlayerInfo>, String> {
    service.get_players().await
}
