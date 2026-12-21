import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Play,
  Pause,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Orbit,
  Sparkles,
  Scale,
  Compass,
  Layers,
  Rocket,
  Atom,
  X,
  Eye,
  EyeOff,
  Maximize2,
  BookOpen,
} from 'lucide-react';
import {
  SOLAR_SYSTEM_BODIES,
  getBodyById,
  type CelestialBodySpec,
  type PlanetId,
} from '../utils/solarSystemData';
import {
  createPlanetTextureSet,
  createMoonTextureSet,
  createRingTexture,
  createMilkyWayBackdropTexture,
  createStarSpriteTexture,
  createDiffractionStarTexture,
  createSunGlowTexture,
  createSunMaterial,
  createSunCoronaMaterial,
  createAtmosphereMaterial,
  applyDayNightEmissiveMask,
} from '../utils/solarSystemTextures';

type SectionTab = 'overview' | 'atmosphere' | 'moons' | 'physics';
type ScaleMode = 'visual' | 'proportional';

interface AsteroidItem {
  radius: number;
  angle: number;
  speed: number;
  yOffset: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotX: number;
  rotY: number;
  spin: number;
}

interface BodyRuntime {
  spec: CelestialBodySpec;
  rootGroup: THREE.Group;
  tiltGroup: THREE.Group;
  spinMesh: THREE.Mesh;
  cloudMesh?: THREE.Mesh;
  ringMesh?: THREE.Mesh;
  atmosphereMesh?: THREE.Mesh;
  orbitLine?: THREE.LineLoop;
  hitProxy: THREE.Mesh;
  angle: number;
  moons: Array<{
    pivot: THREE.Group;
    mesh: THREE.Mesh;
    orbitRing: THREE.LineLoop;
    orbitRadius: number;
    orbitSpeed: number;
    angle: number;
    baseScale: number;
  }>;
}

// Pre-allocated scratch math helpers — zero allocations inside animation ticks
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _eulerA = new THREE.Euler();
const _mat4A = new THREE.Matrix4();
const _scaleVec = new THREE.Vector3();
const _sunPos = new THREE.Vector3(0, 0, 0);
const _orbitSilver = new THREE.Color('#CBD5E1');

const OVERVIEW_TARGET = new THREE.Vector3(0, 0, 0);
const OVERVIEW_CAMERA_OFFSET = new THREE.Vector3(0, 29, 68);

function computeEllipticalOrbitPosition(
  spec: CelestialBodySpec,
  angle: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const a = spec.orbitRadiusVisual;
  if (a <= 0) {
    return out.set(0, 0, 0);
  }
  const e = spec.orbitEccentricity;
  const b = a * Math.sqrt(Math.max(0.1, 1 - e * e));
  const focalOffset = a * e;
  const xLocal = Math.cos(angle) * a - focalOffset;
  const zLocal = Math.sin(angle) * b;

  const incRad = THREE.MathUtils.degToRad(spec.orbitInclinationDeg);
  const cosInc = Math.cos(incRad);
  const sinInc = Math.sin(incRad);

  const yRot = zLocal * sinInc;
  const zRot = zLocal * cosInc;
  return out.set(xLocal, yRot, zRot);
}

function remapRingRadialUVs(
  geo: THREE.RingGeometry,
  innerRadius: number,
  outerRadius: number
): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const span = Math.max(0.0001, outerRadius - innerRadius);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.sqrt(x * x + y * y);
    const u = (r - innerRadius) / span;
    uv.setXY(i, THREE.MathUtils.clamp(u, 0, 1), 0.5);
  }
  uv.needsUpdate = true;
}

export interface SolarSystem3DViewProps {
  requestedPlanet?: PlanetId | null;
  requestedPlanetSeq?: number;
  onActivePlanetChange?: (id: PlanetId | null) => void;
}

export const SolarSystem3DView: React.FC<SolarSystem3DViewProps> = ({
  requestedPlanet = null,
  requestedPlanetSeq = 0,
  onActivePlanetChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [selectedBodyId, setSelectedBodyId] = useState<PlanetId | null>(requestedPlanet);
  const [sectionTab, setSectionTab] = useState<SectionTab>('overview');
  const [isInspectorCollapsed, setIsInspectorCollapsed] = useState<boolean>(true);
  const [isDockCollapsed, setIsDockCollapsed] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [showOrbits, setShowOrbits] = useState<boolean>(true);
  const [showMoons, setShowMoons] = useState<boolean>(true);
  const [showAsteroidBelt, setShowAsteroidBelt] = useState<boolean>(true);
  const [scaleMode, setScaleMode] = useState<ScaleMode>('visual');
  const [hoveredBodyName, setHoveredBodyName] = useState<string | null>(null);
  const [earthMassKg, setEarthMassKg] = useState<string>('70');
  const [webglError, setWebglError] = useState<string | null>(null);

  // Refs synced to animation loop so Three.js never restarts on UI state changes
  const selectedBodyIdRef = useRef<PlanetId | null>(selectedBodyId);
  selectedBodyIdRef.current = selectedBodyId;

  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;

  const speedRef = useRef<number>(speedMultiplier);
  speedRef.current = speedMultiplier;

  const showOrbitsRef = useRef<boolean>(showOrbits);
  showOrbitsRef.current = showOrbits;

  const showMoonsRef = useRef<boolean>(showMoons);
  showMoonsRef.current = showMoons;

  const showAsteroidBeltRef = useRef<boolean>(showAsteroidBelt);
  showAsteroidBeltRef.current = showAsteroidBelt;

  const scaleModeRef = useRef<ScaleMode>(scaleMode);
  scaleModeRef.current = scaleMode;

  const transitionRef = useRef<{
    active: boolean;
    desiredOffset: THREE.Vector3;
    lastTargetPos: THREE.Vector3;
    hasLastTargetPos: boolean;
  }>({
    active: true,
    desiredOffset: OVERVIEW_CAMERA_OFFSET.clone(),
    lastTargetPos: new THREE.Vector3(0, 0, 0),
    hasLastTargetPos: false,
  });

  const bodyRuntimesRef = useRef<Map<PlanetId, BodyRuntime>>(new Map());
  const asteroidMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const selectedBody: CelestialBodySpec | null = useMemo(
    () => (selectedBodyId ? getBodyById(selectedBodyId) : null),
    [selectedBodyId]
  );

  // Focus camera helper when user picks any planet or resets back to overview
  const focusBody = (id: PlanetId | null) => {
    setSelectedBodyId(id);
    if (onActivePlanetChange) {
      onActivePlanetChange(id);
    }
    if (id !== null) {
      // View the unobstructed 3D planet closely first before opening its info panel
      setIsInspectorCollapsed(true);
    }

    const runtime = id ? bodyRuntimesRef.current.get(id) : undefined;
    if (id && runtime) {
      const spec = runtime.spec;
      const activeScale =
        scaleModeRef.current === 'proportional' ? spec.radiusTrueScale : spec.radiusVisual;
      const dist =
        id === 'sun'
          ? activeScale * 3.1
          : spec.ring
            ? activeScale * 4.4
            : Math.max(3.0, activeScale * 3.55);

      // Frame slightly offset so sunlit side & orbital ring plane look dramatic
      runtime.rootGroup.getWorldPosition(_vec3A);
      const radialDir =
        id === 'sun'
          ? _vec3B.set(0.35, 0.32, 0.88).normalize()
          : _vec3B.copy(_vec3A).normalize().multiplyScalar(-1).add(new THREE.Vector3(0.45, 0.42, 0.55)).normalize();

      transitionRef.current.desiredOffset.copy(radialDir).multiplyScalar(dist);
      transitionRef.current.active = true;
      transitionRef.current.lastTargetPos.copy(_vec3A);
      transitionRef.current.hasLastTargetPos = true;
    } else {
      transitionRef.current.desiredOffset.copy(OVERVIEW_CAMERA_OFFSET);
      transitionRef.current.active = true;
      transitionRef.current.hasLastTargetPos = false;
    }
  };

  const handleStepPlanet = (dir: -1 | 1) => {
    if (!selectedBodyId) {
      focusBody(dir === 1 ? 'sun' : 'pluto');
      return;
    }
    const idx = SOLAR_SYSTEM_BODIES.findIndex((b) => b.id === selectedBodyId);
    const nextIdx = (idx + dir + SOLAR_SYSTEM_BODIES.length) % SOLAR_SYSTEM_BODIES.length;
    focusBody(SOLAR_SYSTEM_BODIES[nextIdx].id);
  };

  // Sync external planet focus commands (e.g., clicking a planet in sidebar or URL)
  useEffect(() => {
    if (requestedPlanetSeq > 0) {
      focusBody(requestedPlanet);
    }
  }, [requestedPlanetSeq, requestedPlanet]);

  // Keyboard shortcut: 'H' toggles bottom dock, Escape exits focused planet section
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key.toLowerCase() === 'h') {
        setIsDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape' && selectedBodyIdRef.current) {
        focusBody(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Main Three.js WebGL initialization
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      // Probe hardware vs software renderer before choosing AA / shadow / DPR budgets
      const probeCanvas = document.createElement('canvas');
      const probeGl =
        (probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl')) as
          | WebGLRenderingContext
          | null;
      const debugInfo = probeGl?.getExtension('WEBGL_debug_renderer_info');
      const glRendererName =
        probeGl && debugInfo ? String(probeGl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : '';
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
        glRendererName
      );

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });

      const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 560);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = false;

      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';

      const maxAnisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 1);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#020306');

      // Subtle space reflection environment: sharpens ocean & ring glints while keeping night sides deep
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.09;

      const camera = new THREE.PerspectiveCamera(
        45,
        (container.clientWidth || 800) / Math.max(1, container.clientHeight || 560),
        0.1,
        1400
      );
      camera.position.copy(OVERVIEW_CAMERA_OFFSET);
      cameraRef.current = camera;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.065;
      controls.minDistance = 1.4;
      controls.maxDistance = 240;
      controls.maxPolarAngle = Math.PI * 0.96;
      controls.target.copy(OVERVIEW_TARGET);
      controlsRef.current = controls;

      const handleControlsStart = () => {
        // User manual orbit immediately overrides scripted camera approach
        transitionRef.current.active = false;
      };
      controls.addEventListener('start', handleControlsStart);

      // Disposables registry
      const geometriesToDispose: THREE.BufferGeometry[] = [];
      const materialsToDispose: THREE.Material[] = [];
      const texturesToDispose: THREE.Texture[] = [];

      // 1. Deep-Space Milky Way Backdrop Dome
      const milkyWayTex = createMilkyWayBackdropTexture(maxAnisotropy);
      texturesToDispose.push(milkyWayTex);
      const skyGeo = new THREE.SphereGeometry(520, 48, 24);
      const skyMat = new THREE.MeshBasicMaterial({
        map: milkyWayTex,
        side: THREE.BackSide,
        depthWrite: false,
      });
      geometriesToDispose.push(skyGeo);
      materialsToDispose.push(skyMat);
      scene.add(new THREE.Mesh(skyGeo, skyMat));

      // 2. Two-Tier Astrophotography Starfield (Pinpoint stars + bright diffraction stars)
      const starSpriteTex = createStarSpriteTexture();
      const diffractionStarTex = createDiffractionStarTexture();
      texturesToDispose.push(starSpriteTex, diffractionStarTex);

      const buildStarLayer = (
        count: number,
        size: number,
        tex: THREE.Texture,
        opacity: number,
        seedOffset: number
      ) => {
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const palette = [
          new THREE.Color('#DBEAFE'),
          new THREE.Color('#FFFFFF'),
          new THREE.Color('#FEF3C7'),
          new THREE.Color('#BAE6FD'),
        ];

        for (let i = 0; i < count; i++) {
          const idx = i + seedOffset;
          const u = ((idx * 0.61803398875) % 1 + 1) % 1;
          const v = Math.sin(idx * 12.9898) * 43758.5453;
          const vr = v - Math.floor(v);
          const theta = u * Math.PI * 2;
          const phi = Math.acos(2 * vr - 1);
          const radius = 290 + (idx % 180);
          positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
          positions[i * 3 + 1] = radius * Math.cos(phi);
          positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

          const col = palette[idx % palette.length];
          const bright = 0.45 + ((idx * 37) % 55) / 100;
          colors[i * 3] = col.r * bright;
          colors[i * 3 + 1] = col.g * bright;
          colors[i * 3 + 2] = col.b * bright;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        const mat = new THREE.PointsMaterial({
          size,
          map: tex,
          vertexColors: true,
          transparent: true,
          opacity,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        geometriesToDispose.push(geo);
        materialsToDispose.push(mat);
        scene.add(new THREE.Points(geo, mat));
      };

      buildStarLayer(isSoftwareGl ? 1100 : 2200, 1.35, starSpriteTex, 0.9, 0);
      buildStarLayer(isSoftwareGl ? 60 : 120, 4.1, diffractionStarTex, 0.85, 5003);

      // 3. Solar & Cosmic Lighting (High terminator contrast without 6-pass cube-shadow lag)
      const sunPointLight = new THREE.PointLight('#FFF3DC', 4.8, 0, 0);
      sunPointLight.position.copy(_sunPos);
      scene.add(sunPointLight);

      const cosmicHemi = new THREE.HemisphereLight('#7DD3FC', '#020617', 0.11);
      scene.add(cosmicHemi);

      // Shared Geometries & Moon Texture Set
      const sphereHiGeo = new THREE.SphereGeometry(1, isSoftwareGl ? 28 : 44, isSoftwareGl ? 18 : 30);
      const sphereMidGeo = new THREE.SphereGeometry(1, 22, 14);
      const hitSphereGeo = new THREE.SphereGeometry(1, 12, 8);
      geometriesToDispose.push(sphereHiGeo, sphereMidGeo, hitSphereGeo);

      const sharedMoonTex = createMoonTextureSet(maxAnisotropy);
      texturesToDispose.push(sharedMoonTex.map, sharedMoonTex.bumpMap);

      const sunMaterial = createSunMaterial();
      const sunCoronaMaterial = createSunCoronaMaterial();
      const sunGlowInnerTex = createSunGlowTexture(true);
      const sunGlowOuterTex = createSunGlowTexture(false);
      texturesToDispose.push(sunGlowInnerTex, sunGlowOuterTex);

      const sunGlowInnerMat = new THREE.SpriteMaterial({
        map: sunGlowInnerTex,
        color: '#FFF4D6',
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sunGlowOuterMat = new THREE.SpriteMaterial({
        map: sunGlowOuterTex,
        color: '#FF9F38',
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      materialsToDispose.push(sunMaterial, sunCoronaMaterial, sunGlowInnerMat, sunGlowOuterMat);

      let sunCoronaMesh: THREE.Mesh | null = null;
      let sunGlowInnerSprite: THREE.Sprite | null = null;
      let sunGlowOuterSprite: THREE.Sprite | null = null;

      const hitProxies: THREE.Mesh[] = [];
      const runtimes = new Map<PlanetId, BodyRuntime>();

      // 4. Build Sun + 8 Planets + Pluto + Rings + Moons + Orbits
      for (const spec of SOLAR_SYSTEM_BODIES) {
        const rootGroup = new THREE.Group();
        scene.add(rootGroup);

        const tiltGroup = new THREE.Group();
        tiltGroup.rotation.z = THREE.MathUtils.degToRad(spec.axialTiltDeg);
        rootGroup.add(tiltGroup);

        let spinMesh: THREE.Mesh;
        let cloudMesh: THREE.Mesh | undefined;
        let atmosphereMesh: THREE.Mesh | undefined;
        let ringMesh: THREE.Mesh | undefined;

        if (spec.id === 'sun') {
          spinMesh = new THREE.Mesh(sphereHiGeo, sunMaterial);
          spinMesh.scale.setScalar(spec.radiusVisual);
          tiltGroup.add(spinMesh);

          sunCoronaMesh = new THREE.Mesh(sphereHiGeo, sunCoronaMaterial);
          sunCoronaMesh.scale.setScalar(spec.radiusVisual * 1.08);
          tiltGroup.add(sunCoronaMesh);

          sunGlowInnerSprite = new THREE.Sprite(sunGlowInnerMat);
          sunGlowInnerSprite.scale.setScalar(spec.radiusVisual * 3.15);
          rootGroup.add(sunGlowInnerSprite);

          sunGlowOuterSprite = new THREE.Sprite(sunGlowOuterMat);
          sunGlowOuterSprite.scale.setScalar(spec.radiusVisual * 5.9);
          rootGroup.add(sunGlowOuterSprite);
        } else {
          const texSet = createPlanetTextureSet(spec.id, maxAnisotropy);
          texturesToDispose.push(texSet.map);
          if (texSet.bumpMap) texturesToDispose.push(texSet.bumpMap);
          if (texSet.roughnessMap) texturesToDispose.push(texSet.roughnessMap);
          if (texSet.nightMap) texturesToDispose.push(texSet.nightMap);
          if (texSet.cloudMap) texturesToDispose.push(texSet.cloudMap);

          const bumpScaleByPlanet: Partial<Record<PlanetId, number>> = {
            mercury: 0.055,
            venus: 0.018,
            earth: 0.044,
            mars: 0.055,
            jupiter: 0.014,
            pluto: 0.036,
          };

          const planetMat = new THREE.MeshStandardMaterial({
            map: texSet.map,
            bumpMap: texSet.bumpMap,
            bumpScale: bumpScaleByPlanet[spec.id] ?? 0.024,
            roughnessMap: texSet.roughnessMap,
            roughness: spec.id === 'earth' ? 0.84 : 0.87,
            metalness: 0.02,
            emissive: texSet.nightMap ? new THREE.Color('#FFCA6B') : new THREE.Color('#000000'),
            emissiveMap: texSet.nightMap,
            emissiveIntensity: texSet.nightMap ? 1.15 : 0,
          });

          if (texSet.nightMap) {
            applyDayNightEmissiveMask(planetMat);
          }

          materialsToDispose.push(planetMat);

          spinMesh = new THREE.Mesh(sphereHiGeo, planetMat);
          spinMesh.scale.setScalar(spec.radiusVisual);
          if (spec.id === 'earth') {
            spinMesh.rotation.y = -1.75;
          }
          tiltGroup.add(spinMesh);

          // Earth independent drifting cloud shell
          if (spec.hasClouds && texSet.cloudMap) {
            const cloudMat = new THREE.MeshStandardMaterial({
              map: texSet.cloudMap,
              transparent: true,
              opacity: 0.78,
              depthWrite: false,
              roughness: 0.94,
              metalness: 0.0,
            });
            materialsToDispose.push(cloudMat);
            cloudMesh = new THREE.Mesh(sphereHiGeo, cloudMat);
            cloudMesh.scale.setScalar(spec.radiusVisual * 1.016);
            tiltGroup.add(cloudMesh);
          }

          // Fresnel atmospheric scattering halo
          if (spec.hasAtmosphere && spec.atmosphereColor) {
            const atmoMat = createAtmosphereMaterial(
              spec.atmosphereColor,
              spec.atmosphereIntensity ?? 0.5
            );
            materialsToDispose.push(atmoMat);
            atmosphereMesh = new THREE.Mesh(sphereHiGeo, atmoMat);
            atmosphereMesh.scale.setScalar(spec.radiusVisual * 1.055);
            tiltGroup.add(atmosphereMesh);
          }

          // Planetary Ring Disks (Saturn, Uranus, Jupiter, Neptune)
          if (spec.ring) {
            const innerR = spec.ring.innerScale;
            const outerR = spec.ring.outerScale;
            const ringGeo = new THREE.RingGeometry(innerR, outerR, 96, 1);
            remapRingRadialUVs(ringGeo, innerR, outerR);
            const ringTex = createRingTexture(spec.ring.style, maxAnisotropy);
            geometriesToDispose.push(ringGeo);
            texturesToDispose.push(ringTex);

            const ringMat = new THREE.MeshStandardMaterial({
              map: ringTex,
              transparent: true,
              side: THREE.DoubleSide,
              depthWrite: false,
              roughness: 0.72,
              metalness: 0.02,
            });
            materialsToDispose.push(ringMat);

            ringMesh = new THREE.Mesh(ringGeo, ringMat);
            ringMesh.rotation.x = Math.PI / 2;
            ringMesh.scale.setScalar(spec.radiusVisual);
            tiltGroup.add(ringMesh);
          }
        }

        // Elliptical Orbit Path (Sleek silvery-white astrophotography rings)
        let orbitLine: THREE.LineLoop | undefined;
        if (spec.orbitRadiusVisual > 0) {
          const segments = 180;
          const pts: number[] = [];
          const tmp = new THREE.Vector3();
          for (let s = 0; s < segments; s++) {
            const a = (s / segments) * Math.PI * 2;
            computeEllipticalOrbitPosition(spec, a, tmp);
            pts.push(tmp.x, tmp.y, tmp.z);
          }
          const orbitGeo = new THREE.BufferGeometry();
          orbitGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
          const orbitMat = new THREE.LineBasicMaterial({
            color: '#CBD5E1',
            transparent: true,
            opacity: spec.id === 'pluto' ? 0.16 : 0.28,
          });
          geometriesToDispose.push(orbitGeo);
          materialsToDispose.push(orbitMat);
          orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
          scene.add(orbitLine);
        }

        // Moons
        const moonEntries: BodyRuntime['moons'] = [];
        for (let mIdx = 0; mIdx < spec.moons.length; mIdx++) {
          const m = spec.moons[mIdx];
          const moonPivot = new THREE.Group();
          moonPivot.rotation.x = THREE.MathUtils.degToRad((mIdx % 2 === 0 ? 1 : -1) * (3 + mIdx * 2));
          rootGroup.add(moonPivot);

          const moonMat = new THREE.MeshStandardMaterial({
            map: sharedMoonTex.map,
            bumpMap: sharedMoonTex.bumpMap,
            bumpScale: 0.042,
            color: new THREE.Color(m.color),
            roughness: 0.92,
            metalness: 0.02,
          });
          materialsToDispose.push(moonMat);
          const moonMesh = new THREE.Mesh(sphereMidGeo, moonMat);
          moonMesh.scale.setScalar(m.radiusVisual);
          const startAng = mIdx * 2.1 + 0.5;
          moonMesh.position.set(
            Math.cos(startAng) * m.orbitRadius,
            0,
            Math.sin(startAng) * m.orbitRadius
          );
          moonPivot.add(moonMesh);

          const moonSegs = 64;
          const moonPts: number[] = [];
          for (let ms = 0; ms < moonSegs; ms++) {
            const ma = (ms / moonSegs) * Math.PI * 2;
            moonPts.push(Math.cos(ma), 0, Math.sin(ma));
          }
          const moonOrbitGeo = new THREE.BufferGeometry();
          moonOrbitGeo.setAttribute('position', new THREE.Float32BufferAttribute(moonPts, 3));
          const moonOrbitMat = new THREE.LineBasicMaterial({
            color: '#CBD5E1',
            transparent: true,
            opacity: 0.18,
          });
          geometriesToDispose.push(moonOrbitGeo);
          materialsToDispose.push(moonOrbitMat);
          const moonOrbitRing = new THREE.LineLoop(moonOrbitGeo, moonOrbitMat);
          moonOrbitRing.scale.setScalar(m.orbitRadius);
          moonPivot.add(moonOrbitRing);

          moonEntries.push({
            pivot: moonPivot,
            mesh: moonMesh,
            orbitRing: moonOrbitRing,
            orbitRadius: m.orbitRadius,
            orbitSpeed: m.orbitSpeed,
            angle: startAng,
            baseScale: m.radiusVisual,
          });
        }

        // Generous invisible raycast hit proxy for effortless planet selection
        const hitMat = new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        materialsToDispose.push(hitMat);
        const hitProxy = new THREE.Mesh(hitSphereGeo, hitMat);
        hitProxy.scale.setScalar(Math.max(spec.radiusVisual * 1.45, 1.45));
        hitProxy.userData = { bodyId: spec.id, bodyName: spec.name };
        rootGroup.add(hitProxy);
        hitProxies.push(hitProxy);

        computeEllipticalOrbitPosition(spec, spec.initialAngle, _vec3A);
        rootGroup.position.copy(_vec3A);

        runtimes.set(spec.id, {
          spec,
          rootGroup,
          tiltGroup,
          spinMesh,
          cloudMesh,
          ringMesh,
          atmosphereMesh,
          orbitLine,
          hitProxy,
          angle: spec.initialAngle,
          moons: moonEntries,
        });
      }
      bodyRuntimesRef.current = runtimes;
      if (selectedBodyIdRef.current) {
        focusBody(selectedBodyIdRef.current);
      }

      // 5. Asteroid Belt between Mars (25.0) and Jupiter (34.5)
      const asteroidCount = isSoftwareGl ? 280 : 600;
      const rockGeo = new THREE.DodecahedronGeometry(1, 0);
      const rockMat = new THREE.MeshStandardMaterial({
        color: '#78716C',
        roughness: 0.95,
        metalness: 0.06,
      });
      geometriesToDispose.push(rockGeo);
      materialsToDispose.push(rockMat);

      const asteroidMesh = new THREE.InstancedMesh(rockGeo, rockMat, asteroidCount);
      const tintColor = new THREE.Color();

      for (let i = 0; i < asteroidCount; i++) {
        const randA = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
        const randB = Math.abs(Math.sin(i * 78.233) * 19341.123) % 1;
        const randC = Math.abs(Math.sin(i * 39.425) * 28491.771) % 1;

        const r = 27.8 + randA * 3.5;
        const ang = (i / asteroidCount) * Math.PI * 2 + randB * 0.4;
        const yOff = (randC - 0.5) * 1.35;
        const baseSize = 0.045 + Math.pow(randB, 2.3) * 0.13;

        _eulerA.set(randA * Math.PI, randB * Math.PI, 0);
        _quatA.setFromEuler(_eulerA);
        _vec3A.set(Math.cos(ang) * r, yOff, Math.sin(ang) * r);
        _scaleVec.set(
          baseSize * (0.7 + randA * 0.7),
          baseSize * (0.6 + randB * 0.6),
          baseSize * (0.7 + randC * 0.7)
        );
        _mat4A.compose(_vec3A, _quatA, _scaleVec);
        asteroidMesh.setMatrixAt(i, _mat4A);

        const tone = 0.34 + randA * 0.28;
        tintColor.setRGB(tone * 1.05, tone * 0.96, tone * 0.88);
        asteroidMesh.setColorAt(i, tintColor);
      }

      asteroidMesh.instanceMatrix.needsUpdate = true;
      if (asteroidMesh.instanceColor) asteroidMesh.instanceColor.needsUpdate = true;
      asteroidMesh.computeBoundingSphere();
      scene.add(asteroidMesh);
      asteroidMeshRef.current = asteroidMesh;

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // 6. Raycasting Click & Throttled Hover Interaction
      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      let pointerDownX = 0;
      let pointerDownY = 0;
      let lastHoverCheckMs = 0;

      const updatePointerNdc = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      };

      const onPointerDown = (e: PointerEvent) => {
        pointerDownX = e.clientX;
        pointerDownY = e.clientY;
      };

      const onPointerMove = (e: PointerEvent) => {
        const now = performance.now();
        if (now - lastHoverCheckMs < 48) return;
        lastHoverCheckMs = now;
        updatePointerNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(hitProxies, false);
        if (hits.length > 0) {
          const hitName = hits[0].object.userData?.bodyName as string | undefined;
          renderer.domElement.style.cursor = 'pointer';
          setHoveredBodyName(hitName || null);
        } else {
          renderer.domElement.style.cursor = 'grab';
          setHoveredBodyName(null);
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        const dx = e.clientX - pointerDownX;
        const dy = e.clientY - pointerDownY;
        if (dx * dx + dy * dy > 36) return; // Ignore drag release

        updatePointerNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(hitProxies, false);
        if (hits.length > 0) {
          const bodyId = hits[0].object.userData?.bodyId as PlanetId | undefined;
          if (bodyId) {
            focusBody(bodyId);
          }
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      // 7. ResizeObserver
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(1, entry.contentRect.width);
          const h = Math.max(1, entry.contentRect.height);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
        }
      });
      resizeObserver.observe(container);

      // 8. Animation Loop + Software-GL afterDraw Fence Pacing + Tab Visibility Pause
      let frameId = 0;
      let isTimeoutFrame = false;
      let isDisposed = false;
      let prevTimeMs = performance.now();
      let elapsedSimTime = 0;

      const cancelScheduledFrame = () => {
        if (!frameId) return;
        if (isTimeoutFrame) {
          window.clearTimeout(frameId);
        } else {
          cancelAnimationFrame(frameId);
        }
        frameId = 0;
      };

      const rawGl = isSoftwareGl ? (renderer.getContext() as WebGL2RenderingContext) : null;
      const canFenceSync =
        !!rawGl &&
        typeof rawGl.fenceSync === 'function' &&
        typeof rawGl.getSyncParameter === 'function';

      let isInViewport = true;
      const io =
        typeof IntersectionObserver !== 'undefined'
          ? new IntersectionObserver(
              (entries) => {
                const visibleNow = entries[0]?.isIntersecting ?? true;
                const wasVisible = isInViewport;
                isInViewport = visibleNow;
                if (visibleNow && !wasVisible && !isDisposed && !document.hidden) {
                  prevTimeMs = performance.now();
                  cancelScheduledFrame();
                  isTimeoutFrame = false;
                  frameId = requestAnimationFrame(tick);
                }
              },
              { threshold: 0.02 }
            )
          : null;
      io?.observe(container);

      const afterDraw = (cb: () => void) => {
        if (!canFenceSync || !rawGl) {
          isTimeoutFrame = true;
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = rawGl.fenceSync(rawGl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        rawGl.flush();
        if (!sync) {
          isTimeoutFrame = true;
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const poll = () => {
          if (isDisposed || document.hidden || !isInViewport) {
            rawGl.deleteSync(sync);
            return;
          }
          const state = rawGl.getSyncParameter(sync, rawGl.SYNC_STATUS);
          if (state === rawGl.UNSIGNALED) {
            isTimeoutFrame = true;
            frameId = window.setTimeout(poll, 5);
          } else {
            rawGl.deleteSync(sync);
            isTimeoutFrame = true;
            frameId = window.setTimeout(cb, 80);
          }
        };
        isTimeoutFrame = true;
        frameId = window.setTimeout(poll, 5);
      };

      const tick = (nowMs?: number) => {
        if (isDisposed) return;

        const now = typeof nowMs === 'number' ? nowMs : performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - prevTimeMs) / 1000));
        prevTimeMs = now;

        const playing = isPlayingRef.current;
        const speed = speedRef.current;
        const simDt = playing ? dt * speed * 0.38 : 0;
        elapsedSimTime += dt * (playing ? 1 : 0.25);

        // Update animated solar photosphere plasma
        sunMaterial.uniforms.uTime.value = elapsedSimTime;

        const useTrueScale = scaleModeRef.current === 'proportional';
        const orbitsVisible = showOrbitsRef.current;
        const moonsVisible = showMoonsRef.current;

        // Update all bodies
        runtimes.forEach((rt) => {
          const { spec } = rt;
          const targetRadius = useTrueScale ? spec.radiusTrueScale : spec.radiusVisual;

          // Smoothly interpolate planetary scale when switching Visual vs Proportional mode
          const currentR = rt.spinMesh.scale.x;
          const nextR = THREE.MathUtils.damp(currentR, targetRadius, 7, dt);
          rt.spinMesh.scale.setScalar(nextR);
          if (spec.id === 'sun') {
            if (sunCoronaMesh) sunCoronaMesh.scale.setScalar(nextR * 1.08);
            if (sunGlowInnerSprite) sunGlowInnerSprite.scale.setScalar(nextR * 3.15);
            if (sunGlowOuterSprite) sunGlowOuterSprite.scale.setScalar(nextR * 5.9);
          }
          if (rt.cloudMesh) rt.cloudMesh.scale.setScalar(nextR * 1.016);
          if (rt.atmosphereMesh) rt.atmosphereMesh.scale.setScalar(nextR * 1.055);
          if (rt.ringMesh) rt.ringMesh.scale.setScalar(nextR);
          rt.hitProxy.scale.setScalar(Math.max(nextR * 1.45, 1.45));

          if (rt.orbitLine) {
            rt.orbitLine.visible = orbitsVisible;
            const mat = rt.orbitLine.material as THREE.LineBasicMaterial;
            const isSelected = selectedBodyIdRef.current === spec.id;
            if (isSelected) {
              mat.color.set(spec.accentHex);
              mat.opacity = 0.84;
            } else {
              mat.color.copy(_orbitSilver);
              mat.opacity = spec.id === 'pluto' ? 0.15 : 0.25;
            }
          }

          if (spec.orbitRadiusVisual > 0) {
            rt.angle += simDt * spec.orbitSpeed;
            computeEllipticalOrbitPosition(spec, rt.angle, _vec3A);
            rt.rootGroup.position.copy(_vec3A);
          }

          rt.spinMesh.rotation.y += simDt * spec.rotationSpeed * 1.3;
          if (rt.cloudMesh) {
            rt.cloudMesh.rotation.y += simDt * spec.rotationSpeed * 1.65;
          }

          // Update moons
          const moonFactor = useTrueScale ? Math.max(0.55, targetRadius / spec.radiusVisual) : 1;
          const isParentFocused = selectedBodyIdRef.current === spec.id;
          for (let i = 0; i < rt.moons.length; i++) {
            const m = rt.moons[i];
            m.pivot.visible = moonsVisible;
            if (!moonsVisible) continue;
            m.angle += simDt * m.orbitSpeed;
            const orbitDist = m.orbitRadius * moonFactor;
            m.mesh.position.set(Math.cos(m.angle) * orbitDist, 0, Math.sin(m.angle) * orbitDist);
            m.mesh.scale.setScalar(m.baseScale * moonFactor);
            m.orbitRing.scale.setScalar(orbitDist);
            m.orbitRing.visible = orbitsVisible;
            (m.orbitRing.material as THREE.LineBasicMaterial).opacity = isParentFocused ? 0.45 : 0.15;
          }
        });

        // Update Asteroid Belt rotation (zero per-frame CPU matrix loop)
        asteroidMesh.visible = showAsteroidBeltRef.current;
        if (asteroidMesh.visible && simDt > 0) {
          asteroidMesh.rotation.y += simDt * 0.18;
        }

        // Smooth Camera Tracking for Selected Planet OR Solar System Overview
        const activeId = selectedBodyIdRef.current;
        if (activeId) {
          const activeRt = runtimes.get(activeId);
          if (activeRt) {
            activeRt.rootGroup.getWorldPosition(_vec3A);
            if (transitionRef.current.active) {
              controls.target.x = THREE.MathUtils.damp(controls.target.x, _vec3A.x, 6.5, dt);
              controls.target.y = THREE.MathUtils.damp(controls.target.y, _vec3A.y, 6.5, dt);
              controls.target.z = THREE.MathUtils.damp(controls.target.z, _vec3A.z, 6.5, dt);

              _vec3B.copy(_vec3A).add(transitionRef.current.desiredOffset);
              camera.position.x = THREE.MathUtils.damp(camera.position.x, _vec3B.x, 5.2, dt);
              camera.position.y = THREE.MathUtils.damp(camera.position.y, _vec3B.y, 5.2, dt);
              camera.position.z = THREE.MathUtils.damp(camera.position.z, _vec3B.z, 5.2, dt);

              if (camera.position.distanceTo(_vec3B) < 0.15) {
                transitionRef.current.active = false;
              }
            } else {
              // Track moving planet cleanly without fighting user OrbitControls
              if (transitionRef.current.hasLastTargetPos) {
                _vec3C.copy(_vec3A).sub(transitionRef.current.lastTargetPos);
                controls.target.add(_vec3C);
                camera.position.add(_vec3C);
              } else {
                controls.target.copy(_vec3A);
              }
            }
            transitionRef.current.lastTargetPos.copy(_vec3A);
            transitionRef.current.hasLastTargetPos = true;
          }
        } else if (transitionRef.current.active) {
          controls.target.x = THREE.MathUtils.damp(controls.target.x, OVERVIEW_TARGET.x, 5.2, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, OVERVIEW_TARGET.y, 5.2, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, OVERVIEW_TARGET.z, 5.2, dt);

          _vec3B.copy(OVERVIEW_TARGET).add(transitionRef.current.desiredOffset);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _vec3B.x, 4.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _vec3B.y, 4.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _vec3B.z, 4.5, dt);

          if (camera.position.distanceTo(_vec3B) < 0.25) {
            transitionRef.current.active = false;
          }
        }

        controls.update();
        renderer.render(scene, camera);
        if (!isDisposed && !document.hidden && isInViewport) {
          if (isSoftwareGl) {
            afterDraw(tick);
          } else {
            isTimeoutFrame = false;
            frameId = requestAnimationFrame(tick);
          }
        }
      };

      const onVisibilityChange = () => {
        if (!document.hidden && isInViewport && !isDisposed) {
          prevTimeMs = performance.now();
          cancelScheduledFrame();
          isTimeoutFrame = false;
          frameId = requestAnimationFrame(tick);
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);

      isTimeoutFrame = false;
      frameId = requestAnimationFrame(tick);

      return () => {
        isDisposed = true;
        cancelScheduledFrame();
        io?.disconnect();
        document.removeEventListener('visibilitychange', onVisibilityChange);
        resizeObserver.disconnect();
        controls.removeEventListener('start', handleControlsStart);
        controls.dispose();

        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);

        geometriesToDispose.forEach((g) => g.dispose());
        materialsToDispose.forEach((m) => m.dispose());
        texturesToDispose.forEach((t) => t.dispose());
        envRT.dispose();
        roomEnv.dispose();
        pmremGenerator.dispose();
        renderer.dispose();
        bodyRuntimesRef.current.clear();
      };
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'WebGL context could not be initialized.'
      );
      return;
    }
  }, []);

  // Weight & Physics Lab computed values for selected body
  const parsedMass = Math.max(0.1, Number.parseFloat(earthMassKg) || 70);
  const planetWeightN = selectedBody ? parsedMass * selectedBody.gravityMs2 : 0;
  const earthEquivalentKg = selectedBody ? (parsedMass * selectedBody.gravityMs2) / 9.81 : 0;

  return (
    <section
      aria-label="3D Solar System Explorer"
      className="solar-observatory relative w-full h-[calc(100vh-10.5rem)] min-h-[600px] rounded-2xl overflow-hidden border border-zinc-800 bg-[#020308] text-white select-none shadow-2xl"
    >
      {/* Full-Bleed WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#020308] text-center">
          <div className="max-w-md rounded-2xl border border-zinc-800 bg-[#090B12] p-6">
            <h3 className="text-base font-bold text-white mb-2">3D Graphics Context Unavailable</h3>
            <p className="text-xs text-zinc-400">{webglError}</p>
          </div>
        </div>
      )}

      {/* Full-Viewport Non-Overlapping HUD Frame */}
      <div className="pointer-events-none absolute inset-0 z-10 p-3.5 flex flex-col justify-between gap-2.5 overflow-hidden">
        {/* Top Row: Observatory Header + Viewport Actions */}
        <div className="flex items-start justify-between gap-3 shrink-0">
          <div className="pointer-events-auto rounded-xl border border-white/10 bg-[#090B12]/95 px-3.5 py-2.5 max-w-xs sm:max-w-sm shadow-lg">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: selectedBody ? selectedBody.accentHex : '#F59E0B' }}
              />
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                {selectedBody ? selectedBody.classification : 'Heliocentric Observatory'}
              </span>
            </div>
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white mt-0.5 leading-tight">
              {selectedBody ? selectedBody.name : '3D Solar System Explorer'}
            </h1>
            <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
              {selectedBody
                ? isInspectorCollapsed
                  ? `Drag to orbit 360° · Tap "View ${selectedBody.name} Info" when ready`
                  : selectedBody.subtitle
                : hoveredBodyName
                  ? `Click to view ${hoveredBodyName} up close`
                  : 'Drag to orbit · Scroll to zoom · Click any planet to view'}
            </p>
          </div>

          {/* Top-Right Quick Viewport Actions */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
            {selectedBody && (
              <>
                <button
                  type="button"
                  onClick={() => handleStepPlanet(-1)}
                  title="Previous Planet"
                  className="h-9 px-2.5 rounded-xl border border-white/10 bg-[#090B12]/95 hover:bg-[#141826] text-xs font-bold text-zinc-200 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Prev</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStepPlanet(1)}
                  title="Next Planet"
                  className="h-9 px-2.5 rounded-xl border border-white/10 bg-[#090B12]/95 hover:bg-[#141826] text-xs font-bold text-zinc-200 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setScaleMode((m) => (m === 'visual' ? 'proportional' : 'visual'))}
              title="Switch between Visual Exploration Size and Relative True Size Scale"
              className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                scaleMode === 'proportional'
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                  : 'border-white/10 bg-[#090B12]/95 hover:bg-[#141826] text-zinc-200'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {scaleMode === 'proportional' ? 'Relative Scale' : 'Visual Scale'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => focusBody(null)}
              className="h-9 px-3 rounded-xl border border-white/10 bg-[#090B12]/95 hover:bg-[#141826] text-xs font-bold text-zinc-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
              <span>{selectedBody ? 'Solar System' : 'Reset View'}</span>
            </button>
          </div>
        </div>

        {/* Middle Row: Dedicated Per-Planet Section Drawer (Never overlaps Top Bar or Bottom Dock) */}
        <div className="flex-1 min-h-0 flex justify-end items-start overflow-hidden">
          {selectedBody && (
            <aside
              aria-label={`${selectedBody.name} Section`}
              className={`pointer-events-auto transition-opacity duration-200 ${
                isInspectorCollapsed
                  ? 'w-auto'
                  : 'w-full lg:w-[368px] h-full max-h-full flex flex-col'
              }`}
            >
              {isInspectorCollapsed ? (
                <button
                  type="button"
                  onClick={() => setIsInspectorCollapsed(false)}
                  className="rounded-xl border border-emerald-400/40 bg-[#090B12]/95 hover:bg-[#13192B] px-3.5 py-2.5 text-xs font-bold text-white flex items-center gap-2 shadow-2xl cursor-pointer transition-colors"
                >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: selectedBody.accentHex }}
              />
              <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>View {selectedBody.name} Info</span>
              <ChevronLeft className="w-3.5 h-3.5 text-zinc-400" />
            </button>
          ) : (
            <div className="flex flex-col h-full max-h-full rounded-2xl border border-white/12 bg-[#090B12]/95 shadow-2xl overflow-hidden">
              {/* Planet Section Header */}
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: selectedBody.accentHex }}
                    />
                    <h2 className="text-base font-extrabold text-white truncate">
                      {selectedBody.name}
                    </h2>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border border-white/10 bg-white/5 text-zinc-300">
                      {selectedBody.distanceAU === 0 ? '0.00 AU' : `${selectedBody.distanceAU} AU`}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">{selectedBody.subtitle}</p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsInspectorCollapsed(true)}
                    title="Minimize section to inspect full 3D view"
                    className="p-1.5 rounded-lg border border-white/10 hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => focusBody(null)}
                    title="Exit planet section back to Solar System"
                    className="p-1.5 rounded-lg border border-white/10 hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Section Navigation Tabs */}
              <div className="grid grid-cols-4 border-b border-white/10 bg-[#05070C] shrink-0">
                {(
                  [
                    { id: 'overview', label: 'Overview', Icon: Compass },
                    { id: 'atmosphere', label: 'Layers', Icon: Layers },
                    { id: 'moons', label: 'Moons', Icon: Rocket },
                    { id: 'physics', label: 'Physics', Icon: Atom },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = sectionTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSectionTab(id)}
                      className={`py-2.5 px-1 text-[11px] font-bold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-400 text-white bg-white/5'
                          : 'border-transparent text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Scrollable Planet Section Content */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {sectionTab === 'overview' && (
                  <>
                    <p className="text-xs leading-relaxed text-zinc-200">{selectedBody.overview}</p>

                    <div className="rounded-xl border border-amber-400/20 bg-amber-500/8 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Astronomical Highlight</span>
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-200">{selectedBody.funFact}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl border border-white/10 bg-[#101420] p-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                          Mean Diameter
                        </div>
                        <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                          {selectedBody.diameterKm.toLocaleString()} km
                        </div>
                        <div className="text-[11px] text-zinc-400">{selectedBody.earthSizeRatio}</div>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-[#101420] p-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                          Surface Gravity
                        </div>
                        <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                          {selectedBody.gravityMs2} m/s²
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {(selectedBody.gravityMs2 / 9.81).toFixed(2)}× Earth g
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-[#101420] p-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                          Rotation Day
                        </div>
                        <div className="text-xs font-bold font-mono tabular-nums text-white mt-0.5">
                          {selectedBody.dayLength}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Tilt: {selectedBody.axialTiltDeg}°
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-[#101420] p-2.5">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                          Orbital Year
                        </div>
                        <div className="text-xs font-bold font-mono tabular-nums text-white mt-0.5">
                          {selectedBody.orbitalPeriod}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono tabular-nums">
                          {selectedBody.orbitalVelocityKms} km/s
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-[#101420] p-2.5 col-span-2">
                        <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-400">
                          <span>Temperature</span>
                          <span>Solar Light Delay</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="text-xs font-bold text-white">{selectedBody.meanTempC}</span>
                          <span className="text-xs font-bold font-mono tabular-nums text-emerald-400 shrink-0">
                            {selectedBody.lightTimeMinutes === 0
                              ? 'Origin'
                              : `${selectedBody.lightTimeMinutes} min`}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {sectionTab === 'atmosphere' && (
                  <>
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2.5">
                        Atmospheric & Surface Composition
                      </h3>
                      <div className="space-y-2.5">
                        {selectedBody.atmosphere.map((gas) => (
                          <div key={gas.formula} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-zinc-200">
                                <span className="font-mono text-white mr-1.5">{gas.formula}</span>
                                {gas.name}
                              </span>
                              <span className="font-mono tabular-nums font-bold text-zinc-300">
                                {gas.percent}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max(4, Math.min(100, gas.percent))}%`,
                                  backgroundColor: gas.color,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2.5">
                        Internal Planetary Structure
                      </h3>
                      <div className="space-y-2">
                        {selectedBody.layers.map((layer) => (
                          <div
                            key={layer.name}
                            className="rounded-xl border border-white/10 bg-[#101420] p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                                  style={{ backgroundColor: layer.color }}
                                />
                                <span className="text-xs font-bold text-white truncate">
                                  {layer.name}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                                {layer.depth}
                              </span>
                            </div>
                            <p className="text-[11px] leading-relaxed text-zinc-300 mt-1.5">
                              {layer.description}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {sectionTab === 'moons' && (
                  <>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                          3D Orbiting Moons
                        </h3>
                        <span className="text-[11px] font-mono text-zinc-400">
                          {selectedBody.moonsCount}
                        </span>
                      </div>

                      {selectedBody.moons.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-[#101420] p-3 text-xs text-zinc-400">
                          {selectedBody.id === 'sun'
                            ? 'The Sun anchors the entire Solar System of 8 planets, dwarf planets, and billions of comets.'
                            : `${selectedBody.name} has no natural moons.`}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {selectedBody.moons.map((moon) => (
                            <div
                              key={moon.name}
                              className="rounded-xl border border-white/10 bg-[#101420] p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full"
                                    style={{ backgroundColor: moon.color }}
                                  />
                                  <span className="text-xs font-bold text-white">{moon.name}</span>
                                </div>
                                <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                                  Ø {moon.diameterKm}
                                </span>
                              </div>
                              <p className="text-[11px] leading-relaxed text-zinc-300 mt-1">
                                {moon.summary}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                        Notable Surface Features
                      </h3>
                      <ul className="space-y-1.5">
                        {selectedBody.landmarks.map((feat) => (
                          <li
                            key={feat}
                            className="text-xs text-zinc-200 rounded-lg border border-white/8 bg-[#101420] px-3 py-1.5"
                          >
                            {feat}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                        Spacecraft Exploration
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedBody.missions.map((mission) => (
                          <span
                            key={mission}
                            className="text-[11px] font-medium px-2.5 py-1 rounded-lg border border-white/10 bg-white/5 text-zinc-200"
                          >
                            {mission}
                          </span>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {sectionTab === 'physics' && (
                  <>
                    <div className="rounded-xl border border-white/10 bg-[#101420] p-3.5 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                        <Scale className="w-4 h-4 text-emerald-400" />
                        <span>Planetary Weight Simulator (W = m · g)</span>
                      </div>
                      <label className="block">
                        <span className="text-[11px] text-zinc-400">Your Mass on Earth (kg)</span>
                        <input
                          type="number"
                          min="1"
                          max="100000"
                          value={earthMassKg}
                          onChange={(e) => setEarthMassKg(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#05070C] px-3 py-1.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-emerald-400"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="rounded-lg border border-white/10 bg-[#070A12] p-2.5">
                          <div className="text-[10px] uppercase text-zinc-400">Weight Force</div>
                          <div className="text-base font-extrabold font-mono tabular-nums text-emerald-400 mt-0.5">
                            {planetWeightN.toFixed(1)} N
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-[#070A12] p-2.5">
                          <div className="text-[10px] uppercase text-zinc-400">Scale Feels Like</div>
                          <div className="text-base font-extrabold font-mono tabular-nums text-white mt-0.5">
                            {earthEquivalentKg.toFixed(1)} kg
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#101420] p-3.5 space-y-2.5">
                      <h3 className="text-xs font-bold text-white">Orbital & Escape Mechanics</h3>
                      <div className="space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">Escape Velocity (vₑ)</span>
                          <span className="font-mono tabular-nums font-bold text-white">
                            {selectedBody.escapeVelocityKms} km/s
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">vs Earth Escape (11.19 km/s)</span>
                          <span className="font-mono tabular-nums font-bold text-sky-300">
                            {(selectedBody.escapeVelocityKms / 11.19).toFixed(2)}×
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">Mean Orbital Speed</span>
                          <span className="font-mono tabular-nums font-bold text-white">
                            {selectedBody.orbitalVelocityKms} km/s
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">Orbital Eccentricity</span>
                          <span className="font-mono tabular-nums font-bold text-white">
                            {selectedBody.orbitEccentricity.toFixed(3)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">Body Mass</span>
                          <span className="font-mono tabular-nums font-bold text-zinc-200 text-right">
                            {selectedBody.massText}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </aside>
      )}
        </div>

      {/* Collapsible Bottom Control Dock (Zero backdrop-filter, crisp obsidian surface) */}
      <div className="pointer-events-none shrink-0 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setIsDockCollapsed((c) => !c)}
          title="Toggle controls dock (Shortcut: H)"
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-full border border-white/12 bg-[#090B12]/95 hover:bg-[#141826] text-[11px] font-bold text-zinc-300 flex items-center gap-1.5 shadow-lg cursor-pointer"
        >
          {isDockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-emerald-400" />
              <span>Show Planets & Controls (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
              <span>Hide Dock</span>
            </>
          )}
        </button>

        {!isDockCollapsed && (
          <div className="pointer-events-auto w-full max-w-5xl rounded-2xl border border-white/12 bg-[#090B12]/95 px-3 py-2.5 shadow-2xl space-y-2">
            {/* Row 1: Planet Section Selector Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => focusBody(null)}
                className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selectedBodyId === null
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-white'
                    : 'border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300'
                }`}
              >
                <Orbit className="w-3.5 h-3.5 text-emerald-400" />
                <span>All System</span>
              </button>

              {SOLAR_SYSTEM_BODIES.map((body) => {
                const active = selectedBodyId === body.id;
                return (
                  <button
                    key={body.id}
                    type="button"
                    onClick={() => focusBody(body.id)}
                    className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-white/50 bg-white/15 text-white'
                        : 'border-white/10 bg-[#101420] hover:bg-[#181E30] text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: body.accentHex }}
                    />
                    <span>{body.id === 'sun' ? 'Sun' : body.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Row 2: Playback, Time Warp, Layer Visibility */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/8">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="px-3 py-1 rounded-lg border border-white/12 bg-white/8 hover:bg-white/14 text-xs font-bold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-400" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Orbit</span>
                    </>
                  )}
                </button>

                <div className="flex items-center rounded-lg border border-white/10 bg-[#05070C] p-0.5">
                  {[0.25, 1, 4, 12].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setSpeedMultiplier(spd)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-bold transition-colors cursor-pointer ${
                        speedMultiplier === spd
                          ? 'bg-emerald-500 text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowOrbits((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                    showOrbits
                      ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                      : 'border-white/10 bg-[#101420] text-zinc-400'
                  }`}
                >
                  {showOrbits ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  <span>Orbits</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowMoons((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                    showMoons
                      ? 'border-purple-400/40 bg-purple-500/15 text-purple-200'
                      : 'border-white/10 bg-[#101420] text-zinc-400'
                  }`}
                >
                  <span>Moons</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAsteroidBelt((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                    showAsteroidBelt
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-[#101420] text-zinc-400'
                  }`}
                >
                  <span>Asteroid Belt</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </section>
  );
};
