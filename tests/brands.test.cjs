const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixtureApp}=require('./helpers/fixture-app.cjs');
async function library(sport='soccer',id='A'){const a=fixtureApp({sport,user:{id,email:id.toLowerCase()+'@example.com'}});await a.ready();return {...a,api:a.ctx.TeamBrands,element:a.node}}
const fixture={id:'jhs',name:'Jefferson High School',nickname:'Eagles',shortName:'JHS',logo:'https://example.com/eagles.png',kits:{whites:{jersey:'#ffffff',ink:'#123456',accent:'#f4ca21'},primary:{jersey:'#123456',ink:'#ffffff',accent:'#f4ca21'}}};
test('brand library persists editable identities and two uniform schemes; export/import merges without dropping other teams',async()=>{
 const a=await library();await a.api.save(fixture);await a.api.save({...fixture,id:'other',name:'Other'});await a.api.save({...fixture,nickname:'Falcons'});assert.equal(a.api.list().length,2);assert.equal(a.api.list()[0].nickname,'Falcons');assert.equal(a.api.list()[0].kits.whites.jersey,'#ffffff');const copy=await library();await copy.api.save({...fixture,id:'existing',name:'Existing'});assert.equal(await copy.api.importData(a.api.exportData()),2);assert.equal(copy.api.list().length,3);await copy.api.remove('other');assert.equal(copy.api.list().length,2);
 assert.throws(()=>copy.api.importData('{bad'));assert.equal(copy.api.list().length,2);assert.throws(()=>copy.api.importData({version:1,teams:[{name:''}]}));assert.equal(copy.api.list().length,2);
});
test('both sports apply selected teams, logos and whites/primary kits; snapshots stay independent of library edits',async()=>{
 for(const sport of ['soccer','basketball']){const a=await library(sport);await a.api.save(fixture);a.api.mount();const group=a.element('teamBrandPicker').children[0],select=group.children[0].children[0],kit=group.children[1].children[0];select.value='jhs';kit.value='whites';select.onchange();assert.equal(a.element('home').value,fixture.name);assert.equal(a.element(sport==='soccer'?'hc':'homeColor').value,'#ffffff');if(sport==='soccer')assert.equal(a.element('homeLogo').value,fixture.logo);const snapshot=a.api.snapshot();assert.equal(snapshot.home.nickname,'Eagles');assert.equal(snapshot.home.scheme.ink,'#123456');await a.api.save({...fixture,nickname:'Changed'});assert.equal(snapshot.home.nickname,'Eagles');kit.value='primary';kit.onchange();assert.equal(a.element(sport==='soccer'?'hc':'homeColor').value,'#123456');a.element('home').value='Manual team';assert.equal(a.api.snapshot().home,undefined)}
});
test('logo validation accepts raster uploads and HTTPS, rejects executable/unsupported/oversized sources; cloud failures preserve confirmed brands',async()=>{
 const a=await library();assert.equal(a.api.logo('javascript:alert(1)'),'');assert.equal(a.api.logo('data:image/svg+xml;base64,AAAA'),'');assert.equal(a.api.logo('data:image/png;base64,AAAA'),'data:image/png;base64,AAAA');assert.equal(a.api.logo('https://example.com/logo.png'),'https://example.com/logo.png');assert.equal(a.api.logo('x'.repeat(400001)),'');await a.api.save(fixture);a.db.setOffline(true);await assert.rejects(a.api.save({...fixture,name:'New'}),{message:'offline'});assert.equal(a.api.list()[0].name,fixture.name);
});
test('alternate uniforms are optional, preserved in exports and available to both sport pickers',async()=>{
 for(const sport of ['soccer','basketball']){const a=await library(sport);assert.equal(a.api.normalize(fixture).kits.alternate,null);const alternate={jersey:'#f4ca21',ink:'#123456',accent:'#ffffff',nickname:' The Parks '};await a.api.save({...fixture,kits:{...fixture.kits,alternate}});assert.equal(a.api.list()[0].kits.alternate.jersey,'#f4ca21');const copy=await library(sport);await copy.api.importData(a.api.exportData());copy.api.mount();const group=copy.element('teamBrandPicker').children[0],select=group.children[0].children[0],kit=group.children[1].children[0];select.value='jhs';kit.value='primary';select.onchange();assert.equal(kit.children.find(o=>o.value==='alternate').textContent,'The Parks');kit.value='alternate';kit.onchange();const snapshot=copy.api.snapshot();assert.equal(snapshot.home.kit,'alternate');assert.equal(snapshot.home.displayName,'The Parks');assert.equal(snapshot.home.shortName,'The Parks');assert.equal(snapshot.home.name,fixture.name);assert.equal(snapshot.home.id,fixture.id);assert.equal(copy.api.list()[0].shortName,fixture.shortName);assert.equal(snapshot.home.scheme.jersey,'#f4ca21');assert.equal(snapshot.home.scheme.ink,'#123456');assert.equal(copy.element(sport==='soccer'?'hc':'homeColor').value,'#f4ca21')}
});

test('city display is selected per side and game while retaining the roster name',async()=>{
 for(const sport of ['basketball','soccer']){
  const a=await library(sport);
  await a.api.save({...fixture,name:'Jefferson',city:'Rockford'});
  a.api.mount();
  const group=a.element('teamBrandPicker').children[0];
  const select=group.children[0].children[0],toggle=group.children[2].children[0];
  select.value='jhs';select.onchange();
  assert.equal(a.api.snapshot().home.displayName,undefined);
  toggle.checked=true;toggle.onchange();
  assert.equal(a.api.snapshot().home.displayName,'Rockford Jefferson');
  assert.equal(a.element('home').value,'Jefferson');
  toggle.checked=false;toggle.onchange();
  assert.equal(a.api.snapshot().home.shortName,'JHS');
 }
});
