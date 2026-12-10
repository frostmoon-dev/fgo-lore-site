import { relay } from "../lib/relay.js";

// POST /api/search -> {baseUrl}/tools/search (DeepSeek's web search).
// Used to build a character's canon sheet; the key comes with the request.
export default { fetch: (request) => relay(request, "tools/search") };
