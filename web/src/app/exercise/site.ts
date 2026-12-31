import { animate } from 'animejs'
import * as THREE from 'three'
import { Drone, PatrolCar, Person, type Pose } from './figures'
import { buildScenery, GAP, ONLY_DIRECTOR } from './scenery'

export type Weather = 'day' | 'night' | 'rain'
export type Shot = 'wide' | 'follow' | 'camera' | 'room' | 'patrol' | 'drone' | 'arrival' | 'end'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const curve = (...points: [number, number][]) => new THREE.CatmullRomCurve3(points.map(([x, z]) => V(x, 0, z)), false, 'centripetal')

const WAY_IN = curve([38, 8], [34, 4], [GAP.x, GAP.z], [23, 1.6], [16, 0.6], [11, -0.6], [8, -2.4])
const PROWL = curve([8, -2.4], [6.4, -3.6], [8, -4.6], [11.6, -3.8], [12.4, -1.4], [10, 0.2], [8, -2.4])
const WAY_OUT = curve([8, -2.4], [12, -0.4], [18, 1], [GAP.x, GAP.z], [38, 8], [52, 14])
const DRIVE = curve([-66, 26.3], [-34, 26.3], [-20, 26.2], [-14.4, 22], [-13.6, 14], [-9.5, 7], [-3.4, 3.2], [0.4, 1.4])
/** Degrees the drone's camera sees, top to bottom. 45 is about what a common camera drone sees without zoom. */
const airFov = (zoom: number) => (2 * Math.atan(Math.tan(Math.PI / 8) / zoom) * 180) / Math.PI
const DRONE_HOME = V(-20.4, 3.75, 8.4)

/** Where the security camera hangs and looks. The zone saved for the camera "exercise" was worked out from these numbers. */
const CCTV = { at: V(1, 6.2, 11.5), looks: V(9.5, 0.2, -1), fov: 42 }

const LOOK: Record<Weather, {
  sky: number; fog: number; far: number; sun: number; sunColor: number; sky2: number; fill: number; flood: number; lit: number; wet: number; exposure: number
}> = {
  day: { sky: 0xb8c8cc, fog: 0xc3cdca, far: 190, sun: 3.1, sunColor: 0xfff0d6, sky2: 0xdbe8ee, fill: 1.5, flood: 0, lit: 0, wet: 0.92, exposure: 0.92 },
  night: { sky: 0x0d1418, fog: 0x10181c, far: 130, sun: 0.5, sunColor: 0x9db8dc, sky2: 0x7f9cb8, fill: 0.75, flood: 95, lit: 1, wet: 0.92, exposure: 1.15 },
  rain: { sky: 0x0c1114, fog: 0x141b1f, far: 82, sun: 0.3, sunColor: 0x9db8dc, sky2: 0x7c93a6, fill: 0.62, flood: 90, lit: 1, wet: 0.34, exposure: 1.15 },
}

/** The practice site: a small film set. The page tells it what happened, and it plays it out. */
export class Site {
  readonly cctv = new THREE.PerspectiveCamera(CCTV.fov, 16 / 9, 0.1, 160)
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private eye = new THREE.PerspectiveCamera(42, 1, 0.1, 400)
  private scenery: ReturnType<typeof buildScenery>
  private sun = new THREE.DirectionalLight()
  private sky = new THREE.HemisphereLight(0xffffff, 0x6d6247, 1)
  private rain = makeRain()
  private intruder = new Person({ top: 0x7a2f28, legs: 0x27303c })
  private guard = new Person({ top: 0x28384e, legs: 0x1d2632, vest: true, cap: 0x1a222e })
  private alone = this.intruder // the one a drone was sent to find
  private officers = [0, 1].map(() => new Person({ top: 0x28384e, legs: 0x1d2632, vest: true, cap: 0x1a222e }))
  private car = new PatrolCar()
  private drone = new Drone()
  private target = redRing()
  private signal = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff5236 }))
  private trail: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>
  private wire = new THREE.CatmullRomCurve3([CCTV.at.clone(), V(-6, 10, 11), V(-17.6, 4.4, 9)])

  /** Numbers the animations change over time. */
  private play = { shot: 1, car: 0, drone: 0, light: 0, signal: 0 }
  private shotName: Shot = 'wide'
  private from = { at: V(-34, 17, 38), look: V(2, 0, 0) }
  private look = V(2, 0, 0)
  private route: THREE.CatmullRomCurve3 | null = null
  private walked = 0
  private pose: Pose = 'stand'
  private pause = 0
  private officersOut = false
  private time = 0
  private last = 0
  private frame = 0
  private running: { cancel(): unknown }[] = []
  private weather: Weather = 'night'
  /** Seconds the intruder has spent inside the yard. */
  inYard = 0
  onFrame: (() => void) | null = null
  /** Set this to look through the drone's own camera instead of the film camera. */
  private air: { at: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null

  constructor(private canvas: HTMLCanvasElement, private calm: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.autoClear = false
    this.scene.fog = new THREE.Fog(0, 40, 150)
    this.scenery = buildScenery(this.scene)

    this.sun.position.set(-26, 42, 24)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0006
    Object.assign(this.sun.shadow.camera, { left: -46, right: 46, top: 40, bottom: -40, near: 5, far: 120 })
    this.scene.add(this.sun, this.sky, this.rain)

    this.cctv.position.copy(CCTV.at)
    this.cctv.lookAt(CCTV.looks)
    this.cctv.updateMatrixWorld()
    this.addCameraPole()

    this.trail = new THREE.Mesh(new THREE.TubeGeometry(this.wire, 60, 0.035, 6), new THREE.MeshBasicMaterial({ color: 0xff5236, transparent: true, opacity: 0 }))
    for (const extra of [this.target, this.signal, this.trail]) {
      extra.traverse((o) => o.layers.set(ONLY_DIRECTOR))
      this.scene.add(extra)
    }
    this.eye.layers.enable(ONLY_DIRECTOR)

    this.scene.add(this.intruder.root, this.guard.root, this.car.root, ...this.officers.map((o) => o.root))
    this.drone.addTo(this.scene)
    this.setWeather('night')
    this.reset()
    this.step(0)
    this.frame = requestAnimationFrame(this.tick)
  }

  // ---------------------------------------------------------------- what the page can ask for

  setWeather(weather: Weather) {
    this.weather = weather
    const l = LOOK[weather]
    this.scene.background = new THREE.Color(l.sky)
    const fog = this.scene.fog as THREE.Fog
    fog.color.set(l.fog)
    fog.near = l.far * 0.3
    fog.far = l.far
    this.sun.intensity = l.sun
    this.sun.color.set(l.sunColor)
    this.sky.intensity = l.fill
    this.sky.color.set(l.sky2)
    this.scenery.ground.roughness = l.wet
    this.scenery.road.roughness = l.wet
    this.scenery.windows.emissiveIntensity = l.lit * 1.5
    this.scenery.lampHeads.emissiveIntensity = l.lit * 4
    this.scenery.roomLight.intensity = l.lit * 22
    for (const flood of this.scenery.floods) flood.intensity = l.flood
    for (const lamp of this.car.lamps) lamp.intensity = l.lit * 130
    this.renderer.toneMappingExposure = l.exposure
    this.rain.visible = weather === 'rain'
  }

  reset() {
    for (const r of this.running) r.cancel()
    this.running = []
    Object.assign(this.play, { shot: 1, car: 0, drone: 0, light: 0, signal: 0 })
    this.route = null
    this.pose = 'stand'
    this.inYard = 0
    this.officersOut = false
    this.car.flashing = false
    this.intruder.root.visible = this.guard.root.visible = false
    this.intruder.root.position.copy(WAY_IN.getPoint(0))
    for (const o of this.officers) o.root.visible = false
    this.target.visible = false
    this.trail.material.opacity = 0
    this.shot('wide', 0)
  }

  /** Someone walks out of the trees, through the gap and into the yard. */
  approach() {
    this.intruder.root.visible = true
    this.follow(WAY_IN)
    this.shot('follow', 2600)
  }

  /** The AI saw them: a signal runs from the camera to the control room. */
  alert() {
    this.target.visible = true
    this.shot('room', 1500)
    this.trail.material.opacity = 0.45
    this.run({ signal: [0, 1], duration: 1700, ease: 'inOutQuad' }, () => { this.trail.material.opacity = 0 })
  }

  /** The patrol car drives in and the drone takes off. Finishes when the car has stopped. */
  async dispatch() {
    this.car.flashing = true
    this.shot('drone', 1400)
    this.run({ drone: 1, duration: 6500, ease: 'inOutCubic' })
    this.run({ light: 1, duration: 1200, delay: 3800, ease: 'outQuad' })
    this.later(4200, () => this.shot('patrol', 1300))
    await new Promise<void>((done) => this.run({ car: 1, duration: 9500, delay: 1200, ease: 'inOutSine' }, done))
  }

  arrive() {
    this.shot('arrival', 1500)
    this.route = null
    this.pose = 'surrender'
    this.officersOut = true
    this.officers.forEach((officer, i) => {
      officer.root.visible = true
      officer.root.position.set(0.6, 0, i ? 3.1 : -0.3)
    })
  }

  close() {
    this.car.flashing = false
    this.target.visible = false
    this.shot('end', 4200)
  }

  /** The operator decided it was nothing, so nobody comes and they walk off. */
  leave() {
    this.target.visible = false
    this.follow(WAY_OUT)
    this.shot('follow', 1600)
  }

  /** Puts one person in the yard, for a drone to find. The guard doesn't move. */
  someone(who: 'walking' | 'guard' | 'still' | 'lying') {
    this.reset()
    this.alone = who === 'guard' ? this.guard : this.intruder
    const { root } = this.alone
    root.visible = true
    if (who === 'walking') return this.follow(PROWL)
    root.position.set(9, who === 'lying' ? 0.17 : 0, -1.5)
    root.rotation.set(who === 'lying' ? -Math.PI / 2 : 0, 0.7, 0, 'YXZ')
  }
  /** Turns the person who isn't walking. Only for measuring. */
  face(angle: number) { this.alone.root.rotation.y = angle }

  /**
   * The drone's camera: `height` in metres, `away` metres from the middle of the yard, `turn` around it in radians.
   * It always looks at the yard, the way an operator would hold it.
   */
  fly(height: number, away: number, turn: number, zoom = 1) {
    const look = V(9, 0.9, -1.5)
    this.air = { at: V(look.x + Math.sin(turn) * away, height, look.z + Math.cos(turn) * away), look, fov: airFov(zoom) }
    this.eye.layers.disable(ONLY_DIRECTOR)
    this.drone.unseen = true
    if (this.eye.fov !== this.air.fov) {
      this.eye.fov = this.air.fov
      this.eye.updateProjectionMatrix()
    }
  }

  /** The box around the person in the drone's picture, 0 to 1. Only for measuring the AI against. */
  truth(): [number, number, number, number] {
    const spot = V(0, 0, 0)
    const box = [1, 1, 0, 0]
    this.alone.root.updateWorldMatrix(true, true)
    this.eye.updateMatrixWorld()
    this.alone.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const points = o.geometry.attributes.position
      for (let i = 0; i < points.count; i++) {
        spot.fromBufferAttribute(points, i).applyMatrix4(o.matrixWorld).project(this.eye)
        const [x, y] = [(spot.x + 1) / 2, (1 - spot.y) / 2]
        box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
      }
    })
    return box as [number, number, number, number]
  }

  /** Draws the page's own view onto `out`. Call it straight after a frame, or right after `step`. */
  photo(out: HTMLCanvasElement, draw = false) {
    if (draw) this.draw()
    out.getContext('2d')!.drawImage(this.canvas, 0, 0, out.width, out.height)
  }

  shot(name: Shot, ms = 1600) {
    this.from = { at: this.eye.position.clone(), look: this.look.clone() }
    this.shotName = name
    if (this.calm || ms === 0) this.play.shot = 1 // reduced motion: cut instead of flying
    else {
      this.play.shot = 0
      this.run({ shot: 1, duration: ms, ease: 'inOutCubic' })
    }
  }

  /** Draws what the security camera sees onto `out`. Call it inside onFrame. */
  capture(out: HTMLCanvasElement) {
    const { width: w, height: h } = this.canvas
    const scale = Math.min(1, w / 768, h / 432)
    const [cw, ch] = [Math.floor(768 * scale), Math.floor(432 * scale)]
    if (cw < 64) return false
    const ratio = this.renderer.getPixelRatio()
    this.renderer.setScissorTest(true)
    this.renderer.setScissor(0, 0, cw / ratio, ch / ratio)
    this.renderer.setViewport(0, 0, cw / ratio, ch / ratio)
    this.renderer.clear()
    this.renderer.render(this.scene, this.cctv)
    this.renderer.setScissorTest(false)
    // The page's own view is painted over this straight after, so the visitor never sees it.
    out.getContext('2d')!.drawImage(this.canvas, 0, h - ch, cw, ch, 0, 0, out.width, out.height)
    return true
  }

  resize(width: number, height: number) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    this.renderer.setSize(width, height, false)
    this.eye.aspect = width / height
    this.eye.fov = this.air ? this.air.fov : width < height ? 56 : 42
    this.eye.updateProjectionMatrix()
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    for (const r of this.running) r.cancel()
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.geometry.dispose()
      for (const m of [o.material].flat()) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
        m.dispose()
      }
    })
    this.renderer.dispose()
  }

  // ---------------------------------------------------------------- how it moves

  private run(to: Record<string, unknown>, done?: () => void) {
    this.running.push(animate(this.play, { ...to, onComplete: () => done?.() }))
  }
  private later(ms: number, then: () => void) {
    const timer = setTimeout(then, ms)
    this.running.push({ cancel: () => clearTimeout(timer) })
  }
  private follow(route: THREE.CatmullRomCurve3) {
    this.route = route
    this.walked = 0
    this.pause = 0
    this.pose = 'walk'
  }

  /** Each shot says where the film camera is and what it looks at, this instant. */
  private view(name: Shot): [THREE.Vector3, THREE.Vector3] {
    const who = this.intruder.root.position
    const car = this.car.root.position
    const drift = this.calm ? 0 : Math.sin(this.time * 0.12)
    switch (name) {
      case 'wide': return [V(-30 + drift * 7, 15 + drift, 37), V(3, 0, -1)]
      case 'follow': return [V(who.x + 5.4, 2.5, who.z + 6.6), V(who.x - 1.6, 1.15, who.z - 0.6)]
      case 'camera': return [CCTV.at.clone(), CCTV.looks.clone()]
      case 'room': return [V(11 + drift, 15, 39), V(-3.6, 1, 2)]
      case 'drone': return [this.drone.root.position.clone().add(V(-5.4, 2.2, 7.2)), this.drone.root.position.clone().lerp(who, 0.25)]
      case 'patrol': return [V(car.x + 9.5, 2.3, car.z + 7), V(car.x + 1, 1, car.z)]
      case 'arrival': return [V(1.8 + drift * 1.2, 3.3, 10.4), V(6.4, 1.1, -1.4)]
      case 'end': return [V(-20 + drift * 6, 20, 34), V(4, 0, -2)]
    }
  }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick)
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016)
    this.last = now
    this.step(dt)
    if (!this.air) this.onFrame?.() // the security camera's picture is painted first, then covered
    this.draw()
    if (this.air) this.onFrame?.() // the drone's picture is this picture
  }

  private draw() {
    this.renderer.setViewport(0, 0, this.canvas.width / this.renderer.getPixelRatio(), this.canvas.height / this.renderer.getPixelRatio())
    this.renderer.clear()
    this.renderer.render(this.scene, this.eye)
  }

  step(dt: number) {
    this.time += dt
    this.moveIntruder(dt)
    this.moveCar()
    this.moveOfficers(dt)
    this.moveDrone()
    this.target.position.copy(this.intruder.root.position).setY(0.06)
    this.target.rotation.y = this.calm ? 0 : this.time * 0.7
    this.signal.visible = this.play.signal > 0 && this.play.signal < 1
    if (this.signal.visible) this.signal.position.copy(this.wire.getPoint(this.play.signal))
    if (this.rain.visible) dropRain(this.rain, this.calm ? 0 : dt, this.eye.position)

    if (this.air) {
      this.eye.position.copy(this.air.at)
      this.eye.lookAt(this.air.look)
      return
    }
    const [at, look] = this.view(this.shotName)
    const blend = this.play.shot
    this.eye.position.lerpVectors(this.from.at, at, blend)
    this.eye.position.y += Math.sin(Math.PI * blend) * this.from.at.distanceTo(at) * 0.14 // long moves rise over the site like a crane
    this.look.lerpVectors(this.from.look, look, blend)
    this.eye.lookAt(this.look)
  }

  private moveIntruder(dt: number) {
    const { root } = this.intruder
    let moved = 0
    if (this.route) {
      const length = this.route.getLength()
      const prowling = this.route === PROWL
      if (this.pause > 0) {
        this.pause -= dt
        this.pose = 'look'
      } else {
        this.pose = 'walk'
        const before = this.walked
        moved = dt * (prowling ? 1.15 : 2.1)
        this.walked += moved
        // Inside the yard they stop to look around every few metres.
        if (prowling && Math.floor(this.walked / 5) > Math.floor(before / 5)) this.pause = 2.2
        if (this.walked >= length) {
          if (this.route === WAY_OUT) {
            this.route = null
            root.visible = false
          } else this.follow(PROWL)
        }
      }
      if (this.route) {
        const t = Math.min(1, this.walked / this.route.getLength())
        root.position.copy(this.route.getPointAt(t))
        turnTo(root, this.route.getTangentAt(t), dt)
      }
    } else if (this.pose === 'surrender') {
      turnTo(root, this.car.root.position.clone().sub(root.position), dt)
    }
    const { x, z } = root.position
    if (root.visible && x > 4 && x < 15 && z > -6 && z < 3) this.inYard += dt
    this.intruder.update(this.pose, moved, this.time, dt)
  }

  private carAt = 0
  private moveCar() {
    const length = DRIVE.getLength()
    const t = this.play.car
    this.car.root.position.copy(DRIVE.getPointAt(t))
    const way = DRIVE.getTangentAt(Math.min(0.999, t))
    this.car.root.rotation.y = Math.atan2(-way.z, way.x)
    this.car.update((t - this.carAt) * length, this.time, this.calm)
    this.carAt = t
  }

  private moveOfficers(dt: number) {
    if (!this.officersOut) return
    const who = this.intruder.root.position
    this.officers.forEach((officer, i) => {
      const post = who.clone().add(i ? V(-1.9, 0, 1.7) : V(-2.4, 0, -0.5))
      const gap = post.sub(officer.root.position)
      const distance = gap.length()
      const moved = distance > 0.08 ? Math.min(distance, dt * 2.3) : 0
      if (moved) officer.root.position.addScaledVector(gap.normalize(), moved)
      turnTo(officer.root, moved ? gap : who.clone().sub(officer.root.position), dt)
      officer.update(moved ? 'walk' : 'stand', moved, this.time + i, dt)
    })
  }

  private moveDrone() {
    const who = this.intruder.root.position
    if (this.air) {
      this.drone.root.position.copy(this.air.at)
      return this.drone.update(this.time, false, this.weather === 'day' ? 0 : this.air.at.y / 8, this.air.look)
    }
    const t = this.play.drone
    const over = V(who.x - 3.2, 7.6, who.z + 3.6)
    const rise = Math.min(1, t / 0.22) // straight up first, then across
    const across = Math.max(0, (t - 0.18) / 0.82)
    const at = V(DRONE_HOME.x, DRONE_HOME.y + rise * 4.6, DRONE_HOME.z).lerp(over, across * across * (3 - 2 * across))
    if (t > 0 && !this.calm) at.add(V(Math.sin(this.time * 0.9) * 0.22, Math.sin(this.time * 1.4) * 0.14, Math.cos(this.time * 0.7) * 0.2))
    const { root } = this.drone
    const speed = at.clone().sub(root.position)
    root.position.copy(at)
    root.rotation.set(THREE.MathUtils.clamp(speed.z * 2, -0.3, 0.3), Math.atan2(who.x - at.x, who.z - at.z), THREE.MathUtils.clamp(-speed.x * 2, -0.3, 0.3))
    this.drone.update(this.time, t > 0 && !this.calm, this.play.light * (this.weather === 'day' ? 0.25 : 1), who)
  }

  private addCameraPole() {
    const { box, steel } = this.scenery
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 6.6, 12), steel)
    pole.position.set(CCTV.at.x - 0.35, 3.3, CCTV.at.z + 0.5)
    pole.castShadow = true
    this.scene.add(pole)
    const housing = box(0.24, 0.22, 0.62, new THREE.MeshStandardMaterial({ color: 0xf1f2ee, roughness: 0.4 }), CCTV.at.x, CCTV.at.y, CCTV.at.z)
    housing.lookAt(CCTV.looks)
    housing.translateZ(-0.45)

    // The four edges of what the camera can see, down to the ground.
    const reach = (x: number, y: number) => {
      const way = V(x, y, 0.5).unproject(this.cctv).sub(CCTV.at).normalize()
      return CCTV.at.clone().addScaledVector(way, Math.min(34, way.y < 0 ? CCTV.at.y / -way.y : 34))
    }
    const corners = [reach(-1, -1), reach(1, -1), reach(1, 1), reach(-1, 1)]
    const faces: number[] = []
    corners.forEach((c, i) => faces.push(...CCTV.at.toArray(), ...c.toArray(), ...corners[(i + 1) % 4].toArray()))
    const cone = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(faces, 3))
    const beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xf7c600, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    const lines = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(corners.flatMap((c) => [CCTV.at.clone(), c])),
      new THREE.LineBasicMaterial({ color: 0xf7c600, transparent: true, opacity: 0.4 }),
    )
    for (const o of [beam, lines]) {
      o.layers.set(ONLY_DIRECTOR)
      this.scene.add(o)
    }
  }
}

function turnTo(root: THREE.Object3D, way: THREE.Vector3, dt: number) {
  const goal = Math.atan2(way.x, way.z)
  const gap = Math.atan2(Math.sin(goal - root.rotation.y), Math.cos(goal - root.rotation.y)) // the short way round
  root.rotation.y += gap * (1 - Math.exp(-dt * 7))
}

/** Four red arcs on the ground around the person the AI has marked. */
function redRing() {
  const group = new THREE.Group()
  const red = new THREE.MeshBasicMaterial({ color: 0xff5236, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
  for (let i = 0; i < 4; i++) {
    const arc = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.94, 20, 1, (i * Math.PI) / 2 + 0.25, Math.PI / 2 - 0.5), red)
    arc.rotation.x = -Math.PI / 2
    group.add(arc)
  }
  return group
}

const DROPS = 2600
function makeRain() {
  const at = new Float32Array(DROPS * 6)
  for (let i = 0; i < DROPS; i++) {
    const [x, y, z] = [(Math.random() - 0.5) * 70, Math.random() * 20, (Math.random() - 0.5) * 70]
    at.set([x, y, z, x + 0.05, y + 0.62, z], i * 6)
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3))
  const rain = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xaebfca, transparent: true, opacity: 0.32 }))
  rain.frustumCulled = false
  return rain
}
function dropRain(rain: THREE.LineSegments, dt: number, eye: THREE.Vector3) {
  // Falls around the yard and the film camera alike, so both views are wet.
  rain.position.set((eye.x + 6) / 2, 0, (eye.z + 2) / 2)
  const at = rain.geometry.attributes.position as THREE.BufferAttribute
  const a = at.array as Float32Array
  for (let i = 0; i < a.length; i += 6) {
    const y = a[i + 1] - 17 * dt
    a[i + 1] = y < 0 ? y + 20 : y
    a[i + 4] = a[i + 1] + 0.62
  }
  at.needsUpdate = true
}
