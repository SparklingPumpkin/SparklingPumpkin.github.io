# Celestial Atlas

A static GitHub Pages portfolio. The overview, four sectors, and twelve body views share one Three.js scene and canvas. History entries carry the current camera destination; body links use `?focus=<id>`. The old education and experience URLs still resolve to their matching Trajectory bodies. [Agent Lab](https://sparklingpumpkin.github.io/agent-lab/) is reserved for reusable agent skills, multi-agent experiments, and model reading notes.

The overview uses the point-cloud Earth and sky shaders on the shared WebGL canvas. A skippable 1.12-second gather opens the overview: dust scattered across the viewport drifts and decelerates into Earth and its neighboring planets. Pause and reduced-motion preferences stop ambient rotation. Earth and the twelve small planets share the same dot lighting, glow, atmosphere, and pointer brush. Each small planet samples a different analytic mask on a Fibonacci sphere. The masks use 3D directions to carry varied motifs across both poles and around the globe, with a faint lattice between features. Coarse dots establish each pattern in the overview and finer dots fade in as it approaches. A depth-writing core hides the rear arcs of the rings.

Galaxy discs orbit on their own and don't respond to dragging. Drag Earth or a planet to turn it freely past its poles; only that body and its ring turn. Its axis eases back in 200 ms after the release coast (instantly with reduced motion). Taps and clicks open destinations, including the distant Earth to return home. Use Left/Right or swipe on empty sky to change galaxies or bodies at the current level. In a body view, you can also choose another body on the disc or star map. The disc rotates for 600 ms while the camera stays put and the notes change. The enlarged planet eases to 42% of its normal ambient spin; settled neighbors and overview previews keep their normal rates. Titles are centered on their planets; notes have a separate safe zone to the right on desktop or below the scene on narrow screens. Galaxy flights take 500 ms, flights into or out of a close-up take 560 ms, and reduced motion cuts immediately. The circular star map opens from the footer on narrow screens.

English is the default; the header switch saves the preference and adds `?lang=zh` or `?lang=en` to share a view. Copy fades between languages without reloading the scene; cards ease to their new heights, and reduced motion switches instantly. The Chinese `/zh/` routes and their English counterparts include the complete portfolio even without JavaScript or WebGL. Three.js 0.177.0 is vendored in `assets/vendor` under its MIT license.

Navigation moves focus to the destination for screen readers without drawing an outline around the scene. Tab still shows a focus ring on controls. Scene labels and hints don't start native selections or drags; body card text stays selectable.

## Editing content

Run `npm run edit` (or `node _editor/server.mjs` without npm), then open **http://127.0.0.1:4321/?edit**. Click text on the real atlas to edit it in place. Enter or clicking away applies a draft edit; Shift+Enter adds a line break in card text, and Esc cancels the active edit. Use the existing **EN / 中** switch to edit the other language. A pending badge marks fields whose other translation still needs an update.

Use the star-map dots, arrow keys, or the 3D objects to navigate. In a body's card stack, drag a card's handle (or focus it and use Up/Down) to reorder, use **×** to delete, and **+ Add card** to insert. Above the cards, use **+ Add link** or click a link button to edit its label in the current language and its shared URL; **×** next to the button removes the link. The toolbar's **Open hidden text** panel has the metadata and accessibility copy in both languages.

For papers with a structured venue, click the venue name or year on the planet or in its notes to edit it in both languages. Change the status in **Open hidden text → Research**; only accepted venues get a mark on the planet and its galaxy label.

**Save** writes `assets/content.mjs`, rebuilds the static pages, and reloads the same route, focus and language. **Discard** restores the last saved copy. The editor is loopback-only, is excluded from GitHub Pages, and never commits or pushes.

The local, gitignored `content-edits.json` records each edit's `fieldPath`, `side` (`zh`, `en`, or `shared` for URLs, dates and list positions), `old`/`new` values, `timestamp` and `needsEnglishUpdate` flag. Its `pendingEnglish` and `pendingChinese` lists track outstanding translations across saves. If you edit source by hand, run `npm run generate` to rebuild both languages and the sitemap before publishing.

Run `npm ci`, then `npm run serve` for local preview and `npm test` for browser coverage. `TEST_CHANNEL=msedge node tests/perf.mjs` measures idle frames and flights; add a site URL to measure a deployment.
