// Route registry. Data only — geometry helpers live in src/sim/route.js (re-exported here).
// Format documented in src/sim/README.md §7. Add a route by adding an entry to ROUTES.

export { routeLength, pointAt, fractionAt, distanceToPath } from '../sim/route.js';

const specimenBay = {
  id: 'specimen_bay',
  sector: 'specimen_bay',
  theme: 'specimen_bay',
  name: 'Specimen Bay A-3',
  board: { w: 16, h: 9 },
  // Serpentine (art book p.4): QUARANTINE top-left → right along the top → U-turn right →
  // left through the middle → U-turn left (inner bend) → right along the bottom → EVAC bottom-right.
  // Legs 7.8 / 7.0 / 8.1 tiles, U-turns ≈4.2, total ≈ 32.1. Corners are chamfered; the renderer may
  // smooth them. Columns x > 13.4 stay free for the right rail overlay.
  path: [
    [2.4, 0.9], [2.4, 1.7],             // drop out of the quarantine door
    [10.2, 1.7],                        // top leg (→)
    [11.2, 2.2], [11.6, 3.1],           // right U-turn
    [11.2, 4.0], [10.2, 4.5],
    [3.2, 4.5],                         // middle leg (←)
    [2.2, 5.0], [1.8, 5.9],             // left U-turn (inner bend)
    [2.2, 6.8], [3.2, 7.3],
    [11.3, 7.3],                        // bottom leg (→) into EVAC
  ],
  laneWidth: 0.95,
  entry: { x: 2.4, y: 0.9, label: 'QUARANTINE' },
  exit: { x: 11.3, y: 7.3, label: 'EVAC' },
  pads: [
    { id: 'p1', x: 3.4, y: 3.1 },   // between top & middle legs, left
    { id: 'p2', x: 6.4, y: 3.1 },   // between top & middle legs, centre
    { id: 'p3', x: 9.4, y: 3.1 },   // inside the right U-turn (covers top + middle + turn)
    { id: 'p4', x: 13.0, y: 3.1 },  // outside the right U-turn
    { id: 'p5', x: 3.4, y: 5.9 },   // inside the inner bend (covers middle + bottom + bend)
    { id: 'p6', x: 6.6, y: 5.9 },   // between middle & bottom legs, centre
    { id: 'p7', x: 9.8, y: 5.9 },   // between middle & bottom legs, right
    { id: 'p8', x: 12.8, y: 5.6 },  // beside EVAC
    { id: 'p9', x: 6.6, y: 0.3 },   // above the top leg
    { id: 'p10', x: 0.4, y: 5.9 },  // outside the inner bend
  ],
  flagAt: 0.65,
  coreSections: [[0.30, 0.43], [0.68, 0.81]],
  landmarks: [
    { type: 'gate_quarantine', x: 2.4, y: 0.4, w: 1.6, h: 1.0 },
    { type: 'gate_evac', x: 12.1, y: 7.1, w: 1.6, h: 1.4 },
    { type: 'specimen_tanks', x: 10.0, y: 0.3, w: 3.0, h: 0.9 },
    { type: 'wall_sign', x: 4.6, y: 0.3, w: 2.6, h: 0.6, label: 'SPECIMEN BAY A-3' },
    { type: 'window', x: 13.4, y: 0.9, w: 1.4, h: 2.0 },
    { type: 'floor_vent', x: 0.8, y: 3.4, w: 1.0, h: 0.6 },
    { type: 'floor_vent', x: 7.0, y: 8.4, w: 1.2, h: 0.5 },
    { type: 'containment_tank', x: 0.9, y: 8.0, w: 1.8, h: 1.2 },
    { type: 'railing', x: 2.6, y: 8.2, w: 1.6, h: 0.4 },
  ],
};

export const ROUTES = {
  [specimenBay.id]: specimenBay,
};

export function getRoute(id) {
  return ROUTES[id] || null;
}

/** Data-only extension point (Phase 3 sectors / tests). */
export function registerRoute(route) {
  ROUTES[route.id] = route;
  return route;
}
