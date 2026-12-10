/**
 * Official Singapore Urban Redevelopment Authority (URA) Planning Regions
 * and Planning Areas used as Singapore's dynamic administrative hierarchy:
 * Country (Singapore) -> Region -> Planning Area
 */

export interface SingaporePlanningArea {
  name: string;
  regionCode: string;
  regionName: string;
  latitude: number;
  longitude: number;
}

export interface SingaporeRegion {
  isoCode: string;
  name: string;
  latitude: number;
  longitude: number;
}

export const SINGAPORE_REGIONS: SingaporeRegion[] = [
  { isoCode: 'CR', name: 'Central Region', latitude: 1.3048, longitude: 103.8318 },
  { isoCode: 'ER', name: 'East Region', latitude: 1.3496, longitude: 103.9568 },
  { isoCode: 'NR', name: 'North Region', latitude: 1.4382, longitude: 103.7890 },
  { isoCode: 'NER', name: 'North-East Region', latitude: 1.3721, longitude: 103.8938 },
  { isoCode: 'WR', name: 'West Region', latitude: 1.3404, longitude: 103.7090 },
];

export const SINGAPORE_PLANNING_AREAS: SingaporePlanningArea[] = [
  // Central Region
  { name: 'Bishan', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3526, longitude: 103.8352 },
  { name: 'Bukit Merah', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2819, longitude: 103.8239 },
  { name: 'Bukit Timah', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3294, longitude: 103.8021 },
  { name: 'Downtown Core', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2867, longitude: 103.8545 },
  { name: 'Geylang', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3201, longitude: 103.8918 },
  { name: 'Kallang', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3100, longitude: 103.8651 },
  { name: 'Marina East', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2917, longitude: 103.8719 },
  { name: 'Marina South', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2759, longitude: 103.8639 },
  { name: 'Marine Parade', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3020, longitude: 103.9072 },
  { name: 'Museum', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2966, longitude: 103.8485 },
  { name: 'Newton', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3138, longitude: 103.8380 },
  { name: 'Novena', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3204, longitude: 103.8438 },
  { name: 'Orchard', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3048, longitude: 103.8318 },
  { name: 'Outram', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2847, longitude: 103.8400 },
  { name: 'Queenstown', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2942, longitude: 103.7861 },
  { name: 'River Valley', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2959, longitude: 103.8364 },
  { name: 'Rochor', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3039, longitude: 103.8528 },
  { name: 'Singapore River', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2892, longitude: 103.8442 },
  { name: 'Southern Islands', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2494, longitude: 103.8303 },
  { name: 'Straits View', regionCode: 'CR', regionName: 'Central Region', latitude: 1.2750, longitude: 103.8542 },
  { name: 'Tanglin', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3095, longitude: 103.8168 },
  { name: 'Toa Payoh', regionCode: 'CR', regionName: 'Central Region', latitude: 1.3343, longitude: 103.8563 },
  // East Region
  { name: 'Bedok', regionCode: 'ER', regionName: 'East Region', latitude: 1.3236, longitude: 103.9273 },
  { name: 'Changi', regionCode: 'ER', regionName: 'East Region', latitude: 1.3644, longitude: 103.9915 },
  { name: 'Changi Bay', regionCode: 'ER', regionName: 'East Region', latitude: 1.3247, longitude: 104.0175 },
  { name: 'Pasir Ris', regionCode: 'ER', regionName: 'East Region', latitude: 1.3721, longitude: 103.9474 },
  { name: 'Paya Lebar', regionCode: 'ER', regionName: 'East Region', latitude: 1.3181, longitude: 103.8926 },
  { name: 'Tampines', regionCode: 'ER', regionName: 'East Region', latitude: 1.3496, longitude: 103.9568 },
  // North Region
  { name: 'Central Water Catchment', regionCode: 'NR', regionName: 'North Region', latitude: 1.3790, longitude: 103.7972 },
  { name: 'Lim Chu Kang', regionCode: 'NR', regionName: 'North Region', latitude: 1.4342, longitude: 103.7150 },
  { name: 'Mandai', regionCode: 'NR', regionName: 'North Region', latitude: 1.4043, longitude: 103.7930 },
  { name: 'Sembawang', regionCode: 'NR', regionName: 'North Region', latitude: 1.4491, longitude: 103.8185 },
  { name: 'Simpang', regionCode: 'NR', regionName: 'North Region', latitude: 1.4450, longitude: 103.8450 },
  { name: 'Sungei Kadut', regionCode: 'NR', regionName: 'North Region', latitude: 1.4133, longitude: 103.7536 },
  { name: 'Woodlands', regionCode: 'NR', regionName: 'North Region', latitude: 1.4382, longitude: 103.7890 },
  { name: 'Yishun', regionCode: 'NR', regionName: 'North Region', latitude: 1.4304, longitude: 103.8354 },
  // North-East Region
  { name: 'Ang Mo Kio', regionCode: 'NER', regionName: 'North-East Region', latitude: 1.3691, longitude: 103.8454 },
  { name: 'Hougang', regionCode: 'NER', regionName: 'North-East Region', latitude: 1.3612, longitude: 103.8863 },
  { name: 'North-Eastern Islands', regionCode: 'NER', regionName: 'North-East Region', latitude: 1.4070, longitude: 104.0540 },
  { name: 'Punggol', regionCode: 'NER', regionName: 'North-East Region', latitude: 1.4043, longitude: 103.9021 },
  { name: 'Sengkang', regionCode: 'NER', regionName: 'North-East Region', latitude: 1.3868, longitude: 103.8914 },
  { name: 'Serangoon', regionCode: 'NER', regionName: 'North-East Region', latitude: 1.3554, longitude: 103.8679 },
  // West Region
  { name: 'Boon Lay', regionCode: 'WR', regionName: 'West Region', latitude: 1.3386, longitude: 103.7061 },
  { name: 'Bukit Batok', regionCode: 'WR', regionName: 'West Region', latitude: 1.3590, longitude: 103.7637 },
  { name: 'Bukit Panjang', regionCode: 'WR', regionName: 'West Region', latitude: 1.3774, longitude: 103.7719 },
  { name: 'Choa Chu Kang', regionCode: 'WR', regionName: 'West Region', latitude: 1.3840, longitude: 103.7470 },
  { name: 'Clementi', regionCode: 'WR', regionName: 'West Region', latitude: 1.3162, longitude: 103.7649 },
  { name: 'Jurong East', regionCode: 'WR', regionName: 'West Region', latitude: 1.3329, longitude: 103.7436 },
  { name: 'Jurong West', regionCode: 'WR', regionName: 'West Region', latitude: 1.3404, longitude: 103.7090 },
  { name: 'Pioneer', regionCode: 'WR', regionName: 'West Region', latitude: 1.3150, longitude: 103.6700 },
  { name: 'Tengah', regionCode: 'WR', regionName: 'West Region', latitude: 1.3650, longitude: 103.7290 },
  { name: 'Tuas', regionCode: 'WR', regionName: 'West Region', latitude: 1.3188, longitude: 103.6492 },
  { name: 'Western Islands', regionCode: 'WR', regionName: 'West Region', latitude: 1.2600, longitude: 103.7000 },
  { name: 'Western Water Catchment', regionCode: 'WR', regionName: 'West Region', latitude: 1.3795, longitude: 103.6940 },
];
