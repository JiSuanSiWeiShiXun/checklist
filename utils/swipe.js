// Shared horizontal reveal gesture for checklist cards and item rows.
const width = 80;

function start(touch, startX) {
  return { x: touch.clientX, y: touch.clientY, startX };
}

function move(gesture, touch) {
  if (!gesture || !touch || gesture.direction === 'vertical') return;
  const dx = touch.clientX - gesture.x, dy = touch.clientY - gesture.y;
  const started = !gesture.direction;
  if (started) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
    gesture.direction = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'horizontal' : 'vertical';
    if (gesture.direction === 'vertical') return { direction: 'vertical' };
  }
  gesture.dragX = Math.max(-width, Math.min(0, gesture.startX + dx));
  const now = Date.now();
  if (!gesture.lastUpdate || now - gesture.lastUpdate >= 32) {
    gesture.lastUpdate = now;
    return { direction: 'horizontal', started, dragX: gesture.dragX };
  }
}

function end(gesture, touch) {
  if (!gesture || gesture.direction !== 'horizontal') return null;
  const dragX = touch ? gesture.startX + touch.clientX - gesture.x : gesture.dragX;
  return dragX <= -width / 2;
}

module.exports = { width, start, move, end };
