const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const api={}
vm.runInNewContext(fs.readFileSync(require.resolve('../make/review.js'),'utf8'),api)
const a='Mira folded a lighthouse from a sheet of blue paper.',b='At dusk she placed a lantern inside it.',c='The light guided a small boat safely home.'
const text=[a,b,c].join(' ')
let combinations=0
function check(before,after,expected){
 const pieces=api.scriptChanges(before,after),edits=pieces.filter(p=>p.same===undefined)
 assert.equal(2**edits.length,expected.length,JSON.stringify(pieces))
 for(let mask=0;mask<expected.length;mask++){
  const value=api.composeScript(pieces,i=>mask&(1<<edits.indexOf(pieces[i])))
  assert.equal(value,expected[mask]);combinations++
 }
}
check(text,[a,b,c].join('\n\n'),[text,a+'\n\n'+b+' '+c,a+' '+b+'\n\n'+c,[a,b,c].join('\n\n')])
check(text,a+' '+c,[text,a+' '+c])
check('One. Two. Three.','One. Six. Seven.',['One. Two. Three.','One. Six. Three.','One. Two. Seven.','One. Six. Seven.'])
check('One. Two. Three.','One. Both.',['One. Two. Three.','One. Both.'])
check('One. Two.','Two. One.',['One. Two.','Two. One.'])
check('Go. Go. Stay.','Go. Stay.',['Go. Go. Stay.','Go. Stay.'])
check('One. Three.','One. Two. Three.',['One. Three.','One. Two. Three.'])
check('One. Two.','Two.',['One. Two.','Two.'])
check('','Start.',['','Start.'])
check('Here.','Here.',['Here.'])
check('Long. '.repeat(600),'Changed. '.repeat(600),['Long. '.repeat(600),'Changed. '.repeat(600)])
console.log('PASS '+combinations+' selective rewrite combinations')
