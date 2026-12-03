const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const pages=['schedule','games','view','volleyball','wrestling','season-stats'];
for(const page of pages){
 const html=fs.readFileSync(page+'.html','utf8');
 const css=page==='games'?'game-center.css':page==='season-stats'?'season-stats.css':'assets/css/'+page+'.css';
 const js=page==='games'?'game-center.js':page==='season-stats'?'season-stats.js':'assets/js/'+page+'.js';
 assert.ok((html.includes('href="'+css+'"')||html.includes('href="'+css+'?')),page+' stylesheet missing');
 assert.ok((html.includes('src="'+js+'"')||html.includes('src="'+js+'?')),page+' script missing');
 assert.ok(fs.existsSync(css)&&fs.existsSync(js),page+' asset not found');
 assert.ok(!/<script>([\s\S]*?)<\/script>/i.test(html),page+' contains inline script');
 assert.ok(!/<style>([\s\S]*?)<\/style>/i.test(html),page+' contains inline style');
 for(const asset of html.matchAll(/(?:src|href)="([^"#]+\.(?:js|css))(?:\?[^"#]*)?"/g))if(!/^https?:/.test(asset[1]))assert.ok(fs.existsSync(asset[1]),page+' missing '+asset[1]);
 console.log('Validated '+page+' page assets');
}

const routedPages=['index','basketball-home','basketball','sport-home','soccer','volleyball','wrestling','field-sports','brands','profile','games','schedule','quick-game'];
for(const page of routedPages){
 const html=fs.readFileSync(page+'.html','utf8');
 assert.match(html,/<nav[^>]*data-site-nav=/,page+' shared navigation missing');
 assert.match(html,/src="site-nav\.js\?/,page+' navigation script missing');
 assert.doesNotMatch(html,/href="home\.html">← Multisport home/,page+' uses the legacy home link');
}
