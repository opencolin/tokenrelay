// Vercel Routing Middleware: reports AI-agent visits to Lightsage.
//
// The site ships as Build Output API files, so Vercel does not pick this file
// up by itself. scripts/add-agent-tracking.mjs bundles it into
// .vercel/output/functions/_middleware.func and adds the route that calls it.
//
// Without LIGHTSAGE_API_KEY in the Vercel project it does nothing.
import { withAgentTracking } from "@lightsage/agent-tracker/vercel";

type Context = { waitUntil: (promise: Promise<unknown>) => void };

// Tells Vercel to carry on to the page or file that was asked for.
const next = () => new Response(null, { headers: { "x-middleware-next": "1" } });

export default async function middleware(request: Request, context: Context): Promise<Response> {
  const apiKey = process.env.LIGHTSAGE_API_KEY;
  if (!apiKey) return next();
  try {
    const tracked = withAgentTracking({ apiKey }, next);
    return (await tracked(request, context)) ?? next();
  } catch {
    // Tracking must never take the site down.
    return next();
  }
}
