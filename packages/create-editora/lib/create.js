"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { templates, findTemplate } = require("./templates");

const packageJson = require("../package.json");

const TEMPLATES_DIR = path.join(__dirname, "..", "templates");
const DEFAULT_DIR = "my-editora-app";
const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"];
const DOCS_URL = "https://editora-ecosystem.netlify.app/docs";
// Files that may already be in a folder without making it "not empty".
const HARMLESS_FILES = new Set([".git", ".DS_Store", "Thumbs.db", ".idea", ".vscode", ".gitattributes"]);

const helpText = `
create-editora ${packageJson.version}: start a new app with Editora

Usage:
  npm create editora@latest [folder] [starter]
  pnpm create editora [folder] [starter]
  yarn create editora [folder] [starter]
  bun create editora [folder] [starter]

Starters:
${templates.map((t) => `  ${t.name.padEnd(9)} ${t.description}`).join("\n")}

Examples:
  npm create editora@latest
  npm create editora@latest my-app react
  npm create editora@latest my-app -- --template vue --no-git

Options (after -- with npm):
  -t, --template <name>      The starter (or give it after the folder name)
  --package-manager <pm>     Install with npm, pnpm, yarn or bun (default: the one that started create-editora)
  --no-install               Copy the files only; print the install command
  --no-git                   Do not create a git repository
  -y, --yes                  Ask nothing: the folder defaults to ${DEFAULT_DIR}, the starter to editor
  --force                    Write into a folder that is not empty (files with the same name are replaced)
  --list                     Print the starters
  -h, --help                 Show this help text
  -v, --version              Print the version
`;

// ---------------------------------------------------------------------------------------------------------------------
// Arguments

function parseArgs(argv) {
  const args = { positionals: [], install: true, git: true, yes: false, force: false, help: false, version: false, list: false, errors: [] };
  const valueFlags = { "--template": "template", "-t": "template", "--package-manager": "packageManager", "--pm": "packageManager" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") continue;
    const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const flag = eq > 0 ? arg.slice(0, eq) : arg;
    if (valueFlags[flag]) {
      const value = eq > 0 ? arg.slice(eq + 1) : argv[++i];
      if (value === undefined || value === "" || (eq < 0 && value.startsWith("-"))) args.errors.push(`${flag} needs a value`);
      else args[valueFlags[flag]] = value;
      continue;
    }
    switch (arg) {
      case "--no-install": args.install = false; break;
      case "--no-git": args.git = false; break;
      case "-y": case "--yes": args.yes = true; break;
      case "--force": case "--overwrite": args.force = true; break;
      case "--list": args.list = true; break;
      case "-h": case "--help": args.help = true; break;
      case "-v": case "--version": args.version = true; break;
      default:
        if (arg.startsWith("-")) args.errors.push(`Unknown option: ${arg}`);
        else args.positionals.push(arg);
    }
  }
  const [dir, template, ...rest] = args.positionals;
  args.dir = dir;
  if (template && !args.template) args.template = template;
  else if (template) rest.unshift(template);
  if (rest.length > 0) args.errors.push(`Too many arguments: ${rest.join(" ")}`);
  return args;
}

// ---------------------------------------------------------------------------------------------------------------------
// Output

function createOutput(options) {
  const stdout = options.stdout || ((text) => process.stdout.write(text));
  const stderr = options.stderr || ((text) => process.stderr.write(text));
  const env = options.env || process.env;
  const color = options.color !== undefined ? options.color : Boolean(process.stdout.isTTY) && !env.NO_COLOR && env.TERM !== "dumb";
  const paint = (code) => (text) => (color ? `\u001b[${code}m${text}\u001b[0m` : String(text));
  return {
    log: (text = "") => stdout(`${text}\n`),
    error: (text) => stderr(`${text}\n`),
    bold: paint(1),
    dim: paint(2),
    green: paint(32),
    yellow: paint(33),
    cyan: paint(36),
    red: paint(31)
  };
}

function defaultAsk(question) {
  const readline = require("readline");
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    let answered = false;
    rl.question(question, (answer) => {
      answered = true;
      rl.close();
      resolve(answer);
    });
    // Ctrl+C or the end of input cancels: resolve null so nothing is created with defaults the user did not choose.
    rl.on("SIGINT", () => rl.close());
    rl.on("close", () => {
      if (!answered) {
        process.stdout.write("\n");
        resolve(null);
      }
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Helpers

function fromUserAgent(userAgent) {
  const name = String(userAgent || "").split("/")[0];
  return PACKAGE_MANAGERS.includes(name) ? name : null;
}

/* A valid npm package name from a folder name: "My App!" -> "my-app". */
function toPackageName(folderName) {
  const name = String(folderName || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._~-]/g, "-")
    .replace(/^[._-]+/, "")
    .replace(/-+/g, "-")
    .replace(/-$/, "")
    .slice(0, 214);
  return name || DEFAULT_DIR;
}

function runScriptCommand(pm, script) {
  if (pm === "npm") return script === "start" ? "npm start" : `npm run ${script}`;
  if (pm === "bun") return `bun run ${script}`;
  return `${pm} ${script}`;
}

function cliCommand(pm) {
  if (pm === "pnpm") return "pnpm dlx @editora/cli";
  if (pm === "yarn") return "yarn dlx @editora/cli";
  if (pm === "bun") return "bunx @editora/cli";
  return "npx @editora/cli";
}

function defaultSpawn(cmd, cmdArgs, spawnOptions) {
  // npm, pnpm and yarn are .cmd files on Windows, which only a shell can start. The arguments are fixed words
  // (install, init, add...), never user input, so joining them into one command line is safe.
  return process.platform === "win32"
    ? spawnSync([cmd, ...cmdArgs].join(" "), { shell: true, ...spawnOptions })
    : spawnSync(cmd, cmdArgs, spawnOptions);
}

function folderEntries(dir) {
  try {
    return fs.readdirSync(dir).filter((name) => !HARMLESS_FILES.has(name));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

function copyTemplate(sourceDir, targetDir) {
  const written = [];
  const walk = (relative) => {
    for (const entry of fs.readdirSync(path.join(sourceDir, relative), { withFileTypes: true })) {
      const from = path.join(relative, entry.name);
      if (entry.isDirectory()) {
        walk(from);
        continue;
      }
      const to = entry.name === "_gitignore" ? path.join(relative, ".gitignore") : from;
      fs.mkdirSync(path.join(targetDir, relative), { recursive: true });
      fs.copyFileSync(path.join(sourceDir, from), path.join(targetDir, to));
      written.push(to.split(path.sep).join("/"));
    }
  };
  walk("");
  return written;
}

function setPackageName(targetDir, name) {
  const file = path.join(targetDir, "package.json");
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  // Keep the key order: name first, as the starters have it.
  const updated = { name, ...json, version: "0.1.0" };
  updated.name = name;
  fs.writeFileSync(file, `${JSON.stringify(updated, null, 2)}\n`);
}

function describeSpawnFailure(result) {
  if (result.error && result.error.code === "ENOENT") return "not installed";
  if (result.error) return result.error.message;
  if (result.signal) return `stopped by ${result.signal}`;
  return `exit status ${result.status}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Steps

function printStarters(out) {
  templates.forEach((template, index) => {
    out.log(`  ${out.bold(String(index + 1))}  ${template.title.padEnd(18)} ${out.cyan(template.name.padEnd(8))} ${out.dim(template.description)}`);
  });
}

function parseStarterAnswer(answer) {
  const value = String(answer || "").trim();
  if (value === "") return templates[0];
  if (/^\d+$/.test(value)) return templates[Number(value) - 1] || null;
  return findTemplate(value);
}

async function chooseFolder(out, args, context) {
  if (args.dir !== undefined) return args.dir;
  if (args.yes || !context.interactive) return DEFAULT_DIR;
  const answer = await context.ask(`${out.bold("Project folder")} ${out.dim(`(${DEFAULT_DIR})`)}: `);
  if (answer === null) return null;
  return answer.trim() || DEFAULT_DIR;
}

async function chooseTemplate(out, args, context) {
  if (args.template) {
    const template = findTemplate(args.template);
    if (!template) {
      out.error(`Unknown starter: ${args.template}. The starters are: ${templates.map((t) => t.name).join(", ")}.`);
    }
    return template || undefined;
  }
  if (args.yes) return templates[0];
  if (!context.interactive) {
    out.error("Which starter? Name one after the folder, for example:");
    out.error(`  npm create editora@latest ${args.dir || DEFAULT_DIR} react`);
    out.error("");
    printStarters({ ...out, log: out.error });
    return undefined;
  }
  out.log();
  out.log(out.bold("Which starter?"));
  printStarters(out);
  for (;;) {
    const answer = await context.ask(`${out.bold("Starter")} ${out.dim("(1)")}: `);
    if (answer === null) return null;
    const template = parseStarterAnswer(answer);
    if (template) return template;
    out.log(`${out.yellow("?")} Answer with a number from 1 to ${templates.length}, or a name such as react.`);
  }
}

async function checkFolder(out, targetDir, args, context) {
  if (fs.existsSync(targetDir) && !fs.statSync(targetDir).isDirectory()) {
    out.error(`${targetDir} is a file, not a folder.`);
    return false;
  }
  const entries = folderEntries(targetDir);
  if (entries.length === 0 || args.force) return true;
  const shown = entries.slice(0, 5).join(", ") + (entries.length > 5 ? `, and ${entries.length - 5} more` : "");
  if (!context.interactive || args.yes) {
    out.error(`${targetDir} is not empty (${shown}).`);
    out.error("Pick another folder, or add --force to write into it: files with the same name are replaced, others are kept.");
    return false;
  }
  const answer = await context.ask(
    `${out.yellow("!")} ${path.basename(targetDir)} is not empty (${shown}). Write the starter into it? Files with the same name are replaced. ${out.dim("(y/N)")}: `
  );
  return answer !== null && /^y(es)?$/i.test(answer.trim());
}

function insideGitRepository(dir, spawn) {
  const result = spawn("git", ["rev-parse", "--is-inside-work-tree"], { cwd: dir, encoding: "utf8", stdio: "pipe" });
  return result.status === 0 && String(result.stdout || "").trim() === "true";
}

function initGit(out, targetDir, spawn) {
  const quiet = { cwd: targetDir, encoding: "utf8", stdio: "pipe" };
  const version = spawn("git", ["--version"], quiet);
  if (version.status !== 0) return "git is not installed";
  if (insideGitRepository(targetDir, spawn)) return "the folder is already in a git repository";
  if (spawn("git", ["init", "-q"], quiet).status !== 0) return "git init failed";
  spawn("git", ["add", "-A"], quiet);
  const commit = spawn("git", ["commit", "-q", "-m", "Initial commit from create-editora"], quiet);
  if (commit.status !== 0) return "created, but the first commit failed (is git user.name / user.email set?)";
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Main

async function run(argv, options = {}) {
  const out = createOutput(options);
  const env = options.env || process.env;
  const cwd = options.cwd || process.cwd();
  const spawn = options.spawn || defaultSpawn;
  const context = {
    ask: options.ask || defaultAsk,
    interactive: options.interactive !== undefined ? options.interactive : Boolean(process.stdin.isTTY && process.stdout.isTTY)
  };
  const templatesDir = options.templatesDir || TEMPLATES_DIR;
  const args = parseArgs(argv);

  if (args.errors.length > 0) {
    args.errors.forEach((error) => out.error(error));
    out.error("Run create-editora --help for the usage.");
    return 1;
  }
  if (args.help) {
    out.log(helpText.trim());
    return 0;
  }
  if (args.version) {
    out.log(packageJson.version);
    return 0;
  }
  if (args.list) {
    printStarters(out);
    return 0;
  }

  const pm = args.packageManager || fromUserAgent(env.npm_config_user_agent) || "npm";
  if (!PACKAGE_MANAGERS.includes(pm)) {
    out.error(`Unsupported package manager: ${pm}. Use ${PACKAGE_MANAGERS.join(", ")}.`);
    return 1;
  }

  out.log(`${out.bold("Editora")} ${out.dim(`create-editora ${packageJson.version}`)}`);
  const nodeVersion = options.nodeVersion || process.versions.node;
  const [major, minor] = nodeVersion.split(".").map(Number);
  const nodeOk = (major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major >= 23;
  if (!nodeOk) {
    out.log(`${out.yellow("Note:")} the starters need Node.js 20.19+ or 22.12+ to run (Vite and Angular do); this is ${nodeVersion}.`);
  }
  out.log();

  const folder = await chooseFolder(out, args, context);
  if (folder === null) return cancelled(out);
  const targetDir = path.resolve(cwd, folder);

  const template = await chooseTemplate(out, args, context);
  if (template === null) return cancelled(out);
  if (template === undefined) return 1;

  const sourceDir = path.join(templatesDir, template.name);
  if (!fs.existsSync(path.join(sourceDir, "package.json"))) {
    out.error(`The ${template.name} starter is missing from ${templatesDir}. Reinstall create-editora, or run its build in a checkout.`);
    return 1;
  }

  const folderOk = await checkFolder(out, targetDir, args, context);
  if (!folderOk) {
    if (context.interactive && !args.yes && fs.existsSync(targetDir)) return cancelled(out);
    return 1;
  }

  const relative = path.relative(cwd, targetDir) || ".";
  const packageName = toPackageName(path.basename(targetDir));
  fs.mkdirSync(targetDir, { recursive: true });
  const written = copyTemplate(sourceDir, targetDir);
  setPackageName(targetDir, packageName);
  out.log();
  out.log(`${out.green("✔")} Created ${out.bold(relative)} from the ${template.title} starter (${written.length} files)`);

  let status = 0;
  let installed = false;
  if (args.install) {
    out.log();
    out.log(`Installing with ${pm}...`);
    out.log();
    const result = spawn(pm, ["install"], { cwd: targetDir, stdio: "inherit", env });
    if (result.status === 0 && !result.error) {
      installed = true;
    } else {
      out.error("");
      out.error(`${out.red("✖")} ${pm} install did not finish (${describeSpawnFailure(result)}). The files are in place: run it yourself in ${relative}.`);
      status = result.error ? 1 : result.status || 1;
    }
  }

  if (args.git) {
    const problem = initGit(out, targetDir, spawn);
    out.log();
    if (problem) out.log(`${out.dim("git:")} ${problem}.`);
    else out.log(`${out.green("✔")} Created a git repository with a first commit`);
  }

  out.log();
  out.log(out.bold("Next steps"));
  out.log();
  if (relative !== ".") out.log(`  cd ${/\s/.test(relative) ? JSON.stringify(relative) : relative}`);
  if (!installed) out.log(`  ${pm} install`);
  out.log(`  ${runScriptCommand(pm, template.run)}`);
  out.log();
  out.log(`Then open ${out.cyan(template.url)}.${template.demo ? " The README says how to sign in with the demo account." : ""}`);
  out.log();
  out.log(`Add more to it with the Editora CLI, for example: ${out.cyan(`${cliCommand(pm)} add toast`)}`);
  out.log(`Docs: ${DOCS_URL}`);
  return status;
}

function cancelled(out) {
  out.log("Cancelled: nothing was created.");
  return 1;
}

module.exports = {
  run,
  parseArgs,
  toPackageName,
  runScriptCommand,
  cliCommand,
  fromUserAgent,
  copyTemplate,
  templates,
  findTemplate,
  helpText
};
