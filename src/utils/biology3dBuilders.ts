import * as THREE from 'three';

export type BioAnatomyLayer = 'skin' | 'skeleton' | 'muscles' | 'organs' | 'vessels' | 'nervous';

export interface Bio3DRuntime {
  partGroups: Map<string, THREE.Object3D[]>;
  layerGroups: Map<BioAnatomyLayer, THREE.Object3D[]>;
  baseOffsets: Map<THREE.Object3D, THREE.Vector3>;
  textures: THREE.Texture[];
  anim: Record<string, any>;
  lowPower?: boolean;
}

function makeBioMat(
  params: THREE.MeshPhysicalMaterialParameters,
  lowPower: boolean
): THREE.MeshStandardMaterial {
  if (lowPower) {
    const {
      clearcoat: _c,
      clearcoatRoughness: _cr,
      sheen: _s,
      sheenColor: _sc,
      transmission: _t,
      ior: _ior,
      thickness: _th,
      attenuationColor: _ac,
      ...stdParams
    } = params;
    return new THREE.MeshStandardMaterial(stdParams);
  }
  return new THREE.MeshPhysicalMaterial(params);
}

function tagBioLayer(runtime: Bio3DRuntime, layer: BioAnatomyLayer, obj: THREE.Object3D) {
  const list = runtime.layerGroups.get(layer) || [];
  list.push(obj);
  runtime.layerGroups.set(layer, list);
}

export function applyBioAnatomyLayers(
  runtime: Bio3DRuntime | null,
  visibleLayers: Record<BioAnatomyLayer, boolean>
) {
  if (!runtime) return;
  runtime.layerGroups.forEach((objs, layer) => {
    const visible = visibleLayers[layer] ?? true;
    objs.forEach((obj) => {
      obj.visible = visible;
    });
  });
}

/** Recursively tag every mesh in an Object3D subtree with a biology part ID */
function tagBioPart(
  root: THREE.Group,
  runtime: Bio3DRuntime,
  partId: string,
  obj: THREE.Object3D,
  explodeDir?: THREE.Vector3
) {
  const allowShadows = !runtime.lowPower;
  obj.traverse((child) => {
    child.userData.bioPartId = partId;
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = allowShadows;
      child.receiveShadow = allowShadows;
    }
  });
  const list = runtime.partGroups.get(partId) || [];
  list.push(obj);
  runtime.partGroups.set(partId, list);
  if (explodeDir) {
    runtime.baseOffsets.set(obj, obj.position.clone());
    obj.userData.explodeVec = explodeDir.clone();
  }
  root.add(obj);
}

/** Update highlight emissive state (selected + hovered) and explode offset cleanly */
export function applyBio3DState(
  runtime: Bio3DRuntime,
  selectedPartId: string | null,
  explodeAmount: number,
  hoveredPartId: string | null = null
) {
  runtime.partGroups.forEach((objs, partId) => {
    const isSel = partId === selectedPartId;
    const isHover = partId === hoveredPartId && !isSel;
    objs.forEach((obj) => {
      const basePos = runtime.baseOffsets.get(obj);
      const expVec = obj.userData.explodeVec as THREE.Vector3 | undefined;
      if (basePos && expVec && !obj.userData.skipExplode) {
        obj.position.set(
          basePos.x + expVec.x * explodeAmount,
          basePos.y + expVec.y * explodeAmount,
          basePos.z + expVec.z * explodeAmount
        );
      }
      obj.traverse((child: any) => {
        if (child.isMesh && child.material && 'emissive' in child.material) {
          if (child.userData.baseEmissive === undefined) {
            child.userData.baseEmissive = child.material.emissive.getHex();
            child.userData.baseEmissiveIntensity = child.material.emissiveIntensity ?? 0.08;
          }
          if (isSel) {
            child.material.emissive.setHex(0x22c55e);
            child.material.emissiveIntensity = 0.42;
          } else if (isHover) {
            child.material.emissive.setHex(0x38bdf8);
            child.material.emissiveIntensity = 0.28;
          } else {
            child.material.emissive.setHex(child.userData.baseEmissive);
            child.material.emissiveIntensity = child.userData.baseEmissiveIntensity;
          }
        }
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Procedural Anatomical Canvas Textures (Cached for Fast Zero-Hitch Switching)
// ---------------------------------------------------------------------------
const proceduralTextureCache = new Map<string, THREE.CanvasTexture>();

function makeProceduralTexture(
  runtime: Bio3DRuntime,
  size: number,
  drawFn: (ctx: CanvasRenderingContext2D, s: number) => void,
  isColor = true,
  repeatX = 1,
  repeatY = 1,
  cacheKey?: string
): THREE.CanvasTexture {
  if (cacheKey && proceduralTextureCache.has(cacheKey)) {
    return proceduralTextureCache.get(cacheKey)!;
  }
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  if (cacheKey) {
    proceduralTextureCache.set(cacheKey, tex);
  } else {
    runtime.textures.push(tex);
  }
  return tex;
}

function createSkinTextures(runtime: Bio3DRuntime) {
  const colorMap = makeProceduralTexture(
    runtime,
    256,
    (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, s, s);
      grad.addColorStop(0, '#e6b89c');
      grad.addColorStop(0.5, '#d9a487');
      grad.addColorStop(1, '#c99172');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      // Subtle organic pore & dermal micro-variation
      for (let i = 0; i < 420; i++) {
        const px = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
        const py = Math.abs(Math.cos(i * 78.233) * 19341.123) % 1;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 224, 205, 0.14)' : 'rgba(130, 72, 48, 0.08)';
        ctx.fillRect(px * s, py * s, 2, 2);
      }
    },
    true,
    2,
    2,
    'skin_color_256'
  );
  return { colorMap };
}

function createSkullBoneTextures(runtime: Bio3DRuntime) {
  const colorMap = makeProceduralTexture(
    runtime,
    256,
    (ctx, s) => {
      ctx.fillStyle = '#f2ead9';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 220; i++) {
        const x = Math.abs(Math.sin(i * 17.3) * 8191) % 1;
        const y = Math.abs(Math.cos(i * 43.1) * 5119) % 1;
        ctx.fillStyle = 'rgba(165, 145, 118, 0.16)';
        ctx.fillRect(x * s, y * s, 2, 2);
      }
      // Subtle cranial suture serrations across upper vault
      ctx.strokeStyle = 'rgba(120, 102, 82, 0.38)';
      ctx.lineWidth = 1.4;
      [0.34, 0.68].forEach((row) => {
        ctx.beginPath();
        for (let x = 0; x <= s; x += 4) {
          const y = row * s + Math.sin(x * 0.45) * 2.5 + Math.cos(x * 1.1) * 1.2;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      });
    },
    true,
    1,
    1,
    'skull_color_256'
  );
  return { colorMap };
}

function createBoneTextures(runtime: Bio3DRuntime) {
  const colorMap = makeProceduralTexture(
    runtime,
    512,
    (ctx, s) => {
      ctx.fillStyle = '#efe7d6';
      ctx.fillRect(0, 0, s, s);
      // Subtle vertical osteon/lamellae bone grain
      for (let i = 0; i < 240; i++) {
        const x = (i * 29) % s;
        const w = 1 + (i % 3);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(214, 198, 170, 0.36)' : 'rgba(255, 252, 245, 0.36)';
        ctx.fillRect(x, 0, w, s);
      }
      // Mineral speckles & vascular nutrient pores
      for (let i = 0; i < 650; i++) {
        const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
        const y = (Math.sin(i * 78.233) * 19341.123) % 1;
        ctx.fillStyle = 'rgba(170, 150, 120, 0.18)';
        ctx.fillRect(Math.abs(x) * s, Math.abs(y) * s, 2, 3);
      }
    },
    true,
    1,
    1,
    'bone_color_512'
  );
  const bumpMap = makeProceduralTexture(
    runtime,
    512,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 300; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(205,205,205,0.3)' : 'rgba(55,55,55,0.28)';
        ctx.fillRect((i * 19) % s, 0, 2, s);
      }
    },
    false,
    1,
    1,
    'bone_bump_512'
  );
  return { colorMap, bumpMap };
}

function createSpongyBoneTexture(runtime: Bio3DRuntime) {
  const colorMap = makeProceduralTexture(
    runtime,
    256,
    (ctx, s) => {
      ctx.fillStyle = '#991b2e';
      ctx.fillRect(0, 0, s, s);
      // Trabecular ivory pores
      for (let i = 0; i < 260; i++) {
        const px = Math.abs(Math.sin(i * 19.3) * 9123) % s;
        const py = Math.abs(Math.cos(i * 41.7) * 7411) % s;
        const r = 3 + (i % 6);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = i % 3 === 0 ? '#7f1d1d' : '#be123c';
        ctx.fill();
        ctx.strokeStyle = '#f3e5d8';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    },
    true,
    1,
    1,
    'spongy_bone_color_256'
  );
  const bumpMap = makeProceduralTexture(
    runtime,
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d0d0d0';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 260; i++) {
        const px = Math.abs(Math.sin(i * 19.3) * 9123) % s;
        const py = Math.abs(Math.cos(i * 41.7) * 7411) % s;
        const r = 3 + (i % 6);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = '#262626';
        ctx.fill();
      }
    },
    false,
    1,
    1,
    'spongy_bone_bump_256'
  );
  return { colorMap, bumpMap };
}

function createMuscleStriationTextures(runtime: Bio3DRuntime, baseHex = '#9e1c24', fiberHex = '#d94848') {
  const colorMap = makeProceduralTexture(
    runtime,
    512,
    (ctx, s) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 160; i++) {
        const x = (i / 160) * s;
        ctx.strokeStyle = i % 3 === 0 ? fiberHex : 'rgba(85, 10, 16, 0.58)';
        ctx.lineWidth = i % 4 === 0 ? 3.2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 6, s * 0.33, x - 6, s * 0.66, x, s);
        ctx.stroke();
      }
      // Delicate silver-white perimysium connective threads
      for (let i = 0; i < 24; i++) {
        const x = (i / 24) * s + 8;
        ctx.strokeStyle = 'rgba(255, 228, 228, 0.18)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 4, s);
        ctx.stroke();
      }
    },
    true,
    2,
    1,
    `muscle_color_${baseHex}_${fiberHex}`
  );

  const bumpMap = makeProceduralTexture(
    runtime,
    512,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 130; i++) {
        const x = (i / 130) * s;
        ctx.strokeStyle = i % 2 === 0 ? '#dfdfdf' : '#323232';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, s);
        ctx.stroke();
      }
    },
    false,
    2,
    1,
    'muscle_bump_512'
  );

  return { colorMap, bumpMap };
}

function createLungTissueTexture(runtime: Bio3DRuntime) {
  const colorMap = makeProceduralTexture(
    runtime,
    512,
    (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, s, s);
      grad.addColorStop(0, '#f3a4b0');
      grad.addColorStop(0.5, '#e27c8d');
      grad.addColorStop(1, '#c85a70');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      // Polygonal secondary pulmonary lobule marbling
      ctx.strokeStyle = 'rgba(130, 38, 60, 0.25)';
      ctx.lineWidth = 1.8;
      const step = 48;
      for (let y = 0; y <= s; y += step) {
        for (let x = 0; x <= s; x += step) {
          const jx = x + Math.sin(y * 0.13 + x) * 8;
          const jy = y + Math.cos(x * 0.17 + y) * 8;
          ctx.strokeRect(jx, jy, step * 0.9, step * 0.9);
        }
      }
      // Fine pleural capillary tracery
      for (let i = 0; i < 65; i++) {
        const sx = (i * 73) % s;
        const sy = (i * 117) % s;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(200, 30, 50, 0.24)' : 'rgba(56, 110, 190, 0.20)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + 20, sy - 12, sx + 38, sy + 14);
        ctx.stroke();
      }
    },
    true,
    1,
    1,
    'lung_color_512'
  );
  const bumpMap = makeProceduralTexture(
    runtime,
    512,
    (ctx, s) => {
      ctx.fillStyle = '#909090';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#383838';
      ctx.lineWidth = 2.6;
      for (let y = 0; y < s; y += 44) {
        for (let x = 0; x < s; x += 44) {
          ctx.strokeRect(x + Math.sin(y) * 5, y + Math.cos(x) * 5, 38, 38);
        }
      }
    },
    false,
    1,
    1,
    'lung_bump_512'
  );
  return { colorMap, bumpMap };
}

function createBrainCortexTexture(runtime: Bio3DRuntime) {
  const colorMap = makeProceduralTexture(
    runtime,
    512,
    (ctx, s) => {
      ctx.fillStyle = '#eab2b6';
      ctx.fillRect(0, 0, s, s);
      // Sulci grooves (darker rose curves) + gyri highlights + pia mater fine vessels
      for (let i = 0; i < 95; i++) {
        const x = (i * 49) % s;
        const y = (i * 89) % s;
        ctx.strokeStyle = 'rgba(138, 52, 68, 0.62)';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x + 34, y - 24, x + 52, y + 32, x + 78, y - 6);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 224, 226, 0.45)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x, y - 6);
        ctx.bezierCurveTo(x + 34, y - 30, x + 52, y + 26, x + 78, y - 12);
        ctx.stroke();
      }
    },
    true,
    1,
    1,
    'brain_color_512'
  );
  const bumpMap = makeProceduralTexture(
    runtime,
    512,
    (ctx, s) => {
      ctx.fillStyle = '#c8c8c8';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 95; i++) {
        const x = (i * 49) % s;
        const y = (i * 89) % s;
        ctx.strokeStyle = '#202020';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x + 34, y - 24, x + 52, y + 32, x + 78, y - 6);
        ctx.stroke();
      }
    },
    false,
    1,
    1,
    'brain_bump_512'
  );
  return { colorMap, bumpMap };
}

function createPetalTexture(runtime: Bio3DRuntime) {
  return makeProceduralTexture(
    runtime,
    256,
    (ctx, s) => {
      const grad = ctx.createRadialGradient(s * 0.5, s, 10, s * 0.5, s * 0.3, s);
      grad.addColorStop(0, '#fde047');
      grad.addColorStop(0.28, '#fb7185');
      grad.addColorStop(0.75, '#e11d48');
      grad.addColorStop(1, '#9f1239');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      // Fine botanical petal venation
      ctx.strokeStyle = 'rgba(255, 220, 230, 0.25)';
      ctx.lineWidth = 1.4;
      for (let i = -6; i <= 6; i++) {
        ctx.beginPath();
        ctx.moveTo(s * 0.5, s);
        ctx.quadraticCurveTo(s * 0.5 + i * 16, s * 0.5, s * 0.5 + i * 24, 0);
        ctx.stroke();
      }
    },
    true,
    1,
    1,
    'petal_color_256'
  );
}

// ---------------------------------------------------------------------------
// Organic Geometry Builders (Tubes, Variable-Radius Tubes, Vertex Displacement)
// ---------------------------------------------------------------------------
function makeTube(
  points: [number, number, number][],
  radius: number,
  color: number,
  roughness = 0.45,
  metalness = 0.06,
  tubularSegments = 28,
  radialSegments = 10,
  opacity = 1
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    transparent: opacity < 1,
    opacity,
  });
  return new THREE.Mesh(geo, mat);
}

/** Variable-radius smooth anatomical tube (ideal for haustrated colon, tapered horns, stomach) */
function makeOrganicTube(
  points: [number, number, number][],
  radiusFn: (t: number, angle: number) => number,
  tubularSegs: number,
  radialSegs: number,
  material: THREE.Material
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const P = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const r = radiusFn(t, theta);
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);
      const vx = P.x + r * (cos * N.x + sin * B.x);
      const vy = P.y + r * (cos * N.y + sin * B.y);
      const vz = P.z + r * (cos * N.z + sin * B.z);
      positions.push(vx, vy, vz);
      uvs.push(t, v);
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j;
      const b = (i + 1) * (radialSegs + 1) + j;
      const c = (i + 1) * (radialSegs + 1) + (j + 1);
      const d = i * (radialSegs + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

/** Displace sphere vertices organically using deterministic multi-frequency sine ripples */
function makeSculptedOrganGeometry(
  radius: number,
  wSeg: number,
  hSeg: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  freq = 5.5,
  amp = 0.06,
  phiLength = Math.PI * 2
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, wSeg, hSeg, 0, phiLength);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 1 + amp * Math.sin(x * freq + y * (freq * 0.7)) * Math.cos(z * freq - y * 2.1);
    pos.setXYZ(i, x * scaleX * n, y * scaleY * n, z * scaleZ * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Build museum-grade procedural 3D anatomical specimens for all Biology Lab models */
export function buildBiology3DModel(
  modelId: string,
  root: THREE.Group,
  isLowPower: boolean
): Bio3DRuntime {
  const runtime: Bio3DRuntime = {
    partGroups: new Map(),
    layerGroups: new Map(),
    baseOffsets: new Map(),
    textures: [],
    anim: {},
    lowPower: isLowPower,
  };

  const seg = isLowPower ? 14 : 28;

  // =========================================================================
  // 0. FULL-BODY 3D HUMAN ANATOMY ATLAS (Realistic Human & Complete Skeleton)
  // =========================================================================
  if (modelId === 'human_anatomy_full') {
    const boneTex = createBoneTextures(runtime);
    const skullTex = createSkullBoneTextures(runtime);
    const skinTex = createSkinTextures(runtime);
    const brainTex = createBrainCortexTexture(runtime);
    const lungTex = createLungTissueTexture(runtime);
    const muscleTex = createMuscleStriationTextures(runtime, '#8f1d24', '#cf4850');
    const heartTex = createMuscleStriationTextures(runtime, '#9f1224', '#ef4444');

    const boneMat = makeBioMat(
      {
        map: boneTex.colorMap,
        bumpMap: boneTex.bumpMap,
        bumpScale: 0.018,
        color: 0xf6efe0,
        roughness: 0.42,
        metalness: 0.03,
        clearcoat: 0.22,
      },
      isLowPower
    );
    const skullMat = makeBioMat(
      {
        map: skullTex.colorMap,
        bumpMap: boneTex.bumpMap,
        bumpScale: 0.016,
        color: 0xf7f1e3,
        roughness: 0.4,
        metalness: 0.03,
        clearcoat: 0.24,
      },
      isLowPower
    );
    const toothMat = makeBioMat(
      {
        color: 0xfffdf5,
        roughness: 0.14,
        metalness: 0.02,
        clearcoat: 0.85,
      },
      isLowPower
    );
    const cartMat = makeBioMat(
      {
        color: 0xcbe4ff,
        roughness: 0.16,
        clearcoat: 0.72,
        transparent: true,
        opacity: 0.86,
      },
      isLowPower
    );
    const skinShellMat = makeBioMat(
      {
        map: skinTex.colorMap,
        color: 0xe8baa0,
        roughness: 0.42,
        metalness: 0.01,
        clearcoat: 0.14,
        sheen: 0.45,
        sheenColor: new THREE.Color(0xffdecb),
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.FrontSide,
      },
      isLowPower
    );
    const muscleMat = makeBioMat(
      {
        map: muscleTex.colorMap,
        bumpMap: muscleTex.bumpMap,
        bumpScale: 0.03,
        roughness: 0.36,
        clearcoat: 0.4,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      },
      isLowPower
    );
    const diaphragmMat = makeBioMat(
      {
        map: muscleTex.colorMap,
        bumpMap: muscleTex.bumpMap,
        bumpScale: 0.025,
        roughness: 0.42,
        clearcoat: 0.3,
      },
      isLowPower
    );
    const arteryMat = makeBioMat({ color: 0xdc2626, roughness: 0.26, clearcoat: 0.5, metalness: 0.05 }, isLowPower);
    const veinMat = makeBioMat({ color: 0x2563eb, roughness: 0.3, clearcoat: 0.42, metalness: 0.05 }, isLowPower);
    const nerveMat = makeBioMat({ color: 0xfde047, roughness: 0.32, clearcoat: 0.35 }, isLowPower);

    // Spine S-curve helper: cervical lordosis -> thoracic kyphosis -> lumbar lordosis
    const spineZ = (y: number) => {
      if (y > 1.1) return -0.09 + Math.sin(((y - 1.1) / 0.34) * Math.PI) * 0.035;
      if (y > 0.35) return -0.09 - Math.sin(((y - 0.35) / 0.75) * Math.PI) * 0.075;
      return -0.09 + Math.sin(((y + 0.35) / 0.7) * Math.PI) * 0.055;
    };

    // Helper: create anatomically flared long bone between two 3D joints
    const createLongBone = (
      pA: THREE.Vector3,
      pB: THREE.Vector3,
      rMid: number,
      rProx: number,
      rDist: number,
      bow = 0
    ) => {
      const grp = new THREE.Group();
      const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
      mid.z += bow;
      const shaft = makeOrganicTube(
        [
          [pA.x, pA.y, pA.z],
          [mid.x, mid.y, mid.z],
          [pB.x, pB.y, pB.z],
        ],
        (t) => {
          if (t < 0.16) return rProx - ((rProx - rMid) * t) / 0.16;
          if (t > 0.84) return rMid + ((rDist - rMid) * (t - 0.84)) / 0.16;
          return rMid * (0.96 + 0.06 * Math.sin(t * Math.PI));
        },
        14,
        12,
        boneMat
      );
      grp.add(shaft);
      return grp;
    };

    // ---------------------------------------------------------------------
    // A. REALISTIC SCULPTED SKULL & MANDIBLE (`cranium_skull`, skeleton layer)
    // ---------------------------------------------------------------------
    const skullGrp = new THREE.Group();
    skullGrp.position.set(0, 1.72, 0.02);

    // Cranial vault (frontal, parietal, occipital sculpted dome)
    const cranium = new THREE.Mesh(
      makeSculptedOrganGeometry(0.245, seg, seg, 0.84, 0.98, 1.04, 3.6, 0.025),
      skullMat
    );
    cranium.position.set(0, 0.08, -0.03);
    skullGrp.add(cranium);

    // Supraorbital brow ridge
    const brow = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 8, 18, Math.PI * 0.95), skullMat);
    brow.rotation.x = Math.PI * 0.45;
    brow.rotation.z = -0.05;
    brow.scale.set(1.28, 0.48, 0.85);
    brow.position.set(0, 0.05, 0.155);
    skullGrp.add(brow);

    // Nasal bridge & piriform cavity
    const nasalBridge = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.085, 8), skullMat);
    nasalBridge.rotation.x = 0.42;
    nasalBridge.position.set(0, 0.0, 0.215);
    const nasalHole = new THREE.Mesh(
      new THREE.ConeGeometry(0.026, 0.055, 8),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })
    );
    nasalHole.position.set(0, -0.045, 0.205);
    skullGrp.add(nasalBridge, nasalHole);

    // Zygomatic cheekbones + Orbital rims + Eye sockets
    const orbitDarkMat = new THREE.MeshStandardMaterial({ color: 0x0b111c, roughness: 0.88 });
    [-1, 1].forEach((side) => {
      const orbitRim = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.012, 8, 16), skullMat);
      orbitRim.position.set(side * 0.068, 0.015, 0.185);
      orbitRim.rotation.y = side * 0.16;

      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), orbitDarkMat);
      socket.scale.set(1, 0.88, 0.65);
      socket.position.set(side * 0.068, 0.015, 0.165);

      const cheek = new THREE.Mesh(
        makeSculptedOrganGeometry(0.048, 10, 10, 1.15, 0.72, 0.9, 3, 0.03),
        skullMat
      );
      cheek.position.set(side * 0.105, -0.045, 0.145);

      const zygArch = makeTube(
        [[side * 0.11, -0.04, 0.135], [side * 0.145, -0.035, 0.04], [side * 0.135, -0.02, -0.03]],
        0.013,
        0xf7f1e3,
        0.4,
        0.02,
        10,
        8
      );
      zygArch.material = skullMat;
      skullGrp.add(orbitRim, socket, cheek, zygArch);
    });

    // Upper Maxilla + Sculpted Teeth Row (Upper & Lower Dental Arches via InstancedMesh)
    const maxilla = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.08, 0.075, 16, 1, false, -Math.PI * 0.52, Math.PI * 1.04),
      skullMat
    );
    maxilla.rotation.y = Math.PI;
    maxilla.position.set(0, -0.09, 0.125);
    skullGrp.add(maxilla);

    // Lower Jaw (Mandible with chin mental protuberance + ascending rami)
    const mandibleArch = makeTube(
      [
        [-0.125, -0.025, -0.015],
        [-0.115, -0.145, 0.035],
        [-0.058, -0.195, 0.145],
        [0, -0.205, 0.185],
        [0.058, -0.195, 0.145],
        [0.115, -0.145, 0.035],
        [0.125, -0.025, -0.015],
      ],
      0.026,
      0xf7f1e3,
      0.4,
      0.02,
      20,
      10
    );
    mandibleArch.material = skullMat;
    skullGrp.add(mandibleArch);

    // 20 individual ivory teeth (10 upper + 10 lower dental crowns)
    const toothGeo = new THREE.CapsuleGeometry(0.0085, 0.013, 4, 8);
    const teethInst = new THREE.InstancedMesh(toothGeo, toothMat, 20);
    const toothDummy = new THREE.Object3D();
    let tIdx = 0;
    for (let row = 0; row < 2; row++) {
      const yTooth = row === 0 ? -0.13 : -0.156;
      for (let t = 0; t < 10; t++) {
        const ang = ((t - 4.5) / 4.5) * 1.15;
        toothDummy.position.set(
          Math.sin(ang) * 0.068,
          yTooth,
          0.115 + Math.cos(ang) * 0.062
        );
        toothDummy.rotation.set(0, ang, 0);
        toothDummy.updateMatrix();
        teethInst.setMatrixAt(tIdx++, toothDummy.matrix);
      }
    }
    teethInst.instanceMatrix.needsUpdate = true;
    teethInst.computeBoundingSphere();
    skullGrp.add(teethInst);

    tagBioPart(root, runtime, 'cranium_skull', skullGrp, new THREE.Vector3(0, 0.42, 0.15));
    tagBioLayer(runtime, 'skeleton', skullGrp);

    // ---------------------------------------------------------------------
    // B. AXIAL SKELETON: 24-VERTEBRA SPINE, STERNUM, 12-PAIR RIBS, SCAPULAE & PELVIS (`ribcage_spine`)
    // ---------------------------------------------------------------------
    const axialGrp = new THREE.Group();

    // 24 Articulated Vertebrae (Cervical C1-C7, Thoracic T1-T12, Lumbar L1-L5) with S-curve & processes
    const vertCount = 24;
    const vBodyGeo = new THREE.CylinderGeometry(0.056, 0.06, 0.052, 12);
    const vDiscGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.016, 12);
    const vSpinGeo = new THREE.BoxGeometry(0.018, 0.026, 0.075);
    const vTransGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6);
    vTransGeo.rotateZ(Math.PI / 2);

    const vBodyInst = new THREE.InstancedMesh(vBodyGeo, boneMat, vertCount);
    const vDiscInst = new THREE.InstancedMesh(vDiscGeo, cartMat, vertCount - 1);
    const vSpinInst = new THREE.InstancedMesh(vSpinGeo, boneMat, vertCount);
    const vTransInst = new THREE.InstancedMesh(vTransGeo, boneMat, vertCount);
    const vDummy = new THREE.Object3D();

    for (let i = 0; i < vertCount; i++) {
      const t = i / (vertCount - 1);
      const y = 1.46 - t * 1.66; // C1 at 1.46 down to L5 at -0.20
      const z = spineZ(y);
      const scaleW = 0.72 + t * 0.55; // cervical smaller -> lumbar robust
      vDummy.position.set(0, y, z);
      vDummy.rotation.set(0, 0, 0);
      vDummy.scale.set(scaleW, 1, scaleW * 0.9);
      vDummy.updateMatrix();
      vBodyInst.setMatrixAt(i, vDummy.matrix);

      // Posterior spinous process tilting gently downward
      vDummy.position.set(0, y - 0.012, z - 0.068 * scaleW);
      vDummy.rotation.set(0.35, 0, 0);
      vDummy.scale.set(1, 1, scaleW);
      vDummy.updateMatrix();
      vSpinInst.setMatrixAt(i, vDummy.matrix);

      // Transverse processes
      vDummy.position.set(0, y, z - 0.028);
      vDummy.rotation.set(0, 0, 0);
      vDummy.scale.set(scaleW, 1, 1);
      vDummy.updateMatrix();
      vTransInst.setMatrixAt(i, vDummy.matrix);

      if (i < vertCount - 1) {
        const yNext = 1.46 - ((i + 1) / (vertCount - 1)) * 1.66;
        const yMid = (y + yNext) * 0.5;
        vDummy.position.set(0, yMid, spineZ(yMid));
        vDummy.rotation.set(0, 0, 0);
        vDummy.scale.set(scaleW, 1, scaleW * 0.9);
        vDummy.updateMatrix();
        vDiscInst.setMatrixAt(i, vDummy.matrix);
      }
    }
    [vBodyInst, vDiscInst, vSpinInst, vTransInst].forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = !isLowPower;
      im.receiveShadow = !isLowPower;
      axialGrp.add(im);
    });

    // Anatomically sculpted Sternum (Manubrium + Body + Xiphoid via ExtrudeGeometry)
    const sternumShape = new THREE.Shape();
    sternumShape.moveTo(-0.075, 0.28);
    sternumShape.lineTo(-0.025, 0.255); // Jugular notch
    sternumShape.lineTo(0.025, 0.255);
    sternumShape.lineTo(0.075, 0.28);
    sternumShape.lineTo(0.048, 0.16);
    sternumShape.lineTo(0.044, -0.18);
    sternumShape.lineTo(0.015, -0.27); // Xiphoid tip
    sternumShape.lineTo(-0.015, -0.27);
    sternumShape.lineTo(-0.044, -0.18);
    sternumShape.lineTo(-0.048, 0.16);
    sternumShape.closePath();
    const sternumGeo = new THREE.ExtrudeGeometry(sternumShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    sternumGeo.center();
    const sternumMesh = new THREE.Mesh(sternumGeo, boneMat);
    sternumMesh.position.set(0, 0.89, 0.235);
    sternumMesh.rotation.x = -0.12;
    axialGrp.add(sternumMesh);

    // 12 Pairs of Anatomical Ribs (True 1-7 + False 8-10 w/ Costal Cartilage + Floating 11-12)
    for (let r = 0; r < 12; r++) {
      const yPost = 1.15 - r * 0.07;
      const zBack = spineZ(yPost);
      const frac = r / 11;
      const spreadX = 0.22 + Math.sin(Math.pow(frac, 0.72) * Math.PI * 0.92) * 0.2;
      const frontZ = r < 10 ? 0.175 + Math.sin(frac * Math.PI * 0.85) * 0.065 : -0.02;
      const yAnt = yPost - 0.11 - r * 0.008;

      [-1, 1].forEach((side) => {
        if (r < 7) {
          // True rib bone + separate hyaline costal cartilage joining sternum
          const ribEndBoneX = side * (0.14 + r * 0.008);
          const ribBoneCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(side * 0.042, yPost, zBack + 0.01),
            new THREE.Vector3(side * (spreadX * 0.82), yPost - 0.02, zBack - 0.025),
            new THREE.Vector3(side * spreadX, yPost - 0.075, 0.03),
            new THREE.Vector3(ribEndBoneX, yAnt, frontZ * 0.92),
          ]);
          axialGrp.add(new THREE.Mesh(new THREE.TubeGeometry(ribBoneCurve, 18, 0.016, 8, false), boneMat));

          const sternY = 1.11 - r * 0.062;
          const cartCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(ribEndBoneX, yAnt, frontZ * 0.92),
            new THREE.Vector3(side * (0.095 + r * 0.005), (yAnt + sternY) * 0.5, frontZ + 0.015),
            new THREE.Vector3(side * 0.044, sternY, 0.232),
          ]);
          axialGrp.add(new THREE.Mesh(new THREE.TubeGeometry(cartCurve, 10, 0.014, 7, false), cartMat));
        } else if (r < 10) {
          // False ribs curving cleanly up into the 7th costal margin
          const ribEndX = side * (0.19 + (r - 7) * 0.032);
          const ribBoneCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(side * 0.042, yPost, zBack + 0.01),
            new THREE.Vector3(side * spreadX, yPost - 0.065, 0.01),
            new THREE.Vector3(ribEndX, yAnt, frontZ * 0.85),
          ]);
          axialGrp.add(new THREE.Mesh(new THREE.TubeGeometry(ribBoneCurve, 16, 0.015, 7, false), boneMat));

          const cartCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(ribEndX, yAnt, frontZ * 0.85),
            new THREE.Vector3(side * 0.145, 0.68, 0.195),
            new THREE.Vector3(side * 0.055, 0.72, 0.228),
          ]);
          axialGrp.add(new THREE.Mesh(new THREE.TubeGeometry(cartCurve, 10, 0.012, 6, false), cartMat));
        } else {
          // Floating ribs 11 & 12
          const ribLen = r === 10 ? 0.25 : 0.18;
          const floatCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(side * 0.042, yPost, zBack + 0.01),
            new THREE.Vector3(side * (ribLen * 0.78), yPost - 0.04, zBack - 0.01),
            new THREE.Vector3(side * ribLen, yPost - 0.1, 0.04),
          ]);
          axialGrp.add(new THREE.Mesh(new THREE.TubeGeometry(floatCurve, 12, 0.013, 6, false), boneMat));
        }
      });
    }

    // S-Curved Clavicles & Triangular Posterior Scapulae + Glenoid Shoulder Sockets
    const scapulaShape = new THREE.Shape();
    scapulaShape.moveTo(0, 0.14);
    scapulaShape.lineTo(0.18, 0.17);
    scapulaShape.lineTo(0.22, 0.08);
    scapulaShape.lineTo(0.06, -0.22);
    scapulaShape.closePath();
    const scapulaGeo = new THREE.ExtrudeGeometry(scapulaShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    });

    [-1, 1].forEach((side) => {
      // S-curved Clavicle
      const clavCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.045, 1.15, 0.215),
        new THREE.Vector3(side * 0.21, 1.18, 0.19),
        new THREE.Vector3(side * 0.36, 1.19, 0.07),
        new THREE.Vector3(side * 0.49, 1.19, 0.01),
      ]);
      axialGrp.add(new THREE.Mesh(new THREE.TubeGeometry(clavCurve, 14, 0.02, 8, false), boneMat));

      // Scapula blade behind upper ribcage
      const scap = new THREE.Mesh(scapulaGeo, boneMat);
      scap.position.set(side * 0.16, 0.98, -0.17);
      scap.scale.set(side, 1, 1);
      scap.rotation.y = side * -0.22;
      axialGrp.add(scap);

      // Acromion & glenoid shoulder cup
      const glenoid = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 12), cartMat);
      glenoid.position.set(side * 0.47, 1.14, -0.01);
      axialGrp.add(glenoid);
    });

    // Anatomical Pelvis: Sacrum wedge + Coccyx + Sculpted Ilium Wings + Ischium + Pubic Symphysis
    const sacrumGeo = new THREE.ConeGeometry(0.125, 0.28, 12);
    sacrumGeo.rotateX(Math.PI);
    const sacrum = new THREE.Mesh(sacrumGeo, boneMat);
    sacrum.scale.set(1.15, 1, 0.55);
    sacrum.position.set(0, -0.34, -0.1);
    const coccyx = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.09, 8), boneMat);
    coccyx.rotation.x = Math.PI * 0.85;
    coccyx.position.set(0, -0.49, -0.07);
    const pubicSymph = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.075, 0.04), cartMat);
    pubicSymph.position.set(0, -0.49, 0.125);
    axialGrp.add(sacrum, coccyx, pubicSymph);

    const iliumShape = new THREE.Shape();
    iliumShape.moveTo(0.05, 0.02);
    iliumShape.bezierCurveTo(0.14, 0.24, 0.31, 0.22, 0.32, 0.04);
    iliumShape.lineTo(0.24, -0.12);
    iliumShape.lineTo(0.05, -0.15);
    iliumShape.closePath();
    const iliumGeo = new THREE.ExtrudeGeometry(iliumShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });

    [-1, 1].forEach((side) => {
      const ilium = new THREE.Mesh(iliumGeo, boneMat);
      ilium.position.set(side * 0.065, -0.34, -0.06);
      ilium.scale.set(side, 1, 1);
      ilium.rotation.y = side * -0.48;
      ilium.rotation.x = 0.22;

      // Pubic & Ischial arch loop forming obturator foramen
      const pubisArch = makeTube(
        [
          [side * 0.02, -0.49, 0.12],
          [side * 0.16, -0.47, 0.07],
          [side * 0.22, -0.46, -0.01],
          [side * 0.14, -0.57, -0.04],
          [side * 0.03, -0.51, 0.11],
        ],
        0.022,
        0xf6efe0,
        0.4,
        0.03,
        16,
        8
      );
      pubisArch.material = boneMat;

      // Hip acetabulum socket
      const acetabulum = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 12), cartMat);
      acetabulum.position.set(side * 0.22, -0.46, 0.0);
      axialGrp.add(ilium, pubisArch, acetabulum);
    });

    tagBioPart(root, runtime, 'ribcage_spine', axialGrp, new THREE.Vector3(0, 0, -0.42));
    tagBioLayer(runtime, 'skeleton', axialGrp);

    // ---------------------------------------------------------------------
    // C. APPENDICULAR LIMB SKELETON (`limb_skeleton`, skeleton layer)
    //    Humeri, Paired Radius/Ulna, 5-Finger Hands, Angled Femora, Patellae,
    //    Paired Tibia/Fibula, Tarsal/Metatarsal/Toe Feet grounded on pedestal!
    // ---------------------------------------------------------------------
    const limbSkelGrp = new THREE.Group();
    [-1, 1].forEach((side) => {
      // Shoulder joint -> Elbow -> Wrist
      const shoulderPos = new THREE.Vector3(side * 0.49, 1.13, -0.01);
      const elbowPos = new THREE.Vector3(side * 0.56, 0.45, -0.02);
      const wristPos = new THREE.Vector3(side * 0.63, -0.14, 0.06);

      // Humeral Head seated in glenoid socket
      const hHead = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 12), boneMat);
      hHead.position.copy(shoulderPos);
      limbSkelGrp.add(hHead);
      limbSkelGrp.add(createLongBone(shoulderPos, elbowPos, 0.03, 0.048, 0.044, -0.01));

      // Paired Ulna (medial, olecranon elbow) + Radius (lateral, thumb side)
      limbSkelGrp.add(
        createLongBone(
          new THREE.Vector3(elbowPos.x - side * 0.018, elbowPos.y + 0.015, elbowPos.z - 0.015),
          new THREE.Vector3(wristPos.x - side * 0.022, wristPos.y, wristPos.z - 0.01),
          0.018,
          0.032,
          0.02
        )
      );
      limbSkelGrp.add(
        createLongBone(
          new THREE.Vector3(elbowPos.x + side * 0.02, elbowPos.y - 0.01, elbowPos.z + 0.012),
          new THREE.Vector3(wristPos.x + side * 0.024, wristPos.y, wristPos.z + 0.018),
          0.018,
          0.022,
          0.03,
          0.01
        )
      );

      // Articulated Hand: Carpals + 5 Metacarpals & Phalanges
      const carpalCluster = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.036, 0.026), boneMat);
      carpalCluster.position.set(wristPos.x, wristPos.y - 0.025, wristPos.z);
      limbSkelGrp.add(carpalCluster);
      for (let d = 0; d < 5; d++) {
        const isThumb = d === 0;
        const spread = (d - 2) * 0.016;
        const len = isThumb ? 0.11 : 0.18 - Math.abs(d - 2) * 0.018;
        const dx = isThumb ? side * 0.045 : side * (spread * 0.6);
        const dz = isThumb ? 0.045 : spread * 0.85;
        const finger = makeTube(
          [
            [wristPos.x + dx * 0.4, wristPos.y - 0.04, wristPos.z + dz * 0.4],
            [wristPos.x + dx, wristPos.y - 0.04 - len * 0.55, wristPos.z + dz + 0.012],
            [wristPos.x + dx * 1.05, wristPos.y - 0.04 - len, wristPos.z + dz - 0.008],
          ],
          0.0075,
          0xf6efe0,
          0.4,
          0.02,
          8,
          6
        );
        finger.material = boneMat;
        limbSkelGrp.add(finger);
      }

      // Hip socket -> Greater Trochanter -> Knee -> Ankle -> Grounded Foot (y = -2.35)
      const hipHeadPos = new THREE.Vector3(side * 0.22, -0.46, 0.0);
      const trochPos = new THREE.Vector3(side * 0.31, -0.5, -0.01);
      const kneePos = new THREE.Vector3(side * 0.21, -1.36, 0.015);
      const anklePos = new THREE.Vector3(side * 0.205, -2.18, -0.015);

      const femHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), boneMat);
      femHead.position.copy(hipHeadPos);
      // Angled femoral neck (anatomical 126° angle)
      const femNeck = createLongBone(hipHeadPos, trochPos, 0.036, 0.045, 0.055);
      // Curved femoral shaft carrying thigh medially to bicondylar knee
      const femShaft = createLongBone(trochPos, kneePos, 0.042, 0.06, 0.072, 0.022);
      // Kneecap (Patella)
      const patella = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), boneMat);
      patella.scale.set(0.95, 1.1, 0.55);
      patella.position.set(kneePos.x, kneePos.y + 0.02, kneePos.z + 0.075);

      // Paired Tibia (robust medial shin) & slender lateral Fibula
      const tibia = createLongBone(
        new THREE.Vector3(kneePos.x - side * 0.01, kneePos.y - 0.02, kneePos.z),
        new THREE.Vector3(anklePos.x - side * 0.012, anklePos.y, anklePos.z),
        0.034,
        0.062,
        0.046
      );
      const fibula = createLongBone(
        new THREE.Vector3(kneePos.x + side * 0.052, kneePos.y - 0.07, kneePos.z - 0.025),
        new THREE.Vector3(anklePos.x + side * 0.038, anklePos.y - 0.015, anklePos.z - 0.015),
        0.014,
        0.024,
        0.024
      );

      // Articulated Foot resting flat at y = -2.35: Calcaneus heel + Talus + 5 Metatarsals/Toes
      const calcaneus = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.078, 0.115), boneMat);
      calcaneus.position.set(anklePos.x, -2.305, -0.055);
      const talus = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), boneMat);
      talus.scale.set(0.95, 0.72, 1.1);
      talus.position.set(anklePos.x, -2.23, -0.01);

      limbSkelGrp.add(femHead, femNeck, femShaft, patella, tibia, fibula, calcaneus, talus);

      for (let toe = 0; toe < 5; toe++) {
        const toeX = anklePos.x + side * ((toe - 2) * 0.022);
        const toeLen = toe === 0 ? 0.2 : 0.19 - toe * 0.008;
        const toeBone = makeTube(
          [
            [anklePos.x + side * ((toe - 2) * 0.014), -2.24, 0.01],
            [toeX, -2.31, 0.09],
            [toeX, -2.33, toeLen],
          ],
          toe === 0 ? 0.014 : 0.0095,
          0xf6efe0,
          0.42,
          0.02,
          8,
          6
        );
        toeBone.material = boneMat;
        limbSkelGrp.add(toeBone);
      }
    });
    tagBioPart(root, runtime, 'limb_skeleton', limbSkelGrp, new THREE.Vector3(0.35, -0.1, -0.2));
    tagBioLayer(runtime, 'skeleton', limbSkelGrp);

    // ---------------------------------------------------------------------
    // D. ANATOMICAL MUSCULAR SYSTEM (`muscular_shell`, muscles layer)
    // ---------------------------------------------------------------------
    const musclesGrp = new THREE.Group();
    const makeFusiformLathe = (rMax: number, len: number) => {
      const pts = Array.from({ length: 14 }, (_, i) => {
        const t = i / 13;
        return new THREE.Vector2(0.018 + rMax * Math.pow(Math.sin(t * Math.PI), 0.72), (t - 0.5) * len);
      });
      return new THREE.LatheGeometry(pts, 14);
    };
    const bicepGeo = makeFusiformLathe(0.074, 0.56);
    const forearmGeo = makeFusiformLathe(0.056, 0.54);
    const quadGeo = makeFusiformLathe(0.118, 0.78);
    const calfGeo = makeFusiformLathe(0.086, 0.62);

    // Neck sternocleidomastoid V-muscles + Trapezius hood
    const traps = new THREE.Mesh(
      makeSculptedOrganGeometry(0.22, 16, 14, 1.85, 0.72, 0.42, 4, 0.03),
      muscleMat
    );
    traps.position.set(0, 1.24, -0.11);
    musclesGrp.add(traps);

    [-1, 1].forEach((side) => {
      const scm = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.25, 6, 10), muscleMat);
      scm.position.set(side * 0.055, 1.38, 0.03);
      scm.rotation.z = side * -0.28;
      scm.rotation.x = 0.22;

      const pec = new THREE.Mesh(
        makeSculptedOrganGeometry(0.21, 16, 14, 0.92, 0.68, 0.42, 5, 0.03),
        muscleMat
      );
      pec.position.set(side * 0.17, 0.98, 0.21);

      const delt = new THREE.Mesh(
        makeSculptedOrganGeometry(0.125, 14, 12, 0.88, 1.15, 0.92, 5, 0.03),
        muscleMat
      );
      delt.position.set(side * 0.49, 1.1, 0.0);

      const bicep = new THREE.Mesh(bicepGeo, muscleMat);
      bicep.position.set(side * 0.53, 0.78, 0.01);
      bicep.rotation.z = side * 0.1;

      const forearmM = new THREE.Mesh(forearmGeo, muscleMat);
      forearmM.position.set(side * 0.6, 0.15, 0.02);
      forearmM.rotation.z = side * 0.1;

      const quad = new THREE.Mesh(quadGeo, muscleMat);
      quad.position.set(side * 0.23, -0.92, 0.02);
      quad.rotation.z = side * -0.05;

      const glute = new THREE.Mesh(
        makeSculptedOrganGeometry(0.16, 14, 12, 0.92, 0.96, 0.72, 4, 0.03),
        muscleMat
      );
      glute.position.set(side * 0.15, -0.45, -0.14);

      const calf = new THREE.Mesh(calfGeo, muscleMat);
      calf.position.set(side * 0.21, -1.72, -0.035);

      musclesGrp.add(scm, pec, delt, bicep, forearmM, quad, glute, calf);
    });

    // Rectus abdominis 6-pack & Obliques
    for (let row = 0; row < 3; row++) {
      [-1, 1].forEach((side) => {
        const abs = new THREE.Mesh(
          makeSculptedOrganGeometry(0.068, 10, 10, 0.85, 0.98, 0.45, 3, 0.03),
          muscleMat
        );
        abs.position.set(side * 0.068, 0.36 - row * 0.155, 0.215);
        musclesGrp.add(abs);
      });
    }
    tagBioPart(root, runtime, 'muscular_shell', musclesGrp, new THREE.Vector3(0.55, 0, 0.35));
    tagBioLayer(runtime, 'muscles', musclesGrp);

    // ---------------------------------------------------------------------
    // E. OUTER TRANSLUCENT REAL HUMAN BODY SHELL (`skin_integument`, skin layer)
    // ---------------------------------------------------------------------
    const skinGrp = new THREE.Group();
    // Smooth sculpted human torso + neck + head silhouette via LatheGeometry (y from -0.60 hip base up to 2.02 crown)
    const bodyProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.01, -0.62),
      new THREE.Vector2(0.32, -0.52), // Lower pelvis/hips
      new THREE.Vector2(0.35, -0.35), // Greater trochanter hips
      new THREE.Vector2(0.28, -0.02), // Waist
      new THREE.Vector2(0.30, 0.42),  // Lower ribcage
      new THREE.Vector2(0.34, 0.88),  // Chest / pectorals
      new THREE.Vector2(0.38, 1.14),  // Upper chest / shoulder base
      new THREE.Vector2(0.145, 1.28), // Neck base
      new THREE.Vector2(0.125, 1.46), // Mid neck
      new THREE.Vector2(0.165, 1.56), // Jaw/chin
      new THREE.Vector2(0.215, 1.72), // Cheeks/cranium
      new THREE.Vector2(0.21, 1.88),  // Forehead/crown
      new THREE.Vector2(0.12, 1.99),  // Top of skull
      new THREE.Vector2(0.0, 2.03),
    ];
    const torsoHeadShell = new THREE.Mesh(new THREE.LatheGeometry(bodyProfile, seg), skinShellMat);
    torsoHeadShell.scale.set(1.06, 1.0, 0.72);
    skinGrp.add(torsoHeadShell);

    // Sculpted subtle nose + chin contour on face shell
    const faceNose = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.085, 10), skinShellMat);
    faceNose.rotation.x = 0.48;
    faceNose.position.set(0, 1.69, 0.22);
    skinGrp.add(faceNose);

    // Limb outer human contours (shoulders, arms, hands, thighs, calves, feet)
    [-1, 1].forEach((side) => {
      const armCurveShell = makeOrganicTube(
        [
          [side * 0.48, 1.14, 0],
          [side * 0.56, 0.5, -0.01],
          [side * 0.63, -0.15, 0.06],
          [side * 0.64, -0.36, 0.07],
        ],
        (t) => (t < 0.25 ? 0.135 - t * 0.12 : t < 0.82 ? 0.105 - (t - 0.25) * 0.07 : 0.055 * (1 - (t - 0.82) * 2.5)),
        20,
        14,
        skinShellMat
      );
      const legCurveShell = makeOrganicTube(
        [
          [side * 0.22, -0.45, 0],
          [side * 0.22, -0.92, 0.02],
          [side * 0.21, -1.36, 0.02],
          [side * 0.21, -1.78, -0.01],
          [side * 0.205, -2.26, -0.01],
        ],
        (t) => {
          if (t < 0.45) return 0.175 - t * 0.13;
          if (t < 0.72) return 0.118 + Math.sin(((t - 0.45) / 0.27) * Math.PI) * 0.018;
          return 0.11 - (t - 0.72) * 0.16;
        },
        22,
        14,
        skinShellMat
      );
      const footShell = new THREE.Mesh(
        makeSculptedOrganGeometry(0.085, 12, 12, 0.85, 0.52, 1.75, 3, 0.02),
        skinShellMat
      );
      footShell.position.set(side * 0.205, -2.31, 0.06);
      skinGrp.add(armCurveShell, legCurveShell, footShell);
    });
    tagBioPart(root, runtime, 'skin_integument', skinGrp, new THREE.Vector3(-0.65, 0.1, 0.4));
    tagBioLayer(runtime, 'skin', skinGrp);

    // ---------------------------------------------------------------------
    // F. CENTRAL NERVOUS SYSTEM (`brain_spinal`, nervous layer)
    // ---------------------------------------------------------------------
    const nervousGrp = new THREE.Group();
    const cortexMat = makeBioMat(
      {
        map: brainTex.colorMap,
        bumpMap: brainTex.bumpMap,
        bumpScale: 0.036,
        roughness: 0.34,
        clearcoat: 0.5,
      },
      isLowPower
    );
    const brainL = new THREE.Mesh(
      makeSculptedOrganGeometry(0.165, seg, seg, 0.68, 0.84, 0.98, 8, 0.04),
      cortexMat
    );
    brainL.position.set(-0.068, 1.81, -0.02);
    const brainR = brainL.clone();
    brainR.position.x = 0.068;
    const cerebellum = new THREE.Mesh(
      makeSculptedOrganGeometry(0.095, 14, 14, 1.25, 0.76, 0.82, 10, 0.04),
      makeBioMat({ color: 0xbe123c, roughness: 0.4, clearcoat: 0.3 }, isLowPower)
    );
    cerebellum.position.set(0, 1.66, -0.11);

    const spinalCord = makeTube(
      [
        [0, 1.64, spineZ(1.46)],
        [0, 1.2, spineZ(1.2)],
        [0, 0.72, spineZ(0.72)],
        [0, 0.15, spineZ(0.15)],
        [0, -0.32, spineZ(-0.25)],
      ],
      0.024,
      0xfde047,
      0.32,
      0.06,
      20,
      8
    );
    spinalCord.material = nerveMat;

    // Brachial plexus & Sciatic nerve trunks
    [-1, 1].forEach((side) => {
      const brachial = makeTube(
        [[side * 0.025, 1.22, -0.09], [side * 0.35, 1.15, -0.03], [side * 0.56, 0.45, -0.02], [side * 0.62, -0.1, 0.05]],
        0.011,
        0xfde047,
        0.35,
        0.04,
        14,
        6
      );
      brachial.material = nerveMat;
      const sciatic = makeTube(
        [[side * 0.04, -0.34, -0.08], [side * 0.21, -0.58, -0.05], [side * 0.21, -1.36, -0.02], [side * 0.2, -2.08, -0.02]],
        0.015,
        0xfde047,
        0.35,
        0.04,
        16,
        7
      );
      sciatic.material = nerveMat;
      nervousGrp.add(brachial, sciatic);
    });
    nervousGrp.add(brainL, brainR, cerebellum, spinalCord);
    tagBioPart(root, runtime, 'brain_spinal', nervousGrp, new THREE.Vector3(0, 0.32, -0.45));
    tagBioLayer(runtime, 'nervous', nervousGrp);

    // ---------------------------------------------------------------------
    // G. HEART & MAJOR VASCULAR TREE (`heart_vessels`, vessels layer)
    // ---------------------------------------------------------------------
    const heartVesselsGrp = new THREE.Group();
    const heartMat = makeBioMat(
      {
        map: heartTex.colorMap,
        bumpMap: heartTex.bumpMap,
        bumpScale: 0.028,
        roughness: 0.26,
        clearcoat: 0.72,
      },
      isLowPower
    );
    const heartOrgan = new THREE.Mesh(
      makeSculptedOrganGeometry(0.12, seg, seg, 0.85, 1.15, 0.82, 5, 0.04),
      heartMat
    );
    heartOrgan.position.set(0.04, 0.83, 0.08);
    heartOrgan.rotation.z = -0.32;

    const aortaTrunk = makeTube(
      [
        [0.025, 0.93, 0.07],
        [0.01, 1.07, 0.04],
        [-0.035, 1.01, -0.03],
        [-0.035, 0.35, -0.04],
        [-0.025, -0.34, -0.04],
      ],
      0.03,
      0xdc2626,
      0.28,
      0.06,
      20,
      8
    );
    aortaTrunk.material = arteryMat;

    const venaCava = makeTube(
      [[0.055, 1.08, 0.03], [0.055, 0.88, 0.03], [0.055, 0.25, -0.035], [0.04, -0.34, -0.035]],
      0.028,
      0x2563eb,
      0.3,
      0.06,
      18,
      8
    );
    venaCava.material = veinMat;

    [-1, 1].forEach((side) => {
      const carotid = makeTube([[side * 0.018, 1.06, 0.03], [side * 0.045, 1.56, 0.01]], 0.013, 0xdc2626, 0.28, 0.05, 12, 6);
      carotid.material = arteryMat;
      const subclavianArt = makeTube(
        [[side * 0.02, 1.06, 0.02], [side * 0.38, 1.12, 0.0], [side * 0.55, 0.45, 0.0], [side * 0.61, -0.1, 0.05]],
        0.012,
        0xdc2626,
        0.28,
        0.05,
        14,
        6
      );
      subclavianArt.material = arteryMat;
      const femoralArt = makeTube(
        [[-0.025, -0.34, -0.04], [side * 0.18, -0.62, 0.03], [side * 0.2, -1.36, 0.01], [side * 0.19, -2.1, -0.01]],
        0.015,
        0xdc2626,
        0.28,
        0.05,
        16,
        7
      );
      femoralArt.material = arteryMat;
      const femoralVein = makeTube(
        [[0.04, -0.34, -0.035], [side * 0.21, -0.62, 0.02], [side * 0.22, -1.36, 0.0], [side * 0.21, -2.1, -0.02]],
        0.014,
        0x2563eb,
        0.3,
        0.05,
        16,
        7
      );
      femoralVein.material = veinMat;
      heartVesselsGrp.add(carotid, subclavianArt, femoralArt, femoralVein);
    });
    heartVesselsGrp.add(heartOrgan, aortaTrunk, venaCava);
    tagBioPart(root, runtime, 'heart_vessels', heartVesselsGrp, new THREE.Vector3(0, 0.18, 0.55));
    tagBioLayer(runtime, 'vessels', heartVesselsGrp);

    // ---------------------------------------------------------------------
    // H. RESPIRATORY TRACHEA, LUNGS & DIAPHRAGM (`lungs_trachea`, organs)
    // ---------------------------------------------------------------------
    const lungsGrp = new THREE.Group();
    const trachea = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.038, 0.34, 12),
      makeBioMat({ color: 0xfda4af, roughness: 0.35, clearcoat: 0.4 }, isLowPower)
    );
    trachea.position.set(0, 1.24, 0.02);
    lungsGrp.add(trachea);
    for (let i = 0; i < 6; i++) {
      const cRing = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.007, 6, 12, Math.PI * 1.6), cartMat);
      cRing.rotation.x = Math.PI / 2;
      cRing.position.set(0, 1.12 + i * 0.046, 0.02);
      lungsGrp.add(cRing);
    }
    const lungMat = makeBioMat(
      {
        map: lungTex.colorMap,
        bumpMap: lungTex.bumpMap,
        bumpScale: 0.022,
        roughness: 0.42,
        clearcoat: 0.45,
        transparent: true,
        opacity: 0.88,
      },
      isLowPower
    );
    const fullLungR = new THREE.Mesh(
      makeSculptedOrganGeometry(0.165, 14, 14, 0.82, 1.6, 0.82, 4.5, 0.03),
      lungMat
    );
    fullLungR.position.set(-0.18, 0.88, 0.03);
    const fullLungL = new THREE.Mesh(
      makeSculptedOrganGeometry(0.155, 14, 14, 0.78, 1.54, 0.8, 4.5, 0.03),
      lungMat
    );
    fullLungL.position.set(0.19, 0.88, 0.03);
    const diagDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
      diaphragmMat
    );
    diagDome.scale.set(1.05, 0.34, 0.78);
    diagDome.position.set(0, 0.54, 0.03);
    lungsGrp.add(fullLungR, fullLungL, diagDome);
    tagBioPart(root, runtime, 'lungs_trachea', lungsGrp, new THREE.Vector3(-0.45, 0.25, 0.35));
    tagBioLayer(runtime, 'organs', lungsGrp);

    // ---------------------------------------------------------------------
    // I. DIGESTIVE & RENAL VISCERA (`digestive_renal`, organs)
    // ---------------------------------------------------------------------
    const visceraGrp = new THREE.Group();
    const liver = new THREE.Mesh(
      makeSculptedOrganGeometry(0.14, 14, 14, 1.25, 0.72, 0.82, 4, 0.04),
      makeBioMat({ color: 0x7f1d1d, roughness: 0.22, clearcoat: 0.72 }, isLowPower)
    );
    liver.position.set(-0.12, 0.44, 0.07);
    const stomach = new THREE.Mesh(
      makeSculptedOrganGeometry(0.11, 14, 14, 0.92, 1.15, 0.78, 5, 0.05),
      makeBioMat({ color: 0xfb7185, roughness: 0.3, clearcoat: 0.5 }, isLowPower)
    );
    stomach.position.set(0.11, 0.4, 0.08);
    stomach.rotation.z = -0.35;
    const colonLoop = makeTube(
      [[-0.17, -0.14, 0.08], [-0.19, 0.24, 0.08], [0, 0.26, 0.11], [0.19, 0.23, 0.08], [0.17, -0.14, 0.07], [0.02, -0.25, 0.04]],
      0.06,
      0xa16207,
      0.5,
      0.04,
      20,
      8
    );
    const smallLoops = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.095, 0.032, isLowPower ? 28 : 40, 7, 3, 4),
      makeBioMat({ color: 0xfda4af, roughness: 0.35, clearcoat: 0.45 }, isLowPower)
    );
    smallLoops.position.set(0, 0.05, 0.08);
    const kidneyMat = makeBioMat({ color: 0x991b1b, roughness: 0.28, clearcoat: 0.6 }, isLowPower);
    const kidneyL = new THREE.Mesh(makeSculptedOrganGeometry(0.058, 10, 10, 0.72, 1.25, 0.65, 4, 0.03), kidneyMat);
    kidneyL.position.set(-0.12, 0.25, -0.04);
    const kidneyR = kidneyL.clone();
    kidneyR.position.set(0.12, 0.23, -0.04);
    visceraGrp.add(liver, stomach, colonLoop, smallLoops, kidneyL, kidneyR);
    tagBioPart(root, runtime, 'digestive_renal', visceraGrp, new THREE.Vector3(0, -0.22, 0.45));
    tagBioLayer(runtime, 'organs', visceraGrp);

    runtime.anim = {
      heartOrgan,
      fullLungR,
      fullLungL,
      diagDome,
    };
    return runtime;
  }

  // =========================================================================
  // 1. SKELETAL BONE (Sculpted Femur with Trochanter, Condyles, Cutaway Marrow)
  // =========================================================================
  else if (modelId === 'skeletal_bone') {
    const boneTex = createBoneTextures(runtime);
    const spongyTex = createSpongyBoneTexture(runtime);

    const ivoryMat = new THREE.MeshPhysicalMaterial({
      map: boneTex.colorMap,
      bumpMap: boneTex.bumpMap,
      bumpScale: 0.025,
      roughness: 0.44,
      metalness: 0.04,
      clearcoat: 0.18,
    });

    // 1. Articular Hyaline Cartilage (Femoral Head + Bicondylar Distal Knee Caps)
    const cartMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.14,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      sheen: 0.35,
      sheenColor: new THREE.Color(0x93c5fd),
    });

    const femoralHeadCart = new THREE.Mesh(new THREE.SphereGeometry(0.58, seg, seg, 0, Math.PI * 2, 0, Math.PI * 0.68), cartMat);
    femoralHeadCart.position.set(-1.12, 2.18, 0);
    femoralHeadCart.rotation.z = 0.78;
    tagBioPart(root, runtime, 'cartilage', femoralHeadCart, new THREE.Vector3(-0.45, 0.75, 0));

    // Distal Medial & Lateral Knee Condyles wrapped in glassy articular cartilage
    const condyleGrp = new THREE.Group();
    condyleGrp.position.set(0.05, -2.02, 0);
    const condL = new THREE.Mesh(makeSculptedOrganGeometry(0.48, seg, seg, 0.92, 0.86, 1.15, 3, 0.03), cartMat);
    condL.position.set(-0.36, 0, 0);
    const condR = new THREE.Mesh(makeSculptedOrganGeometry(0.46, seg, seg, 0.92, 0.86, 1.15, 3, 0.03), cartMat);
    condR.position.set(0.36, 0, 0);
    condyleGrp.add(condL, condR);
    tagBioPart(root, runtime, 'cartilage', condyleGrp, new THREE.Vector3(0, -0.75, 0));

    // 2. Proximal Epiphysis Neck + Greater Trochanter (Spongy Trabecular Cutaway)
    const spongyMat = new THREE.MeshStandardMaterial({
      map: spongyTex.colorMap,
      bumpMap: spongyTex.bumpMap,
      bumpScale: 0.06,
      roughness: 0.78,
      metalness: 0.03,
    });
    const spongyGrp = new THREE.Group();
    const proxHead = new THREE.Mesh(makeSculptedOrganGeometry(0.53, seg, seg, 1.0, 0.98, 0.95, 6, 0.03), spongyMat);
    proxHead.position.set(-1.05, 2.08, 0);
    const trochanter = new THREE.Mesh(makeSculptedOrganGeometry(0.56, seg, seg, 1.05, 1.25, 0.88, 5, 0.05), spongyMat);
    trochanter.position.set(0.28, 1.78, -0.06);
    const neck = makeOrganicTube(
      [[-0.95, 2.0, 0], [-0.45, 1.68, 0], [0, 1.4, 0]],
      (t) => 0.34 + 0.14 * t,
      18,
      seg,
      spongyMat
    );
    spongyGrp.add(proxHead, trochanter, neck);
    tagBioPart(root, runtime, 'spongy_bone', spongyGrp, new THREE.Vector3(-0.5, 0.5, 0.4));

    // 3. Epiphyseal Growth Plate (curved cartilage seam between metaphysis and epiphysis)
    const plate = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.065, 12, seg),
      new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.25, clearcoat: 0.6 })
    );
    plate.rotation.x = Math.PI / 2;
    plate.scale.set(1.22, 0.95, 1);
    plate.position.set(0.02, 1.26, 0);
    tagBioPart(root, runtime, 'epiphyseal_plate', plate, new THREE.Vector3(-0.6, 0.2, 0.6));

    // 4. Sculpted Curved Femur Diaphysis (Cortical Compact Bone Cutaway via Lathe + curve)
    const lathePts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const y = -1.85 + t * 3.15;
      // Realistic hour-glass flare at proximal & distal ends of femur shaft
      const flare = 0.42 + 0.32 * Math.pow(Math.abs(t - 0.48) * 2.05, 2.2);
      lathePts.push(new THREE.Vector2(flare, y));
    }
    const shaftOuterGeo = new THREE.LatheGeometry(lathePts, seg, Math.PI * 0.28, Math.PI * 1.48);
    const shaftOuter = new THREE.Mesh(shaftOuterGeo, ivoryMat);
    shaftOuter.material.side = THREE.DoubleSide;
    tagBioPart(root, runtime, 'compact_bone', shaftOuter, new THREE.Vector3(-0.75, 0, -0.45));

    const innerPts = lathePts.map((p) => new THREE.Vector2(Math.max(0.24, p.x - 0.15), p.y));
    const shaftInner = new THREE.Mesh(
      new THREE.LatheGeometry(innerPts, seg, Math.PI * 0.28, Math.PI * 1.48),
      new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.65, side: THREE.DoubleSide })
    );
    tagBioPart(root, runtime, 'compact_bone', shaftInner, new THREE.Vector3(-0.75, 0, -0.45));

    // 5. Medullary Cavity Yellow Bone Marrow + Nutrient Artery & Vein
    const marrowGrp = new THREE.Group();
    const marrowCore = makeOrganicTube(
      [[0.02, -1.65, 0], [-0.04, -0.2, 0.03], [0.02, 1.15, 0]],
      (t) => 0.24 + 0.06 * Math.sin(t * Math.PI * 2),
      20,
      seg,
      new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.36, clearcoat: 0.35 })
    );
    const nutrientArtery = makeTube(
      [[0.46, 0.15, 0.32], [0.16, -0.05, 0.16], [0.03, -0.95, 0.1], [0.02, 0.95, 0.08]],
      0.038,
      0xdc2626,
      0.28
    );
    const nutrientVein = makeTube(
      [[0.48, 0.22, 0.28], [0.18, 0.02, 0.12], [-0.03, -0.85, 0.08], [-0.02, 0.9, 0.06]],
      0.032,
      0x2563eb,
      0.3
    );
    marrowGrp.add(marrowCore, nutrientArtery, nutrientVein);
    tagBioPart(root, runtime, 'bone_marrow', marrowGrp, new THREE.Vector3(0.75, 0, 0.75));

    // 6. Vascularized Periosteum Sheath Sleeve (partially peeled back on lower shaft)
    const periGeo = new THREE.LatheGeometry(
      lathePts.slice(3, 12).map((p) => new THREE.Vector2(p.x + 0.035, p.y)),
      seg,
      Math.PI * 0.34,
      Math.PI * 1.38
    );
    const periosteum = new THREE.Mesh(
      periGeo,
      new THREE.MeshPhysicalMaterial({
        color: 0xea8c55,
        roughness: 0.55,
        clearcoat: 0.25,
        side: THREE.DoubleSide,
      })
    );
    tagBioPart(root, runtime, 'periosteum', periosteum, new THREE.Vector3(0.72, -0.2, -0.45));
  }

  // =========================================================================
  // 2. MUSCULAR ANATOMY (Sculpted Fusiform Biceps/Triceps, Joint Bones, Sliding Sarcomere)
  // =========================================================================
  else if (modelId === 'muscular_anatomy') {
    const boneTex = createBoneTextures(runtime);
    const muscleTex = createMuscleStriationTextures(runtime);
    const deepMuscleTex = createMuscleStriationTextures(runtime, '#7f1d1d', '#b91c1c');

    const boneMat = new THREE.MeshStandardMaterial({
      map: boneTex.colorMap,
      bumpMap: boneTex.bumpMap,
      bumpScale: 0.02,
      roughness: 0.45,
    });
    const tendonMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      roughness: 0.26,
      clearcoat: 0.55,
      sheen: 0.65,
      sheenColor: new THREE.Color(0xffffff),
    });

    // 1. Articulated Humerus + Condyle + Forearm Pivot (Radius & Ulna)
    const humerus = makeOrganicTube(
      [[-1.4, 2.35, 0], [-1.38, 1.0, 0.03], [-1.36, -0.35, 0]],
      (t) => 0.16 + 0.14 * Math.pow(Math.abs(t - 0.5) * 2, 2.4),
      20,
      seg,
      boneMat
    );
    tagBioPart(root, runtime, 'tendon', humerus);

    const elbowJoint = new THREE.Mesh(
      makeSculptedOrganGeometry(0.28, seg, seg, 1.15, 0.9, 1.05, 4, 0.04),
      new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, roughness: 0.16, clearcoat: 0.75 })
    );
    elbowJoint.position.set(-1.36, -0.46, 0);
    tagBioPart(root, runtime, 'tendon', elbowJoint);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(-1.36, -0.46, 0);
    const radiusBone = makeOrganicTube(
      [[0, 0.05, 0.09], [1.1, 0.06, 0.1], [2.2, 0.08, 0.07]],
      (t) => 0.09 + 0.06 * Math.pow(Math.abs(t - 0.5) * 2, 2),
      18,
      16,
      boneMat
    );
    const ulnaBone = makeOrganicTube(
      [[-0.14, -0.06, -0.09], [1.0, -0.09, -0.1], [2.18, -0.06, -0.07]],
      (t) => 0.13 * (1 - t * 0.45),
      18,
      16,
      boneMat
    );
    forearmPivot.add(radiusBone, ulnaBone);
    forearmPivot.userData.skipExplode = true;
    tagBioPart(root, runtime, 'tendon', forearmPivot);

    // 2. Sculpted Fusiform Biceps Brachii (belly + glistening proximal/distal tendons)
    const bicepsMat = new THREE.MeshPhysicalMaterial({
      map: muscleTex.colorMap,
      bumpMap: muscleTex.bumpMap,
      bumpScale: 0.035,
      roughness: 0.36,
      clearcoat: 0.48,
      clearcoatRoughness: 0.25,
    });
    const bicepsPts = Array.from({ length: 18 }, (_, i) => {
      const t = i / 17;
      const y = -0.95 + t * 1.9;
      const r = 0.09 + 0.36 * Math.pow(Math.sin(t * Math.PI), 0.75);
      return new THREE.Vector2(r, y);
    });
    const bicepsMesh = new THREE.Mesh(new THREE.LatheGeometry(bicepsPts, seg), bicepsMat);
    bicepsMesh.position.set(-0.98, 0.92, 0.04);
    bicepsMesh.scale.set(0.88, 1.0, 1.04);
    tagBioPart(root, runtime, 'biceps', bicepsMesh, new THREE.Vector3(0.45, 0.15, 0.65));

    // Distal Bicipital Tendon wrapping to Radius
    const bicepsTendon = makeOrganicTube(
      [[-0.98, 0.02, 0.04], [-0.96, -0.25, 0.07], [-0.72, -0.38, 0.09]],
      (t) => 0.1 - 0.04 * t,
      14,
      14,
      tendonMat
    );
    tagBioPart(root, runtime, 'tendon', bicepsTendon, new THREE.Vector3(0.35, -0.15, 0.45));

    // 3. Sculpted Posterior Triceps Brachii
    const tricepsMat = new THREE.MeshPhysicalMaterial({
      map: deepMuscleTex.colorMap,
      bumpMap: deepMuscleTex.bumpMap,
      bumpScale: 0.035,
      roughness: 0.42,
      clearcoat: 0.4,
    });
    const tricepsMesh = new THREE.Mesh(new THREE.LatheGeometry(bicepsPts, seg), tricepsMat);
    tricepsMesh.position.set(-1.74, 0.98, -0.02);
    tricepsMesh.scale.set(0.78, 1.08, 0.92);
    tagBioPart(root, runtime, 'triceps', tricepsMesh, new THREE.Vector3(-0.65, 0.15, -0.4));

    // 4. Magnified 3D Sarcomere & Myofibril Display
    const sarcoGrp = new THREE.Group();
    sarcoGrp.position.set(1.55, 1.25, 0);

    // Z-Disc protein zig-zag plates
    const zMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.25, clearcoat: 0.5, metalness: 0.15 });
    const zLeft = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.68, 1.1), zMat);
    zLeft.position.x = -1.18;
    const zRight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.68, 1.1), zMat);
    zRight.position.x = 1.18;
    sarcoGrp.add(zLeft, zRight);

    const actinMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.32, metalness: 0.1 });
    const actinLeftGrp = new THREE.Group();
    const actinRightGrp = new THREE.Group();
    [-0.55, -0.18, 0.18, 0.55].forEach((yOff) => {
      [-0.25, 0.25].forEach((zOff) => {
        const aL = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.88, 10), actinMat);
        aL.rotation.z = Math.PI / 2;
        aL.position.set(-0.72, yOff, zOff);
        actinLeftGrp.add(aL);

        const aR = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.88, 10), actinMat);
        aR.rotation.z = Math.PI / 2;
        aR.position.set(0.72, yOff, zOff);
        actinRightGrp.add(aR);
      });
    });
    sarcoGrp.add(actinLeftGrp, actinRightGrp);
    tagBioPart(root, runtime, 'actin_myosin', sarcoGrp, new THREE.Vector3(0.65, 0.35, 0));

    // Thick Myosin filaments studded with protruding cross-bridge heads
    const myosinGrp = new THREE.Group();
    myosinGrp.position.set(1.55, 1.25, 0);
    const myosinMat = new THREE.MeshPhysicalMaterial({ color: 0xf43f5e, roughness: 0.32, clearcoat: 0.4 });
    [-0.36, 0, 0.36].forEach((yOff) => {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 1.26, 14), myosinMat);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.set(0, yOff, 0);
      myosinGrp.add(shaft);
      for (let h = -0.5; h <= 0.5; h += 0.25) {
        if (Math.abs(h) < 0.05) continue; // bare H-zone center
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), myosinMat);
        head.position.set(h, yOff + (h > 0 ? 0.09 : -0.09), 0.05);
        myosinGrp.add(head);
      }
    });
    tagBioPart(root, runtime, 'sarcomere', myosinGrp, new THREE.Vector3(0.65, 0.35, 0.45));

    // 5. Cutaway Muscle Fascicle Cylinder showing telescoping myofibrils
    const fascicleGrp = new THREE.Group();
    fascicleGrp.position.set(1.55, -0.95, 0);
    const epimysium = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.58, 0.95, seg, 1, false),
      new THREE.MeshPhysicalMaterial({
        map: muscleTex.colorMap,
        bumpMap: muscleTex.bumpMap,
        bumpScale: 0.03,
        roughness: 0.4,
        clearcoat: 0.35,
      })
    );
    epimysium.rotation.z = Math.PI / 2;
    fascicleGrp.add(epimysium);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const fiber = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 1.38, 12),
        bicepsMat
      );
      fiber.rotation.z = Math.PI / 2;
      fiber.position.set(0.22, Math.sin(a) * 0.28, Math.cos(a) * 0.28);
      fascicleGrp.add(fiber);
    }
    tagBioPart(root, runtime, 'fascicle', fascicleGrp, new THREE.Vector3(0.5, -0.5, 0.4));

    runtime.anim = { forearmPivot, bicepsMesh, tricepsMesh, zLeft, zRight, actinLeftGrp, actinRightGrp };
  }

  // =========================================================================
  // 3. RESPIRATORY SYSTEM (Larynx, C-Ring Trachea, Wet Lobed Lungs w/ Cardiac Notch, Diaphragm, Alveoli)
  // =========================================================================
  else if (modelId === 'respiratory_system') {
    const lungTex = createLungTissueTexture(runtime);

    // 1. Larynx (Thyroid Cartilage Shield) + Trachea with 10 C-shaped cartilage rings
    const tracheaGrp = new THREE.Group();
    const cartMat = new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.24, clearcoat: 0.5 });
    const larynx = new THREE.Mesh(
      makeSculptedOrganGeometry(0.36, seg, seg, 1.0, 1.15, 0.95, 3, 0.05),
      cartMat
    );
    larynx.position.set(0, 2.38, 0.04);
    tracheaGrp.add(larynx);

    const windpipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 1.85, seg),
      new THREE.MeshPhysicalMaterial({ color: 0xf48b99, roughness: 0.45, clearcoat: 0.3 })
    );
    windpipe.position.y = 1.45;
    tracheaGrp.add(windpipe);

    for (let i = 0; i < 9; i++) {
      const cRing = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.036, 10, seg, Math.PI * 1.55), cartMat);
      cRing.rotation.x = Math.PI / 2;
      cRing.rotation.z = -Math.PI * 0.27;
      cRing.position.y = 0.72 + i * 0.18;
      tracheaGrp.add(cRing);
    }
    tagBioPart(root, runtime, 'trachea', tracheaGrp, new THREE.Vector3(0, 0.85, 0));

    // 2. Recursive Bronchial Tree
    const bronchiGrp = new THREE.Group();
    const bMatColor = 0xf47285;
    const branches: [number, number, number][][] = [
      [[0, 0.58, 0], [-0.55, 0.32, 0.02], [-1.05, 0.08, 0.08]],
      [[0, 0.58, 0], [0.58, 0.28, 0.02], [1.1, 0.02, 0.08]],
      [[-0.7, 0.24, 0.04], [-1.15, 0.55, 0.14], [-1.42, 0.72, 0.1]],
      [[-0.85, 0.15, 0.06], [-1.32, -0.45, 0.16], [-1.45, -0.82, 0.12]],
      [[0.72, 0.22, 0.04], [1.22, 0.52, 0.12], [1.48, 0.65, 0.08]],
      [[0.88, 0.12, 0.06], [1.32, -0.48, 0.15], [1.46, -0.88, 0.1]],
    ];
    branches.forEach((pts, i) => {
      bronchiGrp.add(makeTube(pts, i < 2 ? 0.15 : 0.075, bMatColor, 0.4));
    });
    tagBioPart(root, runtime, 'bronchi', bronchiGrp, new THREE.Vector3(0, 0.35, 0.55));

    // 3. Sculpted Asymmetrical Wet Pleural Lungs (Right 3-lobe contour, Left 2-lobe w/ Cardiac Notch)
    const lungMat = new THREE.MeshPhysicalMaterial({
      map: lungTex.colorMap,
      bumpMap: lungTex.bumpMap,
      bumpScale: 0.025,
      roughness: 0.28,
      clearcoat: 0.75,
      clearcoatRoughness: 0.16,
      transparent: true,
      opacity: 0.78,
    });

    const rightLungGeo = new THREE.SphereGeometry(0.95, seg, seg);
    const rPos = rightLungGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const x = rPos.getX(i);
      const y = rPos.getY(i);
      const z = rPos.getZ(i);
      // Taper apex up, broaden base flat over diaphragm, indent mediastinal face
      const taper = y > 0 ? 1 - y * 0.32 : 1.06;
      const flatBot = y < -0.55 ? -0.55 + (y + 0.55) * 0.45 : y;
      const medIndent = x > 0.2 ? x * 0.75 : x;
      rPos.setXYZ(i, medIndent * 0.88 * taper, flatBot * 1.48, z * 0.88 * taper);
    }
    rightLungGeo.computeVertexNormals();
    const lungR = new THREE.Mesh(rightLungGeo, lungMat);
    lungR.position.set(-1.08, 0.04, 0);
    tagBioPart(root, runtime, 'lungs_pleura', lungR, new THREE.Vector3(-0.75, 0.1, 0));

    // Left lung sculpted with realistic medial cardiac notch
    const leftLungGeo = new THREE.SphereGeometry(0.92, seg, seg);
    const lPos = leftLungGeo.attributes.position;
    for (let i = 0; i < lPos.count; i++) {
      const x = lPos.getX(i);
      const y = lPos.getY(i);
      const z = lPos.getZ(i);
      const taper = y > 0 ? 1 - y * 0.32 : 1.05;
      const flatBot = y < -0.55 ? -0.55 + (y + 0.55) * 0.45 : y;
      // Carve cardiac notch on lower-medial side (x < 0, y < 0.1)
      let notch = 0;
      if (x < -0.1 && y < 0.2 && y > -0.75) {
        notch = 0.26 * Math.sin(((y + 0.75) / 0.95) * Math.PI);
      }
      lPos.setXYZ(i, (x * 0.84 + notch) * taper, flatBot * 1.44, z * 0.86 * taper);
    }
    leftLungGeo.computeVertexNormals();
    const lungL = new THREE.Mesh(leftLungGeo, lungMat.clone());
    lungL.position.set(1.08, 0.02, 0);
    tagBioPart(root, runtime, 'lungs_pleura', lungL, new THREE.Vector3(0.75, 0.1, 0));

    // 4. Muscular Diaphragm Dome (muscle perimeter + pale central tendon)
    const diaMuscleTex = createMuscleStriationTextures(runtime, '#8f1d28', '#c83e4b');
    const diaphragm = new THREE.Mesh(
      new THREE.SphereGeometry(1.75, seg, seg, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new THREE.MeshPhysicalMaterial({
        map: diaMuscleTex.colorMap,
        bumpMap: diaMuscleTex.bumpMap,
        bumpScale: 0.03,
        roughness: 0.45,
        clearcoat: 0.35,
        side: THREE.DoubleSide,
      })
    );
    diaphragm.scale.set(1.18, 0.48, 0.68);
    diaphragm.position.set(0, -1.72, 0);
    tagBioPart(root, runtime, 'diaphragm', diaphragm, new THREE.Vector3(0, -0.75, 0));

    // 5. Enlarged Grape-like Alveolar Cluster + Capillary Network
    const alvGrp = new THREE.Group();
    alvGrp.position.set(2.45, -0.68, 0.55);
    const alvMat = new THREE.MeshPhysicalMaterial({
      color: 0xfecdd3,
      roughness: 0.24,
      clearcoat: 0.65,
      sheen: 0.4,
    });
    const sacOffsets = [
      [0, 0, 0], [0.3, 0.22, 0.1], [-0.28, 0.18, 0.14],
      [0.18, -0.26, 0.16], [-0.2, -0.22, -0.12], [0.04, 0.35, -0.14], [-0.08, -0.02, 0.3],
    ];
    sacOffsets.forEach(([ax, ay, az]) => {
      const sac = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), alvMat);
      sac.position.set(ax, ay, az);
      alvGrp.add(sac);
    });
    alvGrp.add(
      makeTube([[-0.48, 0.32, 0.2], [-0.08, 0.12, 0.36], [0.46, -0.28, 0.18]], 0.04, 0xef4444, 0.25),
      makeTube([[-0.44, -0.26, -0.16], [0.05, 0.26, -0.3], [0.48, 0.24, 0.05]], 0.04, 0x3b82f6, 0.25)
    );
    tagBioPart(root, runtime, 'alveoli', alvGrp, new THREE.Vector3(0.7, -0.2, 0.6));

    runtime.anim = { lungR, lungL, diaphragm };
  }

  // =========================================================================
  // 4. BRAIN & MYELINATED MOTOR NEURON (Gyri/Sulci Brain + Stellate Soma + Saltatory Impulse)
  // =========================================================================
  else if (modelId === 'nervous_neuron') {
    const brainTex = createBrainCortexTexture(runtime);

    // 1. Sculpted Cerebrum (Left/Right Gyri Hemispheres) + Striated Cerebellum + Medulla Stem
    const brainGrp = new THREE.Group();
    brainGrp.position.set(-2.0, 1.48, -0.35);
    const brainMat = new THREE.MeshPhysicalMaterial({
      map: brainTex.colorMap,
      bumpMap: brainTex.bumpMap,
      bumpScale: 0.085,
      roughness: 0.38,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    });
    const leftHemi = new THREE.Mesh(makeSculptedOrganGeometry(0.72, seg, seg, 1.15, 0.88, 0.72, 9, 0.06), brainMat);
    leftHemi.position.set(0, 0, -0.32);
    const rightHemi = new THREE.Mesh(makeSculptedOrganGeometry(0.72, seg, seg, 1.15, 0.88, 0.72, 9, 0.06), brainMat);
    rightHemi.position.set(0, 0, 0.32);

    const cerebellumMat = new THREE.MeshStandardMaterial({
      map: brainTex.colorMap,
      bumpMap: brainTex.bumpMap,
      bumpScale: 0.05,
      color: 0xd48a94,
      roughness: 0.55,
    });
    const cerebellum = new THREE.Mesh(makeSculptedOrganGeometry(0.4, 20, 20, 0.95, 0.82, 1.15, 12, 0.045), cerebellumMat);
    cerebellum.position.set(-0.46, -0.52, 0);

    const stem = makeOrganicTube(
      [[-0.08, -0.28, 0], [-0.14, -0.65, 0], [-0.22, -1.05, 0]],
      (t) => 0.22 - t * 0.08,
      14,
      16,
      new THREE.MeshPhysicalMaterial({ color: 0xf5d0d4, roughness: 0.4, clearcoat: 0.35 })
    );
    brainGrp.add(leftHemi, rightHemi, cerebellum, stem);
    tagBioPart(root, runtime, 'brain_cns', brainGrp, new THREE.Vector3(-0.7, 0.6, -0.4));

    // 2. Stellate Cell Body (Soma) + Translucent Membrane + Prominent Nucleus
    const somaGrp = new THREE.Group();
    somaGrp.position.set(-1.28, -0.16, 0.25);
    const soma = new THREE.Mesh(
      makeSculptedOrganGeometry(0.58, seg, seg, 1.05, 0.95, 0.92, 5, 0.06),
      new THREE.MeshPhysicalMaterial({
        color: 0x6366f1,
        roughness: 0.22,
        clearcoat: 0.65,
        transparent: true,
        opacity: 0.78,
      })
    );
    const nNucleus = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 18, 18),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 })
    );
    somaGrp.add(soma, nNucleus);
    tagBioPart(root, runtime, 'soma', somaGrp, new THREE.Vector3(-0.5, 0.3, 0.4));

    // 3. Tapered Branching Dendrites (rooting thick at soma -> fine tips)
    const dendGrp = new THREE.Group();
    dendGrp.position.set(-1.28, -0.16, 0.25);
    const dendMat = new THREE.MeshPhysicalMaterial({ color: 0x818cf8, roughness: 0.35, clearcoat: 0.4 });
    [2.1, 2.65, 3.15, 3.7, 4.25].forEach((ang, idx) => {
      const dx = Math.cos(ang) * 1.18;
      const dy = Math.sin(ang) * 1.08;
      const dz = (idx % 2 === 0 ? 1 : -1) * 0.35;
      dendGrp.add(
        makeOrganicTube(
          [[0, 0, 0], [dx * 0.48, dy * 0.48, dz * 0.4], [dx, dy, dz]],
          (t) => 0.14 * Math.pow(1 - t * 0.78, 1.2),
          14,
          12,
          dendMat
        )
      );
    });
    tagBioPart(root, runtime, 'dendrites', dendGrp, new THREE.Vector3(-0.85, 0, 0.3));

    // 4. Tapered Axon Hillock + Axon Core Fiber
    const axon = makeOrganicTube(
      [[-0.78, -0.16, 0.25], [0.25, -0.18, 0.25], [1.45, -0.15, 0.25], [2.55, -0.15, 0.25]],
      (t) => 0.072 + (t < 0.12 ? (0.12 - t) * 1.1 : 0),
      28,
      14,
      new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.25, clearcoat: 0.5 })
    );
    tagBioPart(root, runtime, 'axon_myelin', axon);

    // 5. Creamy-Gold Lipid Schwann Myelin Sheaths (Nodes of Ranvier visible between them)
    const myelinMat = new THREE.MeshPhysicalMaterial({
      color: 0xfef08a,
      roughness: 0.3,
      clearcoat: 0.6,
      sheen: 0.3,
    });
    [-0.12, 0.66, 1.44, 2.2].forEach((mx) => {
      const sheath = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.34, 12, seg), myelinMat);
      sheath.rotation.z = Math.PI / 2;
      sheath.position.set(mx, -0.16, 0.25);
      tagBioPart(root, runtime, 'axon_myelin', sheath, new THREE.Vector3(0, 0.45, 0.35));
    });

    // 6. Axon Terminals & Cupped Synaptic Boutons
    const synGrp = new THREE.Group();
    synGrp.position.set(2.55, -0.15, 0.25);
    const synMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.3, clearcoat: 0.4 });
    [
      [0.65, 0.46, 0.22],
      [0.74, 0.0, -0.24],
      [0.62, -0.46, 0.16],
    ].forEach(([tx, ty, tz]) => {
      synGrp.add(
        makeOrganicTube([[0, 0, 0], [tx * 0.5, ty * 0.5, tz * 0.5], [tx, ty, tz]], (t) => 0.05 * (1 - t * 0.4), 12, 10, synMat)
      );
      const knob = new THREE.Mesh(
        new THREE.SphereGeometry(0.135, 14, 14),
        new THREE.MeshPhysicalMaterial({
          color: 0x22c55e,
          emissive: 0x16a34a,
          emissiveIntensity: 0.3,
          roughness: 0.25,
          clearcoat: 0.7,
        })
      );
      knob.position.set(tx, ty, tz);
      synGrp.add(knob);
    });
    tagBioPart(root, runtime, 'synapse', synGrp, new THREE.Vector3(0.75, 0, 0.2));

    const impulseSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 16),
      new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x4ade80,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.76,
      })
    );
    impulseSphere.position.set(-0.7, -0.16, 0.25);
    root.add(impulseSphere);
    runtime.anim = { impulseSphere };
  }

  // =========================================================================
  // 5. DIGESTIVE TRACT (J-Stomach, Bilobed Liver, Gallbladder, Haustrated Colon)
  // =========================================================================
  else if (modelId === 'digestive_system') {
    const serosaMat = (c: number) =>
      new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 0.34,
        clearcoat: 0.65,
        clearcoatRoughness: 0.2,
      });

    // 1. Oesophagus
    const oesophagus = makeOrganicTube(
      [[0.02, 2.55, 0], [0.06, 1.85, 0], [0.2, 1.38, 0.04]],
      () => 0.14,
      18,
      16,
      serosaMat(0xf48b99)
    );
    tagBioPart(root, runtime, 'oesophagus', oesophagus, new THREE.Vector3(0, 0.75, 0));

    // 2. Sculpted Variable-Radius J-Shaped Stomach (Fundus -> Body -> Pylorus)
    const stomach = makeOrganicTube(
      [
        [0.2, 1.38, 0.04],
        [0.72, 1.32, 0.14],
        [0.95, 0.85, 0.2],
        [0.65, 0.42, 0.16],
        [0.1, 0.48, 0.05],
      ],
      (t) => 0.15 + 0.32 * Math.sin(t * Math.PI * 0.92),
      28,
      20,
      serosaMat(0xe1495b)
    );
    tagBioPart(root, runtime, 'stomach', stomach, new THREE.Vector3(0.7, 0.35, 0.4));

    // 3. Bilobed Liver (Right & Left tapered lobes) + Emerald Gallbladder
    const liverGrp = new THREE.Group();
    const liverMat = new THREE.MeshPhysicalMaterial({ color: 0x7f1d1d, roughness: 0.32, clearcoat: 0.68 });
    const rightLobe = new THREE.Mesh(makeSculptedOrganGeometry(0.8, seg, seg, 1.15, 0.72, 0.65, 3, 0.04), liverMat);
    rightLobe.position.set(-0.78, 1.12, 0.16);
    rightLobe.rotation.z = 0.22;
    const leftLobe = new THREE.Mesh(makeSculptedOrganGeometry(0.54, seg, seg, 1.1, 0.56, 0.55, 3, 0.03), liverMat);
    leftLobe.position.set(-0.08, 1.24, 0.2);
    leftLobe.rotation.z = -0.25;
    const gallbladder = new THREE.Mesh(
      makeSculptedOrganGeometry(0.16, 16, 16, 0.85, 1.38, 0.85, 3, 0.02),
      serosaMat(0x16a34a)
    );
    gallbladder.position.set(-0.52, 0.68, 0.34);
    gallbladder.rotation.z = 0.3;
    liverGrp.add(rightLobe, leftLobe, gallbladder);
    tagBioPart(root, runtime, 'liver_gallbladder', liverGrp, new THREE.Vector3(-0.75, 0.4, 0.45));

    // 4. Lobulated Pancreas
    const pancreas = new THREE.Mesh(
      makeSculptedOrganGeometry(0.45, 20, 20, 1.55, 0.42, 0.42, 10, 0.08),
      serosaMat(0xfacc15)
    );
    pancreas.rotation.z = 0.16;
    pancreas.position.set(0.28, 0.36, -0.22);
    tagBioPart(root, runtime, 'pancreas', pancreas, new THREE.Vector3(0.45, 0.1, -0.65));

    // 5. Tightly Coiled Small Intestine (Ileum & Jejunum loops)
    const smallPts: [number, number, number][] = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      const x = Math.sin(t * Math.PI * 6.5) * 0.64;
      const y = 0.04 - t * 1.18;
      const z = Math.cos(t * Math.PI * 5.2) * 0.28 + 0.08;
      smallPts.push([x, y, z]);
    }
    const smallIntestine = makeOrganicTube(smallPts, () => 0.135, 56, 14, serosaMat(0xfda4af));
    tagBioPart(root, runtime, 'small_intestine', smallIntestine, new THREE.Vector3(0, 0, 0.85));

    // 6. Sacculated Haustrated Colon Frame
    const colon = makeOrganicTube(
      [
        [-0.98, -1.28, 0],
        [-1.08, -0.1, 0.08],
        [-0.92, 0.22, 0.12],
        [0.0, 0.16, 0.18],
        [0.95, 0.2, 0.12],
        [1.06, -0.88, 0.05],
        [0.45, -1.35, -0.05],
        [0.05, -1.78, -0.1],
      ],
      (t) => 0.2 + 0.048 * Math.abs(Math.sin(t * Math.PI * 16)),
      64,
      16,
      serosaMat(0xc2410c)
    );
    tagBioPart(root, runtime, 'large_intestine', colon, new THREE.Vector3(0, -0.65, -0.3));
  }

  // =========================================================================
  // 6. INSECT-POLLINATED FLOWER (Vein-Textured Petals, Cutaway Ovary/Ovules, Pollen Anthers)
  // =========================================================================
  else if (modelId === 'flower_reproduction') {
    const petalTex = createPetalTexture(runtime);

    const pedicel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.15, 1.8, seg),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.62 })
    );
    pedicel.position.y = -1.45;
    const receptacle = new THREE.Mesh(
      makeSculptedOrganGeometry(0.46, seg, seg, 1.2, 0.68, 1.2, 4, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 })
    );
    receptacle.position.y = -0.55;
    tagBioPart(root, runtime, 'sepal_receptacle', pedicel);
    tagBioPart(root, runtime, 'sepal_receptacle', receptacle);

    // Sculpted arched green Sepals
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sepal = makeOrganicTube(
        [
          [Math.cos(a) * 0.35, -0.56, Math.sin(a) * 0.35],
          [Math.cos(a) * 0.85, -0.52, Math.sin(a) * 0.85],
          [Math.cos(a) * 1.25, -0.7, Math.sin(a) * 1.25],
        ],
        (t) => 0.18 * (1 - t * 0.82),
        12,
        10,
        new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 })
      );
      tagBioPart(root, runtime, 'sepal_receptacle', sepal, new THREE.Vector3(Math.cos(a) * 0.4, -0.45, Math.sin(a) * 0.4));
    }

    // Layered Botanical Petals with radial gradient & venation
    const petalMat = new THREE.MeshPhysicalMaterial({
      map: petalTex,
      roughness: 0.42,
      sheen: 0.8,
      sheenColor: new THREE.Color(0xfecdd3),
      side: THREE.DoubleSide,
    });
    for (let ring = 0; ring < 2; ring++) {
      const count = 6;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + ring * 0.52;
        const pShape = new THREE.Shape();
        pShape.moveTo(0, 0);
        pShape.bezierCurveTo(-0.55, 0.55, -0.68, 1.35, 0, 1.65);
        pShape.bezierCurveTo(0.68, 1.35, 0.55, 0.55, 0, 0);
        const pGeo = new THREE.ShapeGeometry(pShape, 18);
        // Cup the petal gracefully outward
        const pPos = pGeo.attributes.position;
        for (let k = 0; k < pPos.count; k++) {
          const px = pPos.getX(k);
          const py = pPos.getY(k);
          pPos.setZ(k, -0.22 * Math.sin((py / 1.65) * Math.PI) + 0.14 * (px * px));
        }
        pGeo.computeVertexNormals();
        const petal = new THREE.Mesh(pGeo, petalMat);
        petal.position.set(Math.cos(a) * 0.34, -0.35 + ring * 0.08, Math.sin(a) * 0.34);
        petal.rotation.y = -a + Math.PI / 2;
        petal.rotation.x = 0.72 - ring * 0.16;
        tagBioPart(root, runtime, 'petals', petal, new THREE.Vector3(Math.cos(a) * 0.8, 0.15, Math.sin(a) * 0.8));
      }
    }

    // Central Pistil: Stigma & Style
    const style = makeOrganicTube(
      [[0, 0.32, 0], [0, 0.95, 0], [0, 1.5, 0]],
      (t) => 0.12 - t * 0.04,
      14,
      14,
      new THREE.MeshPhysicalMaterial({ color: 0x86efac, roughness: 0.35, clearcoat: 0.4 })
    );
    const stigma = new THREE.Mesh(
      makeSculptedOrganGeometry(0.24, 18, 18, 1.35, 0.65, 1.35, 4, 0.12),
      new THREE.MeshPhysicalMaterial({ color: 0xfde047, roughness: 0.25, clearcoat: 0.7 })
    );
    stigma.position.y = 1.55;
    tagBioPart(root, runtime, 'stigma_style', style, new THREE.Vector3(0, 0.65, 0));
    tagBioPart(root, runtime, 'stigma_style', stigma, new THREE.Vector3(0, 0.85, 0));

    // Cutaway Ovary + Visible Ovules
    const ovaryGrp = new THREE.Group();
    ovaryGrp.position.y = -0.08;
    const ovaryWall = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, seg, seg, 0, Math.PI * 1.38),
      new THREE.MeshPhysicalMaterial({ color: 0x4ade80, roughness: 0.38, clearcoat: 0.35, side: THREE.DoubleSide })
    );
    ovaryWall.scale.set(1, 1.25, 1);
    ovaryGrp.add(ovaryWall);
    const ovuleMat = new THREE.MeshPhysicalMaterial({ color: 0xfef9c3, roughness: 0.25, clearcoat: 0.5 });
    [0.16, -0.14].forEach((oy) => {
      [-0.13, 0.13].forEach((ox) => {
        const ovule = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), ovuleMat);
        ovule.position.set(ox, oy, 0);
        ovaryGrp.add(ovule);
      });
    });
    tagBioPart(root, runtime, 'ovary_ovules', ovaryGrp, new THREE.Vector3(0, 0.15, 0.65));

    // Stamens (Filaments + Bi-lobed Anthers)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.15;
      const stamenGrp = new THREE.Group();
      const filament = makeTube(
        [
          [Math.cos(a) * 0.34, -0.35, Math.sin(a) * 0.34],
          [Math.cos(a) * 0.62, 0.38, Math.sin(a) * 0.62],
          [Math.cos(a) * 0.72, 1.08, Math.sin(a) * 0.72],
        ],
        0.032,
        0xfef08a,
        0.35
      );
      const lobe1 = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.068, 0.18, 8, 12),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 })
      );
      lobe1.position.set(Math.cos(a) * 0.72, 1.15, Math.sin(a) * 0.72);
      lobe1.rotation.z = Math.PI / 2;
      lobe1.rotation.y = a;
      stamenGrp.add(filament, lobe1);
      tagBioPart(root, runtime, 'anther_filament', stamenGrp, new THREE.Vector3(Math.cos(a) * 0.5, 0.45, Math.sin(a) * 0.5));
    }
  }

  // =========================================================================
  // 7. HUMAN HEART (Beating Asymmetric Chambers, Coronary Vessels, Aortic Arch w/ 3 Branches)
  // =========================================================================
  else if (modelId === 'human_heart') {
    const heartTex = createMuscleStriationTextures(runtime, '#8f1d28', '#be123c');
    const oxMat = new THREE.MeshPhysicalMaterial({
      map: heartTex.colorMap,
      bumpMap: heartTex.bumpMap,
      bumpScale: 0.03,
      color: 0xdc2626,
      roughness: 0.3,
      clearcoat: 0.78,
    });
    const deoxMat = new THREE.MeshPhysicalMaterial({
      map: heartTex.colorMap,
      bumpMap: heartTex.bumpMap,
      bumpScale: 0.03,
      color: 0x1d4ed8,
      roughness: 0.32,
      clearcoat: 0.72,
    });

    const ra = new THREE.Mesh(makeSculptedOrganGeometry(0.58, seg, seg, 1.05, 0.95, 0.95, 4, 0.05), deoxMat);
    ra.position.set(-0.68, 0.68, 0.14);
    tagBioPart(root, runtime, 'ra', ra, new THREE.Vector3(-0.6, 0.4, 0.3));

    const rv = new THREE.Mesh(makeSculptedOrganGeometry(0.76, seg, seg, 0.92, 1.28, 0.88, 3, 0.04), deoxMat);
    rv.position.set(-0.42, -0.42, 0.16);
    rv.rotation.z = 0.22;
    tagBioPart(root, runtime, 'rv', rv, new THREE.Vector3(-0.5, -0.4, 0.35));

    const la = new THREE.Mesh(makeSculptedOrganGeometry(0.56, seg, seg, 1.05, 0.95, 0.92, 4, 0.05), oxMat);
    la.position.set(0.68, 0.74, 0.04);
    tagBioPart(root, runtime, 'la', la, new THREE.Vector3(0.6, 0.45, 0.3));

    const lv = new THREE.Mesh(makeSculptedOrganGeometry(0.86, seg, seg, 0.94, 1.42, 0.92, 3, 0.04), oxMat);
    lv.position.set(0.4, -0.52, 0.06);
    lv.rotation.z = -0.22;
    tagBioPart(root, runtime, 'lv', lv, new THREE.Vector3(0.55, -0.45, 0.3));

    // Aortic Arch + 3 Great Systemic Arterial Branches (Brachiocephalic, Left Carotid, Subclavian)
    const aortaGrp = new THREE.Group();
    const arch = makeTube(
      [[0.15, 0.45, 0], [0.22, 1.35, 0.04], [-0.18, 1.78, -0.05], [-0.52, 1.32, -0.28], [-0.45, -0.1, -0.46]],
      0.22,
      0xef4444,
      0.28
    );
    const b1 = makeTube([[0.12, 1.62, 0.02], [0.22, 2.15, 0.04]], 0.075, 0xef4444, 0.3);
    const b2 = makeTube([[-0.08, 1.76, -0.02], [-0.05, 2.24, -0.02]], 0.065, 0xef4444, 0.3);
    const b3 = makeTube([[-0.28, 1.72, -0.08], [-0.36, 2.18, -0.1]], 0.065, 0xef4444, 0.3);
    // Anterior Descending Coronary Artery
    const coronary = makeTube([[0.05, 0.5, 0.68], [0.02, -0.15, 0.8], [0.18, -0.88, 0.68]], 0.042, 0xf87171, 0.25);
    aortaGrp.add(arch, b1, b2, b3, coronary);
    tagBioPart(root, runtime, 'aorta', aortaGrp, new THREE.Vector3(0, 0.75, 0));

    runtime.anim = { ra, rv, la, lv };
  }

  // =========================================================================
  // 8. EUKARYOTIC ANIMAL CELL (Glass Cutaway + Folded Cristae Mitochondrion + Ribosome ER)
  // =========================================================================
  else if (modelId === 'animal_cell') {
    const mem = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, seg, seg, 0, Math.PI * 1.42),
      new THREE.MeshPhysicalMaterial({
        color: 0x22c55e,
        roughness: 0.16,
        clearcoat: 0.8,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
      })
    );
    tagBioPart(root, runtime, 'membrane', mem);

    const nucGrp = new THREE.Group();
    const nucShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.74, seg, seg, 0, Math.PI * 1.5),
      new THREE.MeshPhysicalMaterial({ color: 0x4f46e5, roughness: 0.25, clearcoat: 0.6, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    const nucleolus = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 18, 18),
      new THREE.MeshStandardMaterial({ color: 0xc7d2fe, roughness: 0.35 })
    );
    nucGrp.add(nucShell, nucleolus);
    tagBioPart(root, runtime, 'nucleus', nucGrp, new THREE.Vector3(0, 0.5, 0));

    // Rough ER Folded Membrane + Ribosome Studs
    const erGrp = new THREE.Group();
    const erTube = makeTube([[-0.78, 0.22, 0.2], [-1.18, 0.45, 0.35], [-1.26, -0.05, 0.5], [-0.95, -0.42, 0.3]], 0.12, 0x06b6d4, 0.35);
    erGrp.add(erTube);
    const riboMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 });
    [-0.95, -1.12, -1.24, -1.06].forEach((rx, idx) => {
      const r = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), riboMat);
      r.position.set(rx, 0.28 - idx * 0.2, 0.42);
      erGrp.add(r);
    });
    tagBioPart(root, runtime, 'er', erGrp, new THREE.Vector3(-0.6, 0.2, 0.4));

    // Mitochondrion Outer Shell + Inner Zigzag Cristae Ribbon
    const mitoGrp = new THREE.Group();
    mitoGrp.position.set(1.18, 0.42, 0.45);
    mitoGrp.rotation.z = -0.45;
    const mitoBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.25, 0.58, 10, seg),
      new THREE.MeshPhysicalMaterial({ color: 0xf97316, roughness: 0.28, clearcoat: 0.5, transparent: true, opacity: 0.72 })
    );
    const cristae = makeTube([[0, -0.3, 0.08], [0.1, -0.15, 0.1], [-0.1, 0, 0.1], [0.1, 0.15, 0.1], [0, 0.3, 0.08]], 0.032, 0xfef08a, 0.3);
    mitoGrp.add(mitoBody, cristae);
    tagBioPart(root, runtime, 'mitochondrion', mitoGrp, new THREE.Vector3(0.6, 0.3, 0.4));

    const golgiGrp = new THREE.Group();
    golgiGrp.position.set(0.85, -0.75, 0.55);
    [-0.14, 0, 0.14].forEach((gy, i) => {
      const sac = new THREE.Mesh(
        new THREE.TorusGeometry(0.32 - i * 0.04, 0.055, 10, 22, Math.PI),
        new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.28, clearcoat: 0.5 })
      );
      sac.position.y = gy;
      golgiGrp.add(sac);
    });
    tagBioPart(root, runtime, 'golgi', golgiGrp, new THREE.Vector3(0.5, -0.5, 0.45));

    const lyso = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 18, 18),
      new THREE.MeshPhysicalMaterial({ color: 0xf43f5e, roughness: 0.25, clearcoat: 0.65 })
    );
    lyso.position.set(-0.95, -0.82, 0.45);
    tagBioPart(root, runtime, 'lysosome', lyso, new THREE.Vector3(-0.5, -0.5, 0.4));

    runtime.anim = { spinGroup: mitoGrp };
  }

  // =========================================================================
  // 9. PLANT PARENCHYMA CELL (Hexagonal Cellulose Wall + Vacuole + Grana Chloroplasts)
  // =========================================================================
  else if (modelId === 'plant_cell') {
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(2.12, 2.12, 2.2, 6, 1, true),
      new THREE.MeshPhysicalMaterial({ color: 0x16a34a, roughness: 0.5, clearcoat: 0.25, transparent: true, opacity: 0.4, side: THREE.DoubleSide })
    );
    tagBioPart(root, runtime, 'cell_wall', wall);

    const vacuole = new THREE.Mesh(
      makeSculptedOrganGeometry(1.02, seg, seg, 1.15, 0.82, 0.9, 4, 0.05),
      new THREE.MeshPhysicalMaterial({ color: 0x0284c7, roughness: 0.12, transparent: true, opacity: 0.56, clearcoat: 0.8 })
    );
    tagBioPart(root, runtime, 'vacuole', vacuole, new THREE.Vector3(0, 0.65, 0));

    [
      [-1.25, 0.45, 0.45],
      [1.2, 0.5, -0.4],
      [-1.1, -0.45, -0.5],
    ].forEach(([cx, cy, cz]) => {
      const chloroGrp = new THREE.Group();
      chloroGrp.position.set(cx, cy, cz);
      chloroGrp.rotation.z = 0.6;
      const shell = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.22, 0.44, 10, 16),
        new THREE.MeshPhysicalMaterial({ color: 0x22c55e, roughness: 0.25, clearcoat: 0.5, transparent: true, opacity: 0.72 })
      );
      chloroGrp.add(shell);
      [-0.12, 0, 0.12].forEach((gy) => {
        const grana = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.11, 0.05, 12),
          new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.4 })
        );
        grana.position.y = gy;
        chloroGrp.add(grana);
      });
      tagBioPart(root, runtime, 'chloroplast', chloroGrp, new THREE.Vector3(cx * 0.4, cy * 0.3, cz * 0.4));
    });

    const pNuc = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, seg, seg),
      new THREE.MeshPhysicalMaterial({ color: 0x6366f1, roughness: 0.3, clearcoat: 0.5 })
    );
    pNuc.position.set(1.15, -0.45, 0.48);
    tagBioPart(root, runtime, 'p_nucleus', pNuc, new THREE.Vector3(0.55, -0.35, 0.45));

    const pMito = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.16, 0.36, 8, 14),
      new THREE.MeshPhysicalMaterial({ color: 0xf97316, roughness: 0.32, clearcoat: 0.45 })
    );
    pMito.position.set(-0.95, -0.55, 0.65);
    tagBioPart(root, runtime, 'p_mito', pMito, new THREE.Vector3(-0.45, -0.35, 0.45));
  }

  // =========================================================================
  // 10. KIDNEY NEPHRON (Cutaway Bowman's Cup + Glomerulus + Convoluted Tubules)
  // =========================================================================
  else if (modelId === 'nephron') {
    const bowmanGrp = new THREE.Group();
    bowmanGrp.position.set(-1.65, 1.1, 0);
    const cup = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, seg, seg, 0, Math.PI * 1.4),
      new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.38, clearcoat: 0.45, side: THREE.DoubleSide })
    );
    const glom = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.24, 0.06, 48, 10, 2, 3),
      new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.28, clearcoat: 0.6 })
    );
    bowmanGrp.add(cup, glom);
    tagBioPart(root, runtime, 'bowman', bowmanGrp, new THREE.Vector3(-0.65, 0.45, 0.25));

    const pct = makeTube(
      [[-1.12, 1.1, 0], [-0.75, 1.45, 0.25], [-0.45, 0.95, -0.15], [-0.15, 1.32, 0.2], [0.05, 0.85, 0]],
      0.13,
      0xf59e0b,
      0.35
    );
    tagBioPart(root, runtime, 'pct', pct, new THREE.Vector3(-0.2, 0.55, 0.3));

    const henle = makeTube(
      [[0.05, 0.85, 0], [0.08, -0.5, 0], [0.12, -1.65, 0.05], [0.38, -1.9, 0.05], [0.65, -1.65, 0], [0.68, 0.85, 0]],
      0.11,
      0xfbbf24,
      0.38
    );
    tagBioPart(root, runtime, 'henle', henle, new THREE.Vector3(0, -0.65, 0.3));

    const dctGrp = new THREE.Group();
    const dct = makeTube([[0.68, 0.85, 0], [1.0, 1.25, 0.2], [1.3, 0.9, -0.1], [1.55, 1.05, 0]], 0.13, 0xf59e0b, 0.35);
    const duct = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.21, 3.3, seg),
      new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.28, clearcoat: 0.55 })
    );
    duct.position.set(1.62, -0.15, 0);
    dctGrp.add(dct, duct);
    tagBioPart(root, runtime, 'dct', dctGrp, new THREE.Vector3(0.65, 0, 0.25));

    const drop = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 14, 14),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 0.55 })
    );
    drop.position.set(1.62, 1.1, 0);
    root.add(drop);
    runtime.anim = { filtrateDrop: drop };
  }

  // =========================================================================
  // 11. DICOT LEAF CROSS-SECTION (3D Tissue Block w/ Waxy Cuticle, Palisade & Stoma)
  // =========================================================================
  else if (modelId === 'leaf_flower') {
    const upperEpi = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.26, 2.2),
      new THREE.MeshPhysicalMaterial({ color: 0x86efac, roughness: 0.14, clearcoat: 0.85, transparent: true, opacity: 0.78 })
    );
    upperEpi.position.y = 1.25;
    tagBioPart(root, runtime, 'cuticle', upperEpi, new THREE.Vector3(0, 0.75, 0));

    const palGrp = new THREE.Group();
    const palMat = new THREE.MeshPhysicalMaterial({ color: 0x16a34a, roughness: 0.38, clearcoat: 0.35 });
    for (let x = -1.65; x <= 1.65; x += 0.66) {
      for (let z = -0.65; z <= 0.65; z += 0.65) {
        const cell = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.54, 8, 14), palMat);
        cell.position.set(x, 0.62, z);
        palGrp.add(cell);
      }
    }
    tagBioPart(root, runtime, 'palisade', palGrp, new THREE.Vector3(0, 0.35, 0));

    const veinGrp = new THREE.Group();
    veinGrp.position.set(0.85, -0.25, 0);
    const sheath = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 2.35, seg),
      new THREE.MeshPhysicalMaterial({ color: 0x334155, roughness: 0.5, transparent: true, opacity: 0.5 })
    );
    sheath.rotation.x = Math.PI / 2;
    const xylem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.45, 16), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }));
    xylem.rotation.x = Math.PI / 2;
    xylem.position.y = 0.16;
    const phloem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2.45, 16), new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 }));
    phloem.rotation.x = Math.PI / 2;
    phloem.position.y = -0.16;
    veinGrp.add(sheath, xylem, phloem);
    tagBioPart(root, runtime, 'vascular', veinGrp, new THREE.Vector3(0.65, 0, 0.45));

    const spongyGrp = new THREE.Group();
    const spMat = new THREE.MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.48, clearcoat: 0.25 });
    [[-1.4, -0.35, 0.4], [-0.75, -0.55, -0.4], [-0.1, -0.25, 0.5], [-1.1, -0.75, -0.2], [-0.3, -0.7, 0.25]].forEach(([sx, sy, sz]) => {
      const sp = new THREE.Mesh(makeSculptedOrganGeometry(0.28, 16, 16, 1.1, 0.9, 1.0, 4, 0.08), spMat);
      sp.position.set(sx, sy, sz);
      spongyGrp.add(sp);
    });
    tagBioPart(root, runtime, 'spongy', spongyGrp, new THREE.Vector3(-0.65, -0.2, 0.4));

    const lowerGrp = new THREE.Group();
    lowerGrp.position.y = -1.25;
    const lowL = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.24, 2.2), new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.45 }));
    lowL.position.x = -1.25;
    const lowR = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.24, 2.2), new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.45 }));
    lowR.position.x = 1.25;
    const guard1 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 10, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.35 }));
    guard1.rotation.x = Math.PI / 2;
    guard1.position.set(0, 0, 0.08);
    const guard2 = guard1.clone();
    guard2.rotation.z = Math.PI;
    guard2.position.set(0, 0, -0.08);
    lowerGrp.add(lowL, lowR, guard1, guard2);
    tagBioPart(root, runtime, 'stomata', lowerGrp, new THREE.Vector3(0, -0.75, 0));
  }

  return runtime;
}

/** Animate physiological processes at zero allocation cost per frame */
export function updateBiology3DAnimation(
  modelId: string,
  runtime: Bio3DRuntime | null,
  elapsed: number,
  explodeAmount: number
) {
  if (!runtime) return;
  const a = runtime.anim;

  if (modelId === 'human_anatomy_full' && a.heartOrgan && a.fullLungR && a.fullLungL && a.diagDome) {
    const phase = (elapsed * 1.25) % 1;
    const pulse = phase < 0.35 ? Math.sin((phase / 0.35) * Math.PI) : 0;
    a.heartOrgan.scale.setScalar(1 + pulse * 0.085);
    const breath = 0.5 + 0.5 * Math.sin(elapsed * 1.7);
    const sx = 1 + breath * 0.09;
    a.fullLungR.scale.set(sx, 1 + breath * 0.04, sx);
    a.fullLungL.scale.set(sx, 1 + breath * 0.04, sx);
    a.diagDome.position.y = 0.54 - breath * 0.045;
  } else if (modelId === 'respiratory_system' && a.lungR && a.lungL && a.diaphragm) {
    const breath = 0.5 + 0.5 * Math.sin(elapsed * 1.9);
    const sx = 1 + breath * 0.13;
    a.lungR.scale.set(sx, 1 + breath * 0.06, sx);
    a.lungL.scale.set(sx, 1 + breath * 0.06, sx);
    const diagBase = runtime.baseOffsets.get(a.diaphragm);
    if (diagBase) {
      a.diaphragm.position.y = diagBase.y - breath * 0.26 - explodeAmount * 0.75;
    }
  } else if (modelId === 'muscular_anatomy' && a.forearmPivot) {
    const flex = 0.5 + 0.5 * Math.sin(elapsed * 1.6);
    a.forearmPivot.rotation.z = flex * 1.15;
    if (a.bicepsMesh && a.tricepsMesh) {
      a.bicepsMesh.scale.set(0.88 + flex * 0.32, 1.0 - flex * 0.14, 1.04 + flex * 0.28);
      a.tricepsMesh.scale.set(0.78 + (1 - flex) * 0.22, 1.08 - (1 - flex) * 0.1, 0.92);
    }
    if (a.zLeft && a.zRight && a.actinLeftGrp && a.actinRightGrp) {
      const slide = flex * 0.26;
      a.zLeft.position.x = -1.18 + slide;
      a.zRight.position.x = 1.18 - slide;
      a.actinLeftGrp.position.x = slide;
      a.actinRightGrp.position.x = -slide;
    }
  } else if (modelId === 'human_heart' && a.ra && a.rv && a.la && a.lv) {
    const phase = (elapsed * 1.25) % 1;
    const atrialPulse = phase < 0.25 ? Math.sin((phase / 0.25) * Math.PI) : 0;
    const ventPulse = phase >= 0.2 && phase < 0.55 ? Math.sin(((phase - 0.2) / 0.35) * Math.PI) : 0;
    const aScale = 1 + atrialPulse * 0.09;
    const vScale = 1 - ventPulse * 0.085;
    a.ra.scale.setScalar(aScale);
    a.la.scale.setScalar(aScale);
    a.rv.scale.setScalar(vScale);
    a.lv.scale.setScalar(vScale);
  } else if (modelId === 'nervous_neuron' && a.impulseSphere) {
    const t = (elapsed * 0.65) % 1;
    a.impulseSphere.position.x = -0.7 + t * 3.25;
  } else if (modelId === 'nephron' && a.filtrateDrop) {
    const t = (elapsed * 0.45) % 1;
    a.filtrateDrop.position.y = 1.4 - t * 3.0;
  } else if (modelId === 'animal_cell' && a.spinGroup) {
    a.spinGroup.rotation.y = elapsed * 0.45;
  }
}
