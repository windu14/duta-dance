import * as THREE from 'three';
import type { JudgementType, Lane, PatternStyle } from '../types/game';

const OUTLINE_HEX = 0x3b2018;

class Spring {
  value = 0;
  velocity = 0;
  target = 0;
  stiffness: number;
  damping: number;

  constructor(stiffness = 220, damping = 18) {
    this.stiffness = stiffness;
    this.damping = damping;
  }

  impulse(vel: number) {
    this.velocity += vel;
  }

  update(dt: number): number {
    const force = -this.stiffness * (this.value - this.target);
    const damp = -this.damping * this.velocity;
    this.velocity += (force + damp) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
}

function createNormalOutlineGeometry(
  sourceGeo: THREE.BufferGeometry,
  thickness: number,
): THREE.BufferGeometry {
  const geo = sourceGeo.clone();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  if (!pos || !norm) return geo;

  const accum = new Map<string, THREE.Vector3>();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(norm, i);
    const key = `${Math.round(v.x * 1000)}_${Math.round(v.y * 1000)}_${Math.round(v.z * 1000)}`;
    let acc = accum.get(key);
    if (!acc) {
      acc = new THREE.Vector3();
      accum.set(key, acc);
    }
    acc.add(n);
  }

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${Math.round(v.x * 1000)}_${Math.round(v.y * 1000)}_${Math.round(v.z * 1000)}`;
    const avgN = accum.get(key)!.clone().normalize();
    pos.setXYZ(i, v.x + avgN.x * thickness, v.y + avgN.y * thickness, v.z + avgN.z * thickness);
  }
  pos.needsUpdate = true;
  return geo;
}

/**
 * Full-volume 3D sculpted rounded chubby head (1:1:1 depth — NOT flat/penyet!).
 */
function createFull3DHeadGeometry(radius = 0.88): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 42, 34);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / radius;
    const cheekFactor = 1.07 + Math.exp(-Math.pow((ny + 0.22) / 0.55, 2)) * 0.1 - Math.max(0, ny) * 0.05;
    x *= cheekFactor;
    y *= 0.94;
    // Full round 3D depth with gentle snout roundness in front
    z *= 0.96 + (z > 0 ? Math.exp(-Math.pow((ny + 0.18) / 0.5, 2)) * 0.06 : 0);

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Full-volume 3D chubby pear torso (no flat/penyet squash).
 */
function createFull3DTorsoGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.66, 36, 28);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / 0.66;
    const girth = 1.02 + Math.max(0, -ny) * 0.14 - Math.max(0, ny) * 0.16;
    x *= girth;
    y *= 1.0;
    z *= 0.94 + Math.max(0, -ny) * 0.12 - Math.max(0, ny) * 0.1;

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

let sharedToonGrad: THREE.DataTexture | null = null;
function getToonGrad(): THREE.DataTexture {
  if (!sharedToonGrad) {
    const colors = new Uint8Array([192, 218, 240, 255]);
    sharedToonGrad = new THREE.DataTexture(colors, 4, 1, THREE.RedFormat);
    sharedToonGrad.minFilter = THREE.LinearFilter;
    sharedToonGrad.magFilter = THREE.LinearFilter;
    sharedToonGrad.needsUpdate = true;
  }
  return sharedToonGrad;
}

function createSoftCheekTexture(hexColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 58);
    grad.addColorStop(0, hexColor);
    grad.addColorStop(0.7, hexColor);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOutlinedMesh(
  geometry: THREE.BufferGeometry,
  fillHex: number,
  outlineThickness: number,
  outlineMat: THREE.Material,
  roughness = 0.45,
): THREE.Group {
  const group = new THREE.Group();

  const fillMat = new THREE.MeshToonMaterial({
    color: fillHex,
    gradientMap: getToonGrad(),
  });
  void roughness;
  const fillMesh = new THREE.Mesh(geometry, fillMat);
  fillMesh.castShadow = true;
  fillMesh.receiveShadow = true;
  group.add(fillMesh);

  const outGeo = createNormalOutlineGeometry(geometry, outlineThickness);
  const outMesh = new THREE.Mesh(outGeo, outlineMat);
  outMesh.renderOrder = -1;
  group.add(outMesh);

  return group;
}

function createTorsoPatternTexture(baseHex: number, style: PatternStyle): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const col = new THREE.Color(baseHex);
    ctx.fillStyle = `#${col.getHexString()}`;
    ctx.fillRect(0, 0, 256, 256);

    if (style === 'stars') {
      // Cheerful concert diagonal stripe + golden stars
      ctx.fillStyle = 'rgba(255, 94, 126, 0.34)';
      for (let y = -128; y < 384; y += 44) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y + 64);
        ctx.lineTo(256, y + 80);
        ctx.lineTo(0, y + 16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = '#3B2018';
      ctx.lineWidth = 2.5;
      const pts = [
        [44, 48],
        [168, 42],
        [108, 128],
        [220, 148],
        [52, 205],
        [165, 215],
      ];
      for (const [cx, cy] of pts) {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? 15 : 6.8;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Vibrant Neon Polka Pop Dots
      const dotPalette = ['#22D3EE', '#FF5E7E', '#FDE047', '#A855F7'];
      let idx = 0;
      for (let row = 0; row < 5; row++) {
        for (let colIdx = 0; colIdx < 5; colIdx++) {
          const cx = (colIdx + (row % 2 === 0 ? 0.35 : 0.85)) * 50;
          const cy = (row + 0.5) * 50;
          ctx.beginPath();
          ctx.arc(cx, cy, 12, 0, Math.PI * 2);
          ctx.fillStyle = dotPalette[idx % dotPalette.length];
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#3B2018';
          ctx.stroke();
          idx++;
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildWSmileAndTongue(): THREE.Group {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshBasicMaterial({ color: OUTLINE_HEX });

  const leftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.105, 0.025, 0.01),
    new THREE.Vector3(-0.075, -0.022, 0.025),
    new THREE.Vector3(-0.032, -0.02, 0.03),
    new THREE.Vector3(0, 0.018, 0.032),
  ]);
  const rightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.018, 0.032),
    new THREE.Vector3(0.032, -0.02, 0.03),
    new THREE.Vector3(0.075, -0.022, 0.025),
    new THREE.Vector3(0.105, 0.025, 0.01),
  ]);

  const tubeL = new THREE.Mesh(new THREE.TubeGeometry(leftCurve, 14, 0.016, 8, false), darkMat);
  const tubeR = new THREE.Mesh(new THREE.TubeGeometry(rightCurve, 14, 0.016, 8, false), darkMat);
  group.add(tubeL, tubeR);

  const tongueShape = new THREE.Shape();
  tongueShape.moveTo(-0.05, 0);
  tongueShape.lineTo(0.05, 0);
  tongueShape.absarc(0, -0.046, 0.05, 0, Math.PI, true);
  tongueShape.closePath();

  const tongueGeo = new THREE.ExtrudeGeometry(tongueShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });

  const tongueBorder = new THREE.Mesh(
    createNormalOutlineGeometry(tongueGeo, 0.014),
    new THREE.MeshBasicMaterial({ color: OUTLINE_HEX, side: THREE.BackSide }),
  );
  tongueBorder.position.set(0, -0.018, 0.004);
  group.add(tongueBorder);

  const tongueFill = new THREE.Mesh(tongueGeo, new THREE.MeshBasicMaterial({ color: 0xf47a82 }));
  tongueFill.position.set(0, -0.018, 0.006);
  group.add(tongueFill);

  return group;
}

function buildOopsMouth(): THREE.Group {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshBasicMaterial({ color: OUTLINE_HEX });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.016, 12, 24), darkMat);
  ring.position.set(0, -0.035, 0.02);
  group.add(ring);

  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(0.038, 18),
    new THREE.MeshBasicMaterial({ color: 0xf47a82 }),
  );
  inner.position.set(0, -0.035, 0.017);
  group.add(inner);
  return group;
}

function buildBowtie(): THREE.Group {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshBasicMaterial({ color: OUTLINE_HEX });

  const collarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.46, 0.14, 0.18),
    new THREE.Vector3(-0.28, 0.02, 0.54),
    new THREE.Vector3(0, -0.02, 0.62),
    new THREE.Vector3(0.28, 0.02, 0.54),
    new THREE.Vector3(0.46, 0.14, 0.18),
  ]);
  const collar = new THREE.Mesh(new THREE.TubeGeometry(collarCurve, 22, 0.03, 10, false), darkMat);
  group.add(collar);

  const loopGeo = new THREE.SphereGeometry(0.095, 18, 14);
  loopGeo.scale(1.38, 0.85, 0.65);

  const leftLoop = new THREE.Mesh(loopGeo, darkMat);
  leftLoop.position.set(-0.098, -0.055, 0.64);
  leftLoop.rotation.z = 0.24;
  group.add(leftLoop);

  const rightLoop = new THREE.Mesh(loopGeo, darkMat);
  rightLoop.position.set(0.098, -0.055, 0.64);
  rightLoop.rotation.z = -0.24;
  group.add(rightLoop);

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 14), darkMat);
  knot.position.set(0, -0.055, 0.66);
  group.add(knot);

  return group;
}

/**
 * Multi-part 3D Electric Guitar for Riko (contoured body, pickguard, pickups, bridge, neck, headstock, tuning pegs, strap)
 */
function buildElectricGuitar(outlineMat: THREE.Material): THREE.Group {
  const guitar = new THREE.Group();

  // 1. Contoured Strat-style Guitar Body
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(0, 0.34);
  bodyShape.bezierCurveTo(0.22, 0.42, 0.34, 0.24, 0.24, 0.08);
  bodyShape.bezierCurveTo(0.18, -0.02, 0.28, -0.14, 0.34, -0.28);
  bodyShape.bezierCurveTo(0.39, -0.46, 0.2, -0.58, 0, -0.56);
  bodyShape.bezierCurveTo(-0.22, -0.58, -0.4, -0.44, -0.34, -0.24);
  bodyShape.bezierCurveTo(-0.28, -0.1, -0.18, 0.0, -0.26, 0.14);
  bodyShape.bezierCurveTo(-0.34, 0.28, -0.2, 0.44, 0, 0.34);

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3,
  });
  bodyGeo.center();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xff5e7e,
    roughness: 0.22,
    metalness: 0.15,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  guitar.add(bodyMesh);

  const bodyOut = new THREE.Mesh(createNormalOutlineGeometry(bodyGeo, 0.024), outlineMat);
  bodyOut.renderOrder = -1;
  guitar.add(bodyOut);

  // 2. Cream Pickguard
  const guardGeo = new THREE.BoxGeometry(0.32, 0.44, 0.02);
  const guardMesh = new THREE.Mesh(
    guardGeo,
    new THREE.MeshStandardMaterial({ color: 0xfff8f0, roughness: 0.35 }),
  );
  guardMesh.position.set(0.03, -0.04, 0.082);
  guitar.add(guardMesh);

  // 3. Dual Chrome Humbucker Pickups + Bridge + Knobs
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.88,
  });
  const pickupGeo = new THREE.BoxGeometry(0.22, 0.075, 0.03);
  const p1 = new THREE.Mesh(pickupGeo, chromeMat);
  p1.position.set(0, 0.06, 0.095);
  const p2 = new THREE.Mesh(pickupGeo, chromeMat);
  p2.position.set(0, -0.11, 0.095);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.035), chromeMat);
  bridge.position.set(0, -0.26, 0.095);
  guitar.add(p1, p2, bridge);

  const knobGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.03, 12);
  knobGeo.rotateX(Math.PI / 2);
  const k1 = new THREE.Mesh(knobGeo, chromeMat);
  k1.position.set(0.18, -0.22, 0.095);
  const k2 = new THREE.Mesh(knobGeo, chromeMat);
  k2.position.set(0.14, -0.32, 0.095);
  guitar.add(k1, k2);

  // 4. Maple Neck + Dark Rosewood Fretboard
  const neckGeo = new THREE.BoxGeometry(0.13, 0.92, 0.06);
  const neckMesh = new THREE.Mesh(
    neckGeo,
    new THREE.MeshStandardMaterial({ color: 0xe5b887, roughness: 0.45 }),
  );
  neckMesh.position.set(0, 0.78, 0.01);
  neckMesh.castShadow = true;
  guitar.add(neckMesh);

  const neckOut = new THREE.Mesh(createNormalOutlineGeometry(neckGeo, 0.018), outlineMat);
  neckOut.position.copy(neckMesh.position);
  guitar.add(neckOut);

  const fretGeo = new THREE.BoxGeometry(0.115, 0.88, 0.02);
  const fretboard = new THREE.Mesh(
    fretGeo,
    new THREE.MeshStandardMaterial({ color: 0x4a2c22, roughness: 0.6 }),
  );
  fretboard.position.set(0, 0.78, 0.045);
  guitar.add(fretboard);

  // Strings (3 crisp silver lines)
  const strMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const strGeo = new THREE.CylinderGeometry(0.004, 0.004, 1.46, 6);
  for (const sx of [-0.03, 0, 0.03]) {
    const str = new THREE.Mesh(strGeo, strMat);
    str.position.set(sx, 0.5, 0.072);
    guitar.add(str);
  }

  // 5. Headstock + Tuning Pegs
  const headGeo = new THREE.BoxGeometry(0.18, 0.28, 0.055);
  const headMesh = new THREE.Mesh(
    headGeo,
    new THREE.MeshStandardMaterial({ color: 0xff5e7e, roughness: 0.25 }),
  );
  headMesh.position.set(0.02, 1.35, 0.01);
  headMesh.rotation.z = -0.08;
  guitar.add(headMesh);

  const headOut = new THREE.Mesh(createNormalOutlineGeometry(headGeo, 0.018), outlineMat);
  headOut.position.copy(headMesh.position);
  headOut.rotation.copy(headMesh.rotation);
  guitar.add(headOut);

  const pegGeo = new THREE.SphereGeometry(0.024, 10, 10);
  for (let i = 0; i < 3; i++) {
    const pegL = new THREE.Mesh(pegGeo, chromeMat);
    pegL.position.set(-0.09, 1.27 + i * 0.08, 0.01);
    const pegR = new THREE.Mesh(pegGeo, chromeMat);
    pegR.position.set(0.13, 1.27 + i * 0.08, 0.01);
    guitar.add(pegL, pegR);
  }

  // 6. Shoulder Strap
  const strapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, 0.25, 0.04),
    new THREE.Vector3(-0.45, 0.55, -0.25),
    new THREE.Vector3(0.25, 0.5, -0.55),
    new THREE.Vector3(0.28, -0.25, -0.15),
  ]);
  const strap = new THREE.Mesh(
    new THREE.TubeGeometry(strapCurve, 20, 0.038, 8, false),
    new THREE.MeshStandardMaterial({ color: 0x3b2018, roughness: 0.7 }),
  );
  guitar.add(strap);

  return guitar;
}

function buildHeadphones(outlineMat: THREE.Material): THREE.Group {
  const hp = new THREE.Group();
  const bandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.95, 0.05, 0),
    new THREE.Vector3(-0.78, 0.74, 0),
    new THREE.Vector3(0, 1.0, 0),
    new THREE.Vector3(0.78, 0.74, 0),
    new THREE.Vector3(0.95, 0.05, 0),
  ]);
  const bandGeo = new THREE.TubeGeometry(bandCurve, 28, 0.065, 12, false);
  const band = createOutlinedMesh(bandGeo, 0x22d3ee, 0.022, outlineMat);
  hp.add(band);

  const cupGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 20);
  cupGeo.rotateZ(Math.PI / 2);

  const cupL = createOutlinedMesh(cupGeo, 0xff5e7e, 0.024, outlineMat);
  cupL.position.set(-0.96, -0.02, 0.04);
  hp.add(cupL);

  const cupR = createOutlinedMesh(cupGeo, 0xff5e7e, 0.024, outlineMat);
  cupR.position.set(0.96, -0.02, 0.04);
  hp.add(cupR);

  return hp;
}

export interface CharacterLoadoutProps {
  guitarHex: number | null;
  headphoneHex: number | null;
  patternStyle: PatternStyle | null;
}

export interface DuduBubuRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  earL: THREE.Group;
  earR: THREE.Group;
  setLoadout: (loadout: CharacterLoadoutProps) => void;
  triggerDance: (lane: Lane, judgement: JudgementType) => void;
  update: (dt: number, elapsed: number, bpm: number, danceTime: boolean, isPlaying: boolean) => void;
  dispose: () => void;
}

export function createDuduBubuCharacter(variant: 'dudu' | 'bubu' | 'riko'): DuduBubuRig {
  const isDudu = variant === 'dudu';
  const isBubu = variant === 'bubu';
  const isRiko = variant === 'riko';

  const defaultBodyColor = isDudu ? 0xc59373 : isBubu ? 0xfffdf9 : 0xf7dfc2;
  const cheekCss = isDudu
    ? 'rgba(247, 203, 124, 0.92)'
    : isBubu
      ? 'rgba(249, 178, 182, 0.92)'
      : 'rgba(255, 145, 164, 0.92)';
  const earOuterColor = isBubu ? OUTLINE_HEX : defaultBodyColor;
  const outlineThickness = 0.042;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const outlineMat = new THREE.MeshBasicMaterial({
    color: OUTLINE_HEX,
    side: THREE.BackSide,
  });

  const customizableBodyMats: THREE.MeshToonMaterial[] = [];
  const registerBodyMat = (grp: THREE.Group, isPrimaryBody: boolean) => {
    if (!isPrimaryBody) return;
    grp.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const mat = (c as THREE.Mesh).material;
        if (mat instanceof THREE.MeshToonMaterial) {
          customizableBodyMats.push(mat);
        }
      }
    });
  };

  // 1. Full 3D Chubby Torso (supports pattern texture overlay!)
  const torsoGeo = createFull3DTorsoGeometry();
  const torso = createOutlinedMesh(torsoGeo, defaultBodyColor, outlineThickness, outlineMat);
  registerBodyMat(torso, true);
  let torsoMat: THREE.MeshToonMaterial | null = null;
  torso.traverse((c) => {
    if ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).material instanceof THREE.MeshToonMaterial) {
      torsoMat = (c as THREE.Mesh).material as THREE.MeshToonMaterial;
    }
  });
  let activePatternTex: THREE.CanvasTexture | null = null;
  torso.position.set(0, 0.72, 0);
  bodyGroup.add(torso);

  // Cute round 3D tail
  const tailGeo = new THREE.SphereGeometry(0.16, 18, 16);
  const tail = createOutlinedMesh(
    tailGeo,
    isBubu ? OUTLINE_HEX : defaultBodyColor,
    0.032,
    outlineMat,
  );
  registerBodyMat(tail, !isBubu);
  tail.position.set(0, 0.44, -0.62);
  bodyGroup.add(tail);

  // 2. Full 3D Legs & Rounded Feet
  const legGeo = new THREE.CapsuleGeometry(0.165, 0.2, 12, 20);
  const legL = new THREE.Group();
  legL.position.set(-0.31, 0.36, 0.04);
  const legLMesh = createOutlinedMesh(
    legGeo,
    isBubu ? OUTLINE_HEX : defaultBodyColor,
    0.034,
    outlineMat,
  );
  registerBodyMat(legLMesh, !isBubu);
  legLMesh.position.set(0, -0.15, 0);
  legL.add(legLMesh);
  bodyGroup.add(legL);

  const legR = new THREE.Group();
  legR.position.set(0.31, 0.36, 0.04);
  const legRMesh = createOutlinedMesh(
    legGeo,
    isBubu ? OUTLINE_HEX : defaultBodyColor,
    0.034,
    outlineMat,
  );
  registerBodyMat(legRMesh, !isBubu);
  legRMesh.position.set(0, -0.15, 0);
  legR.add(legRMesh);
  bodyGroup.add(legR);

  // 3. Full 3D Arms
  const armGeo = new THREE.CapsuleGeometry(0.145, 0.26, 12, 18);

  const armL = new THREE.Group();
  armL.position.set(-0.62, 0.96, 0.08);
  const armLMesh = createOutlinedMesh(armGeo, defaultBodyColor, 0.034, outlineMat);
  registerBodyMat(armLMesh, true);
  armLMesh.position.set(-0.16, -0.06, 0.06);
  armLMesh.rotation.z = 0.85;
  armL.add(armLMesh);
  bodyGroup.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.62, 0.96, 0.08);
  const armRMesh = createOutlinedMesh(armGeo, defaultBodyColor, 0.034, outlineMat);
  registerBodyMat(armRMesh, true);
  armRMesh.position.set(0.16, -0.06, 0.06);
  armRMesh.rotation.z = -0.85;
  armR.add(armRMesh);
  bodyGroup.add(armR);

  if (isBubu) {
    const bowtie = buildBowtie();
    bowtie.position.set(0, 1.15, 0);
    bodyGroup.add(bowtie);
  }

  // 3D Electric Guitar mounted across torso (always visible on Riko, toggleable on Dudu/Bubu via Shop Apply!)
  const guitarGroup = buildElectricGuitar(outlineMat);
  guitarGroup.position.set(0.08, 0.72, 0.64);
  guitarGroup.rotation.set(0.08, 0.14, 0.85);
  guitarGroup.scale.setScalar(0.95);
  guitarGroup.visible = isRiko;
  const customizableGuitarMats: THREE.MeshStandardMaterial[] = [];
  guitarGroup.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      const mat = (c as THREE.Mesh).material;
      if (mat instanceof THREE.MeshStandardMaterial && mat.color.getHex() === 0xff5e7e) {
        customizableGuitarMats.push(mat);
      }
    }
  });
  bodyGroup.add(guitarGroup);
  let hasGuitarActive = isRiko;

  // 4. Full 3D Chubby Head (NOT penyet!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.72, 0.04);
  bodyGroup.add(headGroup);

  const headGeo = createFull3DHeadGeometry(0.9);
  const head = createOutlinedMesh(headGeo, defaultBodyColor, outlineThickness, outlineMat);
  registerBodyMat(head, true);
  headGroup.add(head);

  // Full 3D Rounded Ears
  const earGeo = isRiko
    ? new THREE.ConeGeometry(0.24, 0.42, 18) // Cute Shiba/Cat pointy ears for Riko!
    : new THREE.SphereGeometry(0.25, 22, 18);

  const earL = new THREE.Group();
  earL.position.set(isRiko ? -0.62 : -0.72, isRiko ? 0.78 : 0.68, 0.02);
  if (isRiko) earL.rotation.z = 0.45;
  const earLMesh = createOutlinedMesh(earGeo, earOuterColor, 0.035, outlineMat);
  registerBodyMat(earLMesh, !isBubu);
  earL.add(earLMesh);
  if (isDudu) {
    const innerEar = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 14),
      new THREE.MeshBasicMaterial({ color: 0x543226 }),
    );
    innerEar.scale.set(1, 1, 0.45);
    innerEar.position.set(0.01, -0.01, 0.18);
    earL.add(innerEar);
  }
  headGroup.add(earL);

  const earR = new THREE.Group();
  earR.position.set(isRiko ? 0.62 : 0.72, isRiko ? 0.78 : 0.68, 0.02);
  if (isRiko) earR.rotation.z = -0.45;
  const earRMesh = createOutlinedMesh(earGeo, earOuterColor, 0.035, outlineMat);
  registerBodyMat(earRMesh, !isBubu);
  earR.add(earRMesh);
  if (isDudu) {
    const innerEar = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 14),
      new THREE.MeshBasicMaterial({ color: 0x543226 }),
    );
    innerEar.scale.set(1, 1, 0.45);
    innerEar.position.set(-0.01, -0.01, 0.18);
    earR.add(innerEar);
  }
  headGroup.add(earR);

  // Stylish DJ/Rockstar Headphones (always visible on Riko, toggleable on Dudu/Bubu via Shop Apply!)
  const headphoneGroup = buildHeadphones(outlineMat);
  headphoneGroup.position.set(0, 0.04, 0.02);
  headphoneGroup.visible = isRiko;
  const headphoneCupMats: THREE.MeshToonMaterial[] = [];
  headphoneGroup.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      const mat = (c as THREE.Mesh).material;
      if (mat instanceof THREE.MeshToonMaterial && mat.color.getHex() === 0xff5e7e) {
        headphoneCupMats.push(mat);
      }
    }
  });
  headGroup.add(headphoneGroup);

  // Feathered Soft Rosy Cheeks positioned cleanly on full 3D face curvature
  const cheekTex = createSoftCheekTexture(cheekCss);
  const cheekMat = new THREE.MeshBasicMaterial({
    map: cheekTex,
    transparent: true,
    depthWrite: false,
  });
  const cheekGeo = new THREE.PlaneGeometry(0.38, 0.34);

  const cheekL = new THREE.Mesh(cheekGeo, cheekMat);
  cheekL.position.set(-0.56, -0.22, 0.73);
  cheekL.rotation.y = -0.48;
  headGroup.add(cheekL);

  const cheekR = new THREE.Mesh(cheekGeo, cheekMat);
  cheekR.position.set(0.56, -0.22, 0.73);
  cheekR.rotation.y = 0.48;
  headGroup.add(cheekR);

  // Expressive Eyes sitting cleanly on front 3D face surface
  const eyesNormal = new THREE.Group();
  eyesNormal.position.set(0, -0.06, 0.84);
  const eyeMat = new THREE.MeshBasicMaterial({ color: OUTLINE_HEX });
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeGeo = new THREE.SphereGeometry(0.088, 18, 16);
  eyeGeo.scale(1, 1.08, 0.65);
  const catchGeo = new THREE.CircleGeometry(0.024, 12);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.36, 0, -0.035);
    eyesNormal.add(eye);

    const catchlight = new THREE.Mesh(catchGeo, catchMat);
    catchlight.position.set(side * 0.36 + 0.026, 0.028, 0.025);
    eyesNormal.add(catchlight);
  }
  headGroup.add(eyesNormal);

  // Oops Eyes ('> <')
  const eyesOops = new THREE.Group();
  eyesOops.position.set(0, -0.06, 0.85);
  eyesOops.visible = false;
  const barGeo = new THREE.BoxGeometry(0.14, 0.032, 0.025);
  for (const side of [-1, 1]) {
    const xG = new THREE.Group();
    xG.position.set(side * 0.36, 0, -0.01);
    const b1 = new THREE.Mesh(barGeo, eyeMat);
    b1.rotation.z = 0.45 * side;
    b1.position.y = 0.032;
    const b2 = new THREE.Mesh(barGeo, eyeMat);
    b2.rotation.z = -0.45 * side;
    b2.position.y = -0.032;
    xG.add(b1, b2);
    eyesOops.add(xG);
  }
  headGroup.add(eyesOops);

  // Mouths
  const mouthHappy = buildWSmileAndTongue();
  mouthHappy.position.set(0, -0.14, 0.84);
  headGroup.add(mouthHappy);

  const mouthOops = buildOopsMouth();
  mouthOops.position.set(0, -0.13, 0.84);
  mouthOops.visible = false;
  headGroup.add(mouthOops);

  // Spring kinematics
  const spJump = new Spring(260, 17);
  const spSquash = new Spring(280, 16);
  const spTiltZ = new Spring(210, 15);
  const spYaw = new Spring(190, 14);
  const spHeadTilt = new Spring(200, 14);
  const spHeadNod = new Spring(220, 15);
  const spArmL = new Spring(240, 15);
  const spArmR = new Spring(240, 15);
  const spLegL = new Spring(250, 16);
  const spLegR = new Spring(250, 16);
  const spEar = new Spring(180, 11);

  let oopsTimer = 0;
  let spinRemaining = 0;
  let spinDir = 1;
  let blinkTimer = 2.4;
  let blinkElapsed = 0;
  let strumBurst = 0;

  function triggerDance(lane: Lane, judgement: JudgementType) {
    if (judgement === 'miss') {
      oopsTimer = 0.46;
      spJump.impulse(-2.2);
      spSquash.impulse(-3.2);
      spTiltZ.impulse((lane === 0 ? -1 : 1) * 6.5);
      spHeadTilt.impulse((lane === 0 ? 1 : -1) * 5.5);
      spArmL.impulse(-7.5);
      spArmR.impulse(7.5);
      spEar.impulse(-4.5);
      return;
    }

    oopsTimer = 0;
    const power = judgement === 'perfect' ? 1.35 : judgement === 'bagus' ? 1.05 : 0.78;
    if (hasGuitarActive) {
      strumBurst = 1;
    }

    if (judgement === 'perfect') {
      spinRemaining = Math.PI * 2;
      spinDir = lane === 0 ? -1 : 1;
    }

    if (lane === 0) {
      // Left hip-pop + step kick
      spJump.impulse(4.8 * power);
      spSquash.impulse(3.2 * power);
      spTiltZ.impulse(4.6 * power);
      spYaw.impulse(-4.4 * power);
      spHeadTilt.impulse(-3.0 * power);
      spArmL.impulse(12.0 * power);
      spArmR.impulse(-3.5 * power);
      spLegR.impulse(7.5 * power);
      spEar.impulse(3.8 * power);
    } else if (lane === 1) {
      // Center power bounce / headbang + clap / strum
      spJump.impulse(isRiko ? 5.6 * power : -3.2 * power);
      spSquash.impulse(isRiko ? 3.8 * power : -5.4 * power);
      spHeadNod.impulse(5.5 * power);
      spArmL.impulse(10.0 * power);
      spArmR.impulse(-10.0 * power);
      spEar.impulse(4.2 * power);
    } else {
      // Right hip-pop + step kick / rock hop
      spJump.impulse(4.8 * power);
      spSquash.impulse(3.2 * power);
      spTiltZ.impulse(-4.6 * power);
      spYaw.impulse(4.4 * power);
      spHeadTilt.impulse(3.0 * power);
      spArmR.impulse(-12.0 * power);
      spArmL.impulse(3.5 * power);
      spLegL.impulse(7.5 * power);
      spEar.impulse(3.8 * power);
    }
  }

  function update(
    dt: number,
    elapsed: number,
    bpm: number,
    danceTime: boolean,
    isPlaying: boolean,
  ) {
    const beatFreq = bpm / 60;
    const beatPhase = elapsed * beatFreq;
    const beatBounce = Math.abs(Math.sin(beatPhase * Math.PI));
    const twoBeatSway = Math.sin(beatPhase * Math.PI * 0.5);
    const fourBeatGroove = Math.sin(beatPhase * Math.PI * 0.25);

    const energy = isPlaying ? (danceTime ? 1.3 : 1.0) : 0.6;

    spJump.target = beatBounce * 0.14 * energy;
    spSquash.target = (beatBounce - 0.5) * 0.085 * energy;
    spTiltZ.target = twoBeatSway * 0.11 * energy;
    spYaw.target = fourBeatGroove * 0.22 * energy;
    spHeadTilt.target = -twoBeatSway * 0.09 * energy;
    spHeadNod.target = isRiko
      ? Math.sin(beatPhase * Math.PI * 2) * 0.14 * energy // Guitarist headbang!
      : (beatBounce - 0.5) * 0.1 * energy;

    if (hasGuitarActive) {
      // Hold guitar neck with Left Arm and strum strings with Right Arm!
      strumBurst = Math.max(0, strumBurst - dt * 3.5);
      const strumMotion = Math.sin(beatPhase * Math.PI * 4) * (0.38 + strumBurst * 0.55);
      spArmL.target = -0.35 + Math.sin(beatPhase * Math.PI) * 0.18;
      spArmR.target = 0.55 + strumMotion;
      guitarGroup.rotation.z = THREE.MathUtils.damp(
        guitarGroup.rotation.z,
        0.85 + strumBurst * 0.22 + twoBeatSway * 0.06,
        12,
        dt,
      );
    } else {
      const armGroove = 0.28 + beatBounce * 0.42 * energy;
      spArmL.target = armGroove + Math.max(0, twoBeatSway) * 0.25 * energy;
      spArmR.target = -armGroove - Math.max(0, -twoBeatSway) * 0.25 * energy;
    }

    spLegL.target = Math.max(0, twoBeatSway) * 0.28 * energy;
    spLegR.target = Math.max(0, -twoBeatSway) * 0.28 * energy;
    spEar.target = beatBounce * 0.14 * energy;

    if (oopsTimer > 0) {
      oopsTimer = Math.max(0, oopsTimer - dt);
      spTiltZ.target = Math.sin(elapsed * 28) * 0.22;
      spHeadTilt.target = -Math.sin(elapsed * 28) * 0.2;
      spEar.target = -0.25;
    }

    const y = spJump.update(dt);
    const sq = THREE.MathUtils.clamp(spSquash.update(dt), -0.2, 0.2);
    const tiltZ = spTiltZ.update(dt);
    const yaw = spYaw.update(dt);
    const hTilt = spHeadTilt.update(dt);
    const hNod = spHeadNod.update(dt);
    const aL = spArmL.update(dt);
    const aR = spArmR.update(dt);
    const lL = spLegL.update(dt);
    const lR = spLegR.update(dt);
    const ear = spEar.update(dt);

    let spinOffset = 0;
    if (spinRemaining > 0.01) {
      const step = Math.min(spinRemaining, dt * 15.5);
      spinRemaining -= step;
      spinOffset = (Math.PI * 2 - spinRemaining) * spinDir;
    } else {
      spinRemaining = 0;
    }

    const scaleY = 1 + sq;
    const scaleXZ = 1 / Math.sqrt(Math.max(0.7, scaleY));

    bodyGroup.position.y = Math.max(-0.14, y);
    bodyGroup.rotation.z = tiltZ;
    bodyGroup.rotation.y = yaw + spinOffset;
    bodyGroup.scale.set(scaleXZ, scaleY, scaleXZ);

    headGroup.rotation.z = hTilt;
    headGroup.rotation.x = hNod;

    earL.rotation.z = (isRiko ? 0.45 : 0) + ear;
    earR.rotation.z = (isRiko ? -0.45 : 0) - ear;

    armL.rotation.z = aL;
    armR.rotation.z = aR;

    legL.rotation.x = -lL;
    legR.rotation.x = -lR;

    const isOops = oopsTimer > 0;
    if (!isOops) {
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkElapsed += dt;
        const blinkScaleY =
          blinkElapsed < 0.06
            ? 1 - blinkElapsed / 0.06
            : blinkElapsed < 0.12
              ? (blinkElapsed - 0.06) / 0.06
              : 1;
        eyesNormal.scale.y = Math.max(0.12, blinkScaleY);
        if (blinkElapsed >= 0.12) {
          eyesNormal.scale.y = 1;
          blinkElapsed = 0;
          blinkTimer = 2.6 + Math.random() * 2.2;
        }
      }
    } else {
      eyesNormal.scale.y = 1;
    }

    eyesNormal.visible = !isOops;
    eyesOops.visible = isOops;
    mouthHappy.visible = !isOops;
    mouthOops.visible = isOops;
  }

  function setLoadout(loadout: CharacterLoadoutProps) {
    // 1. Guitar slot (only this character)
    hasGuitarActive = isRiko || loadout.guitarHex !== null;
    guitarGroup.visible = hasGuitarActive;
    const targetGuitarHex = loadout.guitarHex ?? 0xff5e7e;
    for (const m of customizableGuitarMats) {
      m.color.setHex(targetGuitarHex);
    }

    // 2. Headphone slot (only this character)
    headphoneGroup.visible = isRiko || loadout.headphoneHex !== null;
    const targetHpHex = loadout.headphoneHex ?? 0xff5e7e;
    for (const m of headphoneCupMats) {
      m.color.setHex(targetHpHex);
    }

    // 3. Pattern slot (only this character's torso!)
    if (torsoMat) {
      if (activePatternTex) {
        activePatternTex.dispose();
        activePatternTex = null;
      }
      if (loadout.patternStyle) {
        activePatternTex = createTorsoPatternTexture(defaultBodyColor, loadout.patternStyle);
        torsoMat.map = activePatternTex;
        torsoMat.color.setHex(0xffffff);
      } else {
        torsoMat.map = null;
        torsoMat.color.setHex(defaultBodyColor);
      }
      torsoMat.needsUpdate = true;
    }
  }

  function dispose() {
    cheekTex.dispose();
    if (activePatternTex) {
      activePatternTex.dispose();
      activePatternTex = null;
    }
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });
  }

  return {
    root,
    bodyGroup,
    headGroup,
    armL,
    armR,
    legL,
    legR,
    earL,
    earR,
    setLoadout,
    triggerDance,
    update,
    dispose,
  };
}
