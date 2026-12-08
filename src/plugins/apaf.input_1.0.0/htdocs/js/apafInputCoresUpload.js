/*
 * apafInputCoresUpload.js - Input core of the APAF standalone input fields: upload (file upload)
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * Derived from UploadField2 of datatypeForm.js (which is not modified).
 * Provides a file upload field with file picker, optional drag & drop area and uploaded file list.
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.cores = apaf.input.cores || {};

apaf.input.cores.upload = apaf.input.cores.upload || class UploadCore extends apaf.input.InputCore {
	files = [];

	defaultLabelPosition(){
		return 'top';
	}

	build(site, then){
		let config = this.config();
		let baseId = this.inputId();
		let allowMultiple = !!config.allowMultiple;
		let btnLabel = apaf.input.plain(this.field.getLocalizedString(config.uploadButtonLabel || '@apaf.input.upload.button', [], 'Parcourir'));

		let html = [
			'<div class="apaf-upload-editor">',
			'  <div class="apaf-upload-controls input-group input-group-sm mb-1">',
			'    <input type="file" id="' + baseId + '_file" class="form-control"' + (allowMultiple ? ' multiple' : '') + '>',
			'    <button type="button" id="' + baseId + '_clear" class="btn btn-outline-secondary" title="' + this.field.getLocalizedString('@apaf.input.upload.clear', [], 'Effacer') + '">&times;</button>',
			'  </div>',
			'  <div id="' + baseId + '_list" class="apaf-upload-files d-flex flex-wrap gap-1 mt-1"></div>',
			'</div>'
		].join('\n');

		site.html(html);

		let core = this;
		let field = this.field;

		$('#' + baseId + '_file').on('change', function(){
			let fileList = this.files;
			let names = [];
			for(var i=0; i<fileList.length; i++){
				names.push(fileList[i].name);
			}
			if(allowMultiple){
				core.files = core.files.concat(names);
			}else{
				core.files = names.slice(0, 1);
			}
			core.refreshFiles();
			field.notifyChange();
		});

		$('#' + baseId + '_clear').on('click', function(){
			core.files = [];
			$('#' + baseId + '_file').val('');
			core.refreshFiles();
			field.notifyChange();
		});

		$('#' + baseId + '_list').on('click', '.apaf-file-remove', function(){
			let idx = $(this).data('file-idx');
			if(typeof idx === 'number' && idx >= 0 && idx < core.files.length){
				core.files.splice(idx, 1);
				core.refreshFiles();
				field.notifyChange();
			}
		});

		this.refreshFiles();
		then();
	}

	refreshFiles(){
		let baseId = this.inputId();
		let $list = $('#' + baseId + '_list');
		$list.empty();
		(this.files || []).forEach(function(fname, idx){
			var badge = [
				'<span class="badge bg-secondary d-inline-flex align-items-center gap-1" style="font-size:11px;">',
				'  <img src="/uiTools/img/silk/attach.png" style="width:12px; height:12px;">',
				'  <span>' + apaf.input.escape(fname) + '</span>',
				'  <button type="button" class="btn-close btn-close-white apaf-file-remove" data-file-idx="' + idx + '" style="font-size:8px;"></button>',
				'</span>'
			].join('');
			$list.append(badge);
		});
	}

	getValue(){
		let config = this.config();
		if(config.allowMultiple){
			return Array.isArray(this.files) ? this.files.slice() : [];
		}
		return this.files.length > 0 ? this.files[0] : '';
	}

	setValue(value){
		if(Array.isArray(value)){
			this.files = value.slice();
		}else if(typeof value === 'string' && value.length > 0){
			this.files = [value];
		}else{
			this.files = [];
		}
		let baseId = this.inputId();
		$('#' + baseId + '_file').val('');
		this.refreshFiles();
	}

	setData(parentObj){
		let config = this.config();
		let value = parentObj[this.field.getName()];
		if(typeof value !== 'undefined' && value !== null){
			this.setValue(value);
		}else if(typeof config.default !== 'undefined' && config.default !== null){
			this.setValue(config.default);
		}else{
			this.setValue(config.allowMultiple ? [] : '');
		}
	}

	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}

	setEnabled(enabled){
		let baseId = this.inputId();
		$('#' + baseId + '_file').prop('disabled', !enabled);
		$('#' + baseId + '_clear').prop('disabled', !enabled);
		if(!enabled){
			$('#' + baseId + '_file').parent().hide();
			$('#' + baseId + '_list').find('.apaf-file-remove').hide();
		}else{
			$('#' + baseId + '_file').parent().show();
			$('#' + baseId + '_list').find('.apaf-file-remove').show();
		}
	}

	validate(){
		if(this.config().required){
			if(this.config().allowMultiple){
				if(!Array.isArray(this.files) || this.files.length === 0){
					return this.requiredMessage();
				}
			}else{
				if(!this.files || this.files.length === 0 || !this.files[0]){
					return this.requiredMessage();
				}
			}
		}
		return null;
	}

	destroy(){
		let baseId = this.inputId();
		$('#' + baseId + '_file').off('change');
		$('#' + baseId + '_clear').off('click');
		$('#' + baseId + '_list').off('click');
		this.files = [];
	}
};
