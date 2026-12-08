/*
 * apafInputCoresArray.js - Input core of the APAF standalone input fields: array (list of values)
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * Derived from ArrayEditorField2 of datatypeForm.js (which is not modified).
 * Provides a list editor for arrays of items (primitives or records) with add, edit, delete, and reorder controls.
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.cores = apaf.input.cores || {};

apaf.input.cores.array = apaf.input.cores.array || class ArrayCore extends apaf.input.InputCore {
	data = [];
	editingIndex = -1;

	defaultLabelPosition(){
		return 'top';
	}

	build(site, then){
		let config = this.config();
		let baseId = this.inputId();
		let rows = typeof config.rows==='number' ? Math.max(2, config.rows) : 5;
		let placeholder = apaf.input.plain(this.field.getLocalizedString(config.placeholder || '@apaf.input.array.placeholder'));

		let html = [
			'<div class="apaf-array-editor border rounded p-2 bg-light">',
			'  <div class="apaf-array-input-bar input-group input-group-sm mb-2">',
			'    <input type="text" id="' + baseId + '_edit" class="form-control" placeholder="' + placeholder + '">',
			'    <button type="button" id="' + baseId + '_gobtn" class="btn btn-primary">' + this.field.getLocalizedString('@apaf.input.array.button.go', [], 'Ajouter') + '</button>',
			'  </div>',
			'  <div class="d-flex gap-2">',
			'    <select id="' + baseId + '_list" class="form-select form-select-sm flex-grow-1" size="' + rows + '"></select>',
			'    <div class="btn-group-vertical btn-group-sm align-self-start" style="width:32px;">',
			'      <button type="button" id="' + baseId + '_editbtn" class="btn btn-outline-secondary" title="' + this.field.getLocalizedString('@apaf.input.array.button.edit', [], 'Modifier') + '"><img src="/uiTools/img/silk/pencil.png" style="width:14px; height:14px;"></button>',
			'      <button type="button" id="' + baseId + '_delbtn" class="btn btn-outline-danger" title="' + this.field.getLocalizedString('@apaf.input.array.button.delete', [], 'Supprimer') + '"><img src="/uiTools/img/silk/cross.png" style="width:14px; height:14px;"></button>',
			'      <button type="button" id="' + baseId + '_upbtn" class="btn btn-outline-secondary" title="' + this.field.getLocalizedString('@apaf.input.array.button.up', [], 'Monter') + '"><img src="/uiTools/img/silk/arrow_up.png" style="width:14px; height:14px;"></button>',
			'      <button type="button" id="' + baseId + '_downbtn" class="btn btn-outline-secondary" title="' + this.field.getLocalizedString('@apaf.input.array.button.down', [], 'Descendre') + '"><img src="/uiTools/img/silk/arrow_down.png" style="width:14px; height:14px;"></button>',
			'    </div>',
			'  </div>',
			'</div>'
		].join('\n');

		site.html(html);

		let core = this;
		let field = this.field;

		let submitEntry = function(){
			let val = $('#' + baseId + '_edit').val().trim();
			if(val.length === 0) return;
			if(core.editingIndex >= 0 && core.editingIndex < core.data.length){
				core.data[core.editingIndex] = val;
				core.editingIndex = -1;
				$('#' + baseId + '_gobtn').text(core.field.getLocalizedString('@apaf.input.array.button.go', [], 'Ajouter'));
			}else{
				core.data.push(val);
			}
			$('#' + baseId + '_edit').val('');
			core.refreshList();
			field.notifyChange();
		};

		$('#' + baseId + '_gobtn').on('click', submitEntry);
		$('#' + baseId + '_edit').on('keydown', function(e){
			if(e.key === 'Enter'){
				e.preventDefault();
				submitEntry();
			}
		});

		$('#' + baseId + '_list').on('dblclick', function(){
			let idx = $(this).prop('selectedIndex');
			if(idx >= 0 && idx < core.data.length){
				core.editingIndex = idx;
				let itemVal = core.data[idx];
				$('#' + baseId + '_edit').val(typeof itemVal === 'object' ? JSON.stringify(itemVal) : String(itemVal)).focus();
				$('#' + baseId + '_gobtn').text(core.field.getLocalizedString('@apaf.input.array.button.update', [], 'Modifier'));
			}
		});

		$('#' + baseId + '_editbtn').on('click', function(){
			let idx = $('#' + baseId + '_list').prop('selectedIndex');
			if(idx >= 0 && idx < core.data.length){
				core.editingIndex = idx;
				let itemVal = core.data[idx];
				$('#' + baseId + '_edit').val(typeof itemVal === 'object' ? JSON.stringify(itemVal) : String(itemVal)).focus();
				$('#' + baseId + '_gobtn').text(core.field.getLocalizedString('@apaf.input.array.button.update', [], 'Modifier'));
			}
		});

		$('#' + baseId + '_delbtn').on('click', function(){
			let idx = $('#' + baseId + '_list').prop('selectedIndex');
			if(idx >= 0 && idx < core.data.length){
				core.data.splice(idx, 1);
				if(core.editingIndex === idx){
					core.editingIndex = -1;
					$('#' + baseId + '_edit').val('');
					$('#' + baseId + '_gobtn').text(core.field.getLocalizedString('@apaf.input.array.button.go', [], 'Ajouter'));
				}
				core.refreshList();
				field.notifyChange();
			}
		});

		$('#' + baseId + '_upbtn').on('click', function(){
			let idx = $('#' + baseId + '_list').prop('selectedIndex');
			if(idx > 0 && idx < core.data.length){
				let tmp = core.data[idx];
				core.data[idx] = core.data[idx - 1];
				core.data[idx - 1] = tmp;
				core.refreshList();
				$('#' + baseId + '_list').prop('selectedIndex', idx - 1);
				field.notifyChange();
			}
		});

		$('#' + baseId + '_downbtn').on('click', function(){
			let idx = $('#' + baseId + '_list').prop('selectedIndex');
			if(idx >= 0 && idx < core.data.length - 1){
				let tmp = core.data[idx];
				core.data[idx] = core.data[idx + 1];
				core.data[idx + 1] = tmp;
				core.refreshList();
				$('#' + baseId + '_list').prop('selectedIndex', idx + 1);
				field.notifyChange();
			}
		});

		this.refreshList();
		then();
	}

	refreshList(){
		let baseId = this.inputId();
		let $list = $('#' + baseId + '_list');
		$list.empty();
		(this.data || []).forEach(function(item, idx){
			let text = (typeof item === 'object' && item !== null) ? JSON.stringify(item) : String(item);
			$list.append($('<option></option>').attr('value', idx).text(text));
		});
	}

	getValue(){
		return Array.isArray(this.data) ? this.data.slice() : [];
	}

	setValue(value){
		if(Array.isArray(value)){
			this.data = value.slice();
		}else if(typeof value === 'string' && value.length > 0){
			try{
				let parsed = JSON.parse(value);
				this.data = Array.isArray(parsed) ? parsed : [value];
			}catch(e){
				this.data = value.split(',').map(function(s){ return s.trim(); });
			}
		}else{
			this.data = [];
		}
		this.editingIndex = -1;
		let baseId = this.inputId();
		$('#' + baseId + '_edit').val('');
		$('#' + baseId + '_gobtn').text(this.field.getLocalizedString('@apaf.input.array.button.go', [], 'Ajouter'));
		this.refreshList();
	}

	setData(parentObj){
		let config = this.config();
		let value = parentObj[this.field.getName()];
		if(typeof value !== 'undefined' && value !== null){
			this.setValue(value);
		}else if(typeof config.default !== 'undefined' && config.default !== null){
			this.setValue(config.default);
		}else{
			this.setValue([]);
		}
	}

	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}

	setEnabled(enabled){
		let baseId = this.inputId();
		$('#' + baseId + '_edit').prop('disabled', !enabled);
		$('#' + baseId + '_gobtn').prop('disabled', !enabled);
		$('#' + baseId + '_editbtn').prop('disabled', !enabled);
		$('#' + baseId + '_delbtn').prop('disabled', !enabled);
		$('#' + baseId + '_upbtn').prop('disabled', !enabled);
		$('#' + baseId + '_downbtn').prop('disabled', !enabled);
		if(!enabled){
			$('#' + baseId + '_edit').parent().hide();
			$('#' + baseId + '_editbtn').parent().hide();
		}else{
			$('#' + baseId + '_edit').parent().show();
			$('#' + baseId + '_editbtn').parent().show();
		}
	}

	validate(){
		if(this.config().required && (!Array.isArray(this.data) || this.data.length === 0)){
			return this.requiredMessage();
		}
		return null;
	}

	destroy(){
		let baseId = this.inputId();
		$('#' + baseId + '_gobtn').off('click');
		$('#' + baseId + '_edit').off('keydown');
		$('#' + baseId + '_list').off('dblclick');
		$('#' + baseId + '_editbtn').off('click');
		$('#' + baseId + '_delbtn').off('click');
		$('#' + baseId + '_upbtn').off('click');
		$('#' + baseId + '_downbtn').off('click');
		this.data = [];
	}
};
