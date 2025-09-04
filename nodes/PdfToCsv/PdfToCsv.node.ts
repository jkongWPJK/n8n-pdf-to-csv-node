import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeConnectionType,
} from 'n8n-workflow';

import * as Papa from 'papaparse';
import * as XLSX from 'xlsx';
const pdfreader = require('pdfreader');
const pdfParse = require('pdf-parse');
const { createWorker } = require('tesseract.js');
const pdf2pic = require('pdf2pic');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// Enhanced extraction options for complex ERP documents
interface ExtractionOptions {
	timeout: number;
	memoryLimit: number;
	enablePageAware: boolean;
	enableChineseTextGrouping: boolean;
	minTextDensity: number;
	detectImagePdf: boolean;
	useAdvancedTableDetection: boolean;
	enablePythonFallback: boolean;
}

// Advanced table detection method enumeration
enum ExtractionMethod {
	ENHANCED_COORDINATE = 'enhanced_coordinate',
	ADVANCED_STRUCTURE = 'advanced_structure', 
	PYTHON_FALLBACK = 'python_fallback',
	OCR = 'ocr'
}

// Page-aware text item with enhanced metadata
interface PageTextItem {
	x: number;
	y: number;
	text: string;
	page: number;
	fontSize?: number;
	width?: number;
	height?: number;
}

export class PdfToCsv implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PDF to CSV',
		name: 'pdfToCsv',
		icon: 'file:pdf-to-csv.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Convert PDF documents to CSV format using coordinate-based extraction or OCR',
		defaults: {
			name: 'PDF to CSV',
		},
		inputs: [NodeConnectionType.Main],
		outputs: [NodeConnectionType.Main],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Convert',
						value: 'convert',
						description: 'Convert PDF to CSV',
						action: 'Convert PDF to CSV',
					},
				],
				default: 'convert',
			},
			{
				displayName: 'Input Type',
				name: 'inputType',
				type: 'options',
				options: [
					{
						name: 'Binary Data',
						value: 'binaryData',
						description: 'PDF file from previous node',
					},
					{
						name: 'URL',
						value: 'url',
						description: 'URL to PDF file',
					},
				],
				default: 'binaryData',
				displayOptions: {
					show: {
						operation: ['convert'],
					},
				},
			},
			{
				displayName: 'Binary Property',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				required: true,
				displayOptions: {
					show: {
						operation: ['convert'],
						inputType: ['binaryData'],
					},
				},
				description: 'Name of the binary property containing the PDF file',
			},
			{
				displayName: 'PDF URL',
				name: 'pdfUrl',
				type: 'string',
				displayOptions: {
					show: {
						operation: ['convert'],
						inputType: ['url'],
					},
				},
				default: '',
				placeholder: 'https://example.com/document.pdf',
				description: 'URL of the PDF file to convert',
			},
			{
				displayName: 'Parsing Method',
				name: 'parsingMethod',
				type: 'options',
				options: [
					{
						name: 'Coordinate-Based (Fast)',
						value: 'coordinate',
						description: 'Extract text using coordinate positions - works best with native PDF text',
					},
					{
						name: 'OCR (Image-Based)',
						value: 'ocr',
						description: 'Use OCR to extract text from PDF images - works with scanned PDFs',
					},
					{
						name: 'Auto-Detect',
						value: 'auto',
						description: 'Try coordinate-based first, fallback to OCR if needed',
					},
				],
				default: 'auto',
				displayOptions: {
					show: {
						operation: ['convert'],
					},
				},
				description: 'Method to use for extracting text from the PDF',
			},
			{
				displayName: 'Output Format',
				name: 'outputFormat',
				type: 'options',
				options: [
					{
						name: 'CSV String',
						value: 'csvString',
						description: 'Return parsed data as a CSV string',
					},
					{
						name: 'JSON Array',
						value: 'jsonArray',
						description: 'Return parsed data as JSON array',
					},
					{
						name: 'Binary Data',
						value: 'binaryData',
						description: 'Return CSV as binary data for download',
					},
					{
						name: 'Excel File',
						value: 'excel',
						description: 'Return data as Excel (.xlsx) file',
					},
				],
				default: 'csvString',
				displayOptions: {
					show: {
						operation: ['convert'],
					},
				},
			},
			{
				displayName: 'CSV Delimiter',
				name: 'csvDelimiter',
				type: 'string',
				default: ',',
				displayOptions: {
					show: {
						operation: ['convert'],
						outputFormat: ['csvString', 'binaryData'],
					},
				},
				description: 'Delimiter to use for CSV output',
			},
			{
				displayName: 'Include Headers',
				name: 'includeHeaders',
				type: 'boolean',
				default: true,
				displayOptions: {
					show: {
						operation: ['convert'],
					},
				},
				description: 'Whether to include column headers in the output',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const inputType = this.getNodeParameter('inputType', i) as string;
				const outputFormat = this.getNodeParameter('outputFormat', i) as string;
				const csvDelimiter = this.getNodeParameter('csvDelimiter', i) as string;
				const includeHeaders = this.getNodeParameter('includeHeaders', i) as boolean;
				const parsingMethod = this.getNodeParameter('parsingMethod', i) as string;

				let pdfBuffer: Buffer;

				// Get PDF data
				if (inputType === 'binaryData') {
					const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
					pdfBuffer = await this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
				} else {
					const pdfUrl = this.getNodeParameter('pdfUrl', i) as string;
					const response = await this.helpers.httpRequest({
						method: 'GET',
						url: pdfUrl,
						encoding: 'arraybuffer',
						returnFullResponse: true,
					});
					pdfBuffer = Buffer.from(response.body);
				}

				// Extract table data using selected parsing method
				let csvData: string[][];
				
				switch (parsingMethod) {
					case 'coordinate':
						csvData = await PdfToCsv.extractTableWithCoordinates(pdfBuffer);
						break;
					case 'ocr':
						csvData = await PdfToCsv.extractTableWithOCR(pdfBuffer);
						break;
					case 'auto':
					default:
						// Try coordinate-based first, fallback to OCR if it fails or returns poor results
						try {
							csvData = await PdfToCsv.extractTableWithCoordinates(pdfBuffer);
							// Check if coordinate extraction was successful
							if (csvData.length < 2 || (csvData.length > 0 && csvData[0].length < 2)) {
								throw new Error('Coordinate extraction returned insufficient data');
							}
						} catch (coordinateError) {
							console.log('Coordinate extraction failed, falling back to OCR...');
							csvData = await PdfToCsv.extractTableWithOCR(pdfBuffer);
						}
						break;
				}

				// Generate output based on format
				let result: any;
				let binaryData: any = undefined;

				switch (outputFormat) {
					case 'csvString': {
						const csvString = Papa.unparse(csvData, {
							delimiter: csvDelimiter,
							header: includeHeaders,
						});
						// Add UTF-8 BOM for proper Excel Chinese character support
						result = '\uFEFF' + csvString;
						break;
					}
					case 'jsonArray': {
						if (includeHeaders && csvData.length > 0) {
							const headers = csvData[0];
							const rows = csvData.slice(1);
							result = rows.map(row => {
								const obj: any = {};
								headers.forEach((header, index) => {
									obj[header] = row[index] || '';
								});
								return obj;
							});
						} else {
							result = csvData;
						}
						break;
					}
					case 'binaryData': {
						const csvString = Papa.unparse(csvData, {
							delimiter: csvDelimiter,
							header: includeHeaders,
						});
						// Add UTF-8 BOM for proper Excel Chinese character support
						const csvStringWithBOM = '\uFEFF' + csvString;
						binaryData = {
							data: Buffer.from(csvStringWithBOM, 'utf8').toString('base64'),
							mimeType: 'text/csv; charset=utf-8',
							fileName: 'converted.csv',
						};
						result = { message: 'PDF converted to CSV successfully' };
						break;
					}
					case 'excel': {
						const workbook = XLSX.utils.book_new();
						const worksheet = XLSX.utils.aoa_to_sheet(csvData);
						
						// Auto-fit columns
						const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
						const colWidths = [];
						for (let col = range.s.c; col <= range.e.c; col++) {
							let maxWidth = 10;
							for (let row = range.s.r; row <= range.e.r; row++) {
								const cellAddress = XLSX.utils.encode_cell({ r: row, c: col });
								const cell = worksheet[cellAddress];
								if (cell && cell.v) {
									const cellLength = cell.v.toString().length;
									if (cellLength > maxWidth) {
										maxWidth = Math.min(cellLength, 50);
									}
								}
							}
							colWidths.push({ width: maxWidth });
						}
						worksheet['!cols'] = colWidths;
						
						XLSX.utils.book_append_sheet(workbook, worksheet, 'PDF Data');
						const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
						
						binaryData = {
							data: excelBuffer.toString('base64'),
							mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							fileName: 'converted.xlsx',
						};
						result = { message: 'PDF converted to Excel successfully' };
						break;
					}
				}

				const executionData: INodeExecutionData = {
					json: result,
				};

				if (binaryData) {
					executionData.binary = {
						data: binaryData,
					};
				}

				returnData.push(executionData);

			} catch (error) {
				const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
				throw new Error(`PDF conversion failed: ${errorMessage}`);
			}
		}

		return [returnData];
	}

	// Enhanced coordinate-based extraction with timeout and multi-page support
	private static async extractTableWithCoordinates(pdfBuffer: Buffer): Promise<string[][]> {
		const options: ExtractionOptions = {
			timeout: 30000, // 30 seconds timeout
			memoryLimit: 1024 * 1024 * 1024, // 1GB - increased for complex financial documents
			enablePageAware: true,
			enableChineseTextGrouping: true,
			minTextDensity: 0.1,
			detectImagePdf: true,
			useAdvancedTableDetection: true,
			enablePythonFallback: false
		};

		return PdfToCsv.extractWithSmartMethod(pdfBuffer, options);
	}

	// Smart extraction method selection for optimal table structure preservation
	private static async extractWithSmartMethod(pdfBuffer: Buffer, options: ExtractionOptions): Promise<string[][]> {
		console.log('🧠 Smart extraction method selection starting...');
		
		let bestResult: string[][] = [];
		let bestScore = 0;
		let bestMethod = '';

		// Method 1: Advanced Structure Detection (NEW - preserves table structure better)
		if (options.useAdvancedTableDetection) {
			try {
				console.log('🔍 Trying advanced structure detection...');
				const structureResult = await PdfToCsv.extractWithAdvancedStructure(pdfBuffer, options);
				const structureScore = PdfToCsv.calculateExtractionScore(structureResult);
				
				if (structureScore > bestScore) {
					bestResult = structureResult;
					bestScore = structureScore;
					bestMethod = 'Advanced Structure Detection';
				}
				
				console.log(`   Structure method: ${structureResult.length} rows, score: ${structureScore.toFixed(2)}`);
			} catch (error) {
				const errorMsg = error instanceof Error ? error.message : 'Unknown error';
				console.log(`   ⚠️ Advanced structure detection failed: ${errorMsg}`);
			}
		}

		// Method 2: Enhanced Coordinate-based (EXISTING - improved version)
		try {
			console.log('🎯 Trying enhanced coordinate extraction...');
			const coordResult = await PdfToCsv.extractWithEnhancedCoordinates(pdfBuffer, options);
			const coordScore = PdfToCsv.calculateExtractionScore(coordResult);
			
			if (coordScore > bestScore) {
				bestResult = coordResult;
				bestScore = coordScore;
				bestMethod = 'Enhanced Coordinates';
			}
			
			console.log(`   Coordinate method: ${coordResult.length} rows, score: ${coordScore.toFixed(2)}`);
		} catch (error) {
			const errorMsg = error instanceof Error ? error.message : 'Unknown error';
			console.log(`   ⚠️ Coordinate extraction failed: ${errorMsg}`);
		}

		// Method 3: Python fallback (if enabled and other methods fail)
		if (options.enablePythonFallback && bestScore < 0.5) {
			try {
				console.log('🐍 Trying Python fallback extraction...');
				const pythonResult = await PdfToCsv.extractWithPythonFallback(pdfBuffer);
				const pythonScore = PdfToCsv.calculateExtractionScore(pythonResult);
				
				if (pythonScore > bestScore) {
					bestResult = pythonResult;
					bestScore = pythonScore;
					bestMethod = 'Python Fallback';
				}
				
				console.log(`   Python method: ${pythonResult.length} rows, score: ${pythonScore.toFixed(2)}`);
			} catch (error) {
				const errorMsg = error instanceof Error ? error.message : 'Unknown error';
			console.log(`   ⚠️ Python fallback failed: ${errorMsg}`);
			}
		}

		if (bestResult.length === 0) {
			throw new Error('All extraction methods failed to produce results');
		}

		console.log(`✅ Best method: ${bestMethod} (score: ${bestScore.toFixed(2)}, ${bestResult.length} rows)`);
		return bestResult;
	}

	// NEW: Advanced structure detection method for better table preservation
	private static async extractWithAdvancedStructure(pdfBuffer: Buffer, options: ExtractionOptions): Promise<string[][]> {
		console.log('🔍 Advanced structure detection starting...');
		
		// Step 1: Use pdf-parse to get structured text with metadata
		const data = await pdfParse(pdfBuffer, {
			normalizeWhitespace: false,
			disableCombineTextItems: true
		});
		
		if (!data.text || data.text.trim().length === 0) {
			throw new Error('No text found in PDF - may be image-based');
		}

		// Step 2: Advanced table structure detection using text patterns and spacing
		return PdfToCsv.detectTableStructureFromText(data.text, options);
	}

	// Advanced table structure detection from raw text
	private static detectTableStructureFromText(rawText: string, options: ExtractionOptions): string[][] {
		console.log('🏗️ Detecting table structures from text patterns...');
		
		const lines = rawText.split('\n')
			.map(line => line.trim())
			.filter(line => line.length > 0);

		if (lines.length === 0) return [];

		// Enhanced pattern detection for tables
		const tablePatterns = PdfToCsv.identifyTablePatterns(lines, options);
		
		// Convert detected patterns to structured table
		return PdfToCsv.convertPatternsToTable(tablePatterns, options);
	}

	// Identify table patterns using advanced heuristics  
	private static identifyTablePatterns(lines: string[], options: ExtractionOptions): any[] {
		const patterns = [];
		
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i];
			
			// Enhanced pattern detection
			const pattern = {
				originalText: line,
				lineNumber: i,
				columns: PdfToCsv.detectColumnsInLine(line, options),
				isTableRow: PdfToCsv.isLikelyTableRow(line, options),
				confidence: 0
			};
			
			// Calculate pattern confidence
			pattern.confidence = PdfToCsv.calculatePatternConfidence(pattern, lines, i);
			
			if (pattern.isTableRow && pattern.confidence > 0.3) {
				patterns.push(pattern);
			}
		}
		
		console.log(`   Identified ${patterns.length} potential table rows from ${lines.length} lines`);
		return patterns;
	}

	// Enhanced column detection in a single line
	private static detectColumnsInLine(line: string, options: ExtractionOptions): string[] {
		// Strategy 1: Multi-space separation (most common in structured tables)
		let columns = line.split(/\s{2,}/).filter(col => col.trim().length > 0);
		
		// Strategy 2: Tab separation
		if (columns.length <= 1) {
			const tabColumns = line.split('\t').filter(col => col.trim().length > 0);
			if (tabColumns.length > columns.length) {
				columns = tabColumns;
			}
		}
		
		// Strategy 3: Smart splitting for mixed content (Chinese + English + Numbers)
		if (columns.length <= 1 && options.enableChineseTextGrouping) {
			columns = PdfToCsv.smartSplitMixedContent(line);
		}
		
		// Strategy 4: Pattern-based splitting for ERP documents
		if (columns.length <= 1) {
			columns = PdfToCsv.erpPatternSplit(line);
		}
		
		return columns.map(col => col.trim()).filter(col => col.length > 0);
	}

	// ERP-specific pattern splitting for structured data
	private static erpPatternSplit(line: string): string[] {
		// Common ERP patterns: dates, IDs, amounts, codes
		const erpPatterns = [
			/\b\d{8}\b/g,           // Date patterns (20240101)
			/\b[A-Z]{2}\d+\b/g,     // ID patterns (MS12345)
			/\b\d+,\d+\b/g,         // Amount patterns (1,234)
			/\b\d+\.\d+\b/g,        // Decimal patterns (123.45)
			/\b[A-Z]{2,}-\w+\b/g,   // Code patterns (HOS-100)
			/[\u4e00-\u9fff]+/g     // Chinese text blocks
		];
		
		const matches: Array<{text: string, start: number, end: number}> = [];
		let lastIndex = 0;
		
		// Extract all pattern matches with their positions
		erpPatterns.forEach(pattern => {
			let match;
			const regex = new RegExp(pattern.source, pattern.flags);
			while ((match = regex.exec(line)) !== null) {
				matches.push({
					text: match[0],
					start: match.index,
					end: match.index + match[0].length
				});
			}
		});
		
		// Sort by position and extract non-overlapping segments
		matches.sort((a, b) => a.start - b.start);
		const segments: string[] = [];
		
		matches.forEach(match => {
			if (match.start >= lastIndex) {
				segments.push(match.text);
				lastIndex = match.end;
			}
		});
		
		return segments.length > 1 ? segments : [line];
	}

	// Check if line is likely a table row
	private static isLikelyTableRow(line: string, options: ExtractionOptions): boolean {
		// Must contain some structured content
		if (line.length < 5) return false;
		
		// Check for table indicators
		const hasNumbers = /\d/.test(line);
		const hasMultipleWords = line.split(/\s+/).length >= 2;
		const hasCommas = /,/.test(line);
		const hasChinese = options.enableChineseTextGrouping && /[\u4e00-\u9fff]/.test(line);
		const hasStructure = /\s{2,}|\t/.test(line);
		
		// Scoring system
		let score = 0;
		if (hasNumbers) score += 2;
		if (hasMultipleWords) score += 1;
		if (hasCommas) score += 1;
		if (hasChinese) score += 1;
		if (hasStructure) score += 2;
		
		return score >= 3;
	}

	// Calculate confidence score for table pattern
	private static calculatePatternConfidence(pattern: any, allLines: string[], currentIndex: number): number {
		let confidence = 0;
		
		// Base confidence from column count
		if (pattern.columns.length >= 3) confidence += 0.4;
		else if (pattern.columns.length >= 2) confidence += 0.2;
		
		// Consistency with surrounding lines
		const surroundingLines = allLines.slice(Math.max(0, currentIndex - 2), currentIndex + 3);
		const avgColumns = surroundingLines.reduce((sum, line) => {
			const cols = PdfToCsv.detectColumnsInLine(line, { enableChineseTextGrouping: true } as ExtractionOptions);
			return sum + cols.length;
		}, 0) / surroundingLines.length;
		
		if (Math.abs(pattern.columns.length - avgColumns) <= 1) {
			confidence += 0.3;
		}
		
		// Content type consistency
		const hasNumbers = pattern.columns.some((col: string) => /\d/.test(col));
		const hasChinese = pattern.columns.some((col: string) => /[\u4e00-\u9fff]/.test(col));
		
		if (hasNumbers) confidence += 0.2;
		if (hasChinese) confidence += 0.1;
		
		return Math.min(confidence, 1.0);
	}

	// Convert detected patterns to structured table
	private static convertPatternsToTable(patterns: any[], options: ExtractionOptions): string[][] {
		if (patterns.length === 0) return [];
		
		// Find the most common column count
		const columnCounts = patterns.map(p => p.columns.length);
		const avgColumns = Math.round(columnCounts.reduce((a, b) => a + b, 0) / columnCounts.length);
		
		console.log(`   Converting ${patterns.length} patterns to table with ${avgColumns} columns`);
		
		// Create headers
		const headers = Array.from({ length: avgColumns }, (_, i) => `Column${i + 1}`);
		const result = [headers];
		
		// Convert patterns to rows
		patterns.forEach(pattern => {
			const row = new Array(avgColumns).fill('');
			
			// Fill row with pattern columns
			for (let i = 0; i < Math.min(pattern.columns.length, avgColumns); i++) {
				row[i] = pattern.columns[i];
			}
			
			// Only add rows with reasonable data
			const nonEmptyCount = row.filter(cell => cell && cell.trim() !== '').length;
			if (nonEmptyCount >= Math.max(1, Math.floor(avgColumns * 0.2))) {
				result.push(row);
			}
		});
		
		console.log(`✅ Advanced structure detection: ${result.length} rows extracted`);
		return result;
	}

	// Calculate extraction quality score for method comparison
	private static calculateExtractionScore(result: string[][]): number {
		if (!result || result.length <= 1) return 0;
		
		const dataRows = result.slice(1);
		let score = 0;
		
		// Row count factor (more rows generally better)
		score += Math.min(dataRows.length / 100, 0.4);
		
		// Column consistency factor
		const avgColumns = result[0]?.length || 0;
		if (avgColumns >= 3) score += 0.3;
		else if (avgColumns >= 2) score += 0.2;
		
		// Data density factor
		let totalCells = 0;
		let filledCells = 0;
		
		dataRows.forEach(row => {
			row.forEach(cell => {
				totalCells++;
				if (cell && cell.toString().trim() !== '') {
					filledCells++;
				}
			});
		});
		
		const density = totalCells > 0 ? filledCells / totalCells : 0;
		score += density * 0.3;
		
		return Math.min(score, 1.0);
	}

	// Python fallback method (calls Python script if available)
	private static async extractWithPythonFallback(pdfBuffer: Buffer): Promise<string[][]> {
		console.log('🐍 Attempting Python fallback extraction...');
		
		// Write PDF to temporary file
		const tempPath = path.join(process.cwd(), 'temp_pdf_extract.pdf');
		fs.writeFileSync(tempPath, pdfBuffer);
		
		try {
			return new Promise((resolve, reject) => {
				const timeout = setTimeout(() => {
					reject(new Error('Python script timeout after 60 seconds'));
				}, 60000);
				
				const python = spawn('python3', ['-c', `
import sys
try:
    import pdfplumber
    import json
    
    def extract_tables(pdf_path):
        tables = []
        with pdfplumber.open(pdf_path) as pdf:
            for page in pdf.pages:
                page_tables = page.extract_tables()
                if page_tables:
                    for table in page_tables:
                        if table and len(table) > 0:
                            tables.extend(table)
        return tables
    
    if __name__ == "__main__":
        try:
            tables = extract_tables("${tempPath}")
            if tables and len(tables) > 0:
                print(json.dumps(tables))
            else:
                print("[]")
        except Exception as e:
            print(f"[]")
            
except ImportError:
    print("[]")
`]);
				
				let data = '';
				let error = '';
				
				python.stdout.on('data', (chunk: Buffer) => {
					data += chunk.toString();
				});
				
				python.stderr.on('data', (chunk: Buffer) => {
					error += chunk.toString();
				});
				
				python.on('close', (code: number | null) => {
					clearTimeout(timeout);
					
					// Clean up temp file
					try {
						fs.unlinkSync(tempPath);
					} catch (e) {
						// Ignore cleanup errors
					}
					
					if (code === 0 && data.trim()) {
						try {
							const parsed = JSON.parse(data.trim());
							if (Array.isArray(parsed) && parsed.length > 0) {
								console.log(`✅ Python extraction: ${parsed.length} rows`);
								resolve(parsed);
							} else {
								reject(new Error('Python script returned no data'));
							}
						} catch (parseError) {
							const errorMsg = parseError instanceof Error ? parseError.message : 'Unknown parse error';
							reject(new Error(`Failed to parse Python output: ${errorMsg}`));
						}
					} else {
						reject(new Error(`Python script failed (code ${code}): ${error || 'No output'}`));
					}
				});
			});
		} catch (error) {
			// Clean up temp file on error
			try {
				fs.unlinkSync(tempPath);
			} catch (e) {
				// Ignore cleanup errors
			}
			throw error;
		}
	}

	// Enhanced extraction with comprehensive error handling and multi-page support
	private static async extractWithEnhancedCoordinates(
		pdfBuffer: Buffer, 
		options: ExtractionOptions
	): Promise<string[][]> {
		return new Promise((resolve, reject) => {
			const pageItems: PageTextItem[] = [];
			let currentPage = 0;
			let totalPages = 0;
			let textItemCount = 0;
			const startTime = Date.now();
			
			// Timeout handler
			const timeoutId = setTimeout(() => {
				console.log(`⚠️  PDF extraction timeout after ${options.timeout}ms`);
				console.log(`   Processed ${textItemCount} items across ${currentPage} pages`);
				
				if (textItemCount === 0) {
					reject(new Error('PDF extraction timeout - likely image-based PDF requiring OCR'));
				} else {
					// Partial processing with available data
					console.log('Proceeding with partial extraction...');
					try {
						const result = PdfToCsv.processEnhancedCoordinateData(pageItems, options);
						resolve(result);
					} catch (processErr) {
						reject(processErr);
					}
				}
			}, options.timeout);

			new pdfreader.PdfReader().parseBuffer(pdfBuffer, (err: any, item: any) => {
				if (err) {
					clearTimeout(timeoutId);
					reject(new Error(`PDF parsing error: ${err.message}`));
					return;
				}
				
				if (!item) {
					// End of file - process collected data
					clearTimeout(timeoutId);
					const processingTime = Date.now() - startTime;
					
					console.log(`✅ PDF parsing complete: ${textItemCount} items, ${totalPages} pages, ${processingTime}ms`);
					
					if (textItemCount === 0) {
						reject(new Error('No text found - PDF may be image-based and require OCR'));
						return;
					}
					
					try {
						const result = PdfToCsv.processEnhancedCoordinateData(pageItems, options);
						resolve(result);
					} catch (processErr) {
						reject(processErr);
					}
					return;
				}
				
				if (item.page) {
					currentPage = item.page;
					totalPages = Math.max(totalPages, currentPage);
				}
				
				if (item.text && item.text.trim()) {
					textItemCount++;
					
					// Enhanced text item with page awareness
					pageItems.push({
						x: Math.round(item.x * 10) / 10,
						y: Math.round(item.y * 10) / 10,
						text: item.text.trim(),
						page: currentPage || 1,
						fontSize: item.height || undefined,
						width: item.width || undefined,
						height: item.height || undefined
					});
					
					// Memory check - reduced frequency for better performance
					if (textItemCount % 5000 === 0) {
						const memUsage = process.memoryUsage();
						if (memUsage.heapUsed > options.memoryLimit) {
							clearTimeout(timeoutId);
							reject(new Error(`Memory limit exceeded: ${Math.round(memUsage.heapUsed / 1024 / 1024)}MB`));
							return;
						}
					}
					
					// Progress logging for complex documents
					if (textItemCount % 5000 === 0) {
						console.log(`   Processing... ${textItemCount} items, page ${currentPage}`);
					}
				}
			});
		});
	}

	// Process coordinate-based data into a structured table
	private static processCoordinateBasedData(items: Array<{ x: number; y: number; text: string }>): string[][] {
		const result: string[][] = [];
		
		// Generic filtering - only remove truly empty items and very common noise
		const filteredItems = items.filter(item => {
			const text = item.text.trim();
			// Only filter out genuinely empty items and single characters that are likely noise
			return text.length > 0 && 
				text.length > 1 && // Remove single character noise
				!/^[^\w\d]+$/.test(text); // Remove items that are only punctuation/symbols
		});
		
		if (filteredItems.length === 0) return result;
		
		// Improved row grouping using clustering
		const rowGroups: { [key: number]: Array<{ x: number; text: string }> } = {};
		
		// First pass: collect all Y coordinates and analyze distribution
		const allYCoords = filteredItems.map(item => item.y);
		const yFrequency: { [key: number]: number } = {};
		
		for (const y of allYCoords) {
			const roundedY = Math.round(y * 2) / 2; // Round to nearest 0.5 for clustering (less aggressive)
			yFrequency[roundedY] = (yFrequency[roundedY] || 0) + 1;
		}
		
		// Find typical row spacing
		const sortedYs = Object.keys(yFrequency).map(Number).sort((a, b) => b - a);
		const yGaps: number[] = [];
		for (let i = 1; i < sortedYs.length; i++) {
			yGaps.push(sortedYs[i-1] - sortedYs[i]);
		}
		
		const medianRowSpacing = yGaps.length > 0 ? 
			yGaps.sort((a, b) => a - b)[Math.floor(yGaps.length / 2)] : 1;
		const yTolerance = Math.max(0.5, medianRowSpacing * 0.4); // Adaptive tolerance
		
		// Group items by Y coordinate with adaptive tolerance
		for (const item of filteredItems) {
			let foundGroup = false;
			
			for (const existingY of Object.keys(rowGroups).map(Number)) {
				if (Math.abs(item.y - existingY) <= yTolerance) {
					rowGroups[existingY].push({ x: item.x, text: item.text });
					foundGroup = true;
					break;
				}
			}
			
			if (!foundGroup) {
				rowGroups[item.y] = [{ x: item.x, text: item.text }];
			}
		}
		
		// Determine column positions by analyzing X coordinates across all rows
		const allXCoords = filteredItems.map(item => item.x).sort((a, b) => a - b);
		const columnPositions = PdfToCsv.detectColumnPositions(allXCoords);
		
		// Generate headers based on detected columns
		const headers = columnPositions.map((_, index) => `Column${index + 1}`);
		result.push(headers);
		
		// Process each row group
		const sortedYCoords = Object.keys(rowGroups).map(Number).sort((a, b) => b - a);
		let processedRowCount = 0;
		
		for (const y of sortedYCoords) {
			const rowItems = rowGroups[y].sort((a, b) => a.x - b.x);
			
			// Skip single-item rows that might be headers or noise
			if (rowItems.length < 2) continue;
			
			const row = new Array(columnPositions.length).fill('');
			
			// Assign items to columns based on X coordinate proximity
			for (const item of rowItems) {
				const columnIndex = PdfToCsv.findBestColumnIndex(item.x, columnPositions);
				if (columnIndex !== -1 && columnIndex < columnPositions.length) {
					// Smart column assignment: avoid concatenation, prioritize meaningful content
					if (!row[columnIndex]) {
						row[columnIndex] = item.text;
					} else {
						// If column already has content, prioritize longer or numeric content
						const existing = row[columnIndex];
						const newText = item.text;
						
						if (newText.length > existing.length || 
							(newText.match(/\d/) && !existing.match(/\d/))) {
							row[columnIndex] = newText;
						}
					}
				}
			}
			
			// Only add rows with meaningful data - adaptive based on detected columns
			const nonEmptyCount = row.filter(cell => cell.trim() !== '').length;
			const minColumns = Math.max(1, Math.floor(columnPositions.length * 0.15)); // At least 15% filled
			
			if (nonEmptyCount >= minColumns) {
				result.push(row);
				processedRowCount++;
			}
		}
		
		return result;
	}

	// Enhanced coordinate-based data processing with page awareness and Chinese text grouping
	private static processEnhancedCoordinateData(items: PageTextItem[], options: ExtractionOptions): string[][] {
		console.log(`🔍 Processing ${items.length} text items with enhanced algorithms...`);
		
		if (items.length === 0) return [];

		// Group items by page for better processing
		const pageGroups: { [page: number]: PageTextItem[] } = {};
		items.forEach(item => {
			if (!pageGroups[item.page]) {
				pageGroups[item.page] = [];
			}
			pageGroups[item.page].push(item);
		});

		console.log(`📄 Processing ${Object.keys(pageGroups).length} pages...`);

		// Process each page and combine results
		const allResults: string[][] = [];
		let isFirstPage = true;

		for (const pageNum of Object.keys(pageGroups).map(Number).sort((a, b) => a - b)) {
			const pageItems = pageGroups[pageNum];
			console.log(`   Page ${pageNum}: ${pageItems.length} items`);

			// Enhanced filtering for complex documents
			const filteredItems = PdfToCsv.enhancedTextFiltering(pageItems, options);
			
			if (filteredItems.length === 0) {
				console.log(`   Page ${pageNum}: No valid text after filtering`);
				continue;
			}

			// Process page with enhanced algorithms
			const pageResult = PdfToCsv.processPageWithEnhancedGrouping(filteredItems, options, pageNum);
			
			if (pageResult.length > 0) {
				// For first page, include headers. For subsequent pages, skip headers if they match
				if (isFirstPage) {
					allResults.push(...pageResult);
					isFirstPage = false;
				} else {
					// Skip header row if it looks similar to first page header
					const dataRows = pageResult.length > 1 ? pageResult.slice(1) : pageResult;
					if (dataRows.length > 0) {
						allResults.push(...dataRows);
					}
				}
			}
		}

		console.log(`✅ Enhanced processing complete: ${allResults.length} total rows`);
		return allResults;
	}

	// Enhanced text filtering for complex ERP documents
	private static enhancedTextFiltering(items: PageTextItem[], options: ExtractionOptions): PageTextItem[] {
		return items.filter(item => {
			const text = item.text.trim();
			
			// Keep meaningful text
			if (text.length === 0) return false;
			
			// Enhanced Chinese text handling
			if (options.enableChineseTextGrouping) {
				// Keep Chinese characters (even single characters)
				if (/[\u4e00-\u9fff]/.test(text)) {
					return true;
				}
				
				// Keep numbers and meaningful short text
				if (/\d/.test(text) || text.length >= 2) {
					return true;
				}
				
				// Filter out common noise but be more permissive
				return !/^[^\w\d\u4e00-\u9fff]+$/.test(text);
			} else {
				// Standard filtering for non-Chinese documents
				return text.length > 1 && !/^[^\w\d]+$/.test(text);
			}
		});
	}

	// Process a single page with enhanced grouping algorithms
	private static processPageWithEnhancedGrouping(
		items: PageTextItem[], 
		options: ExtractionOptions, 
		pageNum: number
	): string[][] {
		const result: string[][] = [];
		
		// Enhanced row grouping with better tolerance
		const rowGroups = PdfToCsv.enhancedRowGrouping(items, options);
		
		// Enhanced column detection
		const allXCoords = items.map(item => item.x).sort((a, b) => a - b);
		const columnPositions = PdfToCsv.detectColumnPositions(allXCoords);
		
		console.log(`   Page ${pageNum}: ${Object.keys(rowGroups).length} row groups, ${columnPositions.length} columns`);
		
		// Process row groups with enhanced text combination
		const sortedYCoords = Object.keys(rowGroups).map(Number).sort((a, b) => b - a);
		
		// Generate headers with financial document pattern recognition
		if (result.length === 0) {
			const headers = this.detectFinancialDocumentHeaders(rowGroups, columnPositions, sortedYCoords);
			result.push(headers);
		}
		
		for (const y of sortedYCoords) {
			const rowItems = rowGroups[y].sort((a, b) => a.x - b.x);
			
			// More lenient row requirements for complex documents
			if (rowItems.length === 0) continue;
			
			const row = new Array(columnPositions.length).fill('');
			
			// Enhanced column assignment with intelligent text splitting
			for (const item of rowItems) {
				// Check if this text item might contain multiple values that should be split
				const splitItems = this.intelligentTextSplitting(item, columnPositions);
				
				for (const splitItem of splitItems) {
					const columnIndex = PdfToCsv.findBestColumnIndex(splitItem.x, columnPositions);
					if (columnIndex !== -1 && columnIndex < columnPositions.length) {
						
						if (!row[columnIndex]) {
							row[columnIndex] = splitItem.text;
						} else {
							// Smart text combination for fragmented text
							row[columnIndex] = PdfToCsv.combineFragmentedText(
								row[columnIndex], 
								splitItem.text, 
								options.enableChineseTextGrouping
							);
						}
					}
				}
			}
			
			// More inclusive row acceptance
			const nonEmptyCount = row.filter(cell => cell && cell.toString().trim() !== '').length;
			const minColumns = Math.max(1, Math.floor(columnPositions.length * 0.1)); // Reduced threshold
			
			if (nonEmptyCount >= minColumns) {
				result.push(row);
			}
		}
		
		// Validate and improve table structure before returning
		const validatedResult = this.validateAndImproveTableStructure(result);
		
		return validatedResult;
	}

	// Enhanced row grouping with better Y-coordinate clustering
	private static enhancedRowGrouping(items: PageTextItem[], options: ExtractionOptions): { [key: number]: PageTextItem[] } {
		console.log(`   🔍 Enhanced spatial clustering for ${items.length} items...`);
		
		// Use density-based spatial clustering for financial documents
		return this.densityBasedRowClustering(items, options);
	}
	
	// Density-based spatial clustering for better table structure recognition
	private static densityBasedRowClustering(items: PageTextItem[], options: ExtractionOptions): { [key: number]: PageTextItem[] } {
		if (items.length === 0) return {};
		
		// Step 1: Sort items by Y coordinate for efficient processing
		const sortedItems = [...items].sort((a, b) => b.y - a.y); // Top to bottom
		const clusters: Array<{centroid: number, items: PageTextItem[]}> = [];
		
		// Step 2: Analyze Y-coordinate distribution for adaptive clustering
		const yCoords = items.map(item => item.y);
		const yStats = this.calculateYCoordinateStats(yCoords);
		
		console.log(`     Y-stats: range=${yStats.range.toFixed(1)}, median_gap=${yStats.medianGap.toFixed(2)}, std_dev=${yStats.stdDev.toFixed(2)}`);
		
		// Step 3: Adaptive clustering parameters based on document characteristics
		const clusteringParams = this.getFinancialDocumentClusteringParams(yStats, options);
		
		// Step 4: Density-based clustering
		for (const item of sortedItems) {
			let bestCluster: {centroid: number, items: PageTextItem[]} | null = null;
			let minDistance = Infinity;
			
			// Find the closest cluster within tolerance
			for (const cluster of clusters) {
				const distance = Math.abs(item.y - cluster.centroid);
				if (distance <= clusteringParams.tolerance && distance < minDistance) {
					bestCluster = cluster;
					minDistance = distance;
				}
			}
			
			if (bestCluster) {
				// Add to existing cluster and update centroid
				bestCluster.items.push(item);
				bestCluster.centroid = this.updateClusterCentroid(bestCluster.items);
			} else {
				// Create new cluster
				clusters.push({
					centroid: item.y,
					items: [item]
				});
			}
		}
		
		console.log(`     Created ${clusters.length} row clusters with ${clusteringParams.tolerance.toFixed(2)} tolerance`);
		
		// Step 5: Convert clusters to the expected format
		const rowGroups: { [key: number]: PageTextItem[] } = {};
		clusters.forEach(cluster => {
			rowGroups[cluster.centroid] = cluster.items;
		});
		
		// Step 6: Post-process clusters for financial document characteristics
		return this.postProcessFinancialClusters(rowGroups, clusteringParams);
	}
	
	// Calculate Y-coordinate statistics for adaptive clustering
	private static calculateYCoordinateStats(yCoords: number[]): {range: number, medianGap: number, stdDev: number} {
		if (yCoords.length <= 1) {
			return { range: 0, medianGap: 1, stdDev: 0 };
		}
		
		const sorted = [...yCoords].sort((a, b) => a - b);
		const range = sorted[sorted.length - 1] - sorted[0];
		
		// Calculate gaps between consecutive unique Y coordinates
		const uniqueYs = [...new Set(sorted)];
		const gaps: number[] = [];
		for (let i = 1; i < uniqueYs.length; i++) {
			gaps.push(uniqueYs[i] - uniqueYs[i-1]);
		}
		
		const medianGap = gaps.length > 0 ? 
			gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 1;
			
		// Calculate standard deviation
		const mean = yCoords.reduce((sum, y) => sum + y, 0) / yCoords.length;
		const variance = yCoords.reduce((sum, y) => sum + Math.pow(y - mean, 2), 0) / yCoords.length;
		const stdDev = Math.sqrt(variance);
		
		return { range, medianGap, stdDev };
	}
	
	// Get clustering parameters optimized for financial documents
	private static getFinancialDocumentClusteringParams(yStats: {range: number, medianGap: number, stdDev: number}, options: ExtractionOptions): {tolerance: number, minItems: number} {
		// Financial documents often have consistent row spacing
		// Base tolerance on median gap but be more precise for structured tables
		let tolerance = Math.max(0.5, yStats.medianGap * 0.4);
		
		// Adjust based on document density
		if (yStats.range > 500) {
			// Large document - be more generous with clustering
			tolerance = Math.max(tolerance, yStats.medianGap * 0.6);
		} else if (yStats.range < 100) {
			// Compact document - be more precise
			tolerance = Math.min(tolerance, yStats.medianGap * 0.3);
		}
		
		// Chinese text may need tighter clustering
		if (options.enableChineseTextGrouping) {
			tolerance = tolerance * 0.8;
		}
		
		const minItems = 1; // Allow single-item clusters (important for headers/footers)
		
		return { tolerance, minItems };
	}
	
	// Update cluster centroid using weighted average
	private static updateClusterCentroid(items: PageTextItem[]): number {
		// Use weighted average based on text significance
		let weightedSum = 0;
		let totalWeight = 0;
		
		for (const item of items) {
			// Weight by text length and numeric content (financial data is important)
			const textWeight = Math.max(1, item.text.length);
			const numericBonus = /\d/.test(item.text) ? 2 : 1;
			const weight = textWeight * numericBonus;
			
			weightedSum += item.y * weight;
			totalWeight += weight;
		}
		
		return totalWeight > 0 ? weightedSum / totalWeight : items[0].y;
	}
	
	// Post-process clusters to improve financial document structure
	private static postProcessFinancialClusters(
		rawClusters: { [key: number]: PageTextItem[] }, 
		params: {tolerance: number, minItems: number}
	): { [key: number]: PageTextItem[] } {
		
		const processedClusters: { [key: number]: PageTextItem[] } = {};
		
		// Sort clusters by Y coordinate (top to bottom)
		const sortedCentroids = Object.keys(rawClusters)
			.map(Number)
			.sort((a, b) => b - a);
		
		for (const centroid of sortedCentroids) {
			const cluster = rawClusters[centroid];
			
			// Filter out noise and very sparse clusters
			if (cluster.length >= params.minItems) {
				// Sort items within cluster by X coordinate for proper column order
				const sortedCluster = cluster.sort((a, b) => a.x - b.x);
				
				// Merge with nearby clusters if they're very close (sometimes splitting happens incorrectly)
				let merged = false;
				for (const existingCentroid of Object.keys(processedClusters).map(Number)) {
					if (Math.abs(centroid - existingCentroid) <= params.tolerance * 0.5) {
						// Merge clusters
						processedClusters[existingCentroid].push(...sortedCluster);
						processedClusters[existingCentroid].sort((a, b) => a.x - b.x);
						merged = true;
						break;
					}
				}
				
				if (!merged) {
					processedClusters[centroid] = sortedCluster;
				}
			}
		}
		
		return processedClusters;
	}
	
	// Detect headers for financial documents using pattern recognition
	private static detectFinancialDocumentHeaders(
		rowGroups: { [key: number]: PageTextItem[] }, 
		columnPositions: number[], 
		sortedYCoords: number[]
	): string[] {
		console.log(`     🔍 Detecting financial document headers...`);
		
		// Step 1: Find potential header rows (usually at the top)
		const headerCandidates = this.findHeaderCandidateRows(rowGroups, sortedYCoords);
		
		// Step 2: Extract and analyze header text from candidates
		const detectedHeaders = this.extractHeadersFromCandidates(headerCandidates, columnPositions);
		
		// Step 3: Apply financial document header patterns
		const refinedHeaders = this.applyFinancialHeaderPatterns(detectedHeaders, columnPositions.length);
		
		console.log(`     Found headers: [${refinedHeaders.join(', ')}]`);
		return refinedHeaders;
	}
	
	// Find rows that are likely to contain headers with intelligent scoring
	private static findHeaderCandidateRows(
		rowGroups: { [key: number]: PageTextItem[] }, 
		sortedYCoords: number[]
	): PageTextItem[][] {
		const candidates: Array<{row: PageTextItem[], score: number, y: number}> = [];
		
		// Analyze more rows but prioritize by header likelihood
		const topRows = sortedYCoords.slice(0, Math.min(10, sortedYCoords.length));
		
		for (const y of topRows) {
			const rowItems = rowGroups[y];
			if (rowItems && rowItems.length > 1) {
				const sortedRowItems = rowItems.sort((a, b) => a.x - b.x);
				const rowText = rowItems.map(item => item.text.trim()).join(' ');
				
				// Calculate comprehensive header row score
				let headerScore = 0;
				
				// Basic header row check
				if (this.isLikelyHeaderRow(rowText)) headerScore += 20;
				
				// Position-based scoring (earlier rows more likely to be headers)
				const positionIndex = topRows.indexOf(y);
				headerScore += Math.max(0, 10 - positionIndex * 2);
				
				// Content analysis scoring
				const textItems = rowItems.map(item => item.text.trim()).filter(text => text.length > 0);
				const avgHeaderScore = textItems.reduce((sum, text) => 
					sum + this.calculateHeaderScore(text), 0) / textItems.length;
				headerScore += avgHeaderScore / 3; // Scale down individual scores
				
				// Row structure scoring
				if (textItems.length >= 3 && textItems.length <= 12) headerScore += 5; // Good column count
				if (textItems.every(text => text.length <= 30)) headerScore += 3; // Reasonable length
				if (textItems.some(text => /^[A-Z\s_-]+$/.test(text))) headerScore += 5; // Contains caps
				
				// Penalize rows with too many pure numbers
				const numberCount = textItems.filter(text => /^\d+$/.test(text) || /^\d{1,3}(,\d{3})+$/.test(text)).length;
				if (numberCount > textItems.length * 0.5) headerScore -= 15;
				
				if (headerScore >= 15) { // Minimum threshold for header consideration
					candidates.push({
						row: sortedRowItems,
						score: headerScore,
						y: y
					});
				}
			}
		}
		
		// Sort by score and return top candidates
		return candidates
			.sort((a, b) => b.score - a.score)
			.slice(0, 3) // Take top 3 candidates
			.map(candidate => candidate.row);
	}
	
	// Check if a row is likely to contain headers
	private static isLikelyHeaderRow(rowText: string): boolean {
		const headerPatterns = [
			// English financial terms
			/\b(cost|item|unit|price|target|actual|variance|amount|total|quantity|rate)\b/i,
			/\b(column|description|name|type|category|account|budget)\b/i,
			// Common table headers
			/\b(un-usage|un-price|un-cost)\b/i,
			// Chinese financial terms (common in the PDF)
			/[成本|項目|單價|目標|實際|差異|金額|總計|數量|費率]/,
			// Generic column indicators
			/column\d+/i,
			// All caps text (often used in headers)
			/^[A-Z\s\-_.]+$/
		];
		
		return headerPatterns.some(pattern => pattern.test(rowText));
	}
	
	// Extract headers from candidate rows
	private static extractHeadersFromCandidates(
		candidates: PageTextItem[][], 
		columnPositions: number[]
	): string[] {
		if (candidates.length === 0) {
			return columnPositions.map((_, index) => `Column${index + 1}`);
		}
		
		// Use the first candidate that has good column coverage
		for (const candidateRow of candidates) {
			const extractedHeaders = this.mapItemsToColumns(candidateRow, columnPositions);
			
			// Check if this candidate provides good header coverage
			const nonEmptyHeaders = extractedHeaders.filter(h => h.trim() !== '').length;
			const coverage = nonEmptyHeaders / columnPositions.length;
			
			if (coverage >= 0.5) { // At least 50% column coverage
				return extractedHeaders;
			}
		}
		
		// Fallback: use best available candidate or generate generic headers
		if (candidates.length > 0) {
			return this.mapItemsToColumns(candidates[0], columnPositions);
		}
		
		return columnPositions.map((_, index) => `Column${index + 1}`);
	}
	
	// Map text items to column positions for header extraction with intelligent validation
	private static mapItemsToColumns(items: PageTextItem[], columnPositions: number[]): string[] {
		const headers = new Array(columnPositions.length).fill('');
		
		// Sort items to prioritize likely header candidates
		const sortedItems = items.sort((a, b) => {
			// Prioritize items that look like headers over data values
			const aHeaderScore = this.calculateHeaderScore(a.text);
			const bHeaderScore = this.calculateHeaderScore(b.text);
			return bHeaderScore - aHeaderScore;
		});
		
		for (const item of sortedItems) {
			const columnIndex = this.findBestColumnIndex(item.x, columnPositions);
			if (columnIndex !== -1 && columnIndex < columnPositions.length) {
				const text = item.text.trim();
				
				// Only use this text as header if it passes header validation
				if (!headers[columnIndex] && this.isValidHeaderText(text)) {
					headers[columnIndex] = text;
				} else if (headers[columnIndex] && this.isValidHeaderText(text)) {
					// Combine multiple header parts only if both are valid headers
					if (this.isValidHeaderText(headers[columnIndex])) {
						headers[columnIndex] += ' ' + text;
					}
				}
			}
		}
		
		return headers;
	}
	
	// Calculate a score for how likely a text is to be a header (higher = more likely)
	private static calculateHeaderScore(text: string): number {
		if (!text || text.trim().length === 0) return 0;
		
		const trimmed = text.trim();
		let score = 0;
		
		// Positive indicators (header-like)
		if (/^[A-Z][A-Z\s_-]*$/.test(trimmed)) score += 30; // All caps
		if (/\b(cost|item|unit|price|target|actual|variance|amount|total|quantity|rate|description|name|type|category)\b/i.test(trimmed)) score += 25; // Financial terms
		if (/^[A-Za-z\s_-]{3,20}$/.test(trimmed)) score += 15; // Reasonable length text
		if (/[\u4e00-\u9fff]/.test(trimmed)) score += 10; // Chinese characters
		if (trimmed.length >= 3 && trimmed.length <= 25) score += 10; // Good length for header
		if (/^[A-Za-z]/.test(trimmed)) score += 5; // Starts with letter
		
		// Negative indicators (data-like)
		if (/^\d+$/.test(trimmed)) score -= 40; // Pure number
		if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) score -= 50; // Formatted number (e.g., 29,774,299)
		if (/^\d+\.\d+$/.test(trimmed)) score -= 35; // Decimal number
		if (/^\d+\.\d+%$/.test(trimmed)) score -= 30; // Percentage
		if (trimmed.length > 30) score -= 20; // Too long for typical header
		if (/\d{4,}/.test(trimmed)) score -= 25; // Contains long numbers
		if (!/[a-zA-Z\u4e00-\u9fff]/.test(trimmed)) score -= 30; // No letters/Chinese
		
		return Math.max(0, score);
	}
	
	// Validate if a text string is suitable as a header
	private static isValidHeaderText(text: string): boolean {
		if (!text || text.trim().length === 0) return false;
		
		const trimmed = text.trim();
		
		// Reject obvious data values
		if (/^\d+$/.test(trimmed)) return false; // Pure numbers
		if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) return false; // Formatted large numbers
		if (/^\d+\.\d+$/.test(trimmed) && parseFloat(trimmed) > 100) return false; // Large decimals
		if (trimmed.length > 40) return false; // Too long for header
		if (/^\d+[\s\d,.-]+\d+$/.test(trimmed)) return false; // Multiple numbers with separators
		
		// Accept likely headers
		const headerScore = this.calculateHeaderScore(trimmed);
		return headerScore >= 15; // Minimum threshold for header acceptance
	}
	
	// Apply financial document header naming patterns
	private static applyFinancialHeaderPatterns(headers: string[], columnCount: number): string[] {
		const refinedHeaders = [...headers];
		
		// Pattern 1: Fix common financial document headers
		for (let i = 0; i < refinedHeaders.length; i++) {
			let header = refinedHeaders[i].trim();
			
			// Clean up common header formatting issues
			header = header.replace(/\s+/g, ' '); // Multiple spaces to single
			header = header.replace(/^[^\w\u4e00-\u9fff]+|[^\w\u4e00-\u9fff]+$/g, ''); // Remove leading/trailing non-word chars
			
			// Apply common financial header patterns
			if (header.toLowerCase().includes('cost') && header.toLowerCase().includes('item')) {
				header = 'COST_ITEM';
			} else if (header.toLowerCase().includes('unit') && header.toLowerCase().includes('price')) {
				header = 'UNIT_PRICE';
			} else if (header.toLowerCase().includes('target') && header.toLowerCase().includes('cost')) {
				header = 'TARGET_COST';
			} else if (header.toLowerCase().includes('actual') && header.toLowerCase().includes('cost')) {
				header = 'ACTUAL_COST';
			} else if (header.toLowerCase().includes('variance')) {
				header = 'VARIANCE';
			} else if (header.toLowerCase().includes('usage')) {
				header = 'USAGE';
			} else if (header === '' || header.toLowerCase() === 'column' + (i + 1)) {
				// Generate meaningful names for empty columns based on position
				if (i === 0) header = 'ITEM_DESCRIPTION';
				else if (i === 1) header = 'UNIT_MEASURE';
				else if (i === columnCount - 1) header = 'AMOUNT';
				else header = `COLUMN_${i + 1}`;
			}
			
			refinedHeaders[i] = header;
		}
		
		// Pattern 2: Ensure all headers are non-empty and unique
		const usedHeaders = new Set<string>();
		for (let i = 0; i < refinedHeaders.length; i++) {
			let header = refinedHeaders[i] || `COL_${i + 1}`;
			
			// Make headers unique
			let counter = 1;
			let uniqueHeader = header;
			while (usedHeaders.has(uniqueHeader)) {
				uniqueHeader = `${header}_${counter}`;
				counter++;
			}
			
			usedHeaders.add(uniqueHeader);
			refinedHeaders[i] = uniqueHeader;
		}
		
		return refinedHeaders;
	}
	
	// Validate and improve table structure for financial documents
	private static validateAndImproveTableStructure(table: string[][]): string[][] {
		if (table.length <= 1) return table; // Need at least header + 1 data row
		
		console.log(`     🔍 Validating table structure (${table.length} rows, ${table[0]?.length || 0} columns)...`);
		
		// Step 1: Normalize column count across all rows
		const normalizedTable = this.normalizeTableColumns(table);
		
		// Step 2: Improve column alignment for financial data
		const alignedTable = this.improveColumnAlignment(normalizedTable);
		
		// Step 3: Validate and fix data consistency
		const consistentTable = this.fixDataConsistency(alignedTable);
		
		// Step 4: Final quality assessment
		const qualityMetrics = this.assessTableQuality(consistentTable);
		
		console.log(`     Table validation complete: ${qualityMetrics.consistency.toFixed(1)}% consistency, ${qualityMetrics.completeness.toFixed(1)}% completeness`);
		
		// Final comprehensive quality check
		const finalTable = this.performFinalQualityCheck(consistentTable);
		
		return finalTable;
	}
	
	// Normalize column count across all rows
	private static normalizeTableColumns(table: string[][]): string[][] {
		if (table.length === 0) return table;
		
		// Find the maximum column count
		const maxColumns = Math.max(...table.map(row => row.length));
		
		// Normalize all rows to have the same number of columns
		return table.map(row => {
			const normalizedRow = [...row];
			while (normalizedRow.length < maxColumns) {
				normalizedRow.push('');
			}
			return normalizedRow;
		});
	}
	
	// Improve column alignment for financial documents
	private static improveColumnAlignment(table: string[][]): string[][] {
		if (table.length <= 1) return table;
		
		const improvedTable = [...table];
		const columnCount = table[0].length;
		
		// Analyze each column for data patterns
		for (let colIndex = 0; colIndex < columnCount; colIndex++) {
			const columnData = table.slice(1).map(row => row[colIndex] || ''); // Skip header
			const columnType = this.detectColumnType(columnData);
			
			// Apply column-specific improvements
			for (let rowIndex = 1; rowIndex < improvedTable.length; rowIndex++) {
				const cellValue = improvedTable[rowIndex][colIndex] || '';
				improvedTable[rowIndex][colIndex] = this.improveCellValue(cellValue, columnType);
			}
		}
		
		return improvedTable;
	}
	
	// Detect the type of data in a column
	private static detectColumnType(columnData: string[]): 'numeric' | 'currency' | 'percentage' | 'text' | 'mixed' {
		const nonEmptyData = columnData.filter(cell => cell.trim() !== '');
		if (nonEmptyData.length === 0) return 'text';
		
		const numericCount = nonEmptyData.filter(cell => /^\d+\.?\d*$/.test(cell.trim())).length;
		const currencyCount = nonEmptyData.filter(cell => /^[$¥€]?\d{1,3}(,\d{3})*\.?\d*$/.test(cell.trim())).length;
		const percentageCount = nonEmptyData.filter(cell => /^\d+\.?\d*%$/.test(cell.trim())).length;
		
		const total = nonEmptyData.length;
		
		if (percentageCount / total >= 0.7) return 'percentage';
		if (currencyCount / total >= 0.7) return 'currency';
		if (numericCount / total >= 0.7) return 'numeric';
		if ((numericCount + currencyCount + percentageCount) / total >= 0.5) return 'mixed';
		
		return 'text';
	}
	
	// Improve individual cell values based on column type
	private static improveCellValue(cellValue: string, columnType: string): string {
		const trimmed = cellValue.trim();
		if (!trimmed) return '';
		
		switch (columnType) {
			case 'numeric':
			case 'currency':
				// Clean up numeric values
				return trimmed.replace(/[^\d.,\-$¥€]/g, '').replace(/,+/g, ',');
				
			case 'percentage':
				// Ensure percentage format
				if (/^\d+\.?\d*$/.test(trimmed) && !trimmed.includes('%')) {
					return trimmed + '%';
				}
				return trimmed;
				
			case 'text':
			default:
				// Clean up text values
				return trimmed.replace(/\s+/g, ' ');
		}
	}
	
	// Fix data consistency issues
	private static fixDataConsistency(table: string[][]): string[][] {
		if (table.length <= 1) return table;
		
		const fixedTable = [...table.map(row => [...row])];
		
		// Step 1: Fix empty cells in critical positions
		for (let rowIndex = 1; rowIndex < fixedTable.length; rowIndex++) {
			const row = fixedTable[rowIndex];
			
			// Check for rows where data might be shifted
			const nonEmptyCount = row.filter(cell => cell.trim() !== '').length;
			
			if (nonEmptyCount > 0 && nonEmptyCount < row.length * 0.5) {
				// This row might have alignment issues - try to fix it
				fixedTable[rowIndex] = this.realignRowData(row, table[0], fixedTable);
			}
		}
		
		// Step 2: Remove completely empty rows
		return fixedTable.filter((row, index) => {
			if (index === 0) return true; // Keep header
			const nonEmptyCount = row.filter(cell => cell.trim() !== '').length;
			return nonEmptyCount > 0;
		});
	}
	
	// Realign row data based on patterns from other rows
	private static realignRowData(row: string[], header: string[], allRows: string[][]): string[] {
		// Simple heuristic: if most data is in the first few columns, shift it appropriately
		const nonEmptyIndices = row.map((cell, index) => ({ cell: cell.trim(), index }))
			.filter(item => item.cell !== '')
			.map(item => item.index);
		
		if (nonEmptyIndices.length === 0) return row;
		
		// If data is clustered at the beginning but first column is empty,
		// and this looks like a continuation row, try shifting
		if (row[0].trim() === '' && nonEmptyIndices[0] > 0) {
			// Check if this might be a data row that got shifted
			const hasNumericData = row.some(cell => /\d/.test(cell));
			if (hasNumericData) {
				// Try to align with typical financial document structure
				const realignedRow = new Array(row.length).fill('');
				let sourceIndex = 0;
				
				// Try to place data in more logical positions
				for (let targetIndex = 0; targetIndex < row.length && sourceIndex < row.length; targetIndex++) {
					while (sourceIndex < row.length && row[sourceIndex].trim() === '') {
						sourceIndex++;
					}
					
					if (sourceIndex < row.length) {
						realignedRow[targetIndex] = row[sourceIndex];
						sourceIndex++;
					}
				}
				
				return realignedRow;
			}
		}
		
		return row; // Return original if no improvement found
	}
	
	// Assess table quality metrics
	private static assessTableQuality(table: string[][]): {consistency: number, completeness: number} {
		if (table.length <= 1) return { consistency: 0, completeness: 0 };
		
		const columnCount = table[0].length;
		const dataRows = table.slice(1);
		
		// Consistency: how uniform are the row lengths and data distribution
		const rowLengthConsistency = dataRows.filter(row => row.length === columnCount).length / dataRows.length;
		
		// Completeness: what percentage of cells have data
		const totalCells = dataRows.length * columnCount;
		const filledCells = dataRows.reduce((count, row) => 
			count + row.filter(cell => cell.trim() !== '').length, 0
		);
		
		const consistency = rowLengthConsistency * 100;
		const completeness = totalCells > 0 ? (filledCells / totalCells) * 100 : 0;
		
		return { consistency, completeness };
	}
	
	// Perform final comprehensive quality check and improvements
	private static performFinalQualityCheck(table: string[][]): string[][] {
		if (table.length <= 1) return table;
		
		console.log(`     🔧 Performing final quality checks...`);
		
		// Step 1: Validate header integrity
		const improvedHeaders = this.validateAndImproveHeaders(table[0], table.slice(1));
		const checkedTable = [improvedHeaders, ...table.slice(1)];
		
		// Step 2: Check for and fix column alignment issues
		const alignmentFixed = this.detectAndFixColumnAlignment(checkedTable);
		
		// Step 3: Remove rows that are likely noise or artifacts
		const cleanedTable = this.removeNoiseRows(alignmentFixed);
		
		// Step 4: Final validation summary
		const finalMetrics = this.assessTableQuality(cleanedTable);
		console.log(`     Final quality: ${finalMetrics.consistency.toFixed(1)}% consistency, ${finalMetrics.completeness.toFixed(1)}% completeness`);
		
		return cleanedTable;
	}
	
	// Validate and improve headers based on actual data patterns
	private static validateAndImproveHeaders(headers: string[], dataRows: string[][]): string[] {
		const improvedHeaders = [...headers];
		
		// Analyze each column's data to improve header naming
		for (let colIndex = 0; colIndex < headers.length; colIndex++) {
			const currentHeader = headers[colIndex];
			const columnData = dataRows.map(row => row[colIndex] || '').filter(cell => cell.trim() !== '');
			
			// If header is obviously wrong (numeric value), try to infer better name
			if (/^\d+$/.test(currentHeader) || /^\d{1,3}(,\d{3})+$/.test(currentHeader)) {
				const columnType = this.detectColumnType(columnData);
				const inferredName = this.inferColumnName(columnData, columnType, colIndex, headers.length);
				
				console.log(`     Replacing invalid header "${currentHeader}" with "${inferredName}"`);
				improvedHeaders[colIndex] = inferredName;
			}
			
			// If header is generic, try to improve based on content
			else if (/^COLUMN_\d+$/.test(currentHeader) || currentHeader === 'ITEM_DESCRIPTION') {
				const inferredName = this.inferColumnName(columnData, this.detectColumnType(columnData), colIndex, headers.length);
				if (inferredName !== currentHeader && !inferredName.startsWith('COLUMN_')) {
					console.log(`     Improving generic header "${currentHeader}" to "${inferredName}"`);
					improvedHeaders[colIndex] = inferredName;
				}
			}
		}
		
		return improvedHeaders;
	}
	
	// Infer column name based on data content and patterns
	private static inferColumnName(columnData: string[], columnType: string, colIndex: number, totalColumns: number): string {
		if (columnData.length === 0) return `COLUMN_${colIndex + 1}`;
		
		// Sample some data for pattern recognition
		const sampleData = columnData.slice(0, Math.min(10, columnData.length));
		const dataText = sampleData.join(' ').toLowerCase();
		
		// Financial document patterns
		if (columnType === 'currency' || /[$¥€]/.test(sampleData.join(''))) {
			if (colIndex === totalColumns - 1) return 'AMOUNT';
			if (/target|budget|plan/.test(dataText)) return 'TARGET_AMOUNT';
			if (/actual|real|current/.test(dataText)) return 'ACTUAL_AMOUNT';
			return 'CURRENCY_VALUE';
		}
		
		if (columnType === 'numeric') {
			if (/quantity|qty|count|number|num/.test(dataText)) return 'QUANTITY';
			if (/rate|percent|%/.test(dataText)) return 'RATE';
			if (/price|cost|value/.test(dataText)) return 'PRICE';
			return 'NUMERIC_VALUE';
		}
		
		if (columnType === 'percentage') return 'PERCENTAGE';
		
		// Text-based columns
		if (colIndex === 0) {
			if (/description|desc|item|name|product/.test(dataText)) return 'DESCRIPTION';
			return 'ITEM_NAME';
		}
		
		if (colIndex === 1 && totalColumns > 3) {
			if (/unit|measure|uom/.test(dataText)) return 'UNIT';
			if (/type|category|cat/.test(dataText)) return 'CATEGORY';
			return 'UNIT_MEASURE';
		}
		
		// Fallback naming
		return `DATA_COL_${colIndex + 1}`;
	}
	
	// Detect and fix column alignment issues
	private static detectAndFixColumnAlignment(table: string[][]): string[][] {
		if (table.length <= 1) return table;
		
		// Look for patterns where data might be shifted between columns
		const alignmentFixed = [...table.map(row => [...row])];
		let fixedCount = 0;
		
		for (let rowIndex = 1; rowIndex < alignmentFixed.length; rowIndex++) {
			const row = alignmentFixed[rowIndex];
			const isDataRow = row.some(cell => /\d/.test(cell)); // Contains numeric data
			
			if (isDataRow) {
				// Check for obvious misalignment patterns
				const fixed = this.attemptRowAlignment(row, table[0]);
				if (fixed !== row) {
					alignmentFixed[rowIndex] = fixed;
					fixedCount++;
				}
			}
		}
		
		if (fixedCount > 0) {
			console.log(`     Fixed alignment issues in ${fixedCount} rows`);
		}
		
		return alignmentFixed;
	}
	
	// Attempt to fix alignment of a single row
	private static attemptRowAlignment(row: string[], headers: string[]): string[] {
		// Simple heuristic: if first column is empty but others have data,
		// and we can identify a pattern, try to shift
		if (row[0].trim() === '' && row.slice(1).some(cell => cell.trim() !== '')) {
			// Check if this looks like a continuation row or misaligned data
			const nonEmptyCells = row.filter(cell => cell.trim() !== '');
			const hasDescription = nonEmptyCells.some(cell => 
				cell.length > 5 && /[a-zA-Z]/.test(cell) && !/^\d+$/.test(cell)
			);
			
			if (hasDescription && nonEmptyCells.length >= 2) {
				// Try to realign by moving data to more logical positions
				const realigned = new Array(row.length).fill('');
				let sourceIndex = 0;
				
				// Skip empty cells and place remaining data in sequence
				for (let i = 0; i < row.length; i++) {
					while (sourceIndex < row.length && row[sourceIndex].trim() === '') {
						sourceIndex++;
					}
					if (sourceIndex < row.length) {
						realigned[i] = row[sourceIndex];
						sourceIndex++;
					}
				}
				
				return realigned;
			}
		}
		
		return row;
	}
	
	// Remove rows that are likely noise or artifacts
	private static removeNoiseRows(table: string[][]): string[][] {
		if (table.length <= 1) return table;
		
		const cleanedRows = [table[0]]; // Keep header
		let removedCount = 0;
		
		for (let i = 1; i < table.length; i++) {
			const row = table[i];
			
			// Remove rows that are likely noise
			const nonEmptyCount = row.filter(cell => cell.trim() !== '').length;
			const totalLength = row.join('').trim().length;
			
			// Keep rows with meaningful content
			if (nonEmptyCount >= 1 && totalLength >= 3) {
				// Check for repeated header-like rows (artifacts)
				const isRepeatedHeader = this.isRowSimilarToHeader(row, table[0]);
				
				if (!isRepeatedHeader) {
					cleanedRows.push(row);
				} else {
					removedCount++;
				}
			} else {
				removedCount++;
			}
		}
		
		if (removedCount > 0) {
			console.log(`     Removed ${removedCount} noise/artifact rows`);
		}
		
		return cleanedRows;
	}
	
	// Check if a row is similar to the header (likely an artifact)
	private static isRowSimilarToHeader(row: string[], header: string[]): boolean {
		if (row.length !== header.length) return false;
		
		let matchCount = 0;
		for (let i = 0; i < row.length; i++) {
			const rowText = row[i].trim().toLowerCase();
			const headerText = header[i].trim().toLowerCase();
			
			if (rowText === headerText || (rowText.length > 0 && headerText.includes(rowText))) {
				matchCount++;
			}
		}
		
		// If more than 60% of columns match the header, likely an artifact
		return matchCount / row.length > 0.6;
	}

	// Smart text combination for fragmented text (especially Chinese)
	private static combineFragmentedText(existing: string, newText: string, chineseMode: boolean): string {
		if (chineseMode) {
			// Chinese text combination logic
			const existingHasNum = /\d/.test(existing);
			const newHasNum = /\d/.test(newText);
			const existingIsChinese = /[\u4e00-\u9fff]/.test(existing);
			const newIsChinese = /[\u4e00-\u9fff]/.test(newText);
			
			// Numbers take priority
			if (newHasNum && !existingHasNum) return newText;
			if (existingHasNum && !newHasNum) return existing;
			
			// Combine Chinese characters naturally
			if (existingIsChinese || newIsChinese) {
				return existing + newText; // No space for Chinese
			}
			
			// For mixed or English content
			if (existing.length < newText.length) return newText;
			return existing;
		} else {
			// Standard text combination
			if (newText.length > existing.length || 
				(/\d/.test(newText) && !/\d/.test(existing))) {
				return newText;
			}
			return existing;
		}
	}

	// Enhanced OCR-based extraction method for image-based PDFs with Chinese support
	private static async extractTableWithOCR(pdfBuffer: Buffer): Promise<string[][]> {
		console.log('🔍 Starting OCR extraction for image-based PDF...');
		
		try {
			// Convert PDF to images with higher quality for better OCR
			const convert = pdf2pic.fromBuffer(pdfBuffer, {
				density: 300, // Higher DPI for better text recognition
				saveFilename: 'page',
				savePath: './temp',
				format: 'png',
				width: 3000,  // Larger size for better accuracy
				height: 3000
			});

			// Get all pages as images
			console.log('📄 Converting PDF pages to images...');
			const pages = await convert.bulk(-1, { responseType: 'buffer' });
			console.log(`   Converted ${pages.length} pages`);

			// Initialize Tesseract worker with multi-language support
			const worker = await createWorker(['eng', 'chi_sim', 'chi_tra'], 1, {
				logger: (m: any) => {
					if (m.status === 'recognizing text') {
						console.log(`   OCR Progress: ${(m.progress * 100).toFixed(1)}%`);
					}
				}
			});

			let allText = '';
			let pageCount = 0;

			// Process each page with OCR
			for (const page of pages) {
				pageCount++;
				console.log(`   Processing page ${pageCount}/${pages.length} with OCR...`);
				
				try {
					const { data: { text } } = await worker.recognize(page.buffer);
					allText += `--- Page ${pageCount} ---\n${text}\n\n`;
				} catch (pageError) {
					const errorMsg = pageError instanceof Error ? pageError.message : 'Unknown OCR error';
					console.log(`   ⚠️ Page ${pageCount} OCR failed: ${errorMsg}`);
					continue;
				}
			}

			await worker.terminate();
			console.log('✅ OCR processing complete');

			if (!allText.trim()) {
				throw new Error('No text extracted from OCR');
			}

			// Parse OCR text into table structure with enhanced algorithms
			return PdfToCsv.parseEnhancedOCRTextToTable(allText);

		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : 'Unknown error';
			console.error('❌ OCR extraction failed:', errorMessage);
			throw new Error(`OCR extraction failed: ${errorMessage}`);
		}
	}

	// Enhanced OCR text parsing with better table detection
	private static parseEnhancedOCRTextToTable(ocrText: string): string[][] {
		console.log('🔍 Parsing OCR text into table structure...');
		
		const lines = ocrText.split('\n')
			.filter(line => line.trim().length > 0)
			.filter(line => !line.startsWith('--- Page')); // Remove page markers
		
		if (lines.length === 0) return [];
		
		const result: string[][] = [];
		
		// Enhanced line processing for complex table structures
		const processedLines = lines.map(line => {
			let parts: string[] = [];
			
			// Try multiple splitting strategies
			// 1. Multiple spaces (most common in OCR)
			parts = line.trim().split(/\s{2,}/).filter(part => part.trim().length > 0);
			
			// 2. Tab separation
			if (parts.length <= 1) {
				const tabParts = line.trim().split('\t').filter(part => part.trim().length > 0);
				if (tabParts.length > parts.length) {
					parts = tabParts;
				}
			}
			
			// 3. Common delimiters
			if (parts.length <= 1) {
				const delimiters = ['|', ',', ';', ':'];
				for (const delimiter of delimiters) {
					const delimParts = line.trim().split(delimiter)
						.filter(part => part.trim().length > 0)
						.map(part => part.trim());
					if (delimParts.length > parts.length) {
						parts = delimParts;
						break;
					}
				}
			}
			
			// 4. Smart splitting for mixed content (numbers, Chinese, English)
			if (parts.length <= 1 && line.length > 10) {
				// Try to split on transitions between different content types
				parts = PdfToCsv.smartSplitMixedContent(line.trim());
			}
			
			return parts;
		});

		// Filter out lines that don't look like table rows
		const tableLikeLines = processedLines.filter(parts => parts.length >= 1);

		if (tableLikeLines.length === 0) {
			// Fallback: treat each line as a single column
			return lines.map(line => [line.trim()]);
		}

		// Find the most common number of columns
		const columnCounts = tableLikeLines.map(parts => parts.length);
		const columnCountFreq: { [key: number]: number } = {};
		columnCounts.forEach(count => {
			columnCountFreq[count] = (columnCountFreq[count] || 0) + 1;
		});
		
		const modeColumns = parseInt(Object.entries(columnCountFreq)
			.sort(([, a], [, b]) => b - a)[0][0]);

		console.log(`   Detected ${modeColumns} columns from ${tableLikeLines.length} rows`);

		// Create table with consistent column count
		for (const parts of tableLikeLines) {
			const row = new Array(modeColumns).fill('');
			for (let i = 0; i < Math.min(parts.length, modeColumns); i++) {
				row[i] = parts[i].trim();
			}
			result.push(row);
		}

		// Add headers if not present
		if (result.length > 0 && !PdfToCsv.looksLikeHeader(result[0])) {
			const headers = Array.from({ length: modeColumns }, (_, i) => `Column${i + 1}`);
			result.unshift(headers);
		}

		console.log(`✅ OCR table parsing complete: ${result.length} rows`);
		return result;
	}

	// Smart splitting for mixed content (Chinese, English, numbers)
	private static smartSplitMixedContent(line: string): string[] {
		const parts: string[] = [];
		let currentPart = '';
		let lastType = '';
		
		for (let i = 0; i < line.length; i++) {
			const char = line[i];
			let currentType = '';
			
			if (/[\u4e00-\u9fff]/.test(char)) {
				currentType = 'chinese';
			} else if (/\d/.test(char)) {
				currentType = 'number';
			} else if (/[a-zA-Z]/.test(char)) {
				currentType = 'english';
			} else if (/\s/.test(char)) {
				currentType = 'space';
			} else {
				currentType = 'other';
			}
			
			// Split on significant type changes or multiple spaces
			if (currentType === 'space') {
				if (currentPart.trim()) {
					parts.push(currentPart.trim());
					currentPart = '';
				}
				lastType = '';
			} else if (lastType && lastType !== currentType && 
				!((lastType === 'number' && currentType === 'other') || 
					(lastType === 'other' && currentType === 'number'))) {
				if (currentPart.trim()) {
					parts.push(currentPart.trim());
					currentPart = char;
				}
			} else {
				currentPart += char;
			}
			
			if (currentType !== 'space') {
				lastType = currentType;
			}
		}
		
		if (currentPart.trim()) {
			parts.push(currentPart.trim());
		}
		
		return parts.length > 1 ? parts : [line];
	}

	// Check if a row looks like a header
	private static looksLikeHeader(row: string[]): boolean {
		const joinedText = row.join('').toLowerCase();
		const headerWords = ['column', 'header', 'title', 'name', 'id', 'date', '列', '标题', '名称'];
		return headerWords.some(word => joinedText.includes(word));
	}

	// Improved column detection using clustering and frequency analysis
	private static detectColumnPositions(sortedXCoords: number[]): number[] {
		if (sortedXCoords.length === 0) return [];
		
		// Enhanced histogram-based column detection for financial tables
		return this.detectFinancialTableColumns(sortedXCoords);
	}
	
	// Enhanced histogram-based column boundary detection for financial documents
	private static detectFinancialTableColumns(sortedXCoords: number[]): number[] {
		if (sortedXCoords.length === 0) return [];
		
		console.log(`🔍 Analyzing ${sortedXCoords.length} X coordinates for column boundaries...`);
		
		// Try multiple approaches and return the best result
		const approaches = [
			this.detectColumnsHistogramApproach(sortedXCoords),
			this.detectColumnsGapAnalysisApproach(sortedXCoords),
			this.detectColumnsClusteringApproach(sortedXCoords)
		];
		
		// Select the approach that gives the most reasonable number of columns (2-12)
		let bestColumns = approaches[0];
		for (const columns of approaches) {
			if (columns.length >= 2 && columns.length <= 12) {
				if (bestColumns.length < 2 || columns.length > bestColumns.length) {
					bestColumns = columns;
				}
			}
		}
		
		console.log(`   Selected approach with ${bestColumns.length} columns from ${approaches.map(a => a.length).join('/')} candidates`);
		return bestColumns.sort((a, b) => a - b);
	}
	
	// Approach 1: Original histogram-based detection
	private static detectColumnsHistogramApproach(sortedXCoords: number[]): number[] {
		// Step 1: Create high-resolution histogram with adaptive bin width
		const binWidth = Math.max(0.2, Math.min(0.5, (Math.max(...sortedXCoords) - Math.min(...sortedXCoords)) / 200)); // Adaptive precision
		const minX = Math.min(...sortedXCoords);
		const maxX = Math.max(...sortedXCoords);
		const histogramBins = Math.ceil((maxX - minX) / binWidth) + 1;
		const histogram = new Array(histogramBins).fill(0);
		
		// Populate histogram
		for (const x of sortedXCoords) {
			const binIndex = Math.floor((x - minX) / binWidth);
			if (binIndex >= 0 && binIndex < histogramBins) {
				histogram[binIndex]++;
			}
		}
		
		// Step 2: Find significant peaks in the histogram
		const peaks = this.findHistogramPeaks(histogram, minX, binWidth);
		
		// Step 3: Filter peaks based on financial document characteristics
		const filteredPeaks = this.filterFinancialDocumentPeaks(peaks, sortedXCoords);
		
		// Step 4: Validate column spacing for table structure
		const validatedColumns = this.validateColumnSpacing(filteredPeaks);
		
		return validatedColumns;
	}
	
	// Approach 2: Gap analysis for tight financial layouts
	private static detectColumnsGapAnalysisApproach(sortedXCoords: number[]): number[] {
		const uniqueX = [...new Set(sortedXCoords)].sort((a, b) => a - b);
		if (uniqueX.length < 2) return uniqueX;
		
		// Calculate gaps between adjacent X coordinates
		const gaps: Array<{gap: number, position: number}> = [];
		for (let i = 1; i < uniqueX.length; i++) {
			const gap = uniqueX[i] - uniqueX[i-1];
			if (gap > 1) { // Only consider meaningful gaps
				gaps.push({ gap, position: uniqueX[i-1] + gap/2 });
			}
		}
		
		if (gaps.length === 0) return [uniqueX[0]];
		
		// Sort by gap size and take the largest gaps as column boundaries
		gaps.sort((a, b) => b.gap - a.gap);
		
		// Take the top gaps that would create reasonable columns
		const maxColumns = Math.min(10, gaps.length + 1);
		const selectedGaps = gaps.slice(0, Math.min(maxColumns - 1, gaps.length));
		
		// Create column positions from the leftmost position and selected gaps
		const columns = [uniqueX[0]];
		for (const gapInfo of selectedGaps) {
			columns.push(gapInfo.position);
		}
		
		return columns.sort((a, b) => a - b);
	}
	
	// Approach 3: Clustering approach for dense data
	private static detectColumnsClusteringApproach(sortedXCoords: number[]): number[] {
		const uniqueX = [...new Set(sortedXCoords)].sort((a, b) => a - b);
		if (uniqueX.length < 2) return uniqueX;
		
		// Use K-means-like clustering to identify column positions
		const clusters: Array<{center: number, values: number[]}> = [];
		const tolerance = (Math.max(...uniqueX) - Math.min(...uniqueX)) * 0.05; // 5% tolerance
		
		for (const x of uniqueX) {
			let assignedCluster = false;
			
			// Try to assign to existing cluster
			for (const cluster of clusters) {
				if (Math.abs(x - cluster.center) <= tolerance) {
					cluster.values.push(x);
					// Update cluster center
					cluster.center = cluster.values.reduce((sum, v) => sum + v, 0) / cluster.values.length;
					assignedCluster = true;
					break;
				}
			}
			
			// Create new cluster if not assigned
			if (!assignedCluster) {
				clusters.push({ center: x, values: [x] });
			}
		}
		
		// Return cluster centers sorted by position
		return clusters
			.filter(cluster => cluster.values.length >= 2) // Only keep clusters with multiple values
			.map(cluster => cluster.center)
			.sort((a, b) => a - b);
	}
	
	// Find peaks in histogram that represent column boundaries
	private static findHistogramPeaks(histogram: number[], minX: number, binWidth: number): Array<{x: number, count: number}> {
		const peaks: Array<{x: number, count: number}> = [];
		const totalItems = histogram.reduce((a, b) => a + b, 0);
		const minPeakHeight = Math.max(1, Math.floor(totalItems * 0.01)); // Reduced to 1% threshold for better sensitivity
		
		for (let i = 1; i < histogram.length - 1; i++) {
			const current = histogram[i];
			const left = histogram[i - 1];
			const right = histogram[i + 1];
			
			// Peak detection: current bin is higher than neighbors and above threshold
			if (current >= minPeakHeight && current >= left && current >= right) {
				// Refine peak position using center of mass in local window
				const windowStart = Math.max(0, i - 2);
				const windowEnd = Math.min(histogram.length - 1, i + 2);
				
				let weightedSum = 0;
				let totalWeight = 0;
				
				for (let j = windowStart; j <= windowEnd; j++) {
					const weight = histogram[j];
					const position = minX + j * binWidth;
					weightedSum += position * weight;
					totalWeight += weight;
				}
				
				const refinedX = totalWeight > 0 ? weightedSum / totalWeight : minX + i * binWidth;
				peaks.push({ x: refinedX, count: current });
			}
		}
		
		// Sort by frequency (highest count first)
		return peaks.sort((a, b) => b.count - a.count);
	}
	
	// Filter peaks based on financial document characteristics
	private static filterFinancialDocumentPeaks(peaks: Array<{x: number, count: number}>, allXCoords: number[]): number[] {
		if (peaks.length === 0) return [];
		
		// Financial documents typically have 3-12 columns
		const targetColumns = Math.min(12, Math.max(3, Math.floor(peaks.length * 0.6)));
		const selectedPeaks: number[] = [];
		
		// Always include the leftmost significant peak (usually the first column)
		if (peaks.length > 0) {
			const leftmostPeak = peaks.reduce((min, peak) => peak.x < min.x ? peak : min);
			selectedPeaks.push(leftmostPeak.x);
		}
		
		// Select additional peaks based on frequency and spacing
		const minColumnSpacing = this.estimateMinColumnSpacing(allXCoords);
		
		for (const peak of peaks) {
			if (selectedPeaks.length >= targetColumns) break;
			
			// Check if this peak is properly spaced from existing columns
			const tooClose = selectedPeaks.some(existingCol => 
				Math.abs(peak.x - existingCol) < minColumnSpacing
			);
			
			if (!tooClose && !selectedPeaks.includes(peak.x)) {
				selectedPeaks.push(peak.x);
			}
		}
		
		return selectedPeaks;
	}
	
	// Estimate minimum column spacing for financial documents with improved accuracy
	private static estimateMinColumnSpacing(allXCoords: number[]): number {
		const uniqueX = [...new Set(allXCoords)].sort((a, b) => a - b);
		const gaps: number[] = [];
		
		for (let i = 1; i < uniqueX.length; i++) {
			const gap = uniqueX[i] - uniqueX[i-1];
			if (gap > 0.5) gaps.push(gap); // Consider smaller meaningful gaps for financial docs
		}
		
		if (gaps.length === 0) return 5; // Smaller default for tighter tables
		
		// Use 20th percentile for more sensitive column detection
		gaps.sort((a, b) => a - b);
		const percentile20 = Math.floor(gaps.length * 0.20);
		const minSpacing = gaps[percentile20] || 5;
		
		// For financial documents, allow tighter spacing
		return Math.max(2, Math.min(minSpacing, 15));
	}
	
	// Validate and refine column spacing for proper table structure
	private static validateColumnSpacing(columns: number[]): number[] {
		if (columns.length <= 1) return columns;
		
		const sortedColumns = [...columns].sort((a, b) => a - b);
		const validColumns: number[] = [sortedColumns[0]]; // Always keep first column
		
		// Calculate average spacing between columns
		const spacings: number[] = [];
		for (let i = 1; i < sortedColumns.length; i++) {
			spacings.push(sortedColumns[i] - sortedColumns[i-1]);
		}
		
		const avgSpacing = spacings.reduce((sum, spacing) => sum + spacing, 0) / spacings.length;
		const minSpacing = avgSpacing * 0.4; // Minimum 40% of average spacing
		const maxSpacing = avgSpacing * 3.0; // Maximum 300% of average spacing
		
		// Add columns that have reasonable spacing
		for (let i = 1; i < sortedColumns.length; i++) {
			const currentCol = sortedColumns[i];
			const lastValidCol = validColumns[validColumns.length - 1];
			const spacing = currentCol - lastValidCol;
			
			if (spacing >= minSpacing && spacing <= maxSpacing) {
				validColumns.push(currentCol);
			}
		}
		
		return validColumns;
	}
	
	// Intelligent text splitting for composite financial data entries
	private static intelligentTextSplitting(item: PageTextItem, columnPositions: number[]): PageTextItem[] {
		const text = item.text.trim();
		
		// If text is short or doesn't contain multiple values, return as-is
		if (text.length < 10 || columnPositions.length < 2) {
			return [item];
		}
		
		// Financial data pattern: Description (including &, -, etc.) followed by multiple numeric values
		const financialPattern = /^([A-Za-z\s&\-_.]+?)\s+((?:\d+(?:[.,]\d+)*-?\s*)+.*)$/;
		const match = text.match(financialPattern);
		
		if (!match) {
			return [item];
		}
		
		const description = match[1].trim();
		const valuesText = match[2].trim();
		
		// Split the values part more intelligently for financial data
		const values = valuesText.match(/\d+(?:[.,]\d+)*-?|\S+/g)?.filter(v => v.trim() !== '') || [];
		
		if (values.length <= 1) {
			return [item];
		}
		
		// Create split items with estimated X coordinates
		const splitItems: PageTextItem[] = [];
		const estimatedSpacing = columnPositions.length > 1 ? 
			(columnPositions[columnPositions.length - 1] - columnPositions[0]) / (columnPositions.length - 1) : 20;
		
		// First item (description) at the original X position
		splitItems.push({
			...item,
			text: description,
			x: item.x
		});
		
		// Subsequent items (values) distributed across estimated column positions
		for (let i = 0; i < values.length && i < columnPositions.length - 1; i++) {
			const estimatedX = columnPositions.length > i + 1 ? 
				columnPositions[i + 1] : 
				item.x + (i + 1) * estimatedSpacing;
			
			splitItems.push({
				...item,
				text: values[i],
				x: estimatedX
			});
		}
		
		console.log(`     Split "${text}" into ${splitItems.length} items: [${splitItems.map(si => `"${si.text}"`).join(', ')}]`);
		
		return splitItems;
	}

	// Find the best column index for a given X coordinate
	private static findBestColumnIndex(x: number, columnPositions: number[]): number {
		let bestIndex = 0;
		let minDistance = Math.abs(x - columnPositions[0]);
		
		for (let i = 1; i < columnPositions.length; i++) {
			const distance = Math.abs(x - columnPositions[i]);
			if (distance < minDistance) {
				minDistance = distance;
				bestIndex = i;
			}
		}
		
		return bestIndex;
	}

}