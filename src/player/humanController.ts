import * as THREE from 'three';
import { TravelMode } from '../types';
import { CollisionGrid } from '../world/buildings';
import { TerrainSystem } from '../world/terrain';
import {
  BicycleParts,
  buildBicycleModel,
  buildCarModel,
  buildHumanModel,
  buildUfoModel,
  CarParts,
  HumanParts,
  UfoParts,
} from './playerModels';

export class HumanController {
  public readonly position = new THREE.Vector3(0, 0, 0);
  public yaw = 0; // 0 faces -Z (North)
  public pitch = -0.18;
  public isFirstPerson = false;
  public cameraDistance = 5.6;
  public travelMode: TravelMode = 'walk';

  private readonly human: HumanParts;
  private readonly bike: BicycleParts;
  private readonly ufo: UfoParts;
  private readonly car: CarParts;
  private readonly terrain: TerrainSystem;
  private readonly collision: CollisionGrid;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;

  private velocityY = 0;
  private walkVelX = 0;
  private walkVelZ = 0;
  private bikeSpeed = 0;
  private carSpeed = 0;
  private smoothSteer = 0;
  private ufoTiltPitch = 0;
  private ufoTiltRoll = 0;
  private droneAlt = 38;
  private nightGlowLevel = 0;

  private isGrounded = true;
  private strideTime = 0;
  private pedalTime = 0;
  private hoverClock = 0;
  private charHeading = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private inputLocked = false;
  private movingOnGround = false;
  private sprinting = false;
  private currentSpeedMs = 0;

  private readonly keys = new Set<string>();
  private virtualForward = 0;
  private virtualRight = 0;
  private virtualAscend = 0;
  private activeTouchId: number | null = null;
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

    this.human = buildHumanModel();
    this.bike = buildBicycleModel();
    this.human.root.add(this.bike.bikeGroup);
    scene.add(this.human.root);

    this.ufo = buildUfoModel();
    scene.add(this.ufo.ufoGroup);

    this.car = buildCarModel();
    scene.add(this.car.carGroup);

    this.bindEvents();
  }

  private clearInputs(): void {
    this.keys.clear();
    this.virtualForward = 0;
    this.virtualRight = 0;
    this.virtualAscend = 0;
    this.isDragging = false;
    this.activeTouchId = null;
  }

  public setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    if (locked) {
      this.clearInputs();
      if (document.pointerLockElement === this.domElement) {
        document.exitPointerLock();
      }
    }
  }

  public setVirtualInput(forward: number, right: number, ascend: number): void {
    this.virtualForward = THREE.MathUtils.clamp(forward, -1, 1);
    this.virtualRight = THREE.MathUtils.clamp(right, -1, 1);
    this.virtualAscend = THREE.MathUtils.clamp(ascend, -1, 1);
  }

  private syncVisibility(): void {
    const showHuman =
      (this.travelMode === 'walk' || this.travelMode === 'bike') && !this.isFirstPerson;
    this.human.root.visible = showHuman;
    this.bike.bikeGroup.visible = this.travelMode === 'bike' && !this.isFirstPerson;
    this.human.helmetGroup.visible = this.travelMode === 'bike';
    this.ufo.ufoGroup.visible = this.travelMode === 'drone' && !this.isFirstPerson;
    this.car.carGroup.visible = this.travelMode === 'car' && !this.isFirstPerson;
  }

  public setTravelMode(mode: TravelMode): void {
    const prev = this.travelMode;
    this.travelMode = mode;
    this.bikeSpeed = 0;
    this.carSpeed = 0;
    this.walkVelX = 0;
    this.walkVelZ = 0;
    this.smoothSteer = 0;

    if (mode === 'drone') {
      const ground = this.terrain.getHeightAt(this.position.x, this.position.z);
      this.droneAlt = Math.max(ground + 24, this.position.y + 18);
      this.position.y = this.droneAlt;
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.15, 0.45);
      if (prev !== 'drone') {
        this.pitch = -0.28;
      }
      this.ufoTiltPitch = 0;
      this.ufoTiltRoll = 0;
    } else {
      const radius = mode === 'car' ? 1.65 : mode === 'bike' ? 0.72 : 0.55;
      const clamped = this.terrain.clampToMarkowa(this.position.x, this.position.z, 6.0);
      const resolved = this.collision.resolveCircle(clamped.x, clamped.z, radius);
      const ground = this.terrain.getWalkableHeightAt(resolved.x, resolved.z) + 0.02;
      this.position.set(resolved.x, ground, resolved.z);
      this.velocityY = 0;
      this.isGrounded = true;
      this.human.bodyGroup.position.set(0, 0, 0);
      this.human.bodyGroup.rotation.set(0, 0, 0);
      this.human.headGroup.rotation.set(0, 0, 0);
      this.human.leftFootPivot.rotation.set(0, 0, 0);
      this.human.rightFootPivot.rotation.set(0, 0, 0);
      this.human.root.position.copy(this.position);
      this.human.root.rotation.set(0, this.charHeading, 0);
      this.car.carGroup.position.copy(this.position);
      this.car.carGroup.rotation.set(0, this.charHeading, 0);
    }

    this.camInitialized = false;
    this.syncVisibility();
  }

  public setNightGlow(intensity: number): void {
    this.nightGlowLevel = intensity;
    this.bike.headlightMat.emissiveIntensity = 0.35 + intensity * 2.8;
    this.car.headlightMat.emissiveIntensity = 0.35 + intensity * 3.0;
    this.car.headlightBeam.intensity = intensity * 14.0;
    this.ufo.beamMat.opacity = 0.12 + intensity * 0.18;
    this.ufo.engineMat.emissiveIntensity = 1.4 + intensity * 1.4;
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
    this.camInitialized = false;
    this.syncVisibility();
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
      this.pitch = THREE.MathUtils.clamp(Math.atan2(toY, horiz), -1.15, 0.4);
      this.charHeading = this.yaw;
      this.velocityY = 0;
      this.bikeSpeed = 0;
      this.carSpeed = 0;
      this.camInitialized = false;
      this.ufo.ufoGroup.position.copy(this.position);
      this.ufo.ufoGroup.rotation.set(0, this.charHeading, 0);
      return;
    }

    const radius = this.travelMode === 'car' ? 1.65 : 0.6;
    const clamped = this.terrain.clampToMarkowa(x, z, 6.0);
    const resolved = this.collision.resolveCircle(clamped.x, clamped.z, radius);
    const y = this.terrain.getWalkableHeightAt(resolved.x, resolved.z) + 0.02;
    this.position.set(resolved.x, y, resolved.z);
    this.droneAlt = y + 32;
    this.yaw = facingYaw;
    this.charHeading = facingYaw;
    this.velocityY = 0;
    this.walkVelX = 0;
    this.walkVelZ = 0;
    this.bikeSpeed = 0;
    this.carSpeed = 0;
    this.isGrounded = true;
    this.human.root.position.copy(this.position);
    this.human.root.rotation.set(0, this.charHeading, 0);
    this.car.carGroup.position.copy(this.position);
    this.car.carGroup.rotation.set(0, this.charHeading, 0);
    this.camInitialized = false;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.clearInputs();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearInputs();
    });

    document.addEventListener('pointerlockchange', () => {
      this.clearInputs();
    });

    window.addEventListener('contextmenu', (e) => {
      if (e.target !== this.domElement) {
        this.clearInputs();
      }
    });

    this.domElement.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.keys.clear();
      this.virtualForward = 0;
      this.virtualRight = 0;
      this.virtualAscend = 0;
    });

    this.domElement.addEventListener('mousedown', (e) => {
      if (this.inputLocked || (e.button !== 0 && e.button !== 2)) return;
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
          -1.2,
          0.75
        );
      } else if (this.isDragging) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.yaw -= dx * 0.005;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.004, -1.2, 0.75);
      }
    });

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        if (this.inputLocked || this.isFirstPerson) return;
        const maxDist = this.travelMode === 'drone' ? 24.0 : 14.0;
        this.cameraDistance = THREE.MathUtils.clamp(
          this.cameraDistance + e.deltaY * 0.005,
          2.6,
          maxDist
        );
      },
      { passive: true }
    );

    // Single-finger touch camera orbit (mobile / tablet)
    this.domElement.addEventListener(
      'touchstart',
      (e) => {
        if (this.inputLocked || e.touches.length !== 1) return;
        const t = e.touches[0];
        this.activeTouchId = t.identifier;
        this.lastPointerX = t.clientX;
        this.lastPointerY = t.clientY;
      },
      { passive: true }
    );
    this.domElement.addEventListener(
      'touchmove',
      (e) => {
        if (this.inputLocked || this.activeTouchId === null) return;
        for (let i = 0; i < e.touches.length; i++) {
          const t = e.touches[i];
          if (t.identifier === this.activeTouchId) {
            e.preventDefault();
            const dx = t.clientX - this.lastPointerX;
            const dy = t.clientY - this.lastPointerY;
            this.lastPointerX = t.clientX;
            this.lastPointerY = t.clientY;
            this.yaw -= dx * 0.006;
            this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.005, -1.2, 0.75);
            break;
          }
        }
      },
      { passive: false }
    );
    const endTouch = (e: TouchEvent) => {
      if (this.activeTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.activeTouchId) {
          this.activeTouchId = null;
          break;
        }
      }
    };
    this.domElement.addEventListener('touchend', endTouch, { passive: true });
    this.domElement.addEventListener('touchcancel', endTouch, { passive: true });
  }

  public update(dt: number): void {
    this.hoverClock += dt;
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
      moveForward = THREE.MathUtils.clamp(moveForward + this.virtualForward, -1, 1);
      moveRight = THREE.MathUtils.clamp(moveRight + this.virtualRight, -1, 1);
    }

    this.sprinting =
      !this.inputLocked &&
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));

    if (this.travelMode === 'drone') {
      this.updateDrone(dt, moveForward, moveRight);
      return;
    }

    if (this.travelMode === 'car') {
      this.updateCar(dt, moveForward, moveRight);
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
    const isInput = moveForward !== 0 || moveRight !== 0;
    const targetSpeed = this.sprinting ? 13.5 : 5.2;

    let targetVX = 0;
    let targetVZ = 0;
    if (isInput) {
      const len = Math.hypot(moveForward, moveRight);
      const nf = moveForward / len;
      const nr = moveRight / len;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      targetVX = (fwdX * nf + rightX * nr) * targetSpeed;
      targetVZ = (fwdZ * nf + rightZ * nr) * targetSpeed;
    }

    const accel = isInput ? 12.0 : 14.0;
    const blend = Math.min(1, dt * accel);
    this.walkVelX = THREE.MathUtils.lerp(this.walkVelX, targetVX, blend);
    this.walkVelZ = THREE.MathUtils.lerp(this.walkVelZ, targetVZ, blend);

    const speed = Math.hypot(this.walkVelX, this.walkVelZ);
    this.currentSpeedMs = speed > 0.15 ? speed : 0;

    if (speed > 0.08) {
      const resolved = this.collision.resolveCircle(
        this.position.x + this.walkVelX * dt,
        this.position.z + this.walkVelZ * dt,
        0.55
      );
      const clamped = this.terrain.clampToMarkowa(resolved.x, resolved.z, 4.5);
      this.checkBoundaryToast(clamped.hitBoundary);
      this.position.x = clamped.x;
      this.position.z = clamped.z;

      const targetHeading = Math.atan2(-this.walkVelX, -this.walkVelZ);
      let diff = targetHeading - this.charHeading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.charHeading += diff * Math.min(1, dt * 12);
      // Subtle anticipatory head look into turns
      this.human.headGroup.rotation.y = THREE.MathUtils.clamp(diff * 0.4, -0.4, 0.4);
    } else {
      this.human.headGroup.rotation.y = THREE.MathUtils.lerp(
        this.human.headGroup.rotation.y,
        0,
        Math.min(1, dt * 8)
      );
    }

    if (!this.inputLocked && this.keys.has('Space') && this.isGrounded) {
      this.velocityY = 7.4;
      this.isGrounded = false;
    }

    const groundY = this.terrain.getWalkableHeightAt(this.position.x, this.position.z) + 0.02;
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

    const isMoving = speed > 0.35;
    this.movingOnGround = isMoving && this.isGrounded;
    this.animateWalk(dt, speed);

    this.human.root.position.copy(this.position);
    this.human.root.rotation.set(0, this.isFirstPerson ? this.yaw : this.charHeading, 0);
    this.updateFollowCamera(dt, 1.55, this.cameraDistance);
  }

  private updateBike(dt: number, moveForward: number, moveRight: number): void {
    const maxBike = this.sprinting ? 24.0 : 16.5;
    const braking = !this.inputLocked && (this.keys.has('Space') || moveForward < 0);

    if (moveForward > 0) {
      this.bikeSpeed = Math.min(maxBike, this.bikeSpeed + 18 * dt);
    } else if (!this.inputLocked && this.keys.has('Space')) {
      this.bikeSpeed *= Math.max(0, 1 - 10 * dt);
    } else if (moveForward < 0) {
      this.bikeSpeed = Math.max(-5.5, this.bikeSpeed - 22 * dt);
    } else {
      this.bikeSpeed *= Math.max(0, 1 - 2.6 * dt);
      if (Math.abs(this.bikeSpeed) < 0.15) this.bikeSpeed = 0;
    }

    const targetSteer = -moveRight * 0.42;
    this.smoothSteer = THREE.MathUtils.lerp(this.smoothSteer, targetSteer, Math.min(1, dt * 11));
    this.bike.steerGroup.rotation.y = this.smoothSteer;

    const turnRate = 1.95 * Math.min(1, 0.32 + Math.abs(this.bikeSpeed) / 9);
    if (moveRight !== 0) {
      this.charHeading -= moveRight * turnRate * dt * (this.bikeSpeed >= -0.1 ? 1 : -1);
      if (!this.isDragging && document.pointerLockElement !== this.domElement) {
        this.yaw -= moveRight * turnRate * 0.68 * dt;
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

    const groundY = this.terrain.getWalkableHeightAt(this.position.x, this.position.z);
    const frontGroundY = this.terrain.getWalkableHeightAt(
      this.position.x + fwdX * 0.56,
      this.position.z + fwdZ * 0.56
    );
    const rearGroundY = this.terrain.getWalkableHeightAt(
      this.position.x - fwdX * 0.56,
      this.position.z - fwdZ * 0.56
    );
    const slopePitch = Math.atan2(frontGroundY - rearGroundY, 1.12);
    this.position.y = Math.max(groundY, (frontGroundY + rearGroundY) * 0.5) + 0.02;

    // Spin wheels, crankset & counter-rotate pedals so they stay level
    const wheelRot = (this.bikeSpeed * dt) / 0.35;
    this.bike.frontWheel.rotation.x -= wheelRot;
    this.bike.rearWheel.rotation.x -= wheelRot;
    this.pedalTime += this.bikeSpeed * dt * 1.45;
    this.bike.crankGroup.rotation.x = -this.pedalTime;
    this.bike.leftPedal.rotation.x = this.pedalTime;
    this.bike.rightPedal.rotation.x = this.pedalTime;

    this.bike.taillightMat.emissiveIntensity =
      braking && Math.abs(this.bikeSpeed) > 0.2
        ? 2.4
        : 0.4 + this.nightGlowLevel * 1.4;

    const {
      bodyGroup,
      headGroup,
      leftLegPivot,
      leftShinPivot,
      leftFootPivot,
      rightLegPivot,
      rightShinPivot,
      rightFootPivot,
      leftArmPivot,
      leftForearmPivot,
      rightArmPivot,
      rightForearmPivot,
    } = this.human;

    bodyGroup.position.set(0, 0.16, 0.16);
    bodyGroup.rotation.set(0.36, this.smoothSteer * 0.14, 0);
    headGroup.rotation.set(-0.24, this.smoothSteer * 0.45, 0);

    // Hands gripping turned handlebars
    leftArmPivot.rotation.set(0.86 - this.smoothSteer * 0.22, 0.06, 0);
    rightArmPivot.rotation.set(0.86 + this.smoothSteer * 0.22, -0.06, 0);
    leftForearmPivot.rotation.set(0.32, 0, 0);
    rightForearmPivot.rotation.set(0.32, 0, 0);

    // Pedaling legs synced with crank phase
    const pL = Math.sin(this.pedalTime);
    const pR = Math.sin(this.pedalTime + Math.PI);
    leftLegPivot.rotation.x = 0.88 + pL * 0.42;
    leftShinPivot.rotation.x = -1.08 - pL * 0.34;
    leftFootPivot.rotation.x = 0.22 - pL * 0.12;
    rightLegPivot.rotation.x = 0.88 + pR * 0.42;
    rightShinPivot.rotation.x = -1.08 - pR * 0.34;
    rightFootPivot.rotation.x = 0.22 - pR * 0.12;

    this.human.root.position.copy(this.position);
    const bankAngle =
      moveRight * -0.18 * Math.min(1, Math.abs(this.bikeSpeed) / 11);
    this.human.root.rotation.set(slopePitch, this.charHeading, bankAngle);
    this.updateFollowCamera(dt, 1.5, Math.max(4.4, this.cameraDistance));
  }

  private updateDrone(dt: number, moveForward: number, moveRight: number): void {
    const speed = this.sprinting ? 78.0 : 38.0;
    const isMoving = moveForward !== 0 || moveRight !== 0;
    this.movingOnGround = false;

    let asc = 0;
    if (!this.inputLocked) {
      if (this.keys.has('Space')) asc += 1;
      if (this.keys.has('KeyC') || this.keys.has('ControlLeft')) asc -= 1;
      asc = THREE.MathUtils.clamp(asc + this.virtualAscend, -1, 1);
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
    this.droneAlt = THREE.MathUtils.clamp(this.droneAlt, groundY + 4.5, groundY + 280);
    this.position.y = this.droneAlt;

    // Animate UFO saucer, glowing ring, and alien pilot inside dome
    this.ufo.lightRing.rotation.y += dt * 1.9;
    this.ufo.alienGroup.rotation.y = Math.sin(this.hoverClock * 1.3) * 0.28;
    this.ufo.alienGroup.position.y = 0.28 + Math.sin(this.hoverClock * 3.1) * 0.025;

    const targetTiltPitch = -moveForward * (this.sprinting ? 0.22 : 0.14);
    const targetTiltRoll = -moveRight * (this.sprinting ? 0.24 : 0.15);
    this.ufoTiltPitch = THREE.MathUtils.lerp(this.ufoTiltPitch, targetTiltPitch, Math.min(1, dt * 8));
    this.ufoTiltRoll = THREE.MathUtils.lerp(this.ufoTiltRoll, targetTiltRoll, Math.min(1, dt * 8));

    const hoverY = this.droneAlt + Math.sin(this.hoverClock * 2.4) * 0.16;
    this.ufo.ufoGroup.position.set(this.position.x, hoverY, this.position.z);
    this.ufo.ufoGroup.rotation.order = 'YXZ';
    this.ufo.ufoGroup.rotation.set(this.ufoTiltPitch, this.yaw, this.ufoTiltRoll);

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);

    if (this.isFirstPerson) {
      const horiz = Math.cos(this.pitch) * 18;
      const lookY = this.droneAlt + Math.sin(this.pitch) * 18;
      this.camera.position.copy(this.position);
      this.camera.lookAt(
        this.position.x + fwdX * horiz,
        lookY,
        this.position.z + fwdZ * horiz
      );
      return;
    }

    const ufoCamDist = Math.max(7.8, this.cameraDistance + 2.4);
    const horizDist = Math.cos(this.pitch) * ufoCamDist;
    const vertOff = -Math.sin(this.pitch) * ufoCamDist + 1.9;
    const desiredX = this.position.x - fwdX * horizDist;
    const desiredZ = this.position.z - fwdZ * horizDist;
    const desiredGround = this.terrain.getHeightAt(desiredX, desiredZ);
    const desiredY = Math.max(desiredGround + 1.4, hoverY + vertOff);

    const targetLookX = this.position.x + fwdX * 2.5;
    const targetLookY = hoverY + 0.35 + Math.sin(this.pitch) * 2.2;
    const targetLookZ = this.position.z + fwdZ * 2.5;

    if (!this.camInitialized) {
      this.smoothCamPos.set(desiredX, desiredY, desiredZ);
      this.smoothLookAt.set(targetLookX, targetLookY, targetLookZ);
      this.camInitialized = true;
    } else {
      const k = Math.min(1, dt * 10);
      this.smoothCamPos.lerp(new THREE.Vector3(desiredX, desiredY, desiredZ), k);
      this.smoothLookAt.lerp(new THREE.Vector3(targetLookX, targetLookY, targetLookZ), k);
    }

    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothLookAt);
  }

  private updateCar(dt: number, moveForward: number, moveRight: number): void {
    const maxCar = this.sprinting ? 26.0 : 16.0; // ~94 km/h sprint / ~58 km/h cruise
    const handbrake = !this.inputLocked && this.keys.has('Space');
    const isBraking = handbrake || (moveForward < 0 && this.carSpeed > 0.25);

    if (handbrake) {
      const sign = Math.sign(this.carSpeed);
      this.carSpeed = Math.max(0, Math.abs(this.carSpeed) - 34 * dt) * sign;
    } else if (moveForward > 0) {
      this.carSpeed = Math.min(maxCar, this.carSpeed + 14.5 * dt);
    } else if (moveForward < 0) {
      const decel = this.carSpeed > 0 ? 28.0 : 9.5;
      this.carSpeed = Math.max(-7.0, this.carSpeed - decel * dt);
    } else {
      this.carSpeed *= Math.max(0, 1 - 1.9 * dt);
      if (Math.abs(this.carSpeed) < 0.12) this.carSpeed = 0;
    }

    // Steer front wheels smoothly
    const targetSteer = -moveRight * 0.44;
    this.smoothSteer = THREE.MathUtils.lerp(this.smoothSteer, targetSteer, Math.min(1, dt * 9));
    this.car.frontLeftSteer.rotation.y = this.smoothSteer;
    this.car.frontRightSteer.rotation.y = this.smoothSteer;

    if (Math.abs(this.carSpeed) > 0.15) {
      const steerFactor = Math.min(1, Math.abs(this.carSpeed) / 6.5);
      const turnDir = this.carSpeed >= 0 ? 1 : -1;
      const dYaw = -moveRight * 1.65 * steerFactor * turnDir * dt;
      this.charHeading += dYaw;
      if (!this.isDragging && document.pointerLockElement !== this.domElement) {
        this.yaw += dYaw * 0.85;
      }
    }

    this.currentSpeedMs = this.carSpeed;
    this.movingOnGround = Math.abs(this.carSpeed) > 0.4;

    const fwdX = -Math.sin(this.charHeading);
    const fwdZ = -Math.cos(this.charHeading);
    const rightX = Math.cos(this.charHeading);
    const rightZ = -Math.sin(this.charHeading);

    if (Math.abs(this.carSpeed) > 0.05) {
      const nextX = this.position.x + fwdX * this.carSpeed * dt;
      const nextZ = this.position.z + fwdZ * this.carSpeed * dt;
      const resolved = this.collision.resolveCircle(nextX, nextZ, 1.65);
      if (Math.hypot(resolved.x - nextX, resolved.z - nextZ) > 0.08) {
        this.carSpeed *= 0.4;
      }
      const clamped = this.terrain.clampToMarkowa(resolved.x, resolved.z, 6.0);
      this.checkBoundaryToast(clamped.hitBoundary);
      this.position.x = clamped.x;
      this.position.z = clamped.z;
    }

    // 4-wheel + center surface sampling for realistic pitch & roll on hills, roads, curbs & bridges
    const centerY = this.terrain.getWalkableHeightAt(this.position.x, this.position.z);
    const yFL = this.terrain.getWalkableHeightAt(
      this.position.x + fwdX * 1.28 - rightX * 0.82,
      this.position.z + fwdZ * 1.28 - rightZ * 0.82
    );
    const yFR = this.terrain.getWalkableHeightAt(
      this.position.x + fwdX * 1.28 + rightX * 0.82,
      this.position.z + fwdZ * 1.28 + rightZ * 0.82
    );
    const yRL = this.terrain.getWalkableHeightAt(
      this.position.x - fwdX * 1.24 - rightX * 0.82,
      this.position.z - fwdZ * 1.24 - rightZ * 0.82
    );
    const yRR = this.terrain.getWalkableHeightAt(
      this.position.x - fwdX * 1.24 + rightX * 0.82,
      this.position.z - fwdZ * 1.24 + rightZ * 0.82
    );

    const avgY = (yFL + yFR + yRL + yRR) * 0.25;
    const terrainPitch = Math.atan2((yFL + yFR) * 0.5 - (yRL + yRR) * 0.5, 2.52);
    const terrainRoll = Math.atan2((yFL + yRL) * 0.5 - (yFR + yRR) * 0.5, 1.64);
    const bodyCornerRoll = -moveRight * 0.045 * Math.min(1, Math.abs(this.carSpeed) / 14);

    this.position.y = Math.max(avgY, centerY) + 0.02;
    this.car.carGroup.position.copy(this.position);
    this.car.carGroup.rotation.order = 'YXZ';
    this.car.carGroup.rotation.set(terrainPitch, this.charHeading, terrainRoll);
    this.car.chassisGroup.rotation.z = THREE.MathUtils.lerp(
      this.car.chassisGroup.rotation.z,
      bodyCornerRoll,
      Math.min(1, dt * 8)
    );

    // Roll all 4 wheels (radius = 0.34m)
    const wheelDelta = (this.carSpeed * dt) / 0.34;
    this.car.frontLeftWheel.rotation.x -= wheelDelta;
    this.car.frontRightWheel.rotation.x -= wheelDelta;
    this.car.rearLeftWheel.rotation.x -= wheelDelta;
    this.car.rearRightWheel.rotation.x -= wheelDelta;

    // Brake & reverse lights
    this.car.brakeLightMat.emissiveIntensity = isBraking
      ? 2.8
      : 0.35 + this.nightGlowLevel * 1.1;
    this.car.reverseLightMat.emissiveIntensity = this.carSpeed < -0.25 ? 2.4 : 0.0;

    if (this.isFirstPerson) {
      const eyeY = this.position.y + 1.38;
      const camX = this.position.x + fwdX * 0.35;
      const camZ = this.position.z + fwdZ * 0.35;
      const lookFwdX = -Math.sin(this.yaw);
      const lookFwdZ = -Math.cos(this.yaw);
      const horiz = Math.cos(this.pitch) * 12;
      this.camera.position.set(camX, eyeY, camZ);
      this.camera.lookAt(
        camX + lookFwdX * horiz,
        eyeY + Math.sin(this.pitch) * 12,
        camZ + lookFwdZ * horiz
      );
      return;
    }

    this.updateFollowCamera(dt, 1.45, Math.max(7.4, this.cameraDistance + 1.8));
  }

  private animateWalk(dt: number, speed: number): void {
    const {
      bodyGroup,
      leftLegPivot,
      leftShinPivot,
      leftFootPivot,
      rightLegPivot,
      rightShinPivot,
      rightFootPivot,
      leftArmPivot,
      leftForearmPivot,
      rightArmPivot,
      rightForearmPivot,
    } = this.human;

    bodyGroup.position.x = 0;
    bodyGroup.position.z = 0;

    if (!this.isGrounded) {
      leftLegPivot.rotation.x = 0.35;
      leftShinPivot.rotation.x = -0.55;
      leftFootPivot.rotation.x = 0.2;
      rightLegPivot.rotation.x = -0.25;
      rightShinPivot.rotation.x = -0.35;
      rightFootPivot.rotation.x = 0.15;
      leftArmPivot.rotation.x = -0.45;
      leftForearmPivot.rotation.x = 0.55;
      rightArmPivot.rotation.x = -0.45;
      rightForearmPivot.rotation.x = 0.55;
      bodyGroup.rotation.x = 0.06;
      return;
    }

    if (speed > 0.35) {
      const fastRatio = THREE.MathUtils.clamp((speed - 5.2) / 8.0, 0, 1);
      const freq = THREE.MathUtils.lerp(7.6, 12.2, fastRatio);
      const amp = THREE.MathUtils.lerp(0.52, 0.78, fastRatio);
      const kneeAmp = THREE.MathUtils.lerp(0.65, 1.0, fastRatio);
      this.strideTime += dt * freq;
      const s = Math.sin(this.strideTime);
      const c = Math.cos(this.strideTime);

      leftLegPivot.rotation.x = s * amp;
      rightLegPivot.rotation.x = -s * amp;
      leftShinPivot.rotation.x = -Math.max(0, -c) * kneeAmp - 0.08;
      rightShinPivot.rotation.x = -Math.max(0, c) * kneeAmp - 0.08;
      leftFootPivot.rotation.x = -s * 0.22;
      rightFootPivot.rotation.x = s * 0.22;

      leftArmPivot.rotation.x = -s * amp * 0.78;
      rightArmPivot.rotation.x = s * amp * 0.78;
      leftForearmPivot.rotation.x = THREE.MathUtils.lerp(0.38, 0.85, fastRatio) + Math.max(0, -s) * 0.25;
      rightForearmPivot.rotation.x = THREE.MathUtils.lerp(0.38, 0.85, fastRatio) + Math.max(0, s) * 0.25;

      bodyGroup.position.y = Math.abs(c) * THREE.MathUtils.lerp(0.038, 0.07, fastRatio);
      bodyGroup.rotation.x = THREE.MathUtils.lerp(0.04, 0.14, fastRatio);
      bodyGroup.rotation.y = s * THREE.MathUtils.lerp(0.045, 0.08, fastRatio);
    } else {
      const idleBreath = this.hoverClock * 2.2;
      const lerp = Math.min(1, dt * 10);
      leftLegPivot.rotation.x *= 1 - lerp;
      rightLegPivot.rotation.x *= 1 - lerp;
      leftShinPivot.rotation.x *= 1 - lerp;
      rightShinPivot.rotation.x *= 1 - lerp;
      leftFootPivot.rotation.x *= 1 - lerp;
      rightFootPivot.rotation.x *= 1 - lerp;
      leftArmPivot.rotation.x *= 1 - lerp;
      rightArmPivot.rotation.x *= 1 - lerp;
      leftForearmPivot.rotation.x = THREE.MathUtils.lerp(leftForearmPivot.rotation.x, 0.16, lerp);
      rightForearmPivot.rotation.x = THREE.MathUtils.lerp(rightForearmPivot.rotation.x, 0.16, lerp);
      bodyGroup.rotation.x *= 1 - lerp;
      bodyGroup.rotation.y *= 1 - lerp;
      bodyGroup.position.y = Math.sin(idleBreath) * 0.012;
    }
  }

  private updateFollowCamera(dt: number, lookHeight: number, dist: number): void {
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

    const horizDist = Math.cos(this.pitch) * dist;
    const vertOff = -Math.sin(this.pitch) * dist + 1.75;

    const desiredX = this.position.x - fwdX * horizDist;
    const desiredZ = this.position.z - fwdZ * horizDist;
    const desiredGround = this.terrain.getHeightAt(desiredX, desiredZ);
    const desiredY = Math.max(desiredGround + 0.75, this.position.y + vertOff);

    const targetLookX = this.position.x + fwdX * 1.2;
    const targetLookY = this.position.y + lookHeight;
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
