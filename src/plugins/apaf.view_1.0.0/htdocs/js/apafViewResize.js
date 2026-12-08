/*
 * apafViewResize.js - Column resize rules of the visual view editor canvas
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * The module answers, without touching the DOM, the questions of the resize of a grid.Cell by dragging its right
 * edge: which span corresponds to a pointer position (spanFromPointer), how many columns a row uses
 * (usedColumns). The editor only measures the row width and the pointer position, and applies the result to the
 * editing model with setProperty (one undo step for the whole gesture).
 *
 * The file has no dependency: the same code runs in the browser (apaf.view.resize) and in Node.js (require).
 */
(function(root, factory){
	if(typeof module==='object' && module.exports){
		module.exports = factory();
	}else{
		root.apaf = root.apaf || {};
		root.apaf.view = root.apaf.view || {};
		root.apaf.view.resize = factory();
	}
})(typeof window!=='undefined' ? window : globalThis, function(){

	/* Bootstrap grid: a row has 12 columns */
	const COLUMNS = 12;

	const toInteger = function(value, fallback){
		let n = typeof value==='number' ? value : parseInt(value, 10);
		return isNaN(n) ? fallback : Math.round(n);
	};

	/**
	 * The offset of a cell as an integer in 0..COLUMNS-1 (a missing or invalid offset is 0).
	 */
	const offsetOf = function(cell){
		let offset = toInteger(cell ? cell.offset : 0, 0);
		return Math.min(COLUMNS - 1, Math.max(0, offset));
	};

	/**
	 * The span of a cell as an integer in 1..COLUMNS (a missing or invalid span is COLUMNS, like the rendering).
	 */
	const spanOf = function(cell){
		let span = toInteger(cell ? cell.span : COLUMNS, COLUMNS);
		return Math.min(COLUMNS, Math.max(1, span));
	};

	/**
	 * The widest span a cell can take for a given offset: the cell must stay in the row (span + offset <= 12).
	 */
	const maxSpan = function(offset){
		return Math.max(1, COLUMNS - Math.min(COLUMNS - 1, Math.max(0, toInteger(offset, 0))));
	};

	/**
	 * The span that follows the pointer when the right edge of a cell is dragged.
	 * options: startSpan (span when the gesture began), offset (of the cell), startX / currentX (pointer position
	 * in pixels, same origin), rowWidth (width of the row in pixels). The result is a whole number of columns
	 * between 1 and maxSpan(offset); without a measurable row the start span is kept.
	 */
	const spanFromPointer = function(options){
		options = options || {};
		let max = maxSpan(options.offset);
		let start = Math.min(max, Math.max(1, toInteger(options.startSpan, COLUMNS)));
		let rowWidth = typeof options.rowWidth==='number' ? options.rowWidth : 0;
		if(!(rowWidth>0) || typeof options.startX!=='number' || typeof options.currentX!=='number'){
			return start;
		}
		let columnWidth = rowWidth / COLUMNS;
		let span = Math.round(start + (options.currentX - options.startX) / columnWidth);
		return Math.min(max, Math.max(1, span));
	};

	/**
	 * Fills the cells of a row like the browser: a cell that does not fit in the current line (span + offset
	 * beyond 12 columns) wraps to a new line, which is legitimate. Returns {lines, lastLine, used}: number of
	 * lines, columns used by the last line, and columns used by all the cells together.
	 */
	const usedColumns = function(cells){
		let lines = 0;
		let lastLine = 0;
		let used = 0;
		(Array.isArray(cells) ? cells : []).forEach(function(cell){
			let width = spanOf(cell) + offsetOf(cell);
			used += width;
			if(lines===0 || lastLine + width > COLUMNS){
				lines++;
				lastLine = width;
			}else{
				lastLine += width;
			}
		});
		return {"lines": lines,"lastLine": lastLine,"used": used};
	};

	return {
		"COLUMNS": COLUMNS,
		"offsetOf": offsetOf,
		"spanOf": spanOf,
		"maxSpan": maxSpan,
		"spanFromPointer": spanFromPointer,
		"usedColumns": usedColumns
	};
});
