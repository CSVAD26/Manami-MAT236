export const sites = {
  overleaf: { origin: "https://*.overleaf.com/*", pattern: "https://*.overleaf.com/project/*" },
  slides: { origin: "https://docs.google.com/*", pattern: "https://docs.google.com/presentation/*" },
  sheets: { origin: "https://docs.google.com/*", pattern: "https://docs.google.com/spreadsheets/*" },
  acm: { origin: "https://dl.acm.org/*", pattern: "https://dl.acm.org/*" }
};

export function siteFor(address) {
  if (!address) return;
  const url = new URL(address);
  if (url.protocol !== "https:") return;
  if ((url.hostname === "overleaf.com" || url.hostname.endsWith(".overleaf.com")) &&
      url.pathname.startsWith("/project/")) return "overleaf";
  if (url.hostname === "docs.google.com") {
    if (url.pathname.startsWith("/presentation/")) return "slides";
    if (url.pathname.startsWith("/spreadsheets/")) return "sheets";
  }
  if (url.hostname === "dl.acm.org") return "acm";
}

export function isSlideshow(address) {
  return /^\/presentation\/(?:u\/\d+\/)?d\/(?:e\/)?[^/]+\/present(?:\/|$)/.test(new URL(address).pathname);
}

export function parseConnection(code) {
  const match = /^(http:\/\/127\.0\.0\.1(?::[0-9]{1,5})?)\|([a-zA-Z0-9_-]{32})$/.exec(code.trim());
  if (!match) throw new Error("Paste the connection code from the Monitoring app.");
  return { origin: new URL(match[1]).origin, key: match[2] };
}
