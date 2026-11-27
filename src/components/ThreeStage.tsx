import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  type CharacterLoadoutProps,
  createDuduBubuCharacter,
  type DuduBubuRig,
} from '../three/duduBubuModels';
import type {
  CharacterId,
  GameScreen,
  JudgementEvent,
  Lane,
  ParticleStyle,
  StageThemeId,
} from '../types/game';

interface ThreeStageProps {
  character: CharacterId;
  sceneMode: GameScreen;
  bpm: number;
  danceTime: boolean;
  isPlaying: boolean;
  combo?: number;
  lastJudgement: JudgementEvent | null;
  analyserNode?: AnalyserNode | null;
  previewMoveSeq?: number;
  duduLoadout: CharacterLoadoutProps;
  bubuLoadout: CharacterLoadoutProps;
  rikoLoadout: CharacterLoadoutProps;
  stageConcertLight?: boolean;
  particleStyle?: ParticleStyle;
  stageTheme?: StageThemeId;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  rotSpeed: number;
}

function createStarGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const outer = 0.16;
  const inner = 0.072;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();

  return new THREE.ExtrudeGeometry(s, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 58);
    grad.addColorStop(0, 'rgba(15, 10, 18, 0.35)');
    grad.addColorStop(0.55, 'rgba(15, 10, 18, 0.14)');
    grad.addColorStop(1, 'rgba(15, 10, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlazaStageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const radial = ctx.createRadialGradient(512, 512, 40, 512, 512, 500);
    radial.addColorStop(0, '#FFFDF9');
    radial.addColorStop(0.62, '#FDECEF');
    radial.addColorStop(1, '#F8D4DD');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, 1024, 1024);

    [475, 415, 345, 260, 165].forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(512, 512, r, 0, Math.PI * 2);
      ctx.strokeStyle =
        idx === 0
          ? 'rgba(59, 32, 24, 0.22)'
          : idx % 2 === 1
            ? 'rgba(255, 94, 126, 0.26)'
            : 'rgba(34, 211, 238, 0.22)';
      ctx.lineWidth = idx === 0 ? 10 : 4;
      ctx.stroke();
    });

    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const inner = i % 4 === 0 ? 428 : 445;
      ctx.beginPath();
      ctx.moveTo(512 + Math.cos(a) * inner, 512 + Math.sin(a) * inner);
      ctx.lineTo(512 + Math.cos(a) * 462, 512 + Math.sin(a) * 462);
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(255, 94, 126, 0.5)' : 'rgba(59, 32, 24, 0.14)';
      ctx.lineWidth = i % 4 === 0 ? 5 : 2;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBackgroundPlaza(): {
  group: THREE.Group;
  winMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();

  const buildings = [
    { x: -7.5, z: -8.5, w: 3.4, h: 6.4, d: 3.0, color: 0x93c5fd, trim: 0xf8fafc },
    { x: -3.6, z: -10.2, w: 3.8, h: 5.2, d: 2.8, color: 0xfbcfe8, trim: 0xfffdf9 },
    { x: 0.4, z: -11.0, w: 3.6, h: 7.0, d: 3.0, color: 0xfde68a, trim: 0xfffdf9 },
    { x: 4.5, z: -9.8, w: 3.6, h: 5.6, d: 2.8, color: 0xa5f3fc, trim: 0xf8fafc },
    { x: 8.2, z: -8.2, w: 3.5, h: 6.6, d: 3.0, color: 0xfecdd3, trim: 0xfffdf9 },
  ];

  const winMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf26b7a, roughness: 0.6 });

  buildings.forEach((b, idx) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, b.h * 0.5 - 0.35, b.z);

    const bodyGeo = new THREE.BoxGeometry(b.w, b.h, b.d);
    const bodyMat = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.78 });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.receiveShadow = true;
    bGroup.add(body);

    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(b.w + 0.25, 0.26, b.d + 0.25),
      idx % 2 === 0 ? roofMat : new THREE.MeshStandardMaterial({ color: b.trim, roughness: 0.6 }),
    );
    cornice.position.y = b.h * 0.5 + 0.1;
    bGroup.add(cornice);

    const winGeo = new THREE.PlaneGeometry(0.45, 0.55);
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col <= 1; col++) {
        const win = new THREE.Mesh(winGeo, winMat);
        win.position.set(col * 0.82, -b.h * 0.25 + row * 1.05, b.d * 0.5 + 0.02);
        bGroup.add(win);
      }
    }
    group.add(bGroup);
  });

  return { group, winMat };
}

const _dummyObj = new THREE.Object3D();
const _tmpColor = new THREE.Color();

export function ThreeStage({
  character,
  sceneMode,
  bpm,
  danceTime,
  isPlaying,
  combo = 0,
  lastJudgement,
  analyserNode = null,
  previewMoveSeq = 0,
  duduLoadout,
  bubuLoadout,
  rikoLoadout,
  stageConcertLight = false,
  particleStyle = 'default',
  stageTheme = 'default',
}: ThreeStageProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);

  const stateRef = useRef({
    character,
    sceneMode,
    bpm,
    danceTime,
    isPlaying,
    combo,
    analyserNode,
    stageConcertLight,
    particleStyle,
    stageTheme,
  });
  stateRef.current = {
    character,
    sceneMode,
    bpm,
    danceTime,
    isPlaying,
    combo,
    analyserNode,
    stageConcertLight,
    particleStyle,
    stageTheme,
  };

  const rigsRef = useRef<{
    dudu: DuduBubuRig | null;
    bubu: DuduBubuRig | null;
    riko: DuduBubuRig | null;
    spawnBurst: ((colorHex: number, count: number) => void) | null;
    cameraPunch: (amount: number) => void;
  }>({
    dudu: null,
    bubu: null,
    riko: null,
    spawnBurst: null,
    cameraPunch: () => {},
  });

  const lastHandledJudgementId = useRef<number>(0);
  const lastPreviewSeqRef = useRef<number>(0);

  // Sync strictly per-character Shop loadouts (fixing bug where applying to 1 affected all!)
  useEffect(() => {
    rigsRef.current.dudu?.setLoadout(duduLoadout);
  }, [duduLoadout]);

  useEffect(() => {
    rigsRef.current.bubu?.setLoadout(bubuLoadout);
  }, [bubuLoadout]);

  useEffect(() => {
    rigsRef.current.riko?.setLoadout(rikoLoadout);
  }, [rikoLoadout]);

  useEffect(() => {
    if (!lastJudgement || lastJudgement.id === lastHandledJudgementId.current) return;
    lastHandledJudgementId.current = lastJudgement.id;

    const { dudu, bubu, riko, spawnBurst, cameraPunch } = rigsRef.current;
    if (character === 'dudu' || character === 'trio') {
      dudu?.triggerDance(lastJudgement.lane, lastJudgement.type);
    }
    if (character === 'bubu' || character === 'trio') {
      const bubuLane =
        character === 'trio' && lastJudgement.lane !== 1
          ? ((lastJudgement.lane === 0 ? 2 : 0) as Lane)
          : lastJudgement.lane;
      bubu?.triggerDance(bubuLane, lastJudgement.type);
    }
    if (character === 'riko' || character === 'trio') {
      riko?.triggerDance(lastJudgement.lane, lastJudgement.type);
    }

    const fxPalette =
      particleStyle === 'hearts'
        ? [0xfb7185, 0xf472b6, 0xfda4af]
        : particleStyle === 'lightning'
          ? [0x22d3ee, 0x38bdf8, 0xa855f7]
          : particleStyle === 'rainbow'
            ? [0xff5e7e, 0xfbbf24, 0x4ade80, 0x22d3ee, 0xa855f7]
            : [0xfbbf24, 0xff5e7e, 0x22d3ee];

    if (lastJudgement.type === 'perfect') {
      spawnBurst?.(fxPalette[0], 7);
      spawnBurst?.(fxPalette[1 % fxPalette.length], 5);
      if (particleStyle === 'rainbow') {
        spawnBurst?.(fxPalette[2], 4);
      }
      cameraPunch(lastJudgement.isHoldBonus ? 0.3 : 0.24);
    } else if (lastJudgement.type === 'bagus') {
      spawnBurst?.(fxPalette[fxPalette.length - 1], 5);
      cameraPunch(0.12);
    }
  }, [lastJudgement, character, particleStyle]);

  useEffect(() => {
    if (previewMoveSeq === 0 || previewMoveSeq === lastPreviewSeqRef.current) return;
    lastPreviewSeqRef.current = previewMoveSeq;

    const lanes: Lane[] = [0, 1, 2];
    const lane = lanes[previewMoveSeq % lanes.length];
    const { dudu, bubu, riko, spawnBurst, cameraPunch } = rigsRef.current;
    if (character === 'dudu' || character === 'trio') dudu?.triggerDance(lane, 'perfect');
    if (character === 'bubu' || character === 'trio') bubu?.triggerDance(lane, 'perfect');
    if (character === 'riko' || character === 'trio') riko?.triggerDance(lane, 'perfect');
    spawnBurst?.(0xfbbf24, 7);
    cameraPunch(0.18);
  }, [previewMoveSeq, character]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    const bgMenu = new THREE.Color(0x1f1438);
    const bgChars = new THREE.Color(0x12090d);
    const bgSky = new THREE.Color(0xcceeff);
    const bgBonus = new THREE.Color(0xffeaa7);
    scene.background = bgMenu.clone();
    scene.fog = new THREE.FogExp2(0x1f1438, 0.032);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
    camera.position.set(0, 2.3, 8.2);
    camera.lookAt(0, 1.35, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0xf9dce3, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
    keyLight.position.set(4.5, 7.5, 6.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -5.5;
    keyLight.shadow.camera.right = 5.5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xff5e7e, 0.9);
    rimLight.position.set(-5, 4.5, -3.5);
    scene.add(rimLight);

    const { group: plazaBg, winMat: plazaWinMat } = buildBackgroundPlaza();
    scene.add(plazaBg);

    const floorGeo = new THREE.CircleGeometry(40, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x24163b,
      roughness: 0.88,
      metalness: 0,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -0.34, 0);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const floorColorMenu = new THREE.Color(0x21143a);
    const floorColorChars = new THREE.Color(0x160a0f);
    const floorColorPlay = new THREE.Color(0xf4d5c6);
    const bgSunsetMenu = new THREE.Color(0x3b1236);
    const bgSunsetPlay = new THREE.Color(0xff9a62);
    const floorSunsetMenu = new THREE.Color(0x4a1942);
    const floorSunsetPlay = new THREE.Color(0xfec89a);
    const bgNeonMenu = new THREE.Color(0x090d26);
    const bgNeonPlay = new THREE.Color(0x0b1128);
    const floorNeonMenu = new THREE.Color(0x050816);
    const floorNeonPlay = new THREE.Color(0x0e1633);
    const tmpSkinColor = new THREE.Color();

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const topTex = createPlazaStageTexture();
    topTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const basePlinthGeo = new THREE.CylinderGeometry(3.95, 4.12, 0.18, 64);
    const basePlinthMat = new THREE.MeshStandardMaterial({
      color: 0xf4c7d0,
      roughness: 0.4,
      metalness: 0.08,
    });
    const basePlinth = new THREE.Mesh(basePlinthGeo, basePlinthMat);
    basePlinth.position.set(0, -0.25, 0);
    basePlinth.receiveShadow = true;
    stageGroup.add(basePlinth);

    const deckGeo = new THREE.CylinderGeometry(3.72, 3.82, 0.2, 64);
    const deckSidesMat = new THREE.MeshStandardMaterial({
      color: 0xf9dfe4,
      roughness: 0.35,
      metalness: 0.08,
    });
    const deckTopMat = new THREE.MeshPhysicalMaterial({
      map: topTex,
      roughness: 0.36,
      metalness: 0.02,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
    });
    const deckMesh = new THREE.Mesh(deckGeo, [deckSidesMat, deckTopMat, deckSidesMat]);
    deckMesh.position.set(0, -0.1, 0);
    deckMesh.receiveShadow = true;
    stageGroup.add(deckMesh);

    const stageBorderGeo = new THREE.TorusGeometry(3.74, 0.052, 12, 72);
    const stageBorderMat = new THREE.MeshBasicMaterial({ color: 0x3b2018 });
    const stageBorder = new THREE.Mesh(stageBorderGeo, stageBorderMat);
    stageBorder.rotation.x = Math.PI / 2;
    stageBorder.position.set(0, 0.0, 0);
    stageGroup.add(stageBorder);

    const beatRingGeo = new THREE.RingGeometry(3.05, 3.22, 64);
    const beatRingMat = new THREE.MeshBasicMaterial({
      color: 0xff5e7e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const beatRing = new THREE.Mesh(beatRingGeo, beatRingMat);
    beatRing.rotation.x = -Math.PI / 2;
    beatRing.position.set(0, 0.015, 0);
    stageGroup.add(beatRing);

    const EQ_COUNT = 24;
    const eqGeo = new THREE.BoxGeometry(0.2, 1, 0.2);
    const eqMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.12,
    });
    const eqInstanced = new THREE.InstancedMesh(eqGeo, eqMat, EQ_COUNT);
    eqInstanced.frustumCulled = false;
    const eqPalette = [0xff5e7e, 0x22d3ee, 0xfbbf24, 0xa855f7];
    for (let i = 0; i < EQ_COUNT; i++) {
      _tmpColor.setHex(eqPalette[i % eqPalette.length]);
      eqInstanced.setColorAt(i, _tmpColor);
    }
    if (eqInstanced.instanceColor) eqInstanced.instanceColor.needsUpdate = true;
    scene.add(eqInstanced);

    const beamGeo = new THREE.ConeGeometry(2.4, 6.8, 24, 1, true);
    const beamMatL = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamMatR = beamMatL.clone();
    beamMatR.color.setHex(0x22d3ee);

    const beamL = new THREE.Mesh(beamGeo, beamMatL);
    beamL.position.set(-2.5, 3.4, -0.5);
    beamL.rotation.z = -0.28;
    scene.add(beamL);

    const beamR = new THREE.Mesh(beamGeo, beamMatR);
    beamR.position.set(2.5, 3.4, -0.5);
    beamR.rotation.z = 0.28;
    scene.add(beamR);

    const shadowTex = createContactShadowTexture();
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    const contactGeo = new THREE.PlaneGeometry(2.1, 1.45);
    const duduShadow = new THREE.Mesh(contactGeo, contactMat);
    duduShadow.rotation.x = -Math.PI / 2;
    duduShadow.position.set(0, 0.02, 0);
    scene.add(duduShadow);

    const bubuShadow = new THREE.Mesh(contactGeo, contactMat);
    bubuShadow.rotation.x = -Math.PI / 2;
    bubuShadow.position.set(0, 0.02, 0);
    scene.add(bubuShadow);

    const rikoShadow = new THREE.Mesh(contactGeo, contactMat);
    rikoShadow.rotation.x = -Math.PI / 2;
    rikoShadow.position.set(0, 0.02, 0);
    scene.add(rikoShadow);

    const dudu = createDuduBubuCharacter('dudu');
    const bubu = createDuduBubuCharacter('bubu');
    const riko = createDuduBubuCharacter('riko');
    scene.add(dudu.root);
    scene.add(bubu.root);
    scene.add(riko.root);

    const starGeo = createStarGeometry();
    const particles: BurstParticle[] = [];

    function spawnBurst(colorHex: number, count: number) {
      const charMode = stateRef.current.character;
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 1,
        });
        const mesh = new THREE.Mesh(starGeo, mat);
        const originX =
          charMode === 'trio'
            ? ((i % 3) - 1) * 1.9 + (Math.random() - 0.5) * 0.6
            : (Math.random() - 0.5) * 1.1;
        mesh.position.set(originX, 2.3 + Math.random() * 0.6, 0.5 + Math.random() * 0.4);
        const sc = 0.7 + Math.random() * 0.55;
        mesh.scale.setScalar(sc);
        scene.add(mesh);

        particles.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 2.8,
            1.8 + Math.random() * 2.0,
            (Math.random() - 0.5) * 0.9,
          ),
          life: 0,
          maxLife: 0.78 + Math.random() * 0.32,
          rotSpeed: (Math.random() - 0.5) * 5,
        });
      }
    }

    let camPunchValue = 0;
    function cameraPunch(amount: number) {
      camPunchValue = Math.min(0.45, camPunchValue + amount);
    }

    rigsRef.current = { dudu, bubu, riko, spawnBurst, cameraPunch };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const freqData = new Uint8Array(64);
    const eqHeights = new Float32Array(EQ_COUNT);
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let lastFireworkElapsed = 0;

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(() => handleResize());
    resizeObserver.observe(container);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const {
        character: charMode,
        sceneMode: mode,
        bpm: currentBpm,
        danceTime,
        isPlaying: playing,
        combo: currentCombo,
        analyserNode: analyser,
        stageConcertLight: concertLight,
        particleStyle: fxStyle,
        stageTheme: theme,
      } = stateRef.current;

      const isCharSelect = mode === 'characters';
      const isMenu = mode === 'menu';
      const isSongs = mode === 'songs';
      const isProfile = mode === 'profile';
      const isDarkConcert = isMenu || isSongs || isProfile;

      const showDudu = charMode === 'dudu' || charMode === 'trio';
      const showBubu = charMode === 'bubu' || charMode === 'trio';
      const showRiko = charMode === 'riko' || charMode === 'trio';

      dudu.root.visible = showDudu;
      bubu.root.visible = showBubu;
      riko.root.visible = showRiko;
      duduShadow.visible = showDudu;
      bubuShadow.visible = showBubu;
      rikoShadow.visible = showRiko;

      // Frame characters cleanly based on active screen & landscape proportions
      let duduTargetX = charMode === 'trio' ? -1.95 : 0;
      let bubuTargetX = charMode === 'trio' ? 1.95 : 0;
      let rikoTargetX = 0;
      let rikoTargetZ = charMode === 'trio' ? -0.35 : 0;
      let targetScale = charMode === 'trio' ? 0.88 : 1.08;

      if (isCharSelect) {
        if (charMode === 'trio') {
          duduTargetX = -2.85;
          rikoTargetX = 2.65;
          rikoTargetZ = 0.1;
          bubuTargetX = 3.3;
          targetScale = 0.84;
        } else {
          duduTargetX = -2.65;
          bubuTargetX = -2.65;
          rikoTargetX = -2.65;
          targetScale = 1.12;
        }
      } else if (isSongs && camera.aspect > 1.15) {
        const shift = -1.65;
        duduTargetX += shift;
        bubuTargetX += shift;
        rikoTargetX += shift;
        targetScale = charMode === 'trio' ? 0.76 : 0.96;
      }

      dudu.root.position.x = THREE.MathUtils.damp(dudu.root.position.x, duduTargetX, 12, dt);
      bubu.root.position.x = THREE.MathUtils.damp(bubu.root.position.x, bubuTargetX, 12, dt);
      riko.root.position.x = THREE.MathUtils.damp(riko.root.position.x, rikoTargetX, 12, dt);
      riko.root.position.z = THREE.MathUtils.damp(riko.root.position.z, rikoTargetZ, 12, dt);

      dudu.root.scale.setScalar(THREE.MathUtils.damp(dudu.root.scale.x, targetScale, 12, dt));
      bubu.root.scale.setScalar(THREE.MathUtils.damp(bubu.root.scale.x, targetScale, 12, dt));
      riko.root.scale.setScalar(THREE.MathUtils.damp(riko.root.scale.x, targetScale, 12, dt));

      duduShadow.position.set(dudu.root.position.x, 0.02, dudu.root.position.z);
      bubuShadow.position.set(bubu.root.position.x, 0.02, bubu.root.position.z);
      rikoShadow.position.set(riko.root.position.x, 0.02, riko.root.position.z);

      if (showDudu) dudu.update(dt, elapsed, currentBpm, danceTime, playing);
      if (showBubu) bubu.update(dt, elapsed + 0.035, currentBpm, danceTime, playing);
      if (showRiko) riko.update(dt, elapsed + 0.07, currentBpm, danceTime, playing);

      plazaBg.visible = !isCharSelect && (!isDarkConcert || theme === 'neoncity');
      stageGroup.visible = !isCharSelect;

      let hasFft = false;
      if (analyser && playing) {
        analyser.getByteFrequencyData(freqData);
        hasFft = true;
      }

      const beatPulse = Math.pow(Math.abs(Math.sin(elapsed * (currentBpm / 60) * Math.PI)), 2);
      const isHighCombo = playing && (currentCombo >= 8 || danceTime);
      const isMaxFever = playing && (currentCombo >= 20 || danceTime);

      // Periodic stage firework bursts on high combo / Bonus Fever
      if (mode === 'playing' && isMaxFever && elapsed - lastFireworkElapsed > 0.9) {
        lastFireworkElapsed = elapsed;
        const fwColor =
          fxStyle === 'hearts'
            ? 0xfb7185
            : fxStyle === 'lightning'
              ? 0x22d3ee
              : eqPalette[Math.floor(elapsed * 2) % eqPalette.length];
        spawnBurst(fwColor, 5);
      }

      eqInstanced.visible = !isCharSelect;
      if (!isCharSelect) {
        const comboBoost = isMaxFever ? 1.35 : isHighCombo ? 1.15 : 1;
        for (let i = 0; i < EQ_COUNT; i++) {
          const angle = THREE.MathUtils.mapLinear(
            i,
            0,
            EQ_COUNT - 1,
            -Math.PI * 0.44,
            Math.PI * 0.44,
          );
          const radius = 5.0;
          const x = Math.sin(angle) * radius;
          const z = -Math.cos(angle) * radius + 1.1;

          let targetH =
            (0.35 + Math.abs(Math.sin(elapsed * 2.4 + i * 0.45)) * 0.42 + beatPulse * 0.35) *
            comboBoost;
          if (hasFft) {
            const bin = Math.min(freqData.length - 1, Math.floor((i / EQ_COUNT) * 32));
            const norm = freqData[bin] / 255;
            targetH = 0.3 + norm * (danceTime ? 2.8 : 2.1) * comboBoost;
          }

          eqHeights[i] = THREE.MathUtils.damp(eqHeights[i], targetH, 14, dt);
          _dummyObj.position.set(x, -0.34 + eqHeights[i] * 0.5, z);
          _dummyObj.rotation.set(0, -angle, 0);
          _dummyObj.scale.set(1, eqHeights[i], 1);
          _dummyObj.updateMatrix();
          eqInstanced.setMatrixAt(i, _dummyObj.matrix);
        }
        eqInstanced.instanceMatrix.needsUpdate = true;
      }

      const ringScale = 1 + beatPulse * (isMaxFever || concertLight ? 0.13 : 0.045);
      beatRing.scale.set(ringScale, ringScale, 1);
      beatRingMat.color.setHex(
        danceTime
          ? 0xfbbf24
          : theme === 'neoncity'
            ? 0x22d3ee
            : theme === 'sunset'
              ? 0xfb923c
              : concertLight
                ? 0x22d3ee
                : 0xff5e7e,
      );
      beatRingMat.opacity =
        isMaxFever || concertLight ? 0.8 + beatPulse * 0.2 : 0.42 + beatPulse * 0.22;

      if (playing) {
        deckMesh.rotation.y += dt * (isMaxFever ? 0.65 : isHighCombo ? 0.36 : 0.22);
      }

      // Cahaya Konser Panggung & High Combo Stage Lighting
      const targetBeamOp = concertLight
        ? 0.28
        : isMaxFever
          ? 0.22
          : isHighCombo
            ? 0.14
            : isDarkConcert
              ? 0.09
              : 0;
      beamMatL.opacity = THREE.MathUtils.damp(beamMatL.opacity, targetBeamOp, 6, dt);
      beamMatR.opacity = beamMatL.opacity;
      if (concertLight || isMaxFever) {
        beamMatL.color.setHSL((elapsed * 0.24) % 1, 0.9, 0.6);
        beamMatR.color.setHSL((elapsed * 0.24 + 0.5) % 1, 0.9, 0.6);
        rimLight.intensity = 1.65 + beatPulse * 0.65;
        rimLight.color.setHSL((elapsed * 0.2 + 0.25) % 1, 0.85, 0.62);
      } else {
        beamMatL.color.setHex(theme === 'neoncity' ? 0x22d3ee : 0xfbbf24);
        beamMatR.color.setHex(theme === 'sunset' ? 0xfb7185 : 0x22d3ee);
        rimLight.intensity = 0.95;
        rimLight.color.setHex(theme === 'neoncity' ? 0x22d3ee : 0xff5e7e);
      }
      beamL.rotation.z =
        -0.28 + Math.sin(elapsed * (concertLight ? 3.1 : 2.1)) * (concertLight ? 0.24 : 0.12);
      beamR.rotation.z =
        0.28 - Math.sin(elapsed * (concertLight ? 3.1 : 2.1)) * (concertLight ? 0.24 : 0.12);

      // Dynamic Camera Orbit & Hero Zoom on High Combo
      camPunchValue = THREE.MathUtils.damp(camPunchValue, 0, 10, dt);
      const comboZoom = mode === 'playing' && isMaxFever ? 0.55 : mode === 'playing' && isHighCombo ? 0.25 : 0;
      const baseZ = isCharSelect
        ? 8.8
        : isSongs
          ? 8.6
          : (charMode === 'trio' ? 8.7 : 7.25) - comboZoom;
      const orbitAmp = isCharSelect
        ? 0
        : mode === 'playing' && isMaxFever
          ? 1.55
          : mode === 'playing' && isHighCombo
            ? 0.85
            : playing
              ? 0.34
              : 0.14;
      const orbitSpeed = isMaxFever ? 1.15 : isHighCombo ? 0.88 : 0.68;

      camera.position.z = THREE.MathUtils.damp(camera.position.z, baseZ - camPunchValue, 8, dt);
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        Math.sin(elapsed * orbitSpeed) * orbitAmp,
        4.5,
        dt,
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        isCharSelect
          ? 1.8
          : (isMaxFever ? 1.98 : 2.2) + Math.cos(elapsed * 0.95) * (isMaxFever ? 0.16 : 0.06),
        4.5,
        dt,
      );
      camera.lookAt(0, isMaxFever ? 1.4 : 1.32, 0);

      // Stage Skin Colors (Default / Pantai Senja / Kota Neon)
      const plinthHex =
        theme === 'sunset' ? 0xfb923c : theme === 'neoncity' ? 0x1e293b : 0xf4c7d0;
      const deckSidesHex =
        theme === 'sunset' ? 0xfde68a : theme === 'neoncity' ? 0x22d3ee : 0xf9dfe4;
      const borderHex =
        theme === 'neoncity' ? 0x22d3ee : theme === 'sunset' ? 0x7c2d12 : 0x3b2018;
      const winHex =
        theme === 'neoncity' ? 0x22d3ee : theme === 'sunset' ? 0xfef08a : 0xe0f2fe;

      basePlinthMat.color.lerp(tmpSkinColor.setHex(plinthHex), 1 - Math.exp(-5 * dt));
      deckSidesMat.color.lerp(tmpSkinColor.setHex(deckSidesHex), 1 - Math.exp(-5 * dt));
      stageBorderMat.color.lerp(tmpSkinColor.setHex(borderHex), 1 - Math.exp(-5 * dt));
      plazaWinMat.color.lerp(tmpSkinColor.setHex(winHex), 1 - Math.exp(-5 * dt));

      const targetBg = isCharSelect
        ? bgChars
        : theme === 'sunset'
          ? isDarkConcert
            ? bgSunsetMenu
            : danceTime
              ? bgBonus
              : bgSunsetPlay
          : theme === 'neoncity'
            ? isDarkConcert
              ? bgNeonMenu
              : bgNeonPlay
            : isDarkConcert
              ? bgMenu
              : danceTime
                ? bgBonus
                : bgSky;
      (scene.background as THREE.Color).lerp(targetBg, 1 - Math.exp(-6 * dt));
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
      }

      const targetFloor = isCharSelect
        ? floorColorChars
        : theme === 'sunset'
          ? isDarkConcert
            ? floorSunsetMenu
            : floorSunsetPlay
          : theme === 'neoncity'
            ? isDarkConcert
              ? floorNeonMenu
              : floorNeonPlay
            : isDarkConcert
              ? floorColorMenu
              : floorColorPlay;
      floorMat.color.lerp(targetFloor, 1 - Math.exp(-6 * dt));

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          particles.splice(i, 1);
          continue;
        }
        const t = p.life / p.maxLife;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.vel.y -= 1.6 * dt;
        p.mesh.rotation.z += p.rotSpeed * dt;
        p.mesh.rotation.y += p.rotSpeed * 0.75 * dt;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      dudu.dispose();
      bubu.dispose();
      riko.dispose();
      starGeo.dispose();
      basePlinthGeo.dispose();
      basePlinthMat.dispose();
      deckGeo.dispose();
      deckSidesMat.dispose();
      deckTopMat.dispose();
      topTex.dispose();
      stageBorderGeo.dispose();
      stageBorderMat.dispose();
      beatRingGeo.dispose();
      beatRingMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      eqGeo.dispose();
      eqMat.dispose();
      beamGeo.dispose();
      beamMatL.dispose();
      beamMatR.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      shadowTex.dispose();
      particles.forEach((p) => {
        scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
      });

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1F1438] p-6 text-center text-white">
          <img
            src="/assets/aistudio/__c8dbe316.jpeg"
            alt="Dudu dan Bubu"
            className="w-36 h-36 object-cover rounded-2xl border-2 border-white mb-3"
          />
          <p className="font-display text-lg font-bold">Memuat ulang panggung 3D...</p>
        </div>
      )}
    </div>
  );
}
