import { execFileSync } from "node:child_process";
import { join } from "node:path";

export default function setup() {
  execFileSync("bun", [join(import.meta.dirname, "prepare-database.ts")], { stdio: "inherit" });
}
