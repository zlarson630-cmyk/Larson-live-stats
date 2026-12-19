const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(root,'assets/js/view.js'),'utf8');
const html = fs.readFileSync(path.join(root,'view.html'),'utf8');

function setup() {
  const elements = new Map();
  const mock = () => ({
    children: [], hidden: true,
    append(value) { this.children.push(value); },
    replaceChildren() { this.children = []; },
    addEventListener() {}
  });
  const document = {
    createElement: mock,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id,mock());
      return elements.get(id);
    }
  };
  const sandbox = vm.createContext({ document, location:{ search:'' }, URLSearchParams });
  const src = script.replace("  el('standardView').addEventListener", `  globalThis.renderCounts = (side,sc,media) => {
    board=sc; box=media; renderSituation(side);
    const target=el(side+'Situation');
    return {hidden:target.hidden, text:target.children.map(c=>c.textContent).join(' | ')};
  };
  el('standardView').addEventListener`);
  vm.runInContext(src,sandbox);
  return sandbox.renderCounts;
}

test('the public score has one hidden-until-loaded situation panel per team', () => {
  for (const side of ['home','away']) {
    assert.match(html,new RegExp('id="'+side+'Score">—</strong><div class="team-situation" id="'+side+'Situation" hidden>'));
  }
});
test('current quarter fouls and timeouts are displayed by side, including zero', () => {
  const render=setup(), b={period:3}, media={scoreSituation:{away:{periodFouls:4,timeoutsLeft:0},home:{periodFouls:0,timeoutsLeft:3}}};
  assert.equal(render('away',b,media).text,'Q3 fouls: 4 | Timeouts left: 0');
  assert.equal(render('home',b,media).text,'Q3 fouls: 0 | Timeouts left: 3');
});
test('half and overtime labels use the game format; partial counts say logged', () => {
  const render=setup(), media={format:'halves',partial:true,scoreSituation:{away:{periodFouls:3}}};
  assert.equal(render('away',{period:2},media).text,'H2 fouls logged: 3');
  assert.equal(render('away',{period:3},media).text,'OT fouls logged: 3');
});
test('old, invalid, and final payloads hide the situation instead of inventing zero', () => {
  const render=setup(), b={period:4};
  assert.equal(render('home',b,{}).hidden,true);
  assert.equal(render('home',b,{scoreSituation:{home:{periodFouls:-1,timeoutsLeft:'3'}}}).hidden,true);
  assert.equal(render('home',b,{scoreSituation:{home:{periodFouls:null,timeoutsLeft:2}}}).text,'Timeouts left: 2');
  assert.equal(render('home',b,{final:true,scoreSituation:{home:{periodFouls:4,timeoutsLeft:2}}}).hidden,true);
});
