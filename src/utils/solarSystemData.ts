export type PlanetId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'pluto';

export interface MoonSpec {
  name: string;
  radiusVisual: number;
  orbitRadius: number;
  orbitSpeed: number;
  color: string;
  diameterKm: string;
  summary: string;
}

export interface AtmosphereGas {
  formula: string;
  name: string;
  percent: number;
  color: string;
}

export interface InternalLayer {
  name: string;
  depth: string;
  description: string;
  color: string;
}

export interface CelestialBodySpec {
  id: PlanetId;
  name: string;
  subtitle: string;
  classification: string;
  accentHex: string;
  // 3D scene parameters
  radiusVisual: number;
  radiusTrueScale: number; // proportional scale mode (Earth = 1.0, Sun capped visually)
  orbitRadiusVisual: number;
  orbitEccentricity: number;
  orbitInclinationDeg: number;
  axialTiltDeg: number;
  orbitSpeed: number;
  rotationSpeed: number;
  initialAngle: number;
  hasAtmosphere?: boolean;
  atmosphereColor?: string;
  atmosphereIntensity?: number;
  hasClouds?: boolean;
  ring?: {
    innerScale: number;
    outerScale: number;
    tiltOffsetDeg?: number;
    style: 'saturn' | 'uranus' | 'jupiter' | 'neptune';
  };
  moons: MoonSpec[];
  // Scientific & educational section data
  distanceAU: number;
  distanceMillionKm: number;
  diameterKm: number;
  earthSizeRatio: string;
  massText: string;
  gravityMs2: number;
  escapeVelocityKms: number;
  orbitalVelocityKms: number;
  dayLength: string;
  orbitalPeriod: string;
  meanTempC: string;
  lightTimeMinutes: number;
  moonsCount: string;
  overview: string;
  funFact: string;
  atmosphere: AtmosphereGas[];
  layers: InternalLayer[];
  landmarks: string[];
  missions: string[];
}

export const SOLAR_SYSTEM_BODIES: CelestialBodySpec[] = [
  {
    id: 'sun',
    name: 'The Sun',
    subtitle: 'Central Star · Yellow Dwarf (G2V)',
    classification: 'G-Type Main-Sequence Star',
    accentHex: '#F59E0B',
    radiusVisual: 5.4,
    radiusTrueScale: 8.5,
    orbitRadiusVisual: 0,
    orbitEccentricity: 0,
    orbitInclinationDeg: 0,
    axialTiltDeg: 7.25,
    orbitSpeed: 0,
    rotationSpeed: 0.14,
    initialAngle: 0,
    moons: [],
    distanceAU: 0,
    distanceMillionKm: 0,
    diameterKm: 1392700,
    earthSizeRatio: '109× Earth',
    massText: '1.989 × 10³⁰ kg (99.86% of Solar System)',
    gravityMs2: 274.0,
    escapeVelocityKms: 617.7,
    orbitalVelocityKms: 220.0,
    dayLength: '25.4 Earth days (equator)',
    orbitalPeriod: '230 million yrs (Galactic)',
    meanTempC: '5,500 °C (surface) · 15M °C (core)',
    lightTimeMinutes: 0,
    moonsCount: '8 planets · 5+ dwarf planets',
    overview:
      'A magnetic ball of superheated hydrogen and helium plasma powered by nuclear fusion in its 15-million-degree core. Every second, the Sun fuses 600 million tons of hydrogen into helium, radiating the light and thermal energy that drives planetary climates and sustains life on Earth.',
    funFact:
      'Light takes 8 minutes 20 seconds to reach Earth, yet photons born inside the solar core bounce through dense plasma for over 100,000 years before escaping the photosphere.',
    atmosphere: [
      { formula: 'H', name: 'Hydrogen', percent: 73.46, color: '#F59E0B' },
      { formula: 'He', name: 'Helium', percent: 24.85, color: '#FBBF24' },
      { formula: 'O / C / Fe', name: 'Heavier Elements', percent: 1.69, color: '#FB923C' },
    ],
    layers: [
      { name: 'Thermonuclear Core', depth: '0 – 0.25 R☉', description: '15M °C hydrogen fusion furnace generating solar gamma photons.', color: '#FEF08A' },
      { name: 'Radiative & Convective Zones', depth: '0.25 – 1.0 R☉', description: 'Boiling plasma convection cells (granules) transporting heat outward.', color: '#F97316' },
      { name: 'Photosphere & Corona', depth: 'Outer atmosphere', description: '5,500 °C glowing surface with sunspots, solar flares, and million-degree corona.', color: '#EA580C' },
    ],
    landmarks: ['Active Sunspot Groups', 'Solar Prominences & Coronal Loops', 'Convection Granulation Cells', '15M °C Fusion Core'],
    missions: ['Parker Solar Probe (NASA)', 'Solar Orbiter (ESA/NASA)', 'SOHO Observatory', 'Solar Dynamics Observatory (SDO)'],
  },
  {
    id: 'mercury',
    name: 'Mercury',
    subtitle: 'Innermost Rocky World',
    classification: 'Terrestrial Planet',
    accentHex: '#A8A29E',
    radiusVisual: 0.86,
    radiusTrueScale: 0.38,
    orbitRadiusVisual: 10.2,
    orbitEccentricity: 0.205,
    orbitInclinationDeg: 7.0,
    axialTiltDeg: 0.03,
    orbitSpeed: 1.55,
    rotationSpeed: 0.12,
    initialAngle: 2.38,
    moons: [],
    distanceAU: 0.39,
    distanceMillionKm: 57.9,
    diameterKm: 4879,
    earthSizeRatio: '0.38× Earth',
    massText: '3.301 × 10²³ kg',
    gravityMs2: 3.7,
    escapeVelocityKms: 4.25,
    orbitalVelocityKms: 47.36,
    dayLength: '58.6 Earth days',
    orbitalPeriod: '87.97 Earth days',
    meanTempC: '-180 °C (night) to +430 °C (day)',
    lightTimeMinutes: 3.2,
    moonsCount: '0',
    overview:
      'The smallest and fastest-orbiting planet in the Solar System, zipping around the Sun every 88 days at 47.4 km/s. Without a substantial atmosphere to trap heat, Mercury swings from scorching 430 °C days to frigid -180 °C nights across a heavily cratered basaltic surface.',
    funFact:
      'Because Mercury rotates slowly in a 3:2 spin-orbit resonance, a single solar day (sunrise to sunrise) lasts 176 Earth days — twice as long as its entire year!',
    atmosphere: [
      { formula: 'O₂', name: 'Oxygen (Exosphere)', percent: 42.0, color: '#94A3B8' },
      { formula: 'Na', name: 'Sodium Vapor', percent: 29.0, color: '#FBBF24' },
      { formula: 'H₂ / He', name: 'Hydrogen & Helium', percent: 28.0, color: '#CBD5E1' },
    ],
    layers: [
      { name: 'Giant Iron Core', depth: '0 – 2,020 km', description: 'Unusually massive metallic core occupying ~85% of the planet’s radius.', color: '#F59E0B' },
      { name: 'Silicate Mantle', depth: '2,020 – 2,400 km', description: 'Thin rocky mantle compressed above the molten/solid iron-nickel core.', color: '#78716C' },
      { name: 'Cratered Crust', depth: 'Outer 35 km', description: 'Basaltic regolith scarred by Caloris Basin and towering compression scarps.', color: '#A8A29E' },
    ],
    landmarks: ['Caloris Basin (1,550 km impact crater)', 'Discovery Rupes Thrust Scarps', 'Permanently Shadowed Polar Water Ice'],
    missions: ['Mariner 10 (1974)', 'MESSENGER (2011–2015)', 'BepiColombo (ESA/JAXA, en route)'],
  },
  {
    id: 'venus',
    name: 'Venus',
    subtitle: 'Shrouded Greenhouse Twin',
    classification: 'Terrestrial Planet',
    accentHex: '#EAB308',
    radiusVisual: 1.28,
    radiusTrueScale: 0.95,
    orbitRadiusVisual: 14.8,
    orbitEccentricity: 0.007,
    orbitInclinationDeg: 3.39,
    axialTiltDeg: 177.36,
    orbitSpeed: 1.15,
    rotationSpeed: -0.06,
    initialAngle: 0.12,
    hasAtmosphere: true,
    atmosphereColor: '#FDE68A',
    atmosphereIntensity: 0.58,
    moons: [],
    distanceAU: 0.72,
    distanceMillionKm: 108.2,
    diameterKm: 12104,
    earthSizeRatio: '0.95× Earth',
    massText: '4.867 × 10²⁴ kg',
    gravityMs2: 8.87,
    escapeVelocityKms: 10.36,
    orbitalVelocityKms: 35.02,
    dayLength: '243 Earth days (retrograde)',
    orbitalPeriod: '224.7 Earth days',
    meanTempC: '+464 °C (hottest planet)',
    lightTimeMinutes: 6.0,
    moonsCount: '0',
    overview:
      'Often called Earth’s sister planet in size and density, Venus is locked in a runaway carbon-dioxide greenhouse effect. Surface pressure is 92 times Earth’s — equivalent to diving 900 meters underwater — beneath opaque clouds of sulfuric acid.',
    funFact:
      'Venus spins backwards (retrograde) so slowly that the Sun rises in the west and sets in the east, and its sidereal day (243 Earth days) is longer than its year (225 days).',
    atmosphere: [
      { formula: 'CO₂', name: 'Carbon Dioxide', percent: 96.5, color: '#F59E0B' },
      { formula: 'N₂', name: 'Nitrogen', percent: 3.5, color: '#FDE047' },
    ],
    layers: [
      { name: 'Iron-Nickel Core', depth: '0 – 3,200 km', description: 'Liquid/solid metallic core lacking a strong internal magnetic dynamo.', color: '#F97316' },
      { name: 'Rocky Mantle', depth: '3,200 – 6,000 km', description: 'Convecting silicate mantle driving widespread volcanic resurfacing.', color: '#D97706' },
      { name: 'Volcanic Basalt Crust', depth: 'Outer 50 km', description: 'Over 1,600 major volcanoes, lava plains, and Maxwell Montes highlands.', color: '#92400E' },
    ],
    landmarks: ['Maxwell Montes (11 km peak)', 'Ishtar & Aphrodite Terra Highlands', 'Super-Rotating Sulfuric Cloud Deck'],
    missions: ['Venera 13 (Soviet Lander)', 'Magellan Radar Mapper', 'Akatsuki (JAXA)', 'VERITAS & EnVision (Upcoming)'],
  },
  {
    id: 'earth',
    name: 'Earth',
    subtitle: 'The Blue Ocean Biosphere',
    classification: 'Terrestrial Planet',
    accentHex: '#38BDF8',
    radiusVisual: 1.56,
    radiusTrueScale: 1.0,
    orbitRadiusVisual: 19.6,
    orbitEccentricity: 0.017,
    orbitInclinationDeg: 0.0,
    axialTiltDeg: 23.44,
    orbitSpeed: 0.92,
    rotationSpeed: 0.85,
    initialAngle: 0.82,
    hasAtmosphere: true,
    atmosphereColor: '#38BDF8',
    atmosphereIntensity: 0.88,
    hasClouds: true,
    moons: [
      {
        name: 'The Moon (Luna)',
        radiusVisual: 0.44,
        orbitRadius: 2.65,
        orbitSpeed: 2.4,
        color: '#CBD5E1',
        diameterKm: '3,474 km',
        summary: 'Tidally locked natural satellite stabilizing Earth’s 23.4° axial tilt and driving ocean tides.',
      },
    ],
    distanceAU: 1.0,
    distanceMillionKm: 149.6,
    diameterKm: 12742,
    earthSizeRatio: '1.00× Earth (Reference)',
    massText: '5.972 × 10²⁴ kg',
    gravityMs2: 9.81,
    escapeVelocityKms: 11.19,
    orbitalVelocityKms: 29.78,
    dayLength: '23h 56m 4s',
    orbitalPeriod: '365.25 days',
    meanTempC: '+15 °C (global mean)',
    lightTimeMinutes: 8.3,
    moonsCount: '1 (Luna)',
    overview:
      'The largest rocky planet and the only known world harboring liquid surface oceans and life. Protected by a nitrogen-oxygen atmosphere and a magnetic field generated by its swirling liquid outer iron core, Earth orbits inside the Sun’s habitable zone.',
    funFact:
      'Earth’s 23.44° axial tilt—stabilized by our unusually large Moon—gives us predictable seasons rather than wild climate swings.',
    atmosphere: [
      { formula: 'N₂', name: 'Nitrogen', percent: 78.08, color: '#38BDF8' },
      { formula: 'O₂', name: 'Oxygen', percent: 20.95, color: '#22C55E' },
      { formula: 'Ar / CO₂', name: 'Argon & Trace Gases', percent: 0.97, color: '#94A3B8' },
    ],
    layers: [
      { name: 'Solid Inner & Liquid Outer Core', depth: '2,890 – 6,371 km', description: '5,400 °C iron-nickel dynamo generating Earth’s protective magnetosphere.', color: '#FACC15' },
      { name: 'Silicate Mantle', depth: '35 – 2,890 km', description: 'Slowly convecting hot rock driving plate tectonics and mountain building.', color: '#EA580C' },
      { name: 'Oceanic & Continental Crust', depth: '0 – 70 km', description: '71% liquid water oceans and granitic continents with active biosphere.', color: '#0284C7' },
    ],
    landmarks: ['Pacific Ocean Basin', 'Himalayan Orogenic Belt', 'Mariana Trench (-10.9 km)', 'Antarctic Ice Sheet'],
    missions: ['Apollo Lunar Program', 'International Space Station (ISS)', 'Landsat & Sentinel Earth Observers', 'DSCOVR'],
  },
  {
    id: 'mars',
    name: 'Mars',
    subtitle: 'The Iron-Oxide Red Planet',
    classification: 'Terrestrial Planet',
    accentHex: '#EF4444',
    radiusVisual: 1.08,
    radiusTrueScale: 0.53,
    orbitRadiusVisual: 25.0,
    orbitEccentricity: 0.093,
    orbitInclinationDeg: 1.85,
    axialTiltDeg: 25.19,
    orbitSpeed: 0.72,
    rotationSpeed: 0.82,
    initialAngle: 1.78,
    hasAtmosphere: true,
    atmosphereColor: '#FB923C',
    atmosphereIntensity: 0.36,
    moons: [
      {
        name: 'Phobos',
        radiusVisual: 0.12,
        orbitRadius: 1.5,
        orbitSpeed: 3.6,
        color: '#A8A29E',
        diameterKm: '22.5 km',
        summary: 'Innermost potato-shaped moon orbiting Mars three times every Martian day.',
      },
      {
        name: 'Deimos',
        radiusVisual: 0.09,
        orbitRadius: 2.0,
        orbitSpeed: 2.1,
        color: '#9CA3AF',
        diameterKm: '12.4 km',
        summary: 'Outer small captured asteroid-like moon of Mars.',
      },
    ],
    distanceAU: 1.52,
    distanceMillionKm: 227.9,
    diameterKm: 6779,
    earthSizeRatio: '0.53× Earth',
    massText: '6.417 × 10²³ kg',
    gravityMs2: 3.72,
    escapeVelocityKms: 5.03,
    orbitalVelocityKms: 24.07,
    dayLength: '24h 37m (1 Sol)',
    orbitalPeriod: '687 Earth days',
    meanTempC: '-63 °C (range -140 to +20 °C)',
    lightTimeMinutes: 12.7,
    moonsCount: '2 (Phobos & Deimos)',
    overview:
      'A cold desert world colored crimson by iron-oxide dust, preserving ancient river deltas and lakebeds that prove liquid water flowed across its surface billions of years ago. Mars hosts the tallest volcano and deepest canyon system in the Solar System.',
    funFact:
      'Olympus Mons on Mars rises 21.9 km high — nearly three times taller than Mount Everest — and spans an area the size of France.',
    atmosphere: [
      { formula: 'CO₂', name: 'Carbon Dioxide', percent: 95.3, color: '#EF4444' },
      { formula: 'N₂', name: 'Nitrogen', percent: 2.6, color: '#F97316' },
      { formula: 'Ar', name: 'Argon', percent: 1.9, color: '#FCA5A5' },
    ],
    layers: [
      { name: 'Liquid Iron-Sulfur Core', depth: '1,650 – 3,390 km', description: 'Molten metallic core without an active global dipole magnetic field.', color: '#F59E0B' },
      { name: 'Silicate Mantle', depth: '50 – 1,650 km', description: 'Dormant mantle that once fed the giant Tharsis shield volcanoes.', color: '#B45309' },
      { name: 'Oxidized Basaltic Crust', depth: '0 – 50 km', description: 'Iron-rich regolith, polar CO₂/water ice caps, and ancient cratered highlands.', color: '#DC2626' },
    ],
    landmarks: ['Olympus Mons (21.9 km shield volcano)', 'Valles Marineris (4,000 km canyon)', 'Jezero Crater Delta', 'Hellas Planitia'],
    missions: ['Perseverance Rover & Ingenuity Helicopter', 'Curiosity Rover', 'Mars Reconnaissance Orbiter', 'Hope & Tianwen-1'],
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    subtitle: 'King of the Gas Giants',
    classification: 'Gas Giant',
    accentHex: '#FB923C',
    radiusVisual: 2.62,
    radiusTrueScale: 3.1,
    orbitRadiusVisual: 34.5,
    orbitEccentricity: 0.049,
    orbitInclinationDeg: 1.31,
    axialTiltDeg: 3.13,
    orbitSpeed: 0.42,
    rotationSpeed: 1.65,
    initialAngle: -0.78,
    hasAtmosphere: true,
    atmosphereColor: '#FDBA74',
    atmosphereIntensity: 0.34,
    ring: {
      innerScale: 1.28,
      outerScale: 1.56,
      style: 'jupiter',
    },
    moons: [
      {
        name: 'Io',
        radiusVisual: 0.24,
        orbitRadius: 3.6,
        orbitSpeed: 3.2,
        color: '#FACC15',
        diameterKm: '3,643 km',
        summary: 'Most volcanically active body in the Solar System, flexed by Jupiter’s immense tidal gravity.',
      },
      {
        name: 'Europa',
        radiusVisual: 0.22,
        orbitRadius: 4.35,
        orbitSpeed: 2.35,
        color: '#E2E8F0',
        diameterKm: '3,122 km',
        summary: 'Smooth fractured water-ice crust hiding a global subsurface saltwater ocean.',
      },
      {
        name: 'Ganymede',
        radiusVisual: 0.34,
        orbitRadius: 5.2,
        orbitSpeed: 1.65,
        color: '#A8A29E',
        diameterKm: '5,268 km',
        summary: 'Largest moon in the Solar System — bigger than Mercury and generating its own magnetic field.',
      },
      {
        name: 'Callisto',
        radiusVisual: 0.30,
        orbitRadius: 6.1,
        orbitSpeed: 1.15,
        color: '#78716C',
        diameterKm: '4,821 km',
        summary: 'Ancient heavily cratered icy world outside Jupiter’s main radiation belts.',
      },
    ],
    distanceAU: 5.2,
    distanceMillionKm: 778.5,
    diameterKm: 139820,
    earthSizeRatio: '11.0× Earth',
    massText: '1.898 × 10²⁷ kg (2.5× all other planets combined)',
    gravityMs2: 24.79,
    escapeVelocityKms: 59.5,
    orbitalVelocityKms: 13.07,
    dayLength: '9h 55m (fastest spin)',
    orbitalPeriod: '11.86 Earth years',
    meanTempC: '-110 °C (cloud tops)',
    lightTimeMinutes: 43.3,
    moonsCount: '95 confirmed moons',
    overview:
      'A colossal hydrogen-and-helium gas giant more massive than every other planet combined. Spinning once every 9 hours 55 minutes, Jupiter’s jet streams stretch ammonia clouds into dramatic ochre and cream bands punctuated by the Great Red Spot.',
    funFact:
      'Jupiter’s Great Red Spot is a raging high-pressure anticyclone wider than the entire Earth that has been continuously observed for over 300 years.',
    atmosphere: [
      { formula: 'H₂', name: 'Molecular Hydrogen', percent: 89.8, color: '#FB923C' },
      { formula: 'He', name: 'Helium', percent: 10.2, color: '#FDBA74' },
    ],
    layers: [
      { name: 'Dilute Fuzzy Core', depth: 'Deep interior', description: 'Dense mix of rock, ices, and metallic hydrogen under 40M+ bars of pressure.', color: '#FACC15' },
      { name: 'Liquid Metallic Hydrogen', depth: 'Mid-mantle', description: 'Electrically conducting ocean powering the Solar System’s strongest planetary magnetosphere.', color: '#60A5FA' },
      { name: 'Ammonia & Water Cloud Deck', depth: 'Outer 1,000 km', description: 'Banded jet streams, lightning storms, and the Great Red Spot vortex.', color: '#EA580C' },
    ],
    landmarks: ['Great Red Spot Anticyclone', 'Equatorial Cloud Belts & Zones', 'Galilean Moon System', 'Polar Cyclone Clusters'],
    missions: ['Pioneer 10 & 11', 'Voyager 1 & 2', 'Galileo Orbiter', 'Juno (Active)', 'Europa Clipper & JUICE'],
  },
  {
    id: 'saturn',
    name: 'Saturn',
    subtitle: 'The Ringed Jewel Giant',
    classification: 'Gas Giant',
    accentHex: '#FACC15',
    radiusVisual: 2.18,
    radiusTrueScale: 2.6,
    orbitRadiusVisual: 43.0,
    orbitEccentricity: 0.056,
    orbitInclinationDeg: 2.49,
    axialTiltDeg: 26.73,
    orbitSpeed: 0.28,
    rotationSpeed: 1.48,
    initialAngle: 3.36,
    hasAtmosphere: true,
    atmosphereColor: '#FEF08A',
    atmosphereIntensity: 0.32,
    ring: {
      innerScale: 1.28,
      outerScale: 2.38,
      style: 'saturn',
    },
    moons: [
      {
        name: 'Titan',
        radiusVisual: 0.34,
        orbitRadius: 6.4,
        orbitSpeed: 1.25,
        color: '#F59E0B',
        diameterKm: '5,150 km',
        summary: 'Only moon with a thick nitrogen atmosphere and surface lakes of liquid methane and ethane.',
      },
      {
        name: 'Enceladus',
        radiusVisual: 0.16,
        orbitRadius: 5.7,
        orbitSpeed: 1.95,
        color: '#F8FAFC',
        diameterKm: '504 km',
        summary: 'Bright icy moon spraying water-vapor geysers from a warm subsurface ocean into Saturn’s E-ring.',
      },
    ],
    distanceAU: 9.58,
    distanceMillionKm: 1434.0,
    diameterKm: 116460,
    earthSizeRatio: '9.1× Earth',
    massText: '5.683 × 10²⁶ kg',
    gravityMs2: 10.44,
    escapeVelocityKms: 35.5,
    orbitalVelocityKms: 9.68,
    dayLength: '10h 33m',
    orbitalPeriod: '29.45 Earth years',
    meanTempC: '-140 °C (cloud tops)',
    lightTimeMinutes: 79.3,
    moonsCount: '146 confirmed moons',
    overview:
      'Adorned with an expansive system of glistening water-ice rings spanning 282,000 km across yet averaging only 10–30 meters thick. Saturn has a lower bulk density than liquid water (0.687 g/cm³) and hosts Titan and geyser-spraying Enceladus.',
    funFact:
      'At Saturn’s north pole swirls a persistent, razor-sharp 30,000-km six-sided jet stream known as Saturn’s Hexagon.',
    atmosphere: [
      { formula: 'H₂', name: 'Molecular Hydrogen', percent: 96.3, color: '#FACC15' },
      { formula: 'He', name: 'Helium', percent: 3.25, color: '#FDE047' },
    ],
    layers: [
      { name: 'Rock-Ice Core', depth: 'Center', description: 'Dense planetary core roughly 9–22× Earth’s mass.', color: '#A16207' },
      { name: 'Metallic Hydrogen Shell', depth: 'Mid-interior', description: 'Conductive liquid metallic hydrogen driving an axisymmetric magnetic field.', color: '#CA8A04' },
      { name: 'Golden Ammonia Haze & Rings', depth: 'Outer envelope', description: 'Silky pale-gold cloud bands encircled by icy C, B, Cassini-gap, and A rings.', color: '#FDE047' },
    ],
    landmarks: ['Cassini Division (4,800 km ring gap)', 'North Polar Hexagon Storm', 'Titan Hydrocarbon Seas', 'Enceladus Ice Plumes'],
    missions: ['Voyager 1 & 2', 'Cassini-Huygens (2004–2017)', 'Dragonfly Titan Rotorcraft (Upcoming)'],
  },
  {
    id: 'uranus',
    name: 'Uranus',
    subtitle: 'The Sideways Ice Giant',
    classification: 'Ice Giant',
    accentHex: '#22D3EE',
    radiusVisual: 1.62,
    radiusTrueScale: 1.65,
    orbitRadiusVisual: 51.5,
    orbitEccentricity: 0.046,
    orbitInclinationDeg: 0.77,
    axialTiltDeg: 97.77,
    orbitSpeed: 0.19,
    rotationSpeed: -1.05,
    initialAngle: 3.68,
    hasAtmosphere: true,
    atmosphereColor: '#67E8F9',
    atmosphereIntensity: 0.45,
    ring: {
      innerScale: 1.48,
      outerScale: 1.88,
      style: 'uranus',
    },
    moons: [
      {
        name: 'Titania',
        radiusVisual: 0.2,
        orbitRadius: 3.7,
        orbitSpeed: 1.85,
        color: '#CBD5E1',
        diameterKm: '1,578 km',
        summary: 'Largest moon of Uranus, scarred by fault canyons and ice plains.',
      },
    ],
    distanceAU: 19.22,
    distanceMillionKm: 2871.0,
    diameterKm: 50724,
    earthSizeRatio: '4.0× Earth',
    massText: '8.681 × 10²⁵ kg',
    gravityMs2: 8.69,
    escapeVelocityKms: 21.3,
    orbitalVelocityKms: 6.8,
    dayLength: '17h 14m (retrograde)',
    orbitalPeriod: '84.0 Earth years',
    meanTempC: '-195 °C (coldest atmosphere)',
    lightTimeMinutes: 159.6,
    moonsCount: '28 confirmed moons',
    overview:
      'A serene cyan ice giant knocked completely onto its side with a 97.77° axial tilt—rolling around the Sun like a tilted spinning wheel. Beneath its methane-tinted hydrogen-helium haze lies a superheated, high-pressure mantle of water, ammonia, and methane "ices."',
    funFact:
      'Because Uranus lies on its side, each pole experiences 42 continuous Earth years of sunlight followed by 42 years of total winter darkness.',
    atmosphere: [
      { formula: 'H₂', name: 'Hydrogen', percent: 82.5, color: '#22D3EE' },
      { formula: 'He', name: 'Helium', percent: 15.2, color: '#67E8F9' },
      { formula: 'CH₄', name: 'Methane (Cyan tint)', percent: 2.3, color: '#06B6D4' },
    ],
    layers: [
      { name: 'Silicate-Iron Core', depth: 'Center', description: 'Compact rocky core (~5,000 °C).', color: '#64748B' },
      { name: 'Superionic Water-Ammonia Mantle', depth: 'Mid-interior', description: 'Hot, dense, electrically conductive fluid ice ocean.', color: '#0891B2' },
      { name: 'Methane Cloud Envelope', depth: 'Outer shell', description: 'Red-light-absorbing methane clouds creating Uranus’s signature aquamarine glow.', color: '#22D3EE' },
    ],
    landmarks: ['97.77° Sideways Axial Tilt', '13 Vertical Narrow Dark Rings', 'Verona Rupes Cliff on Miranda (20 km high)'],
    missions: ['Voyager 2 Flyby (1986)', 'Uranus Orbiter & Probe (Recommended Flagship)'],
  },
  {
    id: 'neptune',
    name: 'Neptune',
    subtitle: 'Supersonic Azure Ice Giant',
    classification: 'Ice Giant',
    accentHex: '#3B82F6',
    radiusVisual: 1.56,
    radiusTrueScale: 1.6,
    orbitRadiusVisual: 59.0,
    orbitEccentricity: 0.009,
    orbitInclinationDeg: 1.77,
    axialTiltDeg: 28.32,
    orbitSpeed: 0.13,
    rotationSpeed: 1.12,
    initialAngle: -1.26,
    hasAtmosphere: true,
    atmosphereColor: '#60A5FA',
    atmosphereIntensity: 0.52,
    ring: {
      innerScale: 1.4,
      outerScale: 1.7,
      style: 'neptune',
    },
    moons: [
      {
        name: 'Triton',
        radiusVisual: 0.24,
        orbitRadius: 3.4,
        orbitSpeed: -1.75,
        color: '#E2E8F0',
        diameterKm: '2,707 km',
        summary: 'Captured Kuiper Belt world orbiting backwards with active nitrogen-ice geysers.',
      },
    ],
    distanceAU: 30.05,
    distanceMillionKm: 4495.0,
    diameterKm: 49244,
    earthSizeRatio: '3.9× Earth',
    massText: '1.024 × 10²⁶ kg',
    gravityMs2: 11.15,
    escapeVelocityKms: 23.5,
    orbitalVelocityKms: 5.43,
    dayLength: '16h 6m',
    orbitalPeriod: '164.8 Earth years',
    meanTempC: '-200 °C',
    lightTimeMinutes: 250.0,
    moonsCount: '16 confirmed moons',
    overview:
      'The most distant major planet, orbiting 30 times farther from the Sun than Earth. Driven by strong internal heat, Neptune whips frozen methane clouds into supersonic winds reaching 2,100 km/h—the fastest sustained winds of any planet.',
    funFact:
      'Neptune was the first planet discovered through pure mathematics (in 1846) before anyone knowingly spotted it in a telescope, based on gravitational perturbations of Uranus.',
    atmosphere: [
      { formula: 'H₂', name: 'Hydrogen', percent: 80.0, color: '#3B82F6' },
      { formula: 'He', name: 'Helium', percent: 19.0, color: '#60A5FA' },
      { formula: 'CH₄', name: 'Methane', percent: 1.5, color: '#2563EB' },
    ],
    layers: [
      { name: 'Rocky Core', depth: 'Center', description: 'Earth-sized silicate-iron core under extreme pressure.', color: '#475569' },
      { name: 'Hot Water-Ammonia-Methane Mantle', depth: 'Mid-interior', description: 'High-pressure ionic fluid mantle where methane may condense into diamond rain.', color: '#1D4ED8' },
      { name: 'Cobalt Methane Atmosphere', depth: 'Outer envelope', description: '2,100 km/h winds, bright high-altitude methane cirrus, and dark vortex storms.', color: '#3B82F6' },
    ],
    landmarks: ['Supersonic 2,100 km/h Jet Streams', 'Great Dark Spot Storms', 'Triton Retrograde Nitrogen Geysers'],
    missions: ['Voyager 2 Flyby (1989)', 'James Webb Space Telescope (Ring & Moon Imaging)'],
  },
  {
    id: 'pluto',
    name: 'Pluto',
    subtitle: 'Kuiper Belt Dwarf World',
    classification: 'Dwarf Planet',
    accentHex: '#D6B89C',
    radiusVisual: 0.68,
    radiusTrueScale: 0.24,
    orbitRadiusVisual: 66.0,
    orbitEccentricity: 0.248,
    orbitInclinationDeg: 17.16,
    axialTiltDeg: 122.53,
    orbitSpeed: 0.08,
    rotationSpeed: -0.25,
    initialAngle: -1.68,
    moons: [
      {
        name: 'Charon',
        radiusVisual: 0.26,
        orbitRadius: 1.45,
        orbitSpeed: 1.1,
        color: '#94A3B8',
        diameterKm: '1,212 km',
        summary: 'Half Pluto’s diameter — the two form a binary system mutually tidally locked face-to-face.',
      },
    ],
    distanceAU: 39.48,
    distanceMillionKm: 5906.0,
    diameterKm: 2377,
    earthSizeRatio: '0.19× Earth',
    massText: '1.303 × 10²² kg',
    gravityMs2: 0.62,
    escapeVelocityKms: 1.21,
    orbitalVelocityKms: 4.74,
    dayLength: '6.39 Earth days (retrograde)',
    orbitalPeriod: '247.9 Earth years',
    meanTempC: '-229 °C',
    lightTimeMinutes: 328.0,
    moonsCount: '5 (Charon, Styx, Nix, Kerberos, Hydra)',
    overview:
      'King of the icy Kuiper Belt beyond Neptune, revealed by New Horizons in 2015 to be a geologically active world of towering water-ice mountains, dark reddish tholin plains, and a vast convecting nitrogen-ice glacier shaped like a heart.',
    funFact:
      'Pluto’s largest moon Charon is so massive relative to Pluto that their shared center of mass (barycenter) lies in empty space outside Pluto’s surface!',
    atmosphere: [
      { formula: 'N₂', name: 'Nitrogen (Thin Haze)', percent: 99.0, color: '#CBD5E1' },
      { formula: 'CH₄ / CO', name: 'Methane & CO', percent: 1.0, color: '#D6B89C' },
    ],
    layers: [
      { name: 'Silicate Rock Core', depth: '0 – 850 km', description: 'Dense rocky core occupying roughly 70% of Pluto’s diameter.', color: '#78716C' },
      { name: 'Water-Ice Mantle', depth: '850 – 1,188 km', description: 'Rigid water-ice bedrock as hard as granite at -229 °C.', color: '#94A3B8' },
      { name: 'Nitrogen & Tholin Crust', depth: 'Surface', description: 'Bright Sputnik Planitia nitrogen glaciers and red Cthulhu Macula plains.', color: '#D6B89C' },
    ],
    landmarks: ['Tombaugh Regio (Heart Glacier)', 'Sputnik Planitia Nitrogen Ice Sheet', 'Norgay Montes Water-Ice Peaks (3.5 km)'],
    missions: ['New Horizons Flyby (July 2015)'],
  },
];

export const getBodyById = (id: PlanetId): CelestialBodySpec =>
  SOLAR_SYSTEM_BODIES.find((b) => b.id === id) || SOLAR_SYSTEM_BODIES[3];
