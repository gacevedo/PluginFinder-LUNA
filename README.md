# PluginFinder for LUNA

Describe a sound, a problem or a whole chain in plain words. PluginFinder picks the right plugins from the ones you own and inserts them on your track or bus.

![PluginFinder in LUNA, showing a vocal chain with presets for the LA-2A and the ATR-102](screenshot.png)

## Features

- **Build a whole chain.** Ask for a vocal, drum bus, bass, guitar, piano or mastering chain and insert it with one click.
- **Compare plugins while you listen.** Step through alternatives in place as your song plays, and bypass or open any of them.
- **Works with what's already there.** New plugins go where they belong on the channel, and a chain leaves out steps that one of your plugins does already.
- **Reverb and delay on sends.** Tick **On a send** once, and PluginFinder makes the bus and the send, or shares a bus that has the same plugin.
- **Starts with a fitting preset.** If a plugin has a preset made for your source, such as a vocal preset on an LA-2A, the chain starts with it. You can choose another, or the default settings.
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
2. Type what you need and press Return, or click an example. The examples suit the track, going by its name or the instrument LUNA detects.
3. For a chain, use **‹ ›** to try another plugin for a step, and untick the steps you don't want. If a step shows a **Preset**, you can choose another one or the default settings. A step marked **Already there** starts unticked; tick it to add it anyway.
4. Click the yellow **Insert** button for the ticked steps. If the answer is a list of plugins instead, click **Insert** next to the one you want.
5. Press play, then use **‹ ›** to swap a plugin in place, or use the icons next to it to bypass or open it. Click **Done** to go back.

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

- **Where plugins go:** in the usual order for a channel, such as an EQ before the compressor and a limiter last. Plugins already there keep their order and settings, and move along to make room if they have to. If a chain doesn't fit, nothing is inserted.
- **Sends:** a new send starts at −12 dB, and the plugin on its bus is set to wet only. If PluginFinder can't find the control for that, it asks you to set it. On the track itself, a reverb or delay keeps your dry sound.
- **Presets:** PluginFinder goes by their names and tags in LUNA's preset library, so treat them as a starting point and adjust by ear. Many third-party plugins have no presets there. For an EQ it only offers them, because the right cuts depend on your recording. To always start with the default settings, turn off **Start with presets** at the bottom of the panel.
- **Undo:** an inserted chain is usually one step to undo, and so is each swap. With presets, or a reverb or delay, it can be two or three; the panel tells you. A swapped-in plugin starts with its own preset or default settings; undo brings the old one back as it was.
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
