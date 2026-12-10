import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const leaseMs = 100_000;
const gestureMs = 3000;
const typingMs = 1100;
const presentationMs = 50_000;
const tokenBytes = 24;
const authLength = 7 + 32;
const actions = new Set(["start", "stop", "heartbeat", "activity", "typing", "presentation"]);

function readOrCreateKey(directory) {
  const path = join(directory, "chrome-key");
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const key = randomBytes(tokenBytes).toString("base64url");
  try {
    writeFileSync(path, key, { flag: "wx", mode: 0o600 });
    return key;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return readFileSync(path, "utf8");
  }
}

export function attachBrowserActivity(server, { stateDirectory, publish, initialize, localHost, sameOrigin }) {
  let key;
  let session;
  const active = (now) => session && now - session.seen < leaseMs;

  server.middlewares.use("/api/browser-garden", async (request, response) => {
    function reply(status, body) {
      response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify(body));
    }

    if (!localHost(request)) return reply(403, {});
    if (request.method === "GET") {
      const fetchSite = request.headers["sec-fetch-site"];
      if ((fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") ||
          (request.headers.origin && !sameOrigin(request))) return reply(403, {});
      try {
        key ??= readOrCreateKey(stateDirectory);
        const watching = Boolean(active(Date.now()));
        return reply(200, { key, active: watching, lastSignal: watching ? session.lastSignal : undefined });
      } catch {
        return reply(503, { message: "The connection code could not be saved. Check write access to .covert-garden." });
      }
    }

    const provided = Buffer.from(request.headers.authorization ?? "");
    if (!key && provided.length === authLength) {
      try {
        key = readFileSync(join(stateDirectory, "chrome-key"), "utf8");
      } catch {
        // A connection code has not been created yet.
      }
    }
    const expected = Buffer.from(`Bearer ${key}`);
    if (request.method !== "POST" || !key || provided.length !== expected.length ||
        !timingSafeEqual(provided, expected) || request.headers["content-type"] !== "application/json") {
      return reply(403, { message: "Copy the connection code from Monitoring again." });
    }

    let body;
    try {
      let json = "";
      for await (const chunk of request) {
        json += chunk;
        if (json.length > 1024) return reply(413, {});
      }
      body = JSON.parse(json);
    } catch {
      return reply(400, {});
    }
    const { action, id } = body ?? {};
    if (!actions.has(action) || typeof id !== "string" || !/^[\da-f-]{36}$/i.test(id)) return reply(400, {});
    const now = Date.now();
    try {
      if (action === "start") {
        initialize();
        if (session?.id !== id) {
          session = { id, seen: now, lastPointer: -Infinity, lastTyping: -Infinity, lastPresentation: -Infinity };
        }
        session.seen = now;
        return reply(200, {});
      }
      if (action === "stop") {
        if (session?.id === id) session = undefined;
        return reply(200, {});
      }
      if (!active(now)) return reply(409, {});
      if (session.id !== id) return reply(423, { message: "Another Chrome session is watching." });
      session.seen = now;
      if (action === "heartbeat") return reply(200, {});

      const presenting = action === "presentation";
      const [lastSignalTime, interval] = presenting ? ["lastPresentation", presentationMs]
        : action === "typing" ? ["lastTyping", typingMs] : ["lastPointer", gestureMs];
      if (now - session[lastSignalTime] < interval) return reply(200, {});
      publish([{ kind: action === "typing" ? "typing" : "activity", at: now }]);
      session[lastSignalTime] = now;
      session.lastSignal = action;
      return reply(200, {});
    } catch (error) {
      return reply(503, { message: error.message });
    }
  });
}
