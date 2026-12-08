/*
 * editModelTest.js - Node.js checks of the editing model (apafViewEditModel.js), no browser, no server
 * Run: node editModelTest.js
 */
const fs = require('fs');
const path = require('path');
const descriptors = require('./apafViewDescriptors.js');
const editModel = require('./apafViewEditModel.js');

const PLUGIN_DIR = path.join(__dirname, '..', '..');
const DESCRIPTOR_DIR = path.join(__dirname, '..', 'descriptors');
const SAMPLE_DIR = path.join(__dirname, '..', 'samples');

let checks = 0;
let failures = 0;
const ck = function(label, ok, detail){
	checks++;
	if(!ok){
		failures++;
		console.log('FAIL ' + label + (detail ? ' -> ' + detail : ''));
	}
};
const codeOf = function(fn){
	try{
		fn();
		return null;
	}catch(e){
		return e.code || ('!' + e.message);
	}
};
const json = function(v){ return JSON.stringify(v); };

const registry = descriptors.create();
fs.readdirSync(DESCRIPTOR_DIR).filter(function(f){ return f.endsWith('.json'); }).forEach(function(f){
	registry.addAll(JSON.parse(fs.readFileSync(path.join(DESCRIPTOR_DIR, f), 'utf8')), f);
});
registry.resolve();
ck('registry without error', registry.errors.length===0, registry.errors.join(' | '));

/* A helper: a model with row > cell > (card > content), and a datatable */
const buildModel = function(){
	let m = editModel.create(registry);
	let cell = m.addNode(m.root, null, 'grid.Cell');
	return {"m": m, "cell": cell};
};

/* --- New model --- */
(function(){
	let m = editModel.create(registry);
	ck('new model has a grid.Row root', m.root.type==='grid.Row' && Array.isArray(m.root.children));
	ck('new model is not dirty', m.isDirty()===false && !m.canUndo() && !m.canRedo());
	ck('toJSON returns a copy', m.toJSON().root!==m.root && json(m.toJSON().root)===json(m.root));
	let events = [];
	let off = m.on(function(e){ events.push(e.type + ':' + e.action); });
	m.addNode(m.root, null, 'grid.Cell');
	m.undo();
	m.redo();
	ck('events add/undo/redo', json(events)===json(['add:do','add:undo','add:redo']), json(events));
	off();
	m.undo();
	ck('listener unregistered', events.length===3);
})();

/* --- Add: nesting rules --- */
(function(){
	let b = buildModel();
	let m = b.m;
	ck('cell not allowed in a row of a cell', m.checkAdd(b.cell, null, 'grid.Cell')==='notAllowed');
	ck('a row accepts only cells', m.checkAdd(m.root, null, 'Card')==='notAllowed' && m.checkAdd(m.root, null, 'grid.Cell')===null);
	ck('unknown descriptor', m.checkAdd(m.root, null, 'Nope')==='unknownDescriptor');
	ck('abstract descriptor refused', m.checkAdd(m.root, null, '_node')==='unknownDescriptor');
	ck('leaf is not a container', (function(){
		let t = m.addNode(b.cell, null, 'Toolbar');
		return m.checkAdd(t, null, 'Card')==='notContainer';
	})());
	let card = m.addNode(b.cell, null, 'Card');
	ck('card has a content slot', m.registry.getChildLists(card).some(function(l){ return l.key==='content'; }));
	ck('slot is required for a card', m.checkAdd(card, null, 'Toolbar')==='noSuchSlot' && m.checkAdd(card, 'content', 'Toolbar')===null);
	ck('addNode refuses the wrong slot', codeOf(function(){ m.addNode(card, null, 'Toolbar'); })==='noSuchSlot');
	ck('addNode refuses a bad index', codeOf(function(){ m.addNode(card, 'content', 'Toolbar', 5); })==='badIndex');
	ck('addNode refuses a parent out of the tree', codeOf(function(){ m.addNode({"type": "grid.Row","children": []}, null, 'grid.Cell'); })==='notInTree');
	let before = json(m.toJSON());
	codeOf(function(){ m.addNode(m.root, null, 'Card'); });
	ck('failure leaves the model unchanged', json(m.toJSON())===before);
	let tb = m.addNode(card, 'content', 'Toolbar');
	ck('node added in the slot', card.slots.content[0]===tb && typeof tb.id==='string');
	let tb2 = m.addNode(card, 'content', 'Toolbar', 0);
	ck('unique generated ids', tb2.id!==tb.id && card.slots.content[0]===tb2);
	ck('getAddable of a row = cells', json(m.getAddable(m.root, null).map(function(d){ return d.id; }))==='["grid.Cell"]');
	ck('getAddable of a cell excludes cell', m.getAddable(b.cell, null).length>10 && m.getAddable(b.cell, null).every(function(d){ return d.id!=='grid.Cell'; }));
	ck('getAddable of a leaf is empty', m.getAddable(tb, null).length===0);
	let copy = {"type": "Toolbar","version": "1.0.0","id": tb.id};
	ck('copy with a used id refused', codeOf(function(){ m.addNode(card, 'content', copy); })==='duplicateId');
	copy.id = 'freeId';
	ck('copy with a free id accepted and copied', m.addNode(card, 'content', copy)!==copy);
})();

/* --- Undo / redo of the add --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let base = json(m.toJSON());
	let card = m.addNode(b.cell, null, 'Card');
	m.addNode(card, 'content', 'Toolbar');
	let full = json(m.toJSON());
	ck('dirty after change', m.isDirty());
	m.undo();
	m.undo();
	m.undo();
	ck('three undo go back to the new model', json(m.toJSON())===json(editModel.create(registry).toJSON()) && !m.canUndo());
	ck('not dirty at the origin', m.isDirty()===false);
	m.redo();
	m.redo();
	m.redo();
	ck('three redo restore the model', json(m.toJSON())===full && !m.canRedo());
	ck('same objects after undo / redo', m.root.children[0]===b.cell);
	m.undo();
	m.addNode(m.root, null, 'grid.Cell');
	ck('a new change clears the redo list', m.canRedo()===false);
	ck('undo on an empty history is false', editModel.create(registry).undo()===false && editModel.create(registry).redo()===false);
})();

/* --- Remove --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let card = m.addNode(b.cell, null, 'Card');
	let tb = m.addNode(card, 'content', 'Toolbar');
	ck('root cannot be removed', codeOf(function(){ m.removeNode(m.root); })==='rootRemoval');
	ck('node out of the tree', codeOf(function(){ m.removeNode({"type": "Card"}); })==='notInTree');
	let full = json(m.toJSON());
	m.removeNode(card);
	ck('subtree removed', b.cell.children.length===0 && !m.contains(tb));
	m.undo();
	ck('undo restores the subtree', json(m.toJSON())===full && b.cell.children[0]===card);
	m.redo();
	ck('redo removes again', b.cell.children.length===0);
	m.undo();
	m.removeNode(tb);
	ck('slot content removed', card.slots.content.length===0);
	m.undo();
	ck('slot content restored at the same index', card.slots.content[0]===tb);
})();

/* --- Move --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let cell2 = m.addNode(m.root, null, 'grid.Cell');
	let card = m.addNode(b.cell, null, 'Card');
	let tbA = m.addNode(cell2, null, 'Toolbar');
	let tbB = m.addNode(cell2, null, 'Toolbar');
	let tbC = m.addNode(cell2, null, 'Toolbar');
	let full = json(m.toJSON());
	ck('moveUp of the first is false', m.moveUp(tbA)===false);
	ck('moveDown of the last is false', m.moveDown(tbC)===false);
	ck('moveDown', m.moveDown(tbA)===true && cell2.children[1]===tbA && cell2.children[0]===tbB);
	ck('moveUp', m.moveUp(tbC)===true && cell2.children[1]===tbC);
	m.undo();
	m.undo();
	ck('undo of the 2 moves', json(m.toJSON())===full);
	ck('moveNode same place is false', m.moveNode(tbA, cell2, null, 0)===false);
	m.moveNode(tbA, cell2, null);
	ck('moveNode to the end of the same list', cell2.children[2]===tbA && cell2.children.length===3);
	m.undo();
	ck('move into a slot of another container', m.moveNode(tbA, card, 'content')===true && card.slots.content[0]===tbA && cell2.children.length===2);
	m.undo();
	ck('undo of the cross move', cell2.children[0]===tbA && card.slots.content.length===0);
	ck('cycle refused', codeOf(function(){ m.moveNode(b.cell, card, 'content'); })==='cyclic');
	ck('move into itself refused', codeOf(function(){ m.moveNode(card, card, 'content'); })==='cyclic');
	ck('root move refused', codeOf(function(){ m.moveNode(m.root, cell2, null); })==='rootRemoval');
	ck('nesting rule on move', codeOf(function(){ m.moveNode(card, m.root, null); })==='notAllowed');
	ck('move to a bad slot', codeOf(function(){ m.moveNode(tbA, card, null); })==='noSuchSlot');
	ck('bad index', codeOf(function(){ m.moveNode(tbA, cell2, null, 9); })==='badIndex');
	ck('model unchanged after refused moves', json(m.toJSON())===full);
})();

/* --- Properties --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let card = m.addNode(b.cell, null, 'Card');
	ck('set a configuration property', m.setProperty(card, 'label', 'Hello')===true && card.configuration.label==='Hello');
	ck('same value is a no-op', m.setProperty(card, 'label', 'Hello')===false);
	m.undo();
	ck('undo restores the default value', card.configuration.label==='Card');
	m.redo();
	m.setProperty(card, 'headerClass', 'x');
	m.setProperty(card, 'headerClass', '');
	ck('empty string removes a property without emptyIsValue', typeof (card.configuration || {}).headerClass==='undefined');
	m.undo();
	m.undo();
	m.setProperty(card, 'label', undefined);
	ck('undefined removes the property', typeof (card.configuration || {}).label==='undefined');
	m.undo();
	ck('undo of the removal', card.configuration.label==='Hello');
	ck('a node level property', m.setProperty(b.cell, 'span', 6)===true && b.cell.span===6);
	m.undo();
	ck('undo of span', b.cell.span===12);
	ck('unknown property', codeOf(function(){ m.setProperty(card, 'nope', 1); })==='unknownProperty');
	ck('dotted property creates the object', (function(){
		let sl = m.addNode(b.cell, null, 'SelectionList');
		m.setProperty(sl, 'header.title', 'T');
		m.setProperty(sl, 'header.showFilter', true);
		let ok = sl.configuration.header.title==='T' && sl.configuration.header.showFilter===true;
		m.setProperty(sl, 'header.title', undefined);
		m.setProperty(sl, 'header.showFilter', undefined);
		return ok && typeof sl.configuration.header==='undefined';
	})());
	ck('an object property is set as a whole', (function(){
		let dt = m.addNode(b.cell, null, 'Datatable');
		m.setProperty(dt, 'datasource', {"type": "local","uri": "/x"});
		return dt.configuration.datasource.uri==='/x' && codeOf(function(){ m.setProperty(dt, 'datasource.type', 'local'); })==='unknownProperty';
	})());
	ck('property object accepted instead of a name', (function(){
		let d = m.registry.findForNode(card);
		let prop = d.properties.filter(function(p){ return p.name==='label'; })[0];
		return m.setProperty(card, prop, 'Other')===true && card.configuration.label==='Other';
	})());
	ck('node out of the tree', codeOf(function(){ m.setProperty({"type": "Card"}, 'label', 'x'); })==='notInTree');
})();

/* --- Empty string: a value or the absence, according to the descriptor (emptyIsValue) --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let card = m.addNode(b.cell, null, 'Card');
	ck('label of a card keeps an empty string (emptyIsValue)', m.setProperty(card, 'label', '')===true && card.configuration.label==='');
	ck('empty label is not reported missing', !m.validate().some(function(i){ return i.property==='label'; }), json(m.validate()));
	m.undo();
	ck('undo of the empty label gives the default back', card.configuration.label==='Card');
	m.redo();
	ck('redo puts the empty string back', card.configuration.label==='');
	ck('undefined still removes it', m.setProperty(card, 'label', undefined)===true && typeof card.configuration.label==='undefined');
	ck('removed required label is reported', m.validate().some(function(i){ return i.code==='required' && i.property==='label'; }));
	m.undo();
	ck('undo of the removal restores the empty string', card.configuration.label==='');
	ck('empty and undefined differ', m.setProperty(card, 'label', undefined)===true);
	m.undo();
	let sl = m.addNode(b.cell, null, 'SelectionList');
	m.setProperty(sl, 'header.title', '');
	ck('dotted property keeps the empty string and its parent', sl.configuration.header.title==='');
	let t = m.addNode(b.cell, null, 'Toolbar');
	m.setProperty(t, 'actions', [{"actionId": "a","label": ""}]);
	ck('empty string kept inside an array of objects', t.configuration.actions[0].label==='');
	let idProp = m.registry.findForNode(card).properties.filter(function(p){ return p.name==='headerClass'; })[0];
	ck('a property without emptyIsValue still drops the empty string', m.setProperty(card, 'headerClass', 'x')===true && m.setProperty(card, 'headerClass', '')===true && typeof card.configuration.headerClass==='undefined' && !idProp.emptyIsValue);
	ck('descriptor flag must be a boolean on a text property', registry.constructor!==undefined && descriptors.validateDescriptor({"id": "x","type": "x","category": "core","properties": [{"name": "n","type": "integer","emptyIsValue": true}]}).length>0);
})();

/* --- Raw replacement of a node --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let card = m.addNode(b.cell, null, 'Card');
	let tb = m.addNode(card, 'content', 'Toolbar');
	let before = json(m.toJSON());
	let fresh = m.replaceNode(card, {"id": card.id,"type": "Card","version": "1.0.0","configuration": {"label": "Raw","icon": "/uiTools/img/silk/user.png"},"slots": {"content": []}});
	ck('replaceNode returns a new node put at the same place', fresh!==card && b.cell.children[0]===fresh && fresh.configuration.label==='Raw' && !m.contains(tb));
	m.undo();
	ck('undo puts the same node and subtree back', b.cell.children[0]===card && card.slots.content[0]===tb && json(m.toJSON())===before);
	m.redo();
	ck('redo puts the replacement back', b.cell.children[0]===fresh);
	m.undo();
	let copy = {"type": "Mystery","id": "mystery1","configuration": {"a": 1}};
	let mystery = m.replaceNode(card, copy);
	ck('a node of an unknown type can replace a node', mystery.type==='Mystery' && mystery!==copy && b.cell.children[0]===mystery);
	ck('the unknown type is reported by the validation', m.validate().some(function(i){ return i.code==='unknownType'; }));
	let edited = m.replaceNode(mystery, {"type": "Mystery","id": "mystery1","configuration": {"a": 2}});
	ck('an unknown node can be edited again', edited.configuration.a===2 && b.cell.children[0]===edited);
	m.undo();
	m.undo();
	ck('undo of two replacements', b.cell.children[0]===card);
	let other = m.addNode(b.cell, null, 'Toolbar');
	ck('id used outside the subtree refused', codeOf(function(){ m.replaceNode(card, {"type": "Card","id": other.id}); })==='duplicateId');
	ck('own ids can be reused', codeOf(function(){ m.replaceNode(card, {"type": "Card","id": card.id,"configuration": {"label": "ok","icon": "/uiTools/img/silk/user.png"},"slots": {"content": [{"type": "Toolbar","id": tb.id,"configuration": {"actions": []}}]}}); })===null);
	m.undo();
	ck('no type refused', codeOf(function(){ m.replaceNode(card, {"id": "x"}); })==='badValue');
	ck('array refused', codeOf(function(){ m.replaceNode(card, []); })==='badValue');
	ck('nesting rule', codeOf(function(){ m.replaceNode(card, {"type": "grid.Cell","id": "cc"}); })==='notAllowed');
	ck('node out of the tree', codeOf(function(){ m.replaceNode({"type": "Card"}, {"type": "Card"}); })==='notInTree');
	let root = m.replaceNode(m.root, {"type": "grid.Row","children": []});
	ck('the root can be replaced', m.root===root && m.definition.root===root);
	m.undo();
	ck('undo of the root replacement', m.root.children.length===1 && m.root.children[0]===b.cell);
})();

/* --- Coalescing --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let card = m.addNode(b.cell, null, 'Card');
	let depth = m.stack.length;
	'Hello'.split('').forEach(function(c, i){
		m.setProperty(card, 'label', 'Hello'.substring(0, i + 1), {"coalesce": true});
	});
	ck('typing is one history entry', m.stack.length===depth + 1);
	ck('value is the last one', card.configuration.label==='Hello');
	m.undo();
	ck('one undo reverts the whole typing', card.configuration.label==='Card');
	m.redo();
	ck('redo gives the last value', card.configuration.label==='Hello');
	m.setProperty(card, 'icon', '/uiTools/img/silk/user.png', {"coalesce": true});
	ck('another property is not merged', m.stack.length===depth + 2);
	m.markSaved();
	m.setProperty(card, 'icon', '/uiTools/img/silk/user_add.png', {"coalesce": true});
	ck('no merge into a saved state', m.stack.length===depth + 3 && m.isDirty());
	m.undo();
	ck('saved state recognised after undo', m.isDirty()===false);
})();

/* --- Rename + references --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let table = m.addNode(b.cell, null, 'Datatable');
	let form = m.addNode(b.cell, null, 'grid.Form');
	m.setProperty(form, 'selectionProvider', table.id);
	ck('reference set', form.configuration.selectionProvider===table.id);
	let oldId = table.id;
	ck('rename returns true', m.setProperty(table, 'id', 'customerTable')===true && table.id==='customerTable');
	ck('references follow the rename', form.configuration.selectionProvider==='customerTable');
	m.undo();
	ck('undo restores id and references', table.id===oldId && form.configuration.selectionProvider===oldId);
	m.redo();
	ck('duplicate id refused', codeOf(function(){ m.setProperty(form, 'id', 'customerTable'); })==='duplicateId');
	ck('empty id refused', codeOf(function(){ m.renameNode(form, ''); })==='badValue');
	ck('same id is a no-op', m.renameNode(form, form.id)===false);
	ck('rename does not break validation of refs', m.validate().filter(function(i){ return i.code==='unknownRef'; }).length===0);
})();

/* --- References, removal --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let table = m.addNode(b.cell, null, 'Datatable');
	let form = m.addNode(b.cell, null, 'grid.Form');
	m.setProperty(form, 'selectionProvider', table.id);
	let refs = m.getExternalReferences(table);
	ck('external reference found', refs.length===1 && refs[0].node===form && refs[0].property==='selectionProvider');
	ck('no reference inside the subtree', m.getExternalReferences(form).length===0);
	m.removeNode(table);
	ck('removal without cleaning leaves a dangling ref', m.validate().some(function(i){ return i.code==='unknownRef'; }));
	m.undo();
	m.removeNode(table, {"cleanReferences": true});
	ck('cleaning clears the reference', typeof form.configuration.selectionProvider==='undefined' && !m.validate().some(function(i){ return i.code==='unknownRef'; }));
	m.undo();
	ck('undo restores node and reference', form.configuration.selectionProvider===table.id && m.contains(table));
})();

/* --- Validation of the references --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let card = m.addNode(b.cell, null, 'Card');
	let form = m.addNode(b.cell, null, 'grid.Form');
	m.setProperty(form, 'selectionProvider', card.id);
	let issues = m.validate();
	ck('badRefType on a ref to a Card', issues.some(function(i){ return i.code==='badRefType' && i.property==='selectionProvider'; }), json(issues));
	ck('issuesFor selects by node', m.issuesFor(form, issues).length>=1 && m.issuesFor(card, issues).every(function(i){ return i.code!=='badRefType'; }));
	m.setProperty(form, 'selectionProvider', 'ghost');
	ck('unknownRef', m.validate().some(function(i){ return i.code==='unknownRef' && i.value==='ghost'; }));
	m.setProperty(b.cell, 'span', 13);
	ck('range on span', m.validate().some(function(i){ return i.code==='range' && i.property==='span'; }));
	m.setProperty(card, 'id', 'bad id');
	ck('pattern on an id (badFormat)', m.validate().some(function(i){ return i.code==='badFormat' && i.property==='id'; }), json(m.validate()));
})();

/* --- Slot lists (tabs / sections) --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let tabs = m.addNode(b.cell, null, 'TabPane');
	let slots = m.registry.getSlots(tabs).map(function(s){ return s.key; });
	ck('tab pane has 2 default slots', json(slots)==='["tab1","tab2"]');
	let tb = m.addNode(tabs, 'tab1', 'Toolbar');
	let next = [{"id": 'tab1',"label": 'One'},{"id": 'tab2',"label": 'Two'},{"id": 'tab3',"label": 'Three'}];
	m.setProperty(tabs, 'tabs', next);
	ck('added tab gets an empty slot', Array.isArray(tabs.slots.tab3) && tabs.slots.tab1[0]===tb);
	let withoutTab2 = [{"id": 'tab1',"label": 'One'},{"id": 'tab3',"label": 'Three'}];
	m.setProperty(tabs, 'tabs', withoutTab2);
	ck('empty slot removed with its tab', typeof tabs.slots.tab2==='undefined');
	m.undo();
	ck('undo restores the slots', Array.isArray(tabs.slots.tab2) && tabs.slots.tab3.length===0);
	let renamed = [{"id": 'first',"label": 'One'},{"id": 'tab2',"label": 'Two'},{"id": 'tab3',"label": 'Three'}];
	m.setProperty(tabs, 'tabs', renamed);
	ck('renamed tab keeps its nodes', tabs.slots.first[0]===tb && typeof tabs.slots.tab1==='undefined');
	m.undo();
	ck('undo of the tab rename', tabs.slots.tab1[0]===tb && typeof tabs.slots.first==='undefined');
	ck('removing a tab that holds nodes is refused', codeOf(function(){ m.setProperty(tabs, 'tabs', [{"id": 'tab2',"label": 'Two'},{"id": 'tab3',"label": 'Three'}]); })==='slotNotEmpty');
	ck('duplicate tab keys refused', codeOf(function(){ m.setProperty(tabs, 'tabs', [{"id": 'x',"label": 'A'},{"id": 'x',"label": 'B'}]); })==='duplicateSlotKey');
	/* what the editor does once the user has chosen: move the content elsewhere, or delete it, then drop the tab */
	let without = [{"id": 'tab2',"label": 'Two'},{"id": 'tab3',"label": 'Three'}];
	let beforeChoice = json(m.toJSON());
	m.transaction(function(){
		m.getSlotContent(tabs, 'tab1').forEach(function(n){ m.moveNode(n, tabs, 'tab2'); });
		m.setProperty(tabs, 'tabs', without);
	});
	ck('content moved to another tab, then the tab dropped', tabs.slots.tab2[0]===tb && typeof tabs.slots.tab1==='undefined');
	m.undo();
	ck('one undo restores the tab and its content', json(m.toJSON())===beforeChoice && tabs.slots.tab1[0]===tb);
	m.transaction(function(){
		m.getSlotContent(tabs, 'tab1').forEach(function(n){ m.removeNode(n); });
		m.setProperty(tabs, 'tabs', without);
	});
	ck('content deleted with the tab', !m.contains(tb) && typeof tabs.slots.tab1==='undefined');
	m.undo();
	ck('one undo restores the deleted content', json(m.toJSON())===beforeChoice);
	ck('getSlotContent of an empty or unknown slot', m.getSlotContent(tabs, 'tab3').length===0 && m.getSlotContent(tabs, 'nope').length===0);
	ck('model valid after the slot changes', m.validate().filter(function(i){ return i.code==='orphanSlot'; }).length===0);
	ck('a node dropped on a removed slot is an orphan', (function(){
		let t = m.addNode(b.cell, null, 'TabPane');
		m.addNode(t, 'tab2', 'Toolbar');
		t.configuration.tabs = [{"id": 'tab1',"label": 'Only'}];
		return m.validate().some(function(i){ return i.code==='orphanSlot' && i.property==='tab2'; });
	})());
})();

/* --- Params --- */
(function(){
	let m = editModel.create(registry);
	ck('setParams', m.setParams([{"name": "customerId","type": "string"}])===true && m.definition.params[0].name==='customerId');
	ck('same params no-op', m.setParams([{"name": "customerId","type": "string"}])===false);
	m.undo();
	ck('undo removes params', typeof m.definition.params==='undefined');
	m.redo();
	m.setParams(undefined);
	ck('undefined removes params', typeof m.definition.params==='undefined');
})();

/* --- Transaction --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let depth = m.stack.length;
	let events = [];
	m.on(function(e){ events.push(e.type); });
	let card = m.transaction(function(){
		let c = m.addNode(b.cell, null, 'Card');
		m.addNode(c, 'content', 'Toolbar');
		m.setProperty(c, 'label', 'T');
		return c;
	});
	ck('transaction is one entry', m.stack.length===depth + 1 && events.join()==='transaction');
	m.undo();
	ck('one undo reverts the transaction', b.cell.children.length===0);
	m.redo();
	ck('one redo restores it', b.cell.children[0]===card && card.configuration.label==='T' && card.slots.content.length===1);
	m.undo();
	let before = json(m.toJSON());
	let code = codeOf(function(){
		m.transaction(function(){
			m.addNode(b.cell, null, 'Card');
			m.addNode(m.root, null, 'Card');
		});
	});
	ck('failing transaction is rolled back', code==='notAllowed' && json(m.toJSON())===before && m.group===null);
	ck('empty transaction adds nothing', (function(){
		let n = m.stack.length;
		m.transaction(function(){});
		return m.stack.length===n;
	})());
})();

/* --- History limits and dirty tracking --- */
(function(){
	let b = buildModel();
	let m = b.m;
	m.markSaved();
	m.addNode(b.cell, null, 'Toolbar');
	ck('dirty after a change', m.isDirty());
	m.markSaved();
	ck('clean after save', !m.isDirty());
	m.undo();
	ck('dirty after undoing a saved change', m.isDirty());
	m.redo();
	ck('clean after redo to the saved state', !m.isDirty());
	m.undo();
	m.addNode(b.cell, null, 'Card');
	ck('a new branch never matches the saved state', m.isDirty());
	m.undo();
	ck('still dirty after undoing the new branch', m.isDirty());
	for(var i=0;i<250;i++){
		m.setProperty(b.cell, 'span', (i % 11) + 1);
	}
	ck('history is bounded', m.stack.length<=200 && m.pointer===m.stack.length);
	ck('peek', m.peekUndo().kind==='set' && m.peekRedo()===null);
})();

/* --- Paths --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let card = m.addNode(b.cell, null, 'Card');
	let tb = m.addNode(card, 'content', 'Toolbar');
	ck('getPath of the root', json(m.getPath(m.root))==='[]');
	ck('getPath through a slot', json(m.getPath(tb))==='[0,0,"content/0"]', json(m.getPath(tb)));
	ck('getNode is the inverse', m.getNode(m.getPath(tb))===tb && m.getNode([])===m.root);
	ck('getNode of a bad path', m.getNode([3])===null && m.getNode([0,0,"content/4"])===null);
	ck('locate gives parent, key, index', (function(){
		let l = m.locate(tb);
		return l.parent===card && l.key==='content' && l.index===0;
	})());
	ck('issues path matches getNode', (function(){
		m.setProperty(tb, 'id', undefined);
		let issue = m.validate().filter(function(i){ return i.code==='required' && i.property==='id'; })[0];
		return !!issue && m.getNode(issue.path)===tb;
	})());
})();

/* --- The 3 samples: load, validate, edit, undo --- */
fs.readdirSync(SAMPLE_DIR).filter(function(f){ return f.endsWith('.json'); }).forEach(function(file){
	let sample = JSON.parse(fs.readFileSync(path.join(SAMPLE_DIR, file), 'utf8'));
	let m = editModel.create(registry, sample.definition);
	let issues = m.validate();
	ck(file + ' has no issue', issues.length===0, json(issues.slice(0, 3)));
	ck(file + ' round trip', json(m.toJSON())===json(sample.definition));
	let n = 0;
	m.walk(function(){ n++; return false; });
	ck(file + ' walk visits the nodes', n>3);
	let original = json(m.toJSON());
	let cells = [];
	m.walk(function(node){
		if(node.type==='grid.Cell'){
			cells.push(node);
		}
		return false;
	});
	m.setProperty(cells[0], 'span', cells[0].span===1 ? 2 : 1);
	m.removeNode(cells[cells.length-1], {"cleanReferences": true});
	m.undo();
	m.undo();
	ck(file + ' edits undone', json(m.toJSON())===original && !m.isDirty());
});

/* A view loaded with an unknown node type */
(function(){
	let m = editModel.create(registry, {"root": {"type": "grid.Row","children": [{"type": "grid.Cell","span": 12,"children": [{"id": "x1","type": "Mystery"}]}]}});
	ck('unknown type is reported, not thrown', m.validate().some(function(i){ return i.code==='unknownType' || i.code==='notAllowed'; }));
	ck('walk survives an unknown type', (function(){ let n = 0; m.walk(function(){ n++; return false; }); return n===3; })());
})();

/* --- replaceRoot --- */
(function(){
	let b = buildModel();
	let m = b.m;
	let oldRoot = m.root;
	let newRoot = {
		"id": "newScope",
		"type": "grid.Form",
		"children": [
			{
				"id": "newRow",
				"type": "grid.Row",
				"children": [
					{
						"id": "newCell",
						"type": "grid.Cell",
						"span": 12,
						"children": []
					}
				]
			}
		]
	};
	m.replaceRoot(newRoot);
	ck('replaceRoot sets new root', m.root === newRoot && m.root.id === 'newScope');
	m.undo();
	ck('undo replaceRoot restores old root', m.root === oldRoot);
	m.redo();
	ck('redo replaceRoot sets new root again', m.root === newRoot);
	ck('replaceRoot invalid root rejected', codeOf(function(){ m.replaceRoot({type: 'UnknownType'}); }) === 'unknownType');
})();

console.log(checks + ' checks, ' + failures + ' failures');
process.exit(failures===0 ? 0 : 1);
