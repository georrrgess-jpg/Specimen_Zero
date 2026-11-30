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
  // Legs 7.8 / 7.0 / 8.1 tiles, U-turns ≈4.1, total ≈ 31.9. Corners are chamfered; the renderer may
  // smooth them. Playable-area rule: see PLAYABLE below.
  path: [
    [2.4, 1.4], [2.4, 1.8],             // drop out of the quarantine door (door art sits in the top strip)
    [10.2, 1.8],                        // top leg (→)
    [11.2, 2.3], [11.6, 3.15],          // right U-turn
    [11.2, 4.0], [10.2, 4.5],
    [3.2, 4.5],                         // middle leg (←)
    [2.2, 5.0], [1.8, 5.85],            // left U-turn (inner bend)
    [2.2, 6.7], [3.2, 7.2],
    [11.3, 7.2],                        // bottom leg (→) into EVAC
  ],
  laneWidth: 0.95,
  entry: { x: 2.4, y: 1.4, label: 'QUARANTINE' },
  exit: { x: 11.3, y: 7.2, label: 'EVAC' },
  pads: [
    { id: 'p1', x: 3.4, y: 3.15 },  // between top & middle legs, left
    { id: 'p2', x: 6.4, y: 3.15 },  // between top & middle legs, centre
    { id: 'p3', x: 9.4, y: 3.15 },  // inside the right U-turn (covers top + middle + turn)
    { id: 'p4', x: 13.0, y: 3.15 }, // outside the right U-turn
    { id: 'p5', x: 3.6, y: 5.85 },  // inside the inner bend (covers middle + bottom + bend)
    { id: 'p6', x: 6.6, y: 5.85 },  // between middle & bottom legs, centre
    { id: 'p7', x: 9.8, y: 5.85 },  // between middle & bottom legs, right
    { id: 'p8', x: 12.8, y: 5.6 },  // beside EVAC
    { id: 'p9', x: 1.0, y: 2.9 },   // left of the quarantine drop
    { id: 'p10', x: 12.6, y: 1.5 }, // outside the right U-turn, high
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

// Hydroponics (art book p.13): same three-leg switchback, but the gaps between legs are filled by two
// long planter beds, so pads only exist at the bed ends — right where the tight bends put a tower in
// reach of two or three stretches. ARRIVALS top-left, EVAC right of the lower bed.
const hydroponics = {
  id: 'hydroponics',
  sector: 'hydroponics',
  theme: 'hydroponics',
  name: 'Hydroponics H-2',
  board: { w: 16, h: 9 },
  path: [
    [1.6, 1.4], [1.6, 1.8],
    [10.5, 1.8],                          // top leg (→) along the upper planter
    [11.3, 2.1], [11.7, 3.15], [11.3, 4.2], [10.5, 4.5], // tight right bend
    [2.6, 4.5],                           // middle leg (←) between the beds
    [1.9, 4.8], [1.6, 5.85], [1.9, 6.9], [2.6, 7.2],     // tight left bend
    [10.6, 7.2],                          // bottom leg (→) along the lower planter
    [11.6, 6.8], [12.4, 6.0], [12.9, 6.0], // hook up into EVAC
  ],
  laneWidth: 0.95,
  entry: { x: 1.6, y: 1.4, label: 'ARRIVALS' },
  exit: { x: 12.9, y: 6.0, label: 'EVAC' },
  pads: [
    { id: 'h1', x: 2.9, y: 3.15 },   // upper bed, left end
    { id: 'h2', x: 6.4, y: 3.15 },   // gap in the upper bed
    { id: 'h3', x: 9.9, y: 3.15 },   // upper bed, right end (inside the right bend)
    { id: 'h4', x: 3.3, y: 5.85 },   // lower bed, left end (inside the left bend)
    { id: 'h5', x: 6.8, y: 5.85 },   // gap in the lower bed
    { id: 'h6', x: 9.9, y: 5.85 },   // lower bed, right end
    { id: 'h7', x: 13.1, y: 3.1 },   // outside the right bend
    { id: 'h8', x: 12.9, y: 7.5 },   // beside EVAC
    { id: 'h9', x: 1.0, y: 3.2 },    // beside ARRIVALS
    { id: 'h10', x: 12.6, y: 1.5 },  // outside the right bend, high
  ],
  flagAt: 0.65,
  coreSections: [[0.28, 0.40], [0.66, 0.78]],
  landmarks: [
    { type: 'gate_arrivals', x: 1.6, y: 0.9, w: 1.6, h: 1.0 },
    { type: 'gate_evac', x: 13.6, y: 5.9, w: 1.6, h: 1.4 },
    { type: 'planter_long', x: 4.6, y: 3.15, w: 2.6, h: 0.9 },
    { type: 'planter_long', x: 8.2, y: 3.15, w: 2.6, h: 0.9 },
    { type: 'planter_long', x: 5.0, y: 5.85, w: 2.4, h: 0.9 },
    { type: 'planter_long', x: 8.4, y: 5.85, w: 2.0, h: 0.9 },
    { type: 'pipe_tank_green', x: 0.9, y: 7.9, w: 1.6, h: 1.4 },
    { type: 'vent_grate', x: 13.0, y: 1.8, w: 1.0, h: 0.6 },
    { type: 'vent_grate', x: 6.8, y: 8.2, w: 1.2, h: 0.5 },
    { type: 'wall_sign', x: 5.2, y: 0.6, w: 3.0, h: 0.6, label: 'SPECIMEN BAY H-2' },
  ],
};

// Exterior Array (art book p.14): long straights around a rectangular loop with a notch, exit lower-left.
// Pads are spread out; most reach only one or two stretches. Chevrons mark the travel direction.
const exteriorArray = {
  id: 'exterior_array',
  sector: 'exterior_array',
  theme: 'exterior_array',
  name: 'Exterior Array RAD-2',
  board: { w: 16, h: 9 },
  path: [
    [1.4, 1.4], [1.4, 1.8],
    [11.6, 1.8],                          // long top straight (→)
    [11.6, 7.2],                          // right side (↓)
    [7.0, 7.2],                           // bottom (←)
    [7.0, 4.6],                           // notch up (↑)
    [3.0, 4.6],                           // notch top (←)
    [3.0, 7.2],                           // notch down (↓)
    [1.4, 7.2],                           // out to EVAC (←)
  ],
  laneWidth: 0.95,
  entry: { x: 1.4, y: 1.4, label: 'ARRIVALS' },
  exit: { x: 1.4, y: 7.2, label: 'EVAC' },
  pads: [
    { id: 'e1', x: 4.8, y: 3.2 },    // under the top straight, over the notch
    { id: 'e2', x: 8.4, y: 3.2 },    // under the top straight
    { id: 'e3', x: 13.0, y: 3.6 },   // outside the right side
    { id: 'e4', x: 5.0, y: 6.0 },    // inside the notch pocket
    { id: 'e5', x: 10.2, y: 5.8 },   // inside the loop, bottom-right
    { id: 'e6', x: 1.4, y: 5.0 },    // left of the notch
    { id: 'e7', x: 0.9, y: 3.2 },    // beside ARRIVALS
    { id: 'e8', x: 10.2, y: 3.4 },   // inside the top-right corner
    { id: 'e9', x: 8.4, y: 5.8 },    // inside the loop, beside the notch
    { id: 'e10', x: 13.0, y: 6.0 },  // outside the right side, low
  ],
  flagAt: 0.65,
  coreSections: [[0.30, 0.42], [0.64, 0.76]],
  chevrons: true,
  landmarks: [
    { type: 'gate_arrivals', x: 1.4, y: 0.9, w: 1.6, h: 1.0 },
    { type: 'gate_evac', x: 1.4, y: 7.0, w: 1.6, h: 1.4 },
    { type: 'antenna_dish', x: 7.0, y: 0.6, w: 1.6, h: 1.6 },
    { type: 'radiator_bank', x: 0.2, y: 4.2, w: 0.9, h: 2.0 },
    { type: 'radiator_bank', x: 13.5, y: 4.8, w: 0.9, h: 2.0 },
    { type: 'railing_yellow', x: 9.6, y: 0.8, w: 3.0, h: 0.5 },
    { type: 'railing_yellow', x: 3.6, y: 0.8, w: 3.0, h: 0.5 },
    { type: 'crates', x: 12.6, y: 8.2, w: 1.2, h: 1.0 },
    { type: 'crates', x: 5.0, y: 8.2, w: 1.0, h: 0.9 },
  ],
};

export const ROUTES = {
  [specimenBay.id]: specimenBay,
  [hydroponics.id]: hydroponics,
  [exteriorArray.id]: exteriorArray,
};

/**
 * Playable area shared by all boards (validated): lane points and pads inside x ∈ [0.9, 13.4], y ∈ [1.4, 7.6].
 * The HUD strip and card tray overlay the top/bottom of the 16×9 board; the right rail (a layout column)
 * may cover x > 13.4; the left edge is fully visible. Entry/exit points and gate landmarks sit at x ≥ 1.2
 * and gate sprites (x ± w/2) stay fully on the board.
 */
export const PLAYABLE = { xMin: 0.9, xMax: 13.4, yMin: 1.4, yMax: 7.6, gateXMin: 1.2 };

export function getRoute(id) {
  return ROUTES[id] || null;
}

/** Data-only extension point (Phase 3 sectors / tests). */
export function registerRoute(route) {
  ROUTES[route.id] = route;
  return route;
}
