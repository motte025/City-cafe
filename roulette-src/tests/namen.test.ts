import {test} from 'node:test';import assert from 'node:assert/strict';import {kurzNamen,NAME_MAX} from '../src/namen';
const passt=(l:string[])=>{for(const x of l)assert.ok(Array.from(x).length<=NAME_MAX,x);};
test('kurze Namen bleiben unverändert',()=>{const l=['Motte','Spieler 12','Marlene','Jürgen','Motte'];assert.deepEqual(kurzNamen(l),l);});
test('lange Namen: höchstens sieben Zeichen',()=>{const k=kurzNamen(['Waltraud-Sophie','Maximilian','Sabrina Huber','Christopherus','Die Mädels vom Eck','']);passt(k);assert.deepEqual(k,['Waltra.','Maximi.','Sabrina','Christ.','Die Mä.','']);});
test('gleiche Kürzungen bleiben unterscheidbar',()=>{for(const l of [['Sabrina Huber','Sabrina Hofer'],['Sabrina','Sabrina Huber'],['Christopherus','Christopherin'],['Stammtischler 1','Stammtischler 2'],['Anna-Maria-Luise','Anna-Maria-Lisa']]){const k=kurzNamen(l);passt(k);assert.notEqual(k[0],k[1],k.join());}});
