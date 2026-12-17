use serde::{Deserialize, Serialize};

use super::Profile;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfilesData {
    pub version: u32,
    pub active_profile_id: Option<String>,
    pub profiles: Vec<Profile>,
}

impl Default for ProfilesData {
    fn default() -> Self {
        Self {
            version: 1,
            active_profile_id: None,
            profiles: Vec::new(),
        }
    }
}
