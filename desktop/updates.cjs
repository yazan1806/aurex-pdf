const { app, dialog } = require("electron");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");
const { createHash, verify } = require("node:crypto");
const { createWriteStream, promises: fs } = require("node:fs");
const { pipeline } = require("node:stream/promises");
const { Transform } = require("node:stream");
const path = require("node:path");

const repo = "https://api.github.com/repos/yazan1806/aurex-pdf";
const publicKey = {
  key: Buffer.from("MCowBQYDK2VwAyEAhmCzaq9VUzG09R206F9TEriCRU+ZxkdEAGu6mN4z0iQ=", "base64"),
  type: "spki", format: "der"
};
const version = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
function newer(candidate, current) {
  if (!version.test(candidate) || !version.test(current)) throw Error("Invalid release version.");
  const previous = current.split(".").map(Number);
  const next = candidate.split(".").map(Number);
  const index = next.findIndex((n, i) => n !== previous[i]);
  return index !== -1 && next[index] > previous[index];
}
function manifest(bytes, signature, tag) {
  if (!verify(null, bytes, publicKey, signature)) throw Error("Invalid release signature.");
  const data = JSON.parse(bytes);
  if (!version.test(data.version) || tag !== "v" + data.version ||
      data.name !== "Aurex-PDF-Setup-" + data.version + "-x64.exe" ||
      !/^[a-f0-9]{64}$/.test(data.sha256) || !Number.isSafeInteger(data.size) ||
      data.size <= 0 || data.size >= 2147483648) throw Error("Invalid installer metadata.");
  return data;
}
async function credentials() {
  const run = promisify(execFile);
  const options = {windowsHide:true, timeout:10000};
  try {
    const result = await run("gh.exe", ["auth", "token", "--hostname", "github.com"], options);
    return result.stdout.trim();
  } catch {
    const git = path.join(process.env.ProgramFiles, "Git", "cmd", "git.exe");
    const task = run(git, ["credential","fill"], {...options, cwd:app.getPath("temp"),
      env:{...process.env, GIT_TERMINAL_PROMPT:"0", GCM_INTERACTIVE:"never"}});
    task.child.stdin.end("protocol=https\nhost=github.com\n\n");
    const result = await task.catch(() => null);
    const token = result?.stdout.match(/^password=(.+)$/m)?.[1];
    if (!token) throw Error("Sign in to GitHub with GitHub CLI or Git for Windows to access the private release.");
    return token;
  }
}
async function request(url, token, accept) {
  const headers = { "User-Agent": "Aurex-PDF", Accept: accept };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(url, {headers, signal: AbortSignal.timeout(1800000)});
  if (!response.ok) throw Object.assign(Error("GitHub returned HTTP " + response.status + "."), {status:response.status});
  return response;
}
async function download(response, data, file) {
  const hash = createHash("sha256");
  let bytes = 0;
  await pipeline(response.body, new Transform({
    transform(chunk, encoding, done) {
      bytes += chunk.length;
      if (bytes > data.size) return done(Error("Unexpected installer size."));
      hash.update(chunk);
      done(null, chunk);
    }
  }), createWriteStream(file, {flags:"wx"}));
  if (bytes !== data.size || hash.digest("hex") !== data.sha256)
    throw Error("Installer verification failed.");
}
let checking = false;
async function checkForUpdates(win, states) {
  const message = (message, detail, buttons = ["OK"]) =>
    dialog.showMessageBox(win, {title:"Aurex PDF", message, detail, buttons,
      defaultId:0, cancelId:0, noLink:true});
  if (checking) return message("An update check is already running.");
  checking = true;
  let folder;
  try {
    let token;
    const latest = () => request(repo + "/releases/latest", token, "application/vnd.github+json");
    const response = await latest().catch(async error => {
      if (error.status !== 404) throw error;
      token = await credentials();
      return latest();
    });
    const release = await response.json();
    if (!newer(release.tag_name.slice(1), app.getVersion()))
      return await message("Aurex PDF is up to date", "Installed version " + app.getVersion());
    const asset = async (name, limit) => {
      const item = release.assets.find(a => a.name === name);
      if (!item || !Number.isSafeInteger(item.id) || item.size > limit)
        throw Error("Missing or invalid release asset.");
      return request(repo + "/releases/assets/" + item.id, token, "application/octet-stream");
    };
    const metadata = Buffer.from(await (await asset("update.json", 4096)).arrayBuffer());
    const signature = Buffer.from(await (await asset("update.sig", 64)).arrayBuffer());
    const data = manifest(metadata, signature, release.tag_name);
    const choice = await message("Aurex PDF " + data.version + " is available",
      "Download the Windows installer (" + Math.ceil(data.size / 1048576) + " MB)? You can keep working during the download.",
      ["Later", "Download"]);
    if (!choice.response) return;
    folder = await fs.mkdtemp(path.join(app.getPath("temp"), "Aurex-update-"));
    const file = path.join(folder, data.name);
    await download(await asset(data.name, data.size), data, file);
    const install = await message("Installer verified",
      "Save your documents before continuing. Aurex will close and the Windows installer will open.",
      ["Later", "Install"]);
    if (!install.response) return;
    if ([...states.values()].some(s => s.dirty || s.pending))
      throw Error("Save all changes and wait for document operations to finish before installing.");
    const installer = spawn(file, [], {detached:true, stdio:"ignore"});
    await new Promise((resolve, reject) => {
      installer.once("spawn", resolve);
      installer.once("error", reject);
    });
    installer.unref();
    folder = undefined;
    app.quit();
  } catch (error) {
    if (!win.isDestroyed()) await message("Update unavailable", error.message);
  } finally {
    checking = false;
    if (folder) await fs.rm(folder, {recursive:true, force:true});
  }
}
module.exports = {checkForUpdates, manifest, newer, download};
