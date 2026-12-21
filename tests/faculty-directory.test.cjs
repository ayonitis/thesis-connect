const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "..");
function compile(file, imports = {}, globals = {}) {
  const unit = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,file),"utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,
    {module:unit,exports:unit.exports,require:name=>imports[name] || (name==='react/jsx-runtime'?require(name):(()=>{throw Error(name)})()),...globals});
  return unit.exports;
}
const verifiedInitials = JSON.parse(fs.readFileSync(path.join(root,'src/lib/cse-faculty-initials.json'),'utf8'));
const helpers = compile('src/lib/faculty-directory.ts',{'@/lib/cse-faculty-initials.json':{default:verifiedInitials}});
const person = (id,name,designation,department='CSE') => ({id,name,slug:id,department,initials:null,summary_note:null,official_profile:designation?{designation}:null,reviews:[]});
const records = [person('z','Zara','Lecturer'),person('a','Ada','Professor'),person('b','Beta','Lecturer','EEE'),person('u','Unknown','Visiting Scholar','BBS')];
for (const [rank,label] of helpers.DESIGNATION_ORDER.entries()) test('Designation priority: '+label,()=>{
  assert.equal(helpers.designationGroup(label).rank,rank);
});
test('Default order is academic, alphabetic within rank, unknown last; input is preserved',()=>{
  const before=JSON.stringify(records);
  assert.deepEqual(Array.from(helpers.filterFacultyDirectory(records),p=>p.id),['a','b','z','u']);
  assert.equal(JSON.stringify(records),before);
});
for(const title of ['Associate Professor & Chairperson','Associate Professor and Chairperson']) test('Combined designation preserves primary rank: '+title,()=>{
  assert.equal(helpers.designationGroup(title).label,'Associate Professor');
  const p=person('p','Name',title);helpers.filterFacultyDirectory([p]);assert.equal(p.official_profile.designation,title);
});
test('Verified Distinguished/Adjunct professor variants share professor rank without rewriting labels',()=>{
  for(const title of ['Distinguished Professor','Professor - Adjunct','Professor and Dean, School of Data & Computational Sciences'])assert.equal(helpers.designationGroup(title).rank,0);
});
for(const title of [undefined,null,'','Visiting Scholar','Professor of Practice'])test('Unknown title stays visible: '+title,()=>{
  const p=person('p','Name',title);assert.equal(helpers.filterFacultyDirectory([p]).length,1);assert.equal(helpers.designationGroup(title).label,helpers.UNVERIFIED_DESIGNATION);
});
test('Department multi-select is an OR, combines with search, retains ranking and deduplicates IDs only',()=>{
  assert.deepEqual(Array.from(helpers.filterFacultyDirectory([...records,records[0]],'', ['CSE','EEE']),p=>p.id),['a','b','z']);
  assert.deepEqual(Array.from(helpers.filterFacultyDirectory(records,'beta',['CSE','EEE']),p=>p.id),['b']);
  assert.equal(helpers.filterFacultyDirectory(records,'nothing').length,0);
  assert.equal(helpers.filterFacultyDirectory(records,'',[]).length,4);
  assert.equal(helpers.filterFacultyDirectory([person('1','Same','Lecturer'),person('2','Same','Lecturer')]).length,2);
});
for(const [code,queries] of [['CSE',['CSE','Computer Science and Engineering']],['CS',['CS','Computer Science']],['EEE',['EEE','Electrical and Electronic Engineering']],['ESS',['ESS','Economics and Social Sciences']],['ARCH',['ARC','Architecture','ARCH']],['PHARMACY',['SoP','PHR','Pharmacy']],['BBS',['BBS','BRAC Business School']]])test('Verified name/initial aliases: '+code,()=>{
  for(const query of queries)assert.equal(helpers.filterFacultyDirectory([person('p','Name','Lecturer',code)],query).length,1,query);
});
test('Faculty supplied initials and original summary remain searchable, but initials are never generated',()=>{
  const p={...records[0],initials:'ZQ',summary_note:'Robotics supervision'};
  assert.equal(helpers.filterFacultyDirectory([p],'zq').length,1);assert.equal(helpers.filterFacultyDirectory([p],'robotics').length,1);
  assert.equal(helpers.filterFacultyDirectory([records[0]],'ZQ').length,0);
});
test('Alphabetical override and unknown department facet remain usable',()=>{
  assert.deepEqual(Array.from(helpers.filterFacultyDirectory(records,'',[],'alphabetical'),p=>p.id),['a','b','u','z']);
  const options=helpers.departmentOptions([...records,person('x','X','Lecturer','NEW')],'beta');
  assert.equal(options.find(o=>o.value==='EEE').count,1);assert.equal(options.find(o=>o.value==='CSE').count,0);
  assert.ok(options.find(o=>o.value==='NEW').label.includes('unverified'));
});
function hooks() {
  const slots=[];let index=0;const effects=[];
  return {api:{useState(initial){const i=index++;if(!(i in slots))slots[i]=initial;return [slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useMemo:fn=>fn(),useRef(initial){const i=index++;if(!(i in slots))slots[i]={current:initial};return slots[i]},useId:()=> 'filter-panel',useEffect(fn,deps){const i=index++;const previous=slots[i];if(!previous || deps.some((value,n)=>value!==previous.deps[n])){slots[i]={deps,cleanup:previous?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn()})}}},reset(){index=0},effects,dispose(){slots.forEach(slot=>{if(typeof slot?.cleanup==='function')slot.cleanup()})}};
}
function nodes(value, all=[]) {if(Array.isArray(value))value.forEach(v=>nodes(v,all));else if(React.isValidElement(value)){all.push(value);nodes(value.props.children,all)}return all;}
const Button=props=>React.createElement('button',props);
test('Filter dropdown allows CSE only, disables WIP choices, has no search and preserves multi-select state',()=>{
  let selected=[];let selectedRankings=[];const h=hooks();
  const Component=compile('src/components/faculty/faculty-filters.tsx',{react:h.api,'@/components/ui/button':{Button}}).FacultyFilters;
  const render=()=>{h.reset();return Component({options:helpers.departmentOptions(records),selected,onChange:value=>selected=value,rankings:[...helpers.DESIGNATION_ORDER,helpers.UNVERIFIED_DESIGNATION],selectedRankings,onRankingsChange:value=>selectedRankings=value})};
  let tree=render();assert.equal(tree.type,'details');
  assert.ok(renderToStaticMarkup(tree).includes('Filter'));
  assert.equal(nodes(tree).filter(n=>n.type==='input' && n.props.type!=='checkbox').length,0);
  let choices=nodes(tree).filter(n=>n.props.type==='checkbox' && n.props.name==='department');
  assert.equal(choices.filter(n=>!n.props.disabled).length,1);
  assert.equal(choices[0].props.disabled,false);
  choices[0].props.onChange({target:{checked:true}});tree=render();assert.deepEqual(Array.from(selected),['CSE']);
  const rankChoices=nodes(tree).filter(n=>n.props.name==='ranking');
  assert.equal(rankChoices.length,helpers.DESIGNATION_ORDER.length+1);
  for(const value of ['Professor','C. Senior Lecturer']){
    nodes(render()).find(n=>n.props.name==='ranking' && n.props.value===value).props.onChange({target:{checked:true}});
  }
  assert.deepEqual(Array.from(selectedRankings),['Professor','C. Senior Lecturer']);
  choices=nodes(tree).filter(n=>n.props.type==='checkbox' && n.props.name==='department');
  for(const c of choices.slice(1)){assert.equal(c.props.disabled,true);c.props.onChange({target:{checked:true}})}
  assert.deepEqual(Array.from(selected),['CSE']);
  assert.equal((renderToStaticMarkup(render()).match(/Work in Progress/g)||[]).length,choices.length-1);
  // Keep array selection semantics; don't silently discard existing selections when toggling CSE.
  selected=['EEE'];nodes(render()).find(n=>n.props.type==='checkbox' && n.props.name==='department').props.onChange({target:{checked:true}});assert.deepEqual(Array.from(selected),['EEE','CSE']);
  nodes(render()).find(n=>n.props.children==='Clear all filters').props.onClick();assert.deepEqual(Array.from(selected),[]);assert.deepEqual(Array.from(selectedRankings),[]);
  assert.equal(nodes(render()).find(n=>n.props.children==='Clear all filters').props.disabled,true);
});

for(const [name,initials] of [['Mohammad Rakibul Hasan Mahin','RKBM'],['Dr. Md. Sakir Hossain','MSAH']])test('Verified official banner initials: '+initials,()=>{
  const p=person('verified',name,'Lecturer');
  const other=person('other','Another Person','Lecturer');
  for(const query of [initials,initials.toLowerCase(),initials.slice(1,3),initials.split('').join(' . ')]){
    assert.deepEqual(Array.from(helpers.filterFacultyDirectory([p,other],query),p=>p.id),['verified'],query);
  }
  assert.equal(helpers.facultyInitials(p),initials);
  assert.equal(helpers.facultyInitials({...p,department:'EEE'}),null);
});
test('Initials do not use fuzzy matching or guessed name acronyms',()=>{
  assert.equal(helpers.filterFacultyDirectory([person('p','Random Known Big Name','Lecturer')],'RKBM').length,0);
  assert.equal(helpers.filterFacultyDirectory([person('p','Mohammad Rakibul Hasan Mahin','Lecturer')],'RKMB').length,0);
  assert.equal(helpers.filterFacultyDirectory([person('p','Nobody','Lecturer')],'. -').length,0);
});
test('Every verified mapping identifies one canonical CSE supervisor and cites an official profile',()=>{
  const source=JSON.parse(fs.readFileSync(path.join(root,'supabase/reference-data/cse-supervisors.json'),'utf8')).faculty;
  const names=new Set();const urls=new Set();
  for(const item of verifiedInitials){
    assert.equal(source.filter(p=>p.department==='CSE' && p.name===item.name).length,1,item.name);
    assert.match(item.initials,/^[A-Z0-9]+$/);assert.match(item.officialProfileUrl,/^https:\/\/cse\.bracu\.ac\.bd\/faculty_profile\/\d+(?:\/[^/]+)?$/);
    assert.equal(urls.has(item.officialProfileUrl),false);urls.add(item.officialProfileUrl);
    const slug=decodeURIComponent(item.officialProfileUrl.split('/').at(-1)).replaceAll('_',' ');
    const identity=value=>value.toLowerCase().replace(/^(?:dr|mr|ms)\.?\s+/,'').replace(/[^a-z0-9]/g,'');
    if(!/^\d+$/.test(slug))assert.equal(identity(slug),identity(item.name),'Official URL must identify the same supervisor');
    assert.equal(names.has(item.name),false);names.add(item.name);
  }
});

test('Directory reads public designation metadata and never reads reviews for an unauthorized viewer',async()=>{
  let columns;const data=compile('src/lib/data/faculty.ts',{'./safe-errors':{throwSafeDataError:e=>{throw e}},'@/lib/auth/require-brac-user':{requireBracUser:async()=>{throw Error('Sign in')}}});
  const result=await data.getFacultyDirectory({from(table){assert.equal(table,'faculty_public');return {select(value){columns=value;return this},order:async()=>({data:records,error:null})}}});
  assert.ok(columns.includes('official_profile'));assert.equal(result.canViewReviews,false);assert.equal(result.faculty[0].official_profile.designation,'Lecturer');assert.equal(result.faculty[0].reviews.length,0);
});
test('Directory preserves review-version summaries/profile links and filters through actual page state',async()=>{
  const h=hooks();const utility=compile('src/lib/review-utils.ts');const ratings=compile('src/lib/faculty-review-ratings.ts',{'@/lib/review-utils':utility});
  const rows=records.map(p=>({...p,summary_note:'Synthetic profile summary',reviews:[{rating_version:1,clarity:8,responsiveness:8,fairness:8,workload:8},{rating_version:2,marking:6,responsiveness:6,responsibility:6,connection:6,recommendation_letter:6}]}));
  const Stub=({children,...props})=>React.createElement('div',props,children);
  const Page=compile('src/app/faculty/page.tsx',{react:h.api,'@/components/layout/footer':{Footer:Stub},'@/components/layout/page-header':{PageHeader:()=>null},'@/components/ui/button':{LinkButton:({children,href})=>React.createElement('a',{href},children)},'@/components/faculty/faculty-filters':{FacultyFilters:()=>null},'@/lib/faculty-directory':helpers,'@/lib/data/faculty':{getFacultyDirectory:async()=>({faculty:rows,canViewReviews:true})},'@/lib/supabase/client':{createClient:()=>({})},'@/lib/faculty-review-ratings':ratings}).default;
  const render=()=>{h.reset();return Page()};let tree=render();while(h.effects.length)h.effects.shift()();await new Promise(resolve=>setImmediate(resolve));tree=render();
  let html=renderToStaticMarkup(tree);assert.equal(nodes(tree).filter(n=>n.type==='input').length,1);assert.equal(nodes(tree).find(n=>n.type==='input').props.type,'search');assert.match(html, /<h4[^>]*>Profile Summary<\/h4>/);assert.ok(html.includes('Legacy rating'));assert.ok(html.includes('Current rating'));assert.ok(html.includes('/faculty/a'));assert.ok(html.indexOf('Ada')<html.indexOf('Beta'));
  const controls=()=>nodes(tree).find(n=>n.props.onRankingsChange);
  controls().props.onChange(['CSE']);controls().props.onRankingsChange(['Professor']);tree=render();
  html=renderToStaticMarkup(tree);assert.ok(html.includes('Ada'));assert.ok(!html.includes('Zara'));assert.ok(html.includes('1 matching supervisor'));
  controls().props.onChange([]);tree=render();assert.deepEqual(Array.from(controls().props.selectedRankings),[]);
  assert.ok(renderToStaticMarkup(tree).includes('Zara'));
  nodes(tree).find(n=>n.props.placeholder==='Name, initials, department or designation').props.onChange({target:{value:'EEE'}});tree=render();html=renderToStaticMarkup(tree);assert.ok(html.includes('Beta'));assert.ok(!html.includes('Ada'));
  nodes(tree).find(n=>n.props.placeholder==='Name, initials, department or designation').props.onChange({target:{value:'no result'}});assert.ok(renderToStaticMarkup(render()).includes('No faculty found'));
});

test('Ranking multi-select combines with department and query while preserving academic and alphabetical sorting',()=>{
  const rows=[person('p','Zoe','Professor'),person('c','Alice','C. Senior Lecturer'),person('l','Lecturer name','Lecturer'),person('a','Ben','Associate Professor & Chairperson'),person('e','Another Professor','Professor','EEE')];
  const ranks=['Professor','C. Senior Lecturer'];
  assert.deepEqual(Array.from(helpers.filterFacultyDirectory(rows,'',['CSE'],'designation',ranks),p=>p.id),['p','c']);
  assert.deepEqual(Array.from(helpers.filterFacultyDirectory(rows,'',['CSE'],'alphabetical',ranks),p=>p.id),['c','p']);
  assert.deepEqual(Array.from(helpers.filterFacultyDirectory(rows,'alice',['CSE'],'designation',ranks),p=>p.id),['c']);
  assert.deepEqual(Array.from(helpers.filterFacultyDirectory(rows,'',['CSE'],'designation',['Associate Professor']),p=>p.id),['a']);
  assert.equal(helpers.filterFacultyDirectory(rows,'',['CSE'],'designation',[]).length,4);
});

function mobileFilterHarness(mobile=true) {
  const h=hooks();const listeners=new Map();const breakpointListeners=new Set();const focused=[];
  class FakeNode {}
  const inside=new FakeNode();const outside=new FakeNode();
  const details={open:false,contains:target=>target===inside};
  const media={matches:mobile,addEventListener(type,fn){assert.equal(type,'change');breakpointListeners.add(fn)},removeEventListener(type,fn){assert.equal(type,'change');breakpointListeners.delete(fn)}};
  const document={addEventListener(type,fn){listeners.set(type,fn)},removeEventListener(type,fn){assert.equal(listeners.get(type),fn);listeners.delete(type)}};
  const Component=compile('src/components/faculty/faculty-filters.tsx',{react:h.api,'@/components/ui/button':{Button}},{window:{matchMedia:()=>media},document,Node:FakeNode}).FacultyFilters;
  let selected=['CSE'];let selectedRankings=['Professor'];let tree;
  const render=()=>{
    h.reset();tree=Component({options:helpers.departmentOptions(records),selected,onChange:value=>selected=value,rankings:[...helpers.DESIGNATION_ORDER,helpers.UNVERIFIED_DESIGNATION],selectedRankings,onRankingsChange:value=>selectedRankings=value});
    tree.props.ref.current=details;
    nodes(tree).find(n=>n.type==='summary').props.ref.current={focus:options=>focused.push(options)};
    while(h.effects.length)h.effects.shift()();
    return tree;
  };
  const toggle=value=>{details.open=value;tree.props.onToggle({target:details,currentTarget:details});return render()};
  render();
  return {render,toggle,listeners,breakpointListeners,media,inside,outside,details,focused,dispose:h.dispose,get tree(){return tree},get selected(){return selected},get selectedRankings(){return selectedRankings}};
}

test('Mobile filter outside tap and Escape close without resetting selections; inside taps remain open',()=>{
  const f=mobileFilterHarness();f.toggle(true);
  let summary=nodes(f.tree).find(n=>n.type==='summary');assert.equal(summary.props['aria-expanded'],true);
  assert.equal(summary.props['aria-controls'],nodes(f.tree).find(n=>n.props.role==='region').props.id);
  f.listeners.get('pointerdown')({target:f.inside});f.render();assert.equal(f.tree.props.open,true);
  f.listeners.get('pointerdown')({target:f.outside});f.render();assert.equal(f.tree.props.open,false);assert.equal(f.listeners.size,0);
  f.toggle(true);let prevented=false;f.listeners.get('keydown')({key:'Escape',preventDefault(){prevented=true}});f.render();
  assert.equal(f.tree.props.open,false);assert.equal(prevented,true);assert.equal(f.focused.length,1);assert.equal(f.focused[0].preventScroll,true);
  assert.deepEqual(Array.from(f.selected),['CSE']);assert.deepEqual(Array.from(f.selectedRankings),['Professor']);
  f.toggle(true);assert.equal(nodes(f.tree).find(n=>n.props.name==='ranking' && n.props.value==='Professor').props.checked,true);
  f.toggle(false);assert.equal(f.tree.props.open,false);f.dispose();assert.equal(f.breakpointListeners.size,0);
});

test('Nested ranking toggles do not close the filter; breakpoint changes close it and listeners clean up on unmount',()=>{
  const f=mobileFilterHarness();f.toggle(true);
  f.tree.props.onToggle({target:f.inside,currentTarget:{open:false}});f.render();assert.equal(f.tree.props.open,true);
  f.media.matches=false;for(const listener of f.breakpointListeners)listener();f.render();assert.equal(f.tree.props.open,false);
  assert.deepEqual(Array.from(f.selectedRankings),['Professor']);assert.equal(f.listeners.size,0);
  f.media.matches=true;f.toggle(true);assert.equal(f.listeners.size,2);f.dispose();assert.equal(f.listeners.size,0);assert.equal(f.breakpointListeners.size,0);
});

test('Desktop dropdown retains native toggle behavior rather than mobile outside/Escape dismissal',()=>{
  const f=mobileFilterHarness(false);f.toggle(true);
  f.listeners.get('pointerdown')({target:f.outside});f.listeners.get('keydown')({key:'Escape',preventDefault(){throw Error('Desktop event should not be intercepted')}});
  f.render();assert.equal(f.tree.props.open,true);assert.equal(f.focused.length,0);
  f.toggle(false);assert.equal(f.tree.props.open,false);f.dispose();
});
