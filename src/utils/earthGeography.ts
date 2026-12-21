/**
 * Real-World Geographic Earth Continents & Inland Seas Rasterizer
 * Encodes simplified real-world (lon°, lat°) landmass polygons and inland water bodies
 * so Earth renders with unmistakable real continents (Americas, Africa, Eurasia,
 * Australia, Greenland, Antarctica, UK, Japan, Madagascar, Indonesia, New Zealand).
 */

type LonLat = [number, number];

// Major continental landmass & large island polygons in [longitude°, latitude°]
const LAND_POLYGONS: LonLat[][] = [
  // North America + Central America
  [
    [-168, 66], [-161, 71], [-141, 70], [-126, 71], [-110, 74], [-95, 74], [-82, 70],
    [-78, 63], [-85, 62], [-92, 59], [-93, 55], [-82, 52], [-79, 55], [-77, 61],
    [-64, 60], [-56, 52], [-60, 46], [-67, 45], [-70, 42], [-76, 36], [-81, 30],
    [-80, 25], [-82, 26], [-84, 30], [-90, 29], [-97, 26], [-96, 19], [-90, 21],
    [-87, 21], [-88, 16], [-83, 15], [-83, 10], [-78, 8], [-80, 7], [-85, 10],
    [-92, 14], [-105, 19], [-110, 24], [-114, 31], [-117, 32], [-122, 37], [-124, 42],
    [-124, 49], [-131, 55], [-138, 59], [-150, 60], [-162, 55], [-166, 60],
  ],
  // Canadian Arctic Archipelago (Victoria / Baffin / Ellesmere)
  [[-96, 74], [-78, 73], [-62, 67], [-66, 63], [-77, 64], [-85, 68], [-94, 71]],
  [[-86, 82], [-64, 82], [-76, 76], [-88, 77]],
  // Greenland
  [[-70, 77], [-46, 83], [-20, 81], [-18, 74], [-25, 68], [-43, 60], [-52, 65], [-56, 72]],
  // Iceland
  [[-24, 66], [-14, 66], [-14, 64], [-23, 64]],
  // Cuba & Hispaniola
  [[-85, 22], [-75, 20], [-74, 21], [-83, 23]],
  [[-74, 20], [-68, 18.5], [-69, 19.8], [-73.5, 20]],
  // South America
  [
    [-78, 9], [-72, 12], [-62, 10], [-50, 1], [-35, -6], [-38, -14], [-41, -22],
    [-48, -26], [-53, -34], [-62, -40], [-66, -46], [-69, -54], [-74, -52],
    [-74, -42], [-71, -30], [-70, -18], [-77, -12], [-81, -5], [-79, 2],
  ],
  // Africa
  [
    [-17, 15], [-16, 22], [-10, 30], [-6, 36], [4, 37], [11, 37], [12, 33],
    [20, 31], [32, 31.5], [34, 28], [41, 15], [43, 12], [51, 12], [47, 4],
    [40, -3], [40, -11], [35, -20], [33, -26], [28, -33], [19, -35], [16, -29],
    [13, -18], [12, -6], [9, 4], [2, 6], [-8, 5], [-14, 9],
  ],
  // Madagascar
  [[44, -25], [47, -25], [50, -14], [48, -12], [44, -18]],
  // Europe + Eurasia mainland
  [
    [-9, 37], [-9, 43], [-2, 43.5], [-4.5, 48], [2, 51], [8, 54], [9, 57],
    [11, 59], [5, 61], [12, 66], [20, 70], [30, 71], [41, 67], [58, 69],
    [72, 73], [98, 77], [118, 74], [142, 72], [170, 69], [178, 66],
    [162, 60], [160, 52], [156, 51], [154, 58], [140, 56], [136, 44],
    [129, 40], [129, 35], [126, 36], [122, 39], [119, 35], [122, 30],
    [117, 23], [109, 20], [109, 12], [104, 8], [104, 2], [101, 2],
    [98, 10], [96, 16], [91, 22], [85, 19], [80, 12], [78, 8],
    [72, 20], [67, 25], [60, 25], [56, 26], [51, 24], [55, 22],
    [59, 22], [53, 15], [44, 13], [39, 22], [35, 29], [36, 36],
    [27, 37], [26, 41], [23, 38], [20, 39], [16, 40], [18, 41],
    [14, 44], [12, 41], [10, 44], [5, 43], [0, 39], [-5, 36],
  ],
  // Great Britain & Ireland
  [[-5.5, 50], [-3, 51.5], [-5, 55], [-6, 58.5], [-2, 58], [-1.5, 54], [1.5, 52.5], [1, 51]],
  [[-10, 52], [-6.5, 52], [-6, 55], [-9.5, 54.5]],
  // Japan (Honshu + Hokkaido + Kyushu)
  [[130, 32], [134, 34], [140, 36], [141.5, 41], [145, 44], [142, 45], [139.5, 40], [135, 36], [130, 34]],
  // Sri Lanka & Taiwan & Philippines
  [[79.8, 9.6], [81.8, 7.6], [80.6, 6.0], [79.7, 7.4]],
  [[120.2, 22], [121.9, 25], [120.9, 24.8], [120.1, 23]],
  [[120, 18], [123, 14], [126, 8], [124, 6], [121, 10], [120, 14]],
  // Sumatra, Java, Borneo, Sulawesi, New Guinea
  [[95, 5], [100, 1], [105, -6], [102, -4], [97, 2]],
  [[105.5, -6.5], [114.5, -8.2], [114, -7.2], [106, -6]],
  [[109, 1], [117, 6], [118.5, 2], [116, -3.5], [111, -3], [109, -1]],
  [[119, -5], [122, -4], [125, 1], [121, 1], [119, -2]],
  [[131, -1], [141, -3], [150, -10], [144, -9], [137, -6], [132, -3]],
  // Australia & Tasmania
  [
    [114, -22], [122, -17], [131, -12], [137, -14], [142, -11], [146, -18],
    [153, -26], [150, -37], [144, -38.5], [137, -35], [130, -32], [122, -34],
    [115, -34], [114, -28],
  ],
  [[144.5, -41], [148, -41], [147.5, -43.5], [145, -43]],
  // New Zealand (North & South Islands)
  [[172.5, -34.5], [178.5, -37.5], [175, -41.5], [173, -39]],
  [[167, -46], [174, -41.5], [171, -44], [168, -46]],
  // Antarctica
  [
    [-180, -72], [-150, -76], [-125, -73], [-95, -72], [-70, -68], [-60, -63],
    [-55, -66], [-45, -76], [-20, -74], [10, -70], [45, -68], [75, -69],
    [105, -66], [140, -67], [168, -72], [172, -77], [180, -76], [180, -90], [-180, -90],
  ],
];

// Inland seas & major lakes cut back to ocean/water
const WATER_CUTOUTS: LonLat[][] = [
  // Mediterranean Sea
  [[-5.5, 36], [5, 42], [10, 44], [14, 41], [19, 40], [23, 38], [26, 40], [35, 36.5], [32, 31.2], [20, 31], [11, 36.8]],
  // Red Sea
  [[32.5, 30], [35, 29], [43, 13], [41, 14.5], [34, 27.5]],
  // Persian Gulf
  [[48, 30], [56, 26.5], [55, 25], [50, 26], [49, 29]],
  // Black Sea
  [[28, 42], [33, 46], [41.5, 42], [38, 41], [30, 41]],
  // Caspian Sea
  [[47, 45], [53, 46], [54, 37], [49, 37]],
  // Hudson Bay
  [[-94, 62], [-80, 62], [-78, 55], [-82, 52], [-92, 58]],
  // North American Great Lakes
  [[-92, 47], [-84, 46.5], [-82, 43], [-76, 44], [-82, 42], [-88, 42], [-91, 46.5]],
];

function lonLatToXY(lon: number, lat: number, width: number, height: number): [number, number] {
  const x = ((lon + 180) / 360) * width;
  const y = ((90 - lat) / 180) * height;
  return [x, y];
}

function fillPolygons(
  ctx: CanvasRenderingContext2D,
  polys: LonLat[][],
  width: number,
  height: number,
  color: string
) {
  ctx.fillStyle = color;
  for (const poly of polys) {
    if (poly.length < 3) continue;
    ctx.beginPath();
    const [sx, sy] = lonLatToXY(poly[0][0], poly[0][1], width, height);
    ctx.moveTo(sx, sy);
    for (let i = 1; i < poly.length; i++) {
      const [px, py] = lonLatToXY(poly[i][0], poly[i][1], width, height);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
}

export interface EarthGeographyBuffers {
  /** Smooth 0..1 field where 0 = deep ocean, 0.5 = shoreline, 1 = deep interior */
  landMask: Float32Array;
  /** Coarse continental shelf blur 0..1 for glowing turquoise coastlines */
  shelfGlow: Float32Array;
}

/**
 * Generates high-resolution equirectangular continent + shoreline buffers in <20ms.
 */
export function buildEarthGeographyBuffers(
  width: number,
  height: number
): EarthGeographyBuffers {
  const sharpCanvas = document.createElement('canvas');
  sharpCanvas.width = width;
  sharpCanvas.height = height;
  const sharpCtx = sharpCanvas.getContext('2d')!;

  sharpCtx.fillStyle = '#000000';
  sharpCtx.fillRect(0, 0, width, height);
  fillPolygons(sharpCtx, LAND_POLYGONS, width, height, '#FFFFFF');
  fillPolygons(sharpCtx, WATER_CUTOUTS, width, height, '#000000');

  // Softened silhouette gives natural anti-aliased coastlines & elevation gradient inward
  const softCanvas = document.createElement('canvas');
  softCanvas.width = width;
  softCanvas.height = height;
  const softCtx = softCanvas.getContext('2d')!;
  softCtx.filter = 'blur(3.2px)';
  softCtx.drawImage(sharpCanvas, 0, 0);

  // Wider shelf halo for shallow tropical coastlines
  const shelfCanvas = document.createElement('canvas');
  shelfCanvas.width = width;
  shelfCanvas.height = height;
  const shelfCtx = shelfCanvas.getContext('2d')!;
  shelfCtx.filter = 'blur(9px)';
  shelfCtx.drawImage(sharpCanvas, 0, 0);

  const softPixels = softCtx.getImageData(0, 0, width, height).data;
  const shelfPixels = shelfCtx.getImageData(0, 0, width, height).data;

  const total = width * height;
  const landMask = new Float32Array(total);
  const shelfGlow = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    landMask[i] = softPixels[i * 4] / 255;
    shelfGlow[i] = shelfPixels[i * 4] / 255;
  }

  return { landMask, shelfGlow };
}

/**
 * Deterministic biome classifier based on real Earth longitude° & latitude°
 * returns { aridity: 0..1, lushness: 0..1, mountainBoost: 0..1, cityDensity: 0..1 }
 */
export function sampleRealEarthBiome(lonDeg: number, latDeg: number): {
  aridity: number;
  lushness: number;
  mountainBoost: number;
  cityDensity: number;
} {
  let aridity = 0;
  let lushness = 0.35;
  let mountainBoost = 0;
  let cityDensity = 0;

  // Sahara & Arabian & Thar Deserts (Africa north / Middle East / NW India)
  if (lonDeg > -17 && lonDeg < 62 && latDeg > 13 && latDeg < 34) {
    const core = Math.exp(-Math.pow((latDeg - 23.5) / 8.5, 2));
    aridity = Math.max(aridity, 0.96 * core);
  }
  // Gobi & Central Asian Steppe/Desert
  if (lonDeg > 55 && lonDeg < 114 && latDeg > 36 && latDeg < 48) {
    aridity = Math.max(aridity, 0.72);
  }
  // Australian Outback
  if (lonDeg > 116 && lonDeg < 142 && latDeg > -31 && latDeg < -19) {
    aridity = Math.max(aridity, 0.88);
  }
  // SW USA / Sonora & Atacama & Kalahari
  if (lonDeg > -118 && lonDeg < -102 && latDeg > 23 && latDeg < 37) aridity = Math.max(aridity, 0.78);
  if (lonDeg > 14 && lonDeg < 26 && latDeg > -28 && latDeg < -17) aridity = Math.max(aridity, 0.74);

  // Tropical Rainforests: Amazon, Congo Basin, SE Asia / Indonesia
  if (lonDeg > -76 && lonDeg < -48 && latDeg > -14 && latDeg < 7) lushness = 0.96;
  if (lonDeg > 9 && lonDeg < 31 && latDeg > -7 && latDeg < 6) lushness = 0.92;
  if (lonDeg > 95 && lonDeg < 148 && latDeg > -9 && latDeg < 18) lushness = 0.9;

  // Major Mountain Chains
  // Himalayas & Tibetan Plateau
  if (lonDeg > 68 && lonDeg < 103 && latDeg > 26 && latDeg < 40) mountainBoost = 0.95;
  // Andes Spine
  if (lonDeg > -77 && lonDeg < -66 && latDeg > -50 && latDeg < 10) {
    const spine = Math.exp(-Math.pow((lonDeg + 70) / 3.5, 2));
    mountainBoost = Math.max(mountainBoost, 0.85 * spine);
  }
  // Rockies & Sierra Madre
  if (lonDeg > -125 && lonDeg < -104 && latDeg > 20 && latDeg < 60) {
    mountainBoost = Math.max(mountainBoost, 0.68);
  }
  // European Alps & Caucasus
  if (lonDeg > 5 && lonDeg < 16 && latDeg > 45 && latDeg < 48.5) mountainBoost = Math.max(mountainBoost, 0.7);
  // Ethiopian Highlands
  if (lonDeg > 34 && lonDeg < 42 && latDeg > 5 && latDeg < 14) mountainBoost = Math.max(mountainBoost, 0.6);

  // Real Populated Regions for Night City Lights
  if (lonDeg > -10 && lonDeg < 40 && latDeg > 36 && latDeg < 59) cityDensity = 0.9; // Europe
  if (lonDeg > -95 && lonDeg < -68 && latDeg > 26 && latDeg < 46) cityDensity = 0.85; // US East/Midwest
  if (lonDeg > -124 && lonDeg < -114 && latDeg > 32 && latDeg < 49) cityDensity = 0.72; // US West Coast
  if (lonDeg > 70 && lonDeg < 90 && latDeg > 9 && latDeg < 32) cityDensity = 0.92; // India
  if (lonDeg > 104 && lonDeg < 142 && latDeg > 21 && latDeg < 42) cityDensity = 0.92; // East China / Korea / Japan
  if (lonDeg > -8 && lonDeg < 15 && latDeg > 4 && latDeg < 12) cityDensity = 0.65; // West Africa coast
  if (lonDeg > 29 && lonDeg < 33 && latDeg > 24 && latDeg < 31.5) cityDensity = 0.88; // Nile Valley
  if (lonDeg > -50 && lonDeg < -38 && latDeg > -26 && latDeg < -12) cityDensity = 0.68; // Coastal Brazil

  return { aridity, lushness, mountainBoost, cityDensity };
}
