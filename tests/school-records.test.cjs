const {test}=require('node:test'),a=require('node:assert/strict');
const {validate,compare}=require('../school-records');
const record={school:'Jefferson',program:'boys',level:'varsity',scope:'career',metric:'pts',holder:'Historical example',period:'2001–2004',source:'Verified school archive',verified:true,value:1486};
const candidate={school:'Jefferson',program:'boys',level:'varsity',scope:'career',metric:'pts',complete:true,verified:true,value:1412};
test('record watch distinguishes points to tie and break',()=>{
 const result=compare(record,candidate);a.equal(result.status,'approaching');a.equal(result.toTie,74);a.equal(result.toBreak,75);
});
test('tie is not a broken record',()=>{
 const result=compare(record,{...candidate,value:1486});a.equal(result.status,'tied');a.equal(result.toBreak,1);
 a.equal(compare(record,{...candidate,value:1487}).status,'surpassed');
});
test('missing verification or coverage cannot certify a record',()=>{
 a.equal(compare(record,{...candidate,complete:false}).status,'unverified');
 a.equal(compare({...record,verified:false},candidate).status,'unverified');
 a.equal(compare(record,{...candidate,value:null}).status,'unverified');
});
test('program, level and metric cannot cross record categories',()=>{
 for(const change of [{program:'girls'},{level:'jv'},{metric:'ast'},{scope:'season'},{school:'Other'}])
  a.throws(()=>compare(record,{...candidate,...change}),/category/);
});
test('invalid record values and missing source rejected',()=>{
 for(const change of [{value:-1},{value:1.5},{source:''},{scope:'game',metric:'games'}])
  a.throws(()=>validate({...record,...change}));
});
