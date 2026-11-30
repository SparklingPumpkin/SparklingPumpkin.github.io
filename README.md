# Celestial Atlas

A static GitHub Pages portfolio. The overview, three sectors, and nine body views share one Three.js scene and canvas. History entries carry the current camera destination; body links use `?focus=<id>`. The old education and experience URLs still resolve to their matching Trajectory bodies.

Edit portfolio copy in `assets/atlas-content.mjs`, then run `npm run generate` and commit the four generated HTML entrypoints. Those pages are deployed directly, without a build, and contain the full readable portfolio before JavaScript or WebGL runs. Three.js 0.177.0 is vendored in `assets/vendor` under its MIT license.

Run `npm ci`, then `npm run serve` for local preview and `npm test` for browser coverage. `TEST_CHANNEL=msedge node tests/perf.mjs` measures idle frames and flights; add a site URL to measure a deployment.
