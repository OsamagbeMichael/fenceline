import * as THREE from 'three'

/** Everything on the practice site that stays still. Distances are in metres. */

export const FENCE = { left: -30, right: 30, back: -20, front: 20 }
export const GAP = { x: FENCE.right, z: 2 } // the hole in the fence
/** The restricted yard. The camera's zone in the database is this shape, as seen by the camera. */
export const YARD: [number, number][] = [[4, -6], [15, -6], [15, 3], [4, 3]]
export const ONLY_DIRECTOR = 1 // a layer the security camera can't see: its own view lines, and the signal

const mat = (color: number, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })

function drawn(width: number, height: number, draw: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

// A fixed list of "random" numbers, so the site looks the same on every visit.
function dice(seed: number) {
  let n = seed
  return () => ((n = (n * 48271) % 2147483647) - 1) / 2147483646
}

export function buildScenery(scene: THREE.Scene) {
  const random = dice(41)
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const flat = (w: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, y, z)
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }

  // ---- Ground
  const speckle = (base: string, spots: string[], amount: number) =>
    drawn(512, 512, (pen) => {
      pen.fillStyle = base
      pen.fillRect(0, 0, 512, 512)
      for (let i = 0; i < amount; i++) {
        pen.globalAlpha = 0.05 + random() * 0.18
        pen.fillStyle = spots[Math.floor(random() * spots.length)]
        const size = 1 + random() ** 4 * 34
        pen.beginPath()
        pen.ellipse(random() * 512, random() * 512, size, size * (0.4 + random() * 0.6), random() * 3, 0, 7)
        pen.fill()
      }
    })
  const earth = speckle('#8d7a54', ['#6d7440', '#a48d63', '#5c5f38', '#b49c70'], 1500)
  earth.repeat.set(26, 26)
  flat(320, 320, new THREE.MeshStandardMaterial({ map: earth, roughness: 1 }), 0, -0.02, 0)
  const slab = speckle('#8f908b', ['#7a7b77', '#a3a49e', '#6d6e69'], 900)
  slab.repeat.set(7, 5)
  const ground = new THREE.MeshStandardMaterial({ map: slab, roughness: 0.92 })
  flat(60, 40, ground, 0, 0, 0)
  const tar = speckle('#4b4d4e', ['#3d3f40', '#5b5d5e'], 700)
  tar.repeat.set(30, 1)
  const road = new THREE.MeshStandardMaterial({ map: tar, roughness: 0.9 })
  flat(300, 8, road, 0, 0.01, 28)
  flat(7, 9, road, -14, 0.012, 21.5)
  for (let x = -140; x < 140; x += 7) flat(2.6, 0.16, mat(0xd9d7cb), x, 0.025, 28)

  // ---- The restricted yard: hazard tape painted on the ground
  const stripes = drawn(64, 64, (pen) => {
    pen.fillStyle = '#f7c600'
    pen.fillRect(0, 0, 64, 64)
    pen.fillStyle = '#1b1a15'
    for (const x of [-64, 0, 64]) {
      pen.beginPath()
      pen.moveTo(x, 64)
      pen.lineTo(x + 32, 64)
      pen.lineTo(x + 96, 0)
      pen.lineTo(x + 64, 0)
      pen.fill()
    }
  })
  const [[x1, z1], , [x2, z2]] = YARD
  for (const [w, d, x, z] of [
    [x2 - x1, 0.32, (x1 + x2) / 2, z1], [x2 - x1, 0.32, (x1 + x2) / 2, z2],
    [z2 - z1, 0.32, x1, (z1 + z2) / 2], [z2 - z1, 0.32, x2, (z1 + z2) / 2],
  ]) {
    const map = stripes.clone()
    map.repeat.set(w / 0.64, 0.5)
    const line = flat(w, d, new THREE.MeshStandardMaterial({ map, roughness: 0.75 }), x, 0.018, z)
    if (x === x1 || x === x2) line.rotation.z = Math.PI / 2
  }

  // ---- Buildings
  const ribs = drawn(64, 8, (pen) => {
    const shade = pen.createLinearGradient(0, 0, 64, 0)
    for (const [at, color] of [[0, '#fff'], [0.3, '#fff'], [0.42, '#777'], [0.8, '#777'], [1, '#fff']] as const) shade.addColorStop(at, color)
    pen.fillStyle = shade
    pen.fillRect(0, 0, 64, 8)
  })
  const ribbed = (color: number, repeat: number) => {
    const bumpMap = ribs.clone()
    bumpMap.colorSpace = THREE.NoColorSpace
    bumpMap.repeat.set(repeat, 1)
    return new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.2, bumpMap, bumpScale: 3 })
  }
  box(34, 7, 9, ribbed(0xb9bcb4, 60), 8, 3.5, -14.6)
  box(35, 0.35, 10, mat(0x595d5a, 0.6, 0.3), 8, 7.1, -14.6)
  for (const x of [-3, 9.5, 20]) {
    box(5, 4.4, 0.12, ribbed(0x6f7a78, 1), x, 2.2, -10.06)
    box(5.5, 0.25, 0.4, mat(0x3a3d3b), x, 4.55, -10)
  }

  const crate = (color: number, x: number, z: number, turn: number, y = 0) => {
    const group = new THREE.Group()
    group.position.set(x, y, z)
    group.rotation.y = turn
    scene.add(group)
    const steel = ribbed(color, 22)
    box(6.06, 2.5, 2.44, steel, 0, 1.3, 0, group)
    const frame = mat(new THREE.Color(color).multiplyScalar(0.55).getHex(), 0.6, 0.3)
    for (const sx of [-3, 3]) for (const sz of [-1.2, 1.2]) box(0.16, 2.62, 0.16, frame, sx, 1.31, sz, group)
    for (const sy of [0.07, 2.55]) for (const sz of [-1.2, 1.2]) box(6.1, 0.14, 0.14, frame, 0, sy, sz, group)
  }
  crate(0x2f5d62, 9.6, -7.9, 0)
  crate(0x8c4a2f, 16.6, -8.1, 0.05)
  crate(0x9a9d98, 9.9, -8, 0.03, 2.62)
  crate(0x2f5d62, 24, -6, Math.PI / 2)
  crate(0x8c4a2f, -8, -8, 0.02)

  // ---- Control room
  const room = new THREE.Group()
  room.position.set(-22, 0, 8)
  scene.add(room)
  box(9, 3.2, 6, mat(0xd6d5cc), 0, 1.6, 0, room)
  box(9.6, 0.25, 6.6, mat(0x4b4f4c), 0, 3.3, 0, room)
  const windows = new THREE.MeshStandardMaterial({ color: 0x20282a, emissive: 0xffd98a, emissiveIntensity: 0, roughness: 0.3 })
  box(5.2, 1.1, 0.08, windows, 0.8, 1.85, 3.01, room)
  box(0.08, 1.1, 3.6, windows, 4.51, 1.85, 0, room)
  box(1, 2.1, 0.08, mat(0x4b4f4c), -3.2, 1.05, 3.02, room)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 5.5, 8), mat(0x6b706c, 0.5, 0.5))
  mast.position.set(-3.4, 6, -2)
  room.add(mast)
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.05, 40), mat(0x2b2e2c))
  pad.position.set(1.6, 3.46, 0.4)
  room.add(pad)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.68, 0.8, 40), mat(0xf7c600))
  ring.rotation.x = -Math.PI / 2
  ring.position.set(1.6, 3.49, 0.4)
  room.add(ring)
  const roomLight = new THREE.PointLight(0xffcf87, 0, 15, 1.5)
  roomLight.position.set(-20, 2.4, 13)
  scene.add(roomLight)

  // ---- Fence: posts, wire mesh, a rail on top
  const mesh = drawn(64, 64, (pen) => {
    pen.strokeStyle = '#c9cdc8'
    pen.lineWidth = 3.2
    pen.beginPath()
    for (const s of [-64, 0, 64]) {
      pen.moveTo(s, 0)
      pen.lineTo(s + 64, 64)
      pen.moveTo(s + 64, 0)
      pen.lineTo(s, 64)
    }
    pen.stroke()
  })
  const posts: THREE.Vector3[] = []
  const run = (ax: number, az: number, bx: number, bz: number) => {
    const length = Math.hypot(bx - ax, bz - az)
    const map = mesh.clone()
    map.repeat.set(length / 0.32, 2.3 / 0.32)
    const wire = new THREE.Mesh(
      new THREE.PlaneGeometry(length, 2.3),
      new THREE.MeshStandardMaterial({ map, transparent: true, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5, depthWrite: false }),
    )
    wire.position.set((ax + bx) / 2, 1.15, (az + bz) / 2)
    wire.rotation.y = -Math.atan2(bz - az, bx - ax)
    scene.add(wire)
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, length, 6), steel)
    rail.rotation.set(0, wire.rotation.y, Math.PI / 2, 'YXZ')
    rail.position.set((ax + bx) / 2, 2.3, (az + bz) / 2)
    scene.add(rail)
    const count = Math.max(1, Math.round(length / 3))
    for (let i = 0; i <= count; i++) posts.push(new THREE.Vector3(ax + ((bx - ax) * i) / count, 1.2, az + ((bz - az) * i) / count))
  }
  const steel = mat(0x8b918c, 0.45, 0.6)
  const { left, right, back, front } = FENCE
  run(left, back, right, back)
  run(left, back, left, front)
  run(left, front, -17.5, front)
  run(-10.5, front, right, front)
  run(right, back, right, GAP.z - 1.3)
  run(right, GAP.z + 1.3, right, front)
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 8), steel, posts.length)
  posts.forEach((p, i) => post.setMatrixAt(i, new THREE.Matrix4().setPosition(p)))
  post.castShadow = true
  scene.add(post)
  // The cut panel, lying bent on the grass.
  const cutWire = mesh.clone()
  cutWire.repeat.set(7.5, 6.5)
  const cut = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.1), new THREE.MeshStandardMaterial({ map: cutWire, transparent: true, side: THREE.DoubleSide }))
  cut.rotation.set(-1.35, 0.3, 0.25)
  cut.position.set(right + 1.4, 0.22, GAP.z + 0.3)
  scene.add(cut)

  // ---- Trees: broad savanna crowns
  const crown = new THREE.IcosahedronGeometry(1, 2)
  const spots = crown.attributes.position
  for (let i = 0; i < spots.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(spots, i)
    v.multiplyScalar(1 + 0.16 * Math.sin(v.x * 7) * Math.cos(v.z * 6 + v.y * 5))
    spots.setXYZ(i, v.x, v.y, v.z)
  }
  crown.computeVertexNormals()
  const trees: [number, number, number][] = []
  while (trees.length < 46) {
    const x = -85 + random() * 170
    const z = -62 + random() * 124
    const inside = Math.abs(x) < 36 && Math.abs(z) < 25
    const onRoad = z > 21 && z < 35
    const onPath = x > 28 && z > -3 && z < 13
    if (!inside && !onRoad && !onPath) trees.push([x, z, 0.75 + random() * 0.8])
  }
  const leaves = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), trees.length * 3)
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.2, 3.4, 7), mat(0x54402c), trees.length)
  const place = new THREE.Matrix4()
  trees.forEach(([x, z, size], i) => {
    trunks.setMatrixAt(i, place.compose(new THREE.Vector3(x, 1.7 * size, z), new THREE.Quaternion(), new THREE.Vector3(size, size, size)))
    for (let c = 0; c < 3; c++) {
      const wide = (1.7 + random() * 0.9) * size
      leaves.setMatrixAt(i * 3 + c, place.compose(
        new THREE.Vector3(x + (random() - 0.5) * 2.4 * size, (3.7 + random() * 0.7) * size, z + (random() - 0.5) * 2.4 * size),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, random() * 6, 0)), new THREE.Vector3(wide, wide * 0.48, wide),
      ))
      leaves.setColorAt(i * 3 + c, new THREE.Color().setHSL(0.2 + random() * 0.06, 0.32, 0.23 + random() * 0.08))
    }
  })
  leaves.castShadow = trunks.castShadow = leaves.receiveShadow = true
  scene.add(leaves, trunks)

  // ---- Lamp posts over the yard
  const floods: THREE.SpotLight[] = []
  const lampHeads = new THREE.MeshStandardMaterial({ color: 0x8d918d, emissive: 0xfff1d2, emissiveIntensity: 0 })
  for (const [x, z, tx, tz] of [[15, 9.5, 9, -2], [-1.5, -7, 9, -1], [-14, 12, -9, 8]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 8, 10), steel)
    pole.position.set(x, 4, z)
    pole.castShadow = true
    scene.add(pole)
    const head = box(1.1, 0.16, 0.5, lampHeads, x, 8.02, z)
    head.rotation.y = Math.atan2(tx - x, tz - z)
    const light = new THREE.SpotLight(0xffeccb, 0, 34, 0.85, 0.7, 1.1)
    light.position.set(x, 8, z)
    light.target.position.set(tx, 0, tz)
    scene.add(light, light.target)
    floods.push(light)
  }
  floods[0].castShadow = true
  floods[0].shadow.mapSize.set(1024, 1024)
  floods[0].shadow.bias = -0.0008

  return { ground, road, windows, roomLight, floods, lampHeads, steel, box }
}
