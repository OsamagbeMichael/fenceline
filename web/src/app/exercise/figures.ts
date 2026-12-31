import * as THREE from 'three'

/** The moving things on the practice site: people, a patrol car and a drone. Built from simple shapes, so there is nothing to download. */

const paint = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })

function part(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** A joint: turn it and everything below swings, like a real hip or elbow. */
function joint(parent: THREE.Object3D, x: number, y: number, z = 0) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  parent.add(group)
  return group
}

export type Pose = 'walk' | 'look' | 'surrender' | 'stand'

export class Person {
  readonly root = new THREE.Group()
  private body = joint(this.root, 0, 0.92)
  private hips: THREE.Group[] = []
  private knees: THREE.Group[] = []
  private shoulders: THREE.Group[] = []
  private elbows: THREE.Group[] = []
  private head: THREE.Group
  private stride = 0

  constructor(look: { top: number; legs: number; skin?: number; vest?: boolean; cap?: number }) {
    const top = paint(look.top)
    const legs = paint(look.legs)
    const skin = paint(look.skin ?? 0x6b4430, 0.6)
    const shoe = paint(0x15161a)

    const chest = part(new THREE.CapsuleGeometry(0.17, 0.3, 6, 16), top, 0, 0.3)
    chest.scale.set(1.15, 1, 0.72)
    const waist = part(new THREE.CapsuleGeometry(0.145, 0.1, 6, 16), legs, 0, 0.02)
    waist.scale.set(1.1, 1, 0.78)
    this.body.add(chest, waist)
    if (look.vest) {
      const vest = part(new THREE.CapsuleGeometry(0.178, 0.2, 6, 16), new THREE.MeshStandardMaterial({ color: 0xf7c600, emissive: 0xf7c600, emissiveIntensity: 0.25 }), 0, 0.3)
      vest.scale.set(1.17, 1, 0.78)
      this.body.add(vest)
    }

    this.head = joint(this.body, 0, 0.58)
    this.head.add(part(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 12), skin, 0, 0.02))
    const skull = part(new THREE.SphereGeometry(0.115, 24, 18), skin, 0, 0.17)
    skull.scale.set(0.88, 1.12, 1)
    this.head.add(skull)
    const hair = part(new THREE.SphereGeometry(0.122, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), paint(look.cap ?? 0x17120f), 0, 0.19, -0.008)
    this.head.add(hair)
    if (look.cap) this.head.add(part(new THREE.CylinderGeometry(0.09, 0.09, 0.015, 20), paint(look.cap), 0, 0.2, 0.09))

    for (const side of [-1, 1]) {
      const hip = joint(this.body, side * 0.095, -0.04)
      hip.add(part(new THREE.CapsuleGeometry(0.078, 0.3, 4, 12), legs, 0, -0.2))
      const knee = joint(hip, 0, -0.42)
      knee.add(part(new THREE.CapsuleGeometry(0.058, 0.3, 4, 12), legs, 0, -0.19))
      const foot = part(new THREE.CapsuleGeometry(0.048, 0.14, 4, 10), shoe, 0, -0.42, 0.05)
      foot.rotation.x = Math.PI / 2
      knee.add(foot)
      this.hips.push(hip)
      this.knees.push(knee)

      const shoulder = joint(this.body, side * 0.225, 0.47)
      shoulder.rotation.z = side * 0.09
      shoulder.add(part(new THREE.CapsuleGeometry(0.053, 0.22, 4, 12), top, 0, -0.14))
      const elbow = joint(shoulder, 0, -0.29)
      elbow.add(part(new THREE.CapsuleGeometry(0.043, 0.2, 4, 12), top, 0, -0.12))
      elbow.add(part(new THREE.SphereGeometry(0.05, 12, 10), skin, 0, -0.28))
      this.shoulders.push(shoulder)
      this.elbows.push(elbow)
    }
  }

  /** Call every frame. `moved` is metres walked since the last one, so the feet keep pace with the ground. */
  update(pose: Pose, moved: number, time: number, dt: number) {
    const ease = 1 - Math.exp(-dt * 9)
    const to = (joint: THREE.Object3D, axis: 'x' | 'y' | 'z', angle: number) => {
      joint.rotation[axis] += (angle - joint.rotation[axis]) * ease
    }
    if (pose === 'walk') this.stride += moved * 4.3
    const s = Math.sin(this.stride)
    for (const [i, side] of [-1, 1].entries()) {
      const swing = side * s
      const walking = pose === 'walk'
      to(this.hips[i], 'x', walking ? -swing * 0.5 : 0)
      to(this.knees[i], 'x', walking ? Math.max(0, -side * Math.cos(this.stride)) * 0.85 + 0.08 : 0.03)
      if (pose === 'surrender') {
        to(this.shoulders[i], 'x', -0.15)
        to(this.shoulders[i], 'z', side * 2.35)
        to(this.elbows[i], 'x', -0.35)
      } else {
        to(this.shoulders[i], 'x', walking ? swing * 0.55 : 0.04)
        to(this.shoulders[i], 'z', side * 0.09)
        to(this.elbows[i], 'x', walking ? -0.45 : -0.15)
      }
    }
    this.body.position.y = 0.92 + (pose === 'walk' ? Math.abs(Math.cos(this.stride)) * 0.028 : Math.sin(time * 1.7) * 0.004)
    to(this.body, 'x', pose === 'walk' ? 0.07 : 0)
    to(this.head, 'y', pose === 'look' ? Math.sin(time * 1.5) * 0.9 : 0)
  }
}

export class PatrolCar {
  readonly root = new THREE.Group()
  private wheels: THREE.Object3D[] = []
  private bar: THREE.MeshStandardMaterial[] = []
  private glow = new THREE.PointLight(0x3d7bff, 0, 16, 1.6)
  readonly lamps: THREE.SpotLight[] = []
  flashing = false

  constructor() {
    const white = paint(0xe9ebe6, 0.35, 0.25)
    const glass = paint(0x10151a, 0.12, 0.6)
    const dark = paint(0x17191b, 0.7)
    // The side view, pushed out to the width of the car.
    const side = new THREE.Shape()
    side.moveTo(-2.15, 0.35)
    side.lineTo(-2.2, 0.85)
    side.quadraticCurveTo(-2.18, 1.0, -1.9, 1.03)
    side.lineTo(0.95, 1.05)
    side.quadraticCurveTo(1.95, 1.0, 2.15, 0.78)
    side.lineTo(2.2, 0.38)
    side.closePath()
    const cabin = new THREE.Shape()
    cabin.moveTo(-1.85, 1.0)
    cabin.lineTo(-1.6, 1.58)
    cabin.quadraticCurveTo(-1.5, 1.7, -1.3, 1.7)
    cabin.lineTo(-0.05, 1.68)
    cabin.quadraticCurveTo(0.15, 1.66, 0.35, 1.5)
    cabin.lineTo(1.0, 1.0)
    cabin.closePath()
    const extrude = (shape: THREE.Shape, width: number, material: THREE.Material) => {
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.07, bevelSegments: 3 })
      geometry.translate(0, 0, -width / 2)
      return part(geometry, material)
    }
    this.root.add(extrude(side, 1.66, white), extrude(cabin, 1.36, glass))
    this.root.add(part(new THREE.BoxGeometry(1.35, 0.05, 1.42), white, -0.72, 1.74))
    // A hazard-yellow stripe on each door side.
    for (const z of [-0.915, 0.915]) this.root.add(part(new THREE.BoxGeometry(3.3, 0.16, 0.02), paint(0xf7c600, 0.5), -0.25, 0.72, z))
    for (const [x, z] of [[-1.35, 0.8], [1.35, 0.8], [-1.35, -0.8], [1.35, -0.8]]) {
      const wheel = new THREE.Group()
      wheel.position.set(x, 0.36, z)
      const tyre = part(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 28), dark)
      const hub = part(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 6), paint(0x9da19c, 0.4, 0.6))
      tyre.rotation.x = hub.rotation.x = Math.PI / 2
      wheel.add(tyre, hub)
      this.wheels.push(wheel)
      this.root.add(wheel)
    }
    for (const [z, color] of [[-0.36, 0xff3b30], [0.36, 0x2f6bff]] as const) {
      const lamp = new THREE.MeshStandardMaterial({ color: 0x33363a, emissive: color, emissiveIntensity: 0 })
      this.bar.push(lamp)
      this.root.add(part(new THREE.BoxGeometry(0.28, 0.13, 0.66), lamp, -0.6, 1.84, z))
    }
    this.glow.position.set(-0.6, 2.3, 0)
    this.root.add(this.glow)
    for (const z of [-0.6, 0.6]) {
      this.root.add(part(new THREE.BoxGeometry(0.06, 0.14, 0.34), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d0, emissiveIntensity: 1.6 }), 2.2, 0.72, z))
      this.root.add(part(new THREE.BoxGeometry(0.05, 0.12, 0.34), new THREE.MeshStandardMaterial({ color: 0x5a0f0a, emissive: 0xff2a12, emissiveIntensity: 0.7 }), -2.22, 0.8, z))
    }
    const lamp = new THREE.SpotLight(0xfff0cf, 0, 34, 0.5, 0.6, 1.2)
    lamp.position.set(2.2, 0.8, 0)
    lamp.target.position.set(12, 0, 0)
    this.root.add(lamp, lamp.target)
    this.lamps.push(lamp)
  }

  update(moved: number, time: number, calm: boolean) {
    for (const wheel of this.wheels) wheel.rotation.z -= moved / 0.36
    // About one swap a second: well under the three a second that can trigger seizures.
    const left = calm || Math.floor(time * 1.8) % 2 === 0
    const right = calm || !left
    this.bar[0].emissiveIntensity = this.flashing && left ? 3.5 : 0
    this.bar[1].emissiveIntensity = this.flashing && right ? 3.5 : 0
    this.glow.intensity = this.flashing ? 26 : 0
    this.glow.color.set(left && !calm ? 0xff4438 : 0x3d7bff)
  }
}

export class Drone {
  readonly root = new THREE.Group()
  readonly lamp = new THREE.SpotLight(0xeaf3ff, 0, 40, 0.2, 0.5, 1)
  private rotors: THREE.Object3D[] = []
  private beam: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>

  constructor() {
    const shell = paint(0x25282b, 0.45, 0.3)
    const hull = part(new THREE.CapsuleGeometry(0.2, 0.34, 6, 18), shell)
    hull.rotation.x = Math.PI / 2
    hull.scale.y = 1
    this.root.add(hull)
    this.root.add(part(new THREE.SphereGeometry(0.11, 16, 12), paint(0x0b0c0d, 0.1, 0.8), 0, -0.2, 0.18))
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const arm = part(new THREE.CylinderGeometry(0.03, 0.04, 0.75, 8), shell, x * 0.27, 0.03, z * 0.27)
      arm.rotation.set(0, Math.atan2(x, z), 0)
      arm.rotateX(Math.PI / 2)
      this.root.add(arm)
      const rotor = new THREE.Group()
      rotor.position.set(x * 0.54, 0.12, z * 0.54)
      rotor.add(part(new THREE.BoxGeometry(0.62, 0.012, 0.05), shell))
      const blur = new THREE.Mesh(new THREE.CircleGeometry(0.31, 24), new THREE.MeshBasicMaterial({ color: 0xbfc6c4, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }))
      blur.rotation.x = -Math.PI / 2
      rotor.add(blur)
      this.rotors.push(rotor)
      this.root.add(rotor)
    }
    this.root.add(part(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf7c600 }), 0, 0.05, -0.42))
    const cone = new THREE.ConeGeometry(0.2, 1, 40, 1, true)
    cone.translate(0, -0.5, 0) // the tip sits at the lamp
    this.beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))
  }

  /** Hides everything but the lamp, for looking through the drone's own camera. */
  set unseen(yes: boolean) {
    this.root.visible = this.beam.visible = !yes
  }

  /** The lamp and its beam live in the scene, not on the drone, so they can point anywhere. */
  addTo(scene: THREE.Scene) {
    scene.add(this.root, this.lamp, this.lamp.target, this.beam)
  }

  update(time: number, flying: boolean, light: number, target: THREE.Vector3) {
    if (flying) for (const [i, rotor] of this.rotors.entries()) rotor.rotation.y = time * (i % 2 ? 34 : -34)
    this.lamp.position.copy(this.root.position)
    this.lamp.target.position.copy(target)
    this.lamp.intensity = light * 150
    const down = target.clone().sub(this.root.position)
    this.beam.position.copy(this.root.position)
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), down.clone().normalize())
    this.beam.scale.setScalar(down.length())
    this.beam.material.opacity = light * 0.1
  }
}
