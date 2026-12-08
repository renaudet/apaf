/*
 * apafViewDescriptors.js - Component descriptors of APAF views: registry, validation and node factory
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * A descriptor says what the view editor (palette, outline, inspector) and the checks need to know about a
 * node type: label, category, container slots, default node, schema of the properties, references, events,
 * nesting constraints (see apafView.html, "Component descriptors").
 *
 * This file has no dependency: the same code runs in the browser (apaf.view.descriptors) and in Node.js
 * (require): the server plugin uses it to check and resolve the descriptors contributed to the extension
 * point apaf.view.component.descriptor, the editor uses it to index them, the tests use it without browser.
 */
(function(root, factory){
	if(typeof module==='object' && module.exports){
		module.exports = factory();
	}else{
		root.apaf = root.apaf || {};
		root.apaf.view = root.apaf.view || {};
		root.apaf.view.descriptors = factory();
	}
})(typeof window!=='undefined' ? window : globalThis, function(){

	const CATEGORIES = ['layout','container','data','input','chart','navigation','misc'];
	const PROPERTY_TYPES = ['string','text','localized','number','integer','boolean','enum','color','icon','ref','action','expression','array','object','json'];
	const ITEM_TYPES = ['string','number','object'];
	const TARGETS = ['node','configuration'];
	const CONTAINERS = ['children','slots'];
	const LABEL_PREFIX = '@apaf.view.';

	const clone = function(value){
		return typeof value==='undefined' ? undefined : JSON.parse(JSON.stringify(value));
	};

	const isPlainObject = function(value){
		return typeof value==='object' && value!==null && !Array.isArray(value);
	};

	/* Deep merge: the plain objects of "over" are merged into "base", anything else replaces. */
	const merge = function(base, over){
		let result = isPlainObject(base) ? clone(base) : {};
		for(var key in over){
			if(isPlainObject(over[key]) && isPlainObject(result[key])){
				result[key] = merge(result[key], over[key]);
			}else{
				result[key] = clone(over[key]);
			}
		}
		return result;
	};

	const lastSegment = function(name){
		let tokens = String(name).split('.');
		return tokens[tokens.length-1];
	};

	const propertyKey = function(prop){
		return (prop.target || 'configuration') + ':' + prop.name;
	};

	/**
	 * Checks the properties of a descriptor (or the items of an array / object property).
	 * Returns a list of error messages.
	 */
	const checkProperties = function(list, where){
		let errors = [];
		if(!Array.isArray(list)){
			errors.push(where + ': properties must be an array');
			return errors;
		}
		let seen = {};
		for(var i=0;i<list.length;i++){
			let prop = list[i];
			let at = where + '.properties[' + i + ']';
			if(!isPlainObject(prop)){
				errors.push(at + ': a property must be an object');
				continue;
			}
			if(typeof prop.name!=='string' || prop.name.length===0){
				errors.push(at + ': name is required');
				continue;
			}
			at = where + '.' + prop.name;
			if(PROPERTY_TYPES.indexOf(prop.type)<0){
				errors.push(at + ': unknown property type "' + prop.type + '"');
			}
			if(typeof prop.target!=='undefined' && TARGETS.indexOf(prop.target)<0){
				errors.push(at + ': unknown target "' + prop.target + '"');
			}
			if(seen[propertyKey(prop)]){
				errors.push(at + ': duplicated property');
			}
			seen[propertyKey(prop)] = true;
			if(typeof prop.emptyIsValue!=='undefined' && typeof prop.emptyIsValue!=='boolean'){
				errors.push(at + ': emptyIsValue must be a boolean');
			}
			if(prop.emptyIsValue===true && ['string','text','localized','expression'].indexOf(prop.type)<0){
				errors.push(at + ': emptyIsValue only applies to a text property');
			}
			if(prop.type==='enum' && (!Array.isArray(prop.values) || prop.values.length===0)){
				errors.push(at + ': an enum property needs values');
			}
			if(prop.type==='array'){
				if(ITEM_TYPES.indexOf(prop.itemType)<0){
					errors.push(at + ': an array property needs an itemType (' + ITEM_TYPES.join(', ') + ')');
				}else if(prop.itemType==='object' && !Array.isArray(prop.items) && typeof prop.fromDescriptor!=='string'){
					errors.push(at + ': an array of objects needs items or fromDescriptor');
				}
				if(Array.isArray(prop.items)){
					errors = errors.concat(checkProperties(prop.items, at));
				}
			}
			if(prop.type==='object'){
				if(!Array.isArray(prop.properties) && typeof prop.fromDescriptor!=='string'){
					errors.push(at + ': an object property needs properties or fromDescriptor');
				}else if(Array.isArray(prop.properties)){
					errors = errors.concat(checkProperties(prop.properties, at));
				}
			}
			if(typeof prop.min==='number' && typeof prop.max==='number' && prop.min>prop.max){
				errors.push(at + ': min is greater than max');
			}
			if(typeof prop.visibleWhen!=='undefined'){
				let cond = prop.visibleWhen;
				if(!isPlainObject(cond) || typeof cond.property!=='string' || (!Array.isArray(cond.in) && typeof cond.equals==='undefined')){
					errors.push(at + ': visibleWhen needs a property and "in" or "equals"');
				}
			}
		}
		return errors;
	};

	/**
	 * Checks a raw descriptor. Returns a list of error messages (empty when valid).
	 */
	const validateDescriptor = function(d){
		let errors = [];
		if(!isPlainObject(d)){
			return ['a descriptor must be an object'];
		}
		if(typeof d.id!=='string' || d.id.length===0){
			return ['a descriptor needs an id'];
		}
		let where = d.id;
		if(d.abstract===true){
			if(typeof d.properties!=='undefined' || typeof d.defaults!=='undefined'){
				errors = errors.concat(typeof d.properties!=='undefined' ? checkProperties(d.properties, where) : []);
			}
			return errors;
		}
		if(typeof d.type!=='string' || d.type.length===0){
			errors.push(where + ': type is required');
		}
		if(CATEGORIES.indexOf(d.category)<0){
			errors.push(where + ': category must be one of ' + CATEGORIES.join(', '));
		}
		if(typeof d.container!=='undefined' && d.container!==false && CONTAINERS.indexOf(d.container)<0){
			errors.push(where + ': container must be one of ' + CONTAINERS.join(', '));
		}
		if(d.container==='slots'){
			let slots = d.slots;
			if(!isPlainObject(slots)){
				errors.push(where + ': a container of slots needs a slots definition');
			}else if(slots.mode==='fixed'){
				if(!Array.isArray(slots.keys) || slots.keys.length===0 || slots.keys.some(function(k){ return !isPlainObject(k) || typeof k.key!=='string'; })){
					errors.push(where + ': fixed slots need a list of {key}');
				}
			}else if(slots.mode==='property'){
				if(typeof slots.property!=='string' || typeof slots.keyField!=='string'){
					errors.push(where + ': slots of mode property need property and keyField');
				}
			}else{
				errors.push(where + ': slots mode must be fixed or property');
			}
		}
		if(typeof d.defaults!=='undefined' && !isPlainObject(d.defaults)){
			errors.push(where + ': defaults must be an object');
		}
		if(typeof d.extends!=='undefined' && (!Array.isArray(d.extends) || d.extends.some(function(e){ return typeof e!=='string'; }))){
			errors.push(where + ': extends must be a list of descriptor ids');
		}
		if(typeof d.variant!=='undefined'){
			if(!isPlainObject(d.variant) || typeof d.variant.property!=='string' || typeof d.variant.value==='undefined'){
				errors.push(where + ': variant needs a property and a value');
			}
		}
		if(typeof d.allowedChildren!=='undefined' && (!Array.isArray(d.allowedChildren) || d.allowedChildren.some(function(e){ return typeof e!=='string'; }))){
			errors.push(where + ': allowedChildren must be a list of strings');
		}
		if(typeof d.events!=='undefined' && (!Array.isArray(d.events) || d.events.some(function(e){ return !isPlainObject(e) || typeof e.name!=='string'; }))){
			errors.push(where + ': events must be a list of {name}');
		}
		if(typeof d.properties!=='undefined'){
			errors = errors.concat(checkProperties(d.properties, where));
		}
		return errors;
	};

	class DescriptorRegistry {
		raw = {};
		order = [];
		resolved = {};
		errors = [];

		/**
		 * Adds a raw descriptor. Returns the list of errors (the descriptor is ignored when it is not empty).
		 */
		add(descriptor, source){
			let errors = validateDescriptor(descriptor);
			if(errors.length===0 && this.raw[descriptor.id]){
				errors.push(descriptor.id + ': a descriptor with this id is already registered');
			}
			if(errors.length>0){
				this.errors = this.errors.concat(errors.map(function(e){ return (source ? source + ': ' : '') + e; }));
				return errors;
			}
			let copy = clone(descriptor);
			if(source){
				copy.source = source;
			}
			this.raw[copy.id] = copy;
			this.order.push(copy.id);
			this.resolved = {};
			return [];
		}

		addAll(list, source){
			let errors = [];
			for(var i=0;i<list.length;i++){
				errors = errors.concat(this.add(list[i], source));
			}
			return errors;
		}

		/**
		 * Applies "extends" and "fromDescriptor" and fills the default labels. Safe to call several times.
		 * Returns the list of errors met while resolving (unknown or cyclic references).
		 */
		resolve(){
			let registry = this;
			let errors = [];
			this.resolved = {};
			let resolving = [];

			let resolveOne = function(id){
				if(registry.resolved[id]){
					return registry.resolved[id];
				}
				let raw = registry.raw[id];
				if(!raw){
					return null;
				}
				if(resolving.indexOf(id)>=0){
					errors.push(id + ': cyclic extends/fromDescriptor (' + resolving.join(' > ') + ' > ' + id + ')');
					return null;
				}
				resolving.push(id);
				let defaults = {};
				let properties = [];
				let indexByKey = {};
				let addProperty = function(prop){
					let key = propertyKey(prop);
					if(typeof indexByKey[key]!=='undefined'){
						properties[indexByKey[key]] = prop;
					}else{
						indexByKey[key] = properties.length;
						properties.push(prop);
					}
				};
				let parents = raw.extends || [];
				for(var i=0;i<parents.length;i++){
					let parent = resolveOne(parents[i]);
					if(parent==null){
						errors.push(id + ': unknown or invalid parent descriptor "' + parents[i] + '"');
						continue;
					}
					defaults = merge(defaults, parent.defaults || {});
					parent.properties.forEach(function(p){ addProperty(clone(p)); });
				}
				defaults = merge(defaults, raw.defaults || {});
				(raw.properties || []).forEach(function(p){ addProperty(registry.resolveProperty(clone(p), id, resolveOne, errors)); });
				let result = clone(raw);
				delete result.extends;
				result.defaults = defaults;
				result.properties = properties;
				registry.fillLabels(result);
				resolving.pop();
				registry.resolved[id] = result;
				return result;
			};

			for(var i=0;i<this.order.length;i++){
				resolveOne(this.order[i]);
			}
			this.errors = this.errors.concat(errors);
			return errors;
		}

		resolveProperty(prop, owner, resolveOne, errors){
			let registry = this;
			if(typeof prop.fromDescriptor==='string'){
				let target = resolveOne(prop.fromDescriptor);
				if(target==null){
					errors.push(owner + '.' + prop.name + ': unknown or invalid descriptor "' + prop.fromDescriptor + '"');
				}else if(prop.type==='array'){
					prop.items = clone(target.properties);
				}else{
					prop.properties = clone(target.properties);
				}
				delete prop.fromDescriptor;
			}
			if(Array.isArray(prop.items)){
				prop.items = prop.items.map(function(p){ return registry.resolveProperty(p, owner + '.' + prop.name, resolveOne, errors); });
			}
			if(Array.isArray(prop.properties)){
				prop.properties = prop.properties.map(function(p){ return registry.resolveProperty(p, owner + '.' + prop.name, resolveOne, errors); });
			}
			return prop;
		}

		/* Default localization keys: they are checked against the locale files by the tests */
		fillLabels(d){
			let fillProps = function(list){
				list.forEach(function(p){
					if(typeof p.label==='undefined'){
						p.label = LABEL_PREFIX + 'prop.' + lastSegment(p.name);
					}
					if(p.help===true){
						p.help = LABEL_PREFIX + 'prop.' + lastSegment(p.name) + '.help';
					}
					if(Array.isArray(p.items)){
						fillProps(p.items);
					}
					if(Array.isArray(p.properties)){
						fillProps(p.properties);
					}
				});
			};
			if(d.abstract!==true){
				if(typeof d.label==='undefined'){
					d.label = LABEL_PREFIX + 'desc.' + d.id;
				}
				if(d.slots && d.slots.mode==='fixed'){
					d.slots.keys.forEach(function(k){
						if(typeof k.label==='undefined'){
							k.label = LABEL_PREFIX + 'slot.' + k.key;
						}
					});
				}
				(d.events || []).forEach(function(e){
					if(typeof e.label==='undefined'){
						e.label = LABEL_PREFIX + 'event.' + e.name;
					}
				});
			}
			fillProps(d.properties || []);
		}

		/* Reading */

		get(id){
			return this.resolved[id] || null;
		}

		has(id){
			return !!this.resolved[id];
		}

		/**
		 * Lists the resolved descriptors (abstract ones excluded), in registration order, optionally one category.
		 */
		list(category){
			let result = [];
			for(var i=0;i<this.order.length;i++){
				let d = this.resolved[this.order[i]];
				if(d && d.abstract!==true && (!category || d.category===category)){
					result.push(d);
				}
			}
			return result;
		}

		/**
		 * Lists the categories that hold at least one descriptor, in the canonical order.
		 */
		categories(){
			let used = this.list().map(function(d){ return d.category; });
			return CATEGORIES.filter(function(c){ return used.indexOf(c)>=0; });
		}

		/**
		 * Returns the descriptor of a node: the type, then the variant (e.g. the fieldType of an apaf.Field).
		 */
		findForNode(node){
			if(!node){
				return null;
			}
			let candidates = this.list().filter(function(d){ return d.type===node.type; });
			if(candidates.length<=1){
				return candidates.length===1 ? candidates[0] : null;
			}
			let configuration = node.configuration || {};
			let fallback = null;
			for(var i=0;i<candidates.length;i++){
				let variant = candidates[i].variant;
				if(!variant){
					fallback = fallback || candidates[i];
					continue;
				}
				let actual = configuration[variant.property];
				if(typeof actual==='undefined' && variant.default===true){
					return candidates[i];
				}
				if(actual===variant.value){
					return candidates[i];
				}
			}
			return fallback;
		}

		/**
		 * True when the nesting constraints of the parent descriptor accept a child of the given descriptor.
		 * Tokens of allowedChildren: "*" (all), a node type, "category:x"; a token prefixed by "!" excludes.
		 */
		canContain(parentId, childId){
			let parent = this.get(parentId);
			let child = this.get(childId);
			if(!parent || !child || !parent.container){
				return false;
			}
			let tokens = parent.allowedChildren || [];
			let matches = function(token){
				if(token==='*'){
					return true;
				}
				if(token.indexOf('category:')===0){
					return child.category===token.substring(9);
				}
				return child.type===token || child.id===token;
			};
			let allowed = false;
			for(var i=0;i<tokens.length;i++){
				if(tokens[i].charAt(0)==='!'){
					if(matches(tokens[i].substring(1))){
						return false;
					}
				}else if(matches(tokens[i])){
					allowed = true;
				}
			}
			return allowed;
		}

		/* Nodes */

		/**
		 * Builds a new node from the defaults of a descriptor. Options: id (forced id), usedIds (ids already
		 * used in the view, to generate a unique one).
		 */
		createNode(descriptorId, options){
			let d = this.get(descriptorId);
			if(!d || d.abstract===true){
				throw new Error('unknown descriptor ' + descriptorId);
			}
			options = options || {};
			let node = {"type": d.type};
			if(d.category!=='layout'){
				node.version = d.version || '1.0.0';
			}
			let defaults = clone(d.defaults || {});
			for(var key in defaults){
				node[key] = defaults[key];
			}
			if(d.variant){
				node.configuration = node.configuration || {};
				node.configuration[d.variant.property] = d.variant.value;
			}
			if(d.autoId===true || options.id){
				node.id = options.id || this.uniqueId(d.idBase || lastSegment(d.id), options.usedIds || []);
			}
			if(d.container==='children'){
				node.children = node.children || [];
			}
			if(d.container==='slots'){
				this.syncSlots(node, d);
			}
			return node;
		}

		/**
		 * Returns an id not found in usedIds, built from a base (the last segment of the descriptor id, lower case first).
		 */
		uniqueId(base, usedIds){
			let used = {};
			usedIds.forEach(function(id){ used[id] = true; });
			let stem = base.charAt(0).toLowerCase() + base.substring(1);
			let n = 1;
			while(used[stem + n]){
				n++;
			}
			return stem + n;
		}

		/**
		 * Lists the slots of a container node: [{key, label}], from the descriptor (fixed keys, or one per item of
		 * the configuration array such as tabs[] / sections[]).
		 */
		getSlots(node, descriptor){
			let d = descriptor || this.findForNode(node);
			if(!d || d.container!=='slots'){
				return [];
			}
			if(d.slots.mode==='fixed'){
				return d.slots.keys.map(function(k){ return {"key": k.key,"label": k.label}; });
			}
			let items = ((node.configuration || {})[d.slots.property]) || [];
			let labelField = d.slots.labelField;
			return items.filter(function(item){ return item && typeof item[d.slots.keyField]==='string'; }).map(function(item){
				return {"key": item[d.slots.keyField],"label": labelField && item[labelField] ? item[labelField] : item[d.slots.keyField]};
			});
		}

		/**
		 * Adds the missing slot lists of a container node (non destructive). Returns the keys of the slots that
		 * hold nodes but no longer exist in the configuration (orphans).
		 */
		syncSlots(node, descriptor){
			let keys = this.getSlots(node, descriptor).map(function(s){ return s.key; });
			node.slots = isPlainObject(node.slots) ? node.slots : {};
			keys.forEach(function(key){
				if(!Array.isArray(node.slots[key])){
					node.slots[key] = [];
				}
			});
			return Object.keys(node.slots).filter(function(key){ return keys.indexOf(key)<0 && node.slots[key].length>0; });
		}

		/**
		 * Lists the child lists of a node: [{key, label, list}] (key null for the "children" of a layout node).
		 */
		getChildLists(node){
			let d = this.findForNode(node);
			if(!d || !d.container){
				return [];
			}
			if(d.container==='children'){
				return [{"key": null,"label": null,"list": Array.isArray(node.children) ? node.children : []}];
			}
			return this.getSlots(node, d).map(function(slot){
				let list = node.slots && Array.isArray(node.slots[slot.key]) ? node.slots[slot.key] : [];
				return {"key": slot.key,"label": slot.label,"list": list};
			});
		}

		/* Properties */

		getValue(node, prop){
			let holder = prop.target==='node' ? node : (node.configuration || {});
			let tokens = prop.name.split('.');
			for(var i=0;i<tokens.length;i++){
				if(!isPlainObject(holder)){
					return undefined;
				}
				holder = holder[tokens[i]];
			}
			return holder;
		}

		/**
		 * Sets (or removes, when the value is undefined or an empty string) a property of a node.
		 * Intermediate objects are created, and removed again when they end up empty.
		 *
		 * An empty string removes the property, unless the descriptor says that the component renders an empty
		 * string differently from a missing value (emptyIsValue: true): the empty string is then a value. keepEmpty
		 * forces that reading (to put back an empty string that a loaded definition already held).
		 */
		setValue(node, prop, value, keepEmpty){
			let remove = typeof value==='undefined' || (value==='' && prop.emptyIsValue!==true && keepEmpty!==true);
			let tokens = prop.name.split('.');
			let holder;
			if(prop.target==='node'){
				holder = node;
			}else{
				if(!isPlainObject(node.configuration)){
					if(remove){
						return node;
					}
					node.configuration = {};
				}
				holder = node.configuration;
			}
			let trail = [holder];
			for(var i=0;i<tokens.length-1;i++){
				if(!isPlainObject(holder[tokens[i]])){
					if(remove){
						return node;
					}
					holder[tokens[i]] = {};
				}
				holder = holder[tokens[i]];
				trail.push(holder);
			}
			let leaf = tokens[tokens.length-1];
			if(remove){
				delete holder[leaf];
				for(var j=trail.length-1;j>0;j--){
					if(Object.keys(trail[j]).length===0){
						delete trail[j-1][tokens[j-1]];
					}
				}
			}else{
				holder[leaf] = value;
			}
			return node;
		}

		/* Checks */

		/**
		 * True when the property is displayed for this node (see visibleWhen in a descriptor).
		 */
		isVisible(node, prop){
			if(!prop.visibleWhen){
				return true;
			}
			let actual = this.getValue(node, {"name": prop.visibleWhen.property,"target": prop.target});
			return Array.isArray(prop.visibleWhen.in) ? prop.visibleWhen.in.indexOf(actual)>=0 : actual===prop.visibleWhen.equals;
		}

		/**
		 * Checks one node against its descriptor. Returns [{code, property, value}] with the codes unknownType,
		 * required, badType, badValue, badFormat (pattern), range.
		 */
		validateNode(node){
			let issues = [];
			let d = this.findForNode(node);
			if(!d){
				return [{"code": "unknownType","property": null,"value": node ? node.type : undefined}];
			}
			let registry = this;
			let check = function(prop, value, name){
				if(typeof value==='undefined' || value===null || (value==='' && prop.emptyIsValue!==true)){
					if(prop.required===true){
						issues.push({"code": "required","property": name});
					}
					return;
				}
				let ok = true;
				if(prop.type==='integer'){
					ok = Number.isInteger(value);
				}else if(prop.type==='number'){
					ok = typeof value==='number' && isFinite(value);
				}else if(prop.type==='boolean'){
					ok = typeof value==='boolean';
				}else if(prop.type==='array'){
					ok = Array.isArray(value);
				}else if(prop.type==='object'){
					ok = isPlainObject(value);
				}else if(prop.type==='json'){
					ok = true;
				}else{
					ok = typeof value==='string' || (prop.allowNumber===true && typeof value==='number' && isFinite(value));
				}
				if(!ok){
					issues.push({"code": "badType","property": name,"value": value});
					return;
				}
				if(prop.type==='enum' && prop.values.indexOf(value)<0){
					issues.push({"code": "badValue","property": name,"value": value});
				}
				if(typeof value==='string' && typeof prop.pattern==='string' && !new RegExp(prop.pattern).test(value)){
					issues.push({"code": "badFormat","property": name,"value": value});
				}
				if((prop.type==='integer' || prop.type==='number') && ((typeof prop.min==='number' && value<prop.min) || (typeof prop.max==='number' && value>prop.max))){
					issues.push({"code": "range","property": name,"value": value});
				}
			};
			d.properties.forEach(function(prop){
				if(registry.isVisible(node, prop)){
					check(prop, registry.getValue(node, prop), prop.name);
				}
			});
			return issues;
		}

		/**
		 * Checks a whole tree: every node (validateNode), the uniqueness of the ids and the nesting constraints.
		 * Returns [{path, code, property, value}] where path is the list of indexes from the root.
		 */
		validateTree(root){
			let issues = [];
			let registry = this;
			let ids = {};
			let visit = function(node, path, parentDescriptor){
				let d = registry.findForNode(node);
				registry.validateNode(node).forEach(function(issue){
					issues.push(Object.assign({"path": path.slice()}, issue));
				});
				if(typeof node.id==='string' && node.id.length>0){
					if(ids[node.id]){
						issues.push({"path": path.slice(),"code": "duplicateId","property": "id","value": node.id});
					}
					ids[node.id] = true;
				}
				if(parentDescriptor && d && !registry.canContain(parentDescriptor.id, d.id)){
					issues.push({"path": path.slice(),"code": "notAllowed","property": null,"value": node.type});
				}
				if(!d){
					return;
				}
				registry.getChildLists(node).forEach(function(childList){
					childList.list.forEach(function(child, index){
						visit(child, path.concat([childList.key===null ? index : childList.key + '/' + index]), d);
					});
				});
			};
			visit(root, [], null);
			return issues;
		}

		/**
		 * Returns the ids of all the nodes of a tree.
		 */
		collectIds(root){
			let ids = [];
			let registry = this;
			let visit = function(node){
				if(typeof node.id==='string'){
					ids.push(node.id);
				}
				registry.getChildLists(node).forEach(function(childList){
					childList.list.forEach(visit);
				});
			};
			visit(root);
			return ids;
		}

		toJSON(){
			return this.list().map(clone);
		}
	}

	return {
		"CATEGORIES": CATEGORIES,
		"PROPERTY_TYPES": PROPERTY_TYPES,
		"Registry": DescriptorRegistry,
		"validateDescriptor": validateDescriptor,
		"create": function(){
			return new DescriptorRegistry();
		}
	};
});
