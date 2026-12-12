// Cloudflare Worker entry: sends phace.ca to www.phace.ca (a Vercel domain setting
// before the move), then hands every other request to the OpenNext-built app.
import app from "./.open-next/worker.js";

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";

export default {
	async fetch(request, env, ctx) {
		const url = new URL(request.url);
		if (url.hostname === "phace.ca") {
			url.hostname = "www.phace.ca";
			return Response.redirect(url.toString(), 307);
		}
		return app.fetch(request, env, ctx);
	},
};
