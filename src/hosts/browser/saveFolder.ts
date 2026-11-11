// =====================================================================
// SAVING FILES DIRECTLY TO THE WORKLOAD PLANNER FOLDER
// =====================================================================
// When saving changes to the Ward Directory, Critical Medicines list, or
// another list:
// - In Microsoft Edge and Google Chrome (which support showDirectoryPicker),
//   the tool asks the user once to pick the Workload Planner folder,
//   checks that the chosen folder actually contains this HTML file
//   (folderProblem), remembers that folder in browser storage
//   (folderStore / IndexedDB), and writes the updated files straight
//   into the folder so everyone sharing the folder gets the update.
// - In other browsers (such as Firefox or Safari), it falls back to
//   downloading the file into the user's Downloads folder and prompts
//   them to move it into the Workload Planner folder.

// The File System Access API (Edge and Chrome only)
interface DirHandle {
  name: string;
  getFileHandle(
    name: string,
    opts?: { create: boolean },
  ): Promise<{
    name: string;
    createWritable(): Promise<{
      write(data: string | Uint8Array): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
  queryPermission(opts: { mode: string }): Promise<string>;
  requestPermission(opts: { mode: string }): Promise<string>;
}
type PickerWindow = Window & {
  showDirectoryPicker?(opts: { id: string; mode: string }): Promise<DirHandle>;
};
const picker = () => (window as PickerWindow).showDirectoryPicker;
export const canChooseFolder = (): boolean => !!picker();

const PAGE_FILE =
  decodeURIComponent(location.pathname.split("/").pop() || "") ||
  "Workload Planner.html";
const PAGE_DIR = decodeURIComponent(
  location.pathname.split("/").slice(-2, -1)[0] || "",
);
function folderStore(op: boolean, value?: DirHandle | null): Promise<unknown> {
  return new Promise((res, rej) => {
    const open = indexedDB.open("workloadPlanner", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("kv", op ? "readwrite" : "readonly");
      const req = op
        ? tx.objectStore("kv").put(value, "folder")
        : tx.objectStore("kv").get("folder");
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    };
  });
}
// Problem with a folder as the save folder, or "" if it's fine
async function folderProblem(dir: DirHandle): Promise<string> {
  try {
    await dir.getFileHandle(PAGE_FILE);
  } catch (_) {
    return `the folder "${dir.name}" doesn't contain "${PAGE_FILE}". Choose the Workload Planner folder (the one this page was opened from${PAGE_DIR && !/:$/.test(PAGE_DIR) ? `, "${PAGE_DIR}"` : ""}).`;
  }
  return PAGE_DIR && !/:$/.test(PAGE_DIR) && dir.name !== PAGE_DIR
    ? `the folder "${dir.name}" isn't the folder this page was opened from ("${PAGE_DIR}"). Choose that folder.`
    : "";
}
export async function chooseFolder(): Promise<DirHandle> {
  const dir = await (picker() as NonNullable<ReturnType<typeof picker>>)({
    id: "workloadPlanner",
    mode: "readwrite",
  });
  const problem = await folderProblem(dir);
  if (problem) throw new Error(problem);
  await folderStore(true, dir).catch(() => {});
  return dir;
}
// The remembered folder (asking for permission again if needed), or a
// newly chosen one
async function saveFolder(): Promise<DirHandle> {
  let dir: DirHandle | null = null;
  try {
    dir = (await folderStore(false)) as DirHandle | null;
  } catch (_) {
    // No remembered folder
  }
  if (dir) {
    const opts = { mode: "readwrite" };
    const ok =
      (await dir.queryPermission(opts)) === "granted" ||
      (await dir.requestPermission(opts)) === "granted";
    if (ok && !(await folderProblem(dir))) return dir;
    // Moved, renamed or permission refused: forget it
    if (ok) await folderStore(true, null).catch(() => {});
  }
  return chooseFolder();
}

export async function saveFile(
  name: string,
  text: string | Uint8Array,
  type = "text/javascript",
): Promise<{ ok: boolean; text: string }> {
  if (picker()) {
    const dir = await saveFolder();
    const h = await dir.getFileHandle(name, { create: true });
    const w = await h.createWritable();
    await w.write(text);
    await w.close();
    return {
      ok: true,
      text: `Saved "${name}" in the "${dir.name}" folder; others see the changes when they next open the planner.`,
    };
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text as BlobPart], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return {
    ok: false,
    text: `Downloaded "${name}". Move it into the Workload Planner folder, replacing the old file.`,
  };
}
