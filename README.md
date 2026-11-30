# Celestial Atlas

A static GitHub Pages portfolio. The overview, three sectors, and nine body views share one Three.js scene and canvas. History entries carry the current camera destination; body links use `?focus=<id>`. The old education and experience URLs still resolve to their matching Trajectory bodies.

The overview uses the original point-cloud Earth and sky shaders on the shared WebGL canvas. A skippable 1.12-second gather opens the overview; pause and reduced-motion preferences stop ambient rotation. The three orbiting galaxy previews open into the same 3D point-cloud bodies, and text tracks their projections in the render frame.

Drag around a galaxy's center or grab an orbiting planet to spin its tilted disc. Drag Earth or a close-up planet in any direction to turn it freely past its poles; its axis eases back to its original tilt after the release coast (instantly with reduced motion). Taps and clicks open destinations, including the distant Earth to return home. In a body view use Left/Right, swipe on empty sky, or select a neighboring planet to switch bodies. Empty-sky swipes in the overview and galaxy views switch sectors. Esc and browser history remain available for navigation. Galaxy flights take 500 ms and flights involving a close-up take 560 ms, or cut immediately with reduced motion. The compact star map opens from the footer on narrow screens.

Edit portfolio copy in `assets/atlas-content.mjs` and the Trajectory field notes and dates in `assets/trajectory-content.mjs`, then run `npm run generate` and commit the four generated HTML entrypoints. Those pages are deployed directly, without a build, and contain the full readable portfolio before JavaScript or WebGL runs. Three.js 0.177.0 is vendored in `assets/vendor` under its MIT license.

Run `npm ci`, then `npm run serve` for local preview and `npm test` for browser coverage. `TEST_CHANNEL=msedge node tests/perf.mjs` measures idle frames and flights; add a site URL to measure a deployment.
