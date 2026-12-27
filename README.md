# PluginFinder for LUNA

Describe a sound, a problem or a whole chain in plain words. PluginFinder picks the right plugins from the ones you own and inserts them on your track or bus.

![PluginFinder showing a vocal chain](screenshot.png)

## Features

- **Build a whole chain.** Ask for a vocal, drum bus, bass, guitar, piano or mastering chain and insert it with one click.
- **Compare plugins while you listen.** Step through alternatives in place as your song plays, and bypass or open any of them.
- **It remembers your picks.** The next time you ask for that chain, it starts with the plugins you swapped in.
- **Only plugins you can use.** Suggestions come from what LUNA offers for the selected track or bus.
- **Private.** Everything runs on your computer. It uses no AI service, makes no network requests and collects nothing.

## What you can ask for

- **Chains:** "vintage vocal chain", "kick chain", "mastering chain without a limiter"
- **Problems:** "fix a muddy vocal", "vocal sounds thin", "guitar too fizzy"
- **Sounds:** "warm tape saturation", "plate reverb"
- **Plugins, hardware and makers:** "1176", "FabFilter"

Questions are understood in English only.

## How to use it

1. Select a track or bus.
2. Type what you need and press Return, or click an example.
3. For a chain, use **‹ ›** to try another plugin for a step, or **Skip** to leave the step out.
4. Click **Insert chain** for all of it, or **Insert** for one plugin.
5. Press play, then use **‹ ›** to swap a plugin in place, or **Bypass** or **Open** it. Click **Done** to go back.

To forget the plugins you swapped in, click **Forget my picks**.

## Requirements

- LUNA 3.1.4 or later
- Developed on macOS. Not yet tested on Windows.

## Install

1. Download the `.lunaaddon` file from this repository's latest release.
2. Double-click it, and confirm in LUNA.
3. Open a session, then choose **Add Ons > Browsers > PluginFinder**. If it isn't listed, restart LUNA.

To remove it, open **Settings > Add Ons** in LUNA.

## Good to know

- **Where plugins go:** after the last one already on the channel, in order. If a chain doesn't fit, nothing is inserted.
- **Undo:** an inserted chain is one step to undo, and so is each swap. A swapped-in plugin starts with its default settings; undo brings the old one back.
- **Missing steps:** if none of your plugins suits a step, PluginFinder leaves it out and tells you which one.
- **Mono and stereo:** suggestions can differ, because some plugins run on only one of them.
- **UAD-2 plugins:** these are offered while an Apollo is connected. With other UA hardware, such as a UAD-2 Satellite, ask for something, then turn on **UAD-2 plugins** at the bottom of the panel.
- **Swapping UAD-2 plugins:** choose these before you insert. Once a chain is on the channel, **‹ ›** skips them, because loading them repeatedly has crashed LUNA 3.1.4.

## Help

Open an issue in this repository. Say which version of LUNA you have, what you asked and what you got.

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for the bundled LUNA Builder SDK, copyright Universal Audio, Inc.

PluginFinder is an independent project, not made or endorsed by Universal Audio. Product names belong to their owners.

Want to work on it? See [DEVELOPING.md](DEVELOPING.md).
