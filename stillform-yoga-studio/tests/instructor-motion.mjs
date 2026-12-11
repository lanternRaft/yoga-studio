import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createPosePlayer } from '../src/motion.js'
import { createPoseTargets, poseDetail, v } from '../src/poses.js'

const rig = JSON.parse(readFileSync(new URL('../models/grab3d-woman-rig.json', import.meta.url)))
const targets = createPoseTargets(rig)

test('thread entry and return share a path with stationary support contacts', () => {
  const table = targets.sample('table')
  let last = table
  for (let frame = 0; frame <= 210; frame++) {
    const progress = frame / 210
    const pose = targets.sample({ from: 'table', to: 2, progress })
    const returning = targets.sample({ from: 2, to: 'table', progress: 1 - progress })
    for (const name of Object.keys(table)) {
      assert.ok(pose[name].center.distanceTo(returning[name].center) < 1e-8)
      assert.ok(pose[name].rotation.angleTo(last[name].rotation) < .25, name + ' changed abruptly at ' + frame)
    }
    for (const name of ['hand_r', 'calf_l', 'calf_r']) {
      assert.ok(pose[name].start.distanceTo(table[name].start) < .001)
    }
    last = pose
  }
  assert.ok(last.upperarm_l.start.y < .05)
  assert.ok(last.hand_l.start.z < last.hand_r.start.z)
})

test('threading hand turns thumb-side up within the forearm bend budget', () => {
  const degrees = Math.PI / 180
  for (let i = 0; i <= 210; i++) {
    const pose = targets.sample({ from: 'table', to: 2, progress: i / 210 })
    const forearm = pose.lowerarm_l.end.clone().sub(pose.lowerarm_l.start)
    const fingers = pose.hand_l.end.clone().sub(pose.hand_l.start)
    assert.ok(forearm.angleTo(fingers) < 75 * degrees, 'excessive wrist bend at frame ' + i)
    assert.ok(v(-1, 0, 0).applyQuaternion(pose.hand_l.rotation).y >= -1e-6)
  }
  const palm = targets.sample(2).hand_l
  assert.ok(palm.start.distanceTo(v(-.34, .050, -.255)) < 1e-6)
  assert.ok(v(0, 0, 1).applyQuaternion(palm.rotation).y > .999)
})

test('lower back follows the pelvis while the upper chest turns', () => {
  const pose = targets.sample(2)
  const rest = targets.segments.find(segment => segment.name === 'pelvis').restFrame
  const pelvis = pose.pelvis.rotation.clone().multiply(rest.clone().invert())
  const bones = pose[poseDetail].bones
  assert.ok(pelvis.angleTo(bones.spine_01.rotation) < .30)
  assert.ok(bones.spine_01.rotation.angleTo(bones.spine_03.rotation) > 1)
})

test('gesture raises the hand before bringing the index to the thumb', () => {
  const sample = progress => targets.sample({ from: 'kneel', to: 4, progress })
  assert.equal(sample(.60)[poseDetail].gesture, 0)
  assert.equal(sample(.60)[poseDetail].handView, 1)
  assert.equal(sample(1)[poseDetail].gesture, 1)
  assert.ok(sample(.60).hand_l.start.y > sample(0).hand_l.start.y + .2)
})

test('redirecting an active entry continues from a connected pose and finishes', () => {
  const player = createPosePlayer(targets, 'table')
  player.select(2)
  player.advance(1)
  player.select(4)
  for (let i = 0; i < 500 && player.moving; i++) player.advance(.05)
  assert.equal(player.moving, false)
  assert.equal(player.goals[poseDetail].gesture, 1)
})
