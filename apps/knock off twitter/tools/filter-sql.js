// Copies the word pattern from filter.js into supabase-setup.sql.
import { readFileSync, writeFileSync } from 'node:fs';
import { PATTERN } from '../filter.js';
const file = new URL('../supabase-setup.sql', import.meta.url);
writeFileSync(file, readFileSync(file, 'utf8').replace(/(-- filter:start\n)[^]*?(\s*-- filter:end)/, (_, a, b) => `${a}    ~ '${PATTERN}'${b}`));
