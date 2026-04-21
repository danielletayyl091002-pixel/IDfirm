import "dotenv/config";
import { countMaterials } from "@/lib/db/queries/materials";
import { countLabor } from "@/lib/db/queries/labor";
import { FIRM_A, FIRM_B } from "./seed";

async function main() {
  for (const [label, id] of [["FIRM_A", FIRM_A], ["FIRM_B", FIRM_B]] as const) {
    const mats = await countMaterials(id);
    const labor = await countLabor(id);
    console.log(`${label} (${id}): materials=${mats}  labor_rates=${labor}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });
