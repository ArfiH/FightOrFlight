import * as THREE from "three";
import type { AircraftScheme } from "./types";

/**
 * Builds a detailed procedural fighter jet (lathe fuselage, swept
 * wings, teardrop canopy, side air intakes, swept tail, wingtip
 * rails, pitot) entirely from primitives, so the scaffold needs zero
 * downloaded art. Nose points along local -Z (matches FlightModel's
 * forward vector convention).
 *
 * TODO(agentic build-out): swap for a real GLTF model via
 * AssetLoader once art exists; keep this as the offline fallback.
 */
export interface JetHandles {
  group: THREE.Group;
  afterburnerCone: THREE.Mesh;
  exhaustFlare: THREE.Mesh; // white exhaust cone, shown when NOT in afterburner
  afterburnerLight: THREE.PointLight;
  nose: THREE.Object3D; // world-space attach point for tracers/lock reticle
  tailtip: THREE.Object3D; // attach point for engine particle trail
}

/** Mirror a mesh across the fuselage centerline (X = 0). */
function mirrorX(mesh: THREE.Mesh): THREE.Mesh {
  const m = mesh.clone();
  m.scale.x = -1;
  return m;
}

export function buildJet(scheme: AircraftScheme): JetHandles {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: scheme.bodyColor,
    metalness: 0.7,
    roughness: 0.3,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: scheme.accentColor,
    metalness: 0.4,
    roughness: 0.3,
    emissive: scheme.emissive,
    emissiveIntensity: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x224466,
    metalness: 0.9,
    roughness: 0.1,
    transparent: true,
    opacity: 0.55,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1a1a1c,
    metalness: 0.8,
    roughness: 0.35,
  });

  // Fuselage: a lathe profile gives a proper aerodynamic taper from
  // pitot to nozzle. The lathe spins the profile around +Y; rotating
  // the mesh -90deg about X points that axis along -Z (forward).
  const fuselageProfile = [
    new THREE.Vector2(0.0, 3.6),
    new THREE.Vector2(0.06, 3.5),
    new THREE.Vector2(0.18, 3.3),
    new THREE.Vector2(0.3, 3.0),
    new THREE.Vector2(0.38, 2.6),
    new THREE.Vector2(0.42, 1.8),
    new THREE.Vector2(0.44, 1.0),
    new THREE.Vector2(0.45, 0.2),
    new THREE.Vector2(0.44, -0.6),
    new THREE.Vector2(0.4, -1.4),
    new THREE.Vector2(0.36, -2.0),
    new THREE.Vector2(0.3, -2.5),
    new THREE.Vector2(0.24, -2.9),
    new THREE.Vector2(0.16, -3.2),
  ];
  const fuselage = new THREE.Mesh(new THREE.LatheGeometry(fuselageProfile, 24), bodyMat);
  fuselage.rotation.x = -Math.PI / 2;
  group.add(fuselage);

  // Cockpit: teardrop glass canopy on a small dorsal spine fairing.
  const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 1.6), bodyMat);
  fairing.position.set(0, 0.34, -0.7);
  group.add(fairing);

  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 16, 10, 0, Math.PI * 2, 0, Math.PI / 1.7),
    glassMat
  );
  canopy.scale.set(1, 0.9, 2.0);
  canopy.position.set(0, 0.42, -0.7);
  group.add(canopy);

  // Side air intakes, swept slightly to follow the fuselage taper.
  const intakeGeo = new THREE.BoxGeometry(0.3, 0.22, 1.4);
  const intakeR = new THREE.Mesh(intakeGeo, darkMat);
  intakeR.position.set(0.6, -0.18, -0.3);
  intakeR.rotation.y = -0.15;
  group.add(intakeR);
  const intakeL = mirrorX(intakeR);
  intakeL.rotation.y = 0.15;
  group.add(intakeL);

  // Swept delta wings (flat extruded planform), mirrored left/right.
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -1.6);
  wingShape.lineTo(3.2, -0.5);
  wingShape.lineTo(3.0, 1.1);
  wingShape.lineTo(0, 1.2);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.06, bevelEnabled: false });
  const wingR = new THREE.Mesh(wingGeo, bodyMat);
  wingR.rotation.x = Math.PI / 2;
  wingR.position.set(0.35, 0.0, 0.7);
  group.add(wingR);
  group.add(mirrorX(wingR));

  // Wingtip missile rails.
  const railGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.4, 8);
  const railR = new THREE.Mesh(railGeo, darkMat);
  railR.rotation.x = Math.PI / 2;
  railR.position.set(3.1, 0.02, 0.4);
  group.add(railR);
  group.add(mirrorX(railR));

  // Swept vertical tail fin.
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0, 1.7);
  finShape.lineTo(-1.6, 1.25);
  finShape.lineTo(-1.5, 0.1);
  finShape.closePath();
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.06, bevelEnabled: false }), bodyMat);
  fin.rotation.y = Math.PI / 2;
  fin.position.set(0, 0.2, 1.9);
  group.add(fin);

  // Horizontal stabilizers (swept, mounted low on the tail).
  const stabShape = new THREE.Shape();
  stabShape.moveTo(0, -0.7);
  stabShape.lineTo(1.7, -0.25);
  stabShape.lineTo(1.6, 0.55);
  stabShape.lineTo(0, 0.7);
  stabShape.closePath();
  const stabGeo = new THREE.ExtrudeGeometry(stabShape, { depth: 0.05, bevelEnabled: false });
  const stabR = new THREE.Mesh(stabGeo, bodyMat);
  stabR.rotation.x = Math.PI / 2;
  stabR.position.set(0.3, -0.05, 2.3);
  group.add(stabR);
  group.add(mirrorX(stabR));

  // Engine nozzle + afterburner glow.
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.16, 0.8, 16), darkMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = 2.85;
  group.add(nozzle);

  const afterburnerCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.5, 2.4, 12),
    new THREE.MeshBasicMaterial({ color: 0xff8a33, transparent: true, opacity: 0.85 })
  );
  afterburnerCone.rotation.x = Math.PI / 2;
  afterburnerCone.position.z = 3.5;
  group.add(afterburnerCone);

  // White exhaust flare, the idle engine glow shown when afterburner is off.
  const exhaustFlare = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.9, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0 })
  );
  exhaustFlare.rotation.x = Math.PI / 2;
  exhaustFlare.position.z = 3.4;
  group.add(exhaustFlare);

  const afterburnerLight = new THREE.PointLight(0xff8a33, 0, 12, 2);
  afterburnerLight.position.z = 3.2;
  group.add(afterburnerLight);

  // Pitot tube off the nose tip.
  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 6), darkMat);
  pitot.rotation.x = Math.PI / 2;
  pitot.position.set(0, 0.04, -3.82);
  group.add(pitot);

  const noseTip = new THREE.Object3D();
  noseTip.position.set(0, 0, -4.1);
  group.add(noseTip);

  const tailtip = new THREE.Object3D();
  tailtip.position.set(0, 0, 4.2);
  group.add(tailtip);

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });

  return { group, afterburnerCone, exhaustFlare, afterburnerLight, nose: noseTip, tailtip };
}
