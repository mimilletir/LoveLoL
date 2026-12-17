use serde::{Deserialize, Serialize};

use super::rule::Rule;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub game_id: String,
    pub rules: Vec<Rule>,
    #[serde(default, alias = "intifaceDeviceName")]
    pub buttplug_device_name: Option<String>,
    #[serde(default)]
    pub buttplug_device_names: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::Profile;

    #[test]
    fn loads_profiles_saved_before_device_preferences_existed() {
        let profile: Profile = serde_json::from_str(
            r#"{"id":"profile-1","name":"Default","gameId":"lol","rules":[]}"#,
        )
        .expect("older profile format deserializes");

        assert_eq!(profile.buttplug_device_name, None);
        assert!(profile.buttplug_device_names.is_empty());
    }

    #[test]
    fn loads_device_preference_saved_by_intiface_version() {
        let profile: Profile = serde_json::from_str(
            r#"{"id":"profile-1","name":"Default","gameId":"lol","rules":[],"intifaceDeviceName":"Device"}"#,
        )
        .expect("older device preference deserializes");

        assert_eq!(profile.buttplug_device_name.as_deref(), Some("Device"));

        let serialized = serde_json::to_value(profile).expect("profile serializes");
        assert_eq!(serialized["buttplugDeviceName"], "Device");
    }
}
