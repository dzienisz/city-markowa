import * as THREE from 'three';
import { MarkowaData } from '../types';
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
}

interface CarAgent {
  root: THREE.Group;
  wheels: THREE.Mesh[];
  path: [number, number][];
  segIndex: number;
  segT: number;
  dir: 1 | -1;
  speed: number;
  laneOffset: number;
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
  private readonly villagers: VillagerAgent[] = [];
  private readonly cars: CarAgent[] = [];
  private readonly birds: BirdAgent[] = [];
  private headlightMat: THREE.MeshStandardMaterial;
  private taillightMat: THREE.MeshStandardMaterial;

  constructor(data: MarkowaData, terrain: TerrainSystem) {
    this.terrain = terrain;

    this.headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff7d6,
      emissive: 0xffe49e,
      emissiveIntensity: 0.4,
    });
    this.taillightMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 0.4,
    });

    this.spawnVillagers(data);
    this.spawnCars(data);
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
      torso.position.y = 1.15;
      torso.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), skinMat);
      head.position.y = 1.56;
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.125, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
        hairMat
      );
      hair.position.y = 1.58;

      const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.55, 4, 8), pantsMat);
      leftLeg.position.set(-0.1, 0.48, 0);
      leftLeg.castShadow = true;
      const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.55, 4, 8), pantsMat);
      rightLeg.position.set(0.1, 0.48, 0);
      rightLeg.castShadow = true;

      const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.38, 4, 8), coatMat);
      leftArm.position.set(-0.24, 1.12, 0);
      const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.38, 4, 8), coatMat);
      rightArm.position.set(0.24, 1.12, 0);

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

    const count = Math.min(7, mainRoads.length);
    for (let i = 0; i < count; i++) {
      const road = mainRoads[i];
      const bodyMat = new THREE.MeshStandardMaterial({
        color: carColors[i % carColors.length],
        roughness: 0.35,
        metalness: 0.45,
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

      // Headlights (+Z front) & Taillights (-Z rear)
      for (const lx of [-0.62, 0.62]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), this.headlightMat);
        hl.position.set(lx, 0.62, 2.06);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.08), this.taillightMat);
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
      this.cars.push({
        root,
        wheels,
        path: road.p,
        segIndex: Math.floor((i * road.p.length) / count) % (road.p.length - 1),
        segT: 0.2,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 9.5 + (i % 3) * 2.2,
        laneOffset: 1.65,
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
    this.headlightMat.emissiveIntensity = 0.4 + intensity * 3.0;
    this.taillightMat.emissiveIntensity = 0.4 + intensity * 2.4;
  }

  private stepPathAgent(
    agent: {
      path: [number, number][];
      segIndex: number;
      segT: number;
      dir: 1 | -1;
      speed: number;
    },
    dt: number
  ): { x: number; z: number; dx: number; dz: number } {
    const p = agent.path;
    const nSegs = p.length - 1;
    let [ax, az] = p[agent.segIndex];
    let [bx, bz] = p[agent.segIndex + 1];
    let segLen = Math.hypot(bx - ax, bz - az) || 1;

    agent.segT += (agent.dir * agent.speed * dt) / segLen;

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

  public update(dt: number, elapsed: number): void {
    // Update villagers
    for (const v of this.villagers) {
      const { x, z, dx, dz } = this.stepPathAgent(v, dt);
      const nx = -dz;
      const nz = dx;
      const px = x + nx * v.sideOffset;
      const pz = z + nz * v.sideOffset;
      const py = this.terrain.getHeightAt(px, pz);
      v.root.position.set(px, py, pz);
      v.root.rotation.y = Math.atan2(dx, dz);

      const s = Math.sin(elapsed * 5.2 + v.phase);
      v.leftLeg.rotation.x = s * 0.48;
      v.rightLeg.rotation.x = -s * 0.48;
      v.leftArm.rotation.x = -s * 0.38;
      v.rightArm.rotation.x = s * 0.38;
    }

    // Update cars
    for (const c of this.cars) {
      const { x, z, dx, dz } = this.stepPathAgent(c, dt);
      const nx = -dz;
      const nz = dx;
      const px = x + nx * c.laneOffset;
      const pz = z + nz * c.laneOffset;
      const py = this.terrain.getHeightAt(px, pz) + 0.16;
      c.root.position.set(px, py, pz);
      c.root.rotation.y = Math.atan2(dx, dz);

      const wSpin = c.speed * dt * 2.8;
      for (const w of c.wheels) {
        w.rotation.x += wSpin;
      }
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
