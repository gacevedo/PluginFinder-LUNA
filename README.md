# PluginFinder for LUNA

Describe a sound, a problem or a whole chain in plain words, and PluginFinder picks plugins from the ones you own and
inserts them on the selected track or bus.

![PluginFinder showing a vocal chain](screenshot.png)

- **Chains:** "vocal chain", "vintage vocal chain", "drum bus chain", "mastering chain without a limiter"
- **Problems:** "fix a muddy vocal", "harsh resonances"
- **Sounds:** "warm tape saturation", "plate reverb"
- **Names:** "1176", "FabFilter"

Everything runs on your computer. PluginFinder uses no AI service, makes no network requests and collects nothing.

## Requirements

- LUNA 3.1.4 or later
- Developed on macOS. Not yet tested on Windows.

## Install

1. Download the `.lunaaddon` file from this repository's latest release.
2. Double-click it, and confirm in LUNA.
3. Open a session, then choose **Add Ons > Browsers > PluginFinder**. If it isn't listed, restart LUNA.

To remove it, open **Settings > Add Ons** in LUNA.

## Use

1. Select a track or bus.
2. Type what you need and press Return, or click an example.
3. Click **Insert chain** for all of it, or **Insert** for one plugin.

Plugins go after the last one already on the channel, in order. A chain is one step to undo. If there isn't room for
all of it, nothing is inserted and PluginFinder says how many slots are free.

## Good to know

- Only plugins LUNA offers for the selected channel are suggested, so the picks can differ between mono and stereo
  tracks. Plugins that LUNA reports as unlicensed are left out.
- When no plugin of yours suits a step of a chain, PluginFinder leaves it out and names the step.
- **UAD-2 plugins** need UA hardware, so they are offered only while an Apollo is connected. With other hardware, such as
  a UAD-2 Satellite, turn on **UAD-2 plugins** at the bottom of the panel, which appears once you have asked
  something.
- When you own both the native and the UAD-2 version of a plugin, the native one is usually picked.
- Questions are understood in English only.

## Help

Open an issue in this repository. Say which version of LUNA you have, what you asked and what you got.

## Development

Needs Node.js 22.12 or later and git.

```sh
npm run sdk                 # once: download the LUNA Builder SDK 3.1.4 to ../luna-builder-sdk
npm install
npm test                    # no LUNA needed: the engine's evals, and the LUNA side on a mock engine
npm run test:live           # with LUNA running and a throwaway session open: adds test tracks, then deletes them
npx ua-builder serve        # http://localhost:8790/ in a browser, with LUNA running
npm run install-addon       # build and link this folder into LUNA; after a rebuild, reopen the Add On
npm run pack                # build and make the .lunaaddon file
```

Keep the SDK outside this folder: LUNA would list its example Add Ons along with this one.

- `src/engine/`: decides what to suggest. Ported from the [PluginFinder](https://github.com/gacevedo/PluginFinder) Mac
  app; each file names its Swift source. It knows nothing of LUNA or the page.
- `src/luna.ts`: reads the plugins LUNA offers for the selected channel, and inserts the picks.
- `src/main.ts`, `index.html`: the panel.
- `src/data/KnowledgeBase.json`, `tests/evals.generated.ts`: copied from the Mac app by `npm run sync`, which expects it
  in `../PluginFinder`. Change them there.

## License

[Apache License 2.0](LICENSE). The bundled LUNA Builder SDK is copyright Universal Audio, Inc., under the same license: see
[NOTICE](NOTICE). PluginFinder is an independent project, not made or endorsed by Universal Audio. Product names belong to
their owners.
