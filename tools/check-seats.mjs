// Run with node tools/check-seats.mjs from the site root.
// Verifies the apportionment model in seats/ against Census reference tables.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import init,{run} from '../assets/play/runtime.js'
import {readTables,verify,boundary} from '../seats/model.mjs'
await init({module_or_path:readFileSync('assets/play/runtime_bg.wasm')})
const tables=readTables(readFileSync('seats/states.csv','utf8'),readFileSync('seats/priorities.csv','utf8'))
const source=readFileSync('seats/last-seat.cedr','utf8')
const output=run(source,[])
const rows=verify(tables,output)
assert.equal(rows.length,50)
assert.equal(tables.states.reduce((n,s)=>n+s.seats,0),435)
assert.equal(rows[0].name,'Alabama')
assert.equal(rows[0].gain,679700)
assert.equal(rows.find(r=>r.name==='New York').other,'Minnesota')
// Determinism: the same program returns the same output.
assert.equal(run(source,[]),output)
// Reversing the table must change the result or fail verification.
const broken=readTables(readFileSync('seats/states.csv','utf8'),readFileSync('seats/priorities.csv','utf8'))
broken.priorities[0].seat=3
assert.throws(()=>verify(broken,output))
// New York and Minnesota tie thresholds.
assert.equal(boundary(1,0).winner,'Minnesota')
assert.equal(boundary(0,1).winner,'Minnesota')
assert.equal(boundary(1,1).winner,'Minnesota')
assert.equal(boundary(1,26).winner,'New York')
assert.equal(boundary(2,20).winner,'New York')
console.log('Seat apportionment, priorities and thresholds passed')
