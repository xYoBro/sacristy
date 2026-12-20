function presetOut(){
 let o={version:1,name:$('#profile').value||'Custom sound',controls:Object.fromEntries(tuning.map(([n],i)=>[n,values[i]]))}
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(o,null,2)],{type:'application/json'}));a.download='Sound.sacristan.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
async function presetIn(input){
 let file=input.files[0];if(!file)return
 let msg=$('#presetMsg')
 try{
 if(file.size>8192)throw Error()
 let o=JSON.parse(await file.text())
 if(o.version!==1||typeof o.name!=='string'||!o.name.trim()||Object.keys(o.controls).length!==7||Object.keys(o).some(k=>!['version','name','controls'].includes(k)))throw Error()
 let vals=tuning.map(([n,min,max,step])=>{let v=o.controls[n];if(!Number.isFinite(v)||v<min||v>max||Math.abs(v/step-Math.round(v/step))>.0001)throw Error();return v})
 if(!modal.open||!input.isConnected)return
 setTone(vals);msg.textContent=o.name+' · Preview only until applied.'
 }catch{msg.textContent='Use a version 1 Sacristan sound preset with all seven controls in range. Nothing changed.'}input.value=''
}
function presetTools(){return '<details><summary>Preset files</summary><p class=muted>Import a local JSON preset or share these settings.</p><input type=file id=pfile accept=".json" hidden onchange="presetIn(this)">'+bar(btn('Import…', "document.getElementById(\'pfile\').click()"),btn('Export JSON','presetOut()'))+'<small role=status id=presetMsg></small></details>'}
