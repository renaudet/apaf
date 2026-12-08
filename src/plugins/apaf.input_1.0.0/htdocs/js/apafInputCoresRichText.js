/*
 * apafInputCoresRichText.js - Input core of the APAF standalone input fields: richText (rich text editor)
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * See apafInputCores.js for the contract of an input core. Derived from RichTextEditorField2 of datatypeForm.js
 * (which is not modified): the same RichTextEditor (rte.js) and the same controls (NpaEditorControls), without the
 * button bar. The value is the HTML of the edited text.
 * The editor lives in an IFRAME that loads asynchronously: the state requested before it is ready (value, edit
 * mode) is kept and applied once it is. The "default" property is the initial text (when the scope provides none),
 * "height" the height of the editor in pixels (default 300). The width follows the width of the field (800 when it
 * cannot be measured).
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.cores = apaf.input.cores || {};

apaf.input.RICH_TEXT_DEPENDENCIES = apaf.input.RICH_TEXT_DEPENDENCIES || [
	{"type": "css","uri": "/css/rte/rte.css"},
	{"type": "js","uri": "/js/richText/rte.js"},
	{"type": "js","uri": "/uiTools/js/richText/rteControls.js"}
];
apaf.input.DEFAULT_RICH_TEXT_HEIGHT = apaf.input.DEFAULT_RICH_TEXT_HEIGHT || 300;
apaf.input.DEFAULT_RICH_TEXT_WIDTH = apaf.input.DEFAULT_RICH_TEXT_WIDTH || 800;

apaf.input.cores.richText = apaf.input.cores.richText || class RichTextCore extends apaf.input.InputCore {
	editor = null;
	ready = false;
	enabled = false;
	text = '';
	static load(then){
		apaf.input.load(apaf.input.RICH_TEXT_DEPENDENCIES, then);
	}
	build(site, then){
		site.html('<div id="' + this.inputId() + '"></div>');
		let config = this.config();
		let width = site.width();
		if(!(width>100)){
			width = apaf.input.DEFAULT_RICH_TEXT_WIDTH;
		}
		let height = typeof config.height!='undefined' ? config.height : apaf.input.DEFAULT_RICH_TEXT_HEIGHT;
		this.editor = new RichTextEditor(this.inputId() + '_rte', width, height);
		this.editor.controlObject = 'NpaEditorControls';
		let core = this;
		let onEditorInitialized = this.editor.onEditorInitialized;
		this.editor.onEditorInitialized = function(){
			onEditorInitialized.call(core.editor);
			core.onReady();
		};
		this.editor.init(this.input().get(0));
		then();
	}
	onReady(){
		let core = this;
		let doc = this.editor.edoc();
		doc.addEventListener('input', function(){
			core.field.notifyChange();
		}, true);
		this.detachPopups();
		this.ready = true;
		this.applyText();
		this.applyEnabled();
	}
	/*
	 * The color grids (and the smileys) of NpaEditorControls are absolute DIVs placed with the page coordinates of the
	 * button (offset()). Inside a view they would be shifted by the positioned ancestors of the field (grid cells...) and
	 * clipped by those that hide their overflow: they are moved to the body, whose containing block is the page.
	 */
	detachPopups(){
		this.popups = [];
		let id = this.editor.id;
		let suffixes = ['_fontColors', '_backColors', '_smiley'];
		for(var i=0;i<suffixes.length;i++){
			let popup = document.getElementById(id + suffixes[i]);
			if(popup){
				popup.style.zIndex = 2000;
				document.body.appendChild(popup);
				this.popups.push(popup);
			}
		}
	}
	destroy(){
		let popups = this.popups || [];
		for(var i=0;i<popups.length;i++){
			$(popups[i]).remove();
		}
		this.popups = [];
	}
	applyText(){
		this.editor.edoc().body.innerHTML = this.text;
	}
	applyEnabled(){
		if(this.enabled){
			this.editor.enable();
		}else{
			this.editor.disable();
		}
	}
	getValue(){
		return this.ready ? this.editor.getText() : this.text;
	}
	setValue(value){
		this.text = (typeof value=='undefined' || value==null) ? '' : String(value);
		if(this.ready){
			this.applyText();
		}
	}
	setData(parentObj){
		let config = this.config();
		let value = parentObj[this.field.getName()];
		if(typeof value!='undefined' && value!==null){
			this.setValue(value);
		}else if(typeof config.default=='string'){
			this.setValue(config.default);
		}else{
			this.setValue('');
		}
	}
	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}
	setEnabled(enabled){
		this.enabled = !!enabled;
		if(this.ready){
			this.applyEnabled();
		}
	}
	focus(){
		let iframe = this.editor ? document.getElementById(this.editor.id) : null;
		if(iframe){
			iframe.focus();
		}
	}
	validate(){
		if(this.config().required){
			let html = this.getValue();
			if($('<div></div>').html(html).text().trim().length==0 && !/<img\b/i.test(html)){
				return this.requiredMessage();
			}
		}
		return null;
	}
};
