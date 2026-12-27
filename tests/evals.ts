// Questions and the answers they should get, against made-up plugins. Began as PluginFinder's
// AskEval.swift; add to them here.
type Inventory = 'studio' | 'starter';
export interface Case { question: string; inventory?: Inventory; first: string[]; includes?: string[]; excludes?: string[] }
export interface ChainCase { question: string; inventory?: Inventory; steps: string[][] }

const apple = [
        ["Apple", ["AUBandpass", "AUDelay", "AUDistortion", "AUDynamicsProcessor", "AUFilter", "AUGraphicEQ", "AUHighShelfFilter",
                   "AUHipass", "AULowpass", "AULowShelfFilter", "AUMatrixReverb", "AUMultibandCompressor", "AUNBandEQ",
                   "AUNewPitch", "AUParametricEQ", "AUPeakLimiter", "AUPitch", "AUReverb", "AUSampleDelay", "AUSoundIsolation"]],
    ]

const free = [
        ["Tokyo Dawn Labs", ["TDR Kotelnikov", "TDR Nova"]],
        ["Valhalla DSP", ["ValhallaSupermassive"]],
    ]

const studio = [
        ["Antares", ["Auto-Tune Pro"]],
        ["Arturia", ["Chorus JUN-6", "Delay TAPE-201", "Mini V4", "Rev SPRING-636"]],
        ["FabFilter", ["Pro-C 2", "Pro-DS", "Pro-G", "Pro-L 2", "Pro-MB", "Pro-Q 4", "Pro-R 2", "Saturn 2", "Timeless 3"]],
        ["iZotope", ["Nectar 5 Voices", "Neutron 5 Transient Shaper", "Ozone 12 Imager", "Ozone 12 Low End Focus", "Ozone 12 Maximizer",
                     "Ozone 12 Unlimiter", "RX 12 De-hum", "RX 12 Dialogue Isolate", "RX 12 Mouth De-click", "RX 12 Voice De-noise"]],
        ["Neural DSP", ["Archetype Plini X", "Tone King Imperial MKII"]],
        ["oeksound", ["soothe3", "spiff"]],
        ["Soundtoys", ["Decapitator", "EchoBoy", "Little AlterBoy", "MicroShift", "PhaseMistress", "Tremolator"]],
        ["Universal Audio", ["UAD Ampeg SVTVR", "UAD Electro-Harmonix Big Muff", "UAD Neve 1073", "UAD Studer A800", "UAD Teletronix LA-2A"]],
        ["Universal Audio (UADx)", ["UADx Capitol Chambers", "UADx Pure Plate Reverb", "UADx Studer A800 Tape Recorder"]],
        ["Valhalla DSP", ["ValhallaRoom", "ValhallaShimmer", "ValhallaVintageVerb"]],
        ["Waves", ["CLA-2A", "CLA-76", "PuigChild 670", "PuigTec EQP-1A", "Scheps Omni Channel 2", "SSL G-Master Buss Compressor",
                   "Vocal Rider"]],
        ["Xfer Records", ["OTT", "Serum 2"]],
    ]

const amps = ["Archetype Plini X", "Tone King Imperial MKII", "UAD Ampeg SVTVR"]
const optos = ["CLA-2A", "UAD Teletronix LA-2A"]
const tapes = ["UAD Studer A800", "UADx Studer A800 Tape Recorder"]
const cleanEQs = ["Pro-Q 4", "soothe3"]

    // MARK: - Questions

const loudness = ["Ozone 12 Maximizer", "Pro-L 2"]
const masterSteps = [["Pro-Q 4"], ["SSL G-Master Buss Compressor"], tapes, loudness]
const vocalSteps = [
        cleanEQs, optos.concat(["Vocal Rider"]), ["Pro-DS"], tapes, ["UADx Pure Plate Reverb"],
    ]
const dialogueSteps = [
        ["RX 12 Dialogue Isolate", "RX 12 Voice De-noise"], cleanEQs, optos.concat(["Vocal Rider"]), ["Pro-DS"], loudness,
    ]
const recordingSteps = [
        ["UAD Neve 1073"], ["PuigTec EQP-1A"], optos.concat(["CLA-76", "PuigChild 670"]), tapes,
    ]

    /// Questions about a source that name an effect, a problem or a product: never a chain.
export const cases: Case[] = [
        // Fixing a problem
        { question: "fix a muddy vocal", first: cleanEQs, includes: ["Pro-Q 4"], excludes: amps.concat(["PuigTec EQP-1A"]) },
        { question: "tame harsh resonances", first: ["soothe3"], includes: ["Pro-Q 4"] },
        { question: "tame harsh cymbals", first: cleanEQs, includes: cleanEQs },
        { question: "tame sibilance on a vocal", first: ["Pro-DS"] },
        { question: "too much ess in the vocal", first: ["Pro-DS"] },
        { question: "de-ess a vocal", first: ["Pro-DS"] },
        { question: "remove noise from dialogue", first: ["RX 12 Dialogue Isolate", "RX 12 Voice De-noise"],
             includes: ["RX 12 Dialogue Isolate", "RX 12 Voice De-noise"] },
        { question: "get rid of mains hum", first: ["RX 12 De-hum"] },
        { question: "remove mouth clicks", first: ["RX 12 Mouth De-click"] },
        { question: "tighten the low end", first: ["Ozone 12 Low End Focus"], excludes: amps },
        { question: "restore punch to an over-compressed mix", first: ["Ozone 12 Unlimiter"], excludes: ["Ozone 12 Maximizer"] },

        // A problem on a source gets what fixes it, never the source's whole chain
        { question: "vocal sounds thin", first: tapes, excludes: ["Pro-DS", "UADx Pure Plate Reverb"] },
        { question: "vocal gets lost in the mix", first: optos.concat(["Vocal Rider"]), excludes: ["Pro-DS"] },
        { question: "guitar too fizzy", first: cleanEQs, excludes: amps },
        { question: "telephone vocal effect", first: cleanEQs },
        { question: "make the bass audible on phone speakers", first: tapes, excludes: amps },
        { question: "more presence", first: ["PuigTec EQP-1A"] },
        { question: "sidechain the bass to the kick", first: ["Pro-C 2"] },
        { question: "even out a vocal", first: optos.concat(["Vocal Rider"]) },
        { question: "slapback", first: ["Delay TAPE-201", "EchoBoy"] },
        { question: "lo-fi drums", first: tapes.concat(["Decapitator"]), excludes: amps },

        // Reaching a goal
        { question: "even out the level of a vocal", first: optos.concat(["Vocal Rider"]), includes: ["Vocal Rider"], excludes: ["OTT"] },
        { question: "glue the drum bus", first: ["SSL G-Master Buss Compressor"] },
        { question: "add air to a vocal", first: ["PuigTec EQP-1A", "UAD Neve 1073"], includes: ["PuigTec EQP-1A"] },
        { question: "make the master louder", first: ["Ozone 12 Maximizer", "Pro-L 2"], includes: ["Ozone 12 Maximizer", "Pro-L 2"] },
        { question: "more snap on the snare", first: ["Neutron 5 Transient Shaper", "spiff"] },
        { question: "make the synths wider", first: ["MicroShift", "Ozone 12 Imager"], includes: ["MicroShift", "Ozone 12 Imager"] },
        { question: "vocal harmonies", first: ["Nectar 5 Voices"] },
        { question: "tune a vocal", first: ["Auto-Tune Pro"] },
        { question: "wide chorus for guitar", first: ["Chorus JUN-6", "MicroShift"], includes: ["Chorus JUN-6"], excludes: amps },
        { question: "stop drum bleed between hits", first: ["Pro-G"] },

        // A kind of plugin with a sound
        { question: "compress vocal with vintage color", first: ["CLA-2A", "CLA-76", "PuigChild 670", "UAD Teletronix LA-2A"],
             excludes: ["Pro-C 2", "OTT"] },
        { question: "transparent compressor", first: ["Pro-C 2"], excludes: ["CLA-76"] },
        { question: "vintage tube EQ", first: ["PuigTec EQP-1A"], excludes: ["Pro-Q 4"] },
        { question: "warm tape saturation", first: tapes, excludes: ["AUDistortion"] },
        { question: "small room for drums", first: ["ValhallaRoom"] },
        { question: "plate reverb for a vocal", first: ["UADx Pure Plate Reverb"] },
        { question: "spring reverb", first: ["Rev SPRING-636"] },
        { question: "tape echo", first: ["Delay TAPE-201", "EchoBoy"], includes: ["Delay TAPE-201", "EchoBoy"], excludes: tapes },
        { question: "clean guitar amp", first: ["Tone King Imperial MKII"] },
        { question: "analog synth bass", first: ["Mini V4"], excludes: amps },

        { question: "vintage preamp", first: ["UAD Neve 1073"], excludes: amps },
        { question: "mic pre for a vocal", first: ["UAD Neve 1073"], excludes: amps },
        { question: "clean up a vocal recording", first: ["RX 12 Dialogue Isolate", "RX 12 Mouth De-click", "RX 12 Voice De-noise"] },

        // Mastering: one kind of plugin is a list, not a chain
        { question: "mastering EQ", first: ["Pro-Q 4"], excludes: ["AUGraphicEQ"] },
        { question: "mastering compressor", first: ["PuigChild 670", "Pro-C 2", "Pro-MB", "SSL G-Master Buss Compressor"],
             includes: ["Pro-C 2", "SSL G-Master Buss Compressor"], excludes: ["OTT"] },
        { question: "mastering limiter", first: ["Ozone 12 Maximizer", "Pro-L 2"], includes: ["Ozone 12 Maximizer", "Pro-L 2"] },
        { question: "stereo widening for mastering", first: ["MicroShift", "Ozone 12 Imager"], includes: ["Ozone 12 Imager"] },
        { question: "glue the mix", first: ["SSL G-Master Buss Compressor"] },

        // Naming gear
        { question: "1176", first: ["CLA-76"], excludes: optos },
        { question: "LA-2A", first: optos, includes: ["CLA-2A"] },
        { question: "Pultec", first: ["PuigTec EQP-1A"] },
        { question: "Big Muff", first: ["UAD Electro-Harmonix Big Muff"] },
        { question: "fabfilter compressor", first: ["Pro-C 2"], includes: ["Pro-MB"] },

        // Little installed: the best of what there is
        { question: "fix a muddy vocal", inventory: 'starter', first: ["TDR Nova"] },
        { question: "compress a vocal", inventory: 'starter', first: ["TDR Kotelnikov"] },
        { question: "reverb for a vocal", inventory: 'starter', first: ["AUMatrixReverb", "AUReverb", "ValhallaSupermassive"] },
        { question: "make the master louder", inventory: 'starter', first: ["AUPeakLimiter"] },
        { question: "remove noise from dialogue", inventory: 'starter', first: ["AUSoundIsolation"] },
    ]

export const chains: ChainCase[] = [
        { question: "modern vocal chain", steps: [
            cleanEQs, ["Pro-C 2"], ["Pro-DS"], tapes.concat(["Decapitator", "Saturn 2"]), ["Pro-R 2"],
        ] },
        { question: "vintage vocal chain", steps: [
            ["UAD Neve 1073"], cleanEQs, optos.concat(["CLA-76", "PuigChild 670"]), ["Pro-DS"], tapes, ["UADx Capitol Chambers", "UADx Pure Plate Reverb"],
        ] },
        { question: "vocal recording", steps: recordingSteps },
        { question: "vocal recording chain", steps: recordingSteps },
        { question: "vintage vocal recording", steps: recordingSteps },
        { question: "vintage vocal recording chain", steps: recordingSteps },
        { question: "best plugins for recording vocals", steps: recordingSteps },
        { question: "record a vocal with an 1176", steps: [["UAD Neve 1073"], ["PuigTec EQP-1A"], ["CLA-76"], tapes] },
        { question: "modern vocal recording", steps: [
            ["UAD Neve 1073"], ["Pro-Q 4"], ["Pro-C 2"], tapes.concat(["Decapitator", "Saturn 2"]),
        ] },
        { question: "bass guitar", steps: [["Ozone 12 Low End Focus", "Pro-Q 4"], ["CLA-76"], tapes] },
        { question: "vocal", steps: vocalSteps },
        { question: "drum bus chain", steps: [
            ["Pro-Q 4"], ["Neutron 5 Transient Shaper", "spiff"], ["SSL G-Master Buss Compressor"], tapes.concat(["Decapitator"]),
        ] },
        { question: "master chain", steps: masterSteps },
        { question: "mastering chain", steps: masterSteps },
        { question: "loud mastering chain", steps: masterSteps },
        { question: "mix bus chain", steps: masterSteps },
        { question: "2-bus chain", steps: masterSteps },
        // No chain asked for, but nothing else it could mean
        { question: "best plugins for mastering", steps: masterSteps },
        { question: "what should I put on my master?", steps: masterSteps },
        { question: "how do I master my song", steps: masterSteps },
        // What is being mastered doesn't change the chain
        { question: "mastering chain for a guitar track", steps: masterSteps },
        { question: "mastering chain for an acoustic song", steps: masterSteps },
        { question: "mastering chain for drum and bass", steps: masterSteps },
        { question: "vintage mastering chain", steps: [["Pro-Q 4"], ["PuigChild 670"], tapes, loudness] },
        { question: "transparent mastering chain", steps: [["Pro-Q 4"], ["Pro-C 2"], loudness] },
        { question: "fabfilter mastering chain", steps: [["Pro-Q 4"], ["Pro-C 2"], ["Saturn 2"], ["Pro-L 2"]] },
        { question: "mastering chain with a pultec", steps: [["PuigTec EQP-1A"], ["SSL G-Master Buss Compressor"], tapes, loudness] },
        { question: "mastering chain without a limiter", steps: masterSteps.slice(0, -1) },
        // No distortion where warmth was meant
        { question: "mastering chain", inventory: 'starter', steps: [["TDR Nova"], ["TDR Kotelnikov"], ["AUPeakLimiter"]] },

        { question: "vocal mix chain", steps: vocalSteps },
        { question: "pop vocal", steps: vocalSteps },
        { question: "rap vocal chain", steps: [cleanEQs, ["CLA-76"], ["Pro-DS"], ["Decapitator", "UAD Studer A800", "UADx Studer A800 Tape Recorder"], ["Delay TAPE-201", "EchoBoy"]] },
        { question: "rap vocal recording chain", steps: recordingSteps },
        { question: "mastering chain for a rap vocal", steps: masterSteps },
        { question: "backing vocal chain", steps: [
            cleanEQs, optos.concat(["Vocal Rider"]), ["Pro-DS"], ["MicroShift", "Ozone 12 Imager"], ["UADx Pure Plate Reverb", "ValhallaVintageVerb"],
        ] },
        { question: "bright vocal chain", steps: [
            cleanEQs, optos.concat(["Vocal Rider"]), ["PuigTec EQP-1A"], ["Pro-DS"], tapes, ["UADx Pure Plate Reverb"],
        ] },
        { question: "kick chain", steps: [
            ["Pro-G"], ["Pro-Q 4"], ["Neutron 5 Transient Shaper", "spiff"], ["CLA-76", "SSL G-Master Buss Compressor"], tapes.concat(["Decapitator"]),
        ] },
        { question: "snare chain", steps: [
            ["Pro-G"], ["Pro-Q 4"], ["Neutron 5 Transient Shaper", "spiff"], ["CLA-76"], ["UADx Pure Plate Reverb"],
        ] },
        { question: "piano chain", steps: [cleanEQs, optos, tapes, ["UADx Capitol Chambers", "ValhallaRoom", "ValhallaVintageVerb"]] },
        { question: "strings chain", steps: [cleanEQs, optos.concat(["PuigChild 670"]), ["UADx Capitol Chambers", "ValhallaVintageVerb"]] },
        { question: "synth chain", steps: [cleanEQs, tapes, ["Chorus JUN-6"], ["Delay TAPE-201", "EchoBoy"], ["UADx Pure Plate Reverb", "ValhallaVintageVerb"]] },
        { question: "vocal bus chain", steps: vocalSteps },
        { question: "vocal chain without reverb", steps: vocalSteps.slice(0, -1) },
        { question: "dry vocal chain", steps: vocalSteps.slice(0, -1) },
        { question: "vocal chain without reverb or a de-esser with an 1176", steps: [cleanEQs, ["CLA-76"], tapes] },
        { question: "aggressive vocal chain", steps: [cleanEQs, ["CLA-76"], ["Pro-DS"], ["Decapitator"], ["UADx Pure Plate Reverb"]] },
        { question: "guitar chain", steps: [
            ["Archetype Plini X", "Tone King Imperial MKII"], ["Pro-Q 4"], ["Delay TAPE-201", "EchoBoy"], ["Rev SPRING-636"],
        ] },
        { question: "voice over chain", steps: dialogueSteps },
        { question: "podcast chain", steps: dialogueSteps },
        { question: "vocal chain with an 1176", steps: [
            cleanEQs, ["CLA-76"], ["Pro-DS"], tapes, ["UADx Pure Plate Reverb"],
        ] },
    ]

export const notChains = [
        "remove noise from a vocal recording", "clean up a vocal recording", "muddy vocal recording", "compressor for vocal recording",
        "vintage preamp for vocals", "Vocal Rider", "1176 on vocals", "tape recorder", "drums", "sidechain vocals", "make the mix warm",
        "make the master warm", "vocal sounds thin", "guitar too fizzy", "the vocal sounds woolly", "abbey road vocal", "80s snare",
        "make the master louder", "mastering EQ", "mastering compressor", "glue the mix", "SSL mix bus", "mix",
    ]

    /// Alternatives come from code alone. `first` lists every good first answer.
export const alternatives: Case[] = [
        { question: "alternatives to CLA-2A", first: ["UAD Teletronix LA-2A"], excludes: ["CLA-2A"] },
        { question: "something like an LA-2A", first: optos },
        { question: "alternatives to Pro-Q 4", first: ["soothe3", "PuigTec EQP-1A", "UAD Neve 1073"], excludes: amps.concat(["Pro-Q 4", "Pro-C 2"]) },
        { question: "a vintage alternative to Pro-C 2", first: ["CLA-2A", "CLA-76", "PuigChild 670", "UAD Teletronix LA-2A", "SSL G-Master Buss Compressor"],
             excludes: ["Pro-C 2", "OTT"] },
        { question: "ValhallaVintageVerb alternatives", first: ["UADx Capitol Chambers", "UADx Pure Plate Reverb", "Pro-R 2", "ValhallaRoom"],
             excludes: ["ValhallaVintageVerb", "EchoBoy"] },
        { question: "alternatives to Pro-L 2", first: ["Ozone 12 Maximizer"], excludes: ["Pro-L 2"] },
        // Not installed there: compared by what the knowledge base says.
        { question: "similar to Pro-C 2", inventory: 'starter', first: ["TDR Kotelnikov"] },
    ]


export const inventories = { studio: [...apple, ...studio], starter: [...apple, ...free] } as unknown as Record<Inventory, [string, string[]][]>;
