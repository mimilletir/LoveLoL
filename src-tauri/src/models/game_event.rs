use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameEvent {
    #[serde(rename = "EventID")]
    pub event_id: u32,

    #[serde(rename = "EventName")]
    pub event_name: String,

    #[serde(default, rename = "EventTime")]
    pub event_time: Option<f64>,

    #[serde(default, rename = "KillerName")]
    pub killer_name: Option<String>,

    #[serde(default, rename = "VictimName")]
    pub victim_name: Option<String>,

    #[serde(default, rename = "Assisters")]
    pub assisters: Option<Vec<String>>,

    #[serde(default, rename = "KillStreak")]
    pub kill_streak: Option<u32>,

    #[serde(default, rename = "DragonType")]
    pub dragon_type: Option<String>,

    #[serde(default, rename = "TurretKilled")]
    pub turret_killed: Option<String>,

    #[serde(default, rename = "InhibKilled")]
    pub inhib_killed: Option<String>,

    #[serde(default, rename = "Acer")]
    pub acer: Option<String>,

    #[serde(default, rename = "AcingTeam")]
    pub acing_team: Option<String>,

    #[serde(default, rename = "Result")]
    pub result: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameEventsResponse {
    #[serde(rename = "Events")]
    pub events: Vec<GameEvent>,
}

#[cfg(test)]
mod tests {
    use super::GameEventsResponse;

    #[test]
    fn deserializes_champion_kill_event_with_summoner_names() {
        let response: GameEventsResponse = serde_json::from_str(
            r#"{"Events":[{"Assisters":[],"EventID":2,"EventName":"ChampionKill","EventTime":40.82364273071289,"KillerName":"ppallippalli","VictimName":"ppallippalli"}]}"#,
        )
        .expect("LoL eventdata response should deserialize");

        assert_eq!(response.events.len(), 1);
        assert_eq!(
            response.events[0].killer_name.as_deref(),
            Some("ppallippalli")
        );
        assert_eq!(
            response.events[0].victim_name.as_deref(),
            Some("ppallippalli")
        );
        assert!(response.events[0].event_time.is_some());
    }

    #[test]
    fn deserializes_objective_events_with_team_fields() {
        let response: GameEventsResponse = serde_json::from_str(
            r#"{"Events":[{"EventID":5,"EventName":"TurretKilled","EventTime":512.4,"KillerName":"Minion_T200L2","TurretKilled":"Turret_T1_L_03_A"},{"EventID":6,"EventName":"Ace","EventTime":900.0,"Acer":"Hero","AcingTeam":"ORDER"}]}"#,
        )
        .expect("LoL objective events should deserialize");

        assert_eq!(response.events.len(), 2);
        assert_eq!(
            response.events[0].turret_killed.as_deref(),
            Some("Turret_T1_L_03_A")
        );
        assert_eq!(response.events[1].acing_team.as_deref(), Some("ORDER"));
    }

    #[test]
    fn deserializes_game_end_result() {
        let response: GameEventsResponse = serde_json::from_str(
            r#"{"Events":[{"EventID":1,"EventName":"GameEnd","EventTime":1200.0,"Result":"Win"}]}"#,
        )
        .expect("LoL game end result should deserialize");

        assert_eq!(response.events[0].result.as_deref(), Some("Win"));
    }
}
