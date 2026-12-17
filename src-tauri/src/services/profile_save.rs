use std::fs;
use std::path::PathBuf;

use tauri::AppHandle;
use tauri::Manager;

use crate::models::ProfilesData;

const FILE_NAME: &str = "profiles.json";

fn get_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;

    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;

    Ok(directory.join(FILE_NAME))
}

pub fn load(app: &AppHandle) -> Result<ProfilesData, String> {
    let path = get_file_path(app)?;

    if !path.exists() {
        let data = ProfilesData::default();
        save(app, &data)?;
        return Ok(data);
    }

    let content = fs::read_to_string(&path).map_err(|error| error.to_string())?;

    serde_json::from_str(&content).map_err(|error| error.to_string())
}

pub fn save(app: &AppHandle, data: &ProfilesData) -> Result<(), String> {
    let path = get_file_path(app)?;

    let content = serde_json::to_string_pretty(data).map_err(|error| error.to_string())?;

    fs::write(&path, content).map_err(|error| error.to_string())?;

    Ok(())
}
