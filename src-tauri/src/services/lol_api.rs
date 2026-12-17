use std::time::Duration;

use reqwest::Client;

use crate::models::active_player::{ActivePlayerIdentity, PlayerInfo};
use crate::models::{GameEvent, GameEventsResponse};

const LOL_EVENTDATA_URL: &str = "https://127.0.0.1:2999/liveclientdata/eventdata";
const LOL_ACTIVEPLAYER_URL: &str = "https://127.0.0.1:2999/liveclientdata/activeplayer";
const LOL_PLAYERLIST_URL: &str = "https://127.0.0.1:2999/liveclientdata/playerlist";

#[derive(Clone)]
pub struct LolApiService {
    client: Client,
}

impl LolApiService {
    pub fn new() -> Result<Self, String> {
        let client = Client::builder()
            .danger_accept_invalid_certs(true)
            .timeout(Duration::from_millis(1500))
            .build()
            .map_err(|error| format!("Impossible de créer le client HTTP LoL : {error}"))?;

        Ok(Self { client })
    }

    pub async fn get_events(&self) -> Result<Vec<GameEvent>, String> {
        let response = self
            .client
            .get(LOL_EVENTDATA_URL)
            .send()
            .await
            .map_err(|error| format!("Impossible de récupérer les événements LoL : {error}"))?;

        if !response.status().is_success() {
            return Err(format!(
                "L’API Live Client Data a renvoyé le statut {}",
                response.status()
            ));
        }

        let data = response
            .json::<GameEventsResponse>()
            .await
            .map_err(|error| format!("Impossible de lire les événements LoL : {error}"))?;

        Ok(data.events)
    }

    pub async fn get_active_player_identity(&self) -> Result<ActivePlayerIdentity, String> {
        let response = self
            .client
            .get(LOL_ACTIVEPLAYER_URL)
            .send()
            .await
            .map_err(|error| format!("Impossible de récupérer le joueur actif : {error}"))?
            .error_for_status()
            .map_err(|error| format!("Erreur HTTP lors de la récupération du joueur : {error}"))?;

        let player = response
            .json::<ActivePlayerIdentity>()
            .await
            .map_err(|error| format!("Impossible de lire l’identité du joueur : {error}"))?;

        let has_riot_name = !player.riot_id_game_name.trim().is_empty();
        let has_summoner_name = player
            .summoner_name
            .as_deref()
            .is_some_and(|name| !name.trim().is_empty());

        if !has_riot_name && !has_summoner_name {
            return Err("L’identifiant du joueur actif est vide.".to_string());
        }

        Ok(player)
    }

    pub async fn get_players(&self) -> Result<Vec<PlayerInfo>, String> {
        let response = self
            .client
            .get(LOL_PLAYERLIST_URL)
            .send()
            .await
            .map_err(|error| format!("Impossible de récupérer la liste des joueurs : {error}"))?
            .error_for_status()
            .map_err(|error| {
                format!("Erreur HTTP lors de la récupération des joueurs : {error}")
            })?;

        response
            .json::<Vec<PlayerInfo>>()
            .await
            .map_err(|error| format!("Impossible de lire la liste des joueurs : {error}"))
    }
}
