// input.js — keyboard and mouse intent. Keys are tracked as a set; the mouse
// steers by its offset from screen centre, easing back as it nears the middle
// so straight-and-level is easy to hold.

import { clamp } from './world.js';

export class PilotInput {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, active: false, down: false };
    this.pressed = new Set();          // one-shot keys since last frame
    this.canvas = canvas;

    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
      if (!event.repeat) this.pressed.add(key);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.active = false; });

    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      this.mouse.active = true;
    });
    canvas.addEventListener('mouseleave', () => { this.mouse.active = false; });
    canvas.addEventListener('mousedown', () => { this.mouse.down = true; this.pressed.add('mouse'); });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    // Touch drag steers the same way the mouse does, for trackpad-free laptops
    // and tablets that wander into the Vale.
    const touchSteer = (event) => {
      const touch = event.touches[0];
      if (!touch) return;
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((touch.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = ((touch.clientY - rect.top) / rect.height) * 2 - 1;
      this.mouse.active = true;
      event.preventDefault();
    };
    canvas.addEventListener('touchstart', (event) => { this.pressed.add('mouse'); touchSteer(event); }, { passive: false });
    canvas.addEventListener('touchmove', touchSteer, { passive: false });
    canvas.addEventListener('touchend', () => { this.mouse.active = false; });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.wheelDelta = (this.wheelDelta || 0) - Math.sign(event.deltaY) * 0.07;
    }, { passive: false });
  }

  /** True once per physical press; consumed by the game loop each frame. */
  wasPressed(key) {
    return this.pressed.has(key);
  }

  endFrame() {
    this.pressed.clear();
    this.wheelDelta = 0;
  }

  down(...keys) {
    return keys.some((key) => this.keys.has(key));
  }

  /**
   * Blend keyboard and mouse into flight-model intent. The mouse only adds
   * its voice while it is over the canvas; keys always speak.
   */
  controls(flight) {
    let pitch = 0, roll = 0, rudder = 0, throttleDelta = 0;
    if (this.down('w', 'arrowup')) pitch -= 1;          // push: nose down
    if (this.down('s', 'arrowdown')) pitch += 1;        // pull: nose up
    if (this.down('a', 'arrowleft')) roll -= 1;
    if (this.down('d', 'arrowright')) roll += 1;
    if (this.down('q')) rudder -= 1;
    if (this.down('e')) rudder += 1;
    if (this.down('shift')) throttleDelta += 1;
    if (this.down('control')) throttleDelta -= 1;
    if (this.mouse.active) {
      const dead = 0.07;
      const mx = Math.abs(this.mouse.x) < dead ? 0 : this.mouse.x;
      const my = Math.abs(this.mouse.y) < dead ? 0 : this.mouse.y;
      roll += clamp(mx * 1.25, -1, 1);
      pitch += clamp(-my * 1.15, -1, 1);                // mouse up = climb
    }
    let throttleSet = null;
    if (this.wheelDelta) throttleSet = clamp(flight.throttle + this.wheelDelta, 0, 1);
    return {
      pitchInput: clamp(pitch, -1, 1),
      rollInput: clamp(roll, -1, 1),
      rudder,
      throttleDelta,
      throttleSet,
    };
  }
}
