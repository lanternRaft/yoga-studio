import * as THREE from '../vendor/three.module.min.js'
import { createTeacher } from './teacher.js'
import { createPosePlayer } from './motion.js'

function matSurface() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 448
  const context = canvas.getContext('2d')
  context.fillStyle = '#9a88b8'
  context.fillRect(0, 0, 1024, 448)
  const pixels = context.getImageData(0, 0, 1024, 448)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = Math.sin(i * 12.9898) * 43758.5453
    const variation = ((grain - Math.floor(grain)) - .5) * 14
    for (let c = 0; c < 3; c++) pixels.data[i + c] += variation
  }
  context.putImageData(pixels, 0, 0)
  context.strokeStyle = 'rgba(253, 241, 249, .29)'
  context.lineWidth = 2
  context.beginPath()
  context.roundRect(28, 28, 968, 392, 26)
  context.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function addMat(scene) {
  const length = 2.08
  const width = .86
  const corner = .065
  const left = -length / 2
  const bottom = -width / 2
  const right = -left
  const top = -bottom
  const outline = new THREE.Shape()
    .moveTo(left + corner, bottom)
    .lineTo(right - corner, bottom)
    .quadraticCurveTo(right, bottom, right, bottom + corner)
    .lineTo(right, top - corner)
    .quadraticCurveTo(right, top, right - corner, top)
    .lineTo(left + corner, top)
    .quadraticCurveTo(left, top, left, top - corner)
    .lineTo(left, bottom + corner)
    .quadraticCurveTo(left, bottom, left + corner, bottom)

  const surface = new THREE.ShapeGeometry(outline, 24)
  const uv = surface.attributes.uv
  const pos = surface.attributes.position
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, pos.getX(i) / length + .5, pos.getY(i) / width + .5)
  }
  const topMesh = new THREE.Mesh(surface, new THREE.MeshStandardMaterial({ map: matSurface(), roughness: .96 }))
  topMesh.rotation.x = -Math.PI / 2
  topMesh.position.set(-.062, 0, 0)
  topMesh.receiveShadow = true
  scene.add(topMesh)

  const edge = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outline, { depth: .014, bevelEnabled: false, curveSegments: 24 }),
    new THREE.MeshStandardMaterial({ color: '#796492', roughness: .85 }),
  )
  edge.rotation.x = -Math.PI / 2
  edge.position.set(-.062, -.0145, 0)
  edge.castShadow = true
  edge.receiveShadow = true
  scene.add(edge)
}

function areaShade(scene) {
  const size = 256
  const surface = document.createElement('canvas')
  surface.width = surface.height = size
  const context = surface.getContext('2d')
  const shade = context.createRadialGradient(128, 128, 10, 128, 128, 127)
  shade.addColorStop(0, 'rgba(70, 44, 84, .26)')
  shade.addColorStop(.45, 'rgba(76, 47, 91, .18)')
  shade.addColorStop(1, 'rgba(75, 46, 91, 0)')
  context.fillStyle = shade
  context.fillRect(0, 0, size, size)
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.7, 2.0),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(surface), transparent: true, depthWrite: false }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(-.025, -.027, -.03)
  scene.add(mesh)
}

export async function createStudio(container, reduceMotion, clearCamera, onMoving = () => {}) {
  const scene = new THREE.Scene()
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.14
  container.append(renderer.domElement)

  const camera = new THREE.OrthographicCamera()
  scene.add(new THREE.HemisphereLight('#fff4ef', '#ac99c2', 2.0))
  const sun = new THREE.DirectionalLight('#fff2e3', 2.35)
  sun.position.set(-2.1, 5.4, 2.9)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -1.8
  sun.shadow.camera.right = sun.shadow.camera.top = 1.8
  sun.shadow.camera.near = .1
  sun.shadow.camera.far = 8
  sun.shadow.normalBias = .010
  sun.shadow.bias = -.00025
  sun.shadow.radius = 4
  scene.add(sun)

  const bounce = new THREE.DirectionalLight('#ddd9ff', .9)
  bounce.position.set(.8, 1, -3)
  scene.add(bounce)

  const floorShadow = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ color: '#523e6d', opacity: .18 }))
  floorShadow.rotation.x = -Math.PI / 2
  floorShadow.position.y = -.028
  floorShadow.receiveShadow = true
  scene.add(floorShadow)
  areaShade(scene)
  addMat(scene)
  let teacher = await createTeacher(scene)
  teacher.show()
  let player = createPosePlayer(teacher.physics.targets, 0, onMoving)
  let modelRequest = 0
  let debugVisible = false
  let focusY = .39
  let viewHeight = 1.48

  let frame = 0
  let phi = .20
  let elevation = .20
  let phiGoal = phi
  let elevationGoal = elevation
  let drag
  let previousFrame
  let paused = document.hidden

  function render() {
    const length = 4
    const points = Object.values(player.goals).flatMap(goal => [goal.start.y, goal.end.y])
    const minimum = Math.min(0, ...points)
    const maximum = Math.max(...points) + .07
    const easing = reduceMotion() ? 1 : .16
    focusY = THREE.MathUtils.lerp(focusY, (minimum + maximum) / 2, easing)
    viewHeight = THREE.MathUtils.lerp(viewHeight, Math.max(1.48, maximum - minimum + .32), easing)
    const aspect = container.clientWidth / Math.max(1, container.clientHeight)
    const horizontal = Math.max(2.52, viewHeight * aspect)
    camera.left = -horizontal / 2
    camera.right = horizontal / 2
    camera.top = horizontal / (2 * aspect)
    camera.bottom = -horizontal / (2 * aspect)
    camera.near = .01
    camera.far = 20
    camera.updateProjectionMatrix()
    const y = focusY
    camera.position.set(
      Math.sin(phi) * length * Math.cos(elevation),
      Math.sin(elevation) * length + y,
      Math.cos(phi) * length * Math.cos(elevation),
    )
    camera.lookAt(-.04, y, 0)
    renderer.render(scene, camera)
  }

  function resize() {
    const width = container.clientWidth
    const height = container.clientHeight
    if (!width || !height) return

    renderer.setSize(width, height, false)
    render()
  }

  function tick(now) {
    frame = 0
    if (paused) return
    const elapsed = previousFrame ? Math.min((now - previousFrame) / 1000, .05) : 1 / 60
    const goals = player.advance(elapsed)
    const distance = Math.abs(phiGoal - phi) + Math.abs(elevationGoal - elevation)
    if (distance > .001 && !reduceMotion()) {
      const easing = 1 - Math.exp(-elapsed / .1)
      phi = THREE.MathUtils.lerp(phi, phiGoal, easing)
      elevation = THREE.MathUtils.lerp(elevation, elevationGoal, easing)
    } else {
      phi = phiGoal
      elevation = elevationGoal
    }
    if (!reduceMotion()) teacher.update(elapsed, goals)
    previousFrame = now
    render()
    if (!reduceMotion() || distance > .001) queue()
    else previousFrame = undefined
  }

  function queue() {
    if (!frame) frame = requestAnimationFrame(tick)
  }

  resize()
  queue()
  document.addEventListener('visibilitychange', () => {
    paused = document.hidden
    previousFrame = undefined
    if (!paused) queue()
  })
  new ResizeObserver(resize).observe(container)

  const canvas = renderer.domElement
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    container.dispatchEvent(new Event('studio-unavailable', { bubbles: true }))
  })
  canvas.addEventListener('webglcontextrestored', () => {
    queue()
    container.dispatchEvent(new Event('studio-restored', { bubbles: true }))
  })
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
    canvas.setPointerCapture(event.pointerId)
  })
  canvas.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (!dx && !dy) return
    phiGoal -= dx * .009
    elevationGoal = THREE.MathUtils.clamp(elevationGoal + dy * .007, .08, 1.0)
    drag.x = event.clientX
    drag.y = event.clientY
    clearCamera()
    queue()
  })
  canvas.addEventListener('lostpointercapture', () => { drag = undefined })

  return {
    get physics() { return teacher.physics },
    setDebug(visible) { debugVisible = visible; teacher.setDebug(visible); queue() },
    nudge() { teacher.nudge(); queue() },
    show(pose, { replay = false } = {}) {
      player.select(pose, { replay, immediate: reduceMotion() })
      if (reduceMotion()) teacher.reset(pose)
      queue()
    },
    async setModel(id) {
      const request = ++modelRequest
      const next = await createTeacher(scene, id)
      if (request !== modelRequest) { next.dispose(); return }
      const pose = player.selected
      next.reset(pose)
      const previous = teacher
      teacher = next
      player = createPosePlayer(teacher.physics.targets, pose, onMoving)
      teacher.setDebug(debugVisible)
      teacher.show()
      previous.dispose()
      onMoving(false)
      queue()
    },
    view(angle) {
      const destination = angle === 'front' ? -1.49 : .20
      phiGoal = phi + Math.atan2(Math.sin(destination - phi), Math.cos(destination - phi))
      elevationGoal = angle === 'front' ? .43 : .20
      queue()
    },
  }
}
