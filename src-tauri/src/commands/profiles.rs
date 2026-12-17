use tauri::AppHandle;

use crate::models::{Profile, ProfilesData};
use crate::services::profile_save;

#[tauri::command]
pub fn get_profiles(app: AppHandle) -> Result<ProfilesData, String> {
    profile_save::load(&app)
}

#[tauri::command]
pub fn create_profile(app: AppHandle, profile: Profile) -> Result<Profile, String> {
    let mut data = profile_save::load(&app)?;

    data.profiles.push(profile.clone());

    data.active_profile_id = Some(profile.id.clone());

    profile_save::save(&app, &data)?;

    Ok(profile)
}

#[tauri::command]
pub fn update_profile(app: AppHandle, profile: Profile) -> Result<Profile, String> {
    let mut data = profile_save::load(&app)?;

    let existing_profile = data
        .profiles
        .iter_mut()
        .find(|p| p.id == profile.id)
        .ok_or_else(|| "Profile not found".to_string())?;

    *existing_profile = profile.clone();

    profile_save::save(&app, &data)?;

    Ok(profile)
}

#[tauri::command]
pub fn delete_profile(app: AppHandle, profile_id: String) -> Result<(), String> {
    let mut data = profile_save::load(&app)?;

    let index = data
        .profiles
        .iter()
        .position(|profile| profile.id == profile_id)
        .ok_or_else(|| "Profile not found".to_string())?;

    data.profiles.remove(index);

    if data.active_profile_id.as_deref() == Some(profile_id.as_str()) {
        data.active_profile_id = data.profiles.first().map(|profile| profile.id.clone());
    }

    profile_save::save(&app, &data)?;

    Ok(())
}

#[tauri::command]
pub fn set_active_profile(app: AppHandle, profile_id: String) -> Result<(), String> {
    let mut data = profile_save::load(&app)?;

    if !data.profiles.iter().any(|profile| profile.id == profile_id) {
        return Err("Profile not found".to_string());
    }

    data.active_profile_id = Some(profile_id);

    profile_save::save(&app, &data)?;

    Ok(())
}
