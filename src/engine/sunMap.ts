import * as THREE from 'three';
import { EngineUniforms } from './light';

/**
 * Dual-map static shadow system (OpenCities architecture — ZERO CSM, zero shader conflicts!):
 * - uFarSunMap (2048x2048, ±2350m × ±1700m): covers entire Markowa village; rebaked only when sun moves.
 * - uNearSunMap (1024x1024, ±175m around focus): razor-sharp shadows (~0.34 m/texel); rebaked only when focus moves >35m or sun moves.
 */
export class VillageSunMap {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly uniforms: EngineUniforms;
  private readonly depthMat: THREE.MeshDepthMaterial;
  private readonly farTarget: THREE.WebGLRenderTarget;
  private readonly farCam: THREE.OrthographicCamera;
  private readonly nearTarget: THREE.WebGLRenderTarget;
  private readonly nearCam: THREE.OrthographicCamera;
  private readonly shadowScene = new THREE.Scene();
  private occluders: THREE.Object3D[] = [];
  private lastNearX = Infinity;
  private lastNearZ = Infinity;

  constructor(
    renderer: THREE.WebGLRenderer,
    uniforms: EngineUniforms,
    isMobile: boolean
  ) {
    this.renderer = renderer;
    this.uniforms = uniforms;
    this.depthMat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    this.shadowScene.overrideMaterial = this.depthMat;

    const farSize = isMobile ? 1024 : 2048;
    const farDepth = new THREE.DepthTexture(farSize, farSize);
    farDepth.type = THREE.UnsignedIntType;
    farDepth.format = THREE.DepthFormat;
    farDepth.minFilter = THREE.NearestFilter;
    farDepth.magFilter = THREE.NearestFilter;
    farDepth.wrapS = THREE.ClampToEdgeWrapping;
    farDepth.wrapT = THREE.ClampToEdgeWrapping;

    this.farTarget = new THREE.WebGLRenderTarget(farSize, farSize, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: farDepth,
    });
    this.farCam = new THREE.OrthographicCamera(-2400, 2400, 1750, -1750, 40, 4600);
    this.uniforms.uFarSunMap.value = farDepth;

    const nearSize = isMobile ? 1024 : 1536;
    const nearDepth = new THREE.DepthTexture(nearSize, nearSize);
    nearDepth.type = THREE.UnsignedIntType;
    nearDepth.format = THREE.DepthFormat;
    nearDepth.minFilter = THREE.NearestFilter;
    nearDepth.magFilter = THREE.NearestFilter;
    nearDepth.wrapS = THREE.ClampToEdgeWrapping;
    nearDepth.wrapT = THREE.ClampToEdgeWrapping;

    this.nearTarget = new THREE.WebGLRenderTarget(nearSize, nearSize, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: nearDepth,
    });
    this.nearCam = new THREE.OrthographicCamera(-175, 175, 175, -175, 20, 950);
    this.uniforms.uNearSunMap.value = nearDepth;
  }

  public setOccluders(occluders: THREE.Object3D[]): void {
    this.occluders = occluders;
  }

  private renderInto(
    scene: THREE.Scene,
    cam: THREE.OrthographicCamera,
    target: THREE.WebGLRenderTarget
  ): void {
    const occluderSet = new Set(this.occluders);
    const savedVis: [THREE.Object3D, boolean][] = [];
    for (const child of scene.children) {
      if (!occluderSet.has(child)) {
        savedVis.push([child, child.visible]);
        child.visible = false;
      }
    }
    const prevTarget = this.renderer.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevFog = scene.fog;
    const prevAutoClear = this.renderer.autoClear;

    try {
      scene.overrideMaterial = this.depthMat;
      scene.fog = null;
      this.renderer.autoClear = true;
      this.renderer.setRenderTarget(target);
      this.renderer.clear(true, true, false);
      this.renderer.render(scene, cam);
    } catch (err) {
      console.warn('SunMap render skipped:', err);
    } finally {
      this.renderer.setRenderTarget(prevTarget);
      this.renderer.autoClear = prevAutoClear;
      scene.overrideMaterial = prevOverride;
      scene.fog = prevFog;
      for (const [obj, v] of savedVis) obj.visible = v;
    }
  }

  public bakeFar(scene: THREE.Scene): void {
    if (this.occluders.length === 0) return;
    const sun = this.uniforms.uSun.value;
    this.farCam.position.copy(sun).multiplyScalar(1950);
    this.farCam.position.y += 40;
    this.farCam.lookAt(0, 40, 0);
    this.farCam.updateMatrixWorld(true);
    this.farCam.updateProjectionMatrix();
    this.uniforms.uFarSunView.value.multiplyMatrices(
      this.farCam.projectionMatrix,
      this.farCam.matrixWorldInverse
    );
    this.renderInto(scene, this.farCam, this.farTarget);
    this.uniforms.uFarSunReady.value = 1.0;
    this.lastNearX = Infinity;
    this.lastNearZ = Infinity;
  }

  public updateNear(scene: THREE.Scene, fx: number, fy: number, fz: number, force = false): void {
    if (this.occluders.length === 0) return;
    const moved = Math.hypot(fx - this.lastNearX, fz - this.lastNearZ);
    if (!force && moved < 38) return;

    this.lastNearX = fx;
    this.lastNearZ = fz;
    const sun = this.uniforms.uSun.value;
    this.nearCam.position.set(fx, fy, fz).addScaledVector(sun, 420);
    this.nearCam.lookAt(fx, fy, fz);
    this.nearCam.updateMatrixWorld(true);
    this.nearCam.updateProjectionMatrix();
    this.uniforms.uNearSunView.value.multiplyMatrices(
      this.nearCam.projectionMatrix,
      this.nearCam.matrixWorldInverse
    );
    this.uniforms.uNearSunCenter.value.set(fx, fz);
    this.renderInto(scene, this.nearCam, this.nearTarget);
    this.uniforms.uNearSunReady.value = 1.0;
  }

  public dispose(): void {
    this.farTarget.dispose();
    this.nearTarget.dispose();
    this.depthMat.dispose();
  }
}
