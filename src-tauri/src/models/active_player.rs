use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivePlayerIdentity {
    #[serde(default)]
    pub riot_id_game_name: String,
    #[serde(default)]
    pub riot_id: Option<String>,
    #[serde(default)]
    pub summoner_name: Option<String>,
    #[serde(default)]
    pub champion_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerInfo {
    #[serde(default)]
    pub summoner_name: String,
    #[serde(default)]
    pub riot_id: Option<String>,
    #[serde(default)]
    pub riot_id_game_name: Option<String>,
    #[serde(default)]
    pub champion_name: Option<String>,
    pub team: String,
}

#[cfg(test)]
mod tests {
    use super::{ActivePlayerIdentity, PlayerInfo};

    #[test]
    fn identity_reads_riot_id_game_name() {
        let player: ActivePlayerIdentity =
            serde_json::from_str(r#"{"riotIdGameName":"ppallippalli"}"#)
                .expect("riotIdGameName is used to identify the player");

        assert_eq!(player.riot_id_game_name, "ppallippalli");
        assert_eq!(player.riot_id, None);
        assert_eq!(player.champion_name, None);
    }

    #[test]
    fn player_info_deserializes_with_optional_fields_missing() {
        let players: Vec<PlayerInfo> = serde_json::from_str(
            r#"[{"summonerName":"Bot1","team":"ORDER"},{"riotIdGameName":"Hero","riotId":"Hero#EUW","summonerName":"Hero","team":"CHAOS"}]"#,
        )
        .expect("LoL playerlist response should deserialize");

        assert_eq!(players.len(), 2);
        assert_eq!(players[0].team, "ORDER");
        assert_eq!(players[0].riot_id_game_name, None);
        assert_eq!(players[1].team, "CHAOS");
        assert_eq!(players[1].riot_id_game_name.as_deref(), Some("Hero"));
    }
}
