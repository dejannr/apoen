import { db } from '../src/server/db';
import { ensureSeedMap } from '../src/server/seed-map';

ensureSeedMap(db)
  .then((map) => console.log(`Published map v${map.version}: ${map.territories.length} territories.`))
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => db.$disconnect());
