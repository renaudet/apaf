/*
 * apafViewEditModel.js - Editing model of an APAF view definition: node tree, commands, undo / redo
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * The model owns a copy of the definition of a view ({params, root}) and is the only place where the editor
 * changes it. Every change is a command (add, remove, move, set a property, rename an id, set the view
 * parameters) pushed on a history, so it can be undone and redone. The rules (what a container accepts, what a
 * property is, what a reference is) come from the component descriptors (apafViewDescriptors.js).
 *
 * Nodes are identified by object identity: undo and redo put back the same objects, so a selection kept by the
 * editor stays valid. A node is addressed by a path too (list of indexes, "slotKey/index" for a slot) which is the
 * format of the issues returned by the checks.
 *
 * The file has no dependency: the same code runs in the browser (apaf.view.editModel) and in Node.js (require).
 * A function that fails throws an Error with a "code" property (see fail()) and leaves the model unchanged.
 */
(function(root, factory){
	if(typeof module==='object' && module.exports){
		module.exports = factory();
	}else{
		root.apaf = root.apaf || {};
		root.apaf.view = root.apaf.view || {};
		root.apaf.view.editModel = factory();
	}
})(typeof window!=='undefined' ? window : globalThis, function(){

	const MAX_HISTORY = 200;
	const DEFAULT_ROOT = 'grid.Row';

	const clone = function(value){
		return typeof value==='undefined' ? undefined : JSON.parse(JSON.stringify(value));
	};

	const same = function(a, b){
		return JSON.stringify(a)===JSON.stringify(b);
	};

	const isPlainObject = function(value){
		return typeof value==='object' && value!==null && !Array.isArray(value);
	};

	/**
	 * Error codes: unknownDescriptor, unknownType, notContainer, noSuchSlot, notAllowed, notInTree, rootRemoval,
	 * cyclic, badIndex, duplicateId, unknownProperty, ambiguousProperty, duplicateSlotKey, slotNotEmpty, badValue.
	 */
	const fail = function(code, message){
		let error = new Error(message || code);
		error.code = code;
		throw error;
	};

	const segmentOf = function(key, index){
		return key===null ? index : key + '/' + index;
	};

	/* Textual form of a path, to compare paths */
	const pathKey = function(path){
		return path.join('>');
	};

	class EditModel {
		registry = null;
		definition = null;
		stack = [];
		pointer = 0;
		savedPointer = 0;
		group = null;
		listeners = [];

		/**
		 * @param {object} registry - a resolved descriptor registry (apafViewDescriptors.js)
		 * @param {object} [definition] - the definition of a view: {params, root}; a new view when omitted
		 */
		constructor(registry, definition){
			this.registry = registry;
			this.load(definition);
		}

		/**
		 * (Re)loads a definition (copied) and clears the history. Without root, a new one is created.
		 */
		load(definition){
			let def = isPlainObject(definition) ? clone(definition) : {};
			if(!isPlainObject(def.root)){
				def.root = this.registry.createNode(DEFAULT_ROOT);
			}
			this.definition = def;
			this.stack = [];
			this.pointer = 0;
			this.savedPointer = 0;
			this.group = null;
			this.emit({"type": "load","action": "do","node": def.root});
		}

		get root(){
			return this.definition.root;
		}

		/**
		 * Returns a copy of the definition, ready to be stored in a view record.
		 */
		toJSON(){
			return clone(this.definition);
		}

		/* Events */

		/**
		 * Registers a listener of the changes: callback({type, action, node}) where type is load, add, remove, move,
		 * set, rename, params or transaction, and action do, undo or redo. Returns a function that unregisters it.
		 */
		on(callback){
			this.listeners.push(callback);
			let model = this;
			return function(){
				model.listeners = model.listeners.filter(function(l){ return l!==callback; });
			};
		}

		emit(detail){
			this.listeners.slice().forEach(function(callback){ callback(detail); });
		}

		/* Navigation */

		/**
		 * Visits every node, parents first: callback(node, {parent, key, index, path}); stops when it returns true.
		 */
		walk(callback){
			let registry = this.registry;
			let stopped = false;
			let visit = function(node, parent, key, index, path){
				if(callback(node, {"parent": parent,"key": key,"index": index,"path": path})===true){
					stopped = true;
					return;
				}
				let lists = registry.getChildLists(node);
				for(var i=0;i<lists.length && !stopped;i++){
					for(var j=0;j<lists[i].list.length && !stopped;j++){
						visit(lists[i].list[j], node, lists[i].key, j, path.concat([segmentOf(lists[i].key, j)]));
					}
				}
			};
			visit(this.root, null, null, -1, []);
		}

		/**
		 * Returns {parent, key, index, path} of a node of the tree (parent null for the root), or null.
		 */
		locate(node){
			let found = null;
			this.walk(function(candidate, location){
				if(candidate===node){
					found = location;
					return true;
				}
				return false;
			});
			return found;
		}

		contains(node){
			return this.locate(node)!==null;
		}

		getPath(node){
			let location = this.locate(node);
			return location ? location.path : null;
		}

		/**
		 * Returns the node at a path (see locate), or null.
		 */
		getNode(path){
			let current = this.root;
			for(var i=0;i<path.length;i++){
				let segment = path[i];
				let key = null;
				let index = segment;
				if(typeof segment==='string'){
					let cut = segment.lastIndexOf('/');
					key = segment.substring(0, cut);
					index = parseInt(segment.substring(cut + 1), 10);
				}
				let list = this.registry.getChildLists(current).filter(function(l){ return l.key===key; })[0];
				if(!list || !list.list[index]){
					return null;
				}
				current = list.list[index];
			}
			return current;
		}

		isDescendant(ancestor, candidate){
			let registry = this.registry;
			let visit = function(node){
				if(node===candidate){
					return true;
				}
				return registry.getChildLists(node).some(function(l){ return l.list.some(visit); });
			};
			return visit(ancestor);
		}

		/**
		 * The array that holds the children of a container for a slot key (null for "children"). It is created
		 * when create is true and the slot has no array yet.
		 */
		listOf(parent, key, create){
			if(key===null){
				if(!Array.isArray(parent.children) && create){
					parent.children = [];
				}
				return parent.children || [];
			}
			if((!parent.slots || !Array.isArray(parent.slots[key])) && create){
				parent.slots = isPlainObject(parent.slots) ? parent.slots : {};
				parent.slots[key] = [];
			}
			return parent.slots && parent.slots[key] ? parent.slots[key] : [];
		}

		/**
		 * The nodes held by one slot of a container (a copy of the list): what a tab or a section still contains
		 * when the editor asks what to do with it before removing it.
		 */
		getSlotContent(parent, key){
			return this.listOf(parent, key, false).slice();
		}

		/* Questions: they never change the model, they return an error code or null */

		/**
		 * Why a node of a descriptor cannot be added to a child list of a node (null when it can).
		 */
		checkAdd(parent, key, descriptorId){
			key = typeof key==='undefined' ? null : key;
			let d = this.registry.get(descriptorId);
			if(!d || d.abstract===true){
				return 'unknownDescriptor';
			}
			let pd = this.registry.findForNode(parent);
			if(!pd){
				return 'unknownType';
			}
			if(!pd.container){
				return 'notContainer';
			}
			if(!this.registry.getChildLists(parent).some(function(l){ return l.key===key; })){
				return 'noSuchSlot';
			}
			if(!this.registry.canContain(pd.id, d.id)){
				return 'notAllowed';
			}
			return null;
		}

		/**
		 * Why a node of the tree cannot be moved to a child list of a node (null when it can).
		 */
		checkMove(node, newParent, key){
			let location = this.locate(node);
			if(!location){
				return 'notInTree';
			}
			if(location.parent===null){
				return 'rootRemoval';
			}
			if(!this.contains(newParent)){
				return 'notInTree';
			}
			if(this.isDescendant(node, newParent)){
				return 'cyclic';
			}
			let d = this.registry.findForNode(node);
			if(!d){
				return 'unknownType';
			}
			return this.checkAdd(newParent, key, d.id);
		}

		/**
		 * The descriptors the palette can add to a child list of a node (empty list when the node is not a container).
		 */
		getAddable(parent, key){
			let model = this;
			return this.registry.list().filter(function(d){
				return model.checkAdd(parent, key, d.id)===null;
			});
		}

		/* References: a "ref" property holds the id of another node of the view */

		/**
		 * Calls callback(holder, name, property) for every ref property of a node that holds a string.
		 */
		forEachRef(node, callback){
			let d = this.registry.findForNode(node);
			if(!d){
				return;
			}
			let visit = function(props, holder, top){
				if(!isPlainObject(holder)){
					return;
				}
				props.forEach(function(p){
					let base = top && p.target==='node' ? node : holder;
					let tokens = p.name.split('.');
					for(var i=0;i<tokens.length-1;i++){
						if(!isPlainObject(base)){
							return;
						}
						base = base[tokens[i]];
					}
					if(!isPlainObject(base)){
						return;
					}
					let leaf = tokens[tokens.length-1];
					if(p.type==='ref'){
						if(typeof base[leaf]==='string'){
							callback(base, leaf, p);
						}
					}else if(p.type==='object' && Array.isArray(p.properties)){
						visit(p.properties, base[leaf], false);
					}else if(p.type==='array' && Array.isArray(p.items) && Array.isArray(base[leaf])){
						base[leaf].forEach(function(item){ visit(p.items, item, false); });
					}
				});
			};
			visit(d.properties, node.configuration || {}, true);
		}

		/**
		 * References held by nodes outside the subtree of a node, to a node of this subtree (what a removal breaks):
		 * [{node, property, value}].
		 */
		getExternalReferences(node){
			let registry = this.registry;
			let ids = registry.collectIds(node);
			let model = this;
			let refs = [];
			this.walk(function(candidate){
				if(candidate!==node && !model.isDescendant(node, candidate)){
					model.forEachRef(candidate, function(holder, name, prop){
						if(ids.indexOf(holder[name])>=0){
							refs.push({"node": candidate,"property": prop.name,"value": holder[name]});
						}
					});
				}
				return false;
			});
			return refs;
		}

		/* History */

		canUndo(){
			return this.pointer>0;
		}

		canRedo(){
			return this.pointer<this.stack.length;
		}

		/**
		 * The kind and node of the command undo would revert: {kind, node}, or null.
		 */
		peekUndo(){
			let cmd = this.stack[this.pointer-1];
			return cmd ? {"kind": cmd.kind,"node": cmd.node} : null;
		}

		peekRedo(){
			let cmd = this.stack[this.pointer];
			return cmd ? {"kind": cmd.kind,"node": cmd.node} : null;
		}

		undo(){
			if(!this.canUndo()){
				return false;
			}
			let cmd = this.stack[--this.pointer];
			cmd.undo();
			this.emit({"type": cmd.kind,"action": "undo","node": cmd.node});
			return true;
		}

		redo(){
			if(!this.canRedo()){
				return false;
			}
			let cmd = this.stack[this.pointer++];
			cmd.redo();
			this.emit({"type": cmd.kind,"action": "redo","node": cmd.node});
			return true;
		}

		/**
		 * True when the definition differs from the last loaded or saved state (see markSaved).
		 */
		isDirty(){
			return this.savedPointer!==this.pointer;
		}

		markSaved(){
			this.savedPointer = this.pointer;
		}

		/**
		 * Runs several changes as one history entry: they are undone together, and none is kept if one fails.
		 * Returns what callback returns.
		 */
		transaction(callback){
			if(this.group!==null){
				return callback();
			}
			let group = [];
			this.group = group;
			let result;
			try{
				result = callback();
			}catch(error){
				this.group = null;
				for(var i=group.length-1;i>=0;i--){
					group[i].undo();
				}
				throw error;
			}
			this.group = null;
			if(group.length>0){
				this.push({
					"kind": "transaction",
					"node": null,
					"redo": function(){ group.forEach(function(c){ c.redo(); }); },
					"undo": function(){ for(var i=group.length-1;i>=0;i--){ group[i].undo(); } }
				});
				this.emit({"type": "transaction","action": "do","node": null});
			}
			return result;
		}

		/* A command has kind, node, redo() and undo(); redo() is also the first execution and throws before changing anything */

		execute(cmd, coalesce){
			cmd.redo();
			if(this.group!==null){
				this.group.push(cmd);
				return;
			}
			let top = this.stack[this.pointer-1];
			if(coalesce===true && top && this.pointer===this.stack.length && this.savedPointer!==this.pointer && typeof top.merge==='function' && top.merge(cmd)){
				// merged into the previous entry (typing in a field)
			}else{
				this.push(cmd);
			}
			this.emit({"type": cmd.kind,"action": "do","node": cmd.node});
		}

		push(cmd){
			this.stack.length = this.pointer;
			if(this.savedPointer>this.pointer){
				this.savedPointer = -1;
			}
			this.stack.push(cmd);
			this.pointer++;
			if(this.stack.length>MAX_HISTORY){
				this.stack.shift();
				this.pointer--;
				this.savedPointer = this.savedPointer>0 ? this.savedPointer - 1 : -1;
			}
		}

		/* Changes */

		/**
		 * Adds a node to a child list of a container. "what" is a descriptor id (a node is built from the defaults,
		 * with a unique id) or a node (copied; its ids must be free). key: slot key, null for "children".
		 * index: position in the list (the end by default). Returns the added node.
		 */
		addNode(parent, key, what, index){
			key = typeof key==='undefined' ? null : key;
			let registry = this.registry;
			let node = null;
			let descriptorId = what;
			if(typeof what!=='string'){
				node = clone(what);
				let nd = registry.findForNode(node);
				if(!nd){
					fail('unknownType', 'unknown node type ' + (node ? node.type : node));
				}
				descriptorId = nd.id;
			}
			if(!this.contains(parent)){
				fail('notInTree', 'the parent is not in the tree');
			}
			let code = this.checkAdd(parent, key, descriptorId);
			if(code){
				fail(code, 'cannot add ' + descriptorId + ': ' + code);
			}
			let used = registry.collectIds(this.root);
			if(node===null){
				node = registry.createNode(descriptorId, {"usedIds": used});
			}else if(registry.collectIds(node).some(function(id){ return used.indexOf(id)>=0; })){
				fail('duplicateId', 'an id of the node is already used in the view');
			}
			let length = this.listOf(parent, key, false).length;
			index = typeof index==='undefined' ? length : index;
			if(!Number.isInteger(index) || index<0 || index>length){
				fail('badIndex', 'bad index ' + index);
			}
			let model = this;
			this.execute({
				"kind": "add",
				"node": node,
				"redo": function(){ model.listOf(parent, key, true).splice(index, 0, node); },
				"undo": function(){
					let list = model.listOf(parent, key, false);
					list.splice(list.indexOf(node), 1);
				}
			});
			return node;
		}

		/**
			* Replaces the root node with a new root. This is an undoable action.
			*/
		replaceRoot(newRoot){
			if(!isPlainObject(newRoot)){
				fail('badRoot', 'root must be an object');
			}
			let nd = this.registry.findForNode(newRoot);
			if(!nd){
				fail('unknownType', 'unknown node type ' + (newRoot ? newRoot.type : newRoot));
			}
			let oldRoot = this.definition.root;
			let model = this;
			this.execute({
				"kind": "replaceRoot",
				"node": newRoot,
				"redo": function(){ model.definition.root = newRoot; },
				"undo": function(){ model.definition.root = oldRoot; }
			});
			return newRoot;
		}

		/**
			* Removes a node (not the root). With options.cleanReferences, the properties of other nodes that point to
		 * the removed subtree are cleared in the same history entry (see getExternalReferences).
		 */
		removeNode(node, options){
			let location = this.locate(node);
			if(!location){
				fail('notInTree', 'the node is not in the tree');
			}
			if(location.parent===null){
				fail('rootRemoval', 'the root cannot be removed');
			}
			let model = this;
			let parent = location.parent;
			let key = location.key;
			let index = location.index;
			let cleared = [];
			if(options && options.cleanReferences===true){
				let ids = this.registry.collectIds(node);
				this.walk(function(candidate){
					if(candidate!==node && !model.isDescendant(node, candidate)){
						model.forEachRef(candidate, function(holder, name){
							if(ids.indexOf(holder[name])>=0){
								cleared.push({"holder": holder,"name": name,"value": holder[name]});
							}
						});
					}
					return false;
				});
			}
			this.execute({
				"kind": "remove",
				"node": node,
				"redo": function(){
					model.listOf(parent, key, false).splice(index, 1);
					cleared.forEach(function(c){ delete c.holder[c.name]; });
				},
				"undo": function(){
					model.listOf(parent, key, true).splice(index, 0, node);
					cleared.forEach(function(c){ c.holder[c.name] = c.value; });
				}
			});
			return node;
		}

		/**
		 * Moves a node (and its subtree) into a child list of a container, at index (position in the list once the
		 * node is taken out; the end by default). Returns false when nothing changes.
		 */
		moveNode(node, newParent, key, index){
			key = typeof key==='undefined' ? null : key;
			let code = this.checkMove(node, newParent, key);
			if(code){
				fail(code, 'cannot move: ' + code);
			}
			let location = this.locate(node);
			let sameList = location.parent===newParent && location.key===key;
			let length = this.listOf(newParent, key, false).length - (sameList ? 1 : 0);
			index = typeof index==='undefined' ? length : index;
			if(!Number.isInteger(index) || index<0 || index>length){
				fail('badIndex', 'bad index ' + index);
			}
			if(sameList && index===location.index){
				return false;
			}
			let model = this;
			let from = location;
			this.execute({
				"kind": "move",
				"node": node,
				"redo": function(){
					let source = model.listOf(from.parent, from.key, false);
					source.splice(source.indexOf(node), 1);
					model.listOf(newParent, key, true).splice(index, 0, node);
				},
				"undo": function(){
					let target = model.listOf(newParent, key, false);
					target.splice(target.indexOf(node), 1);
					model.listOf(from.parent, from.key, true).splice(from.index, 0, node);
				}
			});
			return true;
		}

		/**
		 * Moves a node one position up (before its previous sibling) in its list. False when it is the first one.
		 */
		moveUp(node){
			let location = this.locate(node);
			if(!location || location.parent===null || location.index===0){
				return false;
			}
			return this.moveNode(node, location.parent, location.key, location.index - 1);
		}

		moveDown(node){
			let location = this.locate(node);
			if(!location || location.parent===null){
				return false;
			}
			if(location.index>=this.listOf(location.parent, location.key, false).length - 1){
				return false;
			}
			return this.moveNode(node, location.parent, location.key, location.index + 1);
		}

		/**
		 * Finds a property of the descriptor of a node. "property" is the property itself (taken from the descriptor)
		 * or its name; a name shared by a node and a configuration property needs options.target.
		 */
		findProperty(node, property, target){
			let d = this.registry.findForNode(node);
			if(!d){
				fail('unknownType', 'unknown node type ' + node.type);
			}
			if(typeof property!=='string'){
				return {"descriptor": d,"prop": property};
			}
			let candidates = d.properties.filter(function(p){
				return p.name===property && (!target || (p.target || 'configuration')===target);
			});
			if(candidates.length===0){
				fail('unknownProperty', 'no property ' + property + ' in ' + d.id);
			}
			if(candidates.length>1){
				fail('ambiguousProperty', 'the property ' + property + ' exists on the node and in the configuration');
			}
			return {"descriptor": d,"prop": candidates[0]};
		}

		/**
		 * Sets a property of a node. An undefined value removes it, and so does an empty string, unless the descriptor
		 * of the property says emptyIsValue (the component renders an empty string differently from a missing value:
		 * the empty string is then kept as a value). Returns false when the value is the current one.
		 * options: target ('node' or 'configuration', to tell two properties of the same name apart),
		 * coalesce (merge into the previous entry when it set the same property: typing in a field).
		 *
		 * - the id of a node is renamed: the references to it follow, and an id used by another node is refused;
		 * - the property that lists the slots of a container (tabs, sections) keeps the children: a slot whose key
		 *   disappears is renamed with it when a key appears at the same time, and refused when it holds nodes.
		 */
		setProperty(node, property, value, options){
			options = options || {};
			if(!this.contains(node)){
				fail('notInTree', 'the node is not in the tree');
			}
			let found = this.findProperty(node, property, options.target);
			let d = found.descriptor;
			let prop = found.prop;
			let registry = this.registry;
			if(value==='' && prop.emptyIsValue!==true){
				value = undefined;
			}
			let oldValue = clone(registry.getValue(node, prop));
			if(same(oldValue, value)){
				return false;
			}
			if(prop.name==='id' && prop.target==='node' && typeof value==='string'){
				return this.renameNode(node, value);
			}
			let isSlotList = d.container==='slots' && d.slots.mode==='property' && d.slots.property===prop.name && prop.target!=='node';
			let oldSlots = node.slots;
			let newSlots = isSlotList ? this.planSlots(node, d, value) : null;
			let cmd = {
				"kind": "set",
				"node": node,
				"prop": prop,
				"value": clone(value),
				"newSlots": newSlots,
				"redo": function(){
					registry.setValue(node, prop, clone(cmd.value), true);
					if(cmd.newSlots){
						node.slots = cmd.newSlots;
					}
				},
				"undo": function(){
					registry.setValue(node, prop, clone(oldValue), true);
					if(cmd.newSlots){
						node.slots = oldSlots;
					}
				},
				"merge": function(next){
					if(next.kind!=='set' || next.node!==node || next.prop!==prop){
						return false;
					}
					cmd.value = next.value;
					cmd.newSlots = next.newSlots;
					return true;
				}
			};
			this.execute(cmd, options.coalesce);
			return true;
		}

		/**
		 * The slots object of a container once the list of its slots (tabs, sections) holds newValue.
		 */
		planSlots(node, descriptor, newValue){
			let registry = this.registry;
			let keyField = descriptor.slots.keyField;
			let oldKeys = registry.getSlots(node, descriptor).map(function(s){ return s.key; });
			let newKeys = (Array.isArray(newValue) ? newValue : []).filter(function(item){
				return item && typeof item[keyField]==='string';
			}).map(function(item){ return item[keyField]; });
			newKeys.forEach(function(k, i){
				if(newKeys.indexOf(k)!==i){
					fail('duplicateSlotKey', 'the key ' + k + ' is used twice');
				}
			});
			let current = isPlainObject(node.slots) ? node.slots : {};
			let removed = oldKeys.filter(function(k){ return newKeys.indexOf(k)<0; });
			let added = newKeys.filter(function(k){ return oldKeys.indexOf(k)<0; });
			let renamed = {};
			if(removed.length===added.length){
				removed.forEach(function(k, i){ renamed[added[i]] = k; });
			}else{
				removed.forEach(function(k){
					if(Array.isArray(current[k]) && current[k].length>0){
						fail('slotNotEmpty', 'the slot ' + k + ' holds nodes');
					}
				});
			}
			let slots = {};
			Object.keys(current).forEach(function(k){
				if(oldKeys.indexOf(k)<0){
					slots[k] = current[k];
				}
			});
			newKeys.forEach(function(k){
				let from = renamed[k] || k;
				slots[k] = Array.isArray(current[from]) ? current[from] : [];
			});
			return slots;
		}

		/**
		 * Gives a new id to a node and to every reference to it. Returns false when the id is the current one.
		 */
		renameNode(node, newId){
			if(typeof newId!=='string' || newId.length===0){
				fail('badValue', 'an id is a non empty string');
			}
			let oldId = node.id;
			if(oldId===newId){
				return false;
			}
			let model = this;
			let used = this.registry.collectIds(this.root);
			if(used.indexOf(newId)>=0){
				fail('duplicateId', 'the id ' + newId + ' is already used in the view');
			}
			let refs = [];
			if(typeof oldId==='string'){
				this.walk(function(candidate){
					model.forEachRef(candidate, function(holder, name){
						if(holder[name]===oldId){
							refs.push({"holder": holder,"name": name});
						}
					});
					return false;
				});
			}
			this.execute({
				"kind": "rename",
				"node": node,
				"redo": function(){
					node.id = newId;
					refs.forEach(function(r){ r.holder[r.name] = newId; });
				},
				"undo": function(){
					if(typeof oldId==='undefined'){
						delete node.id;
					}else{
						node.id = oldId;
					}
					refs.forEach(function(r){ r.holder[r.name] = oldId; });
				}
			});
			return true;
		}

		/**
		 * Replaces a node of the tree (and its subtree) by another one at the same place: what the editor of the raw
		 * JSON of a node does, in particular for a node of a type that no descriptor describes. The new node is
		 * copied. Its ids must not be used outside the replaced subtree; the references to the old ids are not
		 * rewritten (validate() reports the ones that break). Returns the new node.
		 */
		replaceNode(node, replacement){
			let registry = this.registry;
			let location = this.locate(node);
			if(!location){
				fail('notInTree', 'the node is not in the tree');
			}
			if(!isPlainObject(replacement) || typeof replacement.type!=='string' || replacement.type.length===0){
				fail('badValue', 'a node is an object with a type');
			}
			let fresh = clone(replacement);
			let nd = registry.findForNode(fresh);
			if(nd && location.parent!==null){
				let pd = registry.findForNode(location.parent);
				if(pd && !registry.canContain(pd.id, nd.id)){
					fail('notAllowed', 'the parent does not accept ' + nd.id);
				}
			}
			let model = this;
			let old = registry.collectIds(node);
			let outside = registry.collectIds(this.root).filter(function(id){ return old.indexOf(id)<0; });
			if(registry.collectIds(fresh).some(function(id){ return outside.indexOf(id)>=0; })){
				fail('duplicateId', 'an id of the node is already used in the view');
			}
			let put = function(from, to){
				if(location.parent===null){
					model.definition.root = to;
				}else{
					let list = model.listOf(location.parent, location.key, false);
					list[list.indexOf(from)] = to;
				}
			};
			this.execute({
				"kind": "replace",
				"node": fresh,
				"redo": function(){ put(node, fresh); },
				"undo": function(){ put(fresh, node); }
			});
			return fresh;
		}

		/**
		 * Sets the parameters of the view (definition.params); undefined removes them.
		 */
		setParams(params){
			let model = this;
			let oldParams = clone(this.definition.params);
			if(same(oldParams, params)){
				return false;
			}
			this.execute({
				"kind": "params",
				"node": null,
				"redo": function(){
					if(typeof params==='undefined'){
						delete model.definition.params;
					}else{
						model.definition.params = clone(params);
					}
				},
				"undo": function(){
					if(typeof oldParams==='undefined'){
						delete model.definition.params;
					}else{
						model.definition.params = clone(oldParams);
					}
				}
			});
			return true;
		}

		/* Checks */

		/**
		 * Checks the whole definition: the checks of the descriptors (apafViewDescriptors.js validateTree) plus the
		 * references (unknownRef: no such id, badRefType: the target is not of an accepted type) and the slots that
		 * hold nodes but no longer exist (orphanSlot). Returns [{path, code, property, value}].
		 */
		validate(){
			let registry = this.registry;
			let model = this;
			let issues = registry.validateTree(this.root);
			let byId = {};
			this.walk(function(node){
				if(typeof node.id==='string' && !byId[node.id]){
					byId[node.id] = node;
				}
				return false;
			});
			this.walk(function(node, location){
				model.forEachRef(node, function(holder, name, prop){
					let value = holder[name];
					if(value===''){
						return;
					}
					let target = byId[value];
					if(!target){
						issues.push({"path": location.path.slice(),"code": "unknownRef","property": prop.name,"value": value});
						return;
					}
					let refTypes = prop.refTypes || ['*'];
					let td = registry.findForNode(target);
					if(refTypes.indexOf('*')<0 && refTypes.indexOf(target.type)<0 && !(td && refTypes.indexOf(td.id)>=0)){
						issues.push({"path": location.path.slice(),"code": "badRefType","property": prop.name,"value": value});
					}
				});
				let d = registry.findForNode(node);
				if(d && d.container==='slots' && isPlainObject(node.slots)){
					let keys = registry.getSlots(node, d).map(function(s){ return s.key; });
					Object.keys(node.slots).forEach(function(k){
						if(keys.indexOf(k)<0 && Array.isArray(node.slots[k]) && node.slots[k].length>0){
							issues.push({"path": location.path.slice(),"code": "orphanSlot","property": k});
						}
					});
				}
				return false;
			});
			return issues;
		}

		/**
		 * The issues (see validate) that concern one node.
		 */
		issuesFor(node, issues){
			let path = this.getPath(node);
			if(path===null){
				return [];
			}
			let key = pathKey(path);
			return (issues || this.validate()).filter(function(issue){ return pathKey(issue.path)===key; });
		}
	}

	return {
		"Model": EditModel,
		"pathKey": pathKey,
		"create": function(registry, definition){
			return new EditModel(registry, definition);
		}
	};
});
