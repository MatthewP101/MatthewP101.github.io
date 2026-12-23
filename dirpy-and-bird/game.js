/*
 * The page: windows, terminal, chat and sprites.
 * The commands live in shell.js and the story lives in levels.js.
 */
(function () {
    "use strict";

    const { HOME, HELP, Shell } = window.DirpyShell;
    const { INTRO, LEVELS, COMING_LATER, isFlag } = window.DirpyLevels;

    const SAVE_KEY = "dirpy-and-bird";
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const $ = (id) => document.getElementById(id);
    const desktop = $("desktop");
    const output = $("output");
    const input = $("prompt-input");
    const chatLog = $("chat-log");

    /* ---------- saving ---------- */

    // time is "day" or "night" once the player picks one with the button.
    // Until then every scene shows at its own time of day.
    const save = { level: 0, reached: 0, time: "" };

    try {
        const stored = JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
        const levelNumber = (value) => (Number.isInteger(value) && value >= 0 && value < LEVELS.length ? value : 0);
        save.reached = levelNumber(stored.reached);
        save.level = Math.min(levelNumber(stored.level), save.reached);
        save.time = ["day", "night"].includes(stored.time) ? stored.time : "";
    } catch {
        // Private browsing or a damaged save: just start fresh.
    }

    function storeSave() {
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(save));
        } catch {
            // The game still works without saving.
        }
    }

    /* ---------- small helpers ---------- */

    function element(tag, text, className) {
        const node = document.createElement(tag);
        // Always text, never HTML, so nothing typed into the terminal can run on the page.
        node.textContent = text || "";
        if (className) {
            node.className = className;
        }
        return node;
    }

    function pushButton(text, onClick, isMain) {
        const button = element("button", text, isMain ? "push main" : "push");
        button.type = "button";
        button.addEventListener("click", onClick);
        return button;
    }

    function portfolioLink() {
        const link = element("a", "Back to the portfolio");
        link.href = "../index.html";
        return link;
    }

    // Plays a one-off CSS animation, even if the same one just played.
    function playClass(node, name, time) {
        node.classList.remove(name);
        void node.offsetWidth;
        node.classList.add(name);
        setTimeout(() => node.classList.remove(name), time);
    }

    /* ---------- sprites ---------- */

    // Frame numbers match the .dpa files in art/source.
    const SHEETS = {
        dirpy: { w: 16, h: 24, idle: [0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 2], talk: [0, 3, 3, 0, 3], walk: [0, 4, 0, 5], peck: [6, 7, 7, 6, 7, 7, 6] },
        bird: { w: 8, h: 8, idle: [0, 0, 1, 1], talk: [0, 2, 2, 0, 2], walk: [3, 4] },
        cat: { w: 16, h: 14, idle: [0, 0, 0, 0, 1, 1, 1, 1], talk: [0, 2, 2, 0] },
        spirit: { w: 16, h: 16, idle: [0, 0, 1, 1, 2] },
        chest: { w: 16, h: 16, idle: [0], open: [0, 0, 0, 1] }
    };

    const sprites = [...document.querySelectorAll("[data-sprite]")].map((node) => {
        const name = node.dataset.sprite;
        node.style.setProperty("--w", SHEETS[name].w);
        node.style.setProperty("--h", SHEETS[name].h);
        node.style.setProperty("--sheet", `url("art/${name}.png")`);
        return { node, name, sheet: SHEETS[name], action: "idle", step: 0, until: 0 };
    });

    function animate(who, action, time) {
        sprites.filter((sprite) => sprite.name === who && sprite.sheet[action]).forEach((sprite) => {
            sprite.action = action;
            sprite.step = 0;
            sprite.until = performance.now() + time;
        });
    }

    function tickSprites() {
        const now = performance.now();
        sprites.forEach((sprite) => {
            if (sprite.action !== "idle" && now > sprite.until) {
                sprite.action = "idle";
                sprite.step = 0;
            }

            const frames = sprite.sheet[sprite.action];
            // The chest opens once and stays open; everything else loops.
            const step = sprite.action === "open" ? Math.min(sprite.step, frames.length - 1) : sprite.step % frames.length;
            sprite.node.style.setProperty("--frame", calm && sprite.action === "idle" ? 0 : frames[step]);
            sprite.step += 1;
        });
    }
    setInterval(tickSprites, 125);

    /* ---------- scenery ---------- */

    let sceneName = "";
    let sceneTimer = 0;

    // The castle gates and the fountain glade look best by moonlight.
    const NIGHT_SCENES = new Set(["gates", "well", "well-open"]);

    function isNight(name) {
        return save.time ? save.time === "night" : NIGHT_SCENES.has(name);
    }

    // The button shows the time of day of the scene on screen now.
    function updateNightButton() {
        const night = isNight(sceneName);
        const button = $("night-button");
        button.setAttribute("aria-pressed", String(night));
        button.firstElementChild.className = `pic ${night ? "pic-sun" : "pic-moon"}`;
    }

    function sceneImage(name) {
        return `url("art/scene-${name}${isNight(name) ? "-night" : ""}.png")`;
    }

    function showScene(name, instantly) {
        if (name === sceneName) {
            return;
        }
        sceneName = name;
        updateNightButton();

        const next = $("scene-next");
        clearTimeout(sceneTimer);
        next.classList.remove("wipe");

        if (instantly || calm) {
            $("scene").style.backgroundImage = sceneImage(name);
            return;
        }

        next.style.backgroundImage = sceneImage(name);
        void next.offsetWidth;
        next.classList.add("wipe");
        sceneTimer = setTimeout(() => {
            $("scene").style.backgroundImage = sceneImage(name);
            next.classList.remove("wipe");
        }, 560);
    }

    function setTime(time) {
        save.time = time;
        storeSave();

        const name = sceneName;
        sceneName = "";
        if (name) {
            showScene(name, true);
        }
        updateNightButton();
    }

    /* ---------- chat ---------- */

    const NAMES = { dirpy: "Dirpy", bird: "Bird", cat: "Whiskernel", spirit: "???" };
    let queue = [];
    let queueTimer = 0;

    function addMessage(who, text) {
        const line = element("p", "", who);
        if (NAMES[who]) {
            line.append(element("b", `${NAMES[who]}: `));
        }
        line.append(text);
        chatLog.append(line);
        chatLog.scrollTop = chatLog.scrollHeight;
        animate(who, "talk", Math.min(600 + text.length * 25, 2200));
    }

    // Messages and effects wait their turn, so it reads like people typing.
    function enqueue(step) {
        queue.push(step);
        if (!queueTimer) {
            queueTimer = setTimeout(playNext, 250);
        }
    }

    function playNext() {
        const step = queue.shift();
        if (!step) {
            queueTimer = 0;
            return;
        }

        let wait = 0;
        if (typeof step === "function") {
            step();
        } else if (step[0] === "do") {
            EFFECTS[step[1]]();
            wait = 900;
        } else {
            addMessage(step[0], step[1]);
            wait = Math.min(700 + step[1].length * 22, 2200);
        }
        queueTimer = setTimeout(playNext, wait);
    }

    function clearQueue() {
        clearTimeout(queueTimer);
        queueTimer = 0;
        queue = [];
    }

    /* ---------- effects ---------- */

    let chestTimer = 0;
    let spiritTimer = 0;
    let birdTimer = 0;

    const EFFECTS = {
        chest() {
            const chest = $("term-chest");
            chest.hidden = false;
            playClass(chest, "pops-in", 400);
            animate("chest", "open", 2600);
            clearTimeout(chestTimer);
            chestTimer = setTimeout(() => { chest.hidden = true; }, 2500);
        },
        cat() {
            $("desk-cat").hidden = false;
            playClass($("desk-cat"), "pops-in", 400);
        },
        spirit() {
            const spirit = $("term-spirit");
            spirit.hidden = false;
            clearTimeout(spiritTimer);
            spiritTimer = setTimeout(() => { spirit.hidden = true; }, 3500);
            if (!calm) {
                playClass($("terminal"), "glitch", 500);
            }
        },
        rumble() {
            playClass($("scene"), "shake", 300);
        },
        birdPeeks() {
            $("desk-bird").hidden = false;
            playClass($("desk-bird"), "pops-in", 400);
        },
        birdRuns() {
            const bird = $("desk-bird");
            animate("bird", "walk", 1600);
            bird.classList.add("runs-off");
            birdTimer = setTimeout(() => {
                bird.hidden = true;
                bird.classList.remove("runs-off");
            }, 1500);
        },
        // The last reveal is in the scenery, so get the terminal out of the way.
        lookUp() {
            $("terminal").hidden = true;
            updateScene();
        }
    };

    // What Dirpy does while each command runs.
    function actOut(event) {
        const dirpy = $("term-dirpy");
        if (event.failed) {
            playClass(dirpy, "shake", 300);
        } else if (["cat", "grep", "find", "ls"].includes(event.command)) {
            animate("dirpy", "peck", 800);
        } else if (["cd", "mv"].includes(event.command)) {
            animate("dirpy", "walk", 900);
        } else if (event.command === "cp") {
            playClass(dirpy, "copied", 900);
        }
    }

    /* ---------- the level being played ---------- */

    let level = null;
    let shell = null;
    let game = null;
    let typed = [];
    let typedAt = 0;

    // A line is plain text, one [text, style] pair, or a list of those pairs.
    function print(line) {
        const row = element("div", "", "line");
        let parts = line;
        if (typeof line === "string") {
            parts = [[line, ""]];
        } else if (typeof line[0] === "string") {
            parts = [line];
        }
        parts.forEach(([text, className]) => row.append(className ? element("span", text, className) : text));
        output.append(row);
    }

    function scrollDown() {
        $("screen-scroll").scrollTop = $("screen-scroll").scrollHeight;
    }

    function promptText() {
        const isLost = level.isLost && level.isLost(shell.cwd, game);
        const place = isLost ? "???" : shell.cwd.replace(HOME, "~");
        return `DirpyL${save.level + 1}@nest:${place}$`;
    }

    function updateScene(instantly) {
        showScene(level.scene ? level.scene(shell.cwd, game) : "gates", instantly);
    }

    // The row of tappable commands, shown on phones.
    function updateKeys() {
        const commands = Object.keys(HELP).filter((name) => shell.known.has(name) && !["clear", "history", "hint"].includes(name));
        const makeKey = (label, onPress) => {
            const key = element("button", label);
            key.type = "button";
            // Keeps the phone keyboard open if it already was.
            key.addEventListener("pointerdown", (event) => event.preventDefault());
            key.addEventListener("click", onPress);
            return key;
        };

        $("keys").replaceChildren(
            makeKey("Tab", completeInput),
            makeKey("↑", () => recall(-1)),
            ...commands.map((name) => makeKey(name, () => {
                input.value = ["help", "pwd"].includes(name) ? name : `${name} `;
                input.focus();
            }))
        );
    }

    function startLevel(number) {
        clearQueue();
        [chestTimer, spiritTimer, birdTimer].forEach(clearTimeout);

        save.level = number;
        save.reached = Math.max(save.reached, number);
        storeSave();

        level = LEVELS[number];
        shell = new Shell(level);
        typed = [];
        typedAt = 0;

        const seen = new Set();
        game = {
            shell,
            won: false,
            hintsAsked: new Map(),
            did: (key) => seen.has(key),
            once(key) {
                const isNew = !seen.has(key);
                seen.add(key);
                return isNew;
            },
            say: (who, text) => enqueue([who, text]),
            effect: (name) => EFFECTS[name](),
            learn(commands) {
                shell.learn(commands);
                updateKeys();
            }
        };

        desktop.dataset.theme = level.theme;
        $("task-title").textContent = `Dirpy and Bird: ${level.title}`;
        $("terminal-title").textContent = `Terminal: level ${number + 1}, ${level.title}`;

        // Bird is only around at the very start; after that Whiskernel keeps Dirpy company.
        $("desk-bird").classList.remove("runs-off");
        $("desk-bird").hidden = number !== 0;
        $("desk-cat").hidden = number === 0;
        $("term-chest").hidden = true;
        $("term-spirit").hidden = true;

        output.replaceChildren();
        chatLog.replaceChildren();
        print([`EMU-OS 1.0   Level ${number + 1}: ${level.title}`, "good"]);
        print(`Goal: ${level.goal}`);
        print(["Type help for your commands, or hint if you get stuck.", "dim"]);
        print("");
        $("prompt").textContent = promptText();
        input.value = "";

        $("info").hidden = true;
        showWindow("chat");
        showWindow("terminal");
        updateScene(true);
        updateKeys();
        level.start.forEach(enqueue);
    }

    /* ---------- running commands ---------- */

    function giveHint() {
        if (game.won) {
            print(["You've already found this flag!", "tip"]);
            return;
        }

        const step = level.hints.find((hint) => !hint.done(game));
        const askedBefore = game.hintsAsked.has(step);
        game.hintsAsked.set(step, true);
        print([`Hint: ${askedBefore ? step.exact : step.nudge}`, "tip"]);
        if (!askedBefore) {
            print(["Still stuck? Ask again for the exact command.", "dim"]);
        }
    }

    function tryFlag(answer) {
        if (game.won) {
            print(["You've already found this flag!", "tip"]);
        } else if (!answer.trim()) {
            print(["flag: what's the answer? Try: flag <answer>", "bad"]);
        } else if (isFlag(level, answer)) {
            winLevel();
        } else {
            print([`"${answer}" isn't the flag. Keep looking!`, "bad"]);
            playClass($("term-dirpy"), "shake", 300);
        }
    }

    function winLevel() {
        game.won = true;
        print([`FLAG FOUND: FLAG{${level.flag}}`, "good"]);
        animate("dirpy", "walk", 1500);

        save.reached = Math.max(save.reached, Math.min(save.level + 1, LEVELS.length - 1));
        storeSave();

        clearQueue();
        level.win.forEach(enqueue);
        enqueue(showComplete);
    }

    function runLine(line) {
        print([[`${promptText()} `, "who"], [line, "typed"]]);

        if (line.trim()) {
            typed.push(line);
            typedAt = typed.length;
            respond(line, shell.run(line));
        }

        $("prompt").textContent = promptText();
        scrollDown();
    }

    function respond(line, event) {
        if (event.command === "flag" && !event.failed) {
            tryFlag(event.args.join(" "));
            return;
        }
        if (event.failed && !game.won && isFlag(level, line)) {
            // They typed the answer on its own, which is close enough.
            tryFlag(line);
            return;
        }

        event.lines.forEach(print);
        actOut(event);

        if (event.command === "hint" && !event.failed) {
            giveHint();
        } else if (event.command === "clear" && !event.failed) {
            output.replaceChildren();
        }
        if (!game.won) {
            level.react(event, game);
        }
        updateScene();
    }

    function recall(direction) {
        if (typed.length === 0) {
            return;
        }
        typedAt = Math.min(Math.max(typedAt + direction, 0), typed.length);
        input.value = typed[typedAt] || "";
        input.setSelectionRange(input.value.length, input.value.length);
    }

    function completeInput() {
        const matches = shell.complete(input.value.trimStart());
        if (matches.length === 0) {
            return;
        }

        // Fill in as much as every match agrees on.
        let shared = matches[0];
        while (!matches.every((match) => match.startsWith(shared))) {
            shared = shared.slice(0, -1);
        }

        const start = input.value.search(/\S*$/);
        const current = input.value.slice(start);
        if (shared.length >= current.length) {
            const ending = matches.length === 1 && !shared.endsWith("/") ? " " : "";
            input.value = input.value.slice(0, start) + shared + ending;
        }
        if (matches.length > 1 && shared.length <= current.length) {
            print([matches.join("   "), "dim"]);
            scrollDown();
        }
    }

    $("prompt-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const line = input.value;
        input.value = "";
        runLine(line);
    });

    input.addEventListener("keydown", (event) => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            recall(event.key === "ArrowUp" ? -1 : 1);
        } else if (event.key === "Tab" && !event.shiftKey && input.value.trim()) {
            // With nothing typed, Tab still moves around the page as normal.
            event.preventDefault();
            completeInput();
        } else if (event.key.toLowerCase() === "l" && event.ctrlKey) {
            event.preventDefault();
            output.replaceChildren();
        }
    });

    $("screen").addEventListener("click", () => {
        if (!String(window.getSelection())) {
            input.focus();
        }
    });

    // Not on touch screens, where focusing would throw the keyboard up over the story.
    function focusInput() {
        if (window.matchMedia("(pointer: fine)").matches) {
            input.focus();
        }
    }

    /* ---------- windows ---------- */

    let topLayer = 10;

    function raise(node) {
        topLayer += 1;
        node.style.zIndex = Math.min(topLayer, 890);
    }

    function showWindow(id) {
        $(id).hidden = false;
        raise($(id));
        if (id === "terminal") {
            scrollDown();
            focusInput();
        }
    }

    // One window is reused for the goal, the command list, the bin and the level results.
    function openInfo(title, content, isLow) {
        $("info").classList.toggle("low", Boolean(isLow));
        $("info").style.top = "";
        $("info-title").textContent = title;
        $("info-body").replaceChildren(...content);
        showWindow("info");
        $("info-body").scrollTop = 0;
        ($("info-body").querySelector(".main") || $("info-body")).focus();
    }

    const INFO = {
        goal() {
            openInfo("Goal", [
                element("h3", `Level ${save.level + 1}: ${level.title}`),
                element("p", level.goal),
                element("p", "Found it? Type flag and then your answer in the terminal.")
            ]);
        },
        commands() {
            const list = element("dl");
            Object.keys(HELP).filter((name) => shell.known.has(name)).forEach((name) => {
                const item = element("div");
                item.append(element("dt", HELP[name][0]), element("dd", HELP[name][1]));
                list.append(item);
            });
            openInfo("Commands", [list]);
        },
        bin() {
            openInfo("Bin", [
                element("h3", "1 item"),
                element("p", "half_a_beetle.txt (deleted by Bird, \"for later\")")
            ]);
        }
    };

    function showComplete() {
        const isLast = save.level === LEVELS.length - 1;
        const content = [
            element("h3", `FLAG{${level.flag}}`),
            element("p", `What you practised: ${level.practised}`)
        ];
        const buttons = element("div", "", "info-buttons");

        if (isLast) {
            content.push(element("p", `That's every level so far. ${COMING_LATER} are still being designed.`));
            buttons.append(pushButton("Play again", () => startLevel(0), true), portfolioLink());
        } else {
            buttons.append(pushButton("Next level", () => startLevel(save.level + 1), true));
        }
        openInfo(isLast ? "To be continued" : "Level complete", [...content, buttons], isLast);
    }

    document.querySelectorAll("[data-open]").forEach((button) => {
        button.addEventListener("click", () => {
            const id = button.dataset.open;
            if (INFO[id]) {
                INFO[id]();
            } else {
                showWindow(id);
            }
        });
    });

    document.querySelectorAll("[data-run]").forEach((button) => {
        button.addEventListener("click", () => {
            if (button.dataset.run === "restart") {
                startLevel(save.level);
            } else {
                showWindow("terminal");
                runLine(button.dataset.run);
            }
        });
    });

    document.querySelectorAll(".window").forEach((node) => {
        const bar = node.querySelector(".title-bar");
        let grab = null;

        node.addEventListener("pointerdown", () => raise(node));

        node.querySelectorAll("[data-action]").forEach((button) => {
            button.addEventListener("click", () => {
                if (button.dataset.action === "maximise") {
                    node.classList.toggle("maximised");
                    scrollDown();
                    return;
                }
                node.hidden = true;
                if (node.id === "info") {
                    focusInput();
                }
            });
        });

        bar.addEventListener("pointerdown", (event) => {
            if (event.target.closest("button") || node.classList.contains("maximised")) {
                return;
            }
            grab = { x: event.clientX - node.offsetLeft, y: event.clientY - node.offsetTop };
            bar.setPointerCapture(event.pointerId);
        });

        bar.addEventListener("pointermove", (event) => {
            if (!grab) {
                return;
            }
            // Keep enough of the title bar on screen to grab it again.
            const left = Math.min(Math.max(event.clientX - grab.x, 160 - node.offsetWidth), desktop.clientWidth - 80);
            const top = Math.min(Math.max(event.clientY - grab.y, 0), desktop.clientHeight - 90);
            node.style.left = `${left}px`;
            node.style.top = `${top}px`;
            node.style.right = "auto";
        });

        ["pointerup", "pointercancel"].forEach((name) => bar.addEventListener(name, () => { grab = null; }));
    });

    // Back to the stylesheet's layout when the browser is resized, so no window gets lost.
    let lastWidth = window.innerWidth;
    window.addEventListener("resize", () => {
        if (window.innerWidth !== lastWidth) {
            lastWidth = window.innerWidth;
            document.querySelectorAll(".window").forEach((node) => {
                node.style.left = "";
                node.style.top = "";
                node.style.right = "";
            });
        }
    });

    /* ---------- taskbar ---------- */

    const startButton = $("start-button");
    const startMenu = $("start-menu");

    function closeMenu() {
        startMenu.hidden = true;
        startButton.setAttribute("aria-expanded", "false");
    }

    function menuItem(text, onClick) {
        const button = element("button", text);
        button.type = "button";
        button.addEventListener("click", () => {
            closeMenu();
            onClick();
        });
        return button;
    }

    function openMenu() {
        const levels = LEVELS.map((entry, i) => {
            const isLocked = i > save.reached;
            const item = menuItem(`Level ${i + 1}: ${isLocked ? "locked" : entry.title}`, () => startLevel(i));
            item.disabled = isLocked;
            return item;
        });

        startMenu.replaceChildren(
            ...levels,
            element("p", `${COMING_LATER}: coming later`),
            element("hr"),
            menuItem("Open terminal", () => showWindow("terminal")),
            menuItem("Open chat", () => showWindow("chat")),
            menuItem("Restart level", () => startLevel(save.level)),
            portfolioLink()
        );
        startMenu.hidden = false;
        startButton.setAttribute("aria-expanded", "true");
        startMenu.querySelector("button").focus();
    }

    startButton.addEventListener("click", () => {
        if (startMenu.hidden) {
            openMenu();
        } else {
            closeMenu();
        }
    });

    document.addEventListener("pointerdown", (event) => {
        if (!startMenu.contains(event.target) && !startButton.contains(event.target)) {
            closeMenu();
        }
    });

    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") {
            return;
        }
        if (!startMenu.hidden) {
            closeMenu();
            startButton.focus();
        } else if (!$("info").hidden) {
            $("info").hidden = true;
            focusInput();
        }
    });

    $("night-button").addEventListener("click", () => setTime(isNight(sceneName) ? "day" : "night"));

    $("task-title").addEventListener("click", () => {
        showWindow("chat");
        showWindow("terminal");
        // If the results were closed too early, this is the way back to them.
        if (game.won && !queueTimer) {
            showComplete();
        }
    });

    function tickClock() {
        $("clock-time").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    tickClock();
    setInterval(tickClock, 10000);

    // Phones: fit the game into whatever the on-screen keyboard leaves.
    if (window.visualViewport) {
        const fitScreen = () => {
            const height = window.visualViewport.height;
            desktop.style.setProperty("--screen-height", `${height}px`);
            desktop.classList.toggle("keyboard-open", document.activeElement === input && height < 480);
            scrollDown();
        };
        window.visualViewport.addEventListener("resize", fitScreen);
        input.addEventListener("focus", fitScreen);
        input.addEventListener("blur", fitScreen);
    }

    /* ---------- title screen ---------- */

    function setGameReachable(isReachable) {
        // While the title screen covers the desktop, keep Tab and screen readers on the title screen.
        [...desktop.children].forEach((node) => {
            if (node !== $("intro")) {
                node.inert = !isReachable;
            }
        });
    }

    function enterRelic(number) {
        $("intro").classList.add("absorb");
        $("intro-buttons").replaceChildren();
        setTimeout(() => {
            $("intro").hidden = true;
            setGameReachable(true);
            startLevel(number);
        }, calm ? 0 : 1250);
    }

    function tellStory(page) {
        $("intro-text").textContent = INTRO[page];
        animate(page % 2 ? "bird" : "dirpy", "talk", 900);

        const isLast = page === INTRO.length - 1;
        const next = pushButton(isLast ? "Wake up" : "Next", () => (isLast ? enterRelic(0) : tellStory(page + 1)), true);
        $("intro-buttons").replaceChildren(next);
        if (!isLast) {
            $("intro-buttons").append(pushButton("Skip", () => enterRelic(0)));
        }
        next.focus();
    }

    function showTitle() {
        const isReturning = save.reached > 0;
        if (isReturning) {
            $("intro-buttons").append(pushButton(`Continue level ${save.level + 1}`, () => enterRelic(save.level), true));
        }
        $("intro-buttons").append(
            pushButton(isReturning ? "Start from level 1" : "Start", () => tellStory(0), !isReturning),
            portfolioLink()
        );
    }

    updateNightButton();
    setGameReachable(false);
    showTitle();

    // Load the scenery early so changing folder never shows a blank background.
    ["gates", "village", "graveyard", "well", "well-open", "cabin", "cabin-bird"].forEach((name) => {
        new Image().src = `art/scene-${name}${isNight(name) ? "-night" : ""}.png`;
    });
})();
