// Synthetic browser journeys. Limit the loopback server to public application assets.
const fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const {execFileSync} = require("node:child_process");
const {promisify} = require("node:util");
const run = promisify(require("node:child_process").execFile);
const root = path.join(__dirname, "..");
const server = http.createServer((req, res) => {
  const file = req.url.split("?")[0].replace(/\/$/, "/index.html");
  if (!/^\/(index\.html|coast\.svg|icon-192\.png|(?:verger|make)\/[a-zA-Z0-9_-]+\.(?:js|css|html|png|webmanifest|wav)|audio\/studio\/(?:finish|vendor\/lame.min)\.js)$/.test(file)) return res.writeHead(404).end();
  fs.readFile(path.join(root, file), (error, data) => {
    if (error) return res.writeHead(404).end();
    const type = {html:'text/html', js:'text/javascript', css:'text/css', svg:'image/svg+xml',png:'image/png',wav:'audio/wav'};
    res.setHeader("Content-Type", type[file.split('.').pop()]||"application/json");res.end(data);
  });
});
server.listen(0, "127.0.0.1", async () => {
  const cwd = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "desk-tests-"));
  try {
    for (const name of ["desk-browser", "desk-script", "desk-long", "desk-tabs", "desk-creation", "desk-safety", "desk-review", "desk-classic"]) {
      const {stdout} = await run(process.execPath,[path.join(__dirname,name+".cjs")],{cwd,timeout:115000,env:{...process.env,DESK_BASE:"http://127.0.0.1:"+server.address().port+"/"}});
      process.stdout.write(stdout);
    }
    for(const name of ["before","after","live"])process.stdout.write(execFileSync(process.execPath,[path.join(root,"verger/tools/check.js"),path.join(cwd,name+".verger.zip")]));
    console.log("PASS Desk export checks");
  } catch (e) {
    console.error(e.stdout || "",e.stderr || e.message); process.exitCode=1;
  } finally {server.close();fs.rmSync(cwd,{recursive:true,force:true});}
});
