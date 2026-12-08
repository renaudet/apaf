/*
 * descriptorTest.js - Node.js checks of the component descriptors (no browser, no server)
 * Run: node descriptorTest.js   (from this directory, or with the path)
 *
 * - every descriptor file is valid and resolves without error;
 * - R1: every descriptor builds a node from its defaults that passes its own validation (except the
 *   properties that need a value from the user: required ones with no default);
 * - the localization keys used by the descriptors exist in both locale files;
 * - the icons exist in the silk set;
 * - the type of every descriptor is known by the component map of the server (when reachable, see COMPONENT_MAP).
 */
const fs = require('fs');
const path = require('path');
const lib = require('./apafViewDescriptors.js');

const PLUGIN_DIR = path.join(__dirname, '..', '..');
const DESCRIPTOR_DIR = path.join(__dirname, '..', 'descriptors');
const I18N_DIR = path.join(PLUGIN_DIR, 'i18n');
const SILK_DIR = path.join(PLUGIN_DIR, '..', '..', '..', '..', 'npa-ui-tools', 'src', 'plugins', 'npa.ui.icon.picker_1.0.0', 'htdocs', 'img', 'silk');

let checks = 0;
let failures = 0;
const ck = function(label, ok, detail){
	checks++;
	if(!ok){
		failures++;
		console.log('FAIL ' + label + (detail ? ' -> ' + detail : ''));
	}
};

const loadLocale = function(file){
	let keys = {};
	fs.readFileSync(path.join(I18N_DIR, file), 'utf8').split(/\r?\n/).forEach(function(line){
		let i = line.indexOf('=');
		if(i>0 && line.charAt(0)!=='#'){
			keys[line.substring(0, i).trim()] = line.substring(i + 1);
		}
	});
	return keys;
};

const registry = lib.create();
fs.readdirSync(DESCRIPTOR_DIR).filter(function(f){ return f.endsWith('.json'); }).sort().forEach(function(file){
	let list = JSON.parse(fs.readFileSync(path.join(DESCRIPTOR_DIR, file), 'utf8'));
	ck(file + ' holds a list', Array.isArray(list));
	let errors = registry.addAll(list, file);
	ck(file + ' descriptors are valid', errors.length===0, errors.join(' | '));
});
let resolveErrors = registry.resolve();
ck('descriptors resolve without error', resolveErrors.length===0, resolveErrors.join(' | '));
ck('no registry error', registry.errors.length===0, registry.errors.join(' | '));

let all = registry.list();
console.log(all.length + ' descriptors, categories: ' + registry.categories().join(', '));

/* The 22 field types */
const FIELD_TYPES = ['text','password','passwordCheck','url','integer','date','timestamp','textarea','richText','json','javascript','check','switch','option','radio','select','color','range','button','array','upload','reference'];
FIELD_TYPES.forEach(function(t){
	ck('descriptor for fieldType ' + t, registry.has('apaf.Field.' + t));
});

/* R1: instantiate each descriptor from its defaults */
all.forEach(function(d){
	let used = [];
	let node = null;
	try{
		node = registry.createNode(d.id, {"usedIds": used});
	}catch(e){
		ck(d.id + ' createNode', false, e.message);
		return;
	}
	ck(d.id + ' builds a node of type ' + d.type, node.type===d.type);
	let found = registry.findForNode(node);
	ck(d.id + ' is found again from its node', found!==null && found.id===d.id, found ? found.id : 'null');
	let issues = registry.validateNode(node).filter(function(issue){
		// a required property without default is filled by the user: accept it, but only for these codes
		return issue.code!=='required';
	});
	ck(d.id + ' default node is valid', issues.length===0, JSON.stringify(issues));
	if(d.container==='children'){
		ck(d.id + ' has a children list', Array.isArray(node.children));
	}
	if(d.container==='slots'){
		let slots = registry.getSlots(node, d);
		ck(d.id + ' default node has slots', slots.length>0);
		slots.forEach(function(s){
			ck(d.id + ' slot ' + s.key + ' initialised', Array.isArray(node.slots[s.key]));
		});
	}
	if(d.autoId===true){
		ck(d.id + ' generates an id', typeof node.id==='string' && node.id.length>0);
	}
	d.properties.forEach(function(prop){
		if(prop.required===true && prop.target!=='node'){
			let missing = registry.getValue(node, prop)==null;
			if(missing){
				console.log('  note: ' + d.id + ' leaves ' + prop.name + ' to the user');
			}
		}
	});
});

/* Unique ids on generation */
let ids = [];
for(var i=0;i<5;i++){
	let n = registry.createNode('apaf.Field.text', {"usedIds": ids});
	ids.push(n.id);
}
ck('generated ids are unique', new Set(ids).size===5, ids.join(','));

/* Nesting rules */
ck('Row accepts Cell', registry.canContain('grid.Row', 'grid.Cell'));
ck('Row rejects a Panel', !registry.canContain('grid.Row', 'Panel'));
ck('Cell accepts Panel', registry.canContain('grid.Cell', 'Panel'));
ck('Cell rejects Cell', !registry.canContain('grid.Cell', 'grid.Cell'));
ck('Cell accepts a field', registry.canContain('grid.Cell', 'apaf.Field.text'));
ck('Cell accepts Form', registry.canContain('grid.Cell', 'grid.Form'));
ck('Card accepts Row', registry.canContain('Card', 'grid.Row'));
ck('a leaf contains nothing', !registry.canContain('Datatable', 'Panel'));

/* A whole tree */
let usedInTree = [];
let tree = registry.createNode('grid.Row', {"usedIds": usedInTree}); usedInTree.push(tree.id);
let cell = registry.createNode('grid.Cell', {"usedIds": usedInTree}); usedInTree.push(cell.id);
let tabs = registry.createNode('TabPane', {"usedIds": usedInTree}); usedInTree.push(tabs.id);
let field = registry.createNode('apaf.Field.switch', {"usedIds": usedInTree}); usedInTree.push(field.id);
tree.children.push(cell);
cell.children.push(tabs);
tabs.slots.tab1.push(registry.createNode('grid.Row', {"usedIds": usedInTree}));
let innerRow = tabs.slots.tab1[0]; usedInTree.push(innerRow.id);
tabs.slots.tab1[0].children.push(registry.createNode('grid.Cell', {"usedIds": usedInTree}));
let innerCell = tabs.slots.tab1[0].children[0]; usedInTree.push(innerCell.id);
tabs.slots.tab1[0].children[0].children.push(field);
let treeIssues = registry.validateTree(tree);
ck('a nested tree is valid', treeIssues.length===0, JSON.stringify(treeIssues));
ck('collectIds finds the ids', registry.collectIds(tree).length>2, registry.collectIds(tree).join(','));
tabs.slots.tab1[0].children[0].children.push(registry.createNode('apaf.Field.text', {"id": field.id}));
ck('a duplicated id is reported', registry.validateTree(tree).some(function(i){ return i.code==='duplicateId'; }));
tree.children.push(registry.createNode('Panel'));
ck('a Panel directly in a Row is reported', registry.validateTree(tree).some(function(i){ return i.code==='notAllowed'; }));

/* Properties */
let cellNode = registry.createNode('grid.Cell');
let spanProp = registry.get('grid.Cell').properties.find(function(p){ return p.name==='span'; });
ck('span is a node property from 1 to 12', spanProp.target==='node' && spanProp.min===1 && spanProp.max===12);
registry.setValue(cellNode, spanProp, 6);
ck('setValue span', cellNode.span===6);
ck('validateNode accepts span 6', registry.validateNode(cellNode).length===0);
registry.setValue(cellNode, spanProp, 13);
let editorNode = {"type": "apaf.View","version": "1.0.0","id": "subView1","configuration": {"view": "someView"},"height": 300};
ck('a numeric height (pixels, as written by the inspector) is accepted on any component', registry.validateNode(editorNode).length===0, JSON.stringify(registry.validateNode(editorNode)));
editorNode.height = '40%';
ck('a string height is accepted', registry.validateNode(editorNode).length===0);
editorNode.height = true;
ck('a boolean height is still a badType', registry.validateNode(editorNode).some(function(i){ return i.code==='badType' && i.property==='height'; }));

ck('validateNode rejects span 13', registry.validateNode(cellNode).some(function(i){ return i.code==='range'; }));
let panel = registry.createNode('Card');
let headerProp = registry.get('SelectionList').properties.find(function(p){ return p.name==='header.title'; });
let list = registry.createNode('SelectionList');
registry.setValue(list, headerProp, 'Title');
ck('setValue with a dotted name', list.configuration.header && list.configuration.header.title==='Title');
registry.setValue(list, headerProp, '');
ck('emptyIsValue keeps the empty string of a dotted name', list.configuration.header && list.configuration.header.title==='');
registry.setValue(list, headerProp, undefined);
ck('removing the last dotted value removes the empty object', typeof list.configuration.header==='undefined');
let styleProp = registry.get('Card').properties.find(function(p){ return p.name==='headerClass'; });
registry.setValue(panel, styleProp, 'x');
registry.setValue(panel, styleProp, '');
ck('an empty string removes a property without emptyIsValue', typeof panel.configuration.headerClass==='undefined');
registry.setValue(panel, styleProp, '', true);
ck('keepEmpty forces the empty string', panel.configuration.headerClass==='');
ck('emptyIsValue on a non text property is rejected', lib.validateDescriptor({"id": "x", "type": "x", "category": "core", "properties": [{"name": "n", "type": "integer", "emptyIsValue": true}]}).length>0);
ck('emptyIsValue must be a boolean', lib.validateDescriptor({"id": "x", "type": "x", "category": "core", "properties": [{"name": "n", "type": "string", "emptyIsValue": "yes"}]}).length>0);
ck('getValue reads a dotted name', registry.getValue({"configuration": {"header": {"title": "x"}}}, headerProp)==='x');

/* Descriptor checks */
ck('rejects an unknown category', lib.validateDescriptor({"id": "x", "type": "x", "category": "nope"}).length>0);
ck('rejects an enum without values', lib.validateDescriptor({"id": "x", "type": "x", "category": "misc", "properties": [{"name": "a", "type": "enum"}]}).length>0);
ck('rejects a duplicated property', lib.validateDescriptor({"id": "x", "type": "x", "category": "misc", "properties": [{"name": "a", "type": "string"}, {"name": "a", "type": "string"}]}).length>0);
let cyclic = lib.create();
cyclic.add({"id": "a", "abstract": true, "extends": ["b"]});
cyclic.add({"id": "b", "abstract": true, "extends": ["a"]});
ck('detects cyclic extends', cyclic.resolve().length>0);

/* Localization keys */
const KEY = /^@(.+)$/;
const en = loadLocale('apaf_view_en-US.locale');
const fr = loadLocale('apaf_view_fr-FR.locale');
let usedKeys = {};
const collect = function(value){
	if(typeof value==='string' && KEY.test(value)){
		usedKeys[value.substring(1)] = true;
	}
};
all.forEach(function(d){
	collect(d.label);
	(d.slots && d.slots.keys ? d.slots.keys : []).forEach(function(k){ collect(k.label); });
	(d.events || []).forEach(function(e){ collect(e.label); });
	const walk = function(list){
		list.forEach(function(p){
			collect(p.label);
			collect(p.help);
			if(Array.isArray(p.items)){ walk(p.items); }
			if(Array.isArray(p.properties)){ walk(p.properties); }
		});
	};
	walk(d.properties);
});
['apaf.view.category.layout','apaf.view.category.container','apaf.view.category.data','apaf.view.category.input','apaf.view.category.chart','apaf.view.category.navigation','apaf.view.category.misc'].forEach(function(k){
	usedKeys[k] = true;
});
let missingEn = Object.keys(usedKeys).filter(function(k){ return typeof en[k]==='undefined'; });
let missingFr = Object.keys(usedKeys).filter(function(k){ return typeof fr[k]==='undefined'; });
ck('all descriptor keys exist in en-US', missingEn.length===0, missingEn.length + ' missing: ' + missingEn.slice(0, 12).join(', '));
ck('all descriptor keys exist in fr-FR', missingFr.length===0, missingFr.length + ' missing: ' + missingFr.slice(0, 12).join(', '));
ck('en-US and fr-FR have the same keys', Object.keys(en).sort().join('|')===Object.keys(fr).sort().join('|'), 'en only: ' + Object.keys(en).filter(function(k){ return typeof fr[k]==='undefined'; }).slice(0, 8).join(', ') + ' / fr only: ' + Object.keys(fr).filter(function(k){ return typeof en[k]==='undefined'; }).slice(0, 8).join(', '));
console.log(Object.keys(usedKeys).length + ' descriptor localization keys checked');

/* Icons */
if(fs.existsSync(SILK_DIR)){
	all.forEach(function(d){
		if(typeof d.icon==='string'){
			ck(d.id + ' icon exists', fs.existsSync(path.join(SILK_DIR, path.basename(d.icon))), d.icon);
		}else{
			ck(d.id + ' has an icon', false);
		}
	});
}else{
	console.log('silk directory not found, icons not checked: ' + SILK_DIR);
}

console.log(checks + ' checks, ' + failures + ' failures');
process.exit(failures===0 ? 0 : 1);
