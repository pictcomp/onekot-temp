/**
 * Run Data Processor
 * Calculates elevation, pace, and other metrics from run data
 */

/**
 * Calculate average elevation from route points
 * @param {Array} route - Array of location points with altitude
 * @returns {number} Average elevation in meters
 */
export function calculateAverageElevation(route) {
    if (!route || route.length === 0) return 0;

    const altitudes = route
        .filter(point => point.altitude !== null && point.altitude !== undefined)
        .map(point => point.altitude);

    if (altitudes.length === 0) return 0;

    return altitudes.reduce((sum, alt) => sum + alt, 0) / altitudes.length;
}

/**
 * Calculate total elevation gain (only positive changes)
 * @param {Array} route - Array of location points with altitude
 * @returns {number} Total elevation gain in meters
 */
export function calculateElevationGain(route) {
    if (!route || route.length < 2) return 0;

    let gain = 0;
    for (let i = 1; i < route.length; i++) {
        const prev = route[i - 1].altitude;
        const curr = route[i].altitude;

        if (prev !== null && curr !== null && curr > prev) {
            gain += curr - prev;
        }
    }

    return gain;
}

/**
 * Calculate total elevation loss (only negative changes)
 * @param {Array} route - Array of location points with altitude
 * @returns {number} Total elevation loss in meters (positive value)
 */
export function calculateElevationLoss(route) {
    if (!route || route.length < 2) return 0;

    let loss = 0;
    for (let i = 1; i < route.length; i++) {
        const prev = route[i - 1].altitude;
        const curr = route[i].altitude;

        if (prev !== null && curr !== null && curr < prev) {
            loss += prev - curr;
        }
    }

    return loss;
}

/**
 * Calculate current pace in minutes per kilometer
 * @param {number} distance - Distance in meters
 * @param {number} duration - Duration in seconds
 * @returns {string} Pace in "MM:SS per km" format
 */
export function calculateCurrentPace(distance, duration) {
    if (!distance || distance === 0) return "N/A";

    // Convert to minutes per km
    const paceSecondsPerKm = (duration / distance) * 1000;
    const minutes = Math.floor(paceSecondsPerKm / 60);
    const seconds = Math.round(paceSecondsPerKm % 60);

    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * Calculate average speed in km/h
 * @param {number} distance - Distance in meters
 * @param {number} duration - Duration in seconds
 * @returns {number} Speed in km/h
 */
export function calculateAverageSpeed(distance, duration) {
    if (!duration || duration === 0) return 0;

    // Convert meters to km and seconds to hours
    return (distance / 1000) / (duration / 3600);
}

/**
 * Get min and max elevation from route
 * @param {Array} route - Array of location points with altitude
 * @returns {Object} { min, max } in meters
 */
export function getElevationRange(route) {
    if (!route || route.length === 0) return { min: 0, max: 0 };

    const altitudes = route
        .filter(point => point.altitude !== null && point.altitude !== undefined)
        .map(point => point.altitude);

    if (altitudes.length === 0) return { min: 0, max: 0 };

    return {
        min: Math.min(...altitudes),
        max: Math.max(...altitudes)
    };
}

/**
 * Build elevation profile as array of {distance, elevation} points
 * @param {Array} route - Array of location points
 * @returns {Array} Elevation profile data
 */
export function buildElevationProfile(route) {
    if (!route || route.length === 0) return [];

    const profile = [];
    let cumulativeDistance = 0;

    for (let i = 0; i < route.length; i++) {
        if (i > 0) {
            cumulativeDistance += calculateDistanceBetweenPoints(
                route[i - 1],
                route[i]
            );
        }

        profile.push({
            distance: cumulativeDistance,
            elevation: route[i].altitude || 0
        });
    }

    return profile;
}

/**
 * Calculate distance between two GPS points using Haversine formula
 * @param {Object} p1 - First point {latitude, longitude}
 * @param {Object} p2 - Second point {latitude, longitude}
 * @returns {number} Distance in meters
 */
export function calculateDistanceBetweenPoints(p1, p2) {
    const R = 6371000; // Earth's radius in meters
    const lat1 = p1.latitude * Math.PI / 180;
    const lat2 = p2.latitude * Math.PI / 180;
    const dLat = (p2.latitude - p1.latitude) * Math.PI / 180;
    const dLng = (p2.longitude - p1.longitude) * Math.PI / 180;

    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1) * Math.cos(lat2) *
        Math.sin(dLng / 2) * Math.sin(dLng / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}

/**
 * Process complete run data and return all computed metrics
 * @param {Object} runData - Run data object from the app
 * @returns {Object} Computed metrics
 */
export function processRunData(runData) {
    const { distance = 0, duration = 0, route = [], averageSpeed: appSpeed } = runData;

    const averageElevation = calculateAverageElevation(route);
    const elevationGain = calculateElevationGain(route);
    const elevationLoss = calculateElevationLoss(route);
    const elevationRange = getElevationRange(route);
    const currentPace = calculateCurrentPace(distance, duration);
    const averageSpeed = appSpeed || calculateAverageSpeed(distance, duration);
    const elevationProfile = buildElevationProfile(route);

    // Format duration as HH:MM:SS
    const hours = Math.floor(duration / 3600);
    const minutes = Math.floor((duration % 3600) / 60);
    const seconds = duration % 60;
    const formattedDuration = hours > 0
        ? `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
        : `${minutes}:${seconds.toString().padStart(2, '0')}`;

    return {
        // Basic metrics
        distanceKm: (distance / 1000).toFixed(2),
        distanceMeters: distance,
        durationFormatted: formattedDuration,
        durationSeconds: duration,

        // Speed and pace
        averageSpeedKmh: averageSpeed.toFixed(2),
        currentPace,

        // Elevation metrics
        averageElevation: averageElevation.toFixed(1),
        elevationGain: elevationGain.toFixed(1),
        elevationLoss: elevationLoss.toFixed(1),
        minElevation: elevationRange.min.toFixed(1),
        maxElevation: elevationRange.max.toFixed(1),

        // Route info
        routePointCount: route.length,
        elevationProfile,

        // Summary text for LLM context
        summary: `Run Stats: ${(distance / 1000).toFixed(2)} km in ${formattedDuration}, ` +
            `Pace: ${currentPace}/km, Speed: ${averageSpeed.toFixed(1)} km/h, ` +
            `Elevation: avg ${averageElevation.toFixed(0)}m, gain +${elevationGain.toFixed(0)}m, loss -${elevationLoss.toFixed(0)}m`
    };
}
