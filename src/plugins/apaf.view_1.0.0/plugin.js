/*
 * plugin.js - APAF View model plugin for NPA
 * Copyright 2025 Nicolas Renaudet - All rights reserved
 */

const fs = require('fs');
const path = require('path');
const ApafPlugin = require('../../apafUtil.js');
const descriptorLib = require('./htdocs/js/apafViewDescriptors.js');
const DESCRIPTOR_EXTENSION_POINT = 'apaf.view.component.descriptor';
const DATATYPE_PLUGIN_ID = 'apaf.datatype';
const SECURITY_SERVICE_NAME = 'apaf-security';
const VIEW_DATATYPE = 'view';
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

var plugin = new ApafPlugin();
plugin.descriptorSources = [];
plugin.descriptorRegistry = null;

/*
 * Extension point apaf.view.component.descriptor: each contributor names a JSON file (path, relative to its own
 * directory) holding a list of component descriptors. The files are read when the descriptors are first requested.
 */
plugin.lazzyPlug = function(extenderId,extensionPointConfig){
	if(DESCRIPTOR_EXTENSION_POINT==extensionPointConfig.point){
		plugin.debug('adding component descriptors '+extensionPointConfig.id+' from '+extenderId+': '+extensionPointConfig.path);
		plugin.descriptorSources.push({"extenderId": extenderId,"id": extensionPointConfig.id,"path": extensionPointConfig.path});
		plugin.descriptorRegistry = null;
	}
}

/*
 * Return the registry of the contributed descriptors, resolved (extends / fromDescriptor). Invalid files or
 * descriptors are reported in registry.errors and ignored. The result is cached.
 */
plugin.getDescriptorRegistry = function(){
	if(plugin.descriptorRegistry!=null){
		return plugin.descriptorRegistry;
	}
	let registry = descriptorLib.create();
	for(var i=0;i<plugin.descriptorSources.length;i++){
		let source = plugin.descriptorSources[i];
		try{
			let directory = plugin.runtime.getPluginWrapper(source.extenderId).getLocalDirectory();
			let list = JSON.parse(fs.readFileSync(path.join(directory,source.path),'utf8'));
			if(!Array.isArray(list)){
				registry.errors.push(source.id+': the descriptor file must hold a list');
				continue;
			}
			registry.addAll(list,source.id);
		}catch(e){
			registry.errors.push(source.id+': '+e.message);
		}
	}
	registry.resolve();
	registry.errors.forEach(function(message){
		plugin.error('descriptor: '+message);
	});
	plugin.descriptorRegistry = registry;
	return registry;
}

/*
 * Check the access rights of the caller for the given handler extension, then run the action.
 * The action receives the authenticated user.
 */
plugin.secured = function(extensionId,req,res,action){
	res.set('Content-Type','application/json');
	let requiredRole = plugin.getRequiredSecurityRole(extensionId);
	plugin.getService(SECURITY_SERVICE_NAME).checkUserAccess(req,requiredRole,function(err,user){
		if(err){
			plugin.debug('access denied for '+extensionId+': '+err);
			res.json({"status": 500,"message": err,"data": []});
		}else{
			action(user);
		}
	});
}

/*
 * Validate the mandatory properties of a view record (name, version, definition).
 * A string definition is parsed and replaced by the resulting object.
 * Return null if the record is valid, or an error message.
 */
plugin.validateView = function(record){
	if(typeof record!='object' || record==null){
		return 'a view record is expected';
	}
	if(typeof record.name!='string' || record.name.trim().length==0){
		return 'name is required';
	}
	if(typeof record.version!='string' || !VERSION_PATTERN.test(record.version)){
		return 'version is required and must be formatted as a.b.c (digits only)';
	}
	if(typeof record.definition=='string'){
		try{
			record.definition = JSON.parse(record.definition);
		}catch(e){
			return 'definition is not a valid JSON document';
		}
	}
	if(typeof record.definition!='undefined' && record.definition!=null){
		let definition = record.definition;
		if(typeof definition!='object' || Array.isArray(definition)){
			return 'definition must be an object';
		}
		if(typeof definition.root!='undefined'){
			if(typeof definition.root!='object' || definition.root==null || typeof definition.root.type!='string'){
				return 'definition.root must be an object with a type property';
			}
		}
	}
	return null;
}

/*
 * Check that no other view carries the same (name,version) pair.
 * The callback receives (err) where err is a message when the pair is already used.
 */
plugin.checkUnicity = function(record,then){
	let query = {"selector": {"$and": [{"name": {"$eq": record.name}},{"version": {"$eq": record.version}}]}};
	plugin.runtime.getPlugin(DATATYPE_PLUGIN_ID).query(VIEW_DATATYPE,query,function(err,views){
		if(err){
			then(err);
		}else{
			let duplicates = views.filter(function(view){ return view.id!=record.id; });
			if(duplicates.length>0){
				then('view "'+record.name+'" v'+record.version+' already exists');
			}else{
				then(null);
			}
		}
	});
}

plugin.queryViewHandler = function(req,res){
	plugin.debug('->queryViewHandler()');
	plugin.secured('apaf.view.query.view.handler',req,res,function(user){
		var query = {};
		if(typeof req.body=='object'){
			query = req.body;
		}
		plugin.runtime.getPlugin(DATATYPE_PLUGIN_ID).query(VIEW_DATATYPE,query,function(err,data){
			if(err){
				plugin.debug('<-queryViewHandler() - error');
				res.json({"status": 500,"message": err,"data": []});
			}else{
				plugin.debug('<-queryViewHandler()');
				res.json({"status": 200,"message": "ok","data": data});
			}
		});
	});
}

plugin.createViewHandler = function(req,res){
	plugin.debug('->createViewHandler()');
	plugin.secured('apaf.view.create.view.handler',req,res,function(user){
		let record = req.body;
		let validationError = plugin.validateView(record);
		if(validationError!=null){
			plugin.debug('<-createViewHandler() - invalid record: '+validationError);
			res.json({"status": 400,"message": validationError,"data": []});
			return;
		}
		plugin.checkUnicity(record,function(err){
			if(err){
				plugin.debug('<-createViewHandler() - '+err);
				res.json({"status": 409,"message": err,"data": []});
				return;
			}
			record.createdBy = user.login;
			plugin.runtime.getPlugin(DATATYPE_PLUGIN_ID).createRecord(VIEW_DATATYPE,record,function(err,data){
				if(err){
					plugin.debug('<-createViewHandler() - error');
					res.json({"status": 500,"message": err,"data": []});
				}else{
					plugin.debug('<-createViewHandler() - success');
					res.json({"status": 200,"message": "created","data": data});
				}
			});
		});
	});
}

plugin.updateViewHandler = function(req,res){
	plugin.debug('->updateViewHandler()');
	plugin.secured('apaf.view.update.view.handler',req,res,function(user){
		let record = req.body;
		let validationError = plugin.validateView(record);
		if(validationError!=null){
			plugin.debug('<-updateViewHandler() - invalid record: '+validationError);
			res.json({"status": 400,"message": validationError,"data": []});
			return;
		}
		plugin.checkUnicity(record,function(err){
			if(err){
				plugin.debug('<-updateViewHandler() - '+err);
				res.json({"status": 409,"message": err,"data": []});
				return;
			}
			record.lastUpdatedBy = user.login;
			plugin.runtime.getPlugin(DATATYPE_PLUGIN_ID).updateRecord(VIEW_DATATYPE,record,function(err,data){
				if(err){
					plugin.debug('<-updateViewHandler() - error');
					res.json({"status": 500,"message": err,"data": []});
				}else{
					plugin.debug('<-updateViewHandler() - success');
					res.json({"status": 200,"message": "updated","data": data});
				}
			});
		});
	});
}

plugin.deleteViewHandler = function(req,res){
	plugin.debug('->deleteViewHandler()');
	plugin.secured('apaf.view.delete.view.handler',req,res,function(user){
		let recordId = req.params.id;
		plugin.runtime.getPlugin(DATATYPE_PLUGIN_ID).deleteRecord(VIEW_DATATYPE,{"id": recordId},function(err,data){
			if(err){
				plugin.debug('<-deleteViewHandler() - error');
				res.json({"status": 500,"message": err,"data": []});
			}else{
				plugin.debug('<-deleteViewHandler() - success');
				res.json({"status": 200,"message": "deleted","data": data});
			}
		});
	});
}

plugin.findViewHandler = function(req,res){
	plugin.debug('->findViewHandler()');
	plugin.secured('apaf.view.find.view.handler',req,res,function(user){
		let recordId = req.params.id;
		plugin.runtime.getPlugin(DATATYPE_PLUGIN_ID).findByPrimaryKey(VIEW_DATATYPE,{"id": recordId},function(err,data){
			if(err){
				plugin.debug('<-findViewHandler() - error');
				res.json({"status": 500,"message": err,"data": []});
			}else{
				plugin.debug('<-findViewHandler() - success');
				res.json({"status": 200,"message": "found","data": data});
			}
		});
	});
}

plugin.getDescriptorsHandler = function(req,res){
	plugin.debug('->getDescriptorsHandler()');
	plugin.secured('apaf.view.get.descriptors.handler',req,res,function(user){
		let registry = plugin.getDescriptorRegistry();
		plugin.debug('<-getDescriptorsHandler()');
		res.json({"status": 200,"message": "ok","data": {
			"descriptors": registry.toJSON(),
			"categories": registry.categories(),
			"errors": registry.errors
		}});
	});
}

module.exports = plugin;
