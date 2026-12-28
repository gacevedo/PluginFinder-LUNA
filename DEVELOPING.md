# Developing PluginFinder for LUNA

You need Node.js 22.12 or later and git.

```sh
npm run sdk                 # once: download the LUNA Builder SDK 3.1.4 to ../luna-builder-sdk
npm install
npm test                    # no LUNA needed: the engine's evals, and the LUNA side on a mock engine
npm run test:live           # with LUNA running and a throwaway session open: adds test tracks, then deletes them
npx ua-builder serve        # http://localhost:8790/ in a browser, with LUNA running
npm run install-addon       # build and link this folder into LUNA; after a rebuild, reopen the Add On
npm run pack                # build and make the .lunaaddon file, from the files listed in scripts/pack.mjs
```

Keep the SDK outside this folder: LUNA would list its example Add Ons along with this one.

## Where things are

- `src/engine/`: decides what to suggest. It began as a port of the [PluginFinder](https://github.com/gacevedo/PluginFinder)
  Mac app and now goes its own way. It knows nothing of LUNA or the page.
- `src/engine/placement.ts`: decides which slots new plugins go in. `src/engine/tracks.ts`: the examples for a track. `src/engine/presets.ts`: which presets fit a step.
- `src/luna.ts`: reads the plugins LUNA offers for the selected channel, and inserts and swaps the picks.
- `src/channel.ts`: reads what is on the channel already, and on the buses it sends to.
- `src/memory.ts`: remembers the plugins the user swaps in.
- `src/main.ts`, `index.html`: the panel.
- `src/data/KnowledgeBase.json`: the plugins, hardware, problems and chains it knows.
- `tests/evals.ts`: questions and the answers they should get. When an answer is wrong, add it here first.
