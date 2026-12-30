import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HighwayAudioEngine } from './audio';
import { createHighwayEnvironment, HighwayEnvironmentHandle } from './environment';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  ControlState,
  GamePhase,
  HIGHWAY_CONSTANTS,
  HudSnapshot,
} from './types';
import {
  createPlayerSportsCar,
  createTrafficVehicle,
  PlayerCarHandle,
  TrafficVehicleHandle,
  TrafficVehicleKind,
} from './vehicles';

const BEST_SCORE_KEY = 'rhr3d_best_score';
const BEST_DIST_KEY = 'rhr3d_best_dist';

interface TrafficCarEntity {
  handle: TrafficVehicleHandle;
  lane: number;
  targetLane: number;
  x: number;
  z: number;
  speed: number; // world forward speed (m/s)
  desiredSpeed: number;
  braking: boolean;
  changingLane: boolean;
  signalPhase: number;
  nearMissAwarded: boolean;
  active: boolean;
}

interface BurstParticle {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  sizeStart: number;
  sizeEnd: number;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class HighwayGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onContextLost?: (lost: boolean) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private environment: HighwayEnvironmentHandle;
  private player: PlayerCarHandle;
  private audio = new HighwayAudioEngine();

  private trafficPool: TrafficCarEntity[] = [];
  private particles: BurstParticle[] = [];
  private sparkMat: THREE.SpriteMaterial;
  private smokeMat: THREE.SpriteMaterial;

  private phase: GamePhase = 'menu';
  private controls: ControlState = {
    brake: false,
    accelerate: false,
    left: false,
    right: false,
    dragSteer: 0,
  };

  private playerX = 0;
  private playerVx = 0;
  private playerSpeed: number = HIGHWAY_CONSTANTS.NORMAL_SPEED_MIN;
  private distanceMeters = 0;
  private score = 0;
  private topSpeedKmh = 0;
  private nearMissCount = 0;
  private nearMissBanner: { id: number; bonus: number } | null = null;
  private nearMissTimer = 0;
  private nearMissSeq = 0;

  private bestScore = 0;
  private bestDistanceMeters = 0;
  private isNewBest = false;

  private elapsedTime = 0;
  private lastFrameTime = 0;
  private hudEmitAccum = 0;
  private spawnTimer = 0;
  private shakeIntensity = 0;
  private crashFreezeTimer = 0;
  private contextLost = false;

  private frameId = 0;
  private disposed = false;

  private resizeObserver: ResizeObserver;
  private handleResizeBound: () => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    initialCarColor = '#c81e28',
    onContextLost?: (lost: boolean) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onContextLost = onContextLost;
    this.loadRecords();

    this.isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.25, 900);

    // Procedural studio environment map for crisp automotive clearcoat & metal reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Generate all procedural PBR textures
    this.textures = createProceduralTextures(
      this.renderer.capabilities.getMaxAnisotropy(),
    );

    // Clear sunlit blue sky background & horizon-matched fog
    this.scene.background = this.textures.skyTexture;
    this.scene.fog = new THREE.Fog(0xc4dff5, 95, 420);

    // Balanced daylight 3-point lighting rig
    const hemi = new THREE.HemisphereLight(0x90c8f8, 0x4b7438, 0.92);
    hemi.position.set(0, 80, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4d9, 2.35);
    sun.position.set(42, 68, -28);
    sun.castShadow = !this.isSoftwareGl;
    if (sun.castShadow) {
      sun.shadow.mapSize.width = 2048;
      sun.shadow.mapSize.height = 2048;
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 210;
      sun.shadow.camera.left = -38;
      sun.shadow.camera.right = 38;
      sun.shadow.camera.top = 48;
      sun.shadow.camera.bottom = -38;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.03;
    }
    this.scene.add(sun);

    // Subtle cool sky fill/rim light from behind-left to carve car curves
    const rim = new THREE.DirectionalLight(0xb6dcff, 0.65);
    rim.position.set(-28, 18, 36);
    this.scene.add(rim);

    // Build endless highway world
    this.environment = createHighwayEnvironment(this.textures);
    this.scene.add(this.environment.group);

    // Build player sports car
    this.player = createPlayerSportsCar(this.textures, initialCarColor);
    this.player.group.position.set(0, 0, 0);
    this.scene.add(this.player.group);

    // Build reusable traffic vehicle pool
    this.initTrafficPool();

    // Crash burst particles
    this.sparkMat = new THREE.SpriteMaterial({
      map: this.textures.sparkParticle,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.smokeMat = new THREE.SpriteMaterial({
      map: this.textures.smokeParticle,
      transparent: true,
      depthWrite: false,
    });

    // Seed ambient scenic traffic in the far distance during menu
    this.seedInitialMenuTraffic();

    // Pre-warm shaders on GPU devices
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event bindings
    this.handleResizeBound = () => this.resize();
    this.resizeObserver = new ResizeObserver(this.handleResizeBound);
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResizeBound);

    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.onContextLost?.(true);
    };
    this.handleContextRestoredBound = () => {
      this.contextLost = false;
      this.onContextLost?.(false);
    };
    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.handleContextLostBound,
    );
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound,
    );

    this.emitHud();
    this.lastFrameTime = performance.now();
    this.tick();
  }

  private loadRecords(): void {
    try {
      const s = Number(localStorage.getItem(BEST_SCORE_KEY) || 0);
      const d = Number(localStorage.getItem(BEST_DIST_KEY) || 0);
      if (Number.isFinite(s) && s > 0) this.bestScore = Math.floor(s);
      if (Number.isFinite(d) && d > 0) this.bestDistanceMeters = Math.floor(d);
    } catch {
      // ignore storage errors
    }
  }

  private saveRecords(): void {
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(Math.floor(this.bestScore)));
      localStorage.setItem(
        BEST_DIST_KEY,
        String(Math.floor(this.bestDistanceMeters)),
      );
    } catch {
      // ignore storage errors
    }
  }

  private initTrafficPool(): void {
    const roster: TrafficVehicleKind[] = [
      'sedan',
      'suv',
      'coupe',
      'pickup',
      'van',
      'sedan',
      'suv',
      'coupe',
      'sedan',
      'pickup',
      'van',
      'suv',
      'sedan',
      'coupe',
    ];
    for (const kind of roster) {
      const handle = createTrafficVehicle(kind, this.textures);
      handle.group.visible = false;
      this.scene.add(handle.group);
      this.trafficPool.push({
        handle,
        lane: 0,
        targetLane: 0,
        x: 0,
        z: -500,
        speed: 20,
        desiredSpeed: 20,
        braking: false,
        changingLane: false,
        signalPhase: 0,
        nearMissAwarded: false,
        active: false,
      });
    }
  }

  private seedInitialMenuTraffic(): void {
    for (const c of this.trafficPool) {
      c.active = false;
      c.handle.group.visible = false;
    }
    // Place 4 tasteful scenic traffic cars well ahead so the highway feels alive on the menu
    const spots = [
      { lane: 0, z: -65 },
      { lane: 2, z: -98 },
      { lane: 3, z: -135 },
      { lane: 1, z: -175 },
    ];
    spots.forEach((sp, idx) => {
      const car = this.trafficPool[idx];
      if (!car) return;
      car.active = true;
      car.lane = sp.lane;
      car.targetLane = sp.lane;
      car.x = HIGHWAY_CONSTANTS.LANE_CENTERS[sp.lane];
      car.z = sp.z;
      car.speed = this.getLaneSpeed(sp.lane, car.handle.kind);
      car.desiredSpeed = car.speed;
      car.handle.group.position.set(car.x, 0, car.z);
      car.handle.group.visible = true;
    });
  }

  private getLaneSpeed(lane: number, kind: TrafficVehicleKind): number {
    // Left lanes faster, right lanes slower
    const baseByLane = [29, 25, 21.5, 18.5];
    let speed = baseByLane[lane] ?? 22;
    if (kind === 'van') speed -= 3.0;
    else if (kind === 'pickup') speed -= 1.8;
    else if (kind === 'coupe') speed += 2.6;
    return speed + (Math.random() - 0.5) * 3.0;
  }

  public setCarColor(hex: string): void {
    this.player.setColor(hex);
  }

  public setControl(patch: Partial<ControlState>): void {
    Object.assign(this.controls, patch);
  }

  public setMuted(muted: boolean): void {
    this.audio.unlock();
    this.audio.setMuted(muted);
    this.emitHud();
  }

  public startGame(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.resetWorld();
    this.phase = 'playing';
    this.emitHud();
  }

  public restartGame(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.resetWorld();
    this.phase = 'playing';
    this.emitHud();
  }

  public returnToMenu(): void {
    this.audio.playUiClick();
    this.resetWorld();
    this.phase = 'menu';
    this.seedInitialMenuTraffic();
    this.audio.updateDriving(false, 0, 0, false, false, false);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.updateDriving(false, 0, 0, false, false, false);
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastFrameTime = performance.now();
      this.emitHud();
    }
  }

  private resetWorld(): void {
    this.playerX = 0;
    this.playerVx = 0;
    this.playerSpeed = HIGHWAY_CONSTANTS.NORMAL_SPEED_MIN;
    this.distanceMeters = 0;
    this.score = 0;
    this.topSpeedKmh = 0;
    this.nearMissCount = 0;
    this.nearMissBanner = null;
    this.nearMissTimer = 0;
    this.isNewBest = false;
    this.shakeIntensity = 0;
    this.crashFreezeTimer = 0;
    this.spawnTimer = 0.65;

    this.controls.brake = false;
    this.controls.accelerate = false;
    this.controls.left = false;
    this.controls.right = false;
    this.controls.dragSteer = 0;

    this.player.group.position.set(0, 0, 0);
    this.player.group.rotation.set(0, 0, 0);
    this.player.bodyTilt.rotation.set(0, 0, 0);
    this.player.setBrakeIntensity(0);
    this.player.setBoostFlame(0, 0);

    // Clear traffic & pre-spawn safe distant starter cars
    for (const c of this.trafficPool) {
      c.active = false;
      c.braking = false;
      c.changingLane = false;
      c.nearMissAwarded = false;
      c.handle.group.visible = false;
      c.handle.group.rotation.set(0, 0, 0);
      c.handle.leftSignal.emissiveIntensity = 0;
      c.handle.rightSignal.emissiveIntensity = 0;
    }

    // Clear particles
    for (const p of this.particles) {
      this.scene.remove(p.sprite);
    }
    this.particles = [];

    // Seed starter vehicles far ahead with plenty of reaction room
    const starterLanes = [0, 3, 2];
    const starterZ = [-105, -145, -195];
    starterLanes.forEach((lane, i) => {
      this.spawnTrafficCarAt(lane, starterZ[i]);
    });
  }

  private spawnTrafficCarAt(lane: number, z: number): boolean {
    const candidate = this.trafficPool.find((c) => !c.active);
    if (!candidate) return false;

    // Ensure safe longitudinal spacing inside this lane
    for (const other of this.trafficPool) {
      if (!other.active) continue;
      if ((other.lane === lane || other.targetLane === lane) && Math.abs(other.z - z) < 30) {
        return false;
      }
    }

    // Ensure we NEVER block all 4 lanes within the same longitudinal band (always 1+ lane open!)
    const occupiedLanes = new Set<number>([lane]);
    for (const other of this.trafficPool) {
      if (!other.active) continue;
      if (Math.abs(other.z - z) < 28) {
        occupiedLanes.add(other.lane);
        occupiedLanes.add(other.targetLane);
      }
    }
    if (occupiedLanes.size >= HIGHWAY_CONSTANTS.LANE_COUNT) {
      return false;
    }

    candidate.active = true;
    candidate.lane = lane;
    candidate.targetLane = lane;
    candidate.x = HIGHWAY_CONSTANTS.LANE_CENTERS[lane];
    candidate.z = z;
    candidate.desiredSpeed = this.getLaneSpeed(lane, candidate.handle.kind);
    candidate.speed = candidate.desiredSpeed;
    candidate.braking = false;
    candidate.changingLane = false;
    candidate.signalPhase = 0;
    candidate.nearMissAwarded = false;
    candidate.handle.leftSignal.emissiveIntensity = 0;
    candidate.handle.rightSignal.emissiveIntensity = 0;
    candidate.handle.brakeMaterial.emissiveIntensity = 0.65;
    candidate.handle.group.rotation.set(0, 0, 0);
    candidate.handle.group.position.set(candidate.x, 0, candidate.z);
    candidate.handle.group.visible = true;
    return true;
  }

  private spawnCrashBurst(x: number, y: number, z: number): void {
    // Sparks
    for (let i = 0; i < 24; i++) {
      const sp = new THREE.Sprite(this.sparkMat.clone());
      sp.position.set(x + (Math.random() - 0.5) * 0.8, y + Math.random() * 0.5, z);
      this.scene.add(sp);
      this.particles.push({
        sprite: sp,
        vx: (Math.random() - 0.5) * 14,
        vy: 3.5 + Math.random() * 8,
        vz: (Math.random() - 0.5) * 12,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
        sizeStart: 0.45 + Math.random() * 0.45,
        sizeEnd: 0.05,
      });
    }
    // Smoke puffs
    for (let i = 0; i < 10; i++) {
      const sp = new THREE.Sprite(this.smokeMat.clone());
      sp.position.set(x + (Math.random() - 0.5) * 1.4, y + 0.4, z + (Math.random() - 0.5) * 1.4);
      this.scene.add(sp);
      this.particles.push({
        sprite: sp,
        vx: (Math.random() - 0.5) * 3.5,
        vy: 2.2 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 3.5,
        life: 0,
        maxLife: 1.0 + Math.random() * 0.8,
        sizeStart: 1.1,
        sizeEnd: 4.0,
      });
    }
  }

  private updateParticles(delta: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += delta;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      p.vy -= 9.5 * delta;
      p.sprite.position.x += p.vx * delta;
      p.sprite.position.y = Math.max(0.1, p.sprite.position.y + p.vy * delta);
      p.sprite.position.z += p.vz * delta;
      const sz = THREE.MathUtils.lerp(p.sizeStart, p.sizeEnd, t);
      p.sprite.scale.set(sz, sz, 1);
      p.sprite.material.opacity = 1 - t;
    }
  }

  private computeGearAndRpm(speedKmh: number): { gear: number; rpmRatio: number } {
    const thresholds = [0, 52, 92, 134, 178, 220, 290];
    let gear = 1;
    for (let i = 1; i < thresholds.length - 1; i++) {
      if (speedKmh >= thresholds[i]) gear = i + 1;
    }
    const low = thresholds[gear - 1];
    const high = thresholds[gear];
    const raw = THREE.MathUtils.clamp((speedKmh - low) / (high - low), 0, 1);
    const rpmRatio = gear === 1 ? raw : 0.36 + raw * 0.64;
    return { gear, rpmRatio };
  }

  private updateMenu(delta: number): void {
    // Showcase scenic cruise on start screen
    const cruiseSpeed = 16;
    this.environment.update(delta, cruiseSpeed, this.elapsedTime);

    // Gently move scenic distant traffic
    for (const c of this.trafficPool) {
      if (!c.active) continue;
      c.z += (cruiseSpeed - c.speed * 0.45) * delta;
      if (c.z > 32) {
        c.z -= 260;
      }
      c.handle.group.position.set(c.x, 0, c.z);
      for (const w of c.handle.wheels) w.rotation.x -= delta * 14;
    }

    // Subtle gleaming showcase glide on player sports car
    this.player.group.position.set(0, 0, 0);
    this.player.bodyTilt.rotation.set(0, 0, 0);
    for (const w of this.player.wheels) {
      w.rotation.x -= (cruiseSpeed / 0.35) * delta;
    }
    this.player.setBrakeIntensity(0.25);
    this.player.setBoostFlame(0, this.elapsedTime);

    // Dramatic sweeping 3/4 rear-side showcase camera showing car + highway + mountains + sky
    const sweep = Math.sin(this.elapsedTime * 0.28) * 1.45;
    const targetCamX = 3.2 + sweep;
    const targetCamY = 2.15 + Math.sin(this.elapsedTime * 0.22) * 0.22;
    const targetCamZ = 6.9;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 3.0, delta);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 3.0, delta);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 3.0, delta);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 50, 3.0, delta);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(0, 1.05, -2.5);
  }

  private updatePlaying(delta: number): void {
    // 1. Progressive normal cruising speed (ramps gently as distance increases)
    const distFactor = Math.min(1, this.distanceMeters / 3500);
    const normalCruise = THREE.MathUtils.lerp(
      HIGHWAY_CONSTANTS.NORMAL_SPEED_MIN,
      HIGHWAY_CONSTANTS.NORMAL_SPEED_MAX,
      distFactor,
    );

    const accelerating = this.controls.accelerate && !this.controls.brake;
    const braking = this.controls.brake;

    // 2. Smooth speed physics matching exact BRAKE / ACCELERATOR / release specification
    let targetSpeed = normalCruise;
    let rate = 1.9; // gentle return to normal speed on release
    if (braking) {
      targetSpeed = HIGHWAY_CONSTANTS.BRAKE_MIN_SPEED;
      rate = 3.2;
    } else if (accelerating) {
      targetSpeed = HIGHWAY_CONSTANTS.BOOST_MAX_SPEED;
      rate = 1.85;
    }

    this.playerSpeed = THREE.MathUtils.damp(
      this.playerSpeed,
      targetSpeed,
      rate,
      delta,
    );
    const speedKmh = this.playerSpeed * HIGHWAY_CONSTANTS.MS_TO_KMH;
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

    // 3. Smooth steering physics (keyboard + steering buttons + touch drag)
    const buttonSteer = (this.controls.right ? 1 : 0) - (this.controls.left ? 1 : 0);
    const rawSteer = THREE.MathUtils.clamp(buttonSteer + this.controls.dragSteer, -1, 1);

    const maxLateralSpeed = 9.4 + (this.playerSpeed / HIGHWAY_CONSTANTS.BOOST_MAX_SPEED) * 3.8;
    const targetVx = rawSteer * maxLateralSpeed;
    this.playerVx = THREE.MathUtils.damp(this.playerVx, targetVx, 9.5, delta);
    this.playerX += this.playerVx * delta;

    // Keep player firmly on the road inside guardrails
    const maxX = HIGHWAY_CONSTANTS.PLAYER_MAX_X;
    let hitWall = false;
    if (this.playerX < -maxX) {
      this.playerX = -maxX;
      this.playerVx = Math.max(0, this.playerVx * -0.2);
      hitWall = true;
    } else if (this.playerX > maxX) {
      this.playerX = maxX;
      this.playerVx = Math.min(0, this.playerVx * -0.2);
      hitWall = true;
    }

    const onRumble = Math.abs(this.playerX) > HIGHWAY_CONSTANTS.ROAD_WIDTH * 0.5 - 0.55;

    // 4. Advance distance & score
    const distDelta = this.playerSpeed * delta;
    this.distanceMeters += distDelta;
    const speedBonusMult = 1 + Math.max(0, (speedKmh - 120) / 140);
    this.score += distDelta * 0.65 * speedBonusMult;

    // 5. Update scrolling environment
    this.environment.update(delta, this.playerSpeed, this.elapsedTime);

    // 6. Animate player car body roll, pitch, yaw, steering wheels, lights, exhaust
    const steerNorm = THREE.MathUtils.clamp(this.playerVx / 11, -1, 1);
    const pitchTarget = braking ? 0.036 : accelerating ? -0.026 : 0;
    const rumbleBounce = onRumble
      ? Math.sin(this.elapsedTime * 55) * 0.022
      : Math.sin(this.elapsedTime * 11) * 0.005;

    this.player.group.position.set(this.playerX, rumbleBounce, 0);
    this.player.group.rotation.y = THREE.MathUtils.damp(
      this.player.group.rotation.y,
      -steerNorm * 0.14,
      10,
      delta,
    );
    this.player.bodyTilt.rotation.z = THREE.MathUtils.damp(
      this.player.bodyTilt.rotation.z,
      steerNorm * 0.055,
      10,
      delta,
    );
    this.player.bodyTilt.rotation.x = THREE.MathUtils.damp(
      this.player.bodyTilt.rotation.x,
      pitchTarget,
      8,
      delta,
    );

    const wheelAngle = -steerNorm * 0.28;
    for (const pivot of this.player.frontPivots) {
      pivot.rotation.y = THREE.MathUtils.damp(pivot.rotation.y, wheelAngle, 12, delta);
    }
    const wheelSpin = (this.playerSpeed / 0.35) * delta;
    for (const w of this.player.wheels) {
      w.rotation.x -= wheelSpin;
    }

    this.player.setBrakeIntensity(braking ? 1.0 : 0.0);
    const flameAmt = accelerating
      ? Math.min(1, (this.playerSpeed - 38) / 28)
      : 0;
    this.player.setBoostFlame(Math.max(0, flameAmt), this.elapsedTime);

    // 7. Traffic spawning (scales gently with distance)
    this.spawnTimer -= delta;
    const spawnInterval = THREE.MathUtils.lerp(1.28, 0.68, distFactor);
    if (this.spawnTimer <= 0) {
      this.spawnTimer = spawnInterval * (0.75 + Math.random() * 0.5);
      const laneOrder = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
      const spawnZ = -255 - Math.random() * 45;
      let spawned = 0;
      const maxWave = distFactor > 0.35 && Math.random() < 0.38 ? 2 : 1;
      for (const l of laneOrder) {
        if (this.spawnTrafficCarAt(l, spawnZ + spawned * -12)) {
          spawned++;
          if (spawned >= maxWave) break;
        }
      }
    }

    // 8. Traffic AI update & collision detection
    const playerHalfW = 0.88; // slight forgiving margin
    const playerHalfL = 2.02;

    for (const car of this.trafficPool) {
      if (!car.active) continue;

      // Check slower car ahead in the same lane (realistic AI following & braking)
      let blockedAhead: TrafficCarEntity | null = null;
      let closestGap = Infinity;
      for (const other of this.trafficPool) {
        if (!other.active || other === car) continue;
        if (other.targetLane !== car.targetLane && other.lane !== car.targetLane) {
          continue;
        }
        const aheadDist = car.z - other.z; // positive if other is ahead (-Z)
        if (aheadDist > 0 && aheadDist < closestGap) {
          closestGap = aheadDist;
          blockedAhead = other;
        }
      }

      if (blockedAhead && closestGap < 22) {
        // Attempt smooth lane change if adjacent lane is safe and car is far enough from player
        if (
          !car.changingLane &&
          car.z < -42 &&
          car.speed > blockedAhead.speed + 2.5
        ) {
          const candidates = [car.lane - 1, car.lane + 1].filter(
            (l) => l >= 0 && l < HIGHWAY_CONSTANTS.LANE_COUNT,
          );
          for (const nextLane of candidates) {
            let clear = true;
            for (const other of this.trafficPool) {
              if (!other.active || other === car) continue;
              if (other.lane === nextLane || other.targetLane === nextLane) {
                if (Math.abs(other.z - car.z) < 26) {
                  clear = false;
                  break;
                }
              }
            }
            if (clear) {
              car.targetLane = nextLane;
              car.changingLane = true;
              car.signalPhase = 0;
              break;
            }
          }
        }

        const safeSpeed = Math.max(12, blockedAhead.speed - 0.6);
        car.speed = THREE.MathUtils.damp(car.speed, safeSpeed, 4.2, delta);
        car.braking = car.speed < car.desiredSpeed - 1.5;
      } else {
        car.speed = THREE.MathUtils.damp(car.speed, car.desiredSpeed, 1.5, delta);
        car.braking = false;
      }

      // Smooth lane transition with amber blinker
      const targetX = HIGHWAY_CONSTANTS.LANE_CENTERS[car.targetLane];
      const dx = targetX - car.x;
      if (Math.abs(dx) > 0.05) {
        const moveStep = Math.sign(dx) * Math.min(Math.abs(dx), 2.8 * delta);
        car.x += moveStep;
        car.handle.group.rotation.y = THREE.MathUtils.damp(
          car.handle.group.rotation.y,
          -Math.sign(dx) * 0.09,
          8,
          delta,
        );
        car.signalPhase += delta * 10;
        const blinkOn = Math.sin(car.signalPhase) > 0 ? 2.4 : 0;
        car.handle.leftSignal.emissiveIntensity = dx < 0 ? blinkOn : 0;
        car.handle.rightSignal.emissiveIntensity = dx > 0 ? blinkOn : 0;
      } else {
        car.x = targetX;
        car.lane = car.targetLane;
        car.changingLane = false;
        car.handle.leftSignal.emissiveIntensity = 0;
        car.handle.rightSignal.emissiveIntensity = 0;
        car.handle.group.rotation.y = THREE.MathUtils.damp(
          car.handle.group.rotation.y,
          0,
          10,
          delta,
        );
      }

      car.handle.brakeMaterial.emissiveIntensity = car.braking ? 2.8 : 0.6;

      // Relative longitudinal motion
      const relSpeed = this.playerSpeed - car.speed;
      car.z += relSpeed * delta;
      car.handle.group.position.set(car.x, 0, car.z);

      for (const w of car.handle.wheels) {
        w.rotation.x -= (car.speed / 0.36) * delta;
      }

      // Recycle vehicles passed behind camera
      if (car.z > 28) {
        car.active = false;
        car.handle.group.visible = false;
        continue;
      }

      // Collision check (AABB with forgiving inner tolerance)
      const overlapX = Math.abs(this.playerX - car.x) < playerHalfW + car.handle.halfWidth * 0.88;
      const overlapZ = Math.abs(car.z) < playerHalfL + car.handle.halfLength * 0.9;

      if (overlapX && overlapZ) {
        this.triggerCollision(car);
        return;
      }

      // Near-miss bonus detection when overtaking tightly
      if (
        !car.nearMissAwarded &&
        car.z > 1.2 &&
        car.z < 7.0 &&
        Math.abs(this.playerX - car.x) < playerHalfW + car.handle.halfWidth + 1.05
      ) {
        car.nearMissAwarded = true;
        this.nearMissCount += 1;
        const bonus = 100;
        this.score += bonus;
        this.nearMissSeq += 1;
        this.nearMissBanner = { id: this.nearMissSeq, bonus };
        this.nearMissTimer = 1.15;
        this.audio.playNearMiss();
      }
    }

    if (this.nearMissTimer > 0) {
      this.nearMissTimer -= delta;
      if (this.nearMissTimer <= 0) {
        this.nearMissBanner = null;
      }
    }

    // 9. Dynamic chase camera choreography
    const speedNorm = THREE.MathUtils.clamp(
      (this.playerSpeed - HIGHWAY_CONSTANTS.BRAKE_MIN_SPEED) /
        (HIGHWAY_CONSTANTS.BOOST_MAX_SPEED - HIGHWAY_CONSTANTS.BRAKE_MIN_SPEED),
      0,
      1,
    );
    const camXTarget = this.playerX * 0.72 + steerNorm * -0.4;
    const camYTarget = 3.15 + (braking ? -0.18 : 0) + (accelerating ? -0.12 : 0);
    const camZTarget = 7.4 + speedNorm * 1.15 + (accelerating ? 0.55 : 0) - (braking ? 0.4 : 0);
    const fovTarget = 56 + speedNorm * 16 + (accelerating ? 5 : 0) - (braking ? 3 : 0);

    if (hitWall) {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.09);
    }
    this.shakeIntensity = Math.max(0, this.shakeIntensity - delta * 0.45);
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * this.shakeIntensity;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, camXTarget, 8, delta) + sx;
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, camYTarget, 8, delta) + sy;
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, camZTarget, 6, delta);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, fovTarget, 5.5, delta);
    this.camera.rotation.z = THREE.MathUtils.damp(this.camera.rotation.z, -steerNorm * 0.025, 7, delta);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.playerX * 0.55, 1.05, -24);

    // 10. Audio synthesis update
    const { rpmRatio } = this.computeGearAndRpm(speedKmh);
    this.audio.updateDriving(true, rpmRatio, speedNorm, accelerating, braking, onRumble);
  }

  private triggerCollision(hitCar: TrafficCarEntity): void {
    this.phase = 'gameover';
    this.crashFreezeTimer = 0.05;
    this.shakeIntensity = 0.65;
    this.playerSpeed = 0;

    // Dramatic crash angle
    const impactSide = this.playerX >= hitCar.x ? 1 : -1;
    this.player.bodyTilt.rotation.z = -impactSide * 0.14;
    this.player.bodyTilt.rotation.x = 0.09;
    this.player.group.rotation.y = impactSide * 0.22;
    this.player.setBrakeIntensity(1.0);
    this.player.setBoostFlame(0, this.elapsedTime);

    this.spawnCrashBurst(
      (this.playerX + hitCar.x) * 0.5,
      0.7,
      hitCar.z * 0.5 - 0.8,
    );

    this.audio.updateDriving(false, 0, 0, false, false, false);
    this.audio.playCollision();

    const finalScore = Math.floor(this.score);
    const finalDist = Math.floor(this.distanceMeters);
    this.isNewBest = false;
    if (finalScore > this.bestScore) {
      this.bestScore = finalScore;
      this.isNewBest = true;
    }
    if (finalDist > this.bestDistanceMeters) {
      this.bestDistanceMeters = finalDist;
    }
    this.saveRecords();
    this.emitHud();
  }

  private updateGameOver(delta: number): void {
    this.updateParticles(delta);
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - delta * 1.4);
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.x = this.playerX * 0.72 + sx;
      this.camera.position.y = 3.2 + sy;
    }
    this.camera.lookAt(this.playerX * 0.6, 0.95, -6);
  }

  private emitHud(): void {
    const speedKmh = Math.round(this.playerSpeed * HIGHWAY_CONSTANTS.MS_TO_KMH);
    const { gear, rpmRatio } = this.computeGearAndRpm(speedKmh);
    this.onHudUpdate({
      phase: this.phase,
      score: Math.floor(this.score),
      distanceMeters: Math.floor(this.distanceMeters),
      speedKmh: this.phase === 'gameover' ? 0 : speedKmh,
      gear: this.phase === 'gameover' ? 1 : gear,
      rpmRatio: this.phase === 'gameover' ? 0 : rpmRatio,
      bestScore: this.bestScore,
      bestDistanceMeters: this.bestDistanceMeters,
      isNewBest: this.isNewBest,
      nearMissCount: this.nearMissCount,
      nearMissBanner: this.nearMissBanner,
      topSpeedKmh: Math.round(this.topSpeedKmh),
      muted: this.audio.isMuted(),
      isBraking: this.controls.brake,
      isAccelerating: this.controls.accelerate,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDelta = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const delta = Math.min(0.05, Math.max(0.001, rawDelta));

    if (!this.contextLost) {
      if (this.phase === 'menu') {
        this.elapsedTime += delta;
        this.updateMenu(delta);
      } else if (this.phase === 'playing') {
        this.elapsedTime += delta;
        this.updatePlaying(delta);
        this.hudEmitAccum += delta;
        if (this.hudEmitAccum >= 0.06) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
      } else if (this.phase === 'gameover') {
        this.crashFreezeTimer = Math.max(0, this.crashFreezeTimer - delta);
        this.updateGameOver(delta);
      }

      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private resize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleResizeBound);
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.handleContextLostBound,
    );
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound,
    );

    this.audio.dispose();
    this.player.dispose();
    this.environment.dispose();
    this.textures.dispose();
    this.sparkMat.dispose();
    this.smokeMat.dispose();

    for (const p of this.particles) {
      this.scene.remove(p.sprite);
      p.sprite.material.dispose();
    }
    for (const c of this.trafficPool) {
      c.handle.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
