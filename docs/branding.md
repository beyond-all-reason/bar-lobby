<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: CC0-1.0
-->

# Branding pack

An install can replace parts of the client's look with files in `<assets>/branding`. Whatever assembles the install's content puts them there, as the Steam bundling does. Every file is optional, and anything missing keeps the bundled default, so a client without the folder looks as it always has. The pack applies on any edition.

## Files

| File                                 | Replaces                                                       |
| ------------------------------------ | -------------------------------------------------------------- |
| `logo-full.svg` / `.webp` / `.png`   | The full logo on the title, premium, home, and profile screens |
| `logo-mark.svg` / `.webp` / `.png`   | The navbar logo                                                |
| `window-icon.png`                    | The window icon (the executable's own icon is set at build)    |
| `backgrounds/*.jpg/.jpeg/.png/.webp` | The set the app background is picked from, if there is any     |
| `intro/*.mp4/.webm`                  | The startup intro: every clip, played one after another        |
| `theme.json`                         | The client's design tokens, entry by entry (see below)         |
| `fonts/*.woff2/.ttf/.otf`            | Nothing: these fonts are added to the bundled ones             |
| `textures/*.png/.webp/.jpg/.jpeg`    | Nothing: art some kit parts draw with, asked for by file name  |
| `missions/<campaign>/<mission>/`     | Nothing: material a mission's screens show (see below)         |

Where a slot has several extensions present, the first listed wins. A folder's files are taken in name order, with numbers compared as numbers, so `1-publisher.mp4`, `2-studio.mp4`, `10-game.mp4` play in that order. A click skips the whole intro, as does the "skip intro" setting. Other files are ignored. Campaign, scenario and tutorial art and text are not branding: they come with the content itself. The one exception is the `missions` folder, which adds to what a campaign mission's screens show.

## Textures

A texture is asked for by its file name without the extension. `textures/pearl-<planet id>.png`, or with another of the textures' extensions, is that planet's picture on the pearls of the mission timeline: a small square picture, 128 to 256 pixels across, of the whole planet filling the square, which the client cuts to a disc. A mission's planet is the one its `place` names (see below), or else the one `planets/placements.json` has for it. A pearl whose planet has no picture, or whose mission has no planet, keeps its plain disc.

## Theme and fonts

`theme.json` holds `{ "tokens": { "--token-name": "value" } }`, new values for the custom properties in `src/renderer/styles/_tokens.scss`, and font files are named `Family-weight-style`, like `Some Font-400-normal.woff2`. Each theme entry is checked on its own and logged if rejected: the name must be a lowercase custom property, and the value at most 200 characters of letters, digits, spaces and `# % . , ( ) / + * - _ "` that calls no function other than `rgb`, `rgba`, `hsl`, `hsla`, `color-mix`, `calc`, `var`, `min`, `max`, `clamp`, `linear-gradient` and `radial-gradient`, so a theme cannot make the client fetch anything.

## Mission material

The `missions` folder holds presentation material for campaign missions, which their content has no place for: one folder per campaign, named by the campaign id, and in it one folder per mission, named by the mission id, holding a `mission.json`. Every part is optional and a screen draws only the parts that are there, so a mission without a folder looks as it does without a pack.

| In `mission.json`              | Shown                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `version`                      | Required: `1`. A file with a higher version is left alone                      |
| `place`                        | The `planet`, and optionally the `site`, the planet scene shows the mission at |
| `briefing.actors`, `.runSheet` | The briefing's conversation: who is in it, and its frames in order             |
| `briefing.objectives`          | The briefing's objectives                                                      |
| `briefing.intel`               | The intel `picture` and its `caption`                                          |
| `briefing.arsenal`             | The units the mission introduces, each a `name` and optionally an `icon`       |
| `debrief.actors`, `.runSheet`  | The debrief's conversation                                                     |
| `debrief.battleReport`         | The battle report `picture` and its `caption`                                  |
| `results.codex`, `.defeatTip`  | What a victory adds to the codex, and a tip shown after a defeat               |

An actor is an `id`, a `name` and optionally a `portrait`. A frame names its `actor` and gives the `text` spoken, and optionally a `sound` played while the line is on show (at the sound effects volume) and a `picture` shown in the intel or battle report picture's place meanwhile. A campaign folder may hold a `campaign.json` with a `version`, the `actors` every mission of the campaign can name, and a `place` for its missions that name none. A `place` here wins over the same entry in `planets/placements.json`, which is still read.

### Upcoming campaigns

A `campaign.json` may also announce its campaign as one that is not ready yet, with an `upcoming` entry: a `title` (at most 60 characters), and optionally a `kicker` (60), a `pitch` (240), a `status` line (120), the label of a `button` that cannot be pressed (32), a small `mark` picture shown beside the kicker, and a `picture` for the right-hand half of the screen. Campaign select then shows it on its right-hand half, dimmed, beside the one campaign there is to play, for as long as the entry is there. The entry is what locks the campaign: content the install already has for it is not listed, and neither is a campaign the pack has no folder for, such as a test campaign. Take the entry out to open the campaign. Every word of it is the pack's and is shown as plain text; the folder needs nothing else in it.

### Pictures, sounds and texts

A picture (`.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`) or a sound (`.ogg`, `.mp3`, `.wav`) is named by its path from the folder of the file that names it, or from the top of the pack after `pack:`, as in `pack:missions/_shared/portrait.png`. A folder whose name starts with `_` is never read as a campaign or a mission, so it can hold files several missions share. A text is the words themselves, or a key of the `language/<locale>.json` files in the mission's or the campaign's folder, which have the format of the content's own language files.

### Validation

The files are checked strictly, as content is: a field the format does not have, a path that steps out of its folder, or a frame naming an actor nobody defined makes the file unusable, which costs that one mission its material and is logged in one line. A picture or sound that is not in the pack is left out and logged. The log says how many missions the pack has material for. The format and its limits are in `src/shared/mission-presentation.ts`.

## Trying a pack in development

`BAR_BRANDING_PATH=<folder> npm start` reads the pack from a folder instead of `<assets>/branding`. A packaged build ignores it.
