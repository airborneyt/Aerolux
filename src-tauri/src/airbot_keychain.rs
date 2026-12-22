// src-tauri/src/airbot_keychain.rs
// stores the external provider's API key in the operating system's keychain.
// the key is read here and attached to outgoing requests. it never goes to the webview again
// and is never written to settings, logs, or error messages.

use keyring::Entry;

const SERVICE: &str = "com.airborneyt.aerolux";
const USER: &str = "airbot-external-api-key";

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, USER).map_err(|_| "The system keychain is unavailable.".to_string())
}

pub fn load_api_key() -> Option<String> {
    entry().ok()?.get_password().ok().filter(|k| !k.is_empty())
}

#[tauri::command]
pub fn set_airbot_api_key(key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        return delete_airbot_api_key();
    }
    entry()?
        .set_password(key)
        .map_err(|_| "Could not save the key to the system keychain.".to_string())
}

#[tauri::command]
pub fn delete_airbot_api_key() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Could not remove the key from the system keychain.".to_string()),
    }
}

#[tauri::command]
pub fn airbot_api_key_status() -> bool {
    load_api_key().is_some()
}
