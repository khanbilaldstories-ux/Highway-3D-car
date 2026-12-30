import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';

export interface PlayerCarHandle {
  group: THREE.Group;
  bodyTilt: THREE.Group;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  paintMaterial: THREE.MeshPhysicalMaterial;
  brakeLightMaterial: THREE.MeshStandardMaterial;
  exhaustFlames: THREE.Mesh[];
  setColor: (hex: string) => void;
  setBrakeIntensity: (intensity: number) => void;
  setBoostFlame: (amount: number, time: number) => void;
  dispose: () => void;
}

export type TrafficVehicleKind = 'sedan' | 'suv' | 'coupe' | 'pickup' | 'van';

export interface TrafficVehicleHandle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  brakeMaterial: THREE.MeshStandardMaterial;
  leftSignal: THREE.MeshStandardMaterial;
  rightSignal: THREE.MeshStandardMaterial;
  halfWidth: number;
  halfLength: number;
  kind: TrafficVehicleKind;
}

function createWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  caliperMat: THREE.Material,
  isLeft: boolean,
): THREE.Group {
  const wheel = new THREE.Group();

  // Tire
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  // Outer alloy barrel
  const rimGeo = new THREE.CylinderGeometry(
    radius * 0.68,
    radius * 0.68,
    width + 0.02,
    20,
  );
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  // Inner dark recessed cavity
  const cavityMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    roughness: 0.7,
    metalness: 0.4,
  });
  const cavityGeo = new THREE.CylinderGeometry(
    radius * 0.58,
    radius * 0.58,
    width + 0.03,
    18,
  );
  cavityGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(cavityGeo, cavityMat));

  // 5-spoke sculpted star
  const spokeOffset = (width * 0.5 + 0.012) * (isLeft ? -1 : 1);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spokeGeo = new THREE.BoxGeometry(0.032, radius * 0.58, 0.055);
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(
      spokeOffset,
      Math.cos(angle) * radius * 0.28,
      Math.sin(angle) * radius * 0.28,
    );
    spoke.rotation.x = angle;
    wheel.add(spoke);
  }

  // Center hub cap
  const hubGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.04, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = spokeOffset;
  wheel.add(hub);

  // Brake rotor disc + caliper glow inside rim
  const caliperGeo = new THREE.BoxGeometry(0.05, radius * 0.26, radius * 0.2);
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(
    spokeOffset * 0.72,
    radius * 0.14,
    radius * 0.22,
  );
  wheel.add(caliper);

  return wheel;
}

function createExtrudedCarBody(
  profilePoints: [number, number][],
  width: number,
  bevelSize = 0.08,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(profilePoints[0][0], profilePoints[0][1]);
  for (let i = 1; i < profilePoints.length; i++) {
    shape.lineTo(profilePoints[i][0], profilePoints[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.1, width - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
  });
  // Center along Z then rotate so profile X becomes -Z (forward) and extrusion depth becomes X (width)
  geo.translate(0, 0, -innerDepth / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createPlayerSportsCar(
  textures: ProceduralTextureSet,
  initialColor = '#c81e28',
): PlayerCarHandle {
  const group = new THREE.Group();
  const bodyTilt = new THREE.Group();
  group.add(bodyTilt);

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialColor),
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.45,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x191d23,
    roughness: 0.42,
    metalness: 0.55,
  });

  const matteTrimMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.82,
    metalness: 0.15,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    roughness: 0.16,
    metalness: 0.96,
    envMapIntensity: 1.6,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1624,
    roughness: 0.06,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.8,
  });

  const brakeLightMaterial = new THREE.MeshStandardMaterial({
    color: 0x991118,
    emissive: new THREE.Color(0xff1e27),
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.1,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff4cf),
    emissiveIntensity: 1.8,
    roughness: 0.12,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x17191d,
    roughness: 0.88,
    metalness: 0.05,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd5dce6,
    roughness: 0.2,
    metalness: 0.92,
    envMapIntensity: 1.5,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.3,
    metalness: 0.45,
  });

  // Soft contact shadow directly on asphalt (slightly above road to prevent z-fighting)
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 5.25),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, 0.025, 0);
  group.add(shadowPlane);

  // Underbody flat floor + aerodynamic chassis pan
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(1.88, 0.16, 4.32),
    matteTrimMat,
  );
  floor.position.set(0, 0.29, 0.02);
  floor.castShadow = true;
  bodyTilt.add(floor);

  // Main sculpted lower body profile (X maps to +Z? With rotateY(Math.PI/2): local +X becomes -Z forward!)
  const bodyGeo = createExtrudedCarBody(
    [
      [-2.18, 0.31], // rear bumper low
      [2.16, 0.28], // front nose lip
      [2.24, 0.44], // front splitter nose
      [2.05, 0.64], // nose peak
      [1.42, 0.78], // hood front
      [0.62, 0.84], // base of windshield
      [-0.55, 0.88], // beltline mid
      [-1.55, 0.91], // rear haunch crest
      [-2.16, 0.86], // rear deck edge
      [-2.24, 0.56], // tail fascia
    ],
    1.94,
    0.095,
  );
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMaterial);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyTilt.add(bodyMesh);

  // Sculpted upper cabin / greenhouse silhouette (sleek fastback coupe)
  const cabinGeo = createExtrudedCarBody(
    [
      [-1.52, 0.86],
      [0.72, 0.82],
      [0.14, 1.24],
      [-0.45, 1.29],
      [-1.08, 1.18],
    ],
    1.46,
    0.07,
  );
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.castShadow = true;
  cabinMesh.receiveShadow = true;
  bodyTilt.add(cabinMesh);

  // Painted roof panel shell sitting cleanly over the glass canopy
  const roofGeo = createExtrudedCarBody(
    [
      [-0.95, 1.21],
      [-0.02, 1.25],
      [0.08, 1.21],
      [-0.45, 1.31],
      [-0.98, 1.24],
    ],
    1.28,
    0.04,
  );
  const roofMesh = new THREE.Mesh(roofGeo, paintMaterial);
  roofMesh.castShadow = true;
  bodyTilt.add(roofMesh);

  // Flared front & rear fenders (subtle muscular widebody haunches)
  for (const side of [-1, 1]) {
    const fenderRear = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.34, 1.16),
      paintMaterial,
    );
    fenderRear.position.set(side * 0.94, 0.62, 1.26);
    fenderRear.castShadow = true;
    bodyTilt.add(fenderRear);

    const fenderFront = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.28, 1.05),
      paintMaterial,
    );
    fenderFront.position.set(side * 0.93, 0.56, -1.28);
    fenderFront.castShadow = true;
    bodyTilt.add(fenderFront);

    // Side carbon skirt
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.08, 1.85),
      carbonMat,
    );
    skirt.position.set(side * 0.96, 0.24, -0.02);
    bodyTilt.add(skirt);

    // Side air intake vent behind door
    const intake = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.22, 0.42),
      matteTrimMat,
    );
    intake.position.set(side * 0.99, 0.58, 0.55);
    bodyTilt.add(intake);

    // Aerodynamic wing mirror
    const mirrorStem = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.04, 0.07),
      carbonMat,
    );
    mirrorStem.position.set(side * 0.89, 0.88, -0.58);
    bodyTilt.add(mirrorStem);

    const mirrorCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.19, 0.09, 0.14),
      paintMaterial,
    );
    mirrorCap.position.set(side * 0.99, 0.9, -0.57);
    mirrorCap.rotation.y = side * -0.18;
    mirrorCap.castShadow = true;
    bodyTilt.add(mirrorCap);
  }

  // Hood vents / power dome accent
  const hoodInset = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.025, 0.82),
    carbonMat,
  );
  hoodInset.position.set(0, 0.785, -1.38);
  hoodInset.rotation.x = 0.14;
  bodyTilt.add(hoodInset);

  // Front aggressive splitter + grille opening
  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(2.04, 0.055, 0.34),
    carbonMat,
  );
  splitter.position.set(0, 0.24, -2.14);
  bodyTilt.add(splitter);

  const frontGrille = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 0.22, 0.1),
    matteTrimMat,
  );
  frontGrille.position.set(0, 0.4, -2.2);
  bodyTilt.add(frontGrille);

  // Rear carbon diffuser with vertical strakes
  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(1.68, 0.26, 0.16),
    carbonMat,
  );
  diffuser.position.set(0, 0.34, 2.18);
  bodyTilt.add(diffuser);

  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.24, 0.22),
      carbonMat,
    );
    fin.position.set(i * 0.22, 0.32, 2.2);
    bodyTilt.add(fin);
  }

  // Quad chrome exhaust tips + hidden boost flame cones
  const exhaustFlames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffaa33,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const ex of [-0.6, -0.44, 0.44, 0.6]) {
    const pipeGeo = new THREE.CylinderGeometry(0.055, 0.058, 0.22, 14);
    pipeGeo.rotateX(Math.PI / 2);
    const pipe = new THREE.Mesh(pipeGeo, chromeMat);
    pipe.position.set(ex, 0.34, 2.25);
    bodyTilt.add(pipe);

    const flameGeo = new THREE.ConeGeometry(0.045, 0.42, 8);
    flameGeo.rotateX(Math.PI / 2);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, 0.34, 2.52);
    bodyTilt.add(flame);
    exhaustFlames.push(flame);
  }

  // Full-width sculpted LED taillight housing (super iconic from chase cam!)
  const tailPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.86, 0.2, 0.1),
    matteTrimMat,
  );
  tailPanel.position.set(0, 0.72, 2.19);
  bodyTilt.add(tailPanel);

  // Full-width thin glowing LED light bar
  const lightBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.74, 0.045, 0.05),
    brakeLightMaterial,
  );
  lightBar.position.set(0, 0.73, 2.235);
  bodyTilt.add(lightBar);

  // Twin side LED brake clusters
  for (const side of [-1, 1]) {
    const tailCluster = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.11, 0.06),
      brakeLightMaterial,
    );
    tailCluster.position.set(side * 0.68, 0.72, 2.238);
    bodyTilt.add(tailCluster);

    // Front sharp LED headlights
    const headCluster = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.08, 0.1),
      headlightMat,
    );
    headCluster.position.set(side * 0.66, 0.6, -2.14);
    headCluster.rotation.y = side * 0.16;
    bodyTilt.add(headCluster);
  }

  // Rear license plate
  const plateMat = new THREE.MeshStandardMaterial({
    map: textures.plateTexture,
    roughness: 0.4,
    metalness: 0.2,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), plateMat);
  plate.position.set(0, 0.54, 2.248);
  bodyTilt.add(plate);

  // High-downforce rear GT wing spoiler
  const wingBlade = new THREE.Mesh(
    new THREE.BoxGeometry(1.92, 0.055, 0.28),
    carbonMat,
  );
  wingBlade.position.set(0, 1.07, 1.98);
  wingBlade.rotation.x = 0.12;
  wingBlade.castShadow = true;
  bodyTilt.add(wingBlade);

  for (const side of [-1, 1]) {
    // Wing pylons
    const pylon = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.22, 0.2),
      carbonMat,
    );
    pylon.position.set(side * 0.48, 0.96, 1.96);
    pylon.rotation.x = 0.15;
    pylon.castShadow = true;
    bodyTilt.add(pylon);

    // Wing endplates painted to match body accent
    const endplate = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.18, 0.36),
      paintMaterial,
    );
    endplate.position.set(side * 0.96, 1.08, 1.99);
    endplate.castShadow = true;
    bodyTilt.add(endplate);
  }

  // Four wheels with steering front pivots
  const wheelRadius = 0.35;
  const wheelWidth = 0.27;
  const wheelPositions: { x: number; z: number; front: boolean; left: boolean }[] = [
    { x: -0.92, z: -1.3, front: true, left: true },
    { x: 0.92, z: -1.3, front: true, left: false },
    { x: -0.94, z: 1.27, front: false, left: true },
    { x: 0.94, z: 1.27, front: false, left: false },
  ];

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];

  for (const wp of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, wheelRadius, wp.z);
    const wheel = createWheel(
      wheelRadius,
      wheelWidth,
      tireMat,
      rimMat,
      caliperMat,
      wp.left,
    );
    pivot.add(wheel);
    group.add(pivot);
    wheels.push(wheel);
    if (wp.front) frontPivots.push(pivot);
  }

  return {
    group,
    bodyTilt,
    wheels,
    frontPivots,
    paintMaterial,
    brakeLightMaterial,
    exhaustFlames,
    setColor: (hex: string) => {
      paintMaterial.color.set(hex);
    },
    setBrakeIntensity: (intensity: number) => {
      brakeLightMaterial.emissiveIntensity = 0.75 + intensity * 3.1;
    },
    setBoostFlame: (amount: number, time: number) => {
      const flicker = 0.72 + Math.sin(time * 48) * 0.28;
      flameMat.opacity = Math.max(0, Math.min(0.85, amount * flicker * 0.85));
      for (let i = 0; i < exhaustFlames.length; i++) {
        const s = 0.55 + amount * (0.9 + Math.sin(time * 62 + i * 2) * 0.25);
        exhaustFlames[i].scale.set(0.8, 0.8, s);
        exhaustFlames[i].visible = amount > 0.05;
      }
    },
    dispose: () => {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    },
  };
}

const TRAFFIC_COLORS = [
  0xdbe2ea, // Silver White
  0x264b7e, // Fleet Blue
  0x5f6873, // Slate Gray
  0x8b2328, // Burgundy
  0x2d5e43, // Forest Green
  0xc9933b, // Warm Gold
  0x23272e, // Charcoal
  0xc94a24, // Burnt Orange
  0xedeef0, // Pearl
  0x3b6fa8, // Cerulean
];

const TRAFFIC_SPECS: Record<
  TrafficVehicleKind,
  {
    width: number;
    length: number;
    lowerH: number;
    cabinH: number;
    cabinLen: number;
    cabinZ: number;
    wheelR: number;
  }
> = {
  sedan: {
    width: 1.88,
    length: 4.55,
    lowerH: 0.58,
    cabinH: 0.52,
    cabinLen: 2.35,
    cabinZ: 0.15,
    wheelR: 0.34,
  },
  coupe: {
    width: 1.92,
    length: 4.4,
    lowerH: 0.52,
    cabinH: 0.44,
    cabinLen: 2.1,
    cabinZ: 0.24,
    wheelR: 0.34,
  },
  suv: {
    width: 2.04,
    length: 4.85,
    lowerH: 0.72,
    cabinH: 0.68,
    cabinLen: 3.15,
    cabinZ: 0.32,
    wheelR: 0.4,
  },
  pickup: {
    width: 2.1,
    length: 5.35,
    lowerH: 0.76,
    cabinH: 0.66,
    cabinLen: 2.05,
    cabinZ: -0.58,
    wheelR: 0.42,
  },
  van: {
    width: 2.12,
    length: 5.45,
    lowerH: 0.88,
    cabinH: 1.05,
    cabinLen: 4.35,
    cabinZ: 0.28,
    wheelR: 0.38,
  },
};

export function createTrafficVehicle(
  kind: TrafficVehicleKind,
  textures: ProceduralTextureSet,
  colorHex?: number,
): TrafficVehicleHandle {
  const spec = TRAFFIC_SPECS[kind];
  const color =
    colorHex ?? TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];

  const group = new THREE.Group();

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: kind === 'van' && Math.random() < 0.5 ? 0xeaf0f5 : color,
    metalness: kind === 'van' ? 0.25 : 0.62,
    roughness: kind === 'van' ? 0.38 : 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.2,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e24,
    roughness: 0.82,
    metalness: 0.15,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e1a28,
    roughness: 0.1,
    metalness: 0.2,
    clearcoat: 0.9,
    envMapIntensity: 1.4,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x17191d,
    roughness: 0.9,
    metalness: 0.04,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xb8c2ce,
    roughness: 0.28,
    metalness: 0.85,
  });

  const brakeMaterial = new THREE.MeshStandardMaterial({
    color: 0x8f1018,
    emissive: new THREE.Color(0xff1e27),
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff8df,
    emissive: new THREE.Color(0xfff1c4),
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });

  const leftSignal = new THREE.MeshStandardMaterial({
    color: 0x7c4a08,
    emissive: new THREE.Color(0xffaa00),
    emissiveIntensity: 0,
    roughness: 0.25,
  });

  const rightSignal = new THREE.MeshStandardMaterial({
    color: 0x7c4a08,
    emissive: new THREE.Color(0xffaa00),
    emissiveIntensity: 0,
    roughness: 0.25,
  });

  // Contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width + 0.55, spec.length + 0.55),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // Lower body shell
  const lowerY = spec.wheelR * 0.72 + spec.lowerH * 0.5;
  const lowerMesh = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width, spec.lowerH, spec.length),
    paintMat,
  );
  lowerMesh.position.y = lowerY;
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  group.add(lowerMesh);

  // Front & rear bumpers
  for (const side of [-1, 1]) {
    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width + 0.04, 0.2, 0.16),
      trimMat,
    );
    bumper.position.set(0, spec.wheelR * 0.76, side * (spec.length * 0.5 + 0.02));
    group.add(bumper);
  }

  // Cabin upper greenhouse
  const cabinTopY = lowerY + spec.lowerH * 0.5;
  const cabinW = spec.width * (kind === 'van' ? 0.94 : 0.86);
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW, spec.cabinH, spec.cabinLen),
    kind === 'van' ? paintMat : glassMat,
  );
  cabin.position.set(0, cabinTopY + spec.cabinH * 0.48, spec.cabinZ);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  group.add(cabin);

  // Roof cap painted
  if (kind !== 'van') {
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(cabinW * 0.96, 0.08, spec.cabinLen * 0.78),
      paintMat,
    );
    roof.position.set(0, cabinTopY + spec.cabinH + 0.01, spec.cabinZ + 0.08);
    roof.castShadow = true;
    group.add(roof);
  } else {
    // Van windshield + side front windows
    const wind = new THREE.Mesh(
      new THREE.BoxGeometry(cabinW * 0.9, spec.cabinH * 0.52, 0.12),
      glassMat,
    );
    wind.position.set(0, cabinTopY + spec.cabinH * 0.56, spec.cabinZ - spec.cabinLen * 0.5 + 0.02);
    group.add(wind);

    const rearWin = new THREE.Mesh(
      new THREE.BoxGeometry(cabinW * 0.8, spec.cabinH * 0.42, 0.08),
      glassMat,
    );
    rearWin.position.set(0, cabinTopY + spec.cabinH * 0.62, spec.cabinZ + spec.cabinLen * 0.5 + 0.01);
    group.add(rearWin);
  }

  // Pickup truck cargo bed interior
  if (kind === 'pickup') {
    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.84, 0.16, 2.05),
      trimMat,
    );
    bed.position.set(0, cabinTopY + 0.02, 1.48);
    group.add(bed);
  }

  // Side mirrors
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.1, 0.12),
      trimMat,
    );
    mirror.position.set(
      side * (spec.width * 0.5 + 0.06),
      cabinTopY + 0.14,
      spec.cabinZ - spec.cabinLen * 0.34,
    );
    group.add(mirror);
  }

  // Taillights, turn signals & headlights
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.14, 0.06),
      brakeMaterial,
    );
    tail.position.set(
      side * (spec.width * 0.36),
      lowerY + 0.08,
      spec.length * 0.5 + 0.015,
    );
    group.add(tail);

    const sig = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.12, 0.065),
      side < 0 ? leftSignal : rightSignal,
    );
    sig.position.set(
      side * (spec.width * 0.45),
      lowerY + 0.08,
      spec.length * 0.5 + 0.018,
    );
    group.add(sig);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.12, 0.06),
      headMat,
    );
    head.position.set(
      side * (spec.width * 0.35),
      lowerY + 0.04,
      -spec.length * 0.5 - 0.015,
    );
    group.add(head);
  }

  // Wheels
  const wheels: THREE.Object3D[] = [];
  const wheelZFront = -spec.length * 0.31;
  const wheelZRear = spec.length * 0.31;
  const wheelX = spec.width * 0.5 - 0.06;

  const wCoords = [
    [-wheelX, wheelZFront],
    [wheelX, wheelZFront],
    [-wheelX, wheelZRear],
    [wheelX, wheelZRear],
  ];

  const simpleTireGeo = new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, 0.25, 16);
  simpleTireGeo.rotateZ(Math.PI / 2);
  const simpleRimGeo = new THREE.CylinderGeometry(spec.wheelR * 0.58, spec.wheelR * 0.58, 0.27, 12);
  simpleRimGeo.rotateZ(Math.PI / 2);

  for (const [wx, wz] of wCoords) {
    const wg = new THREE.Group();
    wg.position.set(wx, spec.wheelR, wz);
    const t = new THREE.Mesh(simpleTireGeo, tireMat);
    t.castShadow = true;
    wg.add(t);
    wg.add(new THREE.Mesh(simpleRimGeo, rimMat));
    group.add(wg);
    wheels.push(wg);
  }

  return {
    group,
    wheels,
    brakeMaterial,
    leftSignal,
    rightSignal,
    halfWidth: spec.width * 0.5,
    halfLength: spec.length * 0.5,
    kind,
  };
}
