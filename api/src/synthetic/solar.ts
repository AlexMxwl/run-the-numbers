/**
 * Solar geometry and irradiance on a tilted plane, using textbook models
 * (Duffie and Beckman, "Solar Engineering of Thermal Processes"): Cooper's
 * declination, an equation-of-time correction, the Haurwitz clear-sky model,
 * the Erbs diffuse fraction and an isotropic sky. Accurate enough for
 * synthetic data; not a substitute for measured irradiance.
 */

const DEG = Math.PI / 180;

/** Solar constant, W/m². */
const SOLAR_CONSTANT = 1367;

/** Below this cosine of the zenith angle (sun under 5° high) beam gain is capped to avoid blow-up. */
const MIN_COS_ZENITH = 0.087;

export interface PlaneOrientation {
  /** Panel tilt from horizontal, degrees (0 = flat, 90 = vertical). */
  readonly tiltDeg: number;
  /** Direction the panel faces, degrees from south (east negative, west positive). */
  readonly azimuthDeg: number;
  /** Ground reflectance, 0 to 1. */
  readonly albedo: number;
}

export interface SunPosition {
  /** Cosine of the solar zenith angle (negative when the sun is below the horizon). */
  readonly cosZenith: number;
  /** Cosine of the angle of incidence on the plane (negative when the sun is behind it). */
  readonly cosIncidence: number;
  /** Extraterrestrial irradiance on a surface normal to the sun, W/m². */
  readonly extraterrestrialNormal: number;
}

/**
 * Sun position for a moment given as day of year (1 to 366) and hours since
 * midnight UTC, at a site and for a plane orientation.
 */
export function sunPosition(
  dayOfYear: number,
  hourUtc: number,
  latitudeDeg: number,
  longitudeDeg: number,
  plane: PlaneOrientation,
): SunPosition {
  const declination = 23.45 * DEG * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  const yearAngle = (2 * Math.PI * (dayOfYear - 81)) / 364;
  const equationOfTimeMin =
    9.87 * Math.sin(2 * yearAngle) - 7.53 * Math.cos(yearAngle) - 1.5 * Math.sin(yearAngle);
  const solarHour = hourUtc + longitudeDeg / 15 + equationOfTimeMin / 60;
  const hourAngle = 15 * DEG * (solarHour - 12);

  const lat = latitudeDeg * DEG;
  const tilt = plane.tiltDeg * DEG;
  const azimuth = plane.azimuthDeg * DEG;
  const sinDec = Math.sin(declination);
  const cosDec = Math.cos(declination);
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const cosHour = Math.cos(hourAngle);

  const cosZenith = sinLat * sinDec + cosLat * cosDec * cosHour;
  const cosIncidence =
    sinDec * sinLat * Math.cos(tilt) -
    sinDec * cosLat * Math.sin(tilt) * Math.cos(azimuth) +
    cosDec * cosLat * Math.cos(tilt) * cosHour +
    cosDec * sinLat * Math.sin(tilt) * Math.cos(azimuth) * cosHour +
    cosDec * Math.sin(tilt) * Math.sin(azimuth) * Math.sin(hourAngle);
  const extraterrestrialNormal =
    SOLAR_CONSTANT * (1 + 0.033 * Math.cos((2 * Math.PI * dayOfYear) / 365));

  return { cosZenith, cosIncidence, extraterrestrialNormal };
}

/** Haurwitz clear-sky global horizontal irradiance, W/m². */
export function clearSkyHorizontal(cosZenith: number): number {
  return cosZenith > 0 ? 1098 * cosZenith * Math.exp(-0.057 / cosZenith) : 0;
}

/**
 * Erbs correlation: the diffuse share of global horizontal irradiance.
 *
 * The clearness index is the fraction of the sunlight arriving at the top of
 * the atmosphere that reaches the ground (0 = none, 1 = all of it). Under
 * heavy cloud almost all light is scattered, so it arrives as diffuse light
 * from the whole sky; under a clear sky most arrives directly from the sun's
 * disc. Erbs et al. (1982) fitted this piecewise curve to measured data.
 */
export function diffuseFraction(clearnessIndex: number): number {
  if (clearnessIndex <= 0.22) return 1 - 0.09 * clearnessIndex;
  if (clearnessIndex <= 0.8)
    return (
      0.9511 -
      0.1604 * clearnessIndex +
      4.388 * clearnessIndex ** 2 -
      16.638 * clearnessIndex ** 3 +
      12.336 * clearnessIndex ** 4
    );
  return 0.165;
}

/**
 * Irradiance on the tilted plane, W/m², from global horizontal irradiance and
 * the sun's position, splitting it into beam and diffuse parts and adding
 * light reflected from the ground. `sun` must be computed for the same
 * `plane`, since it carries the angle of incidence on that plane.
 */
export function planeOfArray(
  globalHorizontal: number,
  sun: SunPosition,
  plane: PlaneOrientation,
): number {
  if (sun.cosZenith <= 0 || globalHorizontal <= 0) return 0;
  const extraterrestrialHorizontal = sun.extraterrestrialNormal * sun.cosZenith;
  const clearnessIndex = Math.min(globalHorizontal / extraterrestrialHorizontal, 1);
  const diffuse = diffuseFraction(clearnessIndex) * globalHorizontal;
  const beam = globalHorizontal - diffuse;
  const beamRatio = Math.max(sun.cosIncidence, 0) / Math.max(sun.cosZenith, MIN_COS_ZENITH);
  const cosTilt = Math.cos(plane.tiltDeg * DEG);
  return (
    beam * beamRatio +
    (diffuse * (1 + cosTilt)) / 2 +
    (globalHorizontal * plane.albedo * (1 - cosTilt)) / 2
  );
}
