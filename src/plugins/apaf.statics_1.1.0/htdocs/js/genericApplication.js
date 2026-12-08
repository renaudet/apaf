/*
 * genericApplication.js - main javascript resource for the APAF Generic Application Page
 * Copyright 2024 Nicolas Renaudet - All rights reserved
 */
 
const GLOBAL_CONFIGURATION_FILE = '/resources/json/globalApafConfig.json';
const APPLICATION_CARD_ID = 'genericApplicationsCard';

var application = null;
var xeval = eval;

$(document).ready(function(){
	checkSessionStatus(initializeUi);
});

initializeUi = function(){
	npaUi.loadConfigFrom(GLOBAL_CONFIGURATION_FILE,function(){
		npaUi.initialize(function(){
			npaUi.onComponentLoaded = loadApplication;
			npaUi.render();
		});
	});
}

loadApplication = function(){
	npaUi.onComponentLoaded = function(){};
	let appId = $.urlParam('id');
	makeRESTCall('GET','/apaf-dev/application/'+appId,{},function(response){
		if(response.status==200){
			application = response.data;
			$('#applicationName').html(application.name);
			let card = $apaf(APPLICATION_CARD_ID);
			if(typeof application.menuIcon!='undefined' && application.menuIcon.length>0){
				card.setIcon(application.menuIcon);
			}
			loadApplicationDeps();
		}else{
			console.log(response);
			showError('@apaf.apps.page.error.loading');
		}
	},function(errorMsg){
		console.log(errorMsg);
		showError('@apaf.apps.page.error.loading');
	});
};

/*
 * Registry of the views associated to the application (application.views), loaded before main() is called.
 * Views are indexed by id and by name (the highest version wins when several versions share a name).
 * Kept in a closure: only apaf.getView() is exposed, to avoid collisions with the global scope of the fragments.
 */
(function(){
	let byId = {};
	let byName = {};
	let compareVersions = function(v1,v2){
		let t1 = String(v1).split('.');
		let t2 = String(v2).split('.');
		for(var i=0;i<Math.max(t1.length,t2.length);i++){
			let n1 = parseInt(t1[i]||'0',10);
			let n2 = parseInt(t2[i]||'0',10);
			if(n1!=n2){
				return n1>n2?1:-1;
			}
		}
		return 0;
	}
	apaf.registerView = function(view){
		byId[view.id] = view;
		let known = byName[view.name];
		if(typeof known=='undefined' || compareVersions(view.version,known.version)>0){
			byName[view.name] = view;
		}
	}
	/**
	 * Returns a view record (name, version, description, datatype, definition) loaded with the application
	 * @param {string} idOrName - View UUID or View name
	 * @return {object} the view record or null if the view is not associated to the application
	 */
	apaf.getView = function(idOrName){
		let view = byId[idOrName];
		if(typeof view=='undefined'){
			view = byName[idOrName];
		}
		return typeof view=='undefined'?null:view;
	}
})();

loadApplicationDeps = function(){
	if(application.requiresGraphicSupport){
		$.loadScript('/js/graphicUtils.js');
	}
	if(application.requiresDateTimeSupport){
		$.loadScript('/js/moment.min.js');
	}
	let loadViews = function(list,index,then){
		if(index<list.length){
			makeRESTCall('GET','/apaf-view/view/'+list[index],{},function(response){
				if(response.status==200){
					apaf.registerView(response.data);
					loadViews(list,index+1,then);
				}else{
					console.log(response);
					showError('@apaf.apps.page.error.loading');
				}
			},function(errorMsg){
				console.log(errorMsg);
				showError('@apaf.apps.page.error.loading');
			});
		}else{
			then();
		}
	}
	let loadFragments = function(list,index,then){
		if(index<list.length){
			let fragmentId = list[index];
			makeRESTCall('GET','/apaf-dev/fragment/'+fragmentId,{},function(response){
				if(response.status==200){
					let fragment = response.data;
					try{
						xeval(fragment.source);
						loadFragments(list,index+1,then);
					}catch(evalException){
						console.log(evalException);
						showError('@apaf.apps.page.error.loading');
					}
				}else{
					console.log(response);
					showError('@apaf.apps.page.error.loading');
				}
			},function(){
				console.log(errorMsg);
				showError('@apaf.apps.page.error.loading');
			});
		}else{
			then();
		}
	}
	let startApplication = function(){
		loadViews(application.views||[],0,function(){
			loadFragments(application.fragments,0,function(){
				if(typeof main!='undefined'){
					console.log('APAF - calling the custom application main() method');
					main();
				}else{
					showError('@apaf.apps.page.error.no-main');
				}
			});
		});
	}
	if(application.views && application.views.length>0){
		// the view engine (apaf.View component and apaf.view.render helper) is only loaded when needed
		$.loadScript('/apaf-view-ui/js/apafView.js',startApplication);
	}else{
		startApplication();
	}
}