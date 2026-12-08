/*
 * dndTest.js - Node.js checks of the drag and drop / copy / paste rules (apafViewDnd.js), no browser, no server
 * Run: node dndTest.js
 */
const fs = require('fs');
const path = require('path');
const descriptors = require('./apafViewDescriptors.js');
const editModel = require('./apafViewEditModel.js');
const dnd = require('./apafViewDnd.js');

const DESCRIPTOR_DIR = path.join(__dirname, '..', 'descriptors');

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

/* row > (cell1 > card1 > field, cell2 > panel1) ; row2 empty is not needed: a second row lives in a cell */
const build = function(){
	let m = editModel.create(registry);
	let cell1 = m.addNode(m.root, null, 'grid.Cell');
	let cell2 = m.addNode(m.root, null, 'grid.Cell');
	let card = m.addNode(cell1, null, 'Card');
	let panel = m.addNode(cell2, null, 'Panel');
	return {"m": m, "cell1": cell1, "cell2": cell2, "card": card, "panel": panel};
};

/* --- zoneFor --- */
ck('zone: container top', dnd.zoneFor(0.1, true)==='before');
ck('zone: container middle', dnd.zoneFor(0.5, true)==='inside');
ck('zone: container bottom', dnd.zoneFor(0.9, true)==='after');
ck('zone: leaf top', dnd.zoneFor(0.3, false)==='before');
ck('zone: leaf bottom', dnd.zoneFor(0.6, false)==='after');

/* --- resolveDrop: palette --- */
(function(){
	let b = build();
	let m = b.m;
	let plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": b.cell2, "zone": "inside"});
	ck('palette: card inside cell', plan.ok && plan.action==='add' && plan.parent===b.cell2 && plan.key===null && plan.index===1, json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": b.panel, "zone": "before"});
	ck('palette: before a node uses its parent list', plan.ok && plan.parent===b.cell2 && plan.index===0, json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": b.panel, "zone": "after"});
	ck('palette: after a node', plan.ok && plan.index===1, json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": m.root, "zone": "inside"});
	ck('palette: a row refuses a card', !plan.ok && plan.code==='notAllowed', json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "grid.Cell"}, {"node": m.root, "zone": "inside"});
	ck('palette: a row accepts a cell', plan.ok && plan.parent===m.root && plan.index===2, json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "grid.Cell"}, {"node": m.root, "zone": "after"});
	ck('the root has no sibling', !plan.ok && plan.code==='rootSibling', json(plan));
	let toolbar = m.addNode(b.cell1, null, 'Toolbar');
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": toolbar, "zone": "inside"});
	ck('a leaf is not a container', !plan.ok && plan.code==='notContainer', json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Nope"}, {"node": b.cell1, "zone": "inside"});
	ck('unknown descriptor', !plan.ok && plan.code==='unknownDescriptor', json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": b.cell1, "zone": "sideways"});
	ck('bad zone', !plan.ok && plan.code==='badDrop', json(plan));
	plan = dnd.resolveDrop(m, {"kind": "other"}, {"node": b.cell1, "zone": "inside"});
	ck('bad source', !plan.ok && plan.code==='badSource', json(plan));
	plan = dnd.resolveDrop(m, null, null);
	ck('null arguments', !plan.ok && plan.code==='badDrop', json(plan));
})();

/* --- resolveDrop: slots --- */
(function(){
	let b = build();
	let m = b.m;
	let plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Toolbar"}, {"node": b.card, "zone": "inside"});
	ck('card: inside picks its content slot', plan.ok && plan.parent===b.card && plan.key==='content' && plan.index===0, json(plan));
	let tp = m.addNode(b.cell1, null, 'TabPane');
	m.setProperty(tp, 'tabs', [{"id": "t1","label": "One"},{"id": "t2","label": "Two"}]);
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": tp, "zone": "inside", "slotKey": "t2"});
	ck('tabpane: the requested slot is used', plan.ok && plan.key==='t2', json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": tp, "zone": "inside"});
	ck('tabpane: the first slot by default', plan.ok && plan.key==='t1', json(plan));
	plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Card"}, {"node": tp, "zone": "inside", "slotKey": "unknown"});
	ck('tabpane: an unknown slot falls back to the first', plan.ok && plan.key==='t1', json(plan));
})();

/* --- resolveDrop / applyDrop: move --- */
(function(){
	let b = build();
	let m = b.m;
	let second = m.addNode(b.cell1, null, 'Panel');
	/* cell1 children: card, second */
	let plan = dnd.resolveDrop(m, {"kind": "node","node": b.card}, {"node": second, "zone": "after"});
	ck('move: after the next sibling is a real move', plan.ok && plan.action==='move' && plan.index===1 && !plan.noop, json(plan));
	plan = dnd.resolveDrop(m, {"kind": "node","node": b.card}, {"node": second, "zone": "before"});
	ck('move: before the next sibling is a no-op', plan.ok && plan.noop===true, json(plan));
	plan = dnd.resolveDrop(m, {"kind": "node","node": second}, {"node": b.card, "zone": "after"});
	ck('move: after the previous sibling is a no-op', plan.ok && plan.noop===true, json(plan));
	ck('applyDrop refuses a no-op', codeOf(function(){ dnd.applyDrop(m, {"kind": "node","node": second}, plan); })==='noop');
	plan = dnd.resolveDrop(m, {"kind": "node","node": second}, {"node": b.card, "zone": "before"});
	ck('move: before the previous sibling', plan.ok && plan.index===0 && !plan.noop, json(plan));
	let moved = dnd.applyDrop(m, {"kind": "node","node": second}, plan);
	ck('applyDrop moves the node', moved===second && b.cell1.children[0]===second && b.cell1.children[1]===b.card);
	m.undo();
	ck('the move is one undo step', b.cell1.children[0]===b.card && b.cell1.children[1]===second);

	plan = dnd.resolveDrop(m, {"kind": "node","node": b.card}, {"node": b.cell2, "zone": "inside"});
	ck('move: to another cell', plan.ok && plan.parent===b.cell2 && plan.index===1 && !plan.noop, json(plan));
	dnd.applyDrop(m, {"kind": "node","node": b.card}, plan);
	ck('applyDrop moves between lists', b.cell2.children[1]===b.card && b.cell1.children.length===1);
	m.undo();
	ck('undo restores the first list', b.cell1.children[0]===b.card && b.cell2.children.length===1);

	plan = dnd.resolveDrop(m, {"kind": "node","node": b.cell1}, {"node": b.card, "zone": "inside"});
	ck('move: a cell cannot go into its own card', !plan.ok, json(plan));
	plan = dnd.resolveDrop(m, {"kind": "node","node": b.cell1}, {"node": b.cell2, "zone": "inside"});
	ck('move: a cell cannot go into a cell', !plan.ok && plan.code==='notAllowed', json(plan));
	plan = dnd.resolveDrop(m, {"kind": "node","node": b.cell1}, {"node": b.cell2, "zone": "after"});
	ck('move: a cell after another cell', plan.ok && plan.parent===m.root && plan.index===1 && !plan.noop, json(plan));
	plan = dnd.resolveDrop(m, {"kind": "node","node": m.root}, {"node": b.cell2, "zone": "after"});
	ck('move: the root cannot be moved', !plan.ok && plan.code==='rootRemoval', json(plan));
	let tp = m.addNode(b.cell1, null, 'TabPane');
	let inner = m.addNode(tp, tp.slots ? Object.keys(tp.slots)[0] : null, 'Panel');
	plan = dnd.resolveDrop(m, {"kind": "node","node": tp}, {"node": inner, "zone": "inside"});
	ck('move: a node cannot go into its own descendant', !plan.ok && plan.code==='cyclic', json(plan));
	plan = dnd.resolveDrop(m, {"kind": "node","node": {"type": "Card"}}, {"node": b.cell1, "zone": "inside"});
	ck('move: a node outside the tree', !plan.ok && plan.code==='notInTree', json(plan));
})();

/* --- resolveAt: zone from the pointer --- */
(function(){
	let b = build();
	let m = b.m;
	let cellSource = {"kind": "palette","descriptorId": "grid.Cell"};
	let plan = dnd.resolveAt(m, cellSource, b.cell1, 0.5);
	ck('resolveAt: a cell over a cell lands beside it', plan.ok && plan.parent===m.root && plan.index===1, json(plan));
	plan = dnd.resolveAt(m, cellSource, b.cell1, 0.1);
	ck('resolveAt: top half lands before', plan.ok && plan.parent===m.root && plan.index===0, json(plan));
	plan = dnd.resolveAt(m, {"kind": "palette","descriptorId": "Card"}, b.cell2, 0.5);
	ck('resolveAt: the middle of a container is inside', plan.ok && plan.parent===b.cell2 && plan.zone==='inside', json(plan));
	plan = dnd.resolveAt(m, {"kind": "palette","descriptorId": "Card"}, m.root, 0.5);
	ck('resolveAt: a refusal is returned with its code', !plan.ok && plan.code, json(plan));
	let still = dnd.resolveAt(m, {"kind": "node","node": b.cell1}, b.cell2, 0.1);
	ck('resolveAt: before the next sibling is a no-op, still returned', still.ok && still.noop===true, json(still));
	plan = dnd.resolveAt(m, {"kind": "node","node": b.cell1}, b.cell2, 0.9);
	ck('resolveAt: a real move is preferred', plan.ok && !plan.noop && plan.index===1, json(plan));
})();

/* --- applyDrop: palette and refusal --- */
(function(){
	let b = build();
	let m = b.m;
	let before = json(m.toJSON());
	let plan = dnd.resolveDrop(m, {"kind": "palette","descriptorId": "Panel"}, {"node": b.cell1, "zone": "inside"});
	let added = dnd.applyDrop(m, {"kind": "palette","descriptorId": "Panel"}, plan);
	ck('applyDrop adds the node at the planned index', b.cell1.children[plan.index]===added && added.type==='Panel');
	ck('the added node has a unique id', typeof added.id==='string' && m.validate().length===0, json(m.validate()));
	m.undo();
	ck('the add is one undo step', json(m.toJSON())===before);
	ck('applyDrop refuses a refusal', codeOf(function(){ dnd.applyDrop(m, {"kind": "palette","descriptorId": "Card"}, {"ok": false,"code": "notAllowed"}); })==='notAllowed');
	ck('applyDrop refuses nothing', codeOf(function(){ dnd.applyDrop(m, {"kind": "palette","descriptorId": "Card"}, null); })==='badDrop');
})();

/* --- copy / paste / duplicate --- */
(function(){
	let b = build();
	let m = b.m;
	dnd.clearClipboard();
	ck('clipboard starts empty', dnd.hasClipboard()===false && dnd.getClipboard()===null);
	ck('nothing to paste', dnd.resolvePaste(m, dnd.getClipboard(), b.cell1).code==='nothingToPaste');
	ck('paste with an empty clipboard throws', codeOf(function(){ dnd.paste(m, b.cell1); })==='nothingToPaste');

	let field = m.addNode(b.card, 'content', 'apaf.Field.text');
	let copy = dnd.copyNode(m, b.card);
	ck('copyNode fills the clipboard', dnd.hasClipboard() && copy.id===b.card.id);
	ck('the clipboard is a copy', dnd.getClipboard()!==dnd.getClipboard() && json(dnd.getClipboard())===json(b.card));
	b.card.configuration = b.card.configuration || {};
	b.card.configuration.label = 'changed afterwards';
	ck('the clipboard does not follow the node', dnd.getClipboard().configuration===undefined || dnd.getClipboard().configuration.label!=='changed afterwards');

	let pasted = dnd.paste(m, b.cell2);
	ck('paste into the selected container', b.cell2.children[b.cell2.children.length-1]===pasted && pasted.type==='Card');
	ck('paste gives new ids to the node and its subtree', pasted.id!==b.card.id && pasted.slots.content[0].id!==field.id, pasted.id + ' / ' + pasted.slots.content[0].id);
	ck('the pasted view is valid', m.validate().length===0, json(m.validate()));
	m.undo();
	ck('the paste is one undo step', b.cell2.children.length===1);

	let inCard = dnd.paste(m, b.card);
	ck('paste on a container that accepts it goes inside', m.locate(inCard).parent===b.card && m.locate(inCard).key==='content', json(m.locate(inCard).path));
	m.undo();
	let again = dnd.paste(m, field);
	ck('paste on a leaf goes after it, in its list', m.locate(again).parent===b.card && m.locate(again).index===1, json(m.locate(again).path));
	let third = dnd.paste(m, again);
	ck('pasting twice gives distinct ids', third.id!==again.id && third.id!==b.card.id);

	/* a cell pasted on the card goes up to the row */
	dnd.copyNode(m, b.cell2);
	let cellCopy = dnd.paste(m, b.card);
	ck('a pasted cell climbs to the row', m.locate(cellCopy).parent===m.root, json(m.locate(cellCopy)));
	ck('the pasted cell has new ids inside', cellCopy.children[0].id!==b.panel.id);
	ck('still valid', m.validate().length===0, json(m.validate()));

	/* a copy made in a model is pasted in another one */
	let other = editModel.create(registry);
	let otherCell = other.addNode(other.root, null, 'grid.Cell');
	dnd.copyNode(m, b.card);
	let there = dnd.paste(other, otherCell);
	ck('paste into another view', other.contains(there) && there.type==='Card');
	ck('the other view is valid', other.validate().length===0, json(other.validate()));

	/* a root row cannot be pasted on a row */
	dnd.copyNode(m, m.root);
	let plan = dnd.resolvePaste(m, dnd.getClipboard(), b.cell1);
	ck('a row pasted on a cell goes inside it (rows nest in cells)', plan.ok && plan.parent===b.cell1, json(plan));
	let nested = dnd.paste(m, b.cell1);
	ck('the pasted row is valid and has new ids', nested.type==='grid.Row' && nested.id!==m.root.id && m.validate().length===0, json(m.validate()));
	dnd.clearClipboard();
})();

/* --- references inside a copy follow the new ids; references outside are kept --- */
(function(){
	let b = build();
	let m = b.m;
	let list = m.addNode(b.cell1, null, 'Datatable');
	let form = m.addNode(b.cell1, null, 'grid.Form');
	m.setProperty(form, 'selectionProvider', list.id);
	/* copy the whole cell: provider and form travel together */
	dnd.copyNode(m, b.cell1);
	let cellCopy = dnd.paste(m, b.card);
	let copiedForm = null;
	let copiedList = null;
	m.walk(function(n){
		if(n!==form && n.type==='grid.Form'){ copiedForm = n; }
		if(n!==list && n.type===list.type && n.id!==undefined && n!==list){ copiedList = n; }
		return false;
	});
	ck('the cell copy holds the form and the list', cellCopy.children.some(function(c){ return c===copiedForm; }) && cellCopy.children.some(function(c){ return c===copiedList; }));
	ck('an internal reference follows the new id', copiedForm.configuration.selectionProvider===copiedList.id && copiedList.id!==list.id, copiedForm.configuration.selectionProvider + ' / ' + (copiedList && copiedList.id));
	/* copy the form alone: its reference points outside the copy and is kept */
	dnd.copyNode(m, form);
	let loose = dnd.paste(m, b.cell2);
	ck('an external reference is kept', loose.configuration.selectionProvider===list.id, json(loose.configuration));
	dnd.clearClipboard();
})();

/* --- duplicate --- */
(function(){
	let b = build();
	let m = b.m;
	let twin = dnd.duplicate(m, b.card);
	ck('duplicate adds right after the node', b.cell1.children[1]===twin && twin.id!==b.card.id);
	m.undo();
	ck('duplicate is one undo step', b.cell1.children.length===1);
	let cellTwin = dnd.duplicate(m, b.cell1);
	ck('a cell is duplicated in the row', m.root.children[1]===cellTwin && cellTwin.children[0].id!==b.card.id);
	ck('duplicate keeps the view valid', m.validate().length===0, json(m.validate()));
	ck('the root cannot be duplicated', codeOf(function(){ dnd.duplicate(m, m.root); })==='rootSibling');
	ck('a foreign node cannot be duplicated', codeOf(function(){ dnd.duplicate(m, {"type": "Card"}); })==='notInTree');
	ck('the clipboard is not touched by duplicate', dnd.hasClipboard()===false);
})();

console.log(checks + ' checks, ' + failures + ' failures');
process.exit(failures===0 ? 0 : 1);
