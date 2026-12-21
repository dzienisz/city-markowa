import * as THREE from 'three';

export interface HumanParts {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  helmetGroup: THREE.Group;
  packGroup: THREE.Group;
  leftLegPivot: THREE.Group;
  leftShinPivot: THREE.Group;
  leftFootPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightShinPivot: THREE.Group;
  rightFootPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
}

export interface BicycleParts {
  bikeGroup: THREE.Group;
  steerGroup: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  crankGroup: THREE.Group;
  leftPedal: THREE.Group;
  rightPedal: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
}

export interface UfoParts {
  ufoGroup: THREE.Group;
  alienGroup: THREE.Group;
  lightRing: THREE.Group;
  beamMesh: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  engineMat: THREE.MeshStandardMaterial;
}

export interface CarParts {
  carGroup: THREE.Group;
  chassisGroup: THREE.Group;
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  frontLeftWheel: THREE.Group;
  frontRightWheel: THREE.Group;
  rearLeftWheel: THREE.Group;
  rearRightWheel: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  headlightBeam: THREE.SpotLight;
}

function makeLicensePlateTexture(plateText: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);

  // EU/PL blue strip on left
  ctx.fillStyle = '#0b4ea2';
  ctx.fillRect(4, 4, 34, 56);
  ctx.fillStyle = '#facc15';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(21 + Math.cos(a) * 8, 22 + Math.sin(a) * 8, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 16px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PL', 21, 52);

  ctx.fillStyle = '#111827';
  ctx.font = '900 34px Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(plateText, 144, 35);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildHumanModel(): HumanParts {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2619, roughness: 0.85 });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xc27762, roughness: 0.6 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x24566e, roughness: 0.72 });
  const jacketAccentMat = new THREE.MeshStandardMaterial({ color: 0x173a4c, roughness: 0.76 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.8 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x3d2817, roughness: 0.75 });
  const buckleMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    metalness: 0.78,
    roughness: 0.28,
  });
  const packMat = new THREE.MeshStandardMaterial({ color: 0xa66e33, roughness: 0.82 });
  const packStrapMat = new THREE.MeshStandardMaterial({ color: 0x4b331d, roughness: 0.86 });
  const bottleMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.3,
    metalness: 0.15,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x253244, roughness: 0.85 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0x1b2432, roughness: 0.88 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x4a2f20, roughness: 0.82 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x1b1917, roughness: 0.94 });
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.25 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x223648, roughness: 0.18 });
  const glintMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.5,
  });

  // Pelvis & belt with brass buckle
  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.15, 6, 12), pantsMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.position.y = 0.89;
  pelvis.castShadow = true;
  bodyGroup.add(pelvis);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.156, 0.048, 16), beltMat);
  belt.scale.set(1.06, 1, 0.74);
  belt.position.y = 0.945;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.052, 0.025), buckleMat);
  buckle.position.set(0, 0.945, -0.122);
  bodyGroup.add(belt, buckle);

  // Sculpted torso jacket with zipper, front shirt V-collar, folded hood, and pockets
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.152, 0.52, 16), jacketMat);
  torso.scale.set(1.08, 1.0, 0.72);
  torso.position.y = 1.19;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const chestV = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.01, 0.14, 6), shirtMat);
  chestV.scale.set(1.1, 1, 0.3);
  chestV.position.set(0, 1.38, -0.125);
  bodyGroup.add(chestV);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.032, 8, 16), jacketAccentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.44;
  const hood = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.14, 6, 10), jacketAccentMat);
  hood.rotation.z = Math.PI / 2;
  hood.scale.set(0.85, 1, 0.7);
  hood.position.set(0, 1.42, 0.12);
  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.44, 0.016), buckleMat);
  zipper.position.set(0, 1.18, -0.136);
  bodyGroup.add(collar, hood, zipper);

  for (const side of [-1, 1]) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.025), jacketAccentMat);
    pocket.position.set(side * 0.105, 1.05, -0.115);
    pocket.rotation.y = side * -0.25;
    bodyGroup.add(pocket);
  }

  // Hiking backpack with straps, lid, water bottle & reflective strip
  const packGroup = new THREE.Group();
  const packBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.24, 6, 12), packMat);
  packBody.scale.set(1.12, 1.0, 0.68);
  packBody.position.set(0, 1.19, 0.17);
  packBody.castShadow = true;
  const packLid = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.14, 6, 10), jacketAccentMat);
  packLid.rotation.z = Math.PI / 2;
  packLid.position.set(0, 1.33, 0.17);
  const reflector = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.026, 0.018),
    new THREE.MeshStandardMaterial({ color: 0xe5e7eb, emissive: 0x94a3b8, emissiveIntensity: 0.2 })
  );
  reflector.position.set(0, 1.13, 0.258);
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.14, 8), bottleMat);
  bottle.position.set(0.145, 1.14, 0.17);
  packGroup.add(packBody, packLid, reflector, bottle);

  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.36, 0.03), packStrapMat);
    strap.position.set(side * 0.11, 1.24, -0.115);
    strap.rotation.x = 0.08;
    const strapTop = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.03, 0.26), packStrapMat);
    strapTop.position.set(side * 0.11, 1.43, 0.01);
    packGroup.add(strap, strapTop);
  }
  bodyGroup.add(packGroup);

  // Neck & sculpted head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.1, 10), skinMat);
  neck.position.y = 1.49;
  bodyGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.64;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.122, 20, 16), skinMat);
  head.scale.set(0.92, 1.07, 0.96);
  head.castShadow = true;
  headGroup.add(head);

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), skinMat);
    ear.scale.set(0.55, 1.1, 0.75);
    ear.position.set(side * 0.112, -0.005, 0.005);
    headGroup.add(ear);
  }

  // Layered hair (top, bangs, sideburns, back)
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.128, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairTop.scale.set(0.94, 1.04, 0.98);
  hairTop.rotation.x = 0.16;
  hairTop.position.set(0, 0.015, 0.01);
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.106, 12, 10), hairMat);
  hairBack.scale.set(0.92, 0.96, 0.74);
  hairBack.position.set(0, -0.01, 0.045);
  const bangs = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.09, 4, 8), hairMat);
  bangs.rotation.z = Math.PI / 2;
  bangs.rotation.y = 0.15;
  bangs.position.set(-0.01, 0.088, -0.082);
  headGroup.add(hairTop, hairBack, bangs);

  // Face features: nose, smile, detailed eyes + eyebrows
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), skinMat);
  nose.scale.set(0.8, 1.15, 1.3);
  nose.position.set(0, -0.01, -0.119);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 5, 10, Math.PI), lipMat);
  mouth.rotation.x = Math.PI;
  mouth.position.set(0, -0.044, -0.108);
  headGroup.add(nose, mouth);

  for (const side of [-1, 1]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), scleraMat);
    sclera.position.set(side * 0.042, 0.016, -0.104);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), irisMat);
    iris.position.set(side * 0.042, 0.016, -0.115);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), glintMat);
    glint.position.set(side * 0.045, 0.02, -0.123);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.028, 4, 6), hairMat);
    brow.rotation.z = Math.PI / 2 + side * -0.1;
    brow.position.set(side * 0.042, 0.042, -0.11);
    headGroup.add(sclera, iris, glint, brow);
  }

  // Toggleable cycling helmet
  const helmetGroup = new THREE.Group();
  const helmetShellMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    roughness: 0.35,
    metalness: 0.18,
  });
  const helmetShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    helmetShellMat
  );
  helmetShell.scale.set(0.95, 0.92, 1.06);
  helmetShell.position.set(0, 0.032, 0);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.018, 0.075), jacketAccentMat);
  visor.position.set(0, 0.068, -0.135);
  visor.rotation.x = 0.2;
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.12, 0.016), jacketAccentMat);
  strapL.position.set(-0.095, -0.02, -0.03);
  const strapR = strapL.clone();
  strapR.position.x = 0.095;
  helmetGroup.add(helmetShell, visor, strapL, strapR);
  helmetGroup.visible = false;
  headGroup.add(helmetGroup);

  const makeLeg = (
    xOff: number
  ): { hipPivot: THREE.Group; shinPivot: THREE.Group; footPivot: THREE.Group } => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(xOff, 0.87, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.27, 6, 10), pantsMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    hipPivot.add(thigh);

    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.41, 0);
    hipPivot.add(shinPivot);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), pantsMat);
    shinPivot.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.26, 6, 10), pantsMat);
    shin.position.y = -0.19;
    shin.castShadow = true;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.04, 10), cuffMat);
    cuff.position.y = -0.34;
    shinPivot.add(shin, cuff);

    const footPivot = new THREE.Group();
    footPivot.position.set(0, -0.39, 0);
    shinPivot.add(footPivot);

    const bootUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.115, 6, 10), shoeMat);
    bootUpper.rotation.x = Math.PI / 2;
    bootUpper.position.set(0, -0.025, -0.048);
    bootUpper.castShadow = true;
    const bootSole = new THREE.Mesh(new THREE.CapsuleGeometry(0.061, 0.12, 4, 8), soleMat);
    bootSole.rotation.x = Math.PI / 2;
    bootSole.scale.set(1.0, 1.0, 0.42);
    bootSole.position.set(0, -0.056, -0.048);
    footPivot.add(bootUpper, bootSole);

    bodyGroup.add(hipPivot);
    return { hipPivot, shinPivot, footPivot };
  };

  const leftLeg = makeLeg(-0.105);
  const rightLeg = makeLeg(0.105);

  const makeArm = (xOff: number): { armPivot: THREE.Group; forearmPivot: THREE.Group } => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOff, 1.38, 0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), jacketMat);
    armPivot.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.19, 6, 10), jacketMat);
    upperArm.position.y = -0.135;
    upperArm.castShadow = true;
    armPivot.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.265, 0);
    armPivot.add(forearmPivot);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), jacketMat);
    forearmPivot.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.175, 6, 10), jacketMat);
    forearm.position.y = -0.125;
    forearm.castShadow = true;
    const sleeveCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.032, 8),
      jacketAccentMat
    );
    sleeveCuff.position.y = -0.215;
    forearmPivot.add(forearm, sleeveCuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), skinMat);
    hand.scale.set(0.85, 1.15, 0.72);
    hand.position.y = -0.255;
    forearmPivot.add(hand);

    bodyGroup.add(armPivot);
    return { armPivot, forearmPivot };
  };

  const leftArm = makeArm(-0.22);
  const rightArm = makeArm(0.22);

  return {
    root,
    bodyGroup,
    headGroup,
    helmetGroup,
    packGroup,
    leftLegPivot: leftLeg.hipPivot,
    leftShinPivot: leftLeg.shinPivot,
    leftFootPivot: leftLeg.footPivot,
    rightLegPivot: rightLeg.hipPivot,
    rightShinPivot: rightLeg.shinPivot,
    rightFootPivot: rightLeg.footPivot,
    leftArmPivot: leftArm.armPivot,
    leftForearmPivot: leftArm.forearmPivot,
    rightArmPivot: rightArm.armPivot,
    rightForearmPivot: rightArm.forearmPivot,
  };
}

export function buildBicycleModel(): BicycleParts {
  const bikeGroup = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xc81e3a,
    metalness: 0.72,
    roughness: 0.28,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    metalness: 0.85,
    roughness: 0.22,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    metalness: 0.65,
    roughness: 0.42,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.88 });
  const saddleMat = new THREE.MeshStandardMaterial({ color: 0x261c15, roughness: 0.72 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a838,
    metalness: 0.82,
    roughness: 0.25,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffe082,
    emissiveIntensity: 0.35,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.4,
  });

  const makeWheel = (): THREE.Group => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.036, 10, 24), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.015, 8, 22), metalMat);
    rim.rotation.y = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.09, 10), metalMat);
    hub.rotation.z = Math.PI / 2;
    wg.add(tire, rim, hub);
    for (let i = 0; i < 10; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.61, 4), metalMat);
      spoke.rotation.x = (i * Math.PI) / 10;
      wg.add(spoke);
    }
    return wg;
  };

  const rearWheel = makeWheel();
  rearWheel.position.set(0, 0.35, 0.56);
  bikeGroup.add(rearWheel);

  const addTube = (
    parent: THREE.Object3D,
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
    parent.add(cyl);
  };

  // Trekking frame
  addTube(bikeGroup, [0, 0.35, 0.04], [0, 0.86, 0.16], 0.024, frameMat); // seat tube
  addTube(bikeGroup, [0, 0.85, 0.16], [0, 0.81, -0.37], 0.023, frameMat); // top tube
  addTube(bikeGroup, [0, 0.35, 0.04], [0, 0.75, -0.37], 0.026, frameMat); // down tube
  addTube(bikeGroup, [0, 0.75, -0.37], [0, 0.85, -0.38], 0.028, frameMat); // head tube
  for (const s of [-0.045, 0.045]) {
    addTube(bikeGroup, [s, 0.35, 0.56], [0, 0.83, 0.16], 0.014, frameMat); // seat stays
    addTube(bikeGroup, [s, 0.35, 0.56], [s * 0.7, 0.35, 0.04], 0.015, frameMat); // chain stays
  }

  // Rear fender, luggage rack & red taillight
  const rearFender = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.032, 6, 16, Math.PI * 0.72),
    darkMetalMat
  );
  rearFender.rotation.y = Math.PI / 2;
  rearFender.rotation.x = 0.25;
  rearFender.position.set(0, 0.35, 0.56);
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.38), darkMetalMat);
  rack.position.set(0, 0.81, 0.54);
  addTube(bikeGroup, [0.06, 0.36, 0.58], [0.06, 0.81, 0.68], 0.01, darkMetalMat);
  addTube(bikeGroup, [-0.06, 0.36, 0.58], [-0.06, 0.81, 0.68], 0.01, darkMetalMat);
  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.045, 0.04), taillightMat);
  tailLight.position.set(0, 0.81, 0.74);
  bikeGroup.add(rearFender, rack, tailLight);

  // Saddle & seatpost
  addTube(bikeGroup, [0, 0.85, 0.16], [0, 0.94, 0.18], 0.016, metalMat);
  const saddle = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.15, 4, 10), saddleMat);
  saddle.rotation.x = Math.PI / 2;
  saddle.scale.set(1.25, 1, 0.5);
  saddle.position.set(0, 0.96, 0.19);
  bikeGroup.add(saddle);

  // Chain guard & rotating crankset + level pedals
  const chainring = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.016, 16), darkMetalMat);
  chainring.rotation.z = Math.PI / 2;
  chainring.position.set(0.055, 0.35, 0.04);
  bikeGroup.add(chainring);

  const crankGroup = new THREE.Group();
  crankGroup.position.set(0, 0.35, 0.04);
  bikeGroup.add(crankGroup);

  const crankArmR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.17, 0.024), metalMat);
  crankArmR.position.set(0.075, -0.075, 0);
  const crankArmL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.17, 0.024), metalMat);
  crankArmL.position.set(-0.075, 0.075, 0);
  crankGroup.add(crankArmR, crankArmL);

  const rightPedal = new THREE.Group();
  rightPedal.position.set(0.12, -0.15, 0);
  const leftPedal = new THREE.Group();
  leftPedal.position.set(-0.12, 0.15, 0);
  const pMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.065), darkMetalMat);
  const pMeshL = pMeshR.clone();
  rightPedal.add(pMeshR);
  leftPedal.add(pMeshL);
  crankGroup.add(rightPedal, leftPedal);

  // Steerable front assembly (fork, fender, front wheel, handlebars, grips, bell, LED headlight)
  const steerGroup = new THREE.Group();
  steerGroup.position.set(0, 0.8, -0.375);
  bikeGroup.add(steerGroup);

  const frontWheel = makeWheel();
  frontWheel.position.set(0, -0.45, -0.185);
  steerGroup.add(frontWheel);

  for (const s of [-0.05, 0.05]) {
    addTube(steerGroup, [s, -0.45, -0.185], [s * 0.65, 0.02, -0.01], 0.017, metalMat);
  }
  const frontFender = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.032, 6, 16, Math.PI * 0.65),
    darkMetalMat
  );
  frontFender.rotation.y = Math.PI / 2;
  frontFender.rotation.x = 0.4;
  frontFender.position.set(0, -0.45, -0.185);
  steerGroup.add(frontFender);

  // Stem & curved handlebars
  addTube(steerGroup, [0, 0.03, 0], [0, 0.22, -0.02], 0.018, metalMat);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.56, 8), metalMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.22, -0.02);
  steerGroup.add(bar);

  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.12, 8), darkMetalMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * 0.25, 0.22, -0.01);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.03), darkMetalMat);
    lever.position.set(side * 0.21, 0.205, -0.05);
    steerGroup.add(grip, lever);
  }

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), brassMat);
  bell.position.set(-0.12, 0.245, -0.02);
  const lampHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.042, 0.075, 10),
    darkMetalMat
  );
  lampHousing.rotation.x = Math.PI / 2;
  lampHousing.position.set(0, 0.12, -0.09);
  const lampLens = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), headlightMat);
  lampLens.position.set(0, 0.12, -0.128);
  steerGroup.add(bell, lampHousing, lampLens);

  bikeGroup.visible = false;
  return {
    bikeGroup,
    steerGroup,
    frontWheel,
    rearWheel,
    crankGroup,
    leftPedal,
    rightPedal,
    headlightMat,
    taillightMat,
  };
}

export function buildUfoModel(): UfoParts {
  const ufoGroup = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.82,
    roughness: 0.22,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.72,
    roughness: 0.35,
  });
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
  });

  // Sculpted metallic saucer profile via LatheGeometry
  const pts = [
    new THREE.Vector2(0.0, -0.34),
    new THREE.Vector2(0.85, -0.32),
    new THREE.Vector2(1.55, -0.2),
    new THREE.Vector2(2.28, -0.03),
    new THREE.Vector2(2.3, 0.05),
    new THREE.Vector2(1.48, 0.24),
    new THREE.Vector2(0.95, 0.3),
    new THREE.Vector2(0.0, 0.3),
  ];
  const saucerGeom = new THREE.LatheGeometry(pts, 36);
  const saucer = new THREE.Mesh(saucerGeom, hullMat);
  saucer.castShadow = true;
  ufoGroup.add(saucer);

  const rimBand = new THREE.Mesh(new THREE.TorusGeometry(2.22, 0.06, 8, 36), trimMat);
  rimBand.rotation.x = Math.PI / 2;
  ufoGroup.add(rimBand);

  // Glass cockpit dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.96, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
    domeMat
  );
  dome.scale.set(1, 0.88, 1);
  dome.position.y = 0.26;
  ufoGroup.add(dome);

  // Cute detailed green alien pilot inside cockpit!
  const alienGroup = new THREE.Group();
  alienGroup.position.set(0, 0.28, 0);
  const alienSkinMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.45 });
  const alienSuitMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.55,
    roughness: 0.3,
  });
  const alienEyeMat = new THREE.MeshStandardMaterial({
    color: 0x09090b,
    roughness: 0.1,
    metalness: 0.5,
  });
  const antennaGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.4,
  });

  const aTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.32, 12), alienSuitMat);
  aTorso.position.y = 0.16;
  const aCollar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.032, 8, 16), trimMat);
  aCollar.rotation.x = Math.PI / 2;
  aCollar.position.y = 0.32;
  const aHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), alienSkinMat);
  aHead.scale.set(0.95, 1.15, 1.02);
  aHead.position.y = 0.52;
  alienGroup.add(aTorso, aCollar, aHead);

  for (const side of [-1, 1]) {
    // Large almond eyes with white sparkle
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), alienEyeMat);
    eye.scale.set(0.85, 1.25, 0.65);
    eye.rotation.z = side * 0.25;
    eye.position.set(side * 0.088, 0.53, -0.175);
    const sparkle = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), antennaGlowMat);
    sparkle.position.set(side * 0.095, 0.56, -0.215);

    // Antennae with glowing tips
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.2, 6), alienSkinMat);
    stem.position.set(side * 0.11, 0.78, 0);
    stem.rotation.z = side * -0.35;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), antennaGlowMat);
    tip.position.set(side * 0.15, 0.87, 0);

    // Arms reaching toward cockpit console
    const aArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.22, 4, 8), alienSuitMat);
    aArm.rotation.x = Math.PI / 2.6;
    aArm.position.set(side * 0.19, 0.23, -0.14);
    alienGroup.add(eye, sparkle, stem, tip, aArm);
  }

  // Cockpit control console
  const consoleArc = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.24), trimMat);
  consoleArc.position.set(0, 0.2, -0.36);
  const consoleGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.06), antennaGlowMat);
  consoleGlow.rotation.x = -0.6;
  consoleGlow.position.set(0, 0.255, -0.34);
  alienGroup.add(consoleArc, consoleGlow);
  ufoGroup.add(alienGroup);

  // Rotating ring of 12 glowing saucer lights
  const lightRing = new THREE.Group();
  const cyanLampMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.5,
  });
  const amberLampMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.3,
  });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 8),
      i % 2 === 0 ? cyanLampMat : amberLampMat
    );
    lamp.position.set(Math.cos(a) * 1.95, 0.06, Math.sin(a) * 1.95);
    lightRing.add(lamp);
  }
  ufoGroup.add(lightRing);

  // Plasma engine ring underneath + translucent tractor beam cone
  const engineMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.4,
  });
  const engineCore = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.55, 0.08, 20), engineMat);
  engineCore.position.y = -0.33;
  ufoGroup.add(engineCore);

  const beamGeom = new THREE.CylinderGeometry(0.55, 2.4, 9.0, 20, 1, true);
  beamGeom.translate(0, -4.85, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beamMesh = new THREE.Mesh(beamGeom, beamMat);
  ufoGroup.add(beamMesh);

  ufoGroup.visible = false;
  return { ufoGroup, alienGroup, lightRing, beamMesh, beamMat, engineMat };
}

export function buildCarModel(): CarParts {
  const carGroup = new THREE.Group();
  const chassisGroup = new THREE.Group();
  carGroup.add(chassisGroup);

  const paintMat = new THREE.MeshStandardMaterial({
    color: 0x1e4e79,
    metalness: 0.68,
    roughness: 0.24,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x181b20,
    roughness: 0.68,
    metalness: 0.25,
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    metalness: 0.85,
    roughness: 0.2,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.88 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1d2b3a,
    roughness: 0.08,
    metalness: 0.72,
    transparent: true,
    opacity: 0.62,
  });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2619, roughness: 0.85 });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfff3b0,
    emissiveIntensity: 0.35,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.35,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
  });

  // Lower chassis & bumpers (facing -Z)
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.54, 4.08), paintMat);
  lowerBody.position.set(0, 0.56, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  chassisGroup.add(lowerBody);

  // Sloped hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 1.18), paintMat);
  hood.position.set(0, 0.84, -1.42);
  hood.rotation.x = 0.08;
  hood.castShadow = true;
  chassisGroup.add(hood);

  // Cabin shell + dark interior & visible driver
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.1, 1.85), paintMat);
  roof.position.set(0, 1.38, 0.25);
  roof.castShadow = true;
  const cabinCore = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.52, 1.86), glassMat);
  cabinCore.position.set(0, 1.1, 0.22);
  chassisGroup.add(roof, cabinCore);

  // Sloped front windshield & rear hatchback glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.68, 0.06), glassMat);
  windshield.position.set(0, 1.12, -0.78);
  windshield.rotation.x = -0.62;
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.58, 0.06), glassMat);
  rearGlass.position.set(0, 1.12, 1.32);
  rearGlass.rotation.x = 0.58;
  chassisGroup.add(windshield, rearGlass);

  // A/B/C pillars
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.68, 0.07), trimMat);
    aPillar.position.set(side * 0.72, 1.12, -0.78);
    aPillar.rotation.x = -0.62;
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.54, 0.09), trimMat);
    bPillar.position.set(side * 0.73, 1.1, 0.15);
    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.12), paintMat);
    cPillar.position.set(side * 0.72, 1.12, 1.3);
    cPillar.rotation.x = 0.58;
    // Side mirrors & door handles
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.12), paintMat);
    mirror.position.set(side * 0.94, 0.92, -0.62);
    const handleF = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.16), trimMat);
    handleF.position.set(side * 0.89, 0.76, -0.15);
    const handleR = handleF.clone();
    handleR.position.z = 0.65;
    chassisGroup.add(aPillar, bPillar, cPillar, mirror, handleF, handleR);
  }

  // Interior dash, steering wheel & driver inside
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.24, 0.35), interiorMat);
  dash.position.set(0, 0.92, -0.62);
  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 14), interiorMat);
  steerWheel.position.set(-0.36, 0.99, -0.45);
  steerWheel.rotation.x = -0.35;
  const drvHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), skinMat);
  drvHead.position.set(-0.36, 1.15, -0.02);
  const drvHair = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  drvHair.position.set(-0.36, 1.17, 0.0);
  const drvBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.22), paintMat);
  drvBody.position.set(-0.36, 0.94, 0.02);
  chassisGroup.add(dash, steerWheel, drvHead, drvHair, drvBody);

  // Front grille, lower bumpers, headlights & rear brake/reverse lamps
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.2, 0.05), trimMat);
  grille.position.set(0, 0.56, -2.04);
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 0.16), trimMat);
  frontBumper.position.set(0, 0.34, -2.0);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.18, 0.16), trimMat);
  rearBumper.position.set(0, 0.35, 2.0);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.14, 8), alloyMat);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(-0.55, 0.27, 2.08);
  chassisGroup.add(grille, frontBumper, rearBumper, exhaust);

  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), headlightMat);
    hl.position.set(side * 0.62, 0.64, -2.03);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), brakeLightMat);
    bl.position.set(side * 0.62, 0.68, 2.04);
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), reverseLightMat);
    rl.position.set(side * 0.44, 0.56, 2.04);
    chassisGroup.add(hl, bl, rl);
  }

  // Authentic Polish Łańcut county license plates: RLA 48M2
  const plateMat = new THREE.MeshStandardMaterial({
    map: makeLicensePlateTexture('RLA 48M2'),
    roughness: 0.45,
  });
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), plateMat);
  frontPlate.rotation.y = Math.PI;
  frontPlate.position.set(0, 0.42, -2.09);
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), plateMat);
  rearPlate.position.set(0, 0.52, 2.06);
  chassisGroup.add(frontPlate, rearPlate);

  // Night headlight SpotLight pointing toward -Z
  const headlightBeam = new THREE.SpotLight(0xfff4d2, 0, 52, Math.PI / 5, 0.45, 1.4);
  headlightBeam.position.set(0, 0.68, -2.1);
  const beamTarget = new THREE.Object3D();
  beamTarget.position.set(0, -0.4, -18);
  chassisGroup.add(beamTarget);
  headlightBeam.target = beamTarget;
  chassisGroup.add(headlightBeam);

  // 4 Alloy Wheels (R = 0.34)
  const makeCarWheel = (): THREE.Group => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.23, 14), alloyMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(tire, rim);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.4), trimMat);
      spoke.rotation.x = (i * Math.PI) / 5;
      wg.add(spoke);
    }
    return wg;
  };

  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(-0.82, 0.34, -1.28);
  const frontLeftWheel = makeCarWheel();
  frontLeftSteer.add(frontLeftWheel);

  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(0.82, 0.34, -1.28);
  const frontRightWheel = makeCarWheel();
  frontRightSteer.add(frontRightWheel);

  const rearLeftWheel = makeCarWheel();
  rearLeftWheel.position.set(-0.82, 0.34, 1.24);
  const rearRightWheel = makeCarWheel();
  rearRightWheel.position.set(0.82, 0.34, 1.24);

  carGroup.add(frontLeftSteer, frontRightSteer, rearLeftWheel, rearRightWheel);

  carGroup.visible = false;
  return {
    carGroup,
    chassisGroup,
    frontLeftSteer,
    frontRightSteer,
    frontLeftWheel,
    frontRightWheel,
    rearLeftWheel,
    rearRightWheel,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
    headlightBeam,
  };
}
