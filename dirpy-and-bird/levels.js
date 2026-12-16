/*
 * The story. Each level is data plus a few small rules, so adding level 4 means
 * adding one more entry to the LEVELS list at the bottom.
 *
 *   files, cwd, known   the starting files, folder and commands
 *   history             commands already typed on this relic (clues, mostly)
 *   hints               steps in order: the first one not done yet is the hint given
 *   start, win          dialogue, as [who, text]. ["do", name] plays an effect instead
 *   react               called after every command, for the scripted moments
 *   guard, arrive       story rules the shell checks (see shell.js)
 */
(function (root) {
    "use strict";

    const isNode = typeof module !== "undefined" && module.exports;
    const { HOME, isInside, plainText } = isNode ? require("./shell.js") : root.DirpyShell;

    const WOODS = `${HOME}/.woods`;
    const THORNS = `${WOODS}/thorn_bush`;
    const FOG = `${WOODS}/mossy_log/fog`;
    const OAK = `${WOODS}/.deep/hollow_oak`;
    const ROOTS = `${OAK}/roots`;
    const BURROW = `${ROOTS}/burrow`;

    const INTRO = [
        "Dirpy and Bird found something in the long grass. It was old. It was humming.",
        "Ancient Emu Tech, built by emus nobody remembers.",
        "Bird pecked it. Obviously.",
        "The relic pecked back, and swallowed them both."
    ];

    // Folders every level has, so the relic feels like a real computer.
    const SYSTEM = {
        usr: {
            "relic.txt": "ANCIENT EMU TECH, MODEL 1\nPower source: unknown\nSpirits inside: some\nWarranty: expired 2,000 years ago"
        },
        tmp: {}
    };

    function outputHas(event, text) {
        return event.lines.some((line) => plainText(line).includes(text));
    }

    /* ---------- level 1 ---------- */

    const catInABox = {
        title: "Cat in a Box",
        theme: "meadow",
        goal: "Find out what's in the box. Its name is the flag.",
        practised: "Listing a folder and reading a file. It's the first thing anyone does on an unfamiliar machine.",
        flag: "whiskernel",
        cwd: HOME,
        known: ["ls", "cat"],
        history: ["ls", "peck chest.txt", "peck peck peck"],
        files: {
            ...SYSTEM,
            home: {
                dirpy: {
                    "chest.txt": [
                        "The lid creaks open...",
                        "",
                        "   /\\_/\\",
                        "  ( o.o )   mrrrow?",
                        "   > ^ <",
                        "",
                        "A cat! Its collar says: WHISKERNEL"
                    ].join("\n")
                }
            }
        },
        start: [
            ["dirpy", "Hey!! Bird? Where are we?"],
            ["bird", "Yup yup! Inside the relic! It's a playground!"],
            ["bird", "I once found a cat... in a box!"],
            ["dirpy", "What box? Let me ls and see what's here."]
        ],
        hints: [
            { done: (game) => game.did("ls"), nudge: "Start by looking around. ls lists what's here.", exact: "Type: ls" },
            { done: (game) => game.did("cat"), nudge: "A cat... in a box. There's a box here, and a command called cat.", exact: "Type: cat chest.txt" },
            { done: () => false, nudge: "The cat's name is the flag. It's on the collar.", exact: "Type: flag whiskernel" }
        ],
        react(event, game) {
            if (event.command === "ls" && !event.failed && game.once("ls")) {
                game.say("dirpy", "A chest.txt! What did Bird say? A \"cat... in a box\"?");
            }
            if (event.read.includes(`${HOME}/chest.txt`) && game.once("cat")) {
                game.effect("chest");
                game.effect("cat");
                game.say("cat", "Mrrrow.");
                game.say("dirpy", "It has a name! That's our flag. I hand it in with: flag <name>");
            }
        },
        win: [
            ["cat", "Purrrr."],
            ["bird", "Yup yup! Told you! Ooh, what's THAT?"],
            ["do", "birdRuns"],
            ["system", "Bird ran off into the woods."],
            ["dirpy", "Bird! Wait!!"]
        ]
    };

    /* ---------- level 2 ---------- */

    const intoTheWoods = {
        title: "Into the Woods",
        theme: "woods",
        goal: "Follow Bird into the woods. The flag is the name of the place where you find them.",
        practised: "Moving around a file system, spotting hidden folders, and always knowing where you are.",
        flag: "hollow_oak",
        cwd: HOME,
        known: ["ls", "cat"],
        history: ["cat chest.txt", "cd .woods", "cd mossy_log", "yup yup"],
        files: {
            ...SYSTEM,
            home: {
                dirpy: {
                    "chest.txt": [
                        "Two glowing feathers float out of the chest.",
                        "",
                        "  pwd   tells you where you are standing",
                        "  cd    walks you into a folder. cd .. walks you back",
                        "",
                        "You learned pwd and cd!"
                    ].join("\n"),
                    "meow.txt": [
                        "Meow. Lost? Check pwd. It always knows where you are.",
                        "Meow. The small loud one went into the woods.",
                        "Meow. ls can't see the woods, because names that start with a dot are hidden.",
                        "Meow. cd .woods"
                    ].join("\n"),
                    ".woods": {
                        "tracks.txt": "Tiny footprints, three toes each.\nThey stop at the thorn bush, turn around, and go over the mossy log.",
                        "thorn_bush": {
                            "spirit.txt": "BOO.\nThis is MY bush. The small loud one is not here.\nLeave, the way you came: cd .."
                        },
                        "mossy_log": {
                            "feather.txt": "A little orange feather. Still warm!\nThe fog ahead is thick. Everyone who walks in comes out somewhere else.",
                            "fog": {}
                        },
                        ".deep": {
                            "hollow_oak": {
                                "sign.txt": "BIRD WAS HERE (yup yup)\nLost? This place has a name, and the name is your flag.\nAsk the relic where you are."
                            }
                        }
                    }
                }
            }
        },
        start: [
            ["dirpy", "Bird went that way, but I can only look and read. I need to be able to walk."],
            ["cat", "Meow. (Whiskernel nudges a chest towards you, and a note.)"]
        ],
        hints: [
            { done: (game) => game.did("chest"), nudge: "There's another chest. Chests hold new commands.", exact: "Type: cat chest.txt" },
            { done: (game) => game.did("meow") || game.did("woods"), nudge: "Whiskernel left a note. Cats know things.", exact: "Type: cat meow.txt" },
            { done: (game) => game.did("woods"), nudge: "The woods are hidden, so their name starts with a dot. cd walks you in.", exact: "Type: cd .woods" },
            { done: (game) => game.did("log") || game.did("oak"), nudge: "Read the tracks. Which way did Bird go?", exact: "Type: cd ~/.woods/mossy_log" },
            { done: (game) => game.did("oak"), nudge: "Bird went into the fog. Follow them.", exact: "Type: cd ~/.woods/mossy_log/fog" },
            { done: (game) => game.did("pwd"), nudge: "You're lost. What did the cat say always knows where you are?", exact: "Type: pwd" },
            { done: () => false, nudge: "The flag is the name of the place: the last part of what pwd printed.", exact: "Type: flag hollow_oak" }
        ],
        scene(cwd) {
            if (isInside(cwd, THORNS)) {
                return "thorns";
            }
            if (isInside(cwd, `${WOODS}/.deep`)) {
                return "oak";
            }
            return isInside(cwd, WOODS) ? "woods" : "home";
        },
        // Out of the fog you don't know where you are until pwd tells you.
        isLost: (cwd, game) => cwd === OAK && !game.did("pwd"),
        arrive: (path) => (path === FOG ? OAK : path),
        react(event, game) {
            if (event.read.includes(`${HOME}/chest.txt`) && game.once("chest")) {
                game.learn(["pwd", "cd"]);
                game.effect("chest");
                game.say("dirpy", "I can walk! Now, which way did Bird go?");
            }
            if (event.read.includes(`${HOME}/meow.txt`) && game.once("meow")) {
                game.say("dirpy", "Hidden woods, with a dot in front. Sneaky.");
            }
            if (event.to === event.from) {
                if (event.command === "pwd" && event.to === OAK && game.once("pwd")) {
                    game.say("dirpy", "hollow_oak! So that's where we are. That's the flag!");
                }
                return;
            }
            if (event.to === WOODS && game.once("woods")) {
                game.say("dirpy", "It's dark in here. Look, tracks!");
            }
            if (event.to === THORNS) {
                game.effect("spirit");
                if (game.once("thorns")) {
                    game.say("spirit", "WHO PECKS AT MY BUSH?");
                    game.say("dirpy", "A spirit! Back out, back out! cd ..");
                }
            }
            if (event.to === `${WOODS}/mossy_log` && game.once("log")) {
                game.say("bird", "(far away) Yup yup!");
            }
            if (event.to === OAK && game.once("oak")) {
                game.say("dirpy", "Whoa, the fog spun me around. Where am I?");
            }
        },
        win: [
            ["do", "birdPeeks"],
            ["bird", "You found me! Yup yup! Race you!"],
            ["do", "birdRuns"],
            ["system", "Bird ran deeper into the woods."],
            ["dirpy", "Not again!"]
        ]
    };

    /* ---------- level 3 ---------- */

    // Bird writes a lot. The same lines come out every time, with the useful one near the middle.
    function birdsNote() {
        const starts = ["today i saw", "yup yup,", "dear dirpy,", "i pecked", "i counted", "once i ate", "do you like", "i ran past", "i named", "very important:"];
        const things = ["a beetle", "nine beetles", "a shiny rock", "some moss", "a second, better rock", "my own foot", "a tall tree", "a leaf shaped like dirpy", "the moon", "a worm (friend)", "a mushroom that looked at me", "fog"];
        const ends = ["it was ok", "ten out of ten", "i will not explain", "more on this later", "do not tell the cat", "then i had a nap", "yup", "what a day"];

        const lines = ["BIRDS NOTE. PRIVATE. (dirpy can read it)", ""];
        for (let i = 0; i < 210; i += 1) {
            lines.push(`${starts[(i * 7) % 10]} ${things[(i * 5 + Math.floor(i / 12)) % 12]}. ${ends[(i * 3 + Math.floor(i / 8)) % 8]}.`);
        }
        lines.splice(137, 0, "HELP help! i went up to see the moon and now i am stuck in a tree! FLAG{stuck_in_a_tree}");
        return lines.join("\n");
    }

    const BOULDER = "A boulder. Round, heavy, and very much in the way.";

    function boulderInTheWay(shell) {
        const roots = shell.fs.get(ROOTS);
        return [...roots.children.values()].some((node) => node.text === BOULDER);
    }

    const aLostNote = {
        title: "A Lost Note",
        theme: "ember",
        goal: "Bird left a note somewhere around the oak. Find it, get it out, and work out what happened.",
        practised: "Searching for a file, moving and copying it, then filtering a long file for the one line that matters. Reading logs works the same way.",
        flag: "stuck_in_a_tree",
        cwd: OAK,
        known: ["ls", "cat", "pwd", "cd"],
        history: ["write note.txt", "cp note.txt roots/burrow", "mv boulder roots", "look at moon"],
        files: {
            ...SYSTEM,
            home: {
                dirpy: {
                    ".woods": {
                        ".deep": {
                            "hollow_oak": {
                                "chest.txt": [
                                    "Four glowing feathers float out of the chest.",
                                    "",
                                    "  find   searches every folder:   find . -name \"*.txt\"",
                                    "  mv     moves something:         mv roots/thing .",
                                    "  cp     copies something:        cp roots/thing .",
                                    "  grep   searches inside a file:  grep word file.txt",
                                    "",
                                    "(The lonely dot means \"right here\".)",
                                    "",
                                    "You learned find, mv, cp and grep!"
                                ].join("\n"),
                                "mushrooms": {
                                    "red.txt": "A red mushroom. It's looking at you.",
                                    "blue.txt": "A blue mushroom. It's looking at the red one."
                                },
                                "puddle": {
                                    "reflection.txt": "A handsome emu with green eyes."
                                },
                                "roots": {
                                    "boulder": BOULDER,
                                    "burrow": { "note.txt": birdsNote() }
                                }
                            }
                        }
                    }
                }
            }
        },
        start: [
            ["dirpy", "Bird? Biiiird? It's gone quiet."],
            ["dirpy", "Bird always leaves me a note. It must be around here somewhere."],
            ["spirit", "Looking for something? There's a chest. Not that I care."]
        ],
        hints: [
            { done: (game) => game.did("chest"), nudge: "Open the chest first. You'll need what's inside.", exact: "Type: cat chest.txt" },
            { done: (game) => game.did("found") || game.did("moved"), nudge: "Don't check every folder yourself. find can look for a name like note.txt.", exact: "Type: find . -name \"note*\"" },
            { done: (game) => !boulderInTheWay(game.shell), nudge: "A boulder is covering the burrow. Move it out of roots.", exact: "Type: mv ~/.woods/.deep/hollow_oak/roots/boulder ~" },
            { done: (game) => game.did("copied"), nudge: "You're too big for the burrow, but a copy of the note can come to you.", exact: "Type: cp ~/.woods/.deep/hollow_oak/roots/burrow/note.txt ." },
            { done: (game) => game.did("help"), nudge: "Bird writes pages of nonsense. What word would Bird use in trouble? grep for it.", exact: "Type: grep help note.txt" },
            { done: () => false, nudge: "The flag is in that line, between the curly brackets.", exact: "Type: flag stuck_in_a_tree" }
        ],
        scene(cwd, game) {
            if (game.won) {
                return "treetop";
            }
            return boulderInTheWay(game.shell) ? "oak" : "burrow";
        },
        guard(command, action, path, shell) {
            const node = shell.fs.get(path);

            if (action === "move" && node.type === "dir") {
                return "that's part of the woods, it won't budge";
            }
            if (action === "copy" && path !== BURROW && isInside(BURROW, path)) {
                return "that's far too much forest to copy";
            }
            if (!isInside(path, BURROW)) {
                return null;
            }
            if (boulderInTheWay(shell)) {
                return "a boulder is covering the burrow";
            }
            // From here on the hole is open, but Dirpy is an emu.
            if (action === "enter") {
                return "Dirpy is too big to fit in the burrow";
            }
            if (action === "read" || (action === "list" && command === "grep")) {
                return "too dark to read down there. Copy it out first";
            }
            if (action === "move") {
                return "it's pinned under a root and won't move. A copy might do";
            }
            if (action === "write") {
                return "the burrow is full of note";
            }
            return null;
        },
        react(event, game) {
            if (event.read.includes(`${OAK}/chest.txt`) && game.once("chest")) {
                game.learn(["find", "mv", "cp", "grep"]);
                game.effect("chest");
                game.say("dirpy", "Four new tricks! Bird calls everything note.txt, so let's find that.");
            }
            if (event.command === "find" && outputHas(event, "burrow/note.txt") && game.once("found")) {
                game.say("dirpy", "Found it! It's down a tiny burrow in the roots.");
            }
            if (event.failed && outputHas(event, "boulder is covering") && game.once("blocked")) {
                game.say("dirpy", "Someone rolled a boulder over it. I'll have to mv it out of there.");
            }
            if (event.failed && outputHas(event, "too big to fit") && game.once("tooBig")) {
                game.say("dirpy", "I can't fit! But I could cp the note out to me.");
            }
            if (!boulderInTheWay(game.shell) && game.once("moved")) {
                game.effect("rumble");
                game.say("dirpy", "Hnnnng! The boulder's out of the way.");
            }
            if (event.command === "cp" && !event.failed && event.args.some((arg) => arg.includes("burrow")) && game.once("copied")) {
                game.say("dirpy", "Got a copy! Let's see what Bird wrote.");
            }
            if (event.command === "cat" && outputHas(event, "BIRDS NOTE") && game.once("long")) {
                game.say("dirpy", "It's 213 lines, and most of them are about beetles. I'd better grep it. What would Bird say in trouble?");
            }
            if (outputHas(event, "stuck in a tree") && game.once("help")) {
                game.say("dirpy", "Oh no. Bird is stuck in a tree! And there's the flag.");
            }
        },
        win: [
            ["do", "lookUp"],
            ["bird", "(from very high up) Yup... yup?"],
            ["dirpy", "Hold on, Bird! I'm coming!"],
            ["cat", "Meow. (I get stuck up there all the time.)"],
            ["system", "To be continued in level 4..."]
        ]
    };

    const LEVELS = [catInABox, intoTheWoods, aLostNote];
    const COMING_LATER = "Levels 4 and 5";

    // Accepts the answer however it's typed: whiskernel, Whiskernel or FLAG{whiskernel}.
    function isFlag(level, answer) {
        const tidy = answer.trim().toLowerCase().replace(/^flag\{(.*)\}$/, "$1").trim().replace(/[\s-]+/g, "_");
        return tidy === level.flag;
    }

    const api = { INTRO, LEVELS, COMING_LATER, isFlag };

    if (isNode) {
        module.exports = api;
    } else {
        root.DirpyLevels = api;
    }
})(typeof window === "undefined" ? globalThis : window);
