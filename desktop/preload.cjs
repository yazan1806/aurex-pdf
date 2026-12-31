const { contextBridge, ipcRenderer, webUtils } = require("electron");
contextBridge.exposeInMainWorld("aurex", {
  call: (action, data) =>
    action === "drop"
      ? Promise.reject(Error("Use a file drop"))
      : ipcRenderer.invoke("aurex", action, data),
  drop: (files) =>
    ipcRenderer.invoke(
      "aurex",
      "drop",
      files.map((f) => webUtils.getPathForFile(f)),
    ),
  watch: (fn) => {
    const h = (_, data) => fn(data);
    ipcRenderer.on("signal", h);
    return () => ipcRenderer.removeListener("signal", h);
  },
});
