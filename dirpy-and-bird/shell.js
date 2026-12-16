/*
 * The pretend computer: a file system, a command parser and the commands.
 *
 * Nothing here touches the page or a real machine. A command goes in as text and
 * comes back as lines of output plus an event, which the levels react to.
 */
(function (root) {
    "use strict";

    const HOME = "/home/dirpy";
    const LONG_FILE_LINES = 40;
    const PREVIEW_LINES = 12;

    /* ---------- file system ---------- */

    // Levels describe files as plain objects: text is a file, a nested object is a folder.
    function buildNode(source) {
        if (typeof source === "string") {
            return { type: "file", text: source };
        }

        const children = new Map();
        Object.entries(source).forEach(([name, value]) => children.set(name, buildNode(value)));
        return { type: "dir", children };
    }

    function copyNode(node) {
        if (node.type === "file") {
            return { type: "file", text: node.text };
        }

        const children = new Map();
        node.children.forEach((child, name) => children.set(name, copyNode(child)));
        return { type: "dir", children };
    }

    // Turns any path into a full one, working out "~", "." and ".." on the way.
    function resolvePath(path, cwd) {
        let full = path;

        if (path === "~" || path.startsWith("~/")) {
            full = HOME + path.slice(1);
        } else if (!path.startsWith("/")) {
            full = `${cwd}/${path}`;
        }

        const parts = [];
        full.split("/").forEach((part) => {
            if (part === "..") {
                parts.pop();
            } else if (part && part !== ".") {
                parts.push(part);
            }
        });
        return `/${parts.join("/")}`;
    }

    function parentOf(path) {
        return path.slice(0, path.lastIndexOf("/")) || "/";
    }

    function nameOf(path) {
        return path.slice(path.lastIndexOf("/") + 1);
    }

    function isInside(path, folder) {
        return path === folder || path.startsWith(folder === "/" ? "/" : `${folder}/`);
    }

    class FileSystem {
        constructor(source) {
            this.root = buildNode(source);
        }

        get(path) {
            let node = this.root;

            for (const part of path.split("/").filter(Boolean)) {
                if (node.type !== "dir" || !node.children.has(part)) {
                    return null;
                }
                node = node.children.get(part);
            }
            return node;
        }

        put(path, node) {
            this.get(parentOf(path)).children.set(nameOf(path), node);
        }

        remove(path) {
            this.get(parentOf(path)).children.delete(nameOf(path));
        }
    }

    /* ---------- parser ---------- */

    // Splits a line into words, keeping "quoted text" together, and into stages at each pipe.
    function parse(line) {
        const stages = [[]];
        let word = null;
        let quote = null;

        const endWord = () => {
            if (word) {
                stages[stages.length - 1].push(word);
            }
            word = null;
        };

        for (const letter of line) {
            if (quote) {
                if (letter === quote) {
                    quote = null;
                } else {
                    word.text += letter;
                }
            } else if (letter === "\"" || letter === "'") {
                quote = letter;
                word = word || { text: "", quoted: false };
                word.quoted = true;
            } else if (/\s/.test(letter)) {
                endWord();
            } else if (letter === "|") {
                endWord();
                stages.push([]);
            } else if (/[<>;&`$]/.test(letter)) {
                return { error: `dsh: '${letter}' is too modern for this relic. One command at a time.` };
            } else {
                word = word || { text: "", quoted: false };
                word.text += letter;
            }
        }

        if (quote) {
            return { error: `dsh: missing closing ${quote}` };
        }
        endWord();

        if (stages.length > 1 && stages.some((stage) => stage.length === 0)) {
            return { error: "dsh: syntax error near '|'" };
        }
        return { stages };
    }

    function wildcardToRegex(pattern, flags) {
        const safe = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`^${safe.replace(/\*/g, ".*").replace(/\?/g, ".")}$`, flags);
    }

    /* ---------- shell ---------- */

    class CommandError extends Error {}

    // Short explanations, shown by "help" and the Commands folder.
    const HELP = {
        ls: ["ls", "list what's here (ls -a shows hidden things too)"],
        cat: ["cat <file>", "read a file"],
        pwd: ["pwd", "print where you are"],
        cd: ["cd <folder>", "go into a folder (cd .. goes back)"],
        cp: ["cp <file> <to>", "copy a file"],
        mv: ["mv <thing> <to>", "move or rename something"],
        find: ["find . -name \"*.txt\"", "search every folder for a name"],
        grep: ["grep <word> <file>", "show only the lines with that word"],
        flag: ["flag <answer>", "hand in the flag you found"],
        hint: ["hint", "ask for a nudge"],
        history: ["history", "commands typed on this relic"],
        clear: ["clear", "wipe the screen"],
        help: ["help", "this list"]
    };

    const ALWAYS_KNOWN = ["flag", "hint", "history", "clear", "help"];

    // Real commands that are switched off on purpose.
    const REFUSED = {
        sudo: "Dirpy is not in the sudoers file. Bird has been told.",
        rm: "rm: refused. These relics are ancient, be nice.",
        exit: "There's no exit. The relic absorbed you, remember?",
        whoami: "dirpy (large emu, green eyes)",
        chmod: "chmod: this relic's locks are still asleep.",
        ssh: "ssh: no route out of retrospace.",
        vim: "vim: we'd never get back out.",
        nano: "nano: Dirpy has no thumbs.",
        man: "man: there are only emus here. Try help."
    };

    class Shell {
        /*
         * files:   the starting files
         * cwd:     the starting folder
         * known:   commands that work from the start
         * history: commands already typed on this relic (they can hold clues)
         * guard:   (command, action, path, shell) => message, to block something in the story
         * arrive:  (path) => path, so a level can send you somewhere unexpected
         */
        constructor({ files, cwd, known, history, guard, arrive }) {
            this.fs = new FileSystem(files);
            this.cwd = cwd;
            this.previous = cwd;
            this.known = new Set([...ALWAYS_KNOWN, ...known]);
            this.history = [...history];
            this.guard = guard || (() => null);
            this.arrive = arrive || ((path) => path);
            this.filesRead = [];
        }

        learn(commands) {
            commands.forEach((command) => this.known.add(command));
        }

        // Runs one line. Returns { lines, failed, command, args, read, from, to }.
        run(line) {
            this.filesRead = [];
            const event = { line, lines: [], failed: false, command: "", args: [], read: this.filesRead, from: this.cwd, to: this.cwd };
            this.history.push(line);

            const parsed = parse(line);
            if (parsed.error) {
                return { ...event, lines: [[parsed.error, "bad"]], failed: true };
            }

            let input = null;
            for (const stage of parsed.stages) {
                if (stage.length === 0) {
                    return event;
                }
                // Phones like to capitalise the first letter, so the command name ignores case.
                event.command = stage[0].text.toLowerCase();
                event.args = stage.slice(1).map((word) => word.text);

                try {
                    input = this.execute(event.command, stage.slice(1), input);
                } catch (error) {
                    if (!(error instanceof CommandError)) {
                        throw error;
                    }
                    event.lines = [[error.message, "bad"]];
                    event.failed = true;
                    return event;
                }
            }

            event.lines = shorten(event.command, input);
            event.to = this.cwd;
            return event;
        }

        execute(command, words, input) {
            const isShellCommand = Object.prototype.hasOwnProperty.call(COMMANDS, command);

            if (isShellCommand && this.known.has(command)) {
                return COMMANDS[command](this, this.expand(words), input);
            }
            if (isShellCommand) {
                throw new CommandError(`${command}: locked. Open a chest.txt to learn it.`);
            }
            if (Object.prototype.hasOwnProperty.call(REFUSED, command)) {
                throw new CommandError(REFUSED[command]);
            }
            throw new CommandError(`${command}: command not found`);
        }

        // Swaps *.txt style words for the matching names, unless they were quoted.
        expand(words) {
            return words.flatMap((word) => {
                if (word.quoted || !/[*?]/.test(word.text)) {
                    return [word.text];
                }

                const slash = word.text.lastIndexOf("/") + 1;
                const prefix = word.text.slice(0, slash);
                const folder = resolvePath(prefix || ".", this.cwd);
                const node = this.fs.get(folder);

                if (!node || node.type !== "dir" || this.guard("*", "list", folder, this)) {
                    return [word.text];
                }

                const pattern = wildcardToRegex(word.text.slice(slash));
                const matches = [...node.children.keys()]
                    .filter((name) => pattern.test(name) && !name.startsWith("."))
                    .sort()
                    .map((name) => prefix + name);
                return matches.length ? matches : [word.text];
            });
        }

        check(command, action, path) {
            const message = this.guard(command, action, path, this);
            if (message) {
                throw new CommandError(`${command}: ${message}`);
            }
        }

        need(command, shown) {
            const path = resolvePath(shown, this.cwd);
            const node = this.fs.get(path);
            if (!node) {
                throw new CommandError(`${command}: ${shown}: No such file or directory`);
            }
            return { path, node };
        }

        readFile(command, shown) {
            const { path, node } = this.need(command, shown);
            if (node.type === "dir") {
                throw new CommandError(`${command}: ${shown}: Is a directory`);
            }
            this.check(command, "read", path);
            this.filesRead.push(path);
            return node.text.split("\n");
        }

        // Names that Tab could finish, for the word being typed.
        complete(text) {
            const words = text.split(/\s+/);
            const last = words[words.length - 1];

            if (words.length === 1) {
                return [...this.known].filter((name) => name.startsWith(last.toLowerCase())).sort();
            }

            const slash = last.lastIndexOf("/") + 1;
            const prefix = last.slice(0, slash);
            const folder = resolvePath(prefix || ".", this.cwd);
            const node = this.fs.get(folder);

            if (!node || node.type !== "dir" || this.guard("tab", "list", folder, this)) {
                return [];
            }
            // Like a real shell, hidden names only show up once you've typed the dot.
            return [...node.children.entries()]
                .filter(([name]) => name.startsWith(last.slice(slash)))
                .filter(([name]) => !name.startsWith(".") || last.slice(slash).startsWith("."))
                .map(([name, child]) => prefix + name + (child.type === "dir" ? "/" : ""))
                .sort();
        }
    }

    /* ---------- commands ---------- */

    // Separates "-la" style options from everything else, and refuses options we don't have.
    function readOptions(command, args, allowed) {
        const options = new Set();
        const rest = [];

        args.forEach((arg) => {
            if (/^-[a-zA-Z]+$/.test(arg)) {
                for (const letter of arg.slice(1)) {
                    if (!allowed.includes(letter)) {
                        throw new CommandError(`${command}: invalid option -- '${letter}'`);
                    }
                    options.add(letter);
                }
            } else {
                rest.push(arg);
            }
        });
        return { options, rest };
    }

    function plainText(line) {
        if (typeof line === "string") {
            return line;
        }
        return typeof line[0] === "string" ? line[0] : line.map((part) => part[0]).join("");
    }

    // Works out the final path for cp and mv: into a folder, or onto a name.
    function destination(shell, command, shown, sourceName) {
        const path = resolvePath(shown, shell.cwd);
        const node = shell.fs.get(path);

        if (node && node.type === "dir") {
            shell.check(command, "write", path);
            return path === "/" ? `/${sourceName}` : `${path}/${sourceName}`;
        }

        const parent = shell.fs.get(parentOf(path));
        if (!parent || parent.type !== "dir" || shown.endsWith("/")) {
            throw new CommandError(`${command}: cannot create '${shown}': No such file or directory`);
        }
        shell.check(command, "write", parentOf(path));
        return path;
    }

    function sourcesAndTarget(shell, command, args) {
        if (args.length === 0) {
            throw new CommandError(`${command}: missing file operand. Try: ${HELP[command][0]}`);
        }
        if (args.length === 1) {
            throw new CommandError(`${command}: where to? Add a destination after '${args[0]}' ( . means right here)`);
        }

        const target = args[args.length - 1];
        const targetNode = shell.fs.get(resolvePath(target, shell.cwd));
        if (args.length > 2 && (!targetNode || targetNode.type !== "dir")) {
            throw new CommandError(`${command}: target '${target}' is not a directory`);
        }
        return { sources: args.slice(0, -1), target };
    }

    const COMMANDS = {
        ls(shell, args) {
            const { options, rest } = readOptions("ls", args, "al1");
            const shown = rest[0] || ".";
            const { path, node } = shell.need("ls", shown);

            if (node.type === "file") {
                return [shown];
            }
            shell.check("ls", "list", path);

            const names = [...node.children.keys()].filter((name) => options.has("a") || !name.startsWith(".")).sort();
            const parts = names.map((name) => {
                const isDir = node.children.get(name).type === "dir";
                return [isDir ? `${name}/` : name, isDir ? "dir" : "file"];
            });

            if (options.has("a")) {
                parts.unshift(["./", "dir"], ["../", "dir"]);
            }
            if (options.has("l")) {
                return parts.map(([name, kind]) => {
                    const child = node.children.get(name.replace(/\/$/, ""));
                    const size = child && child.type === "file" ? child.text.length : 0;
                    return [[`${kind === "dir" ? "drwxr-xr-x" : "-rw-r--r--"}  dirpy  ${String(size).padStart(5)}  `, "dim"], [name, kind]];
                });
            }
            if (parts.length === 0) {
                return [];
            }
            return options.has("1") ? parts.map((part) => [part]) : [parts.flatMap((part, i) => (i ? [["   ", ""], part] : [part]))];
        },

        cat(shell, args, input) {
            if (args.length === 0) {
                if (input) {
                    return input;
                }
                throw new CommandError("cat: which file? Try: cat <file>");
            }

            return args.flatMap((shown) => shell.readFile("cat", shown));
        },

        pwd(shell) {
            return [shell.cwd];
        },

        cd(shell, args) {
            if (args.length > 1) {
                throw new CommandError("cd: too many arguments");
            }

            const shown = args[0] === "-" ? shell.previous : args[0] || "~";
            const { path, node } = shell.need("cd", shown);
            if (node.type !== "dir") {
                throw new CommandError(`cd: ${shown}: Not a directory`);
            }
            shell.check("cd", "enter", path);

            shell.previous = shell.cwd;
            shell.cwd = shell.arrive(path);
            return [];
        },

        cp(shell, args) {
            const { options, rest } = readOptions("cp", args, "r");
            const { sources, target } = sourcesAndTarget(shell, "cp", rest);

            sources.forEach((shown) => {
                const { path, node } = shell.need("cp", shown);
                if (node.type === "dir" && !options.has("r")) {
                    throw new CommandError(`cp: '${shown}' is a folder (cp -r copies folders)`);
                }
                shell.check("cp", "copy", path);

                const to = destination(shell, "cp", target, nameOf(path));
                if (to === path) {
                    throw new CommandError(`cp: '${shown}' and '${target}' are the same file`);
                }
                if (node.type === "dir" && isInside(to, path)) {
                    throw new CommandError(`cp: cannot copy '${shown}' into itself`);
                }
                const existing = shell.fs.get(to);
                if (existing && (existing.type === "dir" || node.type === "dir")) {
                    throw new CommandError(`cp: cannot overwrite '${nameOf(to)}'`);
                }
                shell.fs.put(to, copyNode(node));
            });
            return [];
        },

        mv(shell, args) {
            const { rest } = readOptions("mv", args, "");
            const { sources, target } = sourcesAndTarget(shell, "mv", rest);

            sources.forEach((shown) => {
                const { path, node } = shell.need("mv", shown);
                if (isInside(shell.cwd, path)) {
                    throw new CommandError(`mv: cannot move '${shown}' while you're standing in it`);
                }
                shell.check("mv", "move", path);

                const to = destination(shell, "mv", target, nameOf(path));
                if (to === path) {
                    throw new CommandError(`mv: '${shown}' is already there`);
                }
                if (node.type === "dir" && isInside(to, path)) {
                    throw new CommandError(`mv: cannot move '${shown}' into itself`);
                }
                const existing = shell.fs.get(to);
                if (existing && (existing.type === "dir" || node.type === "dir")) {
                    throw new CommandError(`mv: cannot overwrite '${nameOf(to)}'`);
                }
                shell.fs.remove(path);
                shell.fs.put(to, node);
            });
            return [];
        },

        find(shell, args) {
            let pattern = null;
            let type = null;
            const starts = [];

            for (let i = 0; i < args.length; i += 1) {
                if (args[i] === "-name" || args[i] === "-iname") {
                    if (args[i + 1] === undefined) {
                        throw new CommandError(`find: missing argument to '${args[i]}'`);
                    }
                    pattern = wildcardToRegex(args[i + 1], args[i] === "-iname" ? "i" : "");
                    i += 1;
                } else if (args[i] === "-type") {
                    type = { f: "file", d: "dir" }[args[i + 1]];
                    if (!type) {
                        throw new CommandError("find: -type needs f (files) or d (folders)");
                    }
                    i += 1;
                } else if (args[i].startsWith("-")) {
                    throw new CommandError(`find: unknown option '${args[i]}'`);
                } else {
                    starts.push(args[i]);
                }
            }

            const found = [];
            const walk = (node, shown) => {
                const name = nameOf(shown) || shown;
                if ((!pattern || pattern.test(name)) && (!type || node.type === type)) {
                    found.push([shown, node.type === "dir" ? "dir" : "file"]);
                }
                if (node.type === "dir") {
                    [...node.children.keys()].sort().forEach((child) => {
                        walk(node.children.get(child), shown.endsWith("/") ? shown + child : `${shown}/${child}`);
                    });
                }
            };

            (starts.length ? starts : ["."]).forEach((shown) => {
                const node = shell.fs.get(resolvePath(shown, shell.cwd));
                if (!node) {
                    throw new CommandError(`find: '${shown}': No such file or directory. To search by name: find . -name "${shown}"`);
                }
                walk(node, shown);
            });
            return found;
        },

        grep(shell, args, input) {
            const { options, rest } = readOptions("grep", args, "inrv");
            if (rest.length === 0) {
                throw new CommandError("grep: what should I look for? Try: grep <word> <file>");
            }

            const [word, ...files] = rest;
            const searches = [];

            const collect = (shown) => {
                const { path, node } = shell.need("grep", shown);
                if (node.type === "file") {
                    searches.push([shown, shell.readFile("grep", shown)]);
                } else if (options.has("r")) {
                    // Folders the story has closed off are skipped, like unreadable ones would be.
                    if (!shell.guard("grep", "list", path, shell)) {
                        [...node.children.keys()].sort().forEach((child) => collect(`${shown.replace(/\/$/, "")}/${child}`));
                    }
                } else {
                    throw new CommandError(`grep: ${shown}: Is a directory`);
                }
            };

            if (files.length) {
                files.forEach(collect);
            } else if (options.has("r")) {
                collect(".");
            } else if (input) {
                searches.push(["", input.map(plainText)]);
            } else {
                throw new CommandError(`grep: look for '${word}' in which file? Try: grep ${word} <file>`);
            }

            const needle = options.has("i") ? word.toLowerCase() : word;
            const results = [];

            searches.forEach(([name, lines]) => {
                lines.forEach((line, number) => {
                    const haystack = options.has("i") ? line.toLowerCase() : line;
                    const matches = haystack.includes(needle);
                    if (matches === options.has("v")) {
                        return;
                    }

                    const parts = [];
                    if (searches.length > 1) {
                        parts.push([`${name}:`, "dim"]);
                    }
                    if (options.has("n")) {
                        parts.push([`${number + 1}:`, "dim"]);
                    }

                    let from = 0;
                    let at = matches && needle ? haystack.indexOf(needle) : -1;
                    while (at !== -1) {
                        parts.push([line.slice(from, at), ""], [line.slice(at, at + needle.length), "match"]);
                        from = at + needle.length;
                        at = haystack.indexOf(needle, from);
                    }
                    parts.push([line.slice(from), ""]);
                    results.push(parts.filter(([text], i) => text || i === parts.length - 1));
                });
            });
            return results;
        },

        history(shell) {
            return shell.history.map((line, i) => `${String(i + 1).padStart(4)}  ${line}`);
        },

        help(shell) {
            const known = Object.keys(HELP).filter((name) => shell.known.has(name));
            const width = Math.max(...known.map((name) => HELP[name][0].length));
            const lines = known.map((name) => [[HELP[name][0].padEnd(width + 2), "file"], [HELP[name][1], ""]]);
            const locked = Object.keys(COMMANDS).filter((name) => !shell.known.has(name)).length;

            if (locked) {
                lines.push([`${locked} more locked. Look for a chest.txt.`, "dim"]);
            }
            return lines;
        },

        // The game handles these three itself; they're here so the shell knows them.
        flag: () => [],
        hint: () => [],
        clear: () => []
    };

    // Long output is cut short on screen, which is a good reason to learn grep.
    function shorten(command, lines) {
        if (!["cat", "grep"].includes(command) || lines.length <= LONG_FILE_LINES) {
            return lines;
        }

        const left = lines.length - PREVIEW_LINES;
        const note = command === "cat"
            ? `... and ${left} more lines like this. Too much to read, try searching it.`
            : `... and ${left} more matches. Try a word that's less common.`;
        return [...lines.slice(0, PREVIEW_LINES), [note, "dim"]];
    }

    const api = { HOME, HELP, Shell, isInside, plainText };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    } else {
        root.DirpyShell = api;
    }
})(typeof window === "undefined" ? globalThis : window);
