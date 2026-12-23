// Run from repository root with node tools/edition.test.js.
const assert = require("node:assert/strict");
const vm = require("node:vm"), fs = require("node:fs");
const root = {name:"Walk", async *entries(){}, getDirectoryHandle(){throw Error("absent")}};
const last = {name:"Walk.zip",at:"2020-01-01"};
const writes = [];
let history, staged, busy = false;
const env = {
  TextDecoder, state:{root}, DISC_NAME:last.name, CART:{id:"walk"}, Cartridge:{sha1:s=>s}, missingFile:e=>e.message==="absent",
  writeJSON: async (_,data)=>{history=data},
  writeFile: async (_,data)=>{
    assert(!busy); busy=true; await new Promise(setImmediate); busy=false;
    writes.push(JSON.parse(data).n);
  }
};
vm.runInNewContext(fs.readFileSync("audio/studio/edition.js","utf8"),env);
env.receipt=async()=>({last});
(async()=>{
  const model={};
  let release, returned=false;
  const job=env.finishLanes([1,2],async worker=>{
    if(worker===1) throw Error("disk full");
    await new Promise(resolve=>{release=resolve});
  },model).finally(()=>{returned=true});
  await new Promise(setImmediate);
  assert.equal(model.stop,true);assert.equal(returned,false);release();
  await assert.rejects(job,/disk full/);
  console.log("PASS failure waits for surviving finish work");
  const log={n:1}, a=env.saveFinished(log);
  log.n++;await Promise.all([a,env.saveFinished(log)]);assert.deepEqual(writes,[1,2]);
  console.log("PASS progress snapshots serialize");
  const fin={getFileHandle:async()=>({getFile:async()=>({size:0}),createWritable:async()=>({
    write:async data=>{staged=data},close:async()=>{throw Error("disk full")},abort:async()=>{staged=null}
  })})};
  const out=await env.beginEdition(fin);await out.write("new");
  await assert.rejects(out.close(),/disk full/);await out.abort();
  assert(history.pending);assert.equal(history.last,last);assert.equal(staged,null);
  console.log("PASS failed close leaves last receipt intact and pending");
  // only a whole, unchanged, packed cartridge is ever called ready
  const st=(copy,waits)=>env.standing({present:true,...copy},waits), full={count:3,total:3,path:"x"};
  const seen=[[{}],[{last:full,current:true}],[{last:full,current:true},true],[{last:{count:1,total:3},current:true}],[{last:{count:3,waiting:2},current:true}],[{last:full,current:false}],[{last:full,current:false,present:false}],[{last:full,current:true,pending:{}}]].map(a=>st(...a));
  assert.deepEqual(seen.map(s=>s.text),["Draft","Ready to share","In part","In part: 1 of 3","In part","Changed since packed","Pack it again","Don't share yet"]);
  assert.deepEqual(seen.map(s=>s.cls==="ok"),[false,true,false,false,false,false,false,false]);
  console.log("PASS only a whole, unchanged, packed cartridge is called ready to share");
})().catch(e=>{console.error(e);process.exitCode=1});
