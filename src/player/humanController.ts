import * as THREE from 'three';
import { TravelMode } from '../types';
import { CollisionGrid } from '../world/buildings';
import { TerrainSystem } from '../world/terrain';

interface HumanParts {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLegPivot: THREE.Group;
  leftShinPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightShinPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  bikeGroup: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  bikeHeadlightMat: THREE.MeshStandardMaterial;
}

function buildBicycleMesh(): {
  bikeGroup: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
} {
  const bikeGroup = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    metalness: 0.65,
    roughness: 0.35,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.8,
    roughness: 0.25,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88 });
  const saddleMat = new THREE.MeshStandardMaterial({ color: 0x2b2019, roughness: 0.78 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffe082,
    emissiveIntensity: 0.25,
  });

  const makeWheel = (zPos: number): THREE.Group => {
    const wg = new THREE.Group();
    wg.position.set(0, 0.35, zPos);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.036, 8, 22), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.014, 6, 20), metalMat);
    rim.rotation.y = Math.PI / 2;
    wg.add(tire, rim);
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.62, 4), metalMat);
      spoke.rotation.x = (i * Math.PI) / 6;
      wg.add(spoke);
    }
    return wg;
  };

  const frontWheel = makeWheel(-0.56);
  const rearWheel = makeWheel(0.54);
  bikeGroup.add(frontWheel, rearWheel);

  const addTube = (
    a: [number, number, number],
    b: [number, number, number],
    r: number,
    mat: THREE.Material
  ): void => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = new THREE.Vector3().subVectors(vb, va);
    const len = dir.length();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
    cyl.position.copy(va).addScaledVector(dir, 0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    cyl.castShadow = true;
    bikeGroup.add(cyl);
  };

  // Diamond frame
  addTube([0, 0.36, 0.02], [0, 0.84, 0.14], 0.024, frameMat); // seat tube
  addTube([0, 0.84, 0.14], [0, 0.78, -0.36], 0.024, frameMat); // top tube
  addTube([0, 0.36, 0.02], [0, 0.78, -0.36], 0.026, frameMat); // down tube
  addTube([0, 0.35, 0.54], [0, 0.82, 0.14], 0.016, frameMat); // seat stay
  addTube([0, 0.35, 0.54], [0, 0.36, 0.02], 0.016, frameMat); // chain stay
  addTube([0, 0.35, -0.56], [0, 1.0, -0.42], 0.022, metalMat); // fork & stem

  // Handlebars
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.54, 8), metalMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.0, -0.4);
  bikeGroup.add(bar);

  // Saddle & rear rack
  const saddle = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.14, 4, 8), saddleMat);
  saddle.rotation.x = Math.PI / 2;
  saddle.scale.set(1.2, 1, 0.55);
  saddle.position.set(0, 0.9, 0.16);
  bikeGroup.add(saddle);

  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), headlightMat);
  lamp.position.set(0, 0.88, -0.46);
  bikeGroup.add(lamp);

  bikeGroup.visible = false;
  return { bikeGroup, frontWheel, rearWheel, headlightMat };
}

function buildHumanCharacter(): HumanParts {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2619, roughness: 0.85 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x2d5e72, roughness: 0.72 });
  const jacketTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e3f4d, roughness: 0.78 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0xa87539, roughness: 0.82 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2c3642, roughness: 0.84 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x422a1d, roughness: 0.86 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.92 });
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.3 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x243342, roughness: 0.2 });

  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.16, 6, 12), pantsMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.position.y = 0.89;
  pelvis.castShadow = true;
  bodyGroup.add(pelvis);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.54, 14), jacketMat);
  torso.scale.set(1.12, 1.0, 0.74);
  torso.position.y = 1.18;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.035, 8, 16), jacketTrimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.44;
  bodyGroup.add(collar);

  const zipper = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), jacketTrimMat);
  zipper.position.set(0, 1.18, -0.145);
  bodyGroup.add(zipper);

  const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.24, 6, 12), packMat);
  pack.scale.set(1.15, 1.0, 0.72);
  pack.position.set(0, 1.19, 0.18);
  pack.castShadow = true;
  bodyGroup.add(pack);

  const packTop = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.14, 6, 10), jacketTrimMat);
  packTop.rotation.z = Math.PI / 2;
  packTop.position.set(0, 1.32, 0.18);
  bodyGroup.add(packTop);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.11, 10), skinMat);
  neck.position.y = 1.49;
  bodyGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.64;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 14), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  head.castShadow = true;
  headGroup.add(head);

  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairTop.scale.set(0.94, 1.05, 0.98);
  hairTop.rotation.x = 0.18;
  hairTop.position.set(0, 0.015, 0.01);
  headGroup.add(hairTop);

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), hairMat);
  hairBack.scale.set(0.92, 0.95, 0.75);
  hairBack.position.set(0, -0.01, 0.045);
  headGroup.add(hairBack);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), skinMat);
  nose.scale.set(0.8, 1.1, 1.2);
  nose.position.set(0, -0.01, -0.122);
  headGroup.add(nose);

  for (const side of [-1, 1]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), scleraMat);
    sclera.position.set(side * 0.043, 0.015, -0.106);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), irisMat);
    iris.position.set(side * 0.043, 0.015, -0.117);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.028, 4, 6), hairMat);
    brow.rotation.z = Math.PI / 2;
    brow.position.set(side * 0.043, 0.042, -0.112);
    headGroup.add(sclera, iris, brow);
  }

  const makeLeg = (xOff: number): { hipPivot: THREE.Group; shinPivot: THREE.Group } => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(xOff, 0.87, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.28, 6, 10), pantsMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    hipPivot.add(thigh);

    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.41, 0);
    hipPivot.add(shinPivot);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), pantsMat);
    shinPivot.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.28, 6, 10), pantsMat);
    shin.position.y = -0.2;
    shin.castShadow = true;
    shinPivot.add(shin);

    const bootUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.11, 6, 10), shoeMat);
    bootUpper.rotation.x = Math.PI / 2;
    bootUpper.position.set(0, -0.41, -0.045);
    bootUpper.castShadow = true;
    const bootSole = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.115, 4, 8), soleMat);
    bootSole.rotation.x = Math.PI / 2;
    bootSole.scale.set(1.0, 1.0, 0.45);
    bootSole.position.set(0, -0.445, -0.045);
    shinPivot.add(bootUpper, bootSole);

    bodyGroup.add(hipPivot);
    return { hipPivot, shinPivot };
  };

  const leftLeg = makeLeg(-0.105);
  const rightLeg = makeLeg(0.105);

  const makeArm = (xOff: number): { armPivot: THREE.Group; forearmPivot: THREE.Group } => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOff, 1.39, 0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.066, 10, 8), jacketMat);
    armPivot.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.19, 6, 10), jacketMat);
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    armPivot.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.27, 0);
    armPivot.add(forearmPivot);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), jacketMat);
    forearmPivot.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.18, 6, 10), jacketMat);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    forearmPivot.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), skinMat);
    hand.scale.set(0.85, 1.15, 0.75);
    hand.position.y = -0.26;
    forearmPivot.add(hand);

    bodyGroup.add(armPivot);
    return { armPivot, forearmPivot };
  };

  const leftArm = makeArm(-0.265);
  const rightArm = makeArm(0.265);

  const bike = buildBicycleMesh();
  root.add(bike.bikeGroup);

  return {
    root,
    bodyGroup,
    leftLegPivot: leftLeg.hipPivot,
    leftShinPivot: leftLeg.shinPivot,
    rightLegPivot: rightLeg.hipPivot,
    rightShinPivot: rightLeg.shinPivot,
    leftArmPivot: leftArm.armPivot,
    leftForearmPivot: leftArm.forearmPivot,
    rightArmPivot: rightArm.armPivot,
    rightForearmPivot: rightArm.forearmPivot,
    bikeGroup: bike.bikeGroup,
    frontWheel: bike.frontWheel,
    rearWheel: bike.rearWheel,
    bikeHeadlightMat: bike.headlightMat,
  };
}

export class HumanController {
  public readonly position = new THREE.Vector3(0, 0, 0);
  public yaw = 0; // 0 faces -Z (North)
  public pitch = -0.18;
  public isFirstPerson = false;
  public cameraDistance = 5.6;
  public travelMode: TravelMode = 'walk';

  private readonly parts: HumanParts;
  private readonly terrain: TerrainSystem;
  private readonly collision: CollisionGrid;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;

  private velocityY = 0;
  private bikeSpeed = 0;
  private droneAlt = 38;
  private isGrounded = true;
  private strideTime = 0;
  private pedalTime = 0;
  private charHeading = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private inputLocked = false;
  private movingOnGround = false;
  private sprinting = false;
  private currentSpeedMs = 0;

  private readonly keys = new Set<string>();
  private readonly smoothCamPos = new THREE.Vector3();
  private readonly smoothLookAt = new THREE.Vector3();
  private camInitialized = false;

  private onBoundaryHit?: () => void;
  private lastBoundaryToast = 0;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    terrain: TerrainSystem,
    collision: CollisionGrid,
    onBoundaryHit?: () => void
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.terrain = terrain;
    this.collision = collision;
    this.onBoundaryHit = onBoundaryHit;

    this.parts = buildHumanCharacter();
    scene.add(this.parts.root);

    this.bindEvents();
  }

  public setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    if (locked) {
      this.keys.clear();
      this.isDragging = false;
      if (document.pointerLockElement === this.domElement) {
        document.exitPointerLock();
      }
    }
  }

  public setTravelMode(mode: TravelMode): void {
    const prev = this.travelMode;
    this.travelMode = mode;
    this.bikeSpeed = 0;

    if (mode === 'drone') {
      const ground = this.terrain.getHeightAt(this.position.x, this.position.z);
      this.droneAlt = Math.max(ground + 24, this.position.y + 18);
      this.parts.root.visible = false;
      this.parts.bikeGroup.visible = false;
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.25, 0.45);
      if (prev !== 'drone') {
        this.pitch = -0.35;
      }
    } else {
      const ground = this.terrain.getHeightAt(this.position.x, this.position.z);
      this.position.y = ground;
      this.velocityY = 0;
      this.isGrounded = true;
      this.parts.root.visible = !this.isFirstPerson;
      this.parts.bikeGroup.visible = mode === 'bike';
      this.parts.bodyGroup.position.set(0, 0, 0);
      this.parts.bodyGroup.rotation.set(0, 0, 0);
      this.camInitialized = false;
    }
  }

  public setNightGlow(intensity: number): void {
    this.parts.bikeHeadlightMat.emissiveIntensity = 0.25 + intensity * 2.8;
  }

  public getSpeedKmh(): number {
    return Math.round(Math.abs(this.currentSpeedMs) * 3.6);
  }

  public isMovingOnGround(): boolean {
    return this.movingOnGround;
  }

  public isSprinting(): boolean {
    return this.sprinting;
  }

  public toggleCameraMode(): boolean {
    this.isFirstPerson = !this.isFirstPerson;
    if (this.travelMode !== 'drone') {
      this.parts.root.visible = !this.isFirstPerson;
    }
    return this.isFirstPerson;
  }

  public teleportTo(
    x: number,
    z: number,
    facingYaw = 0,
    focusX?: number,
    focusZ?: number
  ): void {
    if (this.travelMode === 'drone') {
      const tx = focusX ?? x;
      const tz = focusZ ?? z;
      const targetY = this.terrain.getHeightAt(tx, tz) + 5.0;

      let dirX = x - tx;
      let dirZ = z - tz;
      const dist = Math.hypot(dirX, dirZ);
      if (dist < 2.0) {
        dirX = -0.707;
        dirZ = 0.707;
      } else {
        dirX /= dist;
        dirZ /= dist;
      }

      const pullBack = 58.0;
      // Rotate pull-back direction slightly (0.38 rad) for a dramatic 3/4 diagonal overview
      const rot = 0.38;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const rx = dirX * cosR - dirZ * sinR;
      const rz = dirX * sinR + dirZ * cosR;

      const clamped = this.terrain.clampToMarkowa(
        tx + rx * pullBack,
        tz + rz * pullBack,
        8.0
      );
      const camGround = this.terrain.getHeightAt(clamped.x, clamped.z);
      this.droneAlt = Math.max(camGround + 34.0, targetY + 29.0);
      this.position.set(clamped.x, this.droneAlt, clamped.z);

      const toX = tx - clamped.x;
      const toZ = tz - clamped.z;
      const toY = targetY - this.droneAlt;
      const horiz = Math.hypot(toX, toZ) || 1;

      this.yaw = Math.atan2(-toX, -toZ);
      this.pitch = THREE.MathUtils.clamp(Math.atan2(toY, horiz), -1.2, 0.4);
      this.charHeading = this.yaw;
      this.velocityY = 0;
      this.bikeSpeed = 0;
      this.camInitialized = false;
      return;
    }

    const clamped = this.terrain.clampToMarkowa(x, z, 6.0);
    const resolved = this.collision.resolveCircle(clamped.x, clamped.z, 0.55);
    const y = this.terrain.getHeightAt(resolved.x, resolved.z);
    this.position.set(resolved.x, y, resolved.z);
    this.droneAlt = y + 32;
    this.yaw = facingYaw;
    this.charHeading = facingYaw;
    this.velocityY = 0;
    this.bikeSpeed = 0;
    this.isGrounded = true;
    this.parts.root.position.copy(this.position);
    this.parts.root.rotation.y = this.charHeading;
    this.camInitialized = false;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.isDragging = false;
    });

    this.domElement.addEventListener('mousedown', (e) => {
      if (this.inputLocked || e.button !== 0) return;
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    this.domElement.addEventListener('dblclick', () => {
      if (this.inputLocked) return;
      if (document.pointerLockElement !== this.domElement) {
        this.domElement.requestPointerLock?.();
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.inputLocked) return;
      if (document.pointerLockElement === this.domElement) {
        this.yaw -= e.movementX * 0.0028;
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - e.movementY * 0.0024,
          -1.25,
          0.75
        );
      } else if (this.isDragging) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.yaw -= dx * 0.005;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.004, -1.25, 0.75);
      }
    });

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        if (this.inputLocked || this.isFirstPerson || this.travelMode === 'drone') return;
        this.cameraDistance = THREE.MathUtils.clamp(
          this.cameraDistance + e.deltaY * 0.004,
          2.6,
          14.0
        );
      },
      { passive: true }
    );
  }

  public update(dt: number): void {
    if (!this.inputLocked && this.keys.has('KeyQ')) {
      this.yaw += 1.9 * dt;
    }

    let moveForward = 0;
    let moveRight = 0;
    if (!this.inputLocked) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;
    }

    this.sprinting =
      !this.inputLocked &&
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));

    if (this.travelMode === 'drone') {
      this.updateDrone(dt, moveForward, moveRight);
      return;
    }

    if (this.travelMode === 'bike') {
      this.updateBike(dt, moveForward, moveRight);
      return;
    }

    this.updateWalk(dt, moveForward, moveRight);
  }

  private checkBoundaryToast(hit: boolean): void {
    if (!hit) return;
    const now = performance.now();
    if (now - this.lastBoundaryToast > 2600) {
      this.lastBoundaryToast = now;
      this.onBoundaryHit?.();
    }
  }

  private updateWalk(dt: number, moveForward: number, moveRight: number): void {
    const isMoving = moveForward !== 0 || moveRight !== 0;
    const speed = this.sprinting ? 13.5 : 5.2;
    this.currentSpeedMs = isMoving ? speed : 0;

    if (isMoving) {
      const len = Math.hypot(moveForward, moveRight);
      const nf = moveForward / len;
      const nr = moveRight / len;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const dirX = fwdX * nf + rightX * nr;
      const dirZ = fwdZ * nf + rightZ * nr;

      const resolved = this.collision.resolveCircle(
        this.position.x + dirX * speed * dt,
        this.position.z + dirZ * speed * dt,
        0.55
      );
      const clamped = this.terrain.clampToMarkowa(resolved.x, resolved.z, 4.5);
      this.checkBoundaryToast(clamped.hitBoundary);

      this.position.x = clamped.x;
      this.position.z = clamped.z;

      const targetHeading = Math.atan2(-dirX, -dirZ);
      let diff = targetHeading - this.charHeading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.charHeading += diff * Math.min(1, dt * 12);
    }

    if (!this.inputLocked && this.keys.has('Space') && this.isGrounded) {
      this.velocityY = 7.4;
      this.isGrounded = false;
    }

    const groundY = this.terrain.getHeightAt(this.position.x, this.position.z);
    if (!this.isGrounded || this.position.y > groundY + 0.02) {
      this.velocityY -= 20.0 * dt;
      this.position.y += this.velocityY * dt;
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocityY = 0;
        this.isGrounded = true;
      }
    } else {
      this.position.y = groundY;
    }

    this.movingOnGround = isMoving && this.isGrounded;
    this.animateWalk(dt, isMoving);

    this.parts.root.position.copy(this.position);
    this.parts.root.rotation.set(0, this.isFirstPerson ? this.yaw : this.charHeading, 0);
    this.updateFollowCamera(dt);
  }

  private updateBike(dt: number, moveForward: number, moveRight: number): void {
    const maxBike = this.sprinting ? 23.0 : 16.5;
    if (moveForward > 0) {
      this.bikeSpeed = Math.min(maxBike, this.bikeSpeed + 18 * dt);
    } else if (moveForward < 0) {
      this.bikeSpeed = Math.max(-5.0, this.bikeSpeed - 22 * dt);
    } else {
      this.bikeSpeed *= Math.max(0, 1 - 3.2 * dt);
      if (Math.abs(this.bikeSpeed) < 0.15) this.bikeSpeed = 0;
    }

    const turnRate = 1.9 * Math.min(1, 0.35 + Math.abs(this.bikeSpeed) / 10);
    if (moveRight !== 0) {
      this.charHeading -= moveRight * turnRate * dt * (this.bikeSpeed >= -0.1 ? 1 : -1);
      if (!this.isDragging && document.pointerLockElement !== this.domElement) {
        this.yaw -= moveRight * turnRate * 0.65 * dt;
      }
    }

    this.currentSpeedMs = this.bikeSpeed;
    this.movingOnGround = Math.abs(this.bikeSpeed) > 0.4;

    const fwdX = -Math.sin(this.charHeading);
    const fwdZ = -Math.cos(this.charHeading);
    if (Math.abs(this.bikeSpeed) > 0.05) {
      const nextX = this.position.x + fwdX * this.bikeSpeed * dt;
      const nextZ = this.position.z + fwdZ * this.bikeSpeed * dt;
      const resolved = this.collision.resolveCircle(nextX, nextZ, 0.72);
      const clamped = this.terrain.clampToMarkowa(resolved.x, resolved.z, 5.0);
      this.checkBoundaryToast(clamped.hitBoundary);
      this.position.x = clamped.x;
      this.position.z = clamped.z;
    }

    const groundY = this.terrain.getHeightAt(this.position.x, this.position.z);
    this.position.y = groundY;

    // Animate seated cyclist & spinning bicycle wheels
    const wheelRot = (this.bikeSpeed * dt) / 0.35;
    this.parts.frontWheel.rotation.x -= wheelRot;
    this.parts.rearWheel.rotation.x -= wheelRot;
    this.pedalTime += (this.bikeSpeed * dt) * 1.4;

    const {
      bodyGroup,
      leftLegPivot,
      leftShinPivot,
      rightLegPivot,
      rightShinPivot,
      leftArmPivot,
      leftForearmPivot,
      rightArmPivot,
      rightForearmPivot,
    } = this.parts;

    bodyGroup.position.set(0, 0.14, 0.14);
    bodyGroup.rotation.set(0.32, 0, 0);
    leftArmPivot.rotation.set(0.85, 0, 0);
    rightArmPivot.rotation.set(0.85, 0, 0);
    leftForearmPivot.rotation.set(0.25, 0, 0);
    rightForearmPivot.rotation.set(0.25, 0, 0);

    const pL = Math.sin(this.pedalTime);
    const pR = Math.sin(this.pedalTime + Math.PI);
    leftLegPivot.rotation.x = 0.85 + pL * 0.35;
    leftShinPivot.rotation.x = -1.1 - pL * 0.25;
    rightLegPivot.rotation.x = 0.85 + pR * 0.35;
    rightShinPivot.rotation.x = -1.1 - pR * 0.25;

    this.parts.root.position.copy(this.position);
    const bankAngle = moveRight * -0.14 * Math.min(1, Math.abs(this.bikeSpeed) / 10);
    this.parts.root.rotation.set(0, this.charHeading, bankAngle);
    this.updateFollowCamera(dt);
  }

  private updateDrone(dt: number, moveForward: number, moveRight: number): void {
    const speed = this.sprinting ? 78.0 : 38.0;
    const isMoving = moveForward !== 0 || moveRight !== 0;
    this.movingOnGround = false;

    let asc = 0;
    if (!this.inputLocked) {
      if (this.keys.has('Space')) asc += 1;
      if (this.keys.has('KeyC') || this.keys.has('ControlLeft')) asc -= 1;
    }

    if (isMoving) {
      const len = Math.hypot(moveForward, moveRight);
      const nf = moveForward / len;
      const nr = moveRight / len;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const nextX = this.position.x + (fwdX * nf + rightX * nr) * speed * dt;
      const nextZ = this.position.z + (fwdZ * nf + rightZ * nr) * speed * dt;
      const clamped = this.terrain.clampToMarkowa(nextX, nextZ, 8.0);
      this.checkBoundaryToast(clamped.hitBoundary);
      this.position.x = clamped.x;
      this.position.z = clamped.z;
    }

    this.currentSpeedMs = isMoving ? speed : 0;
    this.droneAlt += asc * (this.sprinting ? 45 : 24) * dt;
    const groundY = this.terrain.getHeightAt(this.position.x, this.position.z);
    this.droneAlt = THREE.MathUtils.clamp(this.droneAlt, groundY + 3.5, groundY + 280);
    this.position.y = this.droneAlt;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const horiz = Math.cos(this.pitch) * 18;
    const lookY = this.droneAlt + Math.sin(this.pitch) * 18;
    this.camera.position.copy(this.position);
    this.camera.lookAt(
      this.position.x + fwdX * horiz,
      lookY,
      this.position.z + fwdZ * horiz
    );
  }

  private animateWalk(dt: number, isMoving: boolean): void {
    const {
      bodyGroup,
      leftLegPivot,
      leftShinPivot,
      rightLegPivot,
      rightShinPivot,
      leftArmPivot,
      leftForearmPivot,
      rightArmPivot,
      rightForearmPivot,
    } = this.parts;

    bodyGroup.position.x = 0;
    bodyGroup.position.z = 0;

    if (!this.isGrounded) {
      leftLegPivot.rotation.x = 0.35;
      leftShinPivot.rotation.x = -0.55;
      rightLegPivot.rotation.x = -0.25;
      rightShinPivot.rotation.x = -0.35;
      leftArmPivot.rotation.x = -0.45;
      leftForearmPivot.rotation.x = 0.55;
      rightArmPivot.rotation.x = -0.45;
      rightForearmPivot.rotation.x = 0.55;
      bodyGroup.rotation.x = 0.06;
      return;
    }

    if (isMoving) {
      const freq = this.sprinting ? 12.2 : 7.6;
      const amp = this.sprinting ? 0.78 : 0.52;
      const kneeAmp = this.sprinting ? 1.0 : 0.65;
      this.strideTime += dt * freq;
      const s = Math.sin(this.strideTime);

      leftLegPivot.rotation.x = s * amp;
      rightLegPivot.rotation.x = -s * amp;
      leftShinPivot.rotation.x = -Math.max(0, -Math.cos(this.strideTime)) * kneeAmp - 0.08;
      rightShinPivot.rotation.x = -Math.max(0, Math.cos(this.strideTime)) * kneeAmp - 0.08;

      leftArmPivot.rotation.x = -s * amp * 0.78;
      rightArmPivot.rotation.x = s * amp * 0.78;
      leftForearmPivot.rotation.x = (this.sprinting ? 0.85 : 0.38) + Math.max(0, -s) * 0.25;
      rightForearmPivot.rotation.x = (this.sprinting ? 0.85 : 0.38) + Math.max(0, s) * 0.25;

      bodyGroup.position.y = Math.abs(Math.cos(this.strideTime)) * (this.sprinting ? 0.07 : 0.038);
      bodyGroup.rotation.x = this.sprinting ? 0.14 : 0.04;
      bodyGroup.rotation.y = s * (this.sprinting ? 0.08 : 0.045);
    } else {
      const idleBreath = performance.now() * 0.0022;
      const lerp = Math.min(1, dt * 10);
      leftLegPivot.rotation.x *= 1 - lerp;
      rightLegPivot.rotation.x *= 1 - lerp;
      leftShinPivot.rotation.x *= 1 - lerp;
      rightShinPivot.rotation.x *= 1 - lerp;
      leftArmPivot.rotation.x *= 1 - lerp;
      rightArmPivot.rotation.x *= 1 - lerp;
      leftForearmPivot.rotation.x = THREE.MathUtils.lerp(leftForearmPivot.rotation.x, 0.16, lerp);
      rightForearmPivot.rotation.x = THREE.MathUtils.lerp(rightForearmPivot.rotation.x, 0.16, lerp);
      bodyGroup.rotation.x *= 1 - lerp;
      bodyGroup.rotation.y *= 1 - lerp;
      bodyGroup.position.y = Math.sin(idleBreath) * 0.012;
    }
  }

  private updateFollowCamera(dt: number): void {
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);

    if (this.isFirstPerson) {
      const eyeY = this.position.y + (this.travelMode === 'bike' ? 1.56 : 1.66);
      this.camera.position.set(this.position.x, eyeY, this.position.z);
      const lookY = eyeY + Math.sin(this.pitch) * 10;
      const horiz = Math.cos(this.pitch) * 10;
      this.camera.lookAt(
        this.position.x + fwdX * horiz,
        lookY,
        this.position.z + fwdZ * horiz
      );
      return;
    }

    const dist = this.travelMode === 'bike' ? Math.max(4.4, this.cameraDistance) : this.cameraDistance;
    const horizDist = Math.cos(this.pitch) * dist;
    const vertOff = -Math.sin(this.pitch) * dist + 1.75;

    const desiredX = this.position.x - fwdX * horizDist;
    const desiredZ = this.position.z - fwdZ * horizDist;
    const desiredGround = this.terrain.getHeightAt(desiredX, desiredZ);
    const desiredY = Math.max(desiredGround + 0.75, this.position.y + vertOff);

    const targetLookX = this.position.x + fwdX * 1.2;
    const targetLookY = this.position.y + 1.55;
    const targetLookZ = this.position.z + fwdZ * 1.2;

    if (!this.camInitialized) {
      this.smoothCamPos.set(desiredX, desiredY, desiredZ);
      this.smoothLookAt.set(targetLookX, targetLookY, targetLookZ);
      this.camInitialized = true;
    } else {
      const k = Math.min(1, dt * 11);
      this.smoothCamPos.lerp(new THREE.Vector3(desiredX, desiredY, desiredZ), k);
      this.smoothLookAt.lerp(new THREE.Vector3(targetLookX, targetLookY, targetLookZ), k);
    }

    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothLookAt);
  }
}
