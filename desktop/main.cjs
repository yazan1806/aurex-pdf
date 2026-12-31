const {
  app,
  BrowserWindow,
  dialog,
  Menu,
  ipcMain,
  shell,
  session,
} = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  io = fs.promises,
  { randomUUID, createHash } = require("node:crypto");
const { spawn } = require("node:child_process"),
  readline = require("node:readline");
const storage=require("./storage.cjs");
async function stamp(file,bytes) {
  const stat=await io.stat(file);
  let digest;
  if(bytes) digest=storage.hash(bytes);
  else {
    const hash=createHash("sha256");
    for await(const chunk of fs.createReadStream(file))hash.update(chunk);
    digest=hash.digest("hex");
  }
  const after=await io.stat(file);
  if(stat.size!==after.size || stat.mtimeMs!==after.mtimeMs)
    throw Error("The file changed while Aurex was reading it.");
  return [stat.size,stat.mtimeMs,digest].join("/");
}
async function stampOrMissing(file) {
  try {return await stamp(file);}
  catch(error) {if(error.code==="ENOENT")return null;throw error;}
}
const root = path.resolve(__dirname, ".."),
  res = process.resourcesPath;
const input =
  "pdf doc docx xls xlsx ppt pptx odt ods odp jpg jpeg png tiff tif bmp webp svg html htm txt rtf md csv epub".split(
    " ",
  );
const output = [...input, "zip", "json"];
const states = new Map(),
  ext = (p) => path.extname(p).slice(1).toLowerCase();
let cache, profile;
const revisionName = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.pdf$/i;

function cleanOrphanRevisions(folder) {
  const entries = fs.readdirSync(folder, {withFileTypes:true});
  const referenced = new Set();
  for (const entry of entries) {
    if(entry.isDirectory() && /^operation-[a-f0-9-]{36}$/i.test(entry.name)) {
      const directory=path.join(folder,entry.name);
      try {
        const stat=fs.lstatSync(directory);
        if(stat.isDirectory() && !stat.isSymbolicLink())
          fs.rmSync(directory,{recursive:true,force:true});
      } catch {}
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith(".json") ||
        !revisionName.test(entry.name.slice(0,-5))) continue;
    try {
      const file = path.join(folder, entry.name);
      if (fs.statSync(file).size > 16384) continue;
      const recovery = JSON.parse(fs.readFileSync(file, "utf8"));
      if (typeof recovery.src === "string" && path.dirname(recovery.src) === folder &&
          revisionName.test(path.basename(recovery.src)))
        referenced.add(path.basename(recovery.src).toLowerCase());
    } catch {}
  }
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const entry of entries) {
    if (!entry.isFile() || !revisionName.test(entry.name) ||
        referenced.has(entry.name.toLowerCase())) continue;
    const file = path.join(folder, entry.name);
    try {
      const stat = fs.lstatSync(file);
      if (stat.isFile() && stat.mtimeMs < cutoff) fs.unlinkSync(file);
    } catch {}
  }
}
function check(value, msg = "Access denied") {
  if (!value) throw Error(msg);
  return value;
}
function prefs() {
  try {
    return JSON.parse(fs.readFileSync(profile, "utf8"));
  } catch {
    return {};
  }
}
function write(file, data) {
  const tmp = file + "." + randomUUID() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}
function worker(s, request) {
  if (!s.child) {
    const packaged = app.isPackaged;
    const c = spawn(
      packaged
        ? path.join(res, "engine", "AurexEngine.exe")
        : path.join(root, ".venv", "Scripts", "python.exe"),
      packaged ? [] : ["-u", path.join(root, "engine", "main.py")],
      {
        cwd: cache,
        windowsHide: true,
        env: {
          ...Object.fromEntries(Object.entries(process.env).filter(([k]) =>
            /^(systemroot|windir|systemdrive|comspec|path|pathext|temp|tmp|appdata|localappdata|programdata|programfiles(?:\(x86\))?|programw6432|userprofile|homedrive|homepath|username|number_of_processors|processor_architecture|commonprogramfiles(?:\(x86\))?|java_home|lang)$/i.test(k))),
          AUREX_DESKTOP_PID: String(process.pid),
          PYTHONNOUSERSITE: "1",
          PYTHONUTF8: "1",
          AUREX_OFFICE: packaged ? path.join(res,"office") : path.join(root,"vendor","office"),
          AUREX_OCR: packaged
            ? path.join(res, "ocr")
            : path.join(root, "vendor", "ocr"),
        },
      },
    );
    s.child = c;
    const fail = (e) => {
      if (c === s.child) {
        if(c.exitCode===null && !c.killed)c.kill();
        s.child = null;
        s.pending?.reject(e);
        s.pending = null;
      }
    };
    c.stdin.on("error", fail);
    c.on("error", fail);
    c.on("exit", () =>
      fail(Error("Document worker stopped. Retry your action.")),
    );
    c.stderr.on("data", (data) => {
      if (!app.isPackaged) console.warn(data.toString());
    });
    readline.createInterface({ input: c.stdout }).on("line", (line) => {
      if (c !== s.child || !line.startsWith("AUREX:") || !s.pending) return;
      try {
        const data = JSON.parse(line.slice(6));
        if (data.progress) return s.win.webContents.send("signal", data);
        const pending = s.pending;
        s.pending = null;
        if (data.error) pending.reject(Error(data.error));
        else pending.resolve(data.result);
      } catch (e) {
        fail(e);
        c.kill();
      }
    });
  }
  return new Promise((resolve, reject) => {
    check(!s.pending, "Wait for the current operation to finish.");
    s.pending = { resolve, reject };
    s.child.stdin.write(JSON.stringify(request) + "\n");
  });
}
function stop(s) {
  s.child?.kill();
  s.child = null;
  s.pending?.reject(Error("Cancelled"));
  s.pending = null;
}
function windowFor(paths = []) {
  const win = new BrowserWindow({
    width: 1390,
    height: 910,
    minWidth: 780,
    minHeight: 580,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#102344", symbolColor: "#ffffff", height: 47 },
    backgroundColor: "#f6f8fc",
    icon: path.join(root, "assets/icon.ico"),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: true,
    },
  });
  const id = win.webContents.id;
  const s = {
    win,
    paths,
    stamps: new Map(),
    grants: new Set(paths),
    certificates: new Set(),
    writes: new Set(),
    writeStamps: new Map(),
    temp: new Set(),
    dirty: false,
  };
  states.set(id, s);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("context-menu", (_, params) => {
    if (!params.isEditable) return;
    const items = (params.dictionarySuggestions || []).slice(0,6).map(word => ({
      label:word.replaceAll("&","&&"),
      click:()=>{if(!win.isDestroyed())win.webContents.replaceMisspelling(word)}
    }));
    if(items.length)items.push({type:"separator"});
    for (const role of ["undo","redo","cut","copy","paste","selectAll"]) {
      const flag="can"+role[0].toUpperCase()+role.slice(1);
      items.push({role,enabled:!!params.editFlags[flag]});
    }
    Menu.buildFromTemplate(items).popup({window:win});
  });
  win.on("close", (e) => {
    if (s.dirty || s.pending) {
      e.preventDefault();
      win.webContents.send("signal", { close: true });
    }
  });
  win.on("closed", () => {
    stop(s);
    states.delete(id);
    const keep = new Set();
    for (const f of s.temp)
      if (f.endsWith(".json"))
        try {
          const r = JSON.parse(fs.readFileSync(f, "utf8"));
          keep.add(f);
          keep.add(r.src);
        } catch {}
    for (const file of s.temp)
      if (!keep.has(file)) fs.rm(file, { force: true }, () => {});
  });
  win.once("ready-to-show", () => win.show());
  win.loadFile(path.join(root, "dist", "index.html"));
}
function available(folder, base, suffix) {
  let file = path.join(folder, base + "." + suffix);
  for (let i = 2; fs.existsSync(file); i++)
    file = path.join(folder, base + " (" + i + ")." + suffix);
  return file;
}
ipcMain.handle("aurex", async (event, action, data = {}) => {
  const s = check(states.get(event.sender.id)),
    { win, grants, writes, temp } = s;
  check(event.senderFrame===event.sender.mainFrame);
  const grant = (p) => {
    check(p && path.isAbsolute(p));
    grants.add(p);
    return p;
  };
  const read = (p) => {
    check(grants.has(p));
    return p;
  };
  const writable = (p) => {
    check(writes.has(p));
    return p;
  };
  const checkDestination = async (p) => {
    const expected = s.writeStamps.has(p) ? s.writeStamps.get(p) : s.stamps.get(p);
    const actual=await stampOrMissing(p);
    if (expected !== undefined && expected !== actual)
      throw Error("The destination changed outside Aurex. Choose the destination again.");
    return actual;
  };
  const unique = () => path.join(cache, randomUUID() + ".pdf");
  switch (action) {
    case "init": {
      const recovery = [];
      const revision=revisionName;
      for (const file of fs
        .readdirSync(cache)
        .filter((x) => x.endsWith(".json") && revision.test(x.slice(0,-5)))) {
        const f = path.join(cache, file);
        if ([...states.values()].some((t) => t.temp.has(f))) continue;
        try {
          if(!fs.lstatSync(f).isFile() || fs.statSync(f).size>16384)continue;
          const r = JSON.parse(fs.readFileSync(f));
          if (typeof r.name==="string" && path.dirname(r.src) === cache &&
              revision.test(path.basename(r.src)) && fs.lstatSync(r.src).isFile() &&
              ![...states.values()].some(t=>t.temp.has(r.src))) {
            grant(r.src);
            temp.add(f);
            temp.add(r.src);
            recovery.push({ name:r.name,src:r.src,file:f });
          }
        } catch {}
      }
      const p = prefs();
      for (const r of p.recent || []) if (ext(r.path) === "pdf") grant(r.path);
      return { prefs: p, paths: s.paths, recovery };
    }
    case "versions":
      return storage.versions(read(data));
    case "restore": {
      const dest=unique();
      await storage.restore(read(data.path),data.id,dest);
      temp.add(dest);
      return grant(dest);
    }
    case "clearVersions": return storage.clear();
    case "mark": {
      if(data.op==="save" && data.value.path){
        const file=read(data.value.path);
        check(["png","bmp","jpg","jpeg","webp"].includes(ext(file)));
        check((await io.stat(file)).size<3500000,"Choose a signature smaller than 3 MB.");
        data.value.data="data:image/"+(ext(file)==="jpg"?"jpeg":ext(file))+";base64,"+(await io.readFile(file)).toString("base64");
      }
      return storage.mark(data.op,data.value);
    }
    case "prefs":
      if(data.recent) for(const row of data.recent) check(grants.has(row.path)||prefs().recent?.some(r=>r.path===row.path));
      if(data.conversions)for(const row of data.conversions)check(writes.has(row.path)||prefs().conversions?.some(r=>r.path===row.path));
      if(data.folder) check(data.folder===s.folder || data.folder===prefs().folder);
      write(profile, { ...prefs(), ...data });
      return;
    case "version":
      return app.getVersion();
    case "updates":
      return require("./updates.cjs").checkForUpdates(win, states);
    case "dirty":
      s.dirty = data;
      return;
    case "shutdown":
      s.dirty = false;
      stop(s);
      win.close();
      return;
    case "full":
      win.setFullScreen(data ?? !win.isFullScreen());
      return;
    case "scale":
      win.webContents.setZoomFactor(Math.min(2, Math.max(1, data)));
      return;
    case "window":
      windowFor(data ? [read(data)] : []);
      return;
    case "link":
      if (
        /^https?:\/\//i.test(data) &&
        dialog.showMessageBoxSync(win, {
          message: "Open this link in your browser?",
          detail: data,
          buttons: ["Cancel", "Open"],
          cancelId: 0,
        }) === 1
      )
        await shell.openExternal(data);
      return;
    case "drop":
      return data.filter((p) => p && input.includes(ext(p))).map(grant);
    case "pick": {
      const extensions =
        data.kind === "image"
          ? ["jpg", "jpeg", "png", "bmp", "webp"]
          : data.kind === "cert"
            ? ["pfx", "p12"]
            : data.kind === "all"
              ? input
              : data.kind === "json"
                ? ["json"]
                : ["pdf"];
      const r = await dialog.showOpenDialog(win, {
        properties: ["openFile", ...(data.multi ? ["multiSelections"] : [])],
        filters: [
          {
            name:
              data.kind === "all"
                ? "Supported documents"
                : extensions.join(", ").toUpperCase(),
            extensions,
          },
        ],
      });
      return r.filePaths.filter((f) => extensions.includes(ext(f))).map(f=>{
        if(data.kind!=="cert")return grant(f);
        s.certificates.add(f);
        return f;
      });
    }
    case "folder": {
      const folder = (
        await dialog.showOpenDialog(win, {
          properties: ["openDirectory", "createDirectory"],
        })
      ).filePaths[0];
      if (folder) s.folder = folder;
      return folder;
    }
    case "target": {
      const suffix = check(output.includes(data.ext)) && data.ext;
      const base = path.basename(data.name).replace(/[<>:"|?*]/g, "_");
      const file =
        data.batch && s.folder
          ? available(s.folder, base, suffix)
          : (
              await dialog.showSaveDialog(win, {
                defaultPath: path.join(
                  prefs().folder || app.getPath("documents"),
                  base + "." + suffix,
                ),
                filters: [{ name: suffix.toUpperCase(), extensions: [suffix] }],
              })
            ).filePath;
      if (!file) return;
      check(ext(file) === suffix, "Please use the selected file extension.");
      s.writeStamps.set(file,await stampOrMissing(file));
      writes.add(file);
      return file;
    }
    case "read": {
      const file = read(data);
      const bytes=await io.readFile(file);
      if (!temp.has(file) && ext(file) === "pdf" && !s.stamps.has(file))
        s.stamps.set(file,await stamp(file,bytes));
      return bytes;
    }
    case "size":
      return (await io.stat(read(data))).size;
    case "reveal":
      shell.showItemInFolder(
        (prefs().conversions || []).some((c) => c.path === data)
          ? data
          : read(data),
      );
      return;
    case "openResult":
      return shell.openPath(writable(data));
    case "revision": {
      check(ext(read(data))==="pdf");
      const dest = unique();
      await io.copyFile(read(data), dest);
      temp.add(dest);
      return grant(dest);
    }
    case "recover": {
      const file = data.file || unique() + ".json";
      if (data.file) check(temp.has(file) && file.endsWith(".json"));
      if (data.src) {
        check(temp.has(data.src) && ext(data.src)==="pdf" && typeof data.name==="string");
        write(file, { src: data.src, name: data.name });
        temp.add(file);
      } else {
        await io.rm(file, { force: true });
        temp.delete(file);
      }
      return file;
    }
    case "save": {
      const { src, dest } = data;
      check(
        writes.has(dest) ||
          (grants.has(dest) && s.stamps.has(dest) && ext(dest) === "pdf" && !temp.has(dest)),
      );
      if (s.stamps.has(dest)) {
        if (s.stamps.get(dest) !== await stampOrMissing(dest))
          throw Error(
            "This file changed outside Aurex. Save as a new file to keep both versions.",
          );
      }
      const expectedDestination=await checkDestination(dest);
      const tmp = dest + "." + randomUUID() + ".tmp";
      try {
        if (src) {
          check(ext(read(src))==="pdf" && ext(dest)==="pdf");
          await io.copyFile(src, tmp,fs.constants.COPYFILE_EXCL);
        }
        else {
          check(["txt", "json", "csv"].includes(ext(dest)));
          await io.writeFile(tmp, data.text, "utf8");
        }
        if (ext(dest)==="pdf" && prefs().keepVersions) await storage.backup(dest);
        if(expectedDestination!==await stampOrMissing(dest))
          throw Error("The destination changed outside Aurex. Choose the destination again.");
        await io.rename(tmp, dest);
        if(ext(dest)==="pdf")s.stamps.set(dest,await stamp(dest));
        if(writes.has(dest))s.writeStamps.set(dest,await stamp(dest));
        return grant(dest);
      } finally {
        await io.rm(tmp, { force: true });
      }
    }
    case "release": {
      for (const file of data)
        if (temp.has(file) && ext(file) === "pdf") {
          await io.rm(file, { force: true }).catch(() => {});
          temp.delete(file);
          grants.delete(file);
        }
      for (const file of data) s.stamps.delete(file);
      return;
    }
    case "cancel":
      stop(s);
      return;
    case "run": {
      const { src, q, dest } = data;
      if (src) read(src);
      if (q.path) read(q.path);
      if (q.paths) q.paths.forEach(read);
      if (q.certificate) check(q.action==="sign" && s.certificates.has(q.certificate));
      const inputs = new Map();
      for (const file of new Set([src,q.path,q.certificate,...(q.paths || [])].filter(Boolean))) {
        if(!temp.has(file)) {
          const current=await stamp(file);
          if(s.stamps.has(file) && current!==s.stamps.get(file))
            throw Error("The source changed outside Aurex. Close and reopen it before processing.");
          inputs.set(file,current);
        }
      }
      const query = [
        "inspect",
        "inspectObjects",
        "formList","formDetect","formCheck","formatSupport","scanners","assistant","assistantSupport",
        "information",
        "compare",
        "sensitive",
        "verify",
        "comments",
        "blanks",
        "fieldData",
      ].includes(q.action);
      let expectedDestination=null;
      if (dest) {
        writable(dest);
        expectedDestination=await checkDestination(dest);
        check(
          dest.toLowerCase() !== src?.toLowerCase(),
          "Choose a different file to keep the original.",
        );
      }
      const tmp = query
        ? ""
        : dest
          ? path.join(path.dirname(dest), randomUUID() + "." + ext(dest))
          : unique();
      const stage=path.join(cache,"operation-"+randomUUID());
      const staged=new Map();
      const stagedOutput=dest&&!query?path.join(stage,"output."+ext(dest)):tmp;
      try {
        await io.mkdir(stage);
        for(const [file,original] of inputs) {
          const subfolder=path.join(stage,"input-"+staged.size);
          await io.mkdir(subfolder);
          const copy=path.join(subfolder,path.basename(file));
          await io.copyFile(file,copy,fs.constants.COPYFILE_EXCL);
          const copiedStamp=await stamp(copy);
          if(copiedStamp.split("/").at(-1)!==original.split("/").at(-1))
            throw Error("An input file changed during copying. Open it again.");
          staged.set(file,copy);
        }
        const inputPath=file=>staged.get(file)||file;
        const request={...q};
        if(q.path)request.path=inputPath(q.path);
        if(q.paths)request.paths=q.paths.map(inputPath);
        if(q.certificate)request.certificate=inputPath(q.certificate);
        const result = await worker(s, { src: src ? inputPath(src) : "", dest: stagedOutput, q:request });
        for(const [file,original] of inputs) {
          if(original!==await stampOrMissing(file))
            throw Error("An input file changed while Aurex was processing it. Reopen it and try again.");
        }
        if (query) return { result };
        const size = (await io.stat(stagedOutput)).size;
        check(size, "Empty output.");
        if (dest) {
          await io.copyFile(stagedOutput,tmp,fs.constants.COPYFILE_EXCL);
          if(expectedDestination!==await stampOrMissing(dest))
            throw Error("The destination changed outside Aurex. Choose the destination again.");
          await io.rename(tmp, dest);
          s.writeStamps.set(dest,await stamp(dest));
        }
        else temp.add(tmp);
        return { result, src: grant(dest || tmp), size };
      } catch (e) {
        if (tmp) await io.rm(tmp, { force: true }).catch(() => {});
        throw e;
      } finally {
        await io.rm(stage,{recursive:true,force:true,maxRetries:3,retryDelay:100}).catch(()=>{});
      }
    }
    case "print":
      return new Promise((resolve) =>
        win.webContents.print(
          { silent: false, printBackground: true },
          (ok, reason) => resolve(ok ? "" : reason),
        ),
      );
    default:
      throw Error("Unknown command");
  }
});
function pdfArguments(args) {
  return args.filter(p => path.isAbsolute(p) && ext(p) === "pdf" && fs.existsSync(p));
}
const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();
else {
  app.on("second-instance", (_, args) => {
    app.whenReady().then(() => {
      const files = pdfArguments(args);
      if (files.length) windowFor(files);
      else {
        const existing = BrowserWindow.getAllWindows()[0];
        if (existing) { if (existing.isMinimized()) existing.restore(); existing.focus(); }
        else windowFor();
      }
    });
  });
  app.whenReady().then(() => {
  cache = path.join(app.getPath("userData"), "Revisions");
  profile = path.join(app.getPath("userData"), "preferences.json");
  fs.mkdirSync(cache, { recursive: true });
  cleanOrphanRevisions(cache);
  session.defaultSession.setPermissionRequestHandler((_, __, cb) => cb(false));
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ["http://*/*", "https://*/*"] },
    (_, cb) => cb({ cancel: true }),
  );
  windowFor(pdfArguments(process.argv.slice(app.isPackaged ? 1 : 2)));
  });
}
app.on("window-all-closed", () => app.quit());
