import * as THREE from 'three';
import { CrossingData, MarkowaData } from '../types';
import { TerrainSystem } from './terrain';

interface VillagerAgent {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  path: [number, number][];
  segIndex: number;
  segT: number;
  dir: 1 | -1;
  speed: number;
  sideOffset: number;
  phase: number;
  x: number;
  z: number;
}

interface CarAgent {
  root: THREE.Group;
  wheels: THREE.Mesh[];
  brakeMat: THREE.MeshStandardMaterial;
  path: [number, number][];
  segIndex: number;
  segT: number;
  dir: 1 | -1;
  cruiseSpeed: number;
  currentSpeed: number;
  laneOffset: number;
}

interface CyclistAgent {
  root: THREE.Group;
  frontWheel: THREE.Mesh;
  rearWheel: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  path: [number, number][];
  segIndex: number;
  segT: number;
  dir: 1 | -1;
  speed: number;
  sideOffset: number;
  phase: number;
}

interface BirdAgent {
  root: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  cx: number;
  cz: number;
  radius: number;
  height: number;
  speed: number;
  phase: number;
}

export class LivingWorldSystem {
  public readonly group = new THREE.Group();
  private readonly terrain: TerrainSystem;
  private readonly crossings: CrossingData[];
  private readonly villagers: VillagerAgent[] = [];
  private readonly cars: CarAgent[] = [];
  private readonly cyclists: CyclistAgent[] = [];
  private readonly birds: BirdAgent[] = [];
  private headlightMat: THREE.MeshStandardMaterial;
  private nightGlow = 0;

  constructor(data: MarkowaData, terrain: TerrainSystem) {
    this.terrain = terrain;
    this.crossings = data.crossings || [];

    this.headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff7d6,
      emissive: 0xffe49e,
      emissiveIntensity: 0.4,
    });

    this.spawnVillagers(data);
    this.spawnCars(data);
    this.spawnCyclists(data);
    this.spawnBirds(data);
  }

  private spawnVillagers(data: MarkowaData): void {
    const candidateRoads = data.roads.filter(
      (r) =>
        (r.k === 'local' || r.k === 'main') &&
        r.p.length >= 2 &&
        Math.hypot(r.p[0][0], r.p[0][1]) < 950
    );
    if (candidateRoads.length === 0) return;

    const coatColors = [0x3b6378, 0x8b4437, 0x4b6344, 0x6e5a47, 0x4a4e69, 0x9c6644];
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0c19a, roughness: 0.7 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.85 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b271c, roughness: 0.85 });

    const count = Math.min(20, candidateRoads.length);
    for (let i = 0; i < count; i++) {
      const road = candidateRoads[(i * 7) % candidateRoads.length];
      const coatMat = new THREE.MeshStandardMaterial({
        color: coatColors[i % coatColors.length],
        roughness: 0.78,
      });

      const root = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.54, 10), coatMat);
      torso.position.y = 1.04;
      torso.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), skinMat);
      head.position.y = 1.45;
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.125, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
        hairMat
      );
      hair.position.y = 1.47;

      // CapsuleGeometry(0.065, 0.55) has total height 0.68 -> half-height 0.34; y=0.36 puts feet cleanly at local y=0.02
      const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.55, 4, 8), pantsMat);
      leftLeg.position.set(-0.1, 0.36, 0);
      leftLeg.castShadow = true;
      const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.55, 4, 8), pantsMat);
      rightLeg.position.set(0.1, 0.36, 0);
      rightLeg.castShadow = true;

      const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.38, 4, 8), coatMat);
      leftArm.position.set(-0.24, 1.02, 0);
      const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.38, 4, 8), coatMat);
      rightArm.position.set(0.24, 1.02, 0);

      root.add(torso, head, hair, leftLeg, rightLeg, leftArm, rightArm);
      this.group.add(root);

      this.villagers.push({
        root,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        path: road.p,
        segIndex: 0,
        segT: (i * 0.37) % 1,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.35 + (i % 4) * 0.18,
        sideOffset: (i % 2 === 0 ? 1 : -1) * (road.w * 0.45),
        phase: i * 1.3,
        x: road.p[0][0],
        z: road.p[0][1],
      });
    }
  }

  private spawnCars(data: MarkowaData): void {
    const mainRoads = data.roads
      .filter((r) => r.k === 'main' && r.p.length >= 3)
      .sort((a, b) => b.p.length - a.p.length);
    if (mainRoads.length === 0) return;

    const carColors = [0xcbd5e1, 0x1e3a5f, 0x7f1d1d, 0x264635, 0xf8fafc, 0x334155, 0x713f12];
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.15,
      metalness: 0.65,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });

    const count = Math.min(8, mainRoads.length);
    for (let i = 0; i < count; i++) {
      const road = mainRoads[i];
      const bodyMat = new THREE.MeshStandardMaterial({
        color: carColors[i % carColors.length],
        roughness: 0.35,
        metalness: 0.45,
      });
      const brakeMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0xef4444,
        emissiveIntensity: 0.4,
      });

      const root = new THREE.Group();
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.62, 4.1), bodyMat);
      chassis.position.y = 0.58;
      chassis.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.56, 2.1), bodyMat);
      cabin.position.set(0, 1.12, -0.15);
      cabin.castShadow = true;
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.46, 2.16), glassMat);
      windshield.position.set(0, 1.11, -0.15);
      root.add(chassis, cabin, windshield);

      // Headlights (+Z front) & brake/taillights (-Z rear)
      for (const lx of [-0.62, 0.62]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), this.headlightMat);
        hl.position.set(lx, 0.62, 2.06);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.08), brakeMat);
        tl.position.set(lx, 0.64, -2.06);
        root.add(hl, tl);
      }

      const wheels: THREE.Mesh[] = [];
      const wheelGeom = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
      wheelGeom.rotateZ(Math.PI / 2);
      for (const wx of [-0.84, 0.84]) {
        for (const wz of [-1.25, 1.25]) {
          const w = new THREE.Mesh(wheelGeom, tireMat);
          w.position.set(wx, 0.32, wz);
          w.castShadow = true;
          wheels.push(w);
          root.add(w);
        }
      }

      this.group.add(root);
      const cruise = 9.5 + (i % 3) * 2.1;
      this.cars.push({
        root,
        wheels,
        brakeMat,
        path: road.p,
        segIndex: Math.floor((i * road.p.length) / count) % (road.p.length - 1),
        segT: 0.2,
        dir: i % 2 === 0 ? 1 : -1,
        cruiseSpeed: cruise,
        currentSpeed: cruise,
        laneOffset: 1.65,
      });
    }
  }

  private spawnCyclists(data: MarkowaData): void {
    const roads = data.roads
      .filter(
        (r) =>
          (r.k === 'main' || r.k === 'local') &&
          r.p.length >= 3 &&
          Math.hypot(r.p[0][0], r.p[0][1]) < 1200
      )
      .sort((a, b) => b.p.length - a.p.length);
    if (roads.length === 0) return;

    const frameColors = [0xdc2626, 0x2563eb, 0x16a34a, 0xd97706, 0x475569];
    const jacketColors = [0xeab308, 0x38bdf8, 0xf97316, 0x22c55e, 0xe11d48];
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0c19a, roughness: 0.7 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });

    const wheelGeom = new THREE.TorusGeometry(0.32, 0.045, 6, 14);
    wheelGeom.rotateY(Math.PI / 2);

    const count = Math.min(8, roads.length);
    for (let i = 0; i < count; i++) {
      const road = roads[i % roads.length];
      const frameMat = new THREE.MeshStandardMaterial({
        color: frameColors[i % frameColors.length],
        roughness: 0.4,
        metalness: 0.55,
      });
      const jacketMat = new THREE.MeshStandardMaterial({
        color: jacketColors[i % jacketColors.length],
        roughness: 0.7,
      });

      const root = new THREE.Group();
      // Torus outer radius = 0.32 + 0.045 = 0.365 -> y=0.365 seats tires flush at local y=0.00
      const rearWheel = new THREE.Mesh(wheelGeom, tireMat);
      rearWheel.position.set(0, 0.365, -0.52);
      rearWheel.castShadow = true;
      const frontWheel = new THREE.Mesh(wheelGeom, tireMat);
      frontWheel.position.set(0, 0.365, 0.52);
      frontWheel.castShadow = true;

      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.0), frameMat);
      bar.position.set(0, 0.72, 0);
      const seatPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.06), frameMat);
      seatPost.position.set(0, 0.62, -0.25);
      const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.05), frameMat);
      handlebar.position.set(0, 0.96, 0.44);
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.64, 0.06), frameMat);
      fork.position.set(0, 0.64, 0.46);

      // Rider leaning forward slightly (+Z forward)
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.22), jacketMat);
      torso.position.set(0, 1.24, -0.05);
      torso.rotation.x = 0.35;
      torso.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 7), skinMat);
      head.position.set(0, 1.56, 0.08);
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.125, 8, 7, 0, Math.PI * 2, 0, Math.PI * 0.55),
        frameMat
      );
      helmet.position.set(0, 1.59, 0.08);

      const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.42, 3, 6), pantsMat);
      leftLeg.position.set(-0.11, 0.66, -0.14);
      const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.42, 3, 6), pantsMat);
      rightLeg.position.set(0.11, 0.66, -0.14);

      root.add(rearWheel, frontWheel, bar, seatPost, handlebar, fork, torso, head, helmet, leftLeg, rightLeg);
      this.group.add(root);

      this.cyclists.push({
        root,
        frontWheel,
        rearWheel,
        leftLeg,
        rightLeg,
        path: road.p,
        segIndex: Math.floor((i * road.p.length) / count) % (road.p.length - 1),
        segT: 0.45,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 4.8 + (i % 3) * 0.85,
        sideOffset: road.w * 0.42,
        phase: i * 1.9,
      });
    }
  }

  private spawnBirds(data: MarkowaData): void {
    const birdMat = new THREE.MeshBasicMaterial({
      color: 0x22262b,
      side: THREE.DoubleSide,
    });
    const wingGeom = new THREE.PlaneGeometry(0.45, 0.22);
    wingGeom.translate(0.22, 0, 0);

    const anchors = data.landmarks.slice(0, 6);
    for (let i = 0; i < 18; i++) {
      const lm = anchors[i % anchors.length];
      const root = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeom, birdMat);
      leftWing.rotation.x = -Math.PI / 2;
      leftWing.scale.x = -1;
      const rightWing = new THREE.Mesh(wingGeom, birdMat);
      rightWing.rotation.x = -Math.PI / 2;
      root.add(leftWing, rightWing);
      this.group.add(root);

      this.birds.push({
        root,
        leftWing,
        rightWing,
        cx: lm.x,
        cz: lm.z,
        radius: 35 + (i % 5) * 18,
        height: 24 + (i % 6) * 5.5,
        speed: 0.16 + (i % 4) * 0.04,
        phase: i * 1.1,
      });
    }
  }

  public setNightGlow(intensity: number): void {
    this.nightGlow = intensity;
    this.headlightMat.emissiveIntensity = 0.4 + intensity * 3.0;
    for (const c of this.cars) {
      c.brakeMat.emissiveIntensity = 0.4 + intensity * 2.2;
    }
  }

  private stepPathAgent(
    agent: {
      path: [number, number][];
      segIndex: number;
      segT: number;
      dir: 1 | -1;
    },
    speed: number,
    dt: number
  ): { x: number; z: number; dx: number; dz: number } {
    const p = agent.path;
    const nSegs = p.length - 1;
    let [ax, az] = p[agent.segIndex];
    let [bx, bz] = p[agent.segIndex + 1];
    let segLen = Math.hypot(bx - ax, bz - az) || 1;

    agent.segT += (agent.dir * speed * dt) / segLen;

    while (agent.segT > 1) {
      if (agent.segIndex < nSegs - 1) {
        agent.segIndex++;
        agent.segT -= 1;
      } else {
        agent.dir = -1;
        agent.segT = 1 - (agent.segT - 1);
      }
      [ax, az] = p[agent.segIndex];
      [bx, bz] = p[agent.segIndex + 1];
      segLen = Math.hypot(bx - ax, bz - az) || 1;
    }

    while (agent.segT < 0) {
      if (agent.segIndex > 0) {
        agent.segIndex--;
        agent.segT += 1;
      } else {
        agent.dir = 1;
        agent.segT = -agent.segT;
      }
      [ax, az] = p[agent.segIndex];
      [bx, bz] = p[agent.segIndex + 1];
      segLen = Math.hypot(bx - ax, bz - az) || 1;
    }

    const x = ax + (bx - ax) * agent.segT;
    const z = az + (bz - az) * agent.segT;
    const dx = ((bx - ax) / segLen) * agent.dir;
    const dz = ((bz - az) / segLen) * agent.dir;
    return { x, z, dx, dz };
  }

  private shouldYieldAtCrosswalk(
    cx: number,
    cz: number,
    dx: number,
    dz: number,
    playerPos?: THREE.Vector3
  ): boolean {
    if (this.crossings.length === 0) return false;
    for (let i = 0; i < this.crossings.length; i++) {
      const cr = this.crossings[i];
      const toX = cr.x - cx;
      const toZ = cr.z - cz;
      const dist = Math.hypot(toX, toZ);
      if (dist < 4 || dist > 16) continue;
      const dot = (toX * dx + toZ * dz) / dist;
      if (dot <= 0.65) continue;

      if (playerPos && Math.hypot(playerPos.x - cr.x, playerPos.z - cr.z) < 10) {
        return true;
      }
      for (let v = 0; v < this.villagers.length; v++) {
        const vl = this.villagers[v];
        if (Math.hypot(vl.x - cr.x, vl.z - cr.z) < 10) return true;
      }
    }
    return false;
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3): void {
    // Update villagers
    for (const v of this.villagers) {
      const { x, z, dx, dz } = this.stepPathAgent(v, v.speed, dt);
      const nx = -dz;
      const nz = dx;
      const px = x + nx * v.sideOffset;
      const pz = z + nz * v.sideOffset;
      v.x = px;
      v.z = pz;
      const py = this.terrain.getWalkableHeightAt(px, pz) + 0.02;
      v.root.position.set(px, py, pz);
      v.root.rotation.y = Math.atan2(dx, dz);

      const s = Math.sin(elapsed * 5.2 + v.phase);
      v.leftLeg.rotation.x = s * 0.48;
      v.rightLeg.rotation.x = -s * 0.48;
      v.leftArm.rotation.x = -s * 0.38;
      v.rightArm.rotation.x = s * 0.38;
    }

    // Update cars with crosswalk yielding & hill pitch alignment
    for (const c of this.cars) {
      const { x, z, dx, dz } = this.stepPathAgent(c, c.currentSpeed, dt);
      const nx = -dz;
      const nz = dx;
      const px = x + nx * c.laneOffset;
      const pz = z + nz * c.laneOffset;

      const yieldNow = this.shouldYieldAtCrosswalk(px, pz, dx, dz, playerPos);
      const targetSpeed = yieldNow ? 0 : c.cruiseSpeed;
      const rate = yieldNow ? 7.5 : 3.2;
      c.currentSpeed = THREE.MathUtils.lerp(c.currentSpeed, targetSpeed, Math.min(1, dt * rate));
      if (c.currentSpeed < 0.08 && yieldNow) c.currentSpeed = 0;

      const isBraking = yieldNow || c.currentSpeed < c.cruiseSpeed * 0.85;
      c.brakeMat.emissiveIntensity = isBraking ? 3.2 : 0.4 + this.nightGlow * 2.2;

      const centerY = this.terrain.getWalkableHeightAt(px, pz);
      const frontY = this.terrain.getWalkableHeightAt(px + dx * 1.6, pz + dz * 1.6);
      const rearY = this.terrain.getWalkableHeightAt(px - dx * 1.6, pz - dz * 1.6);
      const pitch = -Math.atan2(frontY - rearY, 3.2);
      const py = Math.max(centerY, (frontY + rearY) * 0.5) + 0.03;

      c.root.position.set(px, py, pz);
      c.root.rotation.order = 'YXZ';
      c.root.rotation.set(pitch, Math.atan2(dx, dz), 0);

      const wSpin = c.currentSpeed * dt * 2.8;
      for (const w of c.wheels) {
        w.rotation.x += wSpin;
      }
    }

    // Update cyclists on right shoulder
    for (const cy of this.cyclists) {
      const { x, z, dx, dz } = this.stepPathAgent(cy, cy.speed, dt);
      const nx = -dz;
      const nz = dx;
      const px = x + nx * cy.sideOffset;
      const pz = z + nz * cy.sideOffset;
      const centerY = this.terrain.getWalkableHeightAt(px, pz);
      const frontY = this.terrain.getWalkableHeightAt(px + dx * 0.6, pz + dz * 0.6);
      const rearY = this.terrain.getWalkableHeightAt(px - dx * 0.6, pz - dz * 0.6);
      const pitch = -Math.atan2(frontY - rearY, 1.2);
      cy.root.position.set(px, Math.max(centerY, (frontY + rearY) * 0.5) + 0.02, pz);
      cy.root.rotation.order = 'YXZ';
      cy.root.rotation.set(pitch, Math.atan2(dx, dz), 0);

      const wSpin = cy.speed * dt * 3.1;
      cy.frontWheel.rotation.x += wSpin;
      cy.rearWheel.rotation.x += wSpin;
      const ped = Math.sin(elapsed * 6.5 + cy.phase) * 0.42;
      cy.leftLeg.rotation.x = ped;
      cy.rightLeg.rotation.x = -ped;
    }

    // Update soaring birds
    for (const b of this.birds) {
      const ang = elapsed * b.speed + b.phase;
      const bx = b.cx + Math.cos(ang) * b.radius;
      const bz = b.cz + Math.sin(ang) * b.radius;
      const ground = this.terrain.getHeightAt(bx, bz);
      b.root.position.set(bx, ground + b.height + Math.sin(ang * 2) * 2.0, bz);
      b.root.rotation.y = -ang;
      const flap = Math.sin(elapsed * 7.5 + b.phase * 3) * 0.42;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }
  }
}
