//! src-tauri/src/ambience/modes/mod.rs
//! mode registry

pub mod adaptive;
pub mod aurora;
pub mod breathing;
pub mod common;
pub mod flowing;
pub mod generated;
pub mod life;
pub mod rainfall;
pub mod reaction;
pub mod ripples;
pub mod solar;
pub mod solid;
pub mod song;
pub mod spiral;
pub mod starfield;

use super::mode::AmbienceMode;

pub const MODE_IDS: &[&str] = &[
    solid::ID,
    flowing::ID,
    solar::ID,
    aurora::ID,
    breathing::ID,
    starfield::ID,
    ripples::ID,
    rainfall::ID,
    spiral::ID,
    life::ID,
    reaction::ID,
    song::ID,
    adaptive::ID,
    generated::ID,
];

pub fn create(id: &str) -> Option<Box<dyn AmbienceMode>> {
    match id {
        solid::ID => Some(Box::new(solid::SolidLight::default())),
        flowing::ID => Some(Box::new(flowing::FlowingGradient::default())),
        solar::ID => Some(Box::new(solar::SolarSky::default())),
        aurora::ID => Some(Box::new(aurora::Aurora::default())),
        breathing::ID => Some(Box::new(breathing::Breathing::default())),
        starfield::ID => Some(Box::new(starfield::Starfield::default())),
        ripples::ID => Some(Box::new(ripples::Ripples::default())),
        rainfall::ID => Some(Box::new(rainfall::Rainfall::default())),
        spiral::ID => Some(Box::new(spiral::Spiral::default())),
        life::ID => Some(Box::new(life::Life::default())),
        reaction::ID => Some(Box::new(reaction::ReactionDiffusion::default())),
        song::ID => Some(Box::new(song::SongMood::default())),
        adaptive::ID => Some(Box::new(adaptive::Adaptive::default())),
        generated::ID => Some(Box::new(generated::Generated::default())),
        _ => None,
    }
}
