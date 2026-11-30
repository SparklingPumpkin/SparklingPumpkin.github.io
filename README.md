# Celestial Atlas

A static GitHub Pages portfolio. The overview, three sectors, and nine body views share one Three.js scene and canvas. History entries carry the current camera destination; body links use `?focus=<id>`. The old education and experience URLs still resolve to their matching Trajectory bodies.

The overview uses the original point-cloud Earth and sky shaders on the shared WebGL canvas. A skippable 1.12-second gather opens the overview; pause and reduced-motion preferences stop ambient rotation. All nine small planets use depth-writing, antialiased emission patterns on the same spheres in the overview and close up.

Galaxy discs orbit on their own and don't respond to dragging. Drag Earth or a planet to turn it freely past its poles; its axis eases back after the release coast (instantly with reduced motion). Taps and clicks open destinations, including the distant Earth to return home. In a body view use Left/Right, swipe on empty sky, or choose another body on the disc or star map. The disc rotates for 600 ms while the camera stays put and the notes change. Notes appear to the right on desktop and below the scene on phones. Galaxy flights take 500 ms, flights into or out of a close-up take 560 ms, and reduced motion cuts immediately. The star map opens from the footer on narrow screens.

Edit English and Chinese copy, card content, and Trajectory dates in `assets/content.mjs`, then run `npm run generate` and commit the generated entrypoints. English is the default; the header switch saves the preference and adds `?lang=zh` or `?lang=en` to share a view. The Chinese `/zh/` routes and their English counterparts include the complete portfolio even without JavaScript or WebGL. Three.js 0.177.0 is vendored in `assets/vendor` under its MIT license.

Run `npm ci`, then `npm run serve` for local preview and `npm test` for browser coverage. `TEST_CHANNEL=msedge node tests/perf.mjs` measures idle frames and flights; add a site URL to measure a deployment.
