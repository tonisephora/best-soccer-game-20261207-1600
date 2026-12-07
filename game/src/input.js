// input.js — keyboard + mouse state for the human player.
export function createInput() {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    shoot: false,
    sprint: false,
    // Mouse position on the canvas (for menu buttons) and click edge.
    mouseX: 0,
    mouseY: 0,
    clicked: false,
    // Edge-triggered actions, consumed by main.js each frame.
    pressedEnter: false,
    pressedRestart: false,
    pressedMute: false,
  };
}

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'shoot',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
};

/** Attach listeners to `window`; returns a cleanup function. */
export function attachInput(input, canvas) {
  const onDown = (e) => {
    const field = KEYMAP[e.code];
    if (field) {
      input[field] = true;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    }
    if (e.code === 'Enter') input.pressedEnter = true;
    if (e.code === 'KeyR') input.pressedRestart = true;
    if (e.code === 'KeyM') input.pressedMute = true;
  };
  const onUp = (e) => {
    const field = KEYMAP[e.code];
    if (field) input[field] = false;
  };
  const onMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - rect.left;
    input.mouseY = e.clientY - rect.top;
  };
  const onClick = (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - rect.left;
    input.mouseY = e.clientY - rect.top;
    input.clicked = true;
  };
  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);
  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('click', onClick);
  return () => {
    window.removeEventListener('keydown', onDown);
    window.removeEventListener('keyup', onUp);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('click', onClick);
  };
}
