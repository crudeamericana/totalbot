export type Service =
  "vercel" | "github" | "neon" | "upstash" | "composio" | "photon";

export const services: Record<
  Service,
  { label: string; baseUrl: string; statusPage: string }
> = {
  vercel: {
    label: "Vercel",
    baseUrl: "https://api.vercel.com",
    statusPage: "https://www.vercel-status.com",
  },
  github: {
    label: "GitHub",
    baseUrl: "https://api.github.com",
    statusPage: "https://www.githubstatus.com",
  },
  neon: {
    label: "Neon",
    baseUrl: "https://console.neon.tech",
    statusPage: "https://neonstatus.com",
  },
  upstash: {
    label: "Upstash",
    baseUrl: "https://api.upstash.com",
    statusPage: "https://status.upstash.com",
  },
  composio: {
    label: "Composio",
    baseUrl: "https://backend.composio.dev",
    statusPage: "https://status.composio.dev",
  },
  photon: {
    label: "Photon",
    baseUrl: "https://api.photon.codes",
    statusPage: "https://status.photon.codes",
  },
};
