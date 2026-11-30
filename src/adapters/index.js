// App-side adapter registration: import this module for the side effect of
// registering every available adapter. Types without an adapter here stay
// read-only via the registry's interactivity rule.

import { registerAdapter } from "./registry.js";
import { flowchartAdapter } from "./flowchart.js";
import { sequenceAdapter } from "./sequence.js";
import { classAdapter } from "./class.js";
import { stateAdapter } from "./state.js";
import { erAdapter } from "./er.js";
import { blockAdapter } from "./block.js";
import { gitgraphReadOnlyAdapter } from "./gitgraph-read-only.js";

registerAdapter(flowchartAdapter);
registerAdapter(sequenceAdapter);
registerAdapter(classAdapter);
registerAdapter(stateAdapter);
registerAdapter(erAdapter);
registerAdapter(blockAdapter);
registerAdapter(gitgraphReadOnlyAdapter);
