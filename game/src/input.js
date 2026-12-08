// Keyboard, mouse and touch, exposed as one small action set. The loop reads `held` for continuous
// movement and sprint, and calls `consume()` once a frame for one-shot presses (pass, shoot release,
// slide, switch, pause, confirm). Mouse coordinates are converted to the canvas's 1280x720 space.
const KEY_MAP = new Map([
  ['KeyW', 'up'], ['ArrowUp', 'up'],
  ['KeyS', 'down'], ['ArrowDown', 'down'],
  ['KeyA', 'left'], ['ArrowLeft', 'left'],
  ['KeyD', 'right'], ['ArrowRight', 'right'],
  ['ShiftLeft', 'sprint'], ['ShiftRight', 'sprint'],
  ['KeyJ', 'shoot'], ['KeyK', 'shoot'],
]);

const PREVENT = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export function createInput(canvas) {
  const held = {
    up: false, down: false, left: false, right: false,
    sprint: false, shoot: false,
  };
  const actions = {
    pass: false, slide: false, swap: false, pause: false, confirm: false,
    shootPressed: false, shootReleased: false,
  };
  const pointer = { x: canvas.width / 2, y: canvas.height / 2, active: false, movedAt: -10000 };
  const stick = { x: 0, y: 0, active: false };

  let touchStart = null;
  let touchMoved = 0;

  const setPointerFromEvent = (event) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    pointer.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    pointer.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    pointer.active = true;
    pointer.movedAt = performance.now();
  };

  function onKeyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const mapped = KEY_MAP.get(event.code);
    if (mapped !== undefined) {
      if (mapped === 'shoot') {
        if (!held.shoot) actions.shootPressed = true;
        held.shoot = true;
      } else {
        held[mapped] = true;
      }
      if (PREVENT.has(event.code)) event.preventDefault();
      return;
    }
    if (event.repeat) {
      if (PREVENT.has(event.code)) event.preventDefault();
      return;
    }
    switch (event.code) {
      case 'Space':
        actions.pass = true;
        event.preventDefault();
        break;
      case 'KeyL':
        actions.slide = true;
        break;
      case 'KeyQ':
      case 'Tab':
        actions.swap = true;
        event.preventDefault();
        break;
      case 'Enter':
      case 'NumpadEnter':
        actions.confirm = true;
        break;
      case 'Escape':
      case 'KeyP':
        actions.pause = true;
        break;
      default:
        break;
    }
  }

  function onKeyUp(event) {
    const mapped = KEY_MAP.get(event.code);
    if (mapped === undefined) return;
    if (mapped === 'shoot') {
      if (held.shoot) actions.shootReleased = true;
      held.shoot = false;
    } else {
      held[mapped] = false;
    }
  }

  function onMouseDown(event) {
    setPointerFromEvent(event);
    if (event.button === 0) {
      if (!held.shoot) actions.shootPressed = true;
      held.shoot = true;
    } else if (event.button === 2) {
      actions.pass = true;
      event.preventDefault();
    }
  }

  function onMouseUp(event) {
    if (event.button === 0) {
      if (held.shoot) actions.shootReleased = true;
      held.shoot = false;
    }
  }

  function onMouseMove(event) {
    setPointerFromEvent(event);
  }

  function releaseAll() {
    for (const key of Object.keys(held)) held[key] = false;
    stick.x = 0;
    stick.y = 0;
    stick.active = false;
    touchStart = null;
  }

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAll);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  // A click confirms overlays, but never a button that handles itself.
  document.getElementById('stage')?.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-action]')) return;
    actions.confirm = true;
  });

  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  if (isTouch) {
    document.body.classList.add('touch');
    const touchZone = document.getElementById('touch');
    const knob = document.querySelector('#stick i');

    const startTouch = (event) => {
      if (event.target instanceof Element && event.target.closest('[data-touch]')) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      touchStart = { x: touch.clientX, y: touch.clientY };
      stick.active = true;
      touchMoved = 0;
      if (knob) knob.style.transform = 'translate(0px, 0px)';
    };
    const moveTouch = (event) => {
      if (touchStart === null) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - touchStart.x;
      const dy = touch.clientY - touchStart.y;
      touchMoved = Math.max(touchMoved, Math.hypot(dx, dy));
      const limit = 52;
      const length = Math.min(limit, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);
      stick.x = Math.cos(angle) * (length / limit);
      stick.y = Math.sin(angle) * (length / limit);
      if (knob) knob.style.transform = `translate(${Math.cos(angle) * length}px, ${Math.sin(angle) * length}px)`;
      event.preventDefault();
    };
    const endTouch = () => {
      if (touchStart !== null && touchMoved < 12) actions.shootPressed = true;
      touchStart = null;
      stick.x = 0;
      stick.y = 0;
      stick.active = false;
      if (knob) knob.style.transform = 'translate(0px, 0px)';
    };
    touchZone?.addEventListener('touchstart', startTouch, { passive: true });
    touchZone?.addEventListener('touchmove', moveTouch, { passive: false });
    touchZone?.addEventListener('touchend', endTouch);
    touchZone?.addEventListener('touchcancel', endTouch);

    for (const button of document.querySelectorAll('[data-touch]')) {
      const action = button.getAttribute('data-touch');
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (action === 'pass') actions.pass = true;
        else if (action === 'slide') actions.slide = true;
        else if (action === 'shoot') {
          if (!held.shoot) actions.shootPressed = true;
          held.shoot = true;
        }
      });
      button.addEventListener('pointerup', (event) => {
        event.preventDefault();
        if (action === 'shoot' && held.shoot) {
          actions.shootReleased = true;
          held.shoot = false;
        }
      });
    }
  }

  return {
    held,
    pointer,
    stick,
    isTouch,
    /** One-shot actions since the last call; resets them. */
    consume() {
      const out = { ...actions };
      for (const key of Object.keys(actions)) actions[key] = false;
      return out;
    },
    /** A movement vector from keyboard or the touch stick, already normalised (length 0..1). */
    moveVector() {
      let x = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      let y = (held.down ? 1 : 0) - (held.up ? 1 : 0);
      if (stick.active && (Math.abs(stick.x) > 0.12 || Math.abs(stick.y) > 0.12)) {
        x = stick.x;
        y = stick.y;
      }
      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
      return { x, y, length: Math.min(1, length) };
    },
    pointerFresh(maxAgeMs = 2200) {
      return pointer.active && performance.now() - pointer.movedAt < maxAgeMs;
    },
  };
}