import * as THREE from 'three';

function finishCanvasTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  tracker?: THREE.Texture[],
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  if (tracker) tracker.push(tex);
  return tex;
}

/**
 * Calibrated dark slate optical/physics lab bench floor (albedo + bump + roughness)
 */
export function createLabBenchTextures(maxAnisotropy: number, tracker?: THREE.Texture[]) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  cCtx.fillStyle = '#0c121e';
  cCtx.fillRect(0, 0, size, size);

  // Subtle composite slate grain
  for (let i = 0; i < 1800; i++) {
    const x = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = Math.abs(Math.sin(i * 78.233) * 19341.123) % 1;
    const w = 1 + (i % 4);
    cCtx.fillStyle = i % 2 === 0 ? 'rgba(30, 41, 59, 0.38)' : 'rgba(6, 10, 18, 0.42)';
    cCtx.fillRect(x * size, y * size, w, w);
  }

  // Brushed horizontal micro-grain
  for (let y = 0; y < size; y += 3) {
    cCtx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.04)';
    cCtx.fillRect(0, y, size, 1);
  }

  // Optical breadboard mounting hole dimples & calibration lines
  cCtx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  cCtx.lineWidth = 1;
  const step = 64;
  for (let p = 0; p < size; p += step) {
    cCtx.beginPath();
    cCtx.moveTo(p, 0);
    cCtx.lineTo(p, size);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(0, p);
    cCtx.lineTo(size, p);
    cCtx.stroke();
  }

  for (let gy = step / 2; gy < size; gy += step) {
    for (let gx = step / 2; gx < size; gx += step) {
      cCtx.beginPath();
      cCtx.arc(gx, gy, 3.2, 0, Math.PI * 2);
      cCtx.fillStyle = '#05080f';
      cCtx.fill();
      cCtx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      cCtx.lineWidth = 1;
      cCtx.stroke();
    }
  }

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#b8b8b8';
  rCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const x = Math.abs(Math.sin(i * 19.3) * 9123) % 1;
    const y = Math.abs(Math.cos(i * 41.7) * 7411) % 1;
    rCtx.fillStyle = i % 2 === 0 ? '#969696' : '#d2d2d2';
    rCtx.fillRect(x * size, y * size, 6, 3);
  }

  return {
    map: finishCanvasTexture(colorCanvas, true, maxAnisotropy, tracker, 6, 6),
    roughnessMap: finishCanvasTexture(roughCanvas, false, maxAnisotropy, tracker, 6, 6),
  };
}

/**
 * Brushed stainless/anodized circular clinical microscope stage for Biology 3D
 */
export function createMicroscopeStageTextures(maxAnisotropy: number, tracker?: THREE.Texture[]) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, '#1e293b');
  grad.addColorStop(0.55, '#131b2c');
  grad.addColorStop(1, '#090e18');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Concentric calibration rings & degree ticks
  const radii = [70, 130, 190, 236];
  radii.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 3 ? 'rgba(34, 197, 94, 0.25)' : 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = idx === 3 ? 2 : 1;
    ctx.stroke();
  });

  // Subtle crosshairs
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(size / 2, 24);
  ctx.lineTo(size / 2, size - 24);
  ctx.moveTo(24, size / 2);
  ctx.lineTo(size - 24, size / 2);
  ctx.stroke();

  return {
    map: finishCanvasTexture(canvas, true, maxAnisotropy, tracker, 1, 1),
  };
}

/**
 * Anisotropic brushed steel / chrome / brass grain (albedo + bump)
 */
export function createBrushedMetalTextures(
  baseHex: string,
  highlightHex: string,
  maxAnisotropy: number,
  tracker?: THREE.Texture[],
  repeatX = 1,
  repeatY = 1
) {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;
  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const t = Math.abs(Math.sin(y * 12.71 + 0.3) * 43758.5453) % 1;
    cCtx.fillStyle = t > 0.55 ? highlightHex : 'rgba(0,0,0,0.12)';
    cCtx.globalAlpha = 0.18 + t * 0.18;
    cCtx.fillRect(0, y, size, 1);

    const g = Math.round(95 + t * 85);
    bCtx.fillStyle = `rgb(${g},${g},${g})`;
    bCtx.fillRect(0, y, size, 1);
  }
  cCtx.globalAlpha = 1;

  return {
    map: finishCanvasTexture(cCanvas, true, maxAnisotropy, tracker, repeatX, repeatY),
    bumpMap: finishCanvasTexture(bCanvas, false, maxAnisotropy, tracker, repeatX, repeatY),
  };
}

/**
 * Warm oak/maple laboratory physics crate texture with mitered plank grain
 */
export function createWoodCrateTextures(maxAnisotropy: number, tracker?: THREE.Texture[]) {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  cCtx.fillStyle = '#c28543';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  // Flowing timber fibers
  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.08) * 14;
    const tone = (Math.sin(y * 0.23) + 1) * 0.5;
    cCtx.strokeStyle = tone > 0.5 ? 'rgba(92, 52, 18, 0.28)' : 'rgba(235, 186, 120, 0.25)';
    cCtx.lineWidth = 1.6;
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y);
    cCtx.stroke();

    bCtx.strokeStyle = tone > 0.5 ? '#555555' : '#b8b8b8';
    bCtx.lineWidth = 1.5;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(size, y);
    bCtx.stroke();
  }

  // Beveled edge border frame
  cCtx.strokeStyle = 'rgba(72, 38, 14, 0.65)';
  cCtx.lineWidth = 14;
  cCtx.strokeRect(7, 7, size - 14, size - 14);
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 12;
  bCtx.strokeRect(6, 6, size - 12, size - 12);

  return {
    map: finishCanvasTexture(cCanvas, true, maxAnisotropy, tracker),
    bumpMap: finishCanvasTexture(bCanvas, false, maxAnisotropy, tracker),
  };
}

/**
 * High-friction calibrated anodized aluminum/basalt ramp track
 */
export function createRampTrackTextures(maxAnisotropy: number, tracker?: THREE.Texture[]) {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#253143';
  ctx.fillRect(0, 0, w, h);

  // Matte stone grit
  for (let i = 0; i < 1200; i++) {
    const x = Math.abs(Math.sin(i * 15.7) * 8191) % 1;
    const y = Math.abs(Math.cos(i * 29.3) * 6133) % 1;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(x * w, y * h, 2, 2);
  }

  // Edge metric tick marks along the ramp
  ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
  for (let x = 16; x < w - 16; x += 16) {
    const tickH = x % 64 === 0 ? 14 : 7;
    ctx.fillRect(x, 0, 2, tickH);
    ctx.fillRect(x, h - tickH, 2, tickH);
  }

  return {
    map: finishCanvasTexture(canvas, true, maxAnisotropy, tracker, 1, 1),
  };
}

/**
 * Wound copper wire texture for solenoid coils
 */
export function createCopperWindingTexture(maxAnisotropy: number, tracker?: THREE.Texture[]) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b45309';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    const g = ctx.createLinearGradient(0, y, 0, y + 8);
    g.addColorStop(0, '#78350f');
    g.addColorStop(0.45, '#f59e0b');
    g.addColorStop(0.65, '#fbbf24');
    g.addColorStop(1, '#78350f');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, size, 8);
  }

  return {
    map: finishCanvasTexture(canvas, true, maxAnisotropy, tracker, 4, 2),
  };
}

/**
 * Enable crisp shadow casting and receiving across an entire 3D group hierarchy
 */
export function applyShadowsToHierarchy(root: THREE.Object3D, enabled: boolean): void {
  if (!enabled) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const isTransparent = Array.isArray(mat)
      ? mat.some((m) => m.transparent)
      : Boolean(mat && 'transparent' in mat && mat.transparent);
    if (!isTransparent) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
}
