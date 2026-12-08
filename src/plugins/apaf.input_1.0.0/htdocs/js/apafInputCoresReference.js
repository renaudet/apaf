/*
 * apafInputCoresReference.js - Input core of the APAF standalone input fields: reference (single and multiple)
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * Derived from SingleReferenceEditorField2 and MultipleReferenceEditorField2 of datatypeForm.js (which is not modified).
 * Provides single or multiple reference selection with datasource querying and modal picker.
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.cores = apaf.input.cores || {};

apaf.input.cores.reference = apaf.input.cores.reference || class ReferenceCore extends apaf.input.InputCore {
	selectedIds = [];
	selectedLabels = {};

	defaultLabelPosition(){
		return 'top';
	}

	isMultiple(){
		return !!this.config().multiple;
	}

	build(site, then){
		let config = this.config();
		let baseId = this.inputId();
		let multiple = this.isMultiple();
		let placeholder = apaf.input.plain(this.field.getLocalizedString(config.placeholder || '@apaf.input.reference.placeholder', [], 'Sélectionner...'));

		let html = '';
		if(multiple){
			html = [
				'<div class="apaf-reference-editor">',
				'  <div id="' + baseId + '_badges" class="d-flex flex-wrap gap-1 mb-1"></div>',
				'  <button type="button" id="' + baseId + '_pick" class="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1">',
				'    <img src="/uiTools/img/silk/add.png" style="width:14px; height:14px;">',
				'    <span>' + this.field.getLocalizedString('@apaf.input.reference.add', [], 'Ajouter...') + '</span>',
				'  </button>',
				'</div>'
			].join('\n');
		}else{
			html = [
				'<div class="apaf-reference-editor input-group input-group-sm">',
				'  <input type="text" id="' + baseId + '_display" class="form-control" placeholder="' + placeholder + '" readonly>',
				'  <button type="button" id="' + baseId + '_pick" class="btn btn-outline-primary" title="' + this.field.getLocalizedString('@apaf.input.reference.pick', [], 'Sélectionner') + '">',
				'    <img src="/uiTools/img/silk/link.png" style="width:14px; height:14px;">',
				'  </button>',
				'  <button type="button" id="' + baseId + '_clear" class="btn btn-outline-secondary" title="' + this.field.getLocalizedString('@apaf.input.reference.clear', [], 'Effacer') + '">&times;</button>',
				'</div>'
			].join('\n');
		}

		site.html(html);

		let core = this;
		let field = this.field;

		$('#' + baseId + '_pick').on('click', function(){
			core.openPicker();
		});

		$('#' + baseId + '_clear').on('click', function(){
			core.selectedIds = [];
			core.selectedLabels = {};
			$('#' + baseId + '_display').val('');
			field.notifyChange();
		});

		$('#' + baseId + '_badges').on('click', '.apaf-ref-remove', function(){
			let id = String($(this).data('ref-id'));
			let idx = core.selectedIds.indexOf(id);
			if(idx >= 0){
				core.selectedIds.splice(idx, 1);
				delete core.selectedLabels[id];
				core.refreshDisplay();
				field.notifyChange();
			}
		});

		this.refreshDisplay();
		then();
	}

	refreshDisplay(){
		let baseId = this.inputId();
		let core = this;
		if(this.isMultiple()){
			let $badges = $('#' + baseId + '_badges');
			$badges.empty();
			(this.selectedIds || []).forEach(function(id){
				let lbl = core.selectedLabels[id] || id;
				let badgeHtml = [
					'<span class="badge bg-primary d-inline-flex align-items-center gap-1" style="font-size:11px;">',
					'  <span>' + apaf.input.escape(lbl) + '</span>',
					'  <button type="button" class="btn-close btn-close-white apaf-ref-remove" data-ref-id="' + apaf.input.escape(id) + '" style="font-size:8px;"></button>',
					'</span>'
				].join('');
				$badges.append(badgeHtml);
			});
		}else{
			let id = this.selectedIds.length > 0 ? this.selectedIds[0] : '';
			let lbl = (id && this.selectedLabels[id]) ? this.selectedLabels[id] : id;
			$('#' + baseId + '_display').val(lbl);
		}
	}

	openPicker(){
		let core = this;
		let config = this.config();
		let datasource = config.datasource || {};
		let uri = datasource.uri || (config.datatype ? ('/apaf-datatype/datatype?name=' + encodeURIComponent(config.datatype)) : '');
		let idField = datasource.idField || 'id';
		let labelField = datasource.labelField || 'name';

		// If no URI configured, prompt for manual ID input as fallback
		if(!uri && typeof apaf === 'undefined'){
			let manual = prompt(this.field.getLocalizedString('@apaf.input.reference.promptId', [], 'Identifiant de la référence :'), '');
			if(manual){
				if(core.isMultiple()){
					if(core.selectedIds.indexOf(manual) < 0) core.selectedIds.push(manual);
				}else{
					core.selectedIds = [manual];
				}
				core.refreshDisplay();
				core.field.notifyChange();
			}
			return;
		}

		let fetchPromise;
		if(datasource.type === 'managed' && datasource.manager && typeof npaUi !== 'undefined'){
			let mgr = npaUi.getComponent(datasource.manager);
			if(mgr && typeof mgr.query === 'function'){
				fetchPromise = mgr.query(datasource.payload || {});
			}
		}

		if(!fetchPromise && typeof apaf !== 'undefined' && typeof apaf.call === 'function' && uri){
			fetchPromise = apaf.call({
				method: datasource.method || 'GET',
				uri: uri,
				payload: datasource.payload || {}
			});
		}

		if(fetchPromise){
			fetchPromise.then(function(records){
				let items = Array.isArray(records) ? records : ((records && Array.isArray(records.rows)) ? records.rows : ((records && Array.isArray(records.data)) ? records.data : []));
				core.showPickerModal(items, idField, labelField);
			}).onError(function(err){
				console.error('Error fetching reference items:', err);
				alert(core.field.getLocalizedString('@apaf.input.reference.errorFetch', [], 'Erreur de chargement des références'));
			});
		}else{
			let manual = prompt(this.field.getLocalizedString('@apaf.input.reference.promptId', [], 'Identifiant de la référence :'), '');
			if(manual){
				if(core.isMultiple()){
					if(core.selectedIds.indexOf(manual) < 0) core.selectedIds.push(manual);
				}else{
					core.selectedIds = [manual];
				}
				core.refreshDisplay();
				core.field.notifyChange();
			}
		}
	}

	showPickerModal(items, idField, labelField){
		let core = this;
		let modalId = 'ref_modal_' + Math.random().toString(36).substring(2, 9);
		let filterId = modalId + '_filter';

		let renderRows = function(filterTxt){
			let ft = (filterTxt || '').toLowerCase();
			return items.filter(function(it){
				if(!ft) return true;
				let valId = String(it[idField] || '');
				let valLbl = String(it[labelField] || '');
				return valId.toLowerCase().indexOf(ft) >= 0 || valLbl.toLowerCase().indexOf(ft) >= 0;
			}).map(function(it){
				let id = it[idField] || it.id || it._id || '';
				let lbl = it[labelField] || it.label || it.name || id;
				let isSelected = core.selectedIds.indexOf(String(id)) >= 0;
				return [
					'<tr class="apaf-ref-row' + (isSelected ? ' table-active' : '') + '" data-id="' + apaf.input.escape(id) + '" data-label="' + apaf.input.escape(lbl) + '" style="cursor:pointer;">',
					'  <td><code>' + apaf.input.escape(id) + '</code></td>',
					'  <td>' + apaf.input.escape(lbl) + '</td>',
					'  <td class="text-center">' + (isSelected ? '<span class="text-primary fw-bold">&check;</span>' : '') + '</td>',
					'</tr>'
				].join('\n');
			}).join('\n');
		};

		let modalHtml = [
			'<div id="' + modalId + '" class="modal fade show" tabindex="-1" style="display:block; background:rgba(0,0,0,0.5); z-index:2050;">',
			'  <div class="modal-dialog modal-lg">',
			'    <div class="modal-content">',
			'      <div class="modal-header bg-light">',
			'        <h5 class="modal-title"><img src="/uiTools/img/silk/link.png" style="vertical-align:text-top; width:16px; height:16px;"> ' + this.field.getLocalizedString('@apaf.input.reference.dialogTitle', [], 'Sélection de référence') + '</h5>',
			'      </div>',
			'      <div class="modal-body">',
			'        <div class="mb-2">',
			'          <input type="text" id="' + filterId + '" class="form-control form-control-sm" placeholder="' + this.field.getLocalizedString('@apaf.input.reference.filter', [], 'Filtrer...') + '">',
			'        </div>',
			'        <div class="border rounded" style="max-height:280px; overflow-y:auto;">',
			'          <table class="table table-sm table-hover mb-0" style="font-size:12px;">',
			'            <thead><tr><th>ID</th><th>' + this.field.getLocalizedString('@apaf.input.reference.colLabel', [], 'Libellé') + '</th><th style="width:10%;"></th></tr></thead>',
			'            <tbody class="apaf-ref-table-body">',
			renderRows(''),
			'            </tbody>',
			'          </table>',
			'        </div>',
			'      </div>',
			'      <div class="modal-footer">',
			'        <button type="button" class="btn btn-sm btn-secondary btn-ref-close">' + this.field.getLocalizedString('@apaf.input.reference.cancel', [], 'Fermer') + '</button>',
			'      </div>',
			'    </div>',
			'  </div>',
			'</div>'
		].join('\n');

		let $modalEl = $(modalHtml).appendTo('body');

		$modalEl.find('#' + filterId).on('input', function(){
			$modalEl.find('.apaf-ref-table-body').html(renderRows($(this).val()));
		});

		$modalEl.on('click', '.apaf-ref-row', function(){
			let id = String($(this).data('id'));
			let lbl = String($(this).data('label'));
			if(core.isMultiple()){
				let idx = core.selectedIds.indexOf(id);
				if(idx >= 0){
					core.selectedIds.splice(idx, 1);
					delete core.selectedLabels[id];
				}else{
					core.selectedIds.push(id);
					core.selectedLabels[id] = lbl;
				}
				$modalEl.find('.apaf-ref-table-body').html(renderRows($modalEl.find('#' + filterId).val()));
			}else{
				core.selectedIds = [id];
				core.selectedLabels[id] = lbl;
				$modalEl.remove();
			}
			core.refreshDisplay();
			core.field.notifyChange();
		});

		$modalEl.find('.btn-ref-close').on('click', function(){
			$modalEl.remove();
		});
	}

	getValue(){
		if(this.isMultiple()){
			return Array.isArray(this.selectedIds) ? this.selectedIds.slice() : [];
		}
		return this.selectedIds.length > 0 ? this.selectedIds[0] : '';
	}

	setValue(value){
		if(Array.isArray(value)){
			this.selectedIds = value.map(String);
		}else if(typeof value === 'string' && value.length > 0){
			this.selectedIds = [value];
		}else{
			this.selectedIds = [];
		}
		this.refreshDisplay();
	}

	setData(parentObj){
		let config = this.config();
		let value = parentObj[this.field.getName()];
		if(typeof value !== 'undefined' && value !== null){
			this.setValue(value);
		}else if(typeof config.default !== 'undefined' && config.default !== null){
			this.setValue(config.default);
		}else{
			this.setValue(this.isMultiple() ? [] : '');
		}
	}

	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}

	setEnabled(enabled){
		let baseId = this.inputId();
		$('#' + baseId + '_pick').prop('disabled', !enabled);
		$('#' + baseId + '_clear').prop('disabled', !enabled);
		if(!enabled){
			$('#' + baseId + '_pick').hide();
			$('#' + baseId + '_clear').hide();
			$('#' + baseId + '_badges').find('.apaf-ref-remove').hide();
		}else{
			$('#' + baseId + '_pick').show();
			$('#' + baseId + '_clear').show();
			$('#' + baseId + '_badges').find('.apaf-ref-remove').show();
		}
	}

	validate(){
		if(this.config().required){
			if(this.isMultiple()){
				if(!Array.isArray(this.selectedIds) || this.selectedIds.length === 0){
					return this.requiredMessage();
				}
			}else{
				if(!this.selectedIds || this.selectedIds.length === 0 || !this.selectedIds[0]){
					return this.requiredMessage();
				}
			}
		}
		return null;
	}

	destroy(){
		let baseId = this.inputId();
		$('#' + baseId + '_pick').off('click');
		$('#' + baseId + '_clear').off('click');
		$('#' + baseId + '_badges').off('click');
		this.selectedIds = [];
		this.selectedLabels = {};
	}
};
