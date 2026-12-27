/** Keyboard + on-screen joystick. Movement is returned in world space (x right, z towards camera). */
export class Input {
  private keys = new Set<string>();
  private joy = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
  private sprayQueued = false;
  readonly touch = matchMedia('(pointer: coarse)').matches;

  constructor(private base: HTMLElement, private knob: HTMLElement, sprayBtn: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.sprayQueued = true;
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    const zone = document.getElementById('joyzone')!;
    zone.addEventListener('pointerdown', (e) => {
      if (this.joy.id !== -1) return;
      this.joy.id = e.pointerId;
      this.joy.ox = e.clientX;
      this.joy.oy = e.clientY;
      zone.setPointerCapture(e.pointerId);
      this.base.style.left = `${e.clientX}px`;
      this.base.style.top = `${e.clientY}px`;
      this.base.classList.add('on');
      this.moveKnob(0, 0);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joy.id) return;
      let dx = e.clientX - this.joy.ox;
      let dy = e.clientY - this.joy.oy;
      const max = 55;
      const len = Math.hypot(dx, dy);
      if (len > max) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      this.joy.x = dx / max;
      this.joy.y = dy / max;
      this.moveKnob(dx, dy);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.joy.id) return;
      this.joy.id = -1;
      this.joy.x = this.joy.y = 0;
      this.base.classList.remove('on');
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    sprayBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.sprayQueued = true;
    });
  }

  private moveKnob(dx: number, dy: number) {
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }

  /** Returns {x, z, tiptoe}. Length ≤ 1. */
  move(): { x: number; z: number; tiptoe: boolean } {
    const k = this.keys;
    let x = 0;
    let z = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) z -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) z += 1;
    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    } else {
      x = this.joy.x;
      z = this.joy.y;
    }
    const tiptoe = k.has('ShiftLeft') || k.has('ShiftRight');
    return { x, z, tiptoe };
  }

  takeSpray(): boolean {
    const s = this.sprayQueued;
    this.sprayQueued = false;
    return s;
  }
}
