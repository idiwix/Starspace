/**
 * Zero-allocation generic object pool for projectiles, missiles, flares, and particles.
 */

export interface Poolable {
  active: boolean;
}

export class ObjectPool<T extends Poolable> {
  readonly items: T[];
  private cursor = 0;

  constructor(size: number, factory: () => T) {
    this.items = new Array<T>(size);
    for (let i = 0; i < size; i++) {
      const item = factory();
      item.active = false;
      this.items[i] = item;
    }
  }

  acquire(): T | null {
    const len = this.items.length;
    for (let i = 0; i < len; i++) {
      const idx = (this.cursor + i) % len;
      const item = this.items[idx];
      if (!item.active) {
        item.active = true;
        this.cursor = (idx + 1) % len;
        return item;
      }
    }
    return null;
  }

  releaseAll(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
    this.cursor = 0;
  }

  forEachActive(fn: (item: T, index: number) => void): void {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (item.active) {
        fn(item, i);
      }
    }
  }
}
