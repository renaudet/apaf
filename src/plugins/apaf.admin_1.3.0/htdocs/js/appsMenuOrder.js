/*
 * appsMenuOrder.js - 'Applications Menu' option of the APAF Manage User's Profile Page
 * Lets the user reorder the entries of the 'Applications' menu by drag & drop.
 * The order is saved in the user preference 'appsMenuOrder' (array of application ids)
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 */

const APPS_MENU_URI = '/apaf-apps/menu';
const APPS_MENU_ORDER_PREFERENCE = 'appsMenuOrder';
const DEFAULT_APP_ICON = '/uiTools/img/silk/application.png';

let appsMenuDragged = null;

appsMenuOrderLabel = function(key){
	return npaUi.getLocalizedString('@'+key);
}

openMenuApplications = function(){
	let area = $('#appsMenuArea');
	area.empty();
	makeRESTCall('GET',APPS_MENU_URI,{},function(response){
		if(response.status==200){
			renderAppsMenuEditor(area,response.data);
		}else{
			showWarning(response.message);
		}
	},function(error){
		showError(error.message);
	});
}

renderAppsMenuEditor = function(area,items){
	let html = '';
	html += '<h5 class="appsmenu-title">'+appsMenuOrderLabel('apaf.profile.appsmenu.title')+'</h5>';
	html += '<p class="appsmenu-hint">'+appsMenuOrderLabel('apaf.profile.appsmenu.hint')+'</p>';
	html += '<ul id="appsMenuList" class="appsmenu-list"></ul>';
	html += '<button id="appsMenuSaveBtn" type="button" class="btn btn-primary">'+appsMenuOrderLabel('apaf.profile.appsmenu.button.save')+'</button>';
	area.html(html);
	let list = $('#appsMenuList');
	if(items.length==0){
		list.append('<li class="appsmenu-empty">'+appsMenuOrderLabel('apaf.profile.appsmenu.empty')+'</li>');
		$('#appsMenuSaveBtn').prop('disabled',true);
		return;
	}
	for(var i=0;i<items.length;i++){
		let item = items[i];
		let li = $('<li class="appsmenu-item" draggable="true"></li>');
		li.attr('data-id',item.id);
		li.append($('<img class="appsmenu-icon" alt="">').attr('src',item.icon || DEFAULT_APP_ICON));
		li.append($('<span class="appsmenu-label"></span>').text(item.label));
		list.append(li);
	}
	bindAppsMenuDragAndDrop(list);
	$('#appsMenuSaveBtn').on('click',saveAppsMenuOrder);
}

bindAppsMenuDragAndDrop = function(list){
	list.on('dragstart','.appsmenu-item',function(e){
		appsMenuDragged = $(this);
		appsMenuDragged.addClass('appsmenu-dragging');
		e.originalEvent.dataTransfer.effectAllowed = 'move';
		e.originalEvent.dataTransfer.setData('text/plain',appsMenuDragged.attr('data-id'));
	});
	list.on('dragover','.appsmenu-item',function(e){
		e.preventDefault();
		if(appsMenuDragged==null || this===appsMenuDragged[0]){
			return;
		}
		let target = $(this);
		let rect = this.getBoundingClientRect();
		let after = (e.originalEvent.clientY-rect.top) > rect.height/2;
		if(after){
			target.after(appsMenuDragged);
		}else{
			target.before(appsMenuDragged);
		}
	});
	list.on('drop','.appsmenu-item',function(e){
		e.preventDefault();
	});
	list.on('dragend','.appsmenu-item',function(){
		if(appsMenuDragged!=null){
			appsMenuDragged.removeClass('appsmenu-dragging');
			appsMenuDragged = null;
		}
	});
}

saveAppsMenuOrder = function(){
	let order = [];
	$('#appsMenuList .appsmenu-item').each(function(){
		order.push($(this).attr('data-id'));
	});
	let profileData = {"id": userProfile.id,"preferences": {}};
	profileData.preferences[APPS_MENU_ORDER_PREFERENCE] = order;
	makeRESTCall('PUT','/apaf-admin/profile',profileData,function(response){
		if(response.status==200){
			userProfile = response.data;
			flash(appsMenuOrderLabel('apaf.profile.appsmenu.saved'));
		}else{
			showWarning(response.message);
		}
	},function(error){
		showError(error.message);
	});
}
