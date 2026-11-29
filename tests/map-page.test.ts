import { describe, expect, it, vi } from "vitest";

// `server-only` throws outside a server build. Tests run in Node, so stub it.
vi.mock("server-only", () => ({}));

import { getMapMonth, loadFamilies } from "../src/lib/map-data";
import { monthLabel } from "../src/lib/map-months";
import { testEnv } from "./support/env";

/** The map page, over HTTP. The scene itself needs a browser, so these tests read what the server sends before any script runs. */
describe("the map page over HTTP", () => {
  const get = async (path: string) => {
    const res = await fetch(`${testEnv().sites.healthy}${path}`);
    return { res, html: await res.text() };
  };
  const slider = (html: string) => /<input[^>]*type="range"[^>]*>/.exec(html)?.[0] ?? "";
  const attr = (tag: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1];
  const anchor = (html: string, rel: "prev" | "next") => new RegExp(`<a[^>]*rel="${rel}"[^>]*>`).exec(html)?.[0] ?? "";
  /** The months of the fixture, so no test writes a month the fixture may stop having. */
  const monthsOf = async () => (await getMapMonth()).months;

  it("answers 200 with the map heading and a title that names it", async () => {
    const { res, html } = await get("/");
    expect(res.status).toBe(200);
    expect(html).toMatch(/<h1[^>]*>Map<\/h1>/);
    expect(html).toMatch(/<title>Map \| hanna\.fm<\/title>/);
  });

  it("paints the first screen with no canvas: the scene loads in the browser only", async () => {
    const { html } = await get("/");
    expect(html).not.toContain("<canvas");
    expect(html).toContain("Loading the map");
  });

  it("holds the list in the page, with every family, genre and artist of the month, each with minutes", async () => {
    const { html } = await get("/");
    const data = await getMapMonth();
    const list = /<details[\s\S]*?<\/details>/.exec(html)?.[0] ?? "";
    expect(list).toContain("<summary");
    const buttons = list.match(/<button\b/g) ?? [];
    expect(buttons).toHaveLength(data.nodes.length);
    for (const family of await loadFamilies()) expect(list).toContain(family.name);
    for (const node of data.nodes.filter((n) => n.kind === "artist").slice(0, 5)) expect(list).toContain(node.name);
    expect(list.match(/\d[\d,]* min/g)?.length).toBe(data.nodes.length);
    // Plain nested lists, so a screen reader announces the levels.
    expect((list.match(/<ul\b/g) ?? []).length).toBeGreaterThan(data.nodes.filter((n) => n.kind !== "artist").length);
  });

  it("keeps the list closed while the map is the main view, and every control in it reachable by keyboard", async () => {
    const { html } = await get("/");
    const open = /<details[^>]*>/.exec(html)?.[0] ?? "";
    expect(open).not.toMatch(/\bopen\b/);
    expect((/<details[\s\S]*?<\/details>/.exec(html)?.[0] ?? "").includes("tabindex")).toBe(false);
  });

  it("draws the slider over every month, on the latest month", async () => {
    const { html } = await get("/");
    const data = await getMapMonth();
    const tag = slider(html);
    expect(attr(tag, "min")).toBe("0");
    expect(attr(tag, "max")).toBe(String(data.months.length - 1));
    expect(attr(tag, "value")).toBe(String(data.months.length - 1));
    expect(attr(tag, "aria-valuetext")).toBe(monthLabel(data.month));
    expect(html).toMatch(/<label[^>]*for="map-month"[^>]*>Month<\/label>/);
  });

  it("opens on the month in the address, and links to the month before and after", async () => {
    const months = await monthsOf();
    const [before, chosen, after] = [months[2]!, months[3]!, months[4]!];
    const { res, html } = await get(`/?month=${chosen}`);
    expect(res.status).toBe(200);
    expect(attr(slider(html), "value")).toBe("3");
    expect(attr(slider(html), "aria-valuetext")).toBe(monthLabel(chosen));
    expect(attr(anchor(html, "prev"), "href")).toBe(`/?month=${before}`);
    expect(attr(anchor(html, "next"), "href")).toBe(`/?month=${after}`);
    expect(anchor(html, "prev")).not.toContain("aria-disabled");
    expect(anchor(html, "next")).not.toContain("aria-disabled");
  });

  it("keeps the Previous and Next controls in the page at the ends, switched off, so focus is not lost", async () => {
    const months = await monthsOf();
    const latest = await get("/");
    expect(anchor(latest.html, "next")).toContain('aria-disabled="true"');
    expect(attr(anchor(latest.html, "next"), "href")).toBe("/");
    expect(attr(anchor(latest.html, "next"), "aria-label")).toBe("Next month (latest month)");
    expect(anchor(latest.html, "prev")).not.toContain("aria-disabled");
    expect(attr(anchor(latest.html, "prev"), "href")).toBe(`/?month=${months[months.length - 2]}`);

    const first = await get(`/?month=${months[0]}`);
    expect(anchor(first.html, "prev")).toContain('aria-disabled="true"');
    expect(attr(anchor(first.html, "prev"), "aria-label")).toBe("Previous month (first month)");
    expect(attr(anchor(first.html, "next"), "href")).toBe(`/?month=${months[1]}`);
  });

  it("links the month before the latest forward to the plain address", async () => {
    const months = await monthsOf();
    const { html } = await get(`/?month=${months[months.length - 2]}`);
    expect(attr(anchor(html, "next"), "href")).toBe("/");
  });

  it("changes the numbers with the month", async () => {
    const months = await monthsOf();
    const [a, b] = await Promise.all([get(`/?month=${months[3]}`), get(`/?month=${months[9]}`)]);
    const minutes = (html: string) => (/<details[\s\S]*?<\/details>/.exec(html)?.[0] ?? "").match(/\d[\d,]* min/g)?.join("|");
    expect(minutes(a.html)).not.toBe(minutes(b.html));
  });

  it("says so, and shows the latest month, when the address names something that is not a month", async () => {
    const months = await monthsOf();
    const latest = monthLabel(months[months.length - 1]!);
    for (const path of ["/?month=banana", "/?month=2025-13", "/?month=", `/?month=${months[3]}&month=${months[4]}`]) {
      const { res, html } = await get(path);
      expect(res.status, path).toBe(200);
      expect(html, path).toContain(`That is not a month the map knows. Showing ${latest}.`);
      expect(attr(slider(html), "aria-valuetext"), path).toBe(latest);
    }
  });

  it("says so, and shows the latest month, for a month the map does not have", async () => {
    const months = await monthsOf();
    const latest = monthLabel(months[months.length - 1]!);
    const { res, html } = await get("/?month=1999-01");
    expect(res.status).toBe(200);
    expect(html).toContain(`The map has no data for that month. Showing ${latest}.`);
    expect(attr(slider(html), "aria-valuetext")).toBe(latest);
  });

  it("does not write the address into the page as markup", async () => {
    const { html } = await get(`/?month=${encodeURIComponent("<script>alert(1)</script>")}`);
    // Next keeps the address as an escaped string in its own router data. The page must not write it out as markup.
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toMatch(/<script>alert/);
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, "");
    expect(visible).not.toContain("alert(1)");
  });

  it("gives a family button for each family, none pressed, each with a swatch color", async () => {
    const { html } = await get("/");
    const families = await loadFamilies();
    const legend = /<ul[^>]*aria-label="Genre families"[^>]*>([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? "";
    const buttons = legend.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(families.length);
    for (const button of buttons) {
      expect(button).toContain('aria-pressed="false"');
      expect(button).toMatch(/--swatch:\s*#[0-9a-f]{6}/i);
    }
  });

  it("has a detail panel with a heading that can take focus, empty until something is chosen", async () => {
    const { html } = await get("/");
    expect(html).toMatch(/<section[^>]*aria-labelledby="map-panel-title"[^>]*>/);
    expect(html).toMatch(/<h2[^>]*id="map-panel-title"[^>]*tabindex="-1"[^>]*>Details<\/h2>/);
    expect(html).toContain("Choose a family, genre or artist");
  });

  it("names the 3D map for a screen reader and hides the picture from it", async () => {
    const { html } = await get("/");
    expect(html).toContain("The 3D map is drawn for the eyes.");
    expect(html).toMatch(/<div[^>]*aria-hidden="true"[^>]*data-map-stage/);
  });

  it("keeps the Charts page where it was", async () => {
    const { res, html } = await get("/charts");
    expect(res.status).toBe(200);
    expect(html).toMatch(/<h1[^>]*>Charts<\/h1>/);
  });
});
