// Building dimensions (metres) taken from the reference plan:
// 21 660 x 10 800 enclosed, 2 400 veranda, two equal classrooms.
const F = 0.6;          // finished floor level (building sits on adjustable steel feet)
const Hf = 3.7;         // clear height at the front (veranda side), mono-pitch roof
const Hb = 3.0;         // clear height at the back
const hz = 5.4;
export const BUILD = {
  F, Hf, Hb,
  hx: 10.83, hz,        // half width / half depth of the enclosed box
  t: 0.15,              // exterior wall thickness
  tp: 0.12,             // partition thickness
  deck: 2.4,            // veranda depth
  slope: (Hf - Hb) / (2 * hz),
  CUT: F + 1.2,         // plan cut plane: 1.2 m above the floor
};
// Underside of the roof structure at z (wall tops sit here)
export const roofY = (z) => F + Hb + 0.25 + (z + hz) * BUILD.slope;
// Interior sloped ceiling at z
export const ceilY = (z) => F + Hb + (z + hz) * BUILD.slope;

// Site trees: x, z, scale
export const TREES = [[-3.5, 15.5, 1.15], [16, -7.5, 1.3], [-17.5, -4, 1.0], [19, 9.5, 1.1]];
