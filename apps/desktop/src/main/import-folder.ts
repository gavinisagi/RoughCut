import { constants } from "node:fs";
import { access, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, isAbsolute, join } from "node:path";

export async function lastImportFolder(userData: string): Promise<string | undefined> {
  try {
    const folder = await readFile(join(userData, "last-import-folder"), "utf8");
    if (!isAbsolute(folder) || !(await stat(folder)).isDirectory()) return undefined;
    await access(folder, constants.R_OK | constants.X_OK);
    return folder;
  } catch {
    return undefined;
  }
}

export async function rememberImport(userData: string, file: string): Promise<void> {
  const target = join(userData, "last-import-folder");
  const temp = target + "." + randomUUID();
  try {
    await writeFile(temp, dirname(file), { mode: 0o600, flag: "wx" });
    await rename(temp, target);
  } catch {
    // Selecting a file still succeeds if local preferences cannot be written.
    await rm(temp, { force: true }).catch(() => undefined);
  }
}
