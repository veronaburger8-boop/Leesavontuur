// Klankavontuur's app details, so it installs as its own app with its own icon.
export function GET() {
  return Response.json(
    {
      id: "/?app=klankavontuur",
      name: "Klankavontuur",
      short_name: "Klankavontuur",
      description: "Speel met klanke, letters en woorde. Play with sounds, letters and words.",
      lang: "af",
      start_url: "/speel",
      scope: "/",
      display: "standalone",
      orientation: "any",
      background_color: "#fff6e3",
      theme_color: "#d6ecf8",
      categories: ["education", "kids"],
      icons: [
        { src: "/klank/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/klank/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/klank/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
