// The solution carries the portable app configuration. The CLI binds its
// working copy to a developer's environment when the application is pushed.
import { copyFile, readFile, readdir, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const apps = fileURLToPath(new URL("../../solution/Vox/src/CanvasApps/", import.meta.url));
const local = fileURLToPath(new URL("../power.config.json", import.meta.url));
const packages = (await readdir(apps)).filter(name => name.endsWith("_CodeAppPackages"));
if (packages.length !== 1) throw Error("Expected one Vox code app");
const synced = join(apps, packages[0], ".pa", "power.config.json");
const read = async path => JSON.parse(await readFile(path, "utf8"));
const zero = "00000000-0000-0000-0000-000000000000";
const portable = config => ({ ...config, appId: zero, environmentId: zero });
const config = await read(synced);

if (process.argv.includes("--sync")) {
  await writeFile(synced, JSON.stringify(portable(config), null, 2) + "\n");
} else if (!isDeepStrictEqual(config, portable(config))) {
  throw Error("The synced solution has local bindings. Run node codeapp/scripts/power-config.mjs --sync");
} else if (process.argv.includes("--check")) {
  if (!isDeepStrictEqual(portable(await read(local)), config)) {
    throw Error("Code app metadata changed. Push and sync the solution before packaging.");
  }
} else {
  try {
    await copyFile(synced, local, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}
