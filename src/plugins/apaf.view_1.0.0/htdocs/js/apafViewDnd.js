/*
 * apafViewDnd.js - Drag and drop and copy / paste rules of the visual view editor
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * The module answers two questions without touching the DOM: where would a dragged item land (resolveDrop,
 * resolveAt, resolvePaste: a "plan" {parent, key, index} or an error code) and, once the plan is accepted, it
 * applies it to the editing model (applyDrop, paste, duplicate). The editor only translates mouse events into
 * calls of this module, so the native HTML5 drag and drop can be replaced by a library (decision D3) without
 * changing the rules.
 *
 * A source is {kind: 'palette', descriptorId} (a new node), {kind: 'node', node} (a node of the tree, moved) or
 * {kind: 'clip', node} (a copy of a node, pasted with new ids). A target is {node, zone, slotKey}: the zone is
 * 'before' / 'after' (a sibling of the node) or 'inside' (the end of a child list of the node).
 *
 * The file has no dependency: the same code runs in the browser (apaf.view.dnd) and in Node.js (require).
 * A function that fails throws an Error with a "code" property (see fail()) and leaves the model unchanged.
 */
(function(root, factory){
	if(typeof module==='object' && module.exports){
		module.exports = factory();
	}else{
		root.apaf = root.apaf || {};
		root.apaf.view = root.apaf.view || {};
		root.apaf.view.dnd = factory();
	}
})(typeof window!=='undefined' ? window : globalThis, function(){

	const clone = function(value){
		return typeof value==='undefined' ? undefined : JSON.parse(JSON.stringify(value));
	};

	/**
	 * Error codes (besides those of the model: notAllowed, noSuchSlot, notContainer, cyclic, unknownType...):
	 * badDrop, badSource, rootSibling, noop, nothingToPaste.
	 */
	const fail = function(code, message){
		let error = new Error(message || code);
		error.code = code;
		throw error;
	};

	const refused = function(code){
		return {"ok": false,"code": code};
	};

	/* The clipboard is shared by all the editors of the page: a node can be copied from a view to another one */
	let clipboard = null;

	/**
	 * Calls callback(node) for a node and for all its descendants (the child lists come from the descriptors).
	 */
	const eachNode = function(registry, node, callback){
		callback(node);
		registry.getChildLists(node).forEach(function(childList){
			childList.list.forEach(function(child){
				eachNode(registry, child, callback);
			});
		});
	};

	/**
	 * Chooses the zone of a node under the mouse from the relative position of the pointer (0 top, 1 bottom):
	 * the middle of a container is "inside", the rest is before / after, and a node that is not a container has
	 * no inside.
	 */
	const zoneFor = function(ratio, isContainer){
		if(!isContainer){
			return ratio<0.5 ? 'before' : 'after';
		}
		if(ratio<0.25){
			return 'before';
		}
		return ratio>0.75 ? 'after' : 'inside';
	};

	/**
	 * Picks the child list of a container that receives a drop "inside" it: the requested slot when it exists, the
	 * "children" list of a layout node, else the first slot that accepts the source (or the first slot).
	 */
	const chooseList = function(model, parent, slotKey, descriptorId){
		let lists = model.registry.getChildLists(parent);
		if(lists.length===0){
			return undefined;
		}
		if(typeof slotKey==='string' && lists.some(function(l){ return l.key===slotKey; })){
			return slotKey;
		}
		if(lists.length===1){
			return lists[0].key;
		}
		for(var i=0;i<lists.length;i++){
			if(model.checkAdd(parent, lists[i].key, descriptorId)===null){
				return lists[i].key;
			}
		}
		return lists[0].key;
	};

	const descriptorOf = function(model, source){
		if(source.kind==='palette'){
			return source.descriptorId;
		}
		let d = model.registry.findForNode(source.node);
		return d ? d.id : null;
	};

	/**
	 * Where a source lands for a target. Returns {ok: true, action: 'add' | 'move', parent, key, index, zone,
	 * noop} or {ok: false, code}. The index is the one the model expects (for a move: the position once the node
	 * is taken out of its list). noop is true when a node would stay where it is.
	 */
	const resolveDrop = function(model, source, target){
		if(!model || !source || !target || !target.node){
			return refused('badDrop');
		}
		if(source.kind!=='palette' && source.kind!=='node' && source.kind!=='clip'){
			return refused('badSource');
		}
		let descriptorId = descriptorOf(model, source);
		if(!descriptorId){
			return refused(source.kind==='palette' ? 'unknownDescriptor' : 'unknownType');
		}
		let from = null;
		if(source.kind==='node'){
			from = model.locate(source.node);
			if(!from){
				return refused('notInTree');
			}
			if(from.parent===null){
				return refused('rootRemoval');
			}
		}
		let parent;
		let key;
		let index;
		if(target.zone==='inside'){
			parent = target.node;
			key = chooseList(model, parent, target.slotKey, descriptorId);
			if(typeof key==='undefined'){
				return refused(model.contains(parent) ? 'notContainer' : 'notInTree');
			}
			index = model.listOf(parent, key, false).length;
		}else if(target.zone==='before' || target.zone==='after'){
			let at = model.locate(target.node);
			if(!at){
				return refused('notInTree');
			}
			if(at.parent===null){
				return refused('rootSibling');
			}
			parent = at.parent;
			key = at.key;
			index = at.index + (target.zone==='after' ? 1 : 0);
		}else{
			return refused('badDrop');
		}
		let code = source.kind==='node' ? model.checkMove(source.node, parent, key) : model.checkAdd(parent, key, descriptorId);
		if(code){
			return refused(code);
		}
		let noop = false;
		if(from && from.parent===parent && from.key===key){
			if(from.index<index){
				index--;
			}
			noop = index===from.index;
		}
		return {"ok": true,"action": source.kind==='node' ? 'move' : 'add',"parent": parent,"key": key,"index": index,"zone": target.zone,"noop": noop};
	};

	/**
	 * Resolves a drop on a node from the position of the pointer: the zone suggested by zoneFor first, then the
	 * other ways to reach the node (a Cell dropped on the top half of another Cell lands before it, even if a
	 * Cell cannot hold a Cell). Returns the first accepted plan, else the refusal of the suggested zone.
	 */
	const resolveAt = function(model, source, node, ratio, slotKey){
		if(!model || !node){
			return refused('badDrop');
		}
		if(typeof slotKey==='string'){
			/* the line of a slot: the drop means "in this slot", never beside the container */
			return resolveDrop(model, source, {"node": node,"zone": "inside","slotKey": slotKey});
		}
		let d = model.registry.findForNode(node);
		let preferred = zoneFor(ratio, !!(d && d.container));
		let siblingZone = ratio<0.5 ? 'before' : 'after';
		let zones = [preferred];
		if(preferred==='inside'){
			zones.push(siblingZone);
		}
		let first = null;
		for(var i=0;i<zones.length;i++){
			let plan = resolveDrop(model, source, {"node": node,"zone": zones[i],"slotKey": slotKey});
			if(plan.ok && !plan.noop){
				return plan;
			}
			first = first || plan;
		}
		return first;
	};

	/**
	 * Applies an accepted plan: adds a new node (palette), moves a node, or adds a copy with new ids (clip).
	 * Returns the node that is now in the tree.
	 */
	const applyDrop = function(model, source, plan){
		if(!plan || plan.ok!==true){
			fail(plan && plan.code ? plan.code : 'badDrop');
		}
		if(plan.noop){
			fail('noop', 'the node stays where it is');
		}
		if(source.kind==='node'){
			model.moveNode(source.node, plan.parent, plan.key, plan.index);
			return source.node;
		}
		if(source.kind==='palette'){
			return model.addNode(plan.parent, plan.key, source.descriptorId, plan.index);
		}
		return model.addNode(plan.parent, plan.key, prepareClone(model, source.node), plan.index);
	};

	/* Copy / paste */

	/**
	 * A copy of a node ready to be added: every id is replaced by a free one (the view must keep its ids unique)
	 * and the references between the copied nodes follow the new ids. References to nodes outside the copy are
	 * kept.
	 */
	const prepareClone = function(model, node){
		let registry = model.registry;
		let copy = clone(node);
		let used = registry.collectIds(model.root);
		let renamed = {};
		eachNode(registry, copy, function(n){
			if(typeof n.id==='string' && n.id.length>0){
				let base = n.id.replace(/\d+$/, '') || n.id;
				let fresh = registry.uniqueId(base, used);
				used.push(fresh);
				renamed[n.id] = fresh;
				n.id = fresh;
			}
		});
		eachNode(registry, copy, function(n){
			model.forEachRef(n, function(holder, name){
				if(Object.prototype.hasOwnProperty.call(renamed, holder[name])){
					holder[name] = renamed[holder[name]];
				}
			});
		});
		return copy;
	};

	/**
	 * Puts a copy of a node (and its subtree) on the clipboard and returns it.
	 */
	const copyNode = function(model, node){
		if(!model.contains(node)){
			fail('notInTree', 'the node is not in the tree');
		}
		clipboard = clone(node);
		return clipboard;
	};

	const getClipboard = function(){
		return clipboard===null ? null : clone(clipboard);
	};

	const hasClipboard = function(){
		return clipboard!==null;
	};

	const clearClipboard = function(){
		clipboard = null;
	};

	/**
	 * Where a pasted node lands when a node is selected: inside the selection (in the slot that accepts it),
	 * else after the selection, else after its ancestors. Returns a plan or a refusal.
	 */
	const resolvePaste = function(model, clip, selected, slotKey){
		if(!clip){
			return refused('nothingToPaste');
		}
		let source = {"kind": "clip","node": clip};
		let node = selected && model.contains(selected) ? selected : model.root;
		let first = null;
		let key = slotKey;
		while(node){
			let tries = [{"node": node,"zone": "inside","slotKey": key}];
			if(node!==model.root){
				tries.push({"node": node,"zone": "after"});
			}
			for(var i=0;i<tries.length;i++){
				let plan = resolveDrop(model, source, tries[i]);
				if(plan.ok){
					return plan;
				}
				first = first || plan;
			}
			let at = model.locate(node);
			node = at ? at.parent : null;
			key = undefined;
		}
		return first || refused('badDrop');
	};

	/**
	 * Pastes the clipboard (or the given node) relative to the selection. Returns the added node.
	 */
	const paste = function(model, selected, slotKey, clip){
		clip = clip || getClipboard();
		let plan = resolvePaste(model, clip, selected, slotKey);
		return applyDrop(model, {"kind": "clip","node": clip}, plan);
	};

	/**
	 * Adds a copy of a node right after it. Returns the added node.
	 */
	const duplicate = function(model, node){
		let source = {"kind": "clip","node": node};
		if(!model.contains(node)){
			fail('notInTree', 'the node is not in the tree');
		}
		return applyDrop(model, source, resolveDrop(model, source, {"node": node,"zone": "after"}));
	};

	return {
		"zoneFor": zoneFor,
		"resolveDrop": resolveDrop,
		"resolveAt": resolveAt,
		"applyDrop": applyDrop,
		"prepareClone": prepareClone,
		"copyNode": copyNode,
		"getClipboard": getClipboard,
		"hasClipboard": hasClipboard,
		"clearClipboard": clearClipboard,
		"resolvePaste": resolvePaste,
		"paste": paste,
		"duplicate": duplicate
	};
});
