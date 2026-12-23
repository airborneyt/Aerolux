// src-tauri/src/ambience/settings.rs
//! now-defunct hidden-feature unlock state + other settings

pub const SECRET_CODE: &str = "ambience";

pub fn normalise_code(input: &str) -> String {
    input.trim().to_ascii_lowercase()
}

pub fn code_matches(input: &str) -> bool {
    normalise_code(input) == SECRET_CODE
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct AmbienceSettings {
    pub unlocked: bool,
    pub last_mode: Option<String>,
    pub mapping_enabled: bool,
    pub generative_enabled: bool,
    pub spatial_enabled: bool,
    pub learning_enabled: bool,
}

impl AmbienceSettings {
    pub fn try_unlock(&mut self, input: &str) -> bool {
        if code_matches(input) {
            self.unlocked = true;
        }
        self.unlocked
    }
}
