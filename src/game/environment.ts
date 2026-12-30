import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { HIGHWAY_CONSTANTS } from './types';

export interface HighwayEnvironmentHandle {
  group: THREE.Group;
  update: (delta: number, scrollSpeed: number, time: number) => void;
  dispose: () => void;
}

const CHUNK_LENGTH = 28;
const CHUNK_COUNT = 16; // covers ~448m seamlessly into horizon fog
const FRONT_SPAWN_Z = -CHUNK_LENGTH * (CHUNK_COUNT - 2.5);
const TOTAL_SPAN = CHUNK_LENGTH * CHUNK_COUNT;

interface TreeInstanceData {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  color: THREE.Color;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createHighwayEnvironment(
  textures: ProceduralTextureSet,
): HighwayEnvironmentHandle {
  const group = new THREE.Group();
  const rng = seededRandom(202612);

  // Materials
  const roadWidthTotal = HIGHWAY_CONSTANTS.ROAD_WIDTH + HIGHWAY_CONSTANTS.SHOULDER_WIDTH * 2; // 18.6m
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.045,
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.88,
    metalness: 0.04,
  });

  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.grassMap,
    bumpMap: textures.grassBump,
    bumpScale: 0.14,
    roughness: 0.96,
    metalness: 0.0,
  });

  const railMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbd4,
    roughness: 0.36,
    metalness: 0.82,
    envMapIntensity: 1.25,
  });

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x626c76,
    roughness: 0.55,
    metalness: 0.65,
  });

  const reflectorMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: new THREE.Color(0xffb703),
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5c422c,
    roughness: 0.92,
    metalness: 0.0,
  });

  const foliageBroadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.0,
  });

  const foliagePineMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
  });

  // 1. Scrolling highway road strips & guardrails
  const roadGeo = new THREE.PlaneGeometry(roadWidthTotal, CHUNK_LENGTH + 0.06);
  roadGeo.rotateX(-Math.PI / 2);

  const railBeamGeo = new THREE.BoxGeometry(0.18, 0.34, CHUNK_LENGTH + 0.04);
  const railPostGeo = new THREE.BoxGeometry(0.14, 0.95, 0.14);
  const reflectorGeo = new THREE.BoxGeometry(0.06, 0.12, 0.18);

  const roadChunks: THREE.Mesh[] = [];
  const railChunks: THREE.Group[] = [];

  for (let i = 0; i < CHUNK_COUNT; i++) {
    const z = (i - (CHUNK_COUNT - 2.5)) * CHUNK_LENGTH;

    const road = new THREE.Mesh(roadGeo, roadMat);
    road.position.set(0, 0, z);
    road.receiveShadow = true;
    group.add(road);
    roadChunks.push(road);

    const railGroup = new THREE.Group();
    railGroup.position.set(0, 0, z);
    for (const side of [-1, 1]) {
      const rx = side * (HIGHWAY_CONSTANTS.GUARDRAIL_X + 0.18);
      const beam = new THREE.Mesh(railBeamGeo, railMat);
      beam.position.set(rx, 0.68, 0);
      beam.castShadow = true;
      beam.receiveShadow = true;
      railGroup.add(beam);

      for (let p = -10.5; p <= 10.5; p += 7) {
        const post = new THREE.Mesh(railPostGeo, postMat);
        post.position.set(rx + side * 0.1, 0.46, p);
        post.castShadow = true;
        railGroup.add(post);

        const ref = new THREE.Mesh(reflectorGeo, reflectorMat);
        ref.position.set(rx - side * 0.1, 0.72, p);
        railGroup.add(ref);
      }
    }
    group.add(railGroup);
    railChunks.push(railGroup);
  }

  // 2. Vast grass terrain on both sides extending far to the hills & horizon
  const grassGeo = new THREE.PlaneGeometry(360, TOTAL_SPAN + 80);
  grassGeo.rotateX(-Math.PI / 2);
  const grassPlaneLeft = new THREE.Mesh(grassGeo, grassMat);
  grassPlaneLeft.position.set(-180 - roadWidthTotal / 2 + 0.2, -0.06, -150);
  grassPlaneLeft.receiveShadow = true;
  group.add(grassPlaneLeft);

  const grassPlaneRight = new THREE.Mesh(grassGeo, grassMat);
  grassPlaneRight.position.set(180 + roadWidthTotal / 2 - 0.2, -0.06, -150);
  grassPlaneRight.receiveShadow = true;
  group.add(grassPlaneRight);

  // Rolling roadside hills (scroll gently along Z with chunks)
  const hillGeo = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x4f7f35,
    roughness: 0.96,
    metalness: 0.0,
  });
  const hills: THREE.Mesh[] = [];
  for (let i = 0; i < 20; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const hill = new THREE.Mesh(hillGeo, hillMat);
    const sx = 34 + rng() * 38;
    const sy = 5 + rng() * 11;
    const sz = 44 + rng() * 50;
    hill.scale.set(sx, sy, sz);
    hill.position.set(
      side * (56 + rng() * 52),
      -0.6,
      FRONT_SPAWN_Z + (i / 20) * TOTAL_SPAN,
    );
    hill.receiveShadow = true;
    group.add(hill);
    hills.push(hill);
  }

  // 3. Instanced lush trees lining BOTH sides of the highway (broadleaf + conifer pine)
  const broadleafCount = 150;
  const pineCount = 150;

  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 3.2, 7);
  trunkGeo.translate(0, 1.6, 0);

  const broadCanopy1Geo = new THREE.DodecahedronGeometry(2.1, 1);
  broadCanopy1Geo.scale(1.05, 0.88, 1.0);
  broadCanopy1Geo.translate(0, 4.4, 0);

  const broadCanopy2Geo = new THREE.DodecahedronGeometry(1.5, 1);
  broadCanopy2Geo.translate(0.95, 3.9, 0.45);

  const pineTier1Geo = new THREE.ConeGeometry(2.2, 3.8, 8);
  pineTier1Geo.translate(0, 3.5, 0);
  const pineTier2Geo = new THREE.ConeGeometry(1.65, 3.4, 8);
  pineTier2Geo.translate(0, 5.4, 0);
  const pineTier3Geo = new THREE.ConeGeometry(1.05, 2.7, 8);
  pineTier3Geo.translate(0, 7.2, 0);

  const broadTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, broadleafCount);
  const broadLeafA = new THREE.InstancedMesh(
    broadCanopy1Geo,
    foliageBroadMat,
    broadleafCount,
  );
  const broadLeafB = new THREE.InstancedMesh(
    broadCanopy2Geo,
    foliageBroadMat,
    broadleafCount,
  );
  broadTrunks.castShadow = true;
  broadLeafA.castShadow = true;
  broadLeafA.receiveShadow = true;
  broadTrunks.frustumCulled = false;
  broadLeafA.frustumCulled = false;
  broadLeafB.frustumCulled = false;

  const pineTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pineCount);
  const pineTierA = new THREE.InstancedMesh(pineTier1Geo, foliagePineMat, pineCount);
  const pineTierB = new THREE.InstancedMesh(pineTier2Geo, foliagePineMat, pineCount);
  const pineTierC = new THREE.InstancedMesh(pineTier3Geo, foliagePineMat, pineCount);
  pineTrunks.castShadow = true;
  pineTierA.castShadow = true;
  pineTierA.receiveShadow = true;
  pineTrunks.frustumCulled = false;
  pineTierA.frustumCulled = false;
  pineTierB.frustumCulled = false;
  pineTierC.frustumCulled = false;

  const broadPalette = [0x3b7a2a, 0x488c32, 0x2f6b24, 0x5c9436, 0x357229];
  const pinePalette = [0x1f5228, 0x266130, 0x1a4522, 0x2d6934];

  const broadData: TreeInstanceData[] = [];
  const pineData: TreeInstanceData[] = [];

  for (let i = 0; i < broadleafCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const isNearRow = i < broadleafCount * 0.45;
    const dist = isNearRow ? 13.5 + rng() * 14 : 28 + rng() * 68;
    const data: TreeInstanceData = {
      x: side * dist,
      y: -0.05,
      z: FRONT_SPAWN_Z + rng() * TOTAL_SPAN,
      scale: (isNearRow ? 0.85 : 1.0) + rng() * 0.65,
      rotY: rng() * Math.PI * 2,
      color: new THREE.Color(
        broadPalette[Math.floor(rng() * broadPalette.length)],
      ),
    };
    broadData.push(data);
    broadLeafA.setColorAt(i, data.color);
    broadLeafB.setColorAt(i, data.color.clone().offsetHSL(0.015, 0.02, 0.05));
  }
  broadLeafA.instanceColor!.needsUpdate = true;
  broadLeafB.instanceColor!.needsUpdate = true;

  for (let i = 0; i < pineCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const isNearRow = i < pineCount * 0.42;
    const dist = isNearRow ? 15 + rng() * 16 : 30 + rng() * 78;
    const data: TreeInstanceData = {
      x: side * dist,
      y: -0.05,
      z: FRONT_SPAWN_Z + rng() * TOTAL_SPAN,
      scale: (isNearRow ? 0.82 : 1.05) + rng() * 0.72,
      rotY: rng() * Math.PI * 2,
      color: new THREE.Color(
        pinePalette[Math.floor(rng() * pinePalette.length)],
      ),
    };
    pineData.push(data);
    pineTierA.setColorAt(i, data.color);
    pineTierB.setColorAt(i, data.color.clone().offsetHSL(0.008, 0.02, 0.04));
    pineTierC.setColorAt(i, data.color.clone().offsetHSL(0.01, 0.01, 0.08));
  }
  pineTierA.instanceColor!.needsUpdate = true;
  pineTierB.instanceColor!.needsUpdate = true;
  pineTierC.instanceColor!.needsUpdate = true;

  group.add(
    broadTrunks,
    broadLeafA,
    broadLeafB,
    pineTrunks,
    pineTierA,
    pineTierB,
    pineTierC,
  );

  const _dummy = new THREE.Object3D();
  const syncTrees = () => {
    for (let i = 0; i < broadleafCount; i++) {
      const d = broadData[i];
      _dummy.position.set(d.x, d.y, d.z);
      _dummy.rotation.set(0, d.rotY, 0);
      _dummy.scale.setScalar(d.scale);
      _dummy.updateMatrix();
      broadTrunks.setMatrixAt(i, _dummy.matrix);
      broadLeafA.setMatrixAt(i, _dummy.matrix);
      broadLeafB.setMatrixAt(i, _dummy.matrix);
    }
    broadTrunks.instanceMatrix.needsUpdate = true;
    broadLeafA.instanceMatrix.needsUpdate = true;
    broadLeafB.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < pineCount; i++) {
      const d = pineData[i];
      _dummy.position.set(d.x, d.y, d.z);
      _dummy.rotation.set(0, d.rotY, 0);
      _dummy.scale.setScalar(d.scale);
      _dummy.updateMatrix();
      pineTrunks.setMatrixAt(i, _dummy.matrix);
      pineTierA.setMatrixAt(i, _dummy.matrix);
      pineTierB.setMatrixAt(i, _dummy.matrix);
      pineTierC.setMatrixAt(i, _dummy.matrix);
    }
    pineTrunks.instanceMatrix.needsUpdate = true;
    pineTierA.instanceMatrix.needsUpdate = true;
    pineTierB.instanceMatrix.needsUpdate = true;
    pineTierC.instanceMatrix.needsUpdate = true;
  };
  syncTrees();

  // 4. Overhead highway steel gantry signs (scrolling periodically for strong speed cues)
  const gantries: THREE.Group[] = [];
  const signMat = new THREE.MeshStandardMaterial({
    map: textures.signTexture,
    roughness: 0.45,
    metalness: 0.2,
  });
  for (let i = 0; i < 3; i++) {
    const gantry = new THREE.Group();
    const poleGeo = new THREE.CylinderGeometry(0.2, 0.24, 8.2, 10);
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(poleGeo, postMat);
      pole.position.set(side * 10.6, 4.1, 0);
      pole.castShadow = true;
      gantry.add(pole);
    }
    const truss = new THREE.Mesh(
      new THREE.BoxGeometry(22.2, 0.48, 0.42),
      railMat,
    );
    truss.position.set(0, 7.6, 0);
    gantry.add(truss);

    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.35, 0.16), postMat);
    signBoard.position.set(0, 7.75, 0.28);
    gantry.add(signBoard);

    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(7.9, 2.15), signMat);
    signFace.position.set(0, 7.75, 0.37);
    gantry.add(signFace);

    gantry.position.z = -95 - i * 165;
    group.add(gantry);
    gantries.push(gantry);
  }

  // 5. Realistic distant alpine mountain range framing the horizon
  const mountainGroup = new THREE.Group();
  const mountainMat = new THREE.MeshStandardMaterial({
    map: textures.mountainMap,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
  });

  // Back/horizon panoramic peaks + side valley flanks
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const angle = -Math.PI * 0.98 + t * Math.PI * 0.96; // arc ahead from left -> center -> right
    const dist = 290 + rng() * 95;
    const height = 58 + rng() * 88;
    const radius = 56 + rng() * 52;
    const cone = new THREE.ConeGeometry(radius, height, 6 + Math.floor(rng() * 3));
    const mesh = new THREE.Mesh(cone, mountainMat);
    mesh.position.set(
      Math.cos(angle) * dist * 1.18,
      height * 0.42 - 6,
      Math.sin(angle) * dist - 40,
    );
    mesh.rotation.y = rng() * Math.PI;
    mountainGroup.add(mesh);
  }
  // Extra far flanking ridges alongside the highway corridor
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const height = 40 + rng() * 55;
      const radius = 48 + rng() * 38;
      const cone = new THREE.ConeGeometry(radius, height, 7);
      const mesh = new THREE.Mesh(cone, mountainMat);
      mesh.position.set(
        side * (165 + rng() * 110),
        height * 0.36 - 6,
        -280 + i * 75 + (rng() - 0.5) * 30,
      );
      mesh.rotation.y = rng() * Math.PI;
      mountainGroup.add(mesh);
    }
  }
  group.add(mountainGroup);

  // 6. Soft volumetric-looking drifting clouds in the clear blue sky
  const cloudSprites: { sprite: THREE.Sprite; baseX: number; speed: number }[] = [];
  const cloudMat = new THREE.SpriteMaterial({
    map: textures.cloudPuff,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    fog: false,
  });
  for (let i = 0; i < 20; i++) {
    const sp = new THREE.Sprite(cloudMat);
    const scaleX = 52 + rng() * 68;
    const scaleY = 20 + rng() * 24;
    sp.scale.set(scaleX, scaleY, 1);
    const baseX = -310 + rng() * 620;
    sp.position.set(
      baseX,
      58 + rng() * 62,
      -260 - rng() * 180,
    );
    group.add(sp);
    cloudSprites.push({
      sprite: sp,
      baseX,
      speed: 1.8 + rng() * 3.2,
    });
  }

  let grassOffset = 0;

  return {
    group,
    update: (delta: number, scrollSpeed: number, time: number) => {
      const dz = scrollSpeed * delta;

      // Scroll road and guardrail chunks seamlessly
      for (let i = 0; i < CHUNK_COUNT; i++) {
        roadChunks[i].position.z += dz;
        railChunks[i].position.z += dz;
        if (roadChunks[i].position.z > 65) {
          roadChunks[i].position.z -= TOTAL_SPAN;
          railChunks[i].position.z -= TOTAL_SPAN;
        }
      }

      // Scroll grass texture smoothly in sync with speed
      grassOffset = (grassOffset + (dz / (TOTAL_SPAN + 80)) * 4) % 1;
      textures.grassMap.offset.y = grassOffset;
      textures.grassBump.offset.y = grassOffset;

      // Scroll roadside hills
      for (let i = 0; i < hills.length; i++) {
        hills[i].position.z += dz;
        if (hills[i].position.z > 90) {
          hills[i].position.z -= TOTAL_SPAN;
        }
      }

      // Scroll instanced trees
      for (let i = 0; i < broadleafCount; i++) {
        broadData[i].z += dz;
        if (broadData[i].z > 55) {
          broadData[i].z -= TOTAL_SPAN;
        }
      }
      for (let i = 0; i < pineCount; i++) {
        pineData[i].z += dz;
        if (pineData[i].z > 55) {
          pineData[i].z -= TOTAL_SPAN;
        }
      }
      syncTrees();

      // Scroll overhead highway gantries
      for (let i = 0; i < gantries.length; i++) {
        gantries[i].position.z += dz;
        if (gantries[i].position.z > 42) {
          gantries[i].position.z -= 495;
        }
      }

      // Slowly drift sky clouds horizontally
      for (let i = 0; i < cloudSprites.length; i++) {
        const c = cloudSprites[i];
        c.sprite.position.x = ((c.baseX + time * c.speed + 360) % 720) - 360;
      }
    },
    dispose: () => {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      cloudMat.dispose();
    },
  };
}
