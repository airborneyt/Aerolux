//! Persisted Ambience settings.

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct AmbienceSettings {
    pub last_mode: Option<String>,
    pub mapping_enabled: bool,
    pub generative_enabled: bool,
    pub spatial_enabled: bool,
    pub learning_enabled: bool,
}
