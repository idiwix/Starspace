import * as THREE from 'three';

export type FormationType = 'wedge' | 'finger_four' | 'escort';

const _offset = new THREE.Vector3();

/**
 * Computes world-space formation slot coordinates relative to a squad leader
 * or flagship anchor for wedge, finger-four, and escort wing formations.
 */
export class FormationManager {
  static getSlotPosition(
    anchorPos: THREE.Vector3,
    anchorQuat: THREE.Quaternion,
    formation: FormationType,
    slotIndex: number,
    out = new THREE.Vector3()
  ): THREE.Vector3 {
    if (formation === 'escort') {
      const side = slotIndex % 2 === 0 ? -1 : 1;
      const tier = Math.floor(slotIndex / 2) + 1;
      _offset.set(side * (28 * tier), (slotIndex % 2 === 0 ? 6 : -6), 22 * tier);
    } else if (formation === 'finger_four') {
      const slots: [number, number, number][] = [
        [0, 0, 0],
        [-24, 4, 18],
        [24, -4, 18],
        [46, 2, 34],
      ];
      const s = slots[slotIndex % slots.length];
      _offset.set(s[0], s[1], s[2]);
    } else {
      // Wedge formation
      const side = slotIndex === 0 ? 0 : slotIndex % 2 === 1 ? -1 : 1;
      const row = Math.ceil(slotIndex / 2);
      _offset.set(side * row * 24, (row % 2 === 0 ? 5 : -5), row * 20);
    }

    _offset.applyQuaternion(anchorQuat);
    return out.copy(anchorPos).add(_offset);
  }
}
