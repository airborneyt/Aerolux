//! src-tauri/src/ambience/solar/position.rs
//! solar position from utc and coordinates

use std::f64::consts::PI;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SunPosition {
    pub elevation_deg: f64,
    pub geometric_deg: f64,
    pub azimuth_deg: f64,
    pub declination_deg: f64,
}

fn rad(d: f64) -> f64 {
    d * PI / 180.0
}

fn deg(r: f64) -> f64 {
    r * 180.0 / PI
}

/// atmospheric refraction (in deg) for a geometric elevation
pub fn refraction_deg(elevation_deg: f64) -> f64 {
    if elevation_deg > 85.0 {
        return 0.0;
    }
    let te = rad(elevation_deg).tan();
    let arcsec = if elevation_deg > 5.0 {
        58.1 / te - 0.07 / te.powi(3) + 0.000_086 / te.powi(5)
    } else if elevation_deg > -0.575 {
        1735.0
            + elevation_deg
                * (-518.2
                    + elevation_deg * (103.4 + elevation_deg * (-12.79 + elevation_deg * 0.711)))
    } else {
        -20.772 / te
    };
    arcsec / 3600.0
}

/// solar position for a utc instant (unix seconds) at a location
/// `lon_deg` is east-positive
pub fn sun_position(unix_utc_s: f64, lat_deg: f64, lon_deg: f64) -> SunPosition {
    let jd = unix_utc_s / 86_400.0 + 2_440_587.5;
    let t = (jd - 2_451_545.0) / 36_525.0;

    let l0 = (280.466_46 + t * (36_000.769_83 + t * 0.000_303_2)).rem_euclid(360.0);
    let m_deg = 357.529_11 + t * (35_999.050_29 - 0.000_153_7 * t);
    let m = rad(m_deg);
    let e = 0.016_708_634 - t * (0.000_042_037 + 0.000_000_126_7 * t);

    let c = m.sin() * (1.914_602 - t * (0.004_817 + 0.000_014 * t))
        + (2.0 * m).sin() * (0.019_993 - 0.000_101 * t)
        + (3.0 * m).sin() * 0.000_289;
    let true_long = l0 + c;
    let omega = rad(125.04 - 1934.136 * t);
    let app_long = rad(true_long - 0.005_69 - 0.004_78 * omega.sin());

    let mean_obliq =
        23.0 + (26.0 + (21.448 - t * (46.815 + t * (0.000_59 - t * 0.001_813))) / 60.0) / 60.0;
    let obliq = rad(mean_obliq + 0.002_56 * omega.cos());

    let decl = (obliq.sin() * app_long.sin()).asin();

    let y = (obliq / 2.0).tan().powi(2);
    let l0r = rad(l0);
    let eqtime_min = 4.0
        * deg(y * (2.0 * l0r).sin() - 2.0 * e * m.sin()
            + 4.0 * e * y * m.sin() * (2.0 * l0r).cos()
            - 0.5 * y * y * (4.0 * l0r).sin()
            - 1.25 * e * e * (2.0 * m).sin());

    let utc_min = (unix_utc_s / 60.0).rem_euclid(1440.0);
    let tst = (utc_min + eqtime_min + 4.0 * lon_deg).rem_euclid(1440.0);
    let ha_deg = tst / 4.0 - 180.0;
    let ha = rad(ha_deg);

    let lat = rad(lat_deg);
    let cos_zen = (lat.sin() * decl.sin() + lat.cos() * decl.cos() * ha.cos()).clamp(-1.0, 1.0);
    let geometric = 90.0 - deg(cos_zen.acos());

    let sin_zen = cos_zen.acos().sin().max(1e-9);
    let x = ((lat.sin() * cos_zen - decl.sin()) / (lat.cos().max(1e-9) * sin_zen)).clamp(-1.0, 1.0);
    let az_acos = deg(x.acos());
    let azimuth = if ha_deg > 0.0 {
        az_acos + 180.0
    } else {
        540.0 - az_acos
    };

    SunPosition {
        elevation_deg: geometric + refraction_deg(geometric),
        geometric_deg: geometric,
        azimuth_deg: azimuth.rem_euclid(360.0),
        declination_deg: deg(decl),
    }
}
