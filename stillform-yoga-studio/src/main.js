import { drawIcons } from './icons.js'

const cues = [
  [
    'Spread your fingers and press through both palms.',
    'Lift your hips up and back to lengthen your spine.',
    'Soften your knees and let your heels reach down.',
  ],
  [
    'Lower your knees before easing your hips back.',
    'Let your toes rest and sink toward your heels.',
    'Reach your arms forward and relax your forehead.',
  ],
  [
    'Slide your left arm under your right and rest your shoulder.',
    'Keep your hips over your knees and your neck relaxed.',
    'Press lightly into your right palm to support the twist.',
  ],
  [
    'Ground your left foot and keep the standing knee soft.',
    'Reach your right heel back with both hip points facing down.',
    'Lengthen forward through your arms and gaze at the mat.',
  ],
]
const cuesList = document.querySelector('#cues')
const poseButtons = [...document.querySelectorAll('[data-pose]')]
const angleButtons = [...document.querySelectorAll('[data-angle]')]
const replay = document.querySelector('#replay')
const scene = document.querySelector('#scene')
const status = document.querySelector('#scene-status')
const orbitHint = document.querySelector('#orbit-hint')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const guide = document.querySelector('#guide')
const modelSelect = document.querySelector('#model-select')
const modelStatus = document.querySelector('#model-status')
const motionStatus = document.querySelector('#motion-status')
let activeModel = 'teacher'
let modelLoading = false
let currentPose = 0
let studio
let sceneReady = false

drawIcons()

function syncControls() {
  modelSelect.disabled = !sceneReady || modelLoading
  replay.disabled = !sceneReady || motion.matches
  document.querySelector('#physics-view').disabled = !sceneReady
  document.querySelector('#test-balance').disabled = !sceneReady || motion.matches
  for (const button of angleButtons) button.disabled = !sceneReady
  orbitHint.hidden = !sceneReady
}

function selectPose(index) {
  currentPose = index
  poseButtons.forEach((button, pose) => button.setAttribute('aria-pressed', String(pose === index)))
  cuesList.replaceChildren(...cues[index].map(cue => {
    const item = document.createElement('li')
    item.textContent = cue
    return item
  }))
  studio?.show(index)
}

function setCamera(angle) {
  for (const button of angleButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.angle === angle))
  }
}

function reportUnavailable() {
  sceneReady = false
  status.textContent = 'The 3D teacher could not load. Refresh to try again, or switch poses to read the alignment cues.'
  status.hidden = false
  syncControls()
}

function reportReady() {
  sceneReady = true
  status.hidden = true
  syncControls()
}

scene.addEventListener('studio-unavailable', reportUnavailable)
scene.addEventListener('studio-restored', reportReady)
async function loadStudio() {
  syncControls()
  try {
    const { createStudio } = await import('./studio.js')
    studio = await createStudio(scene, () => motion.matches, () => setCamera(), moving => {
      motionStatus.hidden = !moving
      motionStatus.textContent = moving ? 'Moving to ' + poseButtons[currentPose].querySelector('strong').textContent : ''
    })
    studio.show(currentPose)
    reportReady()
  } catch (error) {
    console.error('The 3D studio could not start.', error)
    reportUnavailable()
  }
}
loadStudio()

selectPose(0)
for (const button of poseButtons) button.addEventListener('click', () => selectPose(Number(button.dataset.pose)))
for (const button of angleButtons) button.addEventListener('click', () => {
  setCamera(button.dataset.angle)
  studio?.view(button.dataset.angle)
})
replay.addEventListener('click', () => studio?.show(currentPose, { replay: true }))
motion.addEventListener('change', () => {
  syncControls()
  studio?.show(currentPose)
})

document.querySelector('#open-guide').addEventListener('click', () => guide.showModal())
document.querySelector('#close-guide').addEventListener('click', () => guide.close())
guide.addEventListener('click', event => {
  if (event.target === guide) {
    const bounds = guide.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) guide.close()
  }
})

document.querySelector('#physics-view').addEventListener('change', event => studio?.setDebug(event.target.checked))
document.querySelector('#test-balance').addEventListener('click', () => {
  studio?.nudge()
  guide.close()
})

modelSelect.addEventListener('change', async () => {
  const id = modelSelect.value
  modelLoading = true
  syncControls()
  modelStatus.textContent = 'Loading ' + modelSelect.selectedOptions[0].textContent + '…'
  try {
    await studio.setModel(id)
    activeModel = id
    modelStatus.textContent = ''
  } catch (error) {
    console.error('The selected teacher could not load.', error)
    modelSelect.value = activeModel
    modelStatus.textContent = 'This model could not load. Try selecting it again.'
  } finally {
    modelLoading = false
    syncControls()
  }
})
