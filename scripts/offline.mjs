import { readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";

// Turn the static Vite build into a self-contained file for file:// and sharing.
const mime = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

function embedded(path) {
  const type = mime[extname(path)];
  if (!type) throw new Error("Unknown asset " + path);
  return "data:" + type + ";base64," + readFileSync("dist" + path, "base64");
}

function inlineStyle(_, path) {
  const style = readFileSync("dist" + path, "utf8").replace(
    /url\(["']?(\/[^"')]+)["']?\)/g,
    (_, url) => "url(" + embedded(url) + ")",
  );
  return "<style>" + style + "</style>";
}

const licenses = ["Cormorant-Garamond", "Onest"]
  .map((name) => readFileSync("dist/" + name + "-LICENSE.txt", "utf8"))
  .join("\n");
const html = readFileSync("dist/index.html", "utf8")
  .replace(/<link rel="preload"[^>]*>/, "")
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, inlineStyle)
  .replace(/<script [^>]*src="([^"]+)"[^>]*><\/script>/, (_, path) => {
    const script = readFileSync("dist" + path, "utf8");
    return (
      '<script type="module">' +
      script.replace(/<\/script/gi, "<\\/script") +
      "</script>"
    );
  })
  .replace(
    /"(\/(?:globe\.webp|star\.svg))"/g,
    (_, path) => '"' + embedded(path) + '"',
  )
  .replace("</html>", () => "<!--\n" + licenses + "\n-->\n</html>");

writeFileSync("dist/wish-globe.html", html);
