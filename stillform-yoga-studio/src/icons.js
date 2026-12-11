const terra = '#ac503e'
const plum = '#554662'

function path(ctx, points, close = false) {
  ctx.beginPath()
  for (let i = 0; i < points.length; i++) {
    if (i === 0) ctx.moveTo(...points[i])
    else ctx.lineTo(...points[i])
  }
  if (close) ctx.closePath()
}

function dot(ctx, x, y, radius, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

function pose(ctx, child) {
  ctx.strokeStyle = '#a0808c'
  ctx.lineWidth = .6
  path(ctx, [[2.5, 18.5], [21.5, 18.5]])
  ctx.stroke()

  const body = child ? [[9, 14.6], [12, 15], [16.3, 12.5]] : [[9, 12], [11.9, 9.5], [15, 6.9]]
  const legs = child ? [[16.4, 13], [13.3, 17.3], [19.1, 17.4]] : [[15, 7.1], [17.7, 12.2], [19.6, 17.3], [18.3, 17.5]]
  const hands = child ? [[9.4, 14.1], [6.5, 16.2], [3.7, 17.2]] : [[9.2, 11.9], [7.1, 14.1], [4.3, 17.2], [3.3, 17.3]]
  ctx.strokeStyle = plum
  ctx.lineWidth = 2.2
  path(ctx, legs)
  ctx.stroke()
  ctx.strokeStyle = terra
  ctx.lineWidth = 2.5
  path(ctx, body)
  ctx.stroke()
  ctx.strokeStyle = '#aa6b56'
  ctx.lineWidth = 1.25
  path(ctx, hands)
  ctx.stroke()
  dot(ctx, child ? 7.6 : 8.2, child ? 15.6 : 13.1, 1.26, '#aa6b56')
}

export function drawIcons() {
  for (const canvas of document.querySelectorAll('canvas[data-icon]')) {
    const ctx = canvas.getContext('2d')
    ctx.scale(canvas.width / 24, canvas.height / 24)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 1.45
    ctx.strokeStyle = '#534653'
    const icon = canvas.dataset.icon

    if (icon === 'flower') {
      ctx.translate(12, 12)
      ctx.fillStyle = terra
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4)
        ctx.beginPath()
        ctx.ellipse(0, -6.35, 2.05, 4.15, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      dot(ctx, 0, 0, 2.3, terra)
    } else if (icon === 'sparkle') {
      ctx.fillStyle = terra
      ctx.beginPath()
      ctx.moveTo(12, 1)
      ctx.quadraticCurveTo(13, 11, 23, 12)
      ctx.quadraticCurveTo(13, 13, 12, 23)
      ctx.quadraticCurveTo(11, 13, 1, 12)
      ctx.quadraticCurveTo(11, 11, 12, 1)
      ctx.fill()
    } else if (icon === 'book') {
      path(ctx, [[12, 6], [7.5, 4], [3, 4], [3, 17], [7.5, 17], [12, 19], [16.5, 17], [21, 17], [21, 4], [16.5, 4], [12, 6], [12, 19]])
      ctx.stroke()
    } else if (icon === 'replay' || icon === 'orbit') {
      ctx.beginPath()
      ctx.arc(12, 12, 7.2, -Math.PI * 1.02, Math.PI * .70)
      ctx.stroke()
      path(ctx, [[4.9, 7.8], [4.8, 12.2], [9.1, 11.9]])
      ctx.stroke()
      if (icon === 'orbit') {
        ctx.beginPath()
        ctx.ellipse(12.6, 12, 2.5, 7, 0, -.9, Math.PI * 1.41)
        ctx.stroke()
      }
    } else if (icon === 'close') {
      path(ctx, [[6, 6], [18, 18]])
      ctx.stroke()
      path(ctx, [[6, 18], [18, 6]])
      ctx.stroke()
    } else if (icon === 'needle' || icon === 'warrior') {
      ctx.strokeStyle = '#a0808c'
      ctx.lineWidth = .6
      path(ctx, [[2.5, 19], [21.5, 19]]); ctx.stroke()
      const warrior = icon === 'warrior'
      ctx.strokeStyle = plum; ctx.lineWidth = 2.2
      path(ctx, warrior ? [[19.5, 8.8], [12.4, 9], [11.9, 18.2]] : [[18.5, 18], [14, 18], [15.6, 11.8]])
      ctx.stroke()
      ctx.strokeStyle = terra; ctx.lineWidth = 2.5
      path(ctx, warrior ? [[12.2, 9], [7.3, 9]] : [[15.6, 12], [9.1, 15]])
      ctx.stroke()
      ctx.strokeStyle = '#aa6b56'; ctx.lineWidth = 1.2
      path(ctx, warrior ? [[7.7, 9.4], [4.6, 8.8], [2.4, 8.8]] : [[9.4, 15], [6.2, 17.9], [2.6, 17.8]])
      ctx.stroke()
      dot(ctx, warrior ? 5.6 : 7.4, warrior ? 9.6 : 16, 1.2, '#aa6b56')
    } else if (icon === 'dog' || icon === 'child') {
      pose(ctx, icon === 'child')
    }
  }
}
