import * as THREE from 'three';
import { TerrainEngine } from './terrain';

const MIN_DISTANCE = 28;
const MAX_DISTANCE = 1900;
const MIN_PITCH = 0.1;
const MAX_PITCH = 1.42;
const MIN_GROUND_CLEARANCE = 4.0;
const ORBIT_SENSITIVITY = 0.0052;
const TOUCH_ORBIT_SENSITIVITY = 0.0062;
const WHEEL_ZOOM_SENSITIVITY = 0.0012;
const DAMP_RATE = 8.5;

type DragMode = 'none' | 'orbit' | 'pan';

function normalizeAngleDelta(current: number, target: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff;
}

export class OrbitCamera {
  public readonly target = new THREE.Vector3();
  public distance = 340;
  public yaw = -0.68;
  public pitch = 0.42;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLCanvasElement;
  private readonly terrain: TerrainEngine;

  private readonly desiredTarget = new THREE.Vector3();
  private desiredDistance = 340;
  private desiredYaw = -0.68;
  private desiredPitch = 0.42;

  private enabled = true;
  private dragMode: DragMode = 'none';
  private lastX = 0;
  private lastY = 0;
  private pinchDist = 0;

  private readonly onMouseDown: (e: MouseEvent) => void;
  private readonly onMouseMove: (e: MouseEvent) => void;
  private readonly onMouseUp: () => void;
  private readonly onWheel: (e: WheelEvent) => void;
  private readonly onContextMenu: (e: MouseEvent) => void;
  private readonly onTouchStart: (e: TouchEvent) => void;
  private readonly onTouchMove: (e: TouchEvent) => void;
  private readonly onTouchEnd: (e: TouchEvent) => void;
  private readonly onBlur: () => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    canvas: HTMLCanvasElement,
    terrain: TerrainEngine
  ) {
    this.camera = camera;
    this.canvas = canvas;
    this.terrain = terrain;

    const startY = this.terrain.getHeightAt(0, 0);
    this.target.set(0, startY, 0);
    this.desiredTarget.copy(this.target);

    this.onMouseDown = (e: MouseEvent) => {
      if (!this.enabled) return;
      if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
        this.dragMode = 'pan';
        e.preventDefault();
      } else if (e.button === 0) {
        this.dragMode = 'orbit';
      } else {
        return;
      }
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };

    this.onMouseMove = (e: MouseEvent) => {
      if (!this.enabled || this.dragMode === 'none') return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      if (this.dragMode === 'orbit') {
        this.desiredYaw -= dx * ORBIT_SENSITIVITY;
        this.desiredPitch = THREE.MathUtils.clamp(
          this.desiredPitch + dy * ORBIT_SENSITIVITY,
          MIN_PITCH,
          MAX_PITCH
        );
      } else if (this.dragMode === 'pan') {
        this.panByPixels(dx, dy);
      }
    };

    this.onMouseUp = () => {
      this.dragMode = 'none';
    };

    this.onWheel = (e: WheelEvent) => {
      if (!this.enabled) return;
      e.preventDefault();
      const delta = THREE.MathUtils.clamp(e.deltaY, -240, 240);
      const factor = Math.exp(delta * WHEEL_ZOOM_SENSITIVITY);
      this.zoomBy(factor);
    };

    this.onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    this.onTouchStart = (e: TouchEvent) => {
      if (!this.enabled) return;
      if (e.touches.length === 1) {
        this.dragMode = 'orbit';
        this.lastX = e.touches[0].clientX;
        this.lastY = e.touches[0].clientY;
        this.pinchDist = 0;
      } else if (e.touches.length >= 2) {
        this.dragMode = 'none';
        const dx = e.touches[1].clientX - e.touches[0].clientX;
        const dy = e.touches[1].clientY - e.touches[0].clientY;
        this.pinchDist = Math.hypot(dx, dy);
      }
    };

    this.onTouchMove = (e: TouchEvent) => {
      if (!this.enabled) return;
      if (e.touches.length === 1 && this.dragMode === 'orbit') {
        e.preventDefault();
        const tx = e.touches[0].clientX;
        const ty = e.touches[0].clientY;
        const dx = tx - this.lastX;
        const dy = ty - this.lastY;
        this.lastX = tx;
        this.lastY = ty;
        this.desiredYaw -= dx * TOUCH_ORBIT_SENSITIVITY;
        this.desiredPitch = THREE.MathUtils.clamp(
          this.desiredPitch + dy * TOUCH_ORBIT_SENSITIVITY,
          MIN_PITCH,
          MAX_PITCH
        );
      } else if (e.touches.length >= 2) {
        e.preventDefault();
        const dx = e.touches[1].clientX - e.touches[0].clientX;
        const dy = e.touches[1].clientY - e.touches[0].clientY;
        const d = Math.hypot(dx, dy);
        if (this.pinchDist > 8 && d > 8) {
          this.zoomBy(this.pinchDist / d);
        }
        this.pinchDist = d;
      }
    };

    this.onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        this.dragMode = 'none';
        this.pinchDist = 0;
      } else if (e.touches.length === 1) {
        this.dragMode = 'orbit';
        this.lastX = e.touches[0].clientX;
        this.lastY = e.touches[0].clientY;
        this.pinchDist = 0;
      }
    };

    this.onBlur = () => {
      this.dragMode = 'none';
      this.pinchDist = 0;
    };

    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd);
    this.canvas.addEventListener('touchcancel', this.onTouchEnd);
    window.addEventListener('blur', this.onBlur);

    this.applyCameraTransform();
  }

  private panByPixels(dx: number, dy: number): void {
    const viewScale = Math.max(0.18, this.distance * 0.00118);
    // Horizontal basis derived from camera yaw:
    // camera sits at target + (sin(yaw), cos(yaw)) * horiz
    // forward along ground (from camera toward target) is (-sin(yaw), -cos(yaw))
    // right along ground is (cos(yaw), -sin(yaw))
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const nextX = this.desiredTarget.x + (-rightX * dx + fwdX * dy) * viewScale;
    const nextZ = this.desiredTarget.z + (-rightZ * dx + fwdZ * dy) * viewScale;
    const clamped = this.terrain.clampToMarkowa(nextX, nextZ, 8.0);
    this.desiredTarget.x = clamped.x;
    this.desiredTarget.z = clamped.z;
    this.desiredTarget.y = this.terrain.getHeightAt(clamped.x, clamped.z);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.dragMode = 'none';
      this.pinchDist = 0;
    }
  }

  public flyTo(
    x: number,
    z: number,
    distance?: number,
    yaw?: number,
    pitch?: number,
    instant = false
  ): void {
    this.dragMode = 'none';
    this.pinchDist = 0;

    const clamped = this.terrain.clampToMarkowa(x, z, 6.0);
    const groundY = this.terrain.getHeightAt(clamped.x, clamped.z);
    this.desiredTarget.set(clamped.x, groundY, clamped.z);

    if (distance !== undefined) {
      this.desiredDistance = THREE.MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE);
    }
    if (yaw !== undefined) {
      this.desiredYaw = normalizeAngleDelta(this.yaw, yaw);
    }
    if (pitch !== undefined) {
      this.desiredPitch = THREE.MathUtils.clamp(pitch, MIN_PITCH, MAX_PITCH);
    }

    if (instant) {
      this.target.copy(this.desiredTarget);
      this.distance = this.desiredDistance;
      this.yaw = this.desiredYaw;
      this.pitch = this.desiredPitch;
      if (this.enabled) {
        this.applyCameraTransform();
      }
    }
  }

  public zoomBy(factor: number): void {
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance * factor,
      MIN_DISTANCE,
      MAX_DISTANCE
    );
  }

  private applyCameraTransform(): void {
    const horiz = Math.cos(this.pitch) * this.distance;
    const camX = this.target.x + Math.sin(this.yaw) * horiz;
    const camZ = this.target.z + Math.cos(this.yaw) * horiz;
    const camGround = this.terrain.getHeightAt(camX, camZ);
    const camY = Math.max(
      camGround + MIN_GROUND_CLEARANCE,
      this.target.y + Math.sin(this.pitch) * this.distance
    );
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.target);
  }

  public update(dt: number): void {
    if (!this.enabled) return;

    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    const alpha = 1 - Math.exp(-DAMP_RATE * clampedDt);

    this.desiredTarget.y = this.terrain.getHeightAt(
      this.desiredTarget.x,
      this.desiredTarget.z
    );

    this.target.lerp(this.desiredTarget, alpha);
    this.distance += (this.desiredDistance - this.distance) * alpha;
    this.yaw += (this.desiredYaw - this.yaw) * alpha;
    this.pitch += (this.desiredPitch - this.pitch) * alpha;

    // Keep yaw bounded without interrupting ongoing damping
    if (Math.abs(this.yaw) > Math.PI * 8 && Math.abs(this.desiredYaw - this.yaw) < 0.01) {
      const wrap = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2;
      this.yaw -= wrap;
      this.desiredYaw -= wrap;
    }

    this.applyCameraTransform();
  }

  public dispose(): void {
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    this.canvas.removeEventListener('touchmove', this.onTouchMove);
    this.canvas.removeEventListener('touchend', this.onTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.onTouchEnd);
    window.removeEventListener('blur', this.onBlur);
  }
}
