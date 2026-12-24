import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lerRuas, type Rua } from "../../src/core/ruas.js";

let ruas: Rua[] | null = null;
/** Lê o arquivo na primeira busca e guarda na memória da função. */
export const ruasDeSP = (): Rua[] => (ruas ??= lerRuas(readFileSync(join(process.cwd(), "api/_dados/ruas.txt"), "utf8")));
