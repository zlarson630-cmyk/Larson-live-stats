// Fictional school identities shared by the practice scorers and sample broadcasts.
const DemoSchools = {
  home: {name:'Rockford North High School', short:'Rockford North', jersey:'#542583', accent:'#D62838', ink:'#FFFFFF'},
  away: {name:'Rockford South High School', short:'Rockford South', jersey:'#006C70', accent:'#FF872B', ink:'#FFFFFF'}
};

function demoTeamBrands() {
  return Object.fromEntries(Object.entries(DemoSchools).map(([side, school]) => [
    side, {displayName:school.name, shortName:school.short,
      scheme:{jersey:school.jersey, accent:school.accent, ink:school.ink}}
  ]));
}

if (typeof module === 'object' && module.exports) module.exports = DemoSchools;
