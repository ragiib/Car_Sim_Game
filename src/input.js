// Unified keyboard, mouse-orbit, and Gamepad API input handler.

export class InputManager {
  constructor(domElement) {
    this.domElement = domElement;
    this.keys = new Set();
    this.justPressed = new Set();

    // Pointer orbit / pointer-lock mouse look & buttons
    this.pointerDown = false;
    this.rightDown = false;
    this.leftDown = false;
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.wheelDelta = 0;
    this.mouseSteerX = 0;
    this.clicked = false;
    this._lastX = 0;
    this._lastY = 0;

    // Gamepad edge-trigger memory
    this._prevButtons = new Array(16).fill(false);

    this.state = {
      throttle: 0,
      brake: 0,
      steer: 0,
      handbrake: false,
      nitro: false,
      horn: false,
    };

    this._onKeyDown = (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'F3'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) {
        this.justPressed.add(code);
      }
      this.keys.add(code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onBlur = () => {
      this.keys.clear();
      this.pointerDown = false;
    };

    this._onPointerDown = (e) => {
      if (e.button === 0) { this.leftDown = true; this.clicked = true; }
      if (e.button === 2) this.rightDown = true;
      if (e.button === 0 || e.button === 2) {
        this.pointerDown = true;
        this._lastX = e.clientX;
        this._lastY = e.clientY;
      }
    };

    this._onPointerMove = (e) => {
      if (document.pointerLockElement === this.domElement) {
        this.lookDeltaX += e.movementX || 0;
        this.lookDeltaY += e.movementY || 0;
      }
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      this.mouseSteerX = -Math.max(-1, Math.min(1, nx));
      if (!this.pointerDown) return;
      this.orbitDeltaX += e.clientX - this._lastX;
      this.orbitDeltaY += e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
    };

    this._onPointerUp = (e) => {
      if (e.button === 0) this.leftDown = false;
      if (e.button === 2) this.rightDown = false;
      this.pointerDown = this.leftDown || this.rightDown;
    };

    this._onContextMenu = (e) => e.preventDefault();

    this._onWheel = (e) => {
      this.wheelDelta += Math.sign(e.deltaY);
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    domElement.addEventListener('wheel', this._onWheel, { passive: true });
    domElement.addEventListener('contextmenu', this._onContextMenu);
  }

  requestPointerLock() {
    try {
      if (this.domElement.requestPointerLock) this.domElement.requestPointerLock();
    } catch { /* ignore if blocked */ }
  }

  releasePointerLock() {
    try {
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    } catch { /* ignore */ }
  }

  consumeLook() {
    const out = { dx: this.lookDeltaX, dy: this.lookDeltaY };
    this.lookDeltaX = 0; this.lookDeltaY = 0;
    return out;
  }

  consumeClick() {
    const c = this.clicked;
    this.clicked = false;
    return c;
  }

  consumeWheel() {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  consumeKey(code) {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  clearJustPressed() {
    this.justPressed.clear();
  }

  consumeOrbit() {
    const out = { dx: this.orbitDeltaX, dy: this.orbitDeltaY, wheel: this.wheelDelta };
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;
    this.wheelDelta = 0;
    return out;
  }

  update(mouseSteerEnabled = false) {
    let throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    let brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    let steerLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    let steerRight = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    let steer = steerLeft - steerRight; // +1 = left (+Y rotation), -1 = right
    if (mouseSteerEnabled) {
      if (this.leftDown) throttle = 1;
      if (this.rightDown) brake = 1;
      if (Math.abs(this.mouseSteerX) > 0.08 && Math.abs(steer) < 0.01) steer = this.mouseSteerX;
    }
    let handbrake = this.keys.has('Space');
    let nitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    let horn = this.keys.has('KeyH');

    // Poll first connected gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && pads.find((p) => p && p.connected);
    if (gp) {
      const deadzone = (v, dz = 0.14) => (Math.abs(v) < dz ? 0 : (v - Math.sign(v) * dz) / (1 - dz));
      const rt = gp.buttons[7]?.value || 0; // Right trigger -> gas
      const lt = gp.buttons[6]?.value || 0; // Left trigger -> brake
      const lb = gp.buttons[4]?.pressed ? 1 : 0; // Left bumper -> brake
      const rb = gp.buttons[5]?.pressed; // Right bumper -> nitro

      throttle = Math.max(throttle, rt);
      brake = Math.max(brake, lt, lb);
      const stickX = -deadzone(gp.axes[0] || 0); // Flip so left stick = +1
      if (Math.abs(stickX) > Math.abs(steer)) steer = stickX;
      handbrake = handbrake || !!gp.buttons[0]?.pressed; // A / Cross
      nitro = nitro || !!rb || !!gp.buttons[2]?.pressed; // RB / X
      horn = horn || !!gp.buttons[10]?.pressed; // L3

      // Edge-triggered actions
      const mapBtn = (idx, code) => {
        const down = !!gp.buttons[idx]?.pressed;
        if (down && !this._prevButtons[idx]) this.justPressed.add(code);
        this._prevButtons[idx] = down;
      };
      mapBtn(3, 'KeyC');      // Y / Triangle -> camera
      mapBtn(1, 'KeyR');      // B / Circle -> reset
      mapBtn(9, 'Escape');    // Start -> pause
      mapBtn(8, 'KeyM');      // Select -> map
    }

    this.state.throttle = throttle;
    this.state.brake = brake;
    this.state.steer = steer;
    this.state.handbrake = handbrake;
    this.state.nitro = nitro;
    this.state.horn = horn;
    return this.state;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.domElement.removeEventListener('wheel', this._onWheel);
    this.domElement.removeEventListener('contextmenu', this._onContextMenu);
  }
}
