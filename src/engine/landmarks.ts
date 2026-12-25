import * as THREE from 'three';
import { MarkowaData } from '../types';
import { CollisionGrid } from './buildings';
import { EngineUniforms } from './light';
import { createNearMaterial } from './shaders';
import { TerrainEngine } from './terrain';
import { ModelBuildResult, ModelContext, ModelExclusion } from './models/shared';
import { buildChurchAndChapels } from './models/churchAndChapels';
import { buildUlmaComplex } from './models/ulmaComplex';
import { buildSkansenVillage } from './models/skansenVillage';
import { buildCivicCenter } from './models/civicCenter';
import { buildSchoolsAndSports } from './models/schoolsAndSports';
import { buildFireStations } from './models/fireStations';
import { buildShopsAndServices } from './models/shopsAndServices';
import { buildBakeriesAndHeritage } from './models/bakeriesAndHeritage';

/**
 * Orchestrates all 8 photo-researched architectural 3D modules across Markowa:
 * 1. Church of St. Dorota, Plebania & wayside chapels
 * 2. Ulma Family Museum, Sad Pamięci & Cmentarz Parafialny
 * 3. Skansen — Zagroda Muzeum Wsi Markowa
 * 4. Urząd Gminy, Poczta Polska, Dom Ludowy / CKGM, clinics & Bank Spółdzielczy
 * 5. All 3 schools, gymnasium & Orlik 2012 sports complex
 * 6. OSP Markowa KSRG & OSP Markowa 2 fire stations
 * 7. Commercial hubs (Biedronka, Delikatesy Centrum, Pasaż, GS, Farmer, Agro-Mix, Ogro-Bud, Ewa)
 * 8. Both bakeries & 6 bespoke vernacular houses in the central opening vista
 */
export class LandmarksEngine {
  public readonly group = new THREE.Group();
  public readonly exclusions: ModelExclusion[] = [];

  private updaters: ((dt: number, elapsed: number) => void)[] = [];
  private waypointGroup = new THREE.Group();
  private waypointCore: THREE.Mesh | null = null;
  private waypointOuter: THREE.Mesh | null = null;
  private waypointRings: THREE.Mesh[] = [];

  constructor(
    data: MarkowaData,
    terrain: TerrainEngine,
    collision: CollisionGrid,
    uniforms: EngineUniforms
  ) {
    const ctx: ModelContext = { data, terrain, collision, uniforms };

    const builders: (() => ModelBuildResult)[] = [
      () => buildChurchAndChapels(ctx),
      () => buildUlmaComplex(ctx),
      () => buildSkansenVillage(ctx),
      () => buildCivicCenter(ctx),
      () => buildSchoolsAndSports(ctx),
      () => buildFireStations(ctx),
      () => buildShopsAndServices(ctx),
      () => buildBakeriesAndHeritage(ctx),
    ];

    for (const run of builders) {
      const result = run();
      this.group.add(result.group);
      this.exclusions.push(...result.exclusions);
      if (result.update) this.updaters.push(result.update);
    }

    this.buildWaypointBeam(uniforms);
  }

  public setWaypointCoords(x: number | null, z: number | null, terrain: TerrainEngine): void {
    if (x === null || z === null || !Number.isFinite(x) || !Number.isFinite(z)) {
      this.waypointGroup.visible = false;
      return;
    }
    const y = terrain.getWalkableHeightAt(x, z);
    this.waypointGroup.position.set(x, y, z);
    this.waypointGroup.visible = true;
  }

  public update(dt: number, elapsed: number): void {
    for (const fn of this.updaters) {
      fn(dt, elapsed);
    }
    if (this.waypointGroup.visible) {
      if (this.waypointOuter) this.waypointOuter.rotation.y = elapsed * 0.35;
      if (this.waypointCore) {
        const s = 0.92 + 0.1 * Math.sin(elapsed * 2.2);
        this.waypointCore.scale.set(s, 1, s);
      }
      this.waypointRings.forEach((ring, i) => {
        const pulse = 1 + 0.08 * Math.sin(elapsed * 2.4 + i * 1.6);
        ring.scale.set(pulse, 1, pulse);
      });
    }
  }

  private buildWaypointBeam(uniforms: EngineUniforms): void {
    this.waypointGroup.visible = false;

    const outerMat = createNearMaterial(7, 0xe8b948, uniforms, { opacity: 0.16, doubleSide: true });
    outerMat.depthWrite = false;
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.62, 130, 16, 1, true), outerMat);
    outer.position.y = 65;
    this.waypointGroup.add(outer);
    this.waypointOuter = outer;

    const coreMat = createNearMaterial(7, 0xf6d475, uniforms, { opacity: 0.34, doubleSide: true });
    coreMat.depthWrite = false;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 120, 12, 1, true), coreMat);
    core.position.y = 60;
    this.waypointGroup.add(core);
    this.waypointCore = core;

    const ringMat = createNearMaterial(7, 0xf0c251, uniforms, { opacity: 0.52, doubleSide: true });
    ringMat.depthWrite = false;
    for (const [inner, rOut, y] of [
      [1.05, 1.38, 0.18],
      [1.95, 2.18, 0.16],
    ] as [number, number, number][]) {
      const ringGeom = new THREE.RingGeometry(inner, rOut, 28);
      ringGeom.rotateX(-Math.PI * 0.5);
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.position.y = y;
      this.waypointGroup.add(ring);
      this.waypointRings.push(ring);
    }

    this.group.add(this.waypointGroup);
  }
}
