import * as THREE from '../vendor/three.module.min.js'
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js'
import { poseDetail } from './poses.js'
import { createRagdoll, PHYSICS_STEP } from './ragdoll.js'

export async function createTeacher(scene, id = 'grab3d-woman') {
  const [asset, rig] = await Promise.all([
    new GLTFLoader().loadAsync(new URL('../models/' + id + '.glb', import.meta.url).href),
    fetch(new URL('../models/' + id + '-rig.json', import.meta.url)).then(response => {
      if (!response.ok) throw new Error('The teacher rig could not load.')
      return response.json()
    }),
  ])
  const model = asset.scene
  model.visible = false
  scene.add(model)
  model.updateMatrixWorld(true)
  const bones = []
  const seen = new Set()
  model.traverse(object => {
    if (object.isMesh) {
      object.castShadow = true
      object.receiveShadow = true
      object.frustumCulled = false
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (material.map) material.map.anisotropy = 4
        if (/hair|brow|lash/i.test(object.name)) {
          material.alphaTest = .35
          material.transparent = false
          material.side = THREE.DoubleSide
        }
      }
    }
    if (object.isBone && !seen.has(object.uuid)) {
      seen.add(object.uuid)
      bones.push({ bone: object, position: object.getWorldPosition(new THREE.Vector3()), rotation: object.getWorldQuaternion(new THREE.Quaternion()) })
    }
  })
  const physics = await createRagdoll(rig, scene)
  let accumulator = 0
  let simulate = false
  let currentGoals = physics.targets.sample(0)
  const gestureMesh = model.getObjectByProperty('isSkinnedMesh', true)

  function driver(name) {
    if (physics.parts.has(name)) return physics.parts.get(name)
    if (/^(spine|clavicle)/.test(name)) return physics.parts.get('torso')
    if (/^(head|neck)/.test(name)) return physics.parts.get('head')
    if (name.startsWith('ball')) return physics.parts.get(name.replace('ball', 'foot'))
    if (/^(index|middle|ring|pinky|thumb)/.test(name)) return physics.parts.get('hand_' + name.slice(-1))
    return physics.parts.get('pelvis')
  }
  for (const record of bones) {
    record.part = driver(record.bone.name)
    record.inverseRest = record.part.restFrame.clone().invert()
    if (/^spine_/.test(record.bone.name)) {
      // The lower back follows the hips; the chest reaches the torso driver.
      // Use rig heights because the spine spacing differs between models.
      const base = rig.spine_01.head[1]
      const chest = rig.spine_03.head[1]
      record.spineBlend = THREE.MathUtils.smoothstep(rig[record.bone.name].head[1], base, chest)
    }
  }

  const deltaRotation = new THREE.Quaternion()
  const worldPosition = new THREE.Vector3()
  const worldRotation = new THREE.Quaternion()
  const inverseParent = new THREE.Matrix4()
  const parentRotation = new THREE.Quaternion()
  const pelvisDelta = new THREE.Quaternion()
  const inversePelvisRest = physics.parts.get('pelvis').restFrame.clone().invert()
  const spineDelta = new THREE.Quaternion()
  const spineBase = new THREE.Vector3(...rig.spine_01.head)
  const posedSpineBase = new THREE.Vector3()
  const torsoBaseOffset = new THREE.Vector3()

  function skin(alpha) {
    const transforms = simulate ? physics.transforms(alpha) : undefined
    const detail = currentGoals[poseDetail]
    if (gestureMesh?.morphTargetDictionary?.IndexToThumb !== undefined) {
      gestureMesh.morphTargetInfluences[gestureMesh.morphTargetDictionary.IndexToThumb] = detail?.gesture ?? 0
    }
    const fingertips = new Map()
    const pelvis = physics.parts.get('pelvis')
    const pelvisGoal = currentGoals.pelvis
    const pelvisTransform = transforms?.get('pelvis') ?? { rotation: pelvisGoal.rotation, position: pelvisGoal.center }
    pelvisDelta.copy(pelvisTransform.rotation).multiply(inversePelvisRest)
    posedSpineBase.copy(spineBase).sub(pelvis.center).applyQuaternion(pelvisDelta).add(pelvisTransform.position)
    // Each bone receives the simulated segment transform, including contact corrections.
    // Unsimulated fingers follow their physical palm through their original skin weights.
    for (const record of bones) {
      const { bone, part } = record
      const goal = currentGoals[part.name]
      const transform = transforms?.get(part.name) ?? { rotation: goal.rotation, position: goal.center }
      deltaRotation.copy(transform.rotation).multiply(record.inverseRest)
      worldPosition.copy(record.position).sub(part.center).applyQuaternion(deltaRotation).add(transform.position)
      worldRotation.copy(deltaRotation).multiply(record.rotation)
      if (record.spineBlend !== undefined && (simulate || !detail?.bones?.[bone.name])) {
        // Avoid concentrating the entire pelvis-to-chest bend and twist at
        // spine_01. Keep the chest/shoulders on their simulated torso driver.
        spineDelta.copy(pelvisDelta).slerp(deltaRotation, record.spineBlend)
        worldPosition.copy(record.position).sub(spineBase).applyQuaternion(spineDelta).add(posedSpineBase)
        // Preserve the torso's contact correction at the chest.
        torsoBaseOffset.copy(spineBase).sub(part.center).applyQuaternion(deltaRotation).add(transform.position).sub(posedSpineBase)
        worldPosition.addScaledVector(torsoBaseOffset, record.spineBlend)
        worldRotation.copy(spineDelta).multiply(record.rotation)
      }
      // Distribute palm roll along the forearm while keeping its elbow and wrist in place.
      if (!simulate && bone.name.startsWith('lowerarm_')) {
        const hand = 'hand_' + bone.name.slice(-1)
        const axis = goal.end.clone().sub(goal.start).normalize()
        const handDelta = currentGoals[hand].rotation.clone().multiply(physics.parts.get(hand).restFrame.clone().invert())
        const twist = handDelta.multiply(deltaRotation.clone().invert())
        const projection = axis.x * twist.x + axis.y * twist.y + axis.z * twist.z
        const roll = new THREE.Quaternion(axis.x * projection, axis.y * projection, axis.z * projection, twist.w)
        if (roll.lengthSq() > 1e-8) worldRotation.premultiply(roll.normalize())
      }
      const driven = !simulate && detail?.bones?.[bone.name]
      if (driven) {
        worldPosition.copy(driven.position)
        worldRotation.copy(driven.rotation).multiply(record.rotation)
      }
      const finger = /^(index|middle|ring|pinky|thumb)_(0[123])_([lr])$/.exec(bone.name)
      if (finger) {
        const [name, type, joint, side] = finger
        const spread = { index: .10, middle: .015, ring: -.065, pinky: -.16, thumb: .70 }[type]
        const direction = new THREE.Vector3(spread * (side === 'l' ? 1 : -1), 1, 0).normalize().applyQuaternion(transform.rotation)
        const restDirection = new THREE.Vector3(...rig[name].tail).sub(new THREE.Vector3(...rig[name].head))
        const swing = new THREE.Quaternion().setFromUnitVectors(restDirection.clone().normalize().applyQuaternion(deltaRotation), direction)
        worldRotation.premultiply(swing)
        if (joint !== '01') worldPosition.copy(fingertips.get(type + '_0' + (Number(joint) - 1) + '_' + side))
        fingertips.set(name, worldPosition.clone().addScaledVector(direction, restDirection.length()))
      }
      inverseParent.copy(bone.parent.matrixWorld).invert()
      bone.position.copy(worldPosition).applyMatrix4(inverseParent)
      bone.parent.getWorldQuaternion(parentRotation)
      bone.quaternion.copy(parentRotation.invert()).multiply(worldRotation)
      bone.updateMatrixWorld(true)
    }
    physics.updateDebug()
  }

  function reset(amount) {
    accumulator = 0
    currentGoals = physics.targets.sample(amount)
    if (simulate) {
      physics.reset(amount)
      for (let i = 0; i < 120; i++) physics.step()
    }
    skin(1)
  }

  reset(0)
  return {
    physics,
    reset,
    show() { model.visible = true },
    dispose() {
      physics.dispose()
      scene.remove(model)
      const textures = new Set()
      const materials = new Set()
      model.traverse(object => {
        if (!object.isMesh) return
        object.geometry.dispose()
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          materials.add(material)
          for (const value of Object.values(material)) if (value?.isTexture) textures.add(value)
        }
      })
      for (const texture of textures) { texture.source?.data?.close?.(); texture.dispose() }
      for (const material of materials) material.dispose()
    },
    update(delta, amount) {
      currentGoals = physics.targets.sample(amount)
      if (!simulate) { skin(1); return }
      accumulator += Math.min(delta, .05)
      physics.setTargets(amount)
      while (accumulator >= PHYSICS_STEP) {
        physics.step()
        accumulator -= PHYSICS_STEP
      }
      skin(accumulator / PHYSICS_STEP)
    },
    setDebug(visible) { simulate = visible; reset(currentGoals); physics.setDebug(visible); physics.updateDebug() },
    nudge() { physics.nudge() },
  }
}
