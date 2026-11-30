# Celestial Atlas

A static GitHub Pages portfolio. The overview, three sectors, and nine body views share one Three.js scene and canvas. History entries carry the current camera destination; body links use `?focus=<id>`. The old education and experience URLs still resolve to their matching Trajectory bodies.

The overview uses the point-cloud Earth and sky shaders on the shared WebGL canvas. A skippable 1.12-second gather opens the overview: dust scattered across the viewport drifts and decelerates into Earth and its neighboring planets. Pause and reduced-motion preferences stop ambient rotation. Earth and the nine small planets share the same dot lighting, glow, atmosphere, and pointer brush. Each small planet samples a different analytic mask on a Fibonacci sphere. The masks use 3D directions to carry varied motifs across both poles and around the globe, with a faint lattice between features. Coarse dots establish each pattern in the overview and finer dots fade in as it approaches. A depth-writing core hides the rear arcs of the rings.

Galaxy discs orbit on their own and don't respond to dragging. Drag Earth or a planet to turn it freely past its poles; only that body and its ring turn. Its axis eases back in 200 ms after the release coast (instantly with reduced motion). Taps and clicks open destinations, including the distant Earth to return home. In a body view use Left/Right, swipe on empty sky, or choose another body on the disc or star map. The disc rotates for 600 ms while the camera stays put and the notes change. Titles are centered on their planets; notes have a separate safe zone to the right on desktop or below the scene on narrow screens. Galaxy flights take 500 ms, flights into or out of a close-up take 560 ms, and reduced motion cuts immediately. The circular star map opens from the footer on narrow screens.

English is the default; the header switch saves the preference and adds `?lang=zh` or `?lang=en` to share a view. Copy fades between languages without reloading the scene; cards ease to their new heights, and reduced motion switches instantly. The Chinese `/zh/` routes and their English counterparts include the complete portfolio even without JavaScript or WebGL. Three.js 0.177.0 is vendored in `assets/vendor` under its MIT license.

## Editing content

Run `npm run edit` and open **http://127.0.0.1:4321/_editor/**. Edit Chinese and English side by side, add, remove or move cards, and check either language in the preview. Click **Save & regenerate** to write `assets/content.mjs`, rebuild the static pages, and reload the preview. Then tell the bot you finished editing so it can sync the English wording and commit. The editor never commits or pushes and is excluded from GitHub Pages.

The local, gitignored `content-edits.json` records each edit's `fieldPath`, `side` (`zh`, `en`, or `shared` for links, dates and card order), `old`/`new` values, `timestamp` and `needsEnglishUpdate` flag. Its `pendingEnglish` list tracks outstanding fields across saves. If you edit source by hand, run `npm run generate` before publishing.

Run `npm ci`, then `npm run serve` for local preview and `npm test` for browser coverage. `TEST_CHANNEL=msedge node tests/perf.mjs` measures idle frames and flights; add a site URL to measure a deployment.
