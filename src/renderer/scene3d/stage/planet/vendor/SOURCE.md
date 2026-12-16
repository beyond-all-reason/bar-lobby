# Vendored: the BAR planet renderer

`config.js` and `effects.js` are unchanged copies of `src/config.js` and `src/effects.js` from the BAR planet
renderer, repository `beyond-all-reason/BAR-planet-renderer`, commit `59263c79dac2db2bb11e721e456298e8295eab4a`
(package version 1.1.0). They are under the MIT licence in `LICENSE` beside them: Copyright (c) 2026 Martijn
(iX Studios), TimB and the Beyond All Reason Team.

| File | sha256 |
| --- | --- |
| `config.js` | `fa6c53cebde2e66e78c83bcfde6cf61eaa24681666a795d9a8b6b14c50d3a1b9` |
| `effects.js` | `346de64b76131c0248dd57c99b64c0d547b85c8372d667b09d9aedd607980ceb` |

`config.d.ts` and `effects.d.ts` are this repository's: they type only what `../planet.ts` uses.

## Rules

- The two `.js` files are not edited. What the client needs done differently is done in `../planet.ts`, which
  rewrites the shader text these files produce and throws if the text it expects to find is missing, so a change
  upstream or in `three` fails loudly instead of drawing a wrong planet.
- To update, copy both files from a newer commit, record the commit and checksums here, and run the client's unit
  tests (`tests/unit/renderer/scene3d/planet.spec.ts` checks the shader pieces `../planet.ts` relies on).
- No planet data or textures belong in this repository. They come from the install's branding pack
  (`<pack>/planets/`).
