import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lerAreas, type Area } from "../../src/core/entradas.js";

let areas: Area[] | null = null;
/** Lugares grandes e suas entradas, lidos na primeira busca e guardados na memória da função. */
export const areasDeSP = (): Area[] => (areas ??= lerAreas(readFileSync(join(process.cwd(), "api/_dados/entradas.txt"), "utf8")));
