/*
 * plugin.js - APAF generic application support plugin for NPA
 * Copyright 2024 Nicolas Renaudet - All rights reserved
 */
 
const ApafPlugin = require('../../apafUtil.js');
const DATATYPE_PLUGIN_ID = 'apaf.datatype';
const SECURITY_SERVICE_NAME = 'apaf-security';
const APPLICATION_DATATYPE = 'application';
const USER_DATATYPE = 'user';
const APPS_MENU_ORDER_PREFERENCE = 'appsMenuOrder';

var plugin = new ApafPlugin();

/*
 * Sort the menu items: applications listed in the user's order preference come first (in that order),
 * the other ones follow in alphabetical order
 */
plugin.sortMenuItems = function(items,order){
	let rank = function(item){
		let index = order.indexOf(item.id);
		return index<0?Number.MAX_SAFE_INTEGER:index;
	}
	return items.sort(function(a,b){
		let delta = rank(a)-rank(b);
		if(delta!=0){
			return delta;
		}
		return (a.label || '').localeCompare(b.label || '',undefined,{sensitivity: 'base',numeric: true});
	});
}

plugin.generateAppsMenuHandler = function(req,res){
	plugin.debug('->findApplicationsHandler()');
	let securityEngine = plugin.getService(SECURITY_SERVICE_NAME);
	securityEngine.checkUserAccess(req,null,function(err,user){
		if(err){
			plugin.debug('<-findApplicationsHandler() - error');
			res.json({"status": 500,"message": err,"data": []});
		}else{
			let datatypePlugin = plugin.runtime.getPlugin(DATATYPE_PLUGIN_ID);
			datatypePlugin.query(APPLICATION_DATATYPE,{"selector": {"$and": [{"productionReady": {"$eq": true}},{"inApplicationMenu": {"$eq": true}}]}},function(err,apps){
				if(err){
					plugin.debug('<-findApplicationsHandler() - error');
					res.json({"status": 500,"message": err,"data": []});
				}else{
					let items = [];
					for(var i=0;i<apps.length;i++){
						let application = apps[i];
						if(user.isAdmin ||
						   typeof application.restrictedToRole=='undefined' ||
						   application.restrictedToRole.length==0 ||
						   typeof user.roles[application.restrictedToRole]!='undefined'){
							let item = {};
							item.id = application.id;
							item.actionId = 'redirect';
							item.label = application.name;
							item.tooltip = application.description;
							item.uri = '/resources/html/apafApplication.html?id='+application.id;
							if(typeof application.menuIcon!='undefined'  && application.menuIcon.length>0){
								item.icon = application.menuIcon;
							}
							items.push(item);
						}
					}
					datatypePlugin.findByPrimaryKey(USER_DATATYPE,{"id": user.id},function(err,userRecord){
						let order = [];
						if(!err && userRecord && userRecord.preferences && Array.isArray(userRecord.preferences[APPS_MENU_ORDER_PREFERENCE])){
							order = userRecord.preferences[APPS_MENU_ORDER_PREFERENCE];
						}
						items = plugin.sortMenuItems(items,order);
						plugin.debug('<-findApplicationsHandler() - success');
						res.json({"status": 200,"message": "found","data": items});
					});
				}
			});
		}
	});
}

module.exports = plugin;