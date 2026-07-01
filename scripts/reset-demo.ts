import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createInitialDemoState } from "../src/domain/seed";

const outputPath = resolve("data/demo-state.json");
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(createInitialDemoState(), null, 2)}\n`, "utf-8");
console.log(`Reset demo data at ${outputPath}`);
