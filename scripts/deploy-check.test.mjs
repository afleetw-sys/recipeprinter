import { describe, expect, it } from "vitest";
import { buildScriptsIn, checkDeploy } from "./deploy-check.mjs";

const PRINT_HTML = `<!DOCTYPE html><html><head>
<script src="/_next/static/chunks/webpack-1.js" async=""></script>
<script src="/_next/static/chunks/app/print/page-2.js?dpl=dpl_x&amp;v=1" async=""></script>
<script src="https://www.googletagmanager.com/gtag/js"></script>
<script>self.__next_f=[]</script>
<script src="/_next/static/chunks/webpack-1.js" async=""></script>
</head><body></body></html>`;

function site(overrides = {}) {
  return async (url) => {
    const path = new URL(url).pathname + new URL(url).search;
    if (path in overrides) return overrides[path];
    if (path.startsWith("/_next/static/")) {
      return new Response("1", { status: 200, headers: { "content-type": "application/javascript" } });
    }
    return new Response(path === "/print" ? PRINT_HTML : "<html></html>", { status: 200 });
  };
}

describe("the universal deploy check", () => {
  it("lists each build script once, and only the build's own", () => {
    expect(buildScriptsIn(PRINT_HTML)).toEqual([
      "/_next/static/chunks/webpack-1.js",
      "/_next/static/chunks/app/print/page-2.js?dpl=dpl_x&v=1",
    ]);
  });

  it("passes a healthy deploy", async () => {
    expect(await checkDeploy("https://example.test", site())).toEqual([]);
  });

  it("reports a page that doesn't answer 200 and a script the build lost", async () => {
    const problems = await checkDeploy(
      "https://example.test",
      site({
        "/pricing": new Response("", { status: 500 }),
        "/_next/static/chunks/webpack-1.js": new Response("<html>", { status: 404, headers: { "content-type": "text/html" } }),
      }),
    );
    expect(problems).toEqual(["/pricing: HTTP 500", "/_next/static/chunks/webpack-1.js: HTTP 404"]);
  });

  it("doesn't count a sign-in page on another host as the deploy answering", async () => {
    const wall = new Response("<html>Log in</html>", { status: 200 });
    Object.defineProperty(wall, "url", { value: "https://vercel.com/login" });
    expect(await checkDeploy("https://example.test", site({ "/export": wall }))).toEqual(["/export: sent to vercel.com"]);
  });
});
