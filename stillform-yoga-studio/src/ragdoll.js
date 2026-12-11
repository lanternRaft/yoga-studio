import * as THREE from '../vendor/three.module.min.js'
import RAPIER from '../vendor/rapier.mjs'
import { v, q, createPoseTargets } from './poses.js'

export const PHYSICS_STEP = 1 / 180
const supportProfiles = {
  pelvis: { stiffness: 700, mass: 30, gravityCompensation: 2.9 },
  hand: { stiffness: 650, mass: 2.5, gravityCompensation: 9.81 },
  foot: { stiffness: 650, mass: 1.5, gravityCompensation: 9.81 },
}

export async function createRagdoll(rig, scene) {
  await RAPIER.init()
  const targets = createPoseTargets(rig)
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = PHYSICS_STEP
  world.numSolverIterations = 12
  world.numInternalPgsIterations = 2
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -.025, 0))
  world.createCollider(RAPIER.ColliderDesc.cuboid(2, .025, 1).setFriction(1.2).setRestitution(0), ground)

  const initial = targets.sample(0)
  const parts = new Map()
  for (const definition of targets.segments) {
    const goal = initial[definition.name]
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(...goal.center.toArray()).setRotation(goal.rotation)
      .setLinearDamping(1.2).setAngularDamping(2).setCcdEnabled(true)
      .setAdditionalSolverIterations(4))
    let shape
    if (definition.contactBox) {
      const { halfExtents, offset } = definition.contactBox
      shape = RAPIER.ColliderDesc.cuboid(...halfExtents).setTranslation(...offset)
    } else if (definition.name.startsWith('hand')) shape = RAPIER.ColliderDesc.cuboid(.037, definition.length * .48, .014)
    else if (definition.name.startsWith('foot')) shape = RAPIER.ColliderDesc.cuboid(.032, definition.length * .47, .019)
    else shape = RAPIER.ColliderDesc.capsule(Math.max(.006, definition.length * .5 - definition.radius - .018), definition.radius)
    const collider = world.createCollider(shape.setMass(definition.mass).setFriction(1.1).setRestitution(0).setContactSkin(.001), body)
    const support = supportProfiles[definition.name.split('_')[0]] ?? { stiffness: 260, mass: definition.mass, gravityCompensation: 9.81 }
    parts.set(definition.name, { ...definition, support, body, collider, goal, previous: goal.center.clone(), previousRotation: goal.rotation.clone() })
  }

  const drives = []
  for (const part of parts.values()) {
    const reference = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(...part.goal.center.toArray()).setRotation(part.goal.rotation))
    const joint = world.createImpulseJoint(RAPIER.JointData.generic(v(), v(), v(1, 0, 0), 0), reference, part.body, true)
    // Rapier exposes generic angular drives through its public low-level joint set.
    // The reference has no colliders. The visible segment remains fully dynamic.
    for (const axis of [RAPIER.JointAxis.AngX, RAPIER.JointAxis.AngY, RAPIER.JointAxis.AngZ]) {
      world.impulseJoints.raw.jointConfigureMotorModel(joint.handle, axis, RAPIER.MotorModel.AccelerationBased)
      world.impulseJoints.raw.jointConfigureMotorPosition(joint.handle, axis, 0, 6000, 150)
      world.impulseJoints.raw.jointSetMotorMaxForce(joint.handle, axis, 300)
    }
    drives.push({ reference, part })
  }

  const joints = []
  for (const part of parts.values()) {
    if (!part.parent) continue
    const parent = parts.get(part.parent)
    const position = part.goal.start
    const anchorA = position.clone().sub(parent.goal.center).applyQuaternion(parent.goal.rotation.clone().invert())
    const anchorB = position.clone().sub(part.goal.center).applyQuaternion(part.goal.rotation.clone().invert())
    const hinge = /^(calf|lowerarm)/.test(part.name)
    const definition = hinge
      ? RAPIER.JointData.revolute(anchorA, anchorB, { x: 1, y: 0, z: 0 })
      : RAPIER.JointData.spherical(anchorA, anchorB)
    const joint = world.createImpulseJoint(definition, parent.body, part.body, true)
    joint.setContactsEnabled(part.name.startsWith('calf'))
    if (hinge) {
      if (part.name.startsWith('calf')) joint.setLimits(-.035, 2.88)
      else joint.setLimits(-2.65, .035)
      joint.configureMotorModel(RAPIER.MotorModel.AccelerationBased)
      joint.setMotorMaxForce(140)
    }
    joints.push({ joint, parent, part, hinge })
  }

  // Articulated segments sharing a shoulder or hip need clearance at the attachment.
  // Non-neighboring segments, including torso/thigh and thigh/calf, retain contact response.
  const skipPairs = new Set()
  for (const a of parts.values()) {
    for (const b of parts.values()) {
      if (a === b) continue
      if (a.parent === b.parent && a.parent && !a.name.startsWith('thigh')) skipPairs.add([a.collider.handle, b.collider.handle].sort().join(':'))
    }
  }
  const hooks = {
    filterContactPair(handleA, handleB) {
      return skipPairs.has([handleA, handleB].sort().join(':')) ? null : RAPIER.SolverFlags.COMPUTE_IMPULSES
    },
  }
  for (const part of parts.values()) part.collider.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS)

  let debugVisible = false
  let debugLines
  let amount = 0
  let simulationTime = 0
  let safetyResets = 0
  const relative = q()
  const euler = new THREE.Euler(0, 0, 0, 'XYZ')

  function setTargets(value) {
    amount = value
    const goals = targets.sample(amount)
    for (const part of parts.values()) part.goal = goals[part.name]
  }

  function step() {
    for (const part of parts.values()) {
      part.previous.copy(part.body.translation())
      part.previousRotation.copy(part.body.rotation())
    }
    for (const { joint, parent, part, hinge } of joints) {
      relative.copy(parent.goal.rotation).invert().multiply(part.goal.rotation)
      euler.setFromQuaternion(relative, 'XYZ')
      if (hinge) joint.configureMotorPosition(THREE.MathUtils.clamp(euler.x, -3.0, 3.0), 3000, 105)
    }

    for (const { reference, part } of drives) {
      reference.setNextKinematicRotation(part.goal.rotation)
      reference.setNextKinematicTranslation(part.goal.center)
    }

    for (const part of parts.values()) {
      const body = part.body
      body.resetForces(false)
      body.resetTorques(false)

      // Bounded support forces preserve placement while contacts can push back.
      const error = part.goal.center.clone().sub(v().copy(body.translation()))
      const velocity = v().copy(body.linvel())
      const { stiffness, mass, gravityCompensation } = part.support
      const force = error.multiplyScalar(stiffness).addScaledVector(velocity, -2 * Math.sqrt(stiffness))
      force.y += gravityCompensation
      body.addForce(force.multiplyScalar(mass).clampLength(0, mass * 150), true)
    }
    world.step(undefined, hooks)
    simulationTime += PHYSICS_STEP
    if ([...parts.values()].some(part => !Number.isFinite(part.body.translation().y) || Math.abs(part.body.translation().y) > 4)) {
      safetyResets++
      reset(amount)
    }
  }

  function reset(value) {
    setTargets(value)
    for (const { reference, part } of drives) {
      reference.setTranslation(part.goal.center, true)
      reference.setRotation(part.goal.rotation, true)
      reference.setNextKinematicRotation(part.goal.rotation)
      reference.setNextKinematicTranslation(part.goal.center)
    }
    for (const part of parts.values()) {
      part.body.setTranslation(part.goal.center, true)
      part.body.setRotation(part.goal.rotation, true)
      part.body.setLinvel(v(), true)
      part.body.setAngvel(v(), true)
      part.body.resetForces(false)
      part.body.resetTorques(false)
      part.previous.copy(part.goal.center)
      part.previousRotation.copy(part.goal.rotation)
    }
  }

  function updateDebug() {
    if (!debugVisible || !scene) return
    const buffers = world.debugRender()
    if (!debugLines) {
      debugLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .65, depthTest: false }))
      debugLines.frustumCulled = false
      debugLines.renderOrder = 20
      scene.add(debugLines)
    }
    debugLines.geometry.setAttribute('position', new THREE.BufferAttribute(buffers.vertices, 3))
    debugLines.geometry.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 4))
    debugLines.visible = true
  }

  function transforms(alpha = 1) {
    return new Map([...parts].map(([name, part]) => [name, {
      position: part.previous.clone().lerp(v().copy(part.body.translation()), alpha),
      rotation: part.previousRotation.clone().slerp(q().copy(part.body.rotation()), alpha),
    }]))
  }

  function stats() {
    let maxError = 0
    let groundContacts = 0
    let bodyContacts = 0
    for (const part of parts.values()) {
      maxError = Math.max(maxError, part.goal.center.distanceTo(v().copy(part.body.translation())))
      world.contactPairsWith(part.collider, other => {
        world.contactPair(part.collider, other, manifold => {
          if (!manifold.numContacts()) return
          if (other.parent().handle === ground.handle) groundContacts++
          else bodyContacts++
        })
      })
    }
    return { simulationTime, safetyResets, maxError, groundContacts, bodyContacts: bodyContacts / 2, bodyCount: parts.size }
  }

  return {
    parts, targets, world, setTargets, step, reset, transforms, updateDebug, stats,
    setDebug(visible) { debugVisible = visible; if (debugLines) debugLines.visible = visible },
    nudge() { parts.get('torso').body.applyImpulse({ x: 3, y: 0, z: 12 }, true) },
    dispose() { debugLines?.geometry.dispose(); debugLines?.material.dispose(); if (debugLines) scene?.remove(debugLines); world.free() },
  }
}
