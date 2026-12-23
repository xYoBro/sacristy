// The fingerprints safecopy.js works out a piece at a time are the same SHA-256 every other program gives.
//   node safecopy.test.js
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const src = fs.readFileSync(path.join(__dirname, "..", "safecopy.js"), "utf8"), a = src.indexOf("const K = new Uint32Array"), b = src.indexOf("const hexOf");
const sha256 = new Function(src.slice(a, b) + "\nreturn sha256;")(), ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const want = (d) => crypto.createHash("sha256").update(d).digest("hex"), got = (d, step) => { const h = sha256(); for (let o = 0; o < d.length; o += step) h.add(d.subarray(o, o + step)); return h.hex(); };
let bad = 0; for (let n = 0; n < 300; n++) { const d = crypto.randomBytes(n); for (const step of [1, 7, 63, 64, 65, 1000]) if (got(d, step) !== want(d)) bad++; }
ok(!bad, "every length from 0 to 299 bytes, in pieces of any size");
const big = crypto.randomBytes((20 << 20) + 13), t = Date.now(); ok(got(big, 8 << 20) === want(big), "a long file, 8 MB at a time"); const mbs = 20 / ((Date.now() - t) / 1000);
ok(mbs > 30, `at ${Math.round(mbs)} MB a second`);
