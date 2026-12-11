import { poseRoute } from './poses.js'

const replayOrigins = { 0: 1, 1: 0, 2: 'table', 3: 'standing', 4: 'kneel' }

export function createPosePlayer(targets, initial = 0, onMoving = () => {}) {
  let node = initial
  let selected = initial
  let goals = targets.sample(initial)
  let route = []
  let leg

  function begin(to, from = node) {
    const duration = from === 3 || to === 3 ? 4 : from === 2 || to === 2 ? 3.5 : 2.8
    leg = { from, to, elapsed: 0, duration }
  }

  return {
    get goals() { return goals },
    get selected() { return selected },
    get moving() { return Boolean(leg) },
    select(pose, { replay = false, immediate = false } = {}) {
      selected = pose
      if (!leg && node === pose && !replay && !immediate) { onMoving(false); return }
      if (immediate) {
        node = pose
        leg = undefined
        route = []
        goals = targets.sample(pose)
        onMoving(false)
        return
      }
      // Finish the current authored phase before branching at a shared pose.
      const from = leg ? leg.to : node
      if (replay) {
        const origin = replayOrigins[pose]
        route = [...poseRoute(from, origin), ...poseRoute(origin, pose)]
      } else route = poseRoute(from, pose)
      if (leg) return
      if (!route.length) route.push(pose)
      begin(route.shift(), from)
      onMoving(true)
    },
    advance(delta) {
      if (!leg) return goals
      leg.elapsed += delta
      const progress = Math.min(1, leg.elapsed / leg.duration)
      goals = targets.sample({ from: leg.from, to: leg.to, progress })
      if (progress === 1) {
        node = leg.to
        if (route.length) begin(route.shift())
        else { leg = undefined; onMoving(false) }
      }
      return goals
    },
  }
}
