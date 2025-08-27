import { execSync } from "child_process";
import { existsSync, mkdirSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";

const artifactsFolder = resolve(fileURLToPath(import.meta.url), "../../../.artifacts");
if (!existsSync(artifactsFolder)) {
  mkdirSync(artifactsFolder);
}

execSync(`npm pack --pack-destination ${artifactsFolder}`);
