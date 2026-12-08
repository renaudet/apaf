/*
 * workspaceFolderBrowser.js - APAF UI component: WorkspaceFolderBrowser
 * Displays the content of an APAF workspace folder and accepts drag & drop uploads.
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * Configuration:
 * {
 *   "folderPath": "<workspace-relative path, e.g. 'Bob files/other files'>",
 *   "height": 300,              // optional - height of the file list area in px (default 250)
 *   "allowMultiple": true       // optional - allow multiple file upload at once (default true)
 * }
 *
 * Programmatic API:
 *   component.setFolderPath(path)  — changes the folder and refreshes the list
 *   component.refresh()            — reloads the file list from the server
 *
 * Events fired:
 *   "upload"   { source, filename }   — after a successful upload (file list is refreshed automatically)
 *   "select"   { source, item }       — when the user clicks on a file entry
 *              item = { name, type, size, lastModified }
 */
(function(){
	if(typeof window.apafUi=='undefined'){
		window.apafUi = {};
	}
	if(typeof apafUi.WorkspaceFolderBrowser!='undefined'){
		return;
	}

	const COMPONENT_CSS_URI = '/apaf-ui/css/workspaceFolderBrowser.css';
	const DEFAULT_HEIGHT = 250;

	apafUi.WorkspaceFolderBrowser = class WorkspaceFolderBrowser extends NpaUiComponent{
		_folderPath = null;
		_files = [];

		initialize(then){
			$.loadCss(COMPONENT_CSS_URI, then);
		}

		render(then){
			let config = this.getConfiguration();
			if(this.parentDiv().data('loaded')!='true'){
				let height = typeof config.height!='undefined' ? config.height : DEFAULT_HEIGHT;
				let dropZoneId   = this.getId()+'_dropzone';
				let fileListId   = this.getId()+'_filelist';
				let manualId     = this.getId()+'_manual';
				let uploadBtnId  = this.getId()+'_uploadbtn';
				let refreshBtnId = this.getId()+'_refreshbtn';
				let component    = this;

				let html = '';
				html += '<div id="'+this.getId()+'_wrapper" class="wfb-wrapper">';
				// --- drop zone (top area) ---
				html += '  <div id="'+dropZoneId+'" class="wfb-dropzone">';
				html += '    <span class="wfb-dropzone-label">'+this.getLocalizedString('@apaf.ui.wfb.drop.label')+'</span>';
				html += '  </div>';
				// --- toolbar ---
				html += '  <div class="wfb-toolbar">';
				html += '    <input id="'+manualId+'" type="file" class="form-control form-control-sm wfb-fileinput"'+(config.allowMultiple!==false?' multiple':'')+'>';
				html += '    <button id="'+uploadBtnId+'" type="button" class="btn btn-sm btn-secondary">'+this.getLocalizedString('@apaf.ui.wfb.upload.btn')+'</button>';
				html += '    <button id="'+refreshBtnId+'" type="button" class="btn btn-sm btn-outline-secondary ms-1">&#8635;</button>';
				html += '  </div>';
				// --- file list ---
				html += '  <div id="'+fileListId+'" class="wfb-filelist" style="height:'+height+'px;">';
				html += '    <div class="wfb-empty">'+this.getLocalizedString('@apaf.ui.wfb.empty')+'</div>';
				html += '  </div>';
				html += '</div>';
				this.parentDiv().html(html);
				this.parentDiv().data('loaded','true');

				// drag & drop handlers on the drop zone
				let $drop = $('#'+dropZoneId);
				$drop.on('dragenter dragover',function(ev){
					ev.stopPropagation();
					ev.preventDefault();
					$drop.addClass('wfb-dropzone-hover');
				});
				$drop.on('dragleave',function(ev){
					ev.stopPropagation();
					ev.preventDefault();
					$drop.removeClass('wfb-dropzone-hover');
				});
				$drop.on('drop',function(ev){
					ev.stopPropagation();
					ev.preventDefault();
					$drop.removeClass('wfb-dropzone-hover');
					let files = ev.originalEvent.dataTransfer.files;
					if(files && files.length>0){
						component._uploadFiles(files);
					}
				});

				// manual upload button
				$('#'+uploadBtnId).on('click',function(){
					let files = $('#'+manualId).get(0).files;
					if(files && files.length>0){
						component._uploadFiles(files);
					}
				});

				// refresh button
				$('#'+refreshBtnId).on('click',function(){
					component.refresh();
				});
			}
			// always load/refresh the file list when rendered
			this._folderPath = config.folderPath || '';
			this.refresh();
			then();
		}

		setFolderPath(path){
			this._folderPath = path;
			this.refresh();
		}

		getFolderPath(){
			if(this._folderPath!==null){
				return this._folderPath;
			}
			return this.getConfiguration().folderPath || '';
		}

		refresh(){
			let component = this;
			let path = this.getFolderPath();
			if(!path || path.length===0){
				component._renderFiles([]);
				return;
			}
			// Split 'ProjectName/sub/folder' into project + sub-folder
			let slashIdx = path.indexOf('/');
			let project, folder;
			if(slashIdx>=0){
				project = path.substring(0, slashIdx);
				folder  = path.substring(slashIdx+1);
			}else{
				project = path;
				folder  = '';
			}
			let uri = '/apaf-workspace/folder?project='+encodeURIComponent(project);
			if(folder.length>0){
				uri += '&folder='+encodeURIComponent(folder);
			}
			makeRESTCall('GET', uri, {}, function(response){
				if(response.status===200){
					component._files = response.data||[];
					component._renderFiles(component._files);
				}else{
					console.log('[WorkspaceFolderBrowser] refresh error: '+response.message);
					component._renderFiles([]);
				}
			}, function(err){
				console.log('[WorkspaceFolderBrowser] refresh error: '+err);
				component._renderFiles([]);
			});
		}

		_renderFiles(files){
			let fileListId = this.getId()+'_filelist';
			let component  = this;
			let onlyFiles  = files.filter(function(e){ return e.type==='file'; });
			if(onlyFiles.length===0){
				$('#'+fileListId).html('<div class="wfb-empty">'+this.getLocalizedString('@apaf.ui.wfb.empty')+'</div>');
				return;
			}
			let html = '<ul class="wfb-file-list">';
			for(var i=0;i<onlyFiles.length;i++){
				let f = onlyFiles[i];
				let sizeLabel = component._formatSize(f.size);
				let safeId = component.getId()+'_file_'+i;
				html += '<li class="wfb-file-item" data-index="'+i+'" id="'+safeId+'">';
				html += '  <span class="wfb-file-icon">&#128196;</span>';
				html += '  <span class="wfb-file-name">'+f.name+'</span>';
				html += '  <span class="wfb-file-size">'+sizeLabel+'</span>';
				html += '</li>';
			}
			html += '</ul>';
			$('#'+fileListId).html(html);
			// bind click events
			$('#'+fileListId+' .wfb-file-item').on('click',function(){
				let idx = parseInt($(this).data('index'));
				let item = onlyFiles[idx];
				$('#'+fileListId+' .wfb-file-item').removeClass('wfb-selected');
				$(this).addClass('wfb-selected');
				npaUi.fireEvent('select',{"source": component.getId(),"item": item});
			});
		}

		_formatSize(bytes){
			if(typeof bytes!='number' || bytes<0) return '';
			if(bytes===0) return '0 B';
			let units = ['B','KB','MB','GB'];
			let i = Math.floor(Math.log(bytes)/Math.log(1024));
			i = Math.min(i, units.length-1);
			return (bytes/Math.pow(1024,i)).toFixed(1)+' '+units[i];
		}

		_uploadFiles(files){
			let component = this;
			let path      = this.getFolderPath();
			let config    = this.getConfiguration();
			let list      = (config.allowMultiple!==false) ? files : [files[0]];
			let uploadOne = function(index){
				if(index>=list.length){
					component.refresh();
					return;
				}
				let file = list[index];
				let formdata = new FormData();
				formdata.append('data', file);
				apaf.upload(path, file.name, formdata)
					.then(function(res){
						if(200==res.status){
							npaUi.fireEvent('upload',{"source": component.getId(),"filename": file.name});
							uploadOne(index+1);
						}else{
							showError(res.message || 'Upload failed');
						}
					})
					.onError(function(msg){
						showError(msg);
					});
			};
			uploadOne(0);
		}
	}
})();
