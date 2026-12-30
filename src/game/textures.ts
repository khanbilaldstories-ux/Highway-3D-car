import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  mountainMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  cloudPuff: THREE.CanvasTexture;
  sparkParticle: THREE.CanvasTexture;
  smokeParticle: THREE.CanvasTexture;
  skyTexture: THREE.CanvasTexture;
  signTexture: THREE.CanvasTexture;
  plateTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function buildAsphaltTextures(anisotropy: number) {
  const W = 1024;
  const H = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = W;
  colorCanvas.height = H;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = W;
  bumpCanvas.height = H;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = W;
  roughCanvas.height = H;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base road proportions match highway: total paved width = 14.8 + 2 * 1.9 = 18.6m
  const totalWidth = 18.6;
  const shoulderRatio = 1.9 / totalWidth; // ~0.10215
  const leftEdge = Math.round(W * shoulderRatio);
  const rightEdge = W - leftEdge;
  const roadPx = rightEdge - leftEdge;

  // Shoulder asphalt (slightly warmer/lighter aged asphalt)
  cCtx.fillStyle = '#474b52';
  cCtx.fillRect(0, 0, W, H);
  // Main driving surface
  cCtx.fillStyle = '#2d3138';
  cCtx.fillRect(leftEdge, 0, roadPx, H);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, W, H);

  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, W, H);

  // Fine mineral aggregate noise for crisp realism
  const rng = seededRandom(4219);
  for (let i = 0; i < 65000; i++) {
    const x = Math.floor(rng() * W);
    const y = Math.floor(rng() * H);
    const size = rng() < 0.8 ? 1 : 2;
    const isShoulder = x < leftEdge || x > rightEdge;
    const base = isShoulder ? 70 : 45;
    const v = Math.max(18, Math.min(125, base + (rng() - 0.5) * 42));
    cCtx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    cCtx.fillRect(x, y, size, size);

    const bv = Math.floor(110 + (rng() - 0.5) * 70);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, size, size);
  }

  // Subtle longitudinal tire wear tracks in each of the 4 lanes
  for (let lane = 0; lane < 4; lane++) {
    const laneCenter = leftEdge + ((lane + 0.5) / 4) * roadPx;
    const wheelOffsets = [-roadPx * 0.055, roadPx * 0.055];
    for (const off of wheelOffsets) {
      const grad = cCtx.createLinearGradient(
        laneCenter + off - 24,
        0,
        laneCenter + off + 24,
        0,
      );
      grad.addColorStop(0, 'rgba(18, 20, 24, 0)');
      grad.addColorStop(0.5, 'rgba(18, 20, 24, 0.34)');
      grad.addColorStop(1, 'rgba(18, 20, 24, 0)');
      cCtx.fillStyle = grad;
      cCtx.fillRect(laneCenter + off - 24, 0, 48, H);

      // Tire tracks are slightly smoother (glossy glint in sunlight)
      const rGrad = rCtx.createLinearGradient(
        laneCenter + off - 22,
        0,
        laneCenter + off + 22,
        0,
      );
      rGrad.addColorStop(0, 'rgba(165, 165, 165, 0)');
      rGrad.addColorStop(0.5, 'rgba(135, 135, 135, 0.7)');
      rGrad.addColorStop(1, 'rgba(165, 165, 165, 0)');
      rCtx.fillStyle = rGrad;
      rCtx.fillRect(laneCenter + off - 22, 0, 44, H);
    }
  }

  // Subtle tar seams
  cCtx.fillStyle = 'rgba(20, 22, 26, 0.38)';
  cCtx.fillRect(leftEdge + roadPx * 0.5 - 2, 0, 4, H);
  for (const lane of [1, 3]) {
    cCtx.fillRect(leftEdge + (roadPx * lane) / 4 - 1, 0, 2, H);
  }

  // Rumble strips along outer shoulders
  const stripW = 14;
  for (let y = 0; y < H; y += 32) {
    const isRed = (y / 32) % 2 === 0;
    cCtx.fillStyle = isRed ? '#bf2f2f' : '#e6e8ec';
    cCtx.fillRect(leftEdge - stripW - 8, y, stripW, 32);
    cCtx.fillRect(rightEdge + 8, y, stripW, 32);

    bCtx.fillStyle = '#d8d8d8';
    bCtx.fillRect(leftEdge - stripW - 8, y, stripW, 18);
    bCtx.fillRect(rightEdge + 8, y, stripW, 18);
  }

  // Solid crisp white outer lane lines
  cCtx.fillStyle = '#f2f4f7';
  const solidW = 11;
  cCtx.fillRect(leftEdge + 2, 0, solidW, H);
  cCtx.fillRect(rightEdge - solidW - 2, 0, solidW, H);

  // Subtle amber double centerline feel? No, realistic 4-lane one-way highway: crisp dashed white lane lines
  // Make middle divider slightly bolder for instant spatial clarity
  for (let lane = 1; lane < 4; lane++) {
    const lx = leftEdge + (lane / 4) * roadPx;
    const isCenter = lane === 2;
    const dashW = isCenter ? 10 : 8;
    const dashCount = 4;
    const segH = H / dashCount;
    const dashH = segH * 0.44;
    cCtx.fillStyle = isCenter ? '#f6d258' : '#eef2f6';
    for (let d = 0; d < dashCount; d++) {
      const y = d * segH + segH * 0.14;
      cCtx.fillRect(lx - dashW / 2, y, dashW, dashH);
      // Slight roughness drop for reflective road paint
      rCtx.fillStyle = '#888888';
      rCtx.fillRect(lx - dashW / 2, y, dashW, dashH);
    }
  }

  // Slight dusty grass bleed on outermost edges
  const leftDust = cCtx.createLinearGradient(0, 0, 26, 0);
  leftDust.addColorStop(0, 'rgba(84, 98, 56, 0.72)');
  leftDust.addColorStop(1, 'rgba(84, 98, 56, 0)');
  cCtx.fillStyle = leftDust;
  cCtx.fillRect(0, 0, 26, H);

  const rightDust = cCtx.createLinearGradient(W, 0, W - 26, 0);
  rightDust.addColorStop(0, 'rgba(84, 98, 56, 0.72)');
  rightDust.addColorStop(1, 'rgba(84, 98, 56, 0)');
  cCtx.fillStyle = rightDust;
  cCtx.fillRect(W - 26, 0, 26, H);

  // One tile covers 28m longitudinally
  return {
    asphaltMap: configureTexture(colorCanvas, anisotropy, true, 1, 1),
    asphaltBump: configureTexture(bumpCanvas, anisotropy, false, 1, 1),
    asphaltRoughness: configureTexture(roughCanvas, anisotropy, false, 1, 1),
  };
}

function buildGrassTextures(anisotropy: number) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#4c7c32';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  const rng = seededRandom(8871);
  // Broad organic patches of sunlit and shaded grass
  for (let i = 0; i < 180; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 56;
    const warm = rng() > 0.45;
    const grad = cCtx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(
      0,
      warm ? 'rgba(104, 148, 52, 0.34)' : 'rgba(54, 94, 34, 0.36)',
    );
    grad.addColorStop(1, 'rgba(76, 124, 50, 0)');
    cCtx.fillStyle = grad;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Fine blades / texture speckles
  for (let i = 0; i < 22000; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    const h = 2 + Math.floor(rng() * 4);
    const g = Math.floor(108 + (rng() - 0.45) * 65);
    const r = Math.floor(g * 0.62 + (rng() - 0.5) * 18);
    const b = Math.floor(g * 0.32 + (rng() - 0.5) * 12);
    cCtx.fillStyle = `rgb(${r},${g},${b})`;
    cCtx.fillRect(x, y, 1, h);

    const bv = Math.floor(95 + rng() * 85);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 1, 2);
  }

  // Subtle wildflower specks
  for (let i = 0; i < 70; i++) {
    const x = rng() * size;
    const y = rng() * size;
    cCtx.fillStyle = rng() > 0.5 ? '#f5ea98' : '#f2f5eb';
    cCtx.fillRect(x, y, 2, 2);
  }

  return {
    grassMap: configureTexture(colorCanvas, anisotropy, true, 16, 4),
    grassBump: configureTexture(bumpCanvas, anisotropy, false, 16, 4),
  };
}

function buildMountainTexture(anisotropy: number) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#eff4fa'); // snow peak
  grad.addColorStop(0.24, '#cad5e2');
  grad.addColorStop(0.38, '#7b8796'); // alpine rock
  grad.addColorStop(0.66, '#5c6b66'); // pine line transition
  grad.addColorStop(1.0, '#3c5b3e'); // lower forest base
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const rng = seededRandom(3104);
  // Striated rock strata & snow chutes
  for (let i = 0; i < 1600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 4 + rng() * 20;
    const h = 8 + rng() * 44;
    if (y < size * 0.42) {
      ctx.fillStyle =
        rng() > 0.45 ? 'rgba(245,248,252,0.16)' : 'rgba(90,104,122,0.18)';
    } else {
      ctx.fillStyle =
        rng() > 0.5 ? 'rgba(42,64,46,0.18)' : 'rgba(110,120,125,0.14)';
    }
    ctx.fillRect(x, y, w, h);
  }

  return configureTexture(canvas, anisotropy, true, 2, 1, true);
}

function buildContactShadow(anisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 512);
  ctx.save();
  ctx.translate(128, 256);
  ctx.scale(1, 2.0);
  const grad = ctx.createRadialGradient(0, 0, 28, 0, 0, 118);
  grad.addColorStop(0, 'rgba(6, 8, 12, 0.85)');
  grad.addColorStop(0.55, 'rgba(6, 8, 12, 0.56)');
  grad.addColorStop(0.82, 'rgba(6, 8, 12, 0.16)');
  grad.addColorStop(1, 'rgba(6, 8, 12, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return configureTexture(canvas, anisotropy, true, 1, 1, false);
}

function buildCloudPuff(anisotropy: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const rng = seededRandom(9001);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {
    const cx = size * 0.5 + (rng() - 0.5) * 90;
    const cy = size * 0.52 + (rng() - 0.5) * 52;
    const r = 38 + rng() * 48;
    const grad = ctx.createRadialGradient(cx, cy - r * 0.2, 6, cx, cy, r);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.55, 'rgba(238, 245, 255, 0.48)');
    grad.addColorStop(1, 'rgba(218, 232, 252, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, anisotropy, true, 1, 1, false);
}

function buildParticleTexture(
  anisotropy: number,
  inner: string,
  outer: string,
) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return configureTexture(canvas, anisotropy, true, 1, 1, false);
}

function buildSkyEquirectTexture(anisotropy: number) {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, '#1458b0'); // deep crisp zenith azure
  grad.addColorStop(0.22, '#2d7cd6');
  grad.addColorStop(0.4, '#6fb1f0');
  grad.addColorStop(0.495, '#cae5fb'); // bright airy horizon haze
  grad.addColorStop(0.53, '#d7eaf8');
  grad.addColorStop(0.62, '#62855c'); // ground bounce
  grad.addColorStop(1.0, '#365031');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Wispy high-altitude cirrus bands
  const rng = seededRandom(5512);
  for (let i = 0; i < 42; i++) {
    const x = rng() * W;
    const y = H * (0.14 + rng() * 0.28);
    const rx = 50 + rng() * 140;
    const ry = 4 + rng() * 13;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const cg = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    cg.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sun glow on the right-ahead horizon sky
  const sunX = W * 0.72;
  const sunY = H * 0.36;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  sunGrad.addColorStop(0.0, 'rgba(255, 252, 232, 1.0)');
  sunGrad.addColorStop(0.12, 'rgba(255, 240, 195, 0.75)');
  sunGrad.addColorStop(0.45, 'rgba(255, 228, 175, 0.18)');
  sunGrad.addColorStop(1.0, 'rgba(255, 228, 175, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, W, H);

  const tex = configureTexture(canvas, anisotropy, true, 1, 1, false);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

function buildHighwaySignTexture(anisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c5c3e';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f3f6f8';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('PACIFIC HWY 101', 36, 72);

  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('ALL LANES OPEN', 36, 120);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('↑', 462, 102);

  return configureTexture(canvas, anisotropy, true, 1, 1, false);
}

function buildPlateTexture(anisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 28, 64);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RHR · 3D', 140, 34);

  return configureTexture(canvas, anisotropy, true, 1, 1, false);
}

export function createProceduralTextures(
  maxAnisotropy: number,
): ProceduralTextureSet {
  const anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  const { asphaltMap, asphaltBump, asphaltRoughness } =
    buildAsphaltTextures(anisotropy);
  const { grassMap, grassBump } = buildGrassTextures(anisotropy);
  const mountainMap = buildMountainTexture(anisotropy);
  const contactShadow = buildContactShadow(anisotropy);
  const cloudPuff = buildCloudPuff(anisotropy);
  const sparkParticle = buildParticleTexture(
    anisotropy,
    'rgba(255,245,190,1)',
    'rgba(255,110,15,0)',
  );
  const smokeParticle = buildParticleTexture(
    anisotropy,
    'rgba(235,238,242,0.75)',
    'rgba(200,206,214,0)',
  );
  const skyTexture = buildSkyEquirectTexture(anisotropy);
  const signTexture = buildHighwaySignTexture(anisotropy);
  const plateTexture = buildPlateTexture(anisotropy);

  return {
    asphaltMap,
    asphaltBump,
    asphaltRoughness,
    grassMap,
    grassBump,
    mountainMap,
    contactShadow,
    cloudPuff,
    sparkParticle,
    smokeParticle,
    skyTexture,
    signTexture,
    plateTexture,
    dispose: () => {
      asphaltMap.dispose();
      asphaltBump.dispose();
      asphaltRoughness.dispose();
      grassMap.dispose();
      grassBump.dispose();
      mountainMap.dispose();
      contactShadow.dispose();
      cloudPuff.dispose();
      sparkParticle.dispose();
      smokeParticle.dispose();
      skyTexture.dispose();
      signTexture.dispose();
      plateTexture.dispose();
    },
  };
}
