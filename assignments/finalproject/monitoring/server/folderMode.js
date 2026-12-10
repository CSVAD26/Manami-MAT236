import { randomInt } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { WebSocketServer } from "ws";
import { attachBrowserActivity } from "./browserActivity.js";
import { watchFolder } from "./folderWatcher.js";
import { isWorkSignal } from "../shared/workRhythm.js";

const inactiveMs = 5 * 60 * 1000;
const growthTypes = new Set(["bud", "stem", "branch", "bloom", "alternative"]);

function openJournal(directory) {
  const file = join(directory, "garden.json");
  let state = { version: 1, seed: randomInt(2 ** 32), events: [] };
  let loadError;
  let persisted = false;
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    if (saved.version !== 1 || !Number.isInteger(saved.seed) || !Array.isArray(saved.events)
      || !saved.events.every((event) => growthTypes.has(event) || isWorkSignal(event))) {
      throw new Error("Unknown garden format");
    }
    state = saved;
    persisted = true;
  } catch (error) {
    if (error.code !== "ENOENT") loadError = "The saved garden could not be restored. Check .covert-garden/garden.json.";
  }

  return {
    get state() { return state; },
    get error() { return loadError; },
    append(events) {
      if (!events.length && persisted) return;
      const next = { ...state, events: [...state.events, ...events] };
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const temporary = join(directory, "garden.json.tmp");
      writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
      renameSync(temporary, file);
      state = next;
      persisted = true;
    }
  };
}

function attachFolderMode(server, stateDirectory) {
  const journal = openJournal(stateDirectory);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  let monitoring;
  let starting = false;
  let closed = false;
  let message = journal.error || "";
  let lastActivity;
  const updates = new Map();

  function stop() {
    monitoring?.close();
    monitoring = null;
    updates.clear();
  }

  function track(changes) {
    const now = Date.now();
    const growth = new Set();
    for (const { type, path } of changes) {
      if (type === "update") {
        const count = ((updates.get(path) ?? 0) + 1) % 3;
        updates.set(path, count);
        growth.add(count === 0 ? "branch" : "stem");
      } else {
        updates.delete(path);
        growth.add(type === "create" ? "bud" : "alternative");
      }
    }
    if (now - lastActivity >= inactiveMs) growth.add("bloom");
    lastActivity = now;
    // A burst can add one structural gesture and a returning bloom.
    const structural = ["alternative", "bud", "branch", "stem"].find((type) => growth.has(type));
    const events = [structural];
    if (growth.has("bloom")) events.push("bloom");
    try {
      publish(events.map((growth) => ({ kind: "folder", at: now, growth })));
    } catch (error) {
      stop();
      message = error.message;
    }
  }

  function initializeGarden(events = []) {
    if (journal.error) throw new Error(journal.error);
    try {
      journal.append(events);
    } catch {
      throw new Error("The garden could not be saved. Check write access to .covert-garden.");
    }
  }

  function publish(events) {
    const offset = journal.state.events.length;
    initializeGarden(events);
    const payload = JSON.stringify({ offset, events });
    for (const socket of sockets.clients) {
      if (socket.readyState === 1) socket.send(payload);
    }
  }

  const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
  function localHost(request) {
    try {
      return loopbackHosts.has(new URL(`http://${request.headers.host}`).hostname);
    } catch {
      return false;
    }
  }

  function sameOrigin(request) {
    return localHost(request) && request.headers.origin === `http://${request.headers.host}`;
  }

  function upgrade(request, socket, head) {
    if (request.url !== "/api/folder-garden/events") return;
    if (!sameOrigin(request)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(request, socket, head, (client) => {
      client.on("error", () => client.terminate());
      client.send(JSON.stringify(journal.state));
    });
  }

  server.httpServer.on("upgrade", upgrade);
  server.httpServer.once("close", () => {
    closed = true;
    stop();
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
  });

  server.middlewares.use((request, response, next) => {
    const route = /^\/garden(\?.*)?$/.exec(request.url);
    if (!route) return next();
    response.writeHead(302, { Location: `/garden/${route[1] ?? ""}` });
    response.end();
  });

  attachBrowserActivity(server, {
    stateDirectory, publish, initialize: initializeGarden, localHost, sameOrigin
  });

  server.middlewares.use("/api/folder-garden", async (request, response) => {
    const reply = (status, body) => {
      response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify(body));
    };
    const status = () => ({ folder: monitoring?.root ?? null, message, starting });
    if (!localHost(request)) return reply(403, { message: "Use the local app address." });
    if (request.method === "GET") return reply(200, status());
    if (request.method !== "POST" || !sameOrigin(request) ||
        request.headers["content-type"] !== "application/json") {
      return reply(403, { message: "Use the local folder controls." });
    }
    if (starting) return reply(409, { message: "Monitoring is starting." });
    let input;
    try {
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 8192) {
          reply(413, { message: "The folder path is too long." });
          return;
        }
      }
      input = JSON.parse(body);
    } catch {
      return reply(400, { message: "The folder request could not be read." });
    }
    if (starting) return reply(409, { message: "Monitoring is starting." });
    if (input?.action === "stop") {
      stop();
      message = journal.error || "";
      return reply(200, status());
    }
    if (input?.action !== "start" || typeof input.path !== "string" || !input.path) {
      return reply(400, { message: "Enter the path to a folder." });
    }
    if (journal.error) return reply(409, status());
    if (monitoring) return reply(409, { ...status(), message: "Stop monitoring before choosing another folder." });
    starting = true;
    try {
      const watcher = await watchFolder(input.path, track, () => {
        stop();
        message = "Monitoring stopped because the folder became unavailable.";
      });
      try {
        initializeGarden();
      } catch (error) {
        watcher.close();
        throw error;
      }
      if (closed) watcher.close();
      else monitoring = watcher;
      lastActivity = Date.now();
      message = "";
    } catch (error) {
      const detail = error.code ? "The folder could not be opened. Check its path and permissions." : error.message;
      message = detail;
      return reply(400, { ...status(), starting: false });
    } finally {
      starting = false;
    }
    reply(200, status());
  });
}

export function folderMode(stateDirectory) {
  return {
    name: "covert-garden-folder-mode",
    configureServer: (server) => attachFolderMode(server, stateDirectory),
    configurePreviewServer: (server) => attachFolderMode(server, stateDirectory)
  };
}
