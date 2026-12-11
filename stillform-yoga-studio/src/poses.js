import * as THREE from '../vendor/three.module.min.js'

export const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const poseDetail = Symbol('authored performance')
export const q = () => new THREE.Quaternion()
const lateral = v(0, 0, 1)
const mix = THREE.MathUtils.lerp
const ease = THREE.MathUtils.smoothstep

export function frame(direction, across = lateral) {
  const y = direction.clone().normalize()
  const x = across.clone().addScaledVector(y, -across.dot(y)).normalize()
  const z = x.clone().cross(y).normalize()
  return q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
}

function elbow(start, end, first, second, pole) {
  const direction = end.clone().sub(start)
  const distance = Math.max(.0001, direction.length())
  direction.divideScalar(distance)
  const reach = Math.min(distance, first + second - .0001)
  const along = (first ** 2 - second ** 2 + reach ** 2) / (2 * reach)
  const height = Math.sqrt(Math.max(0, first ** 2 - along ** 2))
  const bend = pole.clone().addScaledVector(direction, -pole.dot(direction))
  if (bend.lengthSq() < 1e-8) bend.copy(Math.abs(direction.x) < .8 ? v(1, 0) : v(0, 1)).addScaledVector(direction, -bend.dot(direction))
  bend.normalize()
  return start.clone().addScaledVector(direction, along).addScaledVector(bend, height)
}

export function createPoseTargets(rig) {
  const rest = Object.fromEntries(Object.entries(rig).map(([name, bone]) => [name, {
    head: v(...bone.head), tail: v(...bone.tail),
  }]))
  const hips = rest.thigh_l.head.clone().lerp(rest.thigh_r.head, .5)
  const length = name => rest[name].head.distanceTo(rest[name].tail)
  const specs = [
    ['pelvis', hips.clone().add(v(0, -.035, 0)), rest.spine_01.head, null, .105, 9],
    ['torso', rest.spine_01.head, rest.neck_01.head, 'pelvis', .105, 21],
    ['head', rest.neck_01.head, rest.head.tail, 'torso', .076, 5],
  ]
  for (const side of ['l', 'r']) {
    for (const [name, parent, radius, mass] of [
      ['upperarm', 'torso', .039, 1.7], ['lowerarm', 'upperarm', .029, 1.1], ['hand', 'lowerarm', .025, .4],
      ['thigh', 'pelvis', .060, 5.5], ['calf', 'thigh', .036, 3], ['foot', 'calf', .030, .8],
    ]) {
      const key = name + '_' + side
      const tail = name === 'hand' ? rest['middle_01_' + side].head : rest[key].tail
      specs.push([key, rest[key].head, tail, ['torso', 'pelvis'].includes(parent) ? parent : parent + '_' + side, radius, mass])
    }
  }
  const segments = specs.map(([name, start, end, parent, radius, mass]) => ({
    name, start: start.clone(), end: end.clone(), parent, radius, mass,
    length: start.distanceTo(end),
    center: start.clone().lerp(end, .5),
    restFrame: frame(end.clone().sub(start), v(...(rig[name]?.restAcross ?? [1, 0, 0]))),
    contactBox: rig[name]?.contactBox,
  }))
  const byName = Object.fromEntries(segments.map(part => [part.name, part]))
  const thigh = length('thigh_l')
  const calf = length('calf_l')
  const arm = length('upperarm_l')
  const forearm = length('lowerarm_l')
  const pelvisWidth = rest.thigh_l.head.x
  const kneeX = -.035
  const kneeHeight = .025
  const kneelingAngle = 1.40
  const kneelingHip = v(kneeX + thigh * Math.cos(kneelingAngle), kneeHeight + thigh * Math.sin(kneelingAngle))
  const standingAnkleHeight = rest.foot_l.head.y - .006
  const dogAnkleHeight = rig.foot_l.contactBox ? standingAnkleHeight : .074
  const dogHeight = Math.sqrt((thigh + calf - .004) ** 2 - .45 ** 2) + dogAnkleHeight

  function floorPose(amount) {
    const lowering = ease(amount, 0, .56)
    const folding = ease(amount, .56, 1)
    const untuck = ease(amount, .30, .56)
    const hip = amount < .56
      ? v(mix(.025, kneelingHip.x, lowering), mix(dogHeight, kneelingHip.y, lowering))
      : v(kneeX + thigh * Math.cos(mix(kneelingAngle, .37, folding)), kneeHeight + thigh * Math.sin(mix(kneelingAngle, .37, folding)))
    const pitch = THREE.MathUtils.degToRad(mix(mix(47, -5, lowering), 14, folding))
    const axis = v(-Math.cos(pitch), -Math.sin(pitch))
    const orientation = frame(axis)
    const seatedPelvis = frame(v(-Math.sin(.65), Math.cos(.65)))
    const pelvisOrientation = orientation.clone().slerp(seatedPelvis, folding)
    const pelvisTransform = point => point.clone().sub(hips).applyQuaternion(pelvisOrientation).add(hip)
    const torsoBase = pelvisTransform(rest.spine_01.head)
    const transform = point => point.clone().sub(rest.spine_01.head).applyQuaternion(orientation).add(torsoBase)
    const goals = {}
    const set = (name, start, end, rotation = frame(end.clone().sub(start))) => {
      goals[name] = { start, end, rotation, center: start.clone().lerp(end, .5) }
    }
    const pelvis = byName.pelvis
    set('pelvis', pelvisTransform(pelvis.start), pelvisTransform(pelvis.end), pelvisOrientation.clone().multiply(pelvis.restFrame))
    const torso = byName.torso
    set('torso', transform(torso.start), transform(torso.end), orientation.clone().multiply(torso.restFrame))
    const head = byName.head
    const neckStart = transform(head.start)
    const headOrientation = orientation.clone().premultiply(q().setFromAxisAngle(lateral, .15 * folding))
    const headEnd = head.end.clone().sub(head.start).applyQuaternion(headOrientation).add(neckStart)
    set('head', neckStart, headEnd, headOrientation.multiply(head.restFrame))
    for (const side of ['l', 'r']) {
      const shoulder = transform(rest['upperarm_' + side].head)
      const armLength = length('upperarm_' + side)
      const forearmLength = length('lowerarm_' + side)
      const handX = mix(-.60, -.59, folding)
      const verticalReach = shoulder.y - .028
      const horizontalReach = Math.sqrt(Math.max(.001, (armLength + forearmLength - .001) ** 2 - verticalReach ** 2))
      const wrist = v(Math.max(handX, shoulder.x - horizontalReach), .028, shoulder.z)
      const joint = elbow(shoulder, wrist, armLength, forearmLength, v(.18, -.32))
      set('upperarm_' + side, shoulder, joint)
      set('lowerarm_' + side, joint.clone(), wrist)
      const handLength = byName['hand_' + side].length
      set('hand_' + side, wrist.clone(), wrist.clone().add(v(-handLength, 0, 0)))

      const thighHead = pelvisTransform(rest['thigh_' + side].head)
      const ankleY = mix(mix(dogAnkleHeight, .074, lowering), .042, untuck) + .118 * Math.sin(Math.PI * untuck)
      const ankleX = mix(.475, kneeX + Math.sqrt(calf ** 2 - (ankleY - kneeHeight) ** 2), lowering)
      const ankle = v(ankleX, ankleY, thighHead.z)
      let knee
      if (amount < .56) knee = elbow(thighHead, ankle, length('thigh_' + side), length('calf_' + side), v(-1, -.7))
      else knee = v(kneeX, kneeHeight, thighHead.z)
      set('thigh_' + side, thighHead, knee)
      set('calf_' + side, knee.clone(), ankle)
      const footLength = byName['foot_' + side].length
      const footAngle = mix(Math.PI + Math.asin(Math.min(.9, (ankleY - .020) / footLength)), 2 * Math.PI - .17, untuck)
      set('foot_' + side, ankle.clone(), ankle.clone().add(v(Math.cos(footAngle) * footLength, Math.sin(footAngle) * footLength)))
    }
    return goals
  }
  function segment(name, start, end, rotation = frame(end.clone().sub(start))) {
    return { start, end, rotation, center: start.clone().lerp(end, .5) }
  }

  function solveLimb(goals, upperName, lowerName, start, requestedEnd, pole, isArm) {
    const first = byName[upperName].length
    const second = byName[lowerName].length
    const end = requestedEnd.clone().sub(start).clampLength(Math.abs(first - second) + .001, first + second - .001).add(start)
    const joint = elbow(start, end, first, second, pole)
    const upper = joint.clone().sub(start)
    const lower = end.clone().sub(joint)
    const across = isArm ? lower.clone().cross(upper).normalize() : upper.clone().cross(lower).normalize()
    goals[upperName] = segment(upperName, start, joint, frame(upper, across))
    goals[lowerName] = segment(lowerName, joint, end, frame(lower, across))
    return end
  }

  function bodyPose(hip, orientation, pelvisOrientation = orientation, headOrientation = orientation) {
    const pelvisTransform = point => point.clone().sub(hips).applyQuaternion(pelvisOrientation).add(hip)
    const torsoBase = pelvisTransform(rest.spine_01.head)
    const transform = point => point.clone().sub(rest.spine_01.head).applyQuaternion(orientation).add(torsoBase)
    const goals = {}
    for (const name of ['pelvis', 'torso']) {
      const part = byName[name]
      const rotate = name === 'pelvis' ? pelvisOrientation : orientation
      const move = name === 'pelvis' ? pelvisTransform : transform
      goals[name] = segment(name, move(part.start), move(part.end), rotate.clone().multiply(part.restFrame))
    }
    const head = byName.head
    const headStart = transform(head.start)
    goals.head = segment('head', headStart, head.end.clone().sub(head.start).applyQuaternion(headOrientation).add(headStart), headOrientation.clone().multiply(head.restFrame))
    return { goals, transform, pelvisTransform }
  }

  function addLimbs(body, hands, ankles, footRotations, armPoles = [v(.2, -.3), v(.2, -.3)], kneePoles = [v(-1, 0), v(-1, 0)]) {
    const { goals, transform, pelvisTransform } = body
    for (const [i, side] of ['l', 'r'].entries()) {
      const shoulder = transform(rest['upperarm_' + side].head)
      const wrist = solveLimb(goals, 'upperarm_' + side, 'lowerarm_' + side, shoulder, hands[i].position, armPoles[i], true)
      const handEnd = v(0, byName['hand_' + side].length).applyQuaternion(hands[i].rotation).add(wrist)
      goals['hand_' + side] = segment('hand_' + side, wrist, handEnd, hands[i].rotation)
      const thighHead = pelvisTransform(rest['thigh_' + side].head)
      const ankle = solveLimb(goals, 'thigh_' + side, 'calf_' + side, thighHead, ankles[i], kneePoles[i], false)
      const end = v(0, byName['foot_' + side].length).applyQuaternion(footRotations[i]).add(ankle)
      goals['foot_' + side] = segment('foot_' + side, ankle, end, footRotations[i])
    }
    return goals
  }

  const upright = frame(v(0, 1))
  const palmDown = frame(v(-1, 0))
  const standingPitch = rig.foot_l.contactBox ? (rest.foot_l.tail.y - rest.foot_l.head.y) / (rest.foot_l.tail.z - rest.foot_l.head.z) : -.48
  const standingFeet = frame(v(-1, standingPitch))
  const relaxedFeet = frame(v(1, -.17))
  const standingHipHeight = thigh + calf + standingAnkleHeight - .003

  const table = floorPose(.56)
  const tableRotation = table.torso.rotation.clone().multiply(byName.torso.restFrame.clone().invert())

  function threadPose(t) {
    if (t === 0) return table
    const shift = ease(t, 0, .32)
    const reach = ease(t, .14, .82)
    const settle = ease(t, .04, .90)
    const goals = { ...table }
    const bones = {}
    const place = (point, anchor, position, rotation) => point.clone().sub(anchor).applyQuaternion(rotation).add(position)
    const orient = (pitch, roll) => {
      const axis = v(-Math.cos(pitch), -Math.sin(pitch), -.14 * shift * (1 - settle)).normalize()
      return frame(axis).premultiply(q().setFromAxisAngle(axis, roll))
    }
    // Hinge at the hip sockets. Pitching the pelvis with the lower back avoids
    // folding the whole trunk at the short pelvis-to-spine attachment.
    const pelvicPitch = mix(-5 * Math.PI / 180, .40, settle)
    const pelvicRotation = frame(v(-Math.cos(pelvicPitch), -Math.sin(pelvicPitch)))
    const hipCenter = table.thigh_l.start.clone().lerp(table.thigh_r.start, .5)
    const fromHip = point => place(point, hips, hipCenter, pelvicRotation)
    const pelvis = byName.pelvis
    goals.pelvis = segment('pelvis', fromHip(pelvis.start), fromHip(pelvis.end), pelvicRotation.clone().multiply(pelvis.restFrame))
    let pivot = rest.spine_01.head
    let position = goals.pelvis.end.clone()
    let rotation = pelvicRotation
    for (const [name, pitch, twist] of [
      ['spine_01', .425, -.20], ['spine_02', .60, -.76], ['spine_03', .65, -1.36],
    ]) {
      position = place(rest[name].head, pivot, position, rotation)
      pivot = rest[name].head
      rotation = orient(mix(-5 * Math.PI / 180, pitch, settle), twist * ease(t, .28, 1))
      bones[name] = { position: position.clone(), rotation }
    }
    const chest = point => place(point, pivot, position, rotation)
    const neck = chest(rest.neck_01.head)
    const headRotation = orient(mix(-5 * Math.PI / 180, .195, settle), -1.44 * reach)
    const skull = place(rest.head.head, rest.neck_01.head, neck, headRotation)
    bones.neck_01 = { position: neck, rotation: headRotation }
    for (const name of ['head', 'head_end', 'head_front']) {
      if (rest[name]) bones[name] = { position: place(rest[name].head, rest.head.head, skull, headRotation), rotation: headRotation }
    }
    goals.torso = segment('torso', goals.pelvis.end, neck)
    goals.head = segment('head', neck, place(rest.head.tail, rest.head.head, skull, headRotation), headRotation.clone().multiply(byName.head.restFrame))
    for (const side of ['l', 'r']) {
      const left = side === 'l'
      const clavicle = 'clavicle_' + side
      const upper = 'upperarm_' + side
      const lower = 'lowerarm_' + side
      const hand = 'hand_' + side
      const anchor = chest(rest[clavicle].head)
      const clavRotation = rotation.clone().multiply(q().setFromAxisAngle(v(0, 1), (left ? -.32 : .12) * reach))
      bones[clavicle] = { position: anchor, rotation: clavRotation }
      const shoulder = place(rest[upper].head, rest[clavicle].head, anchor, clavRotation)
      const wrist = table[hand].start.clone()
      if (left) {
        wrist.lerp(v(-.34, .050, -.255), reach)
        wrist.y += .066 * Math.sin(Math.PI * reach)
      }
      const bend = v(.18, -.32).lerp(left ? v(-1, .02, 0) : v(.35, -.2, -.65), left ? reach : shift)
      if (left) bend.addScaledVector(v(.4, .7, -.9), Math.sin(Math.PI * reach))
      const end = solveLimb(goals, upper, lower, shoulder, wrist, bend, true)
      const palm = table[hand].rotation.clone()
      if (left) {
        // Turn the fingers across the mat, then supinate thumb-side up.
        const yaw = Math.PI * .5 * ease(t, .22, .76)
        const fingers = v(-Math.cos(yaw), 0, -Math.sin(yaw))
        // Release the loaded wrist into slight flexion while the lifted hand turns.
        fingers.y = -.37 * Math.sin(Math.PI * reach)
        fingers.normalize()
        const across = fingers.clone().cross(v(0, -1)).normalize()
        across.applyAxisAngle(fingers, -Math.PI * ease(t, .18, .82))
        palm.copy(frame(fingers, across))
      }
      goals[hand] = segment(hand, end, v(0, byName[hand].length).applyQuaternion(palm).add(end), palm)
    }
    goals[poseDetail] = { bones }
    return goals
  }

  function uprightPose(kind) {
    let hip = v(.14, thigh + kneeHeight - .006)
    let ankles = [v(.14 + calf, .045, pelvisWidth), v(.14 + calf, .045, -pelvisWidth)]
    let feet = [relaxedFeet, relaxedFeet]
    if (kind === 'lunge') {
      hip = v(.04, thigh + kneeHeight + .04)
      ankles = [v(-.32, standingAnkleHeight, pelvisWidth), v(.48, .045, -pelvisWidth)]
      feet = [standingFeet, relaxedFeet]
    }
    if (kind === 'standing') {
      hip = v(.03, standingHipHeight)
      ankles = [v(.03, standingAnkleHeight, pelvisWidth), v(.03, standingAnkleHeight, -pelvisWidth)]
      feet = [standingFeet, standingFeet]
    }
    const body = bodyPose(hip, upright)
    const hands = ['l', 'r'].map((side, i) => {
      const shoulder = body.transform(rest['upperarm_' + side].head)
      const sign = i === 0 ? 1 : -1
      return { position: shoulder.clone().add(v(-.03, -(arm + forearm - .012), sign * .045)), rotation: frame(v(0, -1), v(0, 0, sign)) }
    })
    return addLimbs(body, hands, ankles, feet)
  }

  function warriorPose() {
    const hipHeight = standingHipHeight
    const torso = frame(v(-1, -.025))
    const body = bodyPose(v(.03, hipHeight), torso)
    const hands = ['l', 'r'].map(side => {
      const shoulder = body.transform(rest['upperarm_' + side].head)
      return { position: shoulder.clone().add(v(-(arm + forearm - .003), .01)), rotation: frame(v(-1, 0)) }
    })
    const leftHip = body.pelvisTransform(rest.thigh_l.head)
    const rightHip = body.pelvisTransform(rest.thigh_r.head)
    return addLimbs(body, hands, [
      v(leftHip.x - .01, standingAnkleHeight, leftHip.z),
      rightHip.clone().add(v(thigh + calf - .004, .012)),
    ], [standingFeet, frame(v(.12, -1))], [v(0, -.2), v(0, -.2)], [v(-1, 0), v(0, -.4)])
  }

  const fixedPoses = {
    table, kneel: uprightPose('kneel'), lunge: uprightPose('lunge'), standing: uprightPose('standing'),
    2: threadPose(1), 3: warriorPose(),
  }
  function gesturePose(t) {
    const goals = { ...fixedPoses.kneel }
    const shoulder = goals.upperarm_l.start
    const lift = ease(t, 0, .7)
    const wrist = goals.hand_l.start.clone().lerp(shoulder.clone().add(v(-.22, -.10, .11)), lift)
    const end = solveLimb(goals, 'upperarm_l', 'lowerarm_l', shoulder, wrist, v(.2, -.3 - .1 * lift, .2 * lift), true)
    const palm = goals.hand_l.rotation.clone().slerp(frame(v(-.24, 1, .08), v(1, .24, 0)), lift)
    goals.hand_l = segment('hand_l', end, v(0, byName.hand_l.length).applyQuaternion(palm).add(end), palm)
    goals[poseDetail] = { gesture: ease(t, .60, 1), handView: ease(t, .20, .60) }
    return goals
  }
  fixedPoses[4] = gesturePose(1)

  function resolvePose(value) {
    if (typeof value === 'object') return value
    if (value === 0 || value === 1) return floorPose(value)
    return fixedPoses[value]
  }

  function blend(from, to, progress) {
    const a = resolvePose(from)
    const b = resolvePose(to)
    const t = ease(progress, 0, 1)
    const goals = {}
    for (const name of ['pelvis', 'torso', 'head']) {
      const part = byName[name]
      const rotation = a[name].rotation.clone().slerp(b[name].rotation, t)
      let center = a[name].center.clone().lerp(b[name].center, t)
      if (part.parent) {
        const parent = byName[part.parent]
        const joint = part.start.clone().sub(parent.center).applyQuaternion(parent.restFrame.clone().invert())
        const parentGoal = goals[part.parent]
        const point = joint.applyQuaternion(parentGoal.rotation).add(parentGoal.center)
        const offset = part.start.clone().sub(part.center).applyQuaternion(part.restFrame.clone().invert()).applyQuaternion(rotation)
        center = point.sub(offset)
      }
      const half = v(0, part.length * .5).applyQuaternion(rotation)
      goals[name] = segment(name, center.clone().sub(half), center.clone().add(half), rotation)
    }
    const move = (point, name) => point.clone().sub(byName[name].center)
      .applyQuaternion(byName[name].restFrame.clone().invert()).applyQuaternion(goals[name].rotation).add(goals[name].center)
    const body = { goals, transform: point => move(point, 'torso'), pelvisTransform: point => move(point, 'pelvis') }
    const hands = [], ankles = [], feet = [], armPoles = [], kneePoles = []
    for (const side of ['l', 'r']) {
      hands.push({ position: a['hand_' + side].start.clone().lerp(b['hand_' + side].start, t), rotation: a['hand_' + side].rotation.clone().slerp(b['hand_' + side].rotation, t) })
      ankles.push(a['foot_' + side].start.clone().lerp(b['foot_' + side].start, t))
      feet.push(a['foot_' + side].rotation.clone().slerp(b['foot_' + side].rotation, t))
      for (const [upperName, poles] of [['upperarm_', armPoles], ['thigh_', kneePoles]]) {
        const start = body[upperName === 'upperarm_' ? 'transform' : 'pelvisTransform'](rest[upperName + side].head)
        const end = upperName === 'upperarm_' ? hands.at(-1).position : ankles.at(-1)
        const middle = start.clone().lerp(end, .5)
        poles.push(a[upperName + side].end.clone().lerp(b[upperName + side].end, t).sub(middle).normalize())
      }
    }
    return addLimbs(body, hands, ankles, feet, armPoles, kneePoles)
  }

  function sample(value) {
    if (typeof value === 'number' && value <= 1) return floorPose(THREE.MathUtils.clamp(value, 0, 1))
    if (value?.from !== undefined) {
      for (const [origin, destination, clip] of [['table', 2, threadPose], ['kneel', 4, gesturePose]]) {
        if (value.from === origin && value.to === destination) return clip(value.progress)
        if (value.from === destination && value.to === origin) return clip(1 - value.progress)
      }
      const floorAmounts = { 0: 0, 1: 1, table: .56 }
      if (floorAmounts[value.from] !== undefined && floorAmounts[value.to] !== undefined) {
        return floorPose(mix(floorAmounts[value.from], floorAmounts[value.to], ease(value.progress, 0, 1)))
      }
      return blend(value.from, value.to, value.progress)
    }
    return resolvePose(value)
  }

  return { sample, segments, rest, hips }
}

const parents = { 0: 'table', 1: 'table', 2: 'table', table: 'kneel', kneel: 'lunge', lunge: 'standing', 3: 'standing', 4: 'kneel' }
export function poseRoute(from, to) {
  const ancestors = node => {
    const path = [node]
    while (parents[node] !== undefined) { node = parents[node]; path.push(node) }
    return path
  }
  const a = ancestors(from)
  const b = ancestors(to)
  const junction = a.find(node => b.includes(node))
  return [...a.slice(1, a.indexOf(junction) + 1), ...b.slice(0, b.indexOf(junction)).reverse()]
}
