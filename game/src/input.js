// Keyboard and mouse input. Arrows / WASD drive, Space is the handbrake,
// R restarts, M mutes, Enter or a click starts the race from any menu.

export function createInput(canvas, hooks) {
  const keys = new Set();
  const input = {
    keys,
    clicked: false,
    // Current driving input, read once per physics step.
    read() {
      const left = keys.has('ArrowLeft') || keys.has('KeyA');
      const right = keys.has('ArrowRight') || keys.has('KeyD');
      const up = keys.has('ArrowUp') || keys.has('KeyW');
      const down = keys.has('ArrowDown') || keys.has('KeyS');
      return {
        steer: (left ? -1 : 0) + (right ? 1 : 0),
        throttle: up ? 1 : 0,
        brake: down,
        handbrake: keys.has('Space'),
      };
    },
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Enter' || e.code === 'Space') hooks.confirm();
    if (e.code === 'KeyR') hooks.restart();
    if (e.code === 'KeyM') hooks.mute();
    if (e.code === 'KeyP') hooks.pause();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    input.clicked = true;
    hooks.confirm();
  });
  return input;
}
