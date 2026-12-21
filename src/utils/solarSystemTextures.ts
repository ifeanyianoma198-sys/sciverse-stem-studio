import * as THREE from 'three';
import type { PlanetId } from './solarSystemData';
import { buildEarthGeographyBuffers, sampleRealEarthBiome } from './earthGeography';

export interface PlanetTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  nightMap?: THREE.CanvasTexture;
  cloudMap?: THREE.CanvasTexture;
}

export interface MoonTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1597334677) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function valueNoise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const fz = smooth(z - iz);

  const n000 = hash3(ix, iy, iz, seed);
  const n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed);
  const n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed);
  const n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed);
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const nx00 = lerp(n000, n100, fx);
  const nx10 = lerp(n010, n110, fx);
  const nx01 = lerp(n001, n101, fx);
  const nx11 = lerp(n011, n111, fx);

  return lerp(lerp(nx00, nx10, fy), lerp(nx01, nx11, fy), fz);
}

function fbm3(x: number, y: number, z: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise3(x * freq, y * freq, z * freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2.05;
  }
  return sum / norm;
}

function ridged3(x: number, y: number, z: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const v = valueNoise3(x * freq, y * freq, z * freq, seed + i * 53);
    const r = 1 - Math.abs(v * 2 - 1);
    sum += amp * r * r;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return sum / norm;
}

interface Crater {
  x: number;
  y: number;
  z: number;
  r: number;
  depth: number;
  hasRays: boolean;
}

function makeCraters(
  count: number,
  seed: number,
  minR = 0.04,
  maxR = 0.22,
  rayCount = 4
): Crater[] {
  const list: Crater[] = [];
  for (let i = 0; i < count; i++) {
    const u = hash3(i, 1, 7, seed);
    const v = hash3(i, 2, 13, seed);
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const sinP = Math.sin(phi);
    const x = Math.cos(theta) * sinP;
    const y = Math.cos(phi);
    const z = Math.sin(theta) * sinP;
    const rPick = Math.pow(hash3(i, 3, 29, seed), 1.85);
    const r = lerp(minR, maxR, rPick);
    const depth = lerp(0.42, 0.95, hash3(i, 4, 41, seed));
    list.push({ x, y, z, r, depth, hasRays: i < rayCount });
  }
  return list;
}

// Fast bounding-box spherical crater rasterizer (renders 50+ craters in <2ms)
function rasterizeCraters(
  craters: Crater[],
  width: number,
  height: number
): { heightBuf: Float32Array; ejectaBuf: Float32Array } {
  const total = width * height;
  const heightBuf = new Float32Array(total);
  const ejectaBuf = new Float32Array(total);

  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    const lat0 = Math.asin(Math.max(-1, Math.min(1, c.y)));
    let lon0 = Math.atan2(c.z, c.x);
    if (lon0 < 0) lon0 += Math.PI * 2;

    const angSpan = c.hasRays ? c.r * 3.05 : c.r * 1.42;
    const latMin = Math.max(-Math.PI * 0.5, lat0 - angSpan);
    const latMax = Math.min(Math.PI * 0.5, lat0 + angSpan);

    const yMin = Math.max(0, Math.floor((0.5 - latMax / Math.PI) * (height - 1)));
    const yMax = Math.min(height - 1, Math.ceil((0.5 - latMin / Math.PI) * (height - 1)));

    const nearPole = Math.abs(lat0) + angSpan > Math.PI * 0.45;
    const cosSafe = Math.max(0.18, Math.cos(lat0));
    const lonSpan = nearPole ? Math.PI : Math.min(Math.PI, angSpan / cosSafe);
    const u0 = lon0 / (Math.PI * 2);
    const du = lonSpan / (Math.PI * 2);
    const xSteps = nearPole ? width : Math.min(width, Math.ceil(du * 2 * width) + 2);
    const xStart = nearPole ? 0 : Math.floor((u0 - du) * width) - 1;

    const rayLimit2 = angSpan * angSpan;

    for (let y = yMin; y <= yMax; y++) {
      const v = y / (height - 1);
      const lat = (0.5 - v) * Math.PI;
      const cosLat = Math.cos(lat);
      const sinLat = Math.sin(lat);
      const rowOffset = y * width;

      for (let xs = 0; xs < xSteps; xs++) {
        const x = ((xStart + xs) % width + width) % width;
        const lon = (x / width) * Math.PI * 2;
        const nx = Math.cos(lon) * cosLat;
        const ny = sinLat;
        const nz = Math.sin(lon) * cosLat;

        const dx = nx - c.x;
        const dy = ny - c.y;
        const dz = nz - c.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > rayLimit2) continue;

        const d = Math.sqrt(d2) / c.r;
        const idx = rowOffset + x;
        if (d < 0.82) {
          const bowl = (d / 0.82) * (d / 0.82) - 1;
          heightBuf[idx] += bowl * 0.52 * c.depth;
          if (c.r > 0.12 && d < 0.18) {
            heightBuf[idx] += (1 - d / 0.18) * 0.18 * c.depth;
          }
        } else if (d < 1.38) {
          const rim = clamp01(1 - Math.abs((d - 0.98) / 0.4));
          heightBuf[idx] += rim * 0.32 * c.depth;
          if (rim * 0.45 > ejectaBuf[idx]) ejectaBuf[idx] = rim * 0.45;
        } else if (c.hasRays) {
          const ang = Math.atan2(dy + dz * 0.7, dx - dz * 0.5);
          const streak = 0.5 + 0.5 * Math.sin(ang * 9 + c.x * 17);
          const falloff = clamp01(1 - (d - 1.1) / 1.95);
          const rayVal = Math.pow(streak, 3.0) * falloff * 0.42;
          if (rayVal > ejectaBuf[idx]) ejectaBuf[idx] = rayVal;
        }
      }
    }
  }

  return { heightBuf, ejectaBuf };
}

function createCanvasTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createPlanetTextureSet(id: PlanetId, maxAnisotropy: number): PlanetTextureSet {
  const isEarth = id === 'earth';
  const midHi = id === 'mars' || id === 'jupiter';
  const med = id === 'saturn' || id === 'mercury' || id === 'venus';
  const width = isEarth ? 1024 : midHi ? 640 : med ? 512 : 384;
  const height = isEarth ? 512 : midHi ? 320 : med ? 256 : 192;
  const earthGeo = isEarth ? buildEarthGeographyBuffers(width, height) : null;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const colorCtx = colorCanvas.getContext('2d')!;
  const colorImg = colorCtx.createImageData(width, height);
  const cData = colorImg.data;

  const needBump =
    id === 'mercury' ||
    id === 'venus' ||
    id === 'mars' ||
    id === 'earth' ||
    id === 'jupiter' ||
    id === 'pluto';
  const bumpCanvas = needBump ? document.createElement('canvas') : null;
  const bumpCtx = bumpCanvas ? bumpCanvas.getContext('2d')! : null;
  const bumpImg = bumpCtx ? bumpCtx.createImageData(width, height) : null;
  if (bumpCanvas) {
    bumpCanvas.width = width;
    bumpCanvas.height = height;
  }

  const needRough = id === 'earth' || id === 'mercury' || id === 'mars';
  const roughCanvas = needRough ? document.createElement('canvas') : null;
  const roughCtx = roughCanvas ? roughCanvas.getContext('2d')! : null;
  const roughImg = roughCtx ? roughCtx.createImageData(width, height) : null;
  if (roughCanvas) {
    roughCanvas.width = width;
    roughCanvas.height = height;
  }

  const nightCanvas = isEarth ? document.createElement('canvas') : null;
  const nightCtx = nightCanvas ? nightCanvas.getContext('2d')! : null;
  const nightImg = nightCtx ? nightCtx.createImageData(width, height) : null;
  if (nightCanvas) {
    nightCanvas.width = width;
    nightCanvas.height = height;
  }

  const cloudCanvas = isEarth ? document.createElement('canvas') : null;
  const cloudCtx = cloudCanvas ? cloudCanvas.getContext('2d')! : null;
  const cloudImg = cloudCtx ? cloudCtx.createImageData(width, height) : null;
  if (cloudCanvas) {
    cloudCanvas.width = width;
    cloudCanvas.height = height;
  }

  const craterField =
    id === 'mercury'
      ? rasterizeCraters(makeCraters(56, 101, 0.035, 0.23, 6), width, height)
      : id === 'mars'
        ? rasterizeCraters(makeCraters(32, 309, 0.035, 0.15, 2), width, height)
        : id === 'pluto'
          ? rasterizeCraters(makeCraters(20, 907, 0.045, 0.15, 2), width, height)
          : null;

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const lat = (0.5 - v) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    const absLat = Math.abs(lat) / (Math.PI * 0.5);

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const lon = u * Math.PI * 2;
      const nx = Math.cos(lon) * cosLat;
      const ny = sinLat;
      const nz = Math.sin(lon) * cosLat;
      const pIdx = y * width + x;
      const idx = pIdx * 4;

      let r = 128;
      let g = 128;
      let b = 128;
      let bumpVal = 128;
      let roughVal = 200;

      if (id === 'mercury' && craterField) {
        const mare = fbm3(nx * 2.5, ny * 2.5, nz * 2.5, 11, 3);
        const micro = valueNoise3(nx * 14, ny * 14, nz * 14, 17);
        const heightDelta = craterField.heightBuf[pIdx];
        const ejecta = craterField.ejectaBuf[pIdx];
        const h = clamp01(mare * 0.62 + micro * 0.28 + heightDelta * 0.65);
        const shade = lerp(62, 182, h) + ejecta * 54;
        r = shade * 1.07;
        g = shade * 0.98;
        b = shade * 0.87;
        bumpVal = Math.round(clamp01(h + ejecta * 0.18) * 255);
        roughVal = Math.round(lerp(208, 250, 1 - h * 0.42));
      } else if (id === 'venus') {
        const warp = fbm3(nx * 2.6, ny * 2.6, nz * 2.6, 23, 3);
        const bandPhase = ny * 5.2 + warp * 2.8;
        const streak = fbm3(
          nx * 5.2 + Math.sin(bandPhase) * 0.55,
          ny * 9.5,
          nz * 5.2 + Math.cos(bandPhase) * 0.55,
          29,
          3
        );
        const vBand = 0.5 + 0.5 * Math.sin(ny * 11 + streak * 3.5);
        const t = clamp01(streak * 0.62 + vBand * 0.38);
        r = lerp(146, 238, t);
        g = lerp(84, 172, t);
        b = lerp(30, 86, t);
        bumpVal = Math.round(t * 255);
      } else if (id === 'earth' && earthGeo) {
        const geoMask = earthGeo.landMask[pIdx];
        const shelfGlow = earthGeo.shelfGlow[pIdx];
        const lonDeg = u * 360 - 180;
        const latDeg = (0.5 - v) * 180;

        const coastJitter =
          geoMask > 0.08 && geoMask < 0.92
            ? (fbm3(nx * 14, ny * 14, nz * 14, 41, 2) - 0.5) * 0.14
            : 0;
        const landSignal = geoMask + coastJitter;
        const isLand = landSignal >= 0.48;
        const microBiome = fbm3(nx * 8.5, ny * 8.5, nz * 8.5, 67, 2);

        const polarSeaIce = absLat > 0.87 && (microBiome > 0.42 || absLat > 0.925);
        const isGreenlandIce = lonDeg > -68 && lonDeg < -18 && latDeg > 62 && isLand;
        const isAntarcticIce = latDeg < -65 && isLand;

        if (isGreenlandIce || isAntarcticIce || polarSeaIce) {
          const iceShade = lerp(226, 250, microBiome);
          r = iceShade;
          g = Math.min(255, iceShade + 5);
          b = Math.min(255, iceShade + 11);
          bumpVal = isLand ? 176 : 124;
          roughVal = 196;
        } else if (!isLand) {
          const shelfFactor = clamp01(shelfGlow * 1.48);
          const trench = valueNoise3(nx * 5.2, ny * 5.2, nz * 5.2, 53);
          r = lerp(4, 24, shelfFactor) + trench * 4;
          g = lerp(24, 126, shelfFactor) + trench * 9;
          b = lerp(74, 192, shelfFactor) + trench * 14;
          bumpVal = 80;
          roughVal = 36;
        } else {
          const biome = sampleRealEarthBiome(lonDeg, latDeg);
          const ridgeDetail = ridged3(nx * 11.5, ny * 11.5, nz * 11.5, 59, 3);
          const inlandDepth = clamp01((landSignal - 0.48) / 0.52);
          const mountain = clamp01(
            inlandDepth * 0.34 + ridgeDetail * 0.46 + biome.mountainBoost * 0.56
          );
          const desertWeight = clamp01(biome.aridity * (0.74 + (1 - microBiome) * 0.45));
          const lushWeight = clamp01(biome.lushness * (0.72 + microBiome * 0.45));

          let lr = lerp(48, 22, lushWeight);
          let lg = lerp(114, 94, lushWeight);
          let lb = lerp(44, 34, lushWeight);

          if (absLat > 0.56) {
            const cold = clamp01((absLat - 0.56) / 0.25);
            lr = lerp(lr, 64, cold * 0.65);
            lg = lerp(lg, 90, cold * 0.65);
            lb = lerp(lb, 56, cold * 0.65);
          }

          if (desertWeight > 0.08) {
            lr = lerp(lr, lerp(194, 224, microBiome), desertWeight);
            lg = lerp(lg, lerp(158, 190, microBiome), desertWeight);
            lb = lerp(lb, lerp(104, 134, microBiome), desertWeight);
          }

          if (mountain > 0.55) {
            const mt = clamp01((mountain - 0.55) / 0.28);
            lr = lerp(lr, 132, mt);
            lg = lerp(lg, 122, mt);
            lb = lerp(lb, 110, mt);
          }
          if (mountain > 0.77 || (biome.mountainBoost > 0.7 && ridgeDetail > 0.6)) {
            const snow = clamp01((mountain - 0.73) / 0.22);
            lr = lerp(lr, 242, snow);
            lg = lerp(lg, 246, snow);
            lb = lerp(lb, 252, snow);
          }

          r = lr;
          g = lg;
          b = lb;
          bumpVal = Math.round(lerp(132, 255, mountain));
          roughVal = 216;

          if (nightImg && biome.cityDensity > 0.1 && absLat < 0.74) {
            const urbanNoise = fbm3(nx * 24, ny * 24, nz * 24, 83, 2);
            const coastBoost = inlandDepth < 0.22 ? 0.13 : 0.0;
            const signal = urbanNoise * biome.cityDensity + coastBoost;
            if (signal > 0.52) {
              const intensity = clamp01((signal - 0.52) / 0.25);
              nightImg.data[idx] = Math.round(255 * intensity);
              nightImg.data[idx + 1] = Math.round(196 * intensity);
              nightImg.data[idx + 2] = Math.round(92 * intensity);
              nightImg.data[idx + 3] = 255;
            }
          }
        }

        if (nightImg && nightImg.data[idx + 3] === 0) {
          nightImg.data[idx] = 0;
          nightImg.data[idx + 1] = 0;
          nightImg.data[idx + 2] = 0;
          nightImg.data[idx + 3] = 255;
        }

        if (cloudImg) {
          const cWarp = fbm3(nx * 2.8, ny * 2.8, nz * 2.8, 97, 2) * 0.9;
          const cSwirl = Math.sin(ny * 7.5 + cWarp * 2.4) * 0.24;
          const cField = fbm3(
            (nx + cWarp) * 4.8,
            (ny + cSwirl) * 5.6,
            (nz + cWarp) * 4.8,
            103,
            3
          );
          const alpha = smooth(clamp01((cField - 0.49) / 0.26));
          cloudImg.data[idx] = 250;
          cloudImg.data[idx + 1] = 252;
          cloudImg.data[idx + 2] = 255;
          cloudImg.data[idx + 3] = Math.round(alpha * 212);
        }
      } else if (id === 'mars' && craterField) {
        const albedo = fbm3(nx * 2.7, ny * 2.7, nz * 2.7, 131, 3);
        const fine = valueNoise3(nx * 11.5, ny * 11.5, nz * 11.5, 139);
        const heightDelta = craterField.heightBuf[pIdx];
        const canyonDist = Math.abs(ny - 0.04) + Math.abs(Math.atan2(nz, nx) - 0.8) * 0.22;
        const canyon = canyonDist < 0.14 ? (1 - canyonDist / 0.14) * 0.38 : 0;
        const omDist = Math.hypot(nx - 0.58, ny - 0.31, nz + 0.74);
        const olympus = omDist < 0.16 ? (1 - omDist / 0.16) * 0.34 : 0;
        const polarCap = smooth(clamp01((absLat - 0.83 + (albedo - 0.5) * 0.09) / 0.08));

        const darkBasalt = clamp01((albedo - 0.34) * 2.25);
        r = lerp(112, 214, darkBasalt) - canyon * 52 + fine * 18;
        g = lerp(52, 108, darkBasalt) - canyon * 26 + fine * 10;
        b = lerp(34, 62, darkBasalt) + fine * 5;

        r = lerp(r, 240, polarCap);
        g = lerp(g, 242, polarCap);
        b = lerp(b, 246, polarCap);

        const h = clamp01(0.5 + albedo * 0.28 + heightDelta * 0.65 - canyon + olympus);
        bumpVal = Math.round(h * 255);
        roughVal = Math.round(lerp(202, 246, fine));
      } else if (id === 'jupiter') {
        const turb = fbm3(nx * 3.8, ny * 6.8, nz * 3.8, 173, 3);
        const eddy = fbm3(nx * 10.0 + turb * 0.85, ny * 15.0, nz * 10.0 + turb * 0.85, 181, 2);
        const latBand = ny * 15.0 + (turb - 0.5) * 2.1 + (eddy - 0.5) * 0.85;
        const wave = Math.sin(latBand * Math.PI);
        const subWave = Math.cos(latBand * Math.PI * 2.2 + eddy * 1.4);
        const belt = clamp01(0.5 + 0.42 * wave + 0.12 * subWave);

        r = lerp(164, 240, belt) + (eddy - 0.5) * 32;
        g = lerp(108, 216, belt) + (eddy - 0.5) * 26;
        b = lerp(70, 178, belt) + (eddy - 0.5) * 20;

        const polarHaze = smooth(clamp01((absLat - 0.76) / 0.24));
        r = lerp(r, 128, polarHaze * 0.55);
        g = lerp(g, 118, polarHaze * 0.55);
        b = lerp(b, 106, polarHaze * 0.55);

        const grsLat = (lat + 0.38) / 0.135;
        let dLon = lon - 2.3;
        if (dLon > Math.PI) dLon -= Math.PI * 2;
        if (dLon < -Math.PI) dLon += Math.PI * 2;
        const grsLon = dLon / 0.3;
        const grsDist = Math.hypot(grsLat, grsLon);
        if (grsDist < 1.18) {
          const spotMask = smooth(clamp01(1 - grsDist / 1.18));
          const swirlRing = 0.5 + 0.5 * Math.sin(grsDist * 11 + turb * 3.5);
          r = lerp(r, lerp(194, 230, swirlRing), spotMask * 0.92);
          g = lerp(g, lerp(72, 118, swirlRing), spotMask * 0.92);
          b = lerp(b, lerp(44, 74, swirlRing), spotMask * 0.92);
        }
        bumpVal = Math.round(clamp01(belt * 0.65 + eddy * 0.35) * 255);
      } else if (id === 'saturn') {
        const turb = fbm3(nx * 3.4, ny * 9.0, nz * 3.4, 211, 2);
        const band = 0.5 + 0.5 * Math.sin((ny * 16.5 + (turb - 0.5) * 0.9) * Math.PI);
        const fineBand = 0.5 + 0.5 * Math.cos((ny * 34.0 + turb) * Math.PI);
        const mixBand = clamp01(band * 0.72 + fineBand * 0.28);
        const polarDark = smooth(clamp01((absLat - 0.74) / 0.26));
        r = lerp(186, 238, mixBand) - polarDark * 42;
        g = lerp(158, 212, mixBand) - polarDark * 28;
        b = lerp(108, 162, mixBand) - polarDark * 10;
      } else if (id === 'uranus') {
        const haze = valueNoise3(nx * 2.5, ny * 6.5, nz * 2.5, 241);
        const band = 0.5 + 0.5 * Math.sin(ny * 8.0 + haze * 0.8);
        const polarBright = smooth(clamp01((absLat - 0.7) / 0.3));
        r = lerp(110, 162, band) + polarBright * 18;
        g = lerp(206, 238, band) + polarBright * 12;
        b = lerp(220, 246, band) + polarBright * 8;
      } else if (id === 'neptune') {
        const turb = fbm3(nx * 3.8, ny * 8.0, nz * 3.8, 269, 3);
        const band = 0.5 + 0.5 * Math.sin(ny * 11.5 + turb * 2.2);
        r = lerp(30, 68, band);
        g = lerp(70, 138, band);
        b = lerp(194, 248, band);

        const gdsLat = (lat + 0.35) / 0.14;
        let dLon = lon - 1.4;
        if (dLon > Math.PI) dLon -= Math.PI * 2;
        if (dLon < -Math.PI) dLon += Math.PI * 2;
        const gdsDist = Math.hypot(gdsLat, dLon / 0.26);
        if (gdsDist < 1.0) {
          const m = smooth(1 - gdsDist) * 0.55;
          r = lerp(r, 18, m);
          g = lerp(g, 38, m);
          b = lerp(b, 126, m);
        }

        const streak = fbm3(nx * 6.5, ny * 24.0, nz * 6.5, 277, 2);
        if (streak > 0.67 && absLat < 0.66) {
          const w = clamp01((streak - 0.67) / 0.17) * 0.72;
          r = lerp(r, 230, w);
          g = lerp(g, 242, w);
          b = lerp(b, 255, w);
        }
      } else if (id === 'pluto' && craterField) {
        const terrain = fbm3(nx * 3.6, ny * 3.6, nz * 3.6, 311, 3);
        const heightDelta = craterField.heightBuf[pIdx];
        r = lerp(124, 206, terrain);
        g = lerp(96, 184, terrain);
        b = lerp(84, 168, terrain);

        let dLon = lon - 1.7;
        if (dLon > Math.PI) dLon -= Math.PI * 2;
        if (dLon < -Math.PI) dLon += Math.PI * 2;
        const hx = dLon / 0.58;
        const hy = (lat - 0.08) / 0.42;
        const heartDist = Math.sqrt(hx * hx + Math.pow(hy - Math.sqrt(Math.abs(hx)) * 0.45, 2));
        if (heartDist < 0.72) {
          const hMask = smooth(clamp01(1 - heartDist / 0.72));
          r = lerp(r, 238, hMask * 0.9);
          g = lerp(g, 232, hMask * 0.9);
          b = lerp(b, 224, hMask * 0.9);
        }
        bumpVal = Math.round(clamp01(0.5 + terrain * 0.35 + heightDelta * 0.55) * 255);
      }

      cData[idx] = Math.max(0, Math.min(255, Math.round(r)));
      cData[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      cData[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      cData[idx + 3] = 255;

      if (bumpImg) {
        bumpImg.data[idx] = bumpVal;
        bumpImg.data[idx + 1] = bumpVal;
        bumpImg.data[idx + 2] = bumpVal;
        bumpImg.data[idx + 3] = 255;
      }

      if (roughImg) {
        roughImg.data[idx] = roughVal;
        roughImg.data[idx + 1] = roughVal;
        roughImg.data[idx + 2] = roughVal;
        roughImg.data[idx + 3] = 255;
      }
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  const result: PlanetTextureSet = {
    map: createCanvasTexture(colorCanvas, true, maxAnisotropy),
  };

  if (bumpCanvas && bumpCtx && bumpImg) {
    bumpCtx.putImageData(bumpImg, 0, 0);
    result.bumpMap = createCanvasTexture(bumpCanvas, false, maxAnisotropy);
  }
  if (roughCanvas && roughCtx && roughImg) {
    roughCtx.putImageData(roughImg, 0, 0);
    result.roughnessMap = createCanvasTexture(roughCanvas, false, maxAnisotropy);
  }
  if (nightCanvas && nightCtx && nightImg) {
    nightCtx.putImageData(nightImg, 0, 0);
    result.nightMap = createCanvasTexture(nightCanvas, true, maxAnisotropy);
  }
  if (cloudCanvas && cloudCtx && cloudImg) {
    cloudCtx.putImageData(cloudImg, 0, 0);
    result.cloudMap = createCanvasTexture(cloudCanvas, true, maxAnisotropy);
  }

  return result;
}

export function createMoonTextureSet(maxAnisotropy: number): MoonTextureSet {
  const width = 384;
  const height = 192;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const colorCtx = colorCanvas.getContext('2d')!;
  const colorImg = colorCtx.createImageData(width, height);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(width, height);

  const craters = rasterizeCraters(makeCraters(52, 521, 0.038, 0.24, 5), width, height);

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const lat = (0.5 - v) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    for (let x = 0; x < width; x++) {
      const lon = (x / width) * Math.PI * 2;
      const nx = Math.cos(lon) * cosLat;
      const ny = sinLat;
      const nz = Math.sin(lon) * cosLat;
      const pIdx = y * width + x;

      const mareField = fbm3(nx * 2.1, ny * 2.1, nz * 2.1, 523, 3);
      const micro = valueNoise3(nx * 14.0, ny * 14.0, nz * 14.0, 541);
      const heightDelta = craters.heightBuf[pIdx];
      const ejecta = craters.ejectaBuf[pIdx];

      const mariaMask = smooth(clamp01((mareField - 0.36) / 0.28));
      const baseTone = lerp(64, 184, mariaMask) * (0.85 + micro * 0.28);
      const h = clamp01(mariaMask * 0.45 + micro * 0.25 + heightDelta * 0.65 + 0.25);
      const shade = Math.max(42, Math.min(242, Math.round(baseTone + heightDelta * 62 + ejecta * 68)));

      const idx = pIdx * 4;
      colorImg.data[idx] = shade;
      colorImg.data[idx + 1] = shade;
      colorImg.data[idx + 2] = Math.min(255, Math.round(shade * 1.02));
      colorImg.data[idx + 3] = 255;

      const bVal = Math.round(clamp01(h + ejecta * 0.15) * 255);
      bumpImg.data[idx] = bVal;
      bumpImg.data[idx + 1] = bVal;
      bumpImg.data[idx + 2] = bVal;
      bumpImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  return {
    map: createCanvasTexture(colorCanvas, true, maxAnisotropy),
    bumpMap: createCanvasTexture(bumpCanvas, false, maxAnisotropy),
  };
}

export function createRingTexture(
  style: 'saturn' | 'uranus' | 'jupiter' | 'neptune',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const width = 768;
  const height = 4;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);

  for (let x = 0; x < width; x++) {
    const u = x / (width - 1);
    let r = 224;
    let g = 210;
    let b = 184;
    let alpha = 0;

    if (style === 'saturn') {
      const fine = 0.8 + 0.2 * Math.sin(u * 260) * Math.cos(u * 93);
      const microBand = 0.9 + 0.1 * Math.sin(u * 520);
      const ringlet = fine * microBand;
      if (u < 0.21) {
        alpha = smooth(u / 0.08) * 0.28 * ringlet;
        r = 166;
        g = 156;
        b = 142;
      } else if (u < 0.56) {
        const edge = smooth(clamp01((u - 0.21) / 0.03)) * smooth(clamp01((0.56 - u) / 0.015));
        alpha = lerp(0.72, 0.98, ringlet) * edge;
        r = lerp(218, 248, ringlet);
        g = lerp(206, 236, ringlet);
        b = lerp(182, 214, ringlet);
      } else if (u < 0.625) {
        alpha = 0.025;
      } else if (u < 0.91) {
        const enckeGap = Math.abs(u - 0.84) < 0.011 ? 0.06 : 1.0;
        const keelerGap = Math.abs(u - 0.895) < 0.005 ? 0.15 : 1.0;
        const edge = smooth(clamp01((u - 0.625) / 0.018)) * smooth(clamp01((0.91 - u) / 0.025));
        alpha = 0.72 * ringlet * edge * enckeGap * keelerGap;
        r = 216;
        g = 204;
        b = 182;
      } else if (u > 0.942 && u < 0.968) {
        alpha = 0.42;
        r = 228;
        g = 218;
        b = 198;
      }
    } else if (style === 'uranus') {
      const band1 = Math.exp(-Math.pow((u - 0.35) / 0.04, 2));
      const band2 = Math.exp(-Math.pow((u - 0.62) / 0.035, 2));
      const band3 = Math.exp(-Math.pow((u - 0.86) / 0.045, 2));
      alpha = clamp01(band1 * 0.22 + band2 * 0.26 + band3 * 0.44) * 0.72;
      r = 164;
      g = 226;
      b = 240;
    } else if (style === 'jupiter') {
      const gossamer = Math.sin(u * Math.PI);
      alpha = gossamer * 0.12;
      r = 198;
      g = 156;
      b = 112;
    } else if (style === 'neptune') {
      const arc1 = Math.exp(-Math.pow((u - 0.44) / 0.05, 2));
      const arc2 = Math.exp(-Math.pow((u - 0.78) / 0.04, 2));
      alpha = (arc1 * 0.18 + arc2 * 0.24) * 0.8;
      r = 126;
      g = 172;
      b = 240;
    }

    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      img.data[idx] = Math.round(r);
      img.data[idx + 1] = Math.round(g);
      img.data[idx + 2] = Math.round(b);
      img.data[idx + 3] = Math.round(clamp01(alpha) * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

// Computes smooth nebula clouds at 512x256 and composites onto 1024x512 with crisp pinpoint stars (<25ms)
export function createMilkyWayBackdropTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const nebW = 512;
  const nebH = 256;
  const nebCanvas = document.createElement('canvas');
  nebCanvas.width = nebW;
  nebCanvas.height = nebH;
  const nebCtx = nebCanvas.getContext('2d')!;
  const img = nebCtx.createImageData(nebW, nebH);

  for (let y = 0; y < nebH; y++) {
    const v = y / (nebH - 1);
    const lat = (0.5 - v) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);

    for (let x = 0; x < nebW; x++) {
      const lon = (x / nebW) * Math.PI * 2;
      const nx = Math.cos(lon) * cosLat;
      const ny = sinLat;
      const nz = Math.sin(lon) * cosLat;

      const galacticCoord = ny * 0.62 + nx * 0.52 - nz * 0.58;
      const band = Math.exp(-Math.pow(galacticCoord / 0.34, 2));
      const wideHaze = Math.exp(-Math.pow(galacticCoord / 0.72, 2));

      const cloud = fbm3(nx * 3.8, ny * 3.8, nz * 3.8, 701, 3);
      const fineDust = fbm3(nx * 9.0, ny * 9.0, nz * 9.0, 709, 2);
      const warmCoreMask = clamp01(1.0 - Math.abs(galacticCoord) * 3.2) * cloud;
      const darkRift = smooth(clamp01((fineDust - 0.44) / 0.28));

      const coolDensity = wideHaze * clamp01(cloud * 1.15 - darkRift * 0.48);
      const warmDensity = band * warmCoreMask * clamp01(1.1 - darkRift * 0.72);

      const baseR = 2 + coolDensity * 18 + warmDensity * 68;
      const baseG = 3 + coolDensity * 30 + warmDensity * 48;
      const baseB = 6 + coolDensity * 58 + warmDensity * 26;

      const idx = (y * nebW + x) * 4;
      img.data[idx] = Math.min(255, Math.round(baseR));
      img.data[idx + 1] = Math.min(255, Math.round(baseG));
      img.data[idx + 2] = Math.min(255, Math.round(baseB));
      img.data[idx + 3] = 255;
    }
  }
  nebCtx.putImageData(img, 0, 0);

  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(nebCanvas, 0, 0, width, height);

  for (let i = 0; i < 2400; i++) {
    const sx = Math.floor(hash3(i, 11, 23, 881) * width);
    const sy = Math.floor(hash3(i, 19, 31, 883) * height);
    const lum = 0.25 + Math.pow(hash3(i, 29, 43, 887), 2.2) * 0.75;
    const temp = hash3(i, 37, 53, 893);
    const r = Math.round((temp > 0.65 ? 255 : temp < 0.3 ? 190 : 235) * lum);
    const g = Math.round((temp > 0.65 ? 228 : temp < 0.3 ? 216 : 240) * lum);
    const b = Math.round((temp > 0.65 ? 185 : 255) * lum);
    ctx.fillStyle = `rgba(${r},${g},${b},${(0.45 + lum * 0.55).toFixed(2)})`;
    const size = lum > 0.85 ? 1.5 : 1.0;
    ctx.fillRect(sx, sy, size, size);
  }

  return createCanvasTexture(canvas, true, maxAnisotropy);
}

export function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.88)');
  grad.addColorStop(0.52, 'rgba(210,228,255,0.22)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createDiffractionStarTexture(): THREE.CanvasTexture {
  const size = 64;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.6);
  core.addColorStop(0.0, 'rgba(255,255,255,1)');
  core.addColorStop(0.18, 'rgba(255,252,240,0.85)');
  core.addColorStop(0.48, 'rgba(195,220,255,0.18)');
  core.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  const drawSpike = (horizontal: boolean) => {
    const g = horizontal
      ? ctx.createLinearGradient(0, half, size, half)
      : ctx.createLinearGradient(half, 0, half, size);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.35, 'rgba(235,244,255,0.22)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.65, 'rgba(235,244,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    if (horizontal) {
      ctx.fillRect(0, half - 1, size, 2);
    } else {
      ctx.fillRect(half - 1, 0, 2, size);
    }
  };
  drawSpike(true);
  drawSpike(false);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSunGlowTexture(innerLayer = true): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  if (innerLayer) {
    grad.addColorStop(0.0, 'rgba(255, 252, 232, 0.98)');
    grad.addColorStop(0.24, 'rgba(255, 214, 110, 0.82)');
    grad.addColorStop(0.42, 'rgba(255, 138, 30, 0.44)');
    grad.addColorStop(0.68, 'rgba(234, 82, 12, 0.14)');
    grad.addColorStop(1.0, 'rgba(180, 45, 5, 0)');
  } else {
    grad.addColorStop(0.0, 'rgba(255, 224, 145, 0.62)');
    grad.addColorStop(0.3, 'rgba(251, 146, 40, 0.28)');
    grad.addColorStop(0.62, 'rgba(217, 78, 12, 0.08)');
    grad.addColorStop(1.0, 'rgba(120, 30, 5, 0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(half, half);
  const rayCount = innerLayer ? 32 : 18;
  for (let i = 0; i < rayCount; i++) {
    const ang = (i / rayCount) * Math.PI * 2 + hash3(i, 7, 19, 991) * 0.18;
    const len =
      half *
      (innerLayer
        ? 0.58 + hash3(i, 3, 29, 997) * 0.36
        : 0.72 + hash3(i, 5, 31, 997) * 0.24);
    const widthRad = innerLayer ? 0.035 : 0.055;
    ctx.rotate(ang);
    const rg = ctx.createLinearGradient(0, 0, len, 0);
    rg.addColorStop(0.18, 'rgba(255, 220, 140, 0.14)');
    rg.addColorStop(0.55, 'rgba(255, 148, 42, 0.06)');
    rg.addColorStop(1.0, 'rgba(255, 110, 15, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, -len * widthRad);
    ctx.lineTo(len, len * widthRad);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-ang);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Fast 3-octave animated procedural plasma photosphere shader for The Sun
export function createSunMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vNormalPos = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbmFast(vec3 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p = p * 2.15 + vec3(1.7, 9.2, 4.3);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 drift = vec3(uTime * 0.035, -uTime * 0.022, uTime * 0.028);
        float gran = fbmFast(vNormalPos * 5.6 + drift);
        float fineCells = noise(vNormalPos * 18.0 - drift * 1.8);
        float ridges = 1.0 - abs(noise(vNormalPos * 11.5 + gran * 2.2) * 2.0 - 1.0);
        float plasma = clamp(gran * 0.52 + fineCells * 0.28 + ridges * ridges * 0.30, 0.0, 1.0);

        float spotField = noise(vNormalPos * 4.8 + drift * 0.3);
        float sunspot = smoothstep(0.20, 0.11, spotField);

        vec3 crimsonEdge = vec3(0.88, 0.22, 0.02);
        vec3 moltenOrange = vec3(1.00, 0.48, 0.06);
        vec3 solarGold = vec3(1.00, 0.80, 0.24);
        vec3 whiteHot = vec3(1.00, 0.98, 0.86);

        vec3 col = mix(crimsonEdge, moltenOrange, smoothstep(0.14, 0.48, plasma));
        col = mix(col, solarGold, smoothstep(0.45, 0.78, plasma));
        col = mix(col, whiteHot, smoothstep(0.76, 0.98, plasma));
        col = mix(col, vec3(0.32, 0.08, 0.01), sunspot * 0.72);

        float ndotv = clamp(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0);
        float limb = pow(ndotv, 0.46);
        float rimChromosphere = pow(1.0 - ndotv, 3.2);
        col *= mix(0.68, 1.32, limb);
        col += vec3(1.0, 0.46, 0.08) * rimChromosphere * 0.55;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createSunCoronaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#FF8A1E') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float rim = clamp(dot(-normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
        float glow = pow(1.0 - rim, 2.2) * 0.95;
        gl_FragColor = vec4(uColor, glow);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export function createAtmosphereMaterial(
  hexColor: string,
  intensity = 0.55
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uIntensity: { value: intensity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);

        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        float fresnel = pow(clamp(0.72 - dot(-normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0), 3.0);
        vec3 sunDir = normalize(-vWorldPos);
        float dayBias = clamp(dot(normalize(vWorldNormal), sunDir) * 0.78 + 0.34, 0.05, 1.0);
        float alpha = fresnel * uIntensity * dayBias;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export function applyDayNightEmissiveMask(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPlanetWorldPos;
        varying vec3 vPlanetWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vPlanetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vPlanetWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPlanetWorldPos;
        varying vec3 vPlanetWorldNormal;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 toSun = normalize(-vPlanetWorldPos);
        float sunLightDot = dot(normalize(vPlanetWorldNormal), toSun);
        float nightMask = smoothstep(0.14, -0.22, sunLightDot);
        totalEmissiveRadiance *= nightMask;`
      );
  };
  material.customProgramCacheKey = () => 'earth-day-night-city-lights-v1';
}
