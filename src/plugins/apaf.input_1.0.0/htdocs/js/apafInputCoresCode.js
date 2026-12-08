/*
 * apafInputCoresCode.js - Input cores of the APAF standalone input fields: json and javascript (source code editors)
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * See apafInputCores.js for the contract of an input core. Derived from SourceEditorField2 of datatypeForm.js
 * (which is not modified): the same CodeMirror editor, without the button bar and the expand / collapse action.
 * The editor is read-only until the field is editable. The "default" property is the initial source (when the scope
 * provides none), "height" the height of the editor in pixels (default 300).
 * json: the source must parse as JSON (isValid); with "jsonData" the value read from / written into the data is the
 * parsed object and not the text.
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.cores = apaf.input.cores || {};

apaf.input.CODE_DEPENDENCIES = apaf.input.CODE_DEPENDENCIES || [
	{"type": "css","uri": "/css/codemirror.css"},
	{"type": "css","uri": "/css/codeMirror/abcdef.css"},
	{"type": "css","uri": "/uiTools/css/editor.css"},
	{"type": "js","uri": "/js/codemirror.js"},
	{"type": "js","uri": "/js/codeMirror/autorefresh.js"},
	{"type": "js","uri": "/js/codeMirror/javascript.js"}
];
apaf.input.DEFAULT_CODE_HEIGHT = apaf.input.DEFAULT_CODE_HEIGHT || 300;

/*
 * Base of the source code cores. It is not a field type by itself.
 */
apaf.input.CodeCore = apaf.input.CodeCore || class CodeCore extends apaf.input.InputCore {
	static load(then){
		apaf.input.load(apaf.input.CODE_DEPENDENCIES, then);
	}
	editorMode(){
		return 'javascript';
	}
	isJson(){
		return false;
	}
	emptySource(){
		return '';
	}
	build(site, then){
		site.html('<textarea id="' + this.inputId() + '" class="form-control" style="border: 1px solid lightgrey; background-color: #fff;"></textarea>');
		let config = this.config();
		this.editor = CodeMirror.fromTextArea(this.input()[0], {
			"lineNumbers": true,
			"autoRefresh": true,
			"theme": "abcdef",
			"mode": this.editorMode(),
			"readOnly": true
		});
		this.editor.setSize(null, typeof config.height!='undefined' ? config.height : apaf.input.DEFAULT_CODE_HEIGHT);
		let field = this.field;
		this.editor.on('change', function(cm, change){
			if(change.origin!=='setValue'){
				field.notifyChange();
			}
		});
		then();
	}
	getValue(){
		return this.editor ? this.editor.getValue() : '';
	}
	setValue(value){
		if(!this.editor){
			return;
		}
		let text = '';
		if(typeof value=='string'){
			text = value;
		}else if(typeof value!='undefined' && value!==null){
			text = this.isJson() ? JSON.stringify(value, null, 2) : String(value);
		}
		this.editor.setValue(text);
		this.editor.refresh();
	}
	setData(parentObj){
		let config = this.config();
		let value = parentObj[this.field.getName()];
		if(typeof value!='undefined' && value!==null){
			this.setValue(value);
		}else if(typeof config.default=='string'){
			this.setValue(config.default);
		}else{
			this.setValue(this.emptySource());
		}
	}
	assignData(parentObj){
		let value = this.getValue();
		if(this.isJson() && this.config().jsonData===true){
			parentObj[this.field.getName()] = JSON.parse(value);
		}else{
			parentObj[this.field.getName()] = value;
		}
	}
	setEnabled(enabled){
		if(this.editor){
			this.editor.setOption('readOnly', !enabled);
		}
	}
	focus(){
		if(this.editor){
			this.editor.focus();
		}
	}
	validate(){
		let text = this.getValue();
		if(this.config().required && text.trim().length==0){
			return this.requiredMessage();
		}
		if(this.isJson()){
			try{
				JSON.parse(text);
			}catch(parseException){
				return this.field.getLocalizedString('@apaf.input.error.json', [this.field.getLabelText()]);
			}
		}
		return null;
	}
};

/*
 * Json. An empty source is not valid JSON, whether the field is required or not (same as Form).
 */
apaf.input.cores.json = apaf.input.cores.json || class JsonCore extends apaf.input.CodeCore {
	editorMode(){
		return {"name": "javascript","json": true};
	}
	isJson(){
		return true;
	}
	emptySource(){
		return '{\n}';
	}
};

/*
 * Javascript
 */
apaf.input.cores.javascript = apaf.input.cores.javascript || class JavascriptCore extends apaf.input.CodeCore {
	emptySource(){
		return '//some javascript code snippet here\n';
	}
};
