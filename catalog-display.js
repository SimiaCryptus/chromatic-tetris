/**
 * games/chromatic-tetris/catalog-display.js
 * Custom 3D catalog backdrop for Chromatic Tetris:
 * Glowing 3D tetrominoes (I, O, T, S, Z, J, L) drifting downward in a
 * wrap-around cylindrical arc behind the arcade cabinet.
 */

const SHAPES = [
  {
    cells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ],
    color: '#00e5ff',
  }, // I
  {
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    color: '#ffbe0b',
  }, // O
  {
    cells: [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    color: '#a86bff',
  }, // T
  {
    cells: [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
    ],
    color: '#3ee69a',
  }, // S
  {
    cells: [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
    color: '#ff4d6d',
  }, // Z
  {
    cells: [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    color: '#4cc9f0',
  }, // J
  {
    cells: [
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    color: '#ff8a3d',
  }, // L
];

export function createCatalogDisplay({ THREE, group }) {
  const cellGeo = new THREE.BoxGeometry(0.46, 0.46, 0.46);
  const pieces = [];

  for (let i = 0; i < 16; i++) {
    const spec = SHAPES[i % SHAPES.length];
    const col = new THREE.Color(spec.color);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      transparent: true,
      opacity: 0.84,
    });

    const pGroup = new THREE.Group();
    for (const [cx, cy] of spec.cells) {
      const m = new THREE.Mesh(cellGeo, mat);
      m.position.set((cx - 1.2) * 0.5, (cy - 0.5) * 0.5, 0);
      pGroup.add(m);
    }

    const angle = (i / 16 - 0.5) * Math.PI * 0.9;
    const radius = 8.4 + (i % 3) * 1.4;
    const x = Math.sin(angle) * radius;
    const z = -Math.cos(angle) * radius + 2.4;
    const y = -0.4 + ((i * 1.9) % 8.4);

    pGroup.position.set(x, y, z);
    pGroup.rotation.z = (i % 4) * (Math.PI / 2);
    pGroup.userData = {
      speed: 0.65 + (i % 4) * 0.24,
      spinY: (i % 2 === 0 ? 1 : -1) * 0.35,
      angle,
      radius,
    };
    group.add(pGroup);
    pieces.push(pGroup);
  }

  return {
    update(dt, t) {
      for (const p of pieces) {
        p.position.y -= p.userData.speed * dt;
        if (p.position.y < -1.4) {
          p.position.y = 7.6;
        }
        p.rotation.y += p.userData.spinY * dt;
        // Subtle cylindrical wrap-around drift
        const a = p.userData.angle + Math.sin(t * 0.25) * 0.18;
        p.position.x = Math.sin(a) * p.userData.radius;
        p.position.z = -Math.cos(a) * p.userData.radius + 2.4;
      }
    },
  };
}
