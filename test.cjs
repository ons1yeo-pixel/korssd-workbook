const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { PNG } = require("pngjs");
const decode = require("jsqr");
const fs = require("node:fs");
const http = require("node:http");
const server = http.createServer((req, res) => {
  const name =
    new URL(req.url, "http://localhost").pathname.slice(1) || "index.html";
  if (
    !["index.html", "app.js", "style.css", "qrcode.js", "v1.6.html"].includes(
      name,
    )
  )
    return res.writeHead(404).end();
  res.setHeader(
    "Content-Type",
    { html: "text/html", js: "text/javascript", css: "text/css" }[
      name.split(".").pop()
    ],
  );
  res.end(fs.readFileSync(name));
});
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
  });
  try {
    const p = await browser.newPage({ viewport: { width: 320, height: 730 } });
    p.setDefaultTimeout(3000);
    const errors = [],
      url = "http://127.0.0.1:" + server.address().port + "/";
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (!r.url().startsWith(url)) errors.push(r.url());
    });
    p.on("dialog", (d) => d.accept());
    const click = (id) => p.click("#" + id),
      text = (id) => p.innerText("#" + id);
    async function tab(name) {
      await p.click("[data-page=" + name + "]");
      assert(await p.isVisible("#" + name));
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name,
      );
    }
    async function download(id) {
      const event = p.waitForEvent("download");
      await click(id);
      return fs.readFileSync(await (await event).path());
    }
    await p.goto(url + "v1.6.html");
    await p.fill("#reflection", "가상 성찰");
    await p.selectOption("#score", "4");
    await p.click('button[onclick="submitSurvey()"]');
    const old = await p.evaluate(() => localStorage.korssd16demo);
    await p.goto(url + "?private=omit#omit");
    assert.equal(await p.inputValue("#reflection"), "가상 성찰");
    assert.equal(await p.inputValue("#score"), "4");
    await p.fill("#lessons textarea", "기록");
    await p.check("#lessons input");
    assert.match(await text("status"), /자동 저장 성공.*\d+:\d+/);
    await click("save");
    assert.match(await text("status"), /수동 저장 성공/);
    await p.reload();
    assert.equal(await p.inputValue("#lessons textarea"), "기록");
    assert.equal(await text("count"), "1 / 3");
    console.log("PASS migration and learning");
    await p.selectOption("#score", "5");
    await p.evaluate(
      () =>
        (Storage.prototype.setItem = () => {
          throw new DOMException("quota", "QuotaExceededError");
        }),
    );
    await click("submit");
    assert.match(await text("status"), /저장 실패/);
    await tab("leader");
    assert.match(await text("stats"), /4.00/);
    await p.reload();
    await p.selectOption("#score", "5");
    await click("submit");
    await click("submit");
    await tab("leader");
    assert.match(await text("rate"), /1\/30 · 3.3%/);
    await click("seed");
    await click("seed");
    assert.match(await text("rate"), /30\/30 · 100.0%/);
    assert.match(
      (await download("csv")).toString(),
      /30,30,4.00,11,10,9,100.0%/,
    );
    const png = PNG.sync.read(await download("png"));
    assert.equal(decode(png.data, png.width, png.height).data, url);
    await click("reset");
    assert.match(await text("rate"), /1\/30/);
    console.log("PASS failed writes, duplicate, coverage, CSV and QR");
    await p.click("summary");
    const backup = await download("backup");
    await tab("creator");
    await click("apply");
    await tab("student");
    assert.equal(await p.inputValue("#reflection"), "");
    await tab("leader");
    await click("seed");
    assert.match(await text("rate"), /29\/30 · 96.7%/);
    await tab("creator");
    await p.selectOption("#projects", "0");
    await click("switch");
    await tab("student");
    assert.equal(await p.inputValue("#score"), "5");
    await p.fill("#reflection", "교체");
    const restore = (buffer) =>
      p.setInputFiles("#restore", {
        name: "test.json",
        mimeType: "application/json",
        buffer,
      });
    await restore(Buffer.from("{}"));
    await p.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("복원 실패"),
    );
    assert.equal(await p.inputValue("#reflection"), "교체");
    await restore(backup);
    await p.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("복원 저장 성공"),
    );
    await p.reload();
    assert.equal(await p.inputValue("#reflection"), "가상 성찰");
    assert.equal(await p.evaluate(() => localStorage.korssd16demo), old);
    assert.deepEqual(errors, []);
    console.log("PASS projects, restore, mobile and local-only requests");
  } finally {
    await browser.close();
  }
}
server.listen(0, "127.0.0.1", () =>
  run()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => server.close()),
);
