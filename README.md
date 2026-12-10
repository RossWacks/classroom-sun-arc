# Classroom Pavilion: scroll-driven landing page

A scroll-driven three.js page based on the two reference images in this folder
(`solar_plan.png`, `solar_house.png`).

## Run
No build step. From this folder:

    python serve.py          # http://localhost:8000  (no-cache, so edits always show)
    # or: python -m http.server 8000

## What happens on scroll
1. **Plan**: the real 3D model, clipped by a plane 1.2 m above the floor and seen straight down through a
   ~1° lens (near-orthographic). Cut walls show as solid black poché; desks, chairs, steps are the
   real geometry below the cut. Dimensions, room names, door swings and tree canopies are drawn on a
   layer just under the cut plane.
2. **Rise**: the cut plane lifts to just under the eaves while the lens dolly-zooms open and the camera
   tips over, giving a sectional model. Then the roof closes over.
3. **Arrive**: the camera descends to the left veranda stairs. The site's real materials sweep out from
   that point (ground, cladding, deck, trees, sky).
4. **Classroom 1 / Classroom 2**: an eye-height walk. Each room stays a line drawing until you enter it,
   then its materials sweep out from the door you came through (glowing front).

## Files
- `index.html`, `css/style.css`: page, captions, chapter rail, title block
- `js/main.js`: renderer, light, camera choreography, scroll (GSAP ScrollTrigger + Lenis)
- `js/building.js`: procedural pavilion + furniture (positions read off the reference plan)
- `js/ink.js`: shader patch that turns every material into ink/paper until revealed, plus interior bounce light
- `js/annotations.js`: plan annotations (canvas)
- `js/dims.js`: dimensions
- Debug: `?p=0.5` freezes the page at a scroll progress (0–1).

## Deviation from the reference plan
The reference plan shows no door between the two classrooms. A door was added at the back of the
partition so the walk can go room to room without leaving the building.

## Credits / licences
Libraries (vendored, pinned):
- three.js r170: MIT. https://github.com/mrdoob/three.js
- GSAP 3.12.5 + ScrollTrigger: GSAP standard licence (free). https://gsap.com
- Lenis 1.1.13: MIT. https://github.com/darkroomengineering/lenis

Textures and HDRI: Poly Haven, CC0 (public domain). 1k JPG maps downloaded into `assets/`:
- Interior floor: laminate_floor_02, https://polyhaven.com/a/laminate_floor_02
- Wall linings: plywood, https://polyhaven.com/a/plywood
- Ceiling, glulam, desks, shelves: oak_veneer_01, https://polyhaven.com/a/oak_veneer_01
- Veranda deck: hinoki_planks, https://polyhaven.com/a/hinoki_planks
- Ground: red_dirt_mud_01, https://polyhaven.com/a/red_dirt_mud_01
- Cladding normal/roughness: painted_plaster_wall, https://polyhaven.com/a/painted_plaster_wall
- Sky + lighting: qwantani_late_afternoon_puresky (1k HDR), https://polyhaven.com/a/qwantani_late_afternoon_puresky

The leaf texture is generated procedurally at runtime.
