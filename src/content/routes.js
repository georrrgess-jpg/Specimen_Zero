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
  // Corners are chamfered; the renderer may smooth them. Total ≈ 32.4 tiles.
  path: [
    [1.0, 1.0], [1.0, 1.7],             // drop out of the quarantine door
    [1.3, 1.7], [9.6, 1.7],             // top leg (→)
    [10.6, 2.2], [11.0, 3.1],           // right U-turn
    [10.6, 4.0], [9.6, 4.5],
    [4.3, 4.5],                         // middle leg (←)
    [3.3, 5.0], [2.9, 5.9],             // left U-turn (inner bend)
    [3.3, 6.8], [4.3, 7.3],
    [12.6, 7.3],                        // bottom leg (→)
    [13.6, 7.3],                        // EVAC
  ],
  laneWidth: 0.95,
  entry: { x: 1.0, y: 1.0, label: 'QUARANTINE' },
  exit: { x: 13.6, y: 7.3, label: 'EVAC' },
  pads: [
    { id: 'p1', x: 2.5, y: 3.1 },   // below the top leg, left
    { id: 'p2', x: 5.4, y: 3.1 },   // between top & middle legs
    { id: 'p3', x: 8.4, y: 3.1 },   // inside the right U-turn (covers top + middle + turn)
    { id: 'p4', x: 12.5, y: 2.9 },  // outside the right U-turn
    { id: 'p5', x: 4.6, y: 5.9 },   // inside the inner bend (covers middle + bottom + bend)
    { id: 'p6', x: 7.6, y: 5.9 },   // between middle & bottom legs
    { id: 'p7', x: 10.8, y: 5.9 },  // between middle & bottom, right
    { id: 'p8', x: 1.2, y: 6.4 },   // outside the inner bend
    { id: 'p9', x: 13.4, y: 5.6 },  // beside EVAC
    { id: 'p10', x: 6.6, y: 0.35 }, // above the top leg
  ],
  flagAt: 0.65,
  coreSections: [[0.30, 0.43], [0.68, 0.81]],
  landmarks: [
    { type: 'gate_quarantine', x: 1.0, y: 0.6, w: 1.6, h: 1.0 },
    { type: 'gate_evac', x: 14.3, y: 7.0, w: 1.6, h: 1.4 },
    { type: 'specimen_tanks', x: 9.0, y: 0.3, w: 3.0, h: 0.9 },
    { type: 'wall_sign', x: 4.0, y: 0.3, w: 3.0, h: 0.6, label: 'SPECIMEN BAY A-3' },
    { type: 'window', x: 15.2, y: 1.2, w: 1.4, h: 2.0 },
    { type: 'floor_vent', x: 1.4, y: 4.4, w: 1.0, h: 0.6 },
    { type: 'floor_vent', x: 7.0, y: 8.4, w: 1.2, h: 0.5 },
    { type: 'containment_tank', x: 1.2, y: 8.0, w: 2.0, h: 1.2 },
    { type: 'railing', x: 2.6, y: 7.6, w: 1.6, h: 0.4 },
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
