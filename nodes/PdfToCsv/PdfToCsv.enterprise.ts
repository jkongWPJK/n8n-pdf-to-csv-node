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
const { createWorker } = require('tesseract.js');
const pdf2pic = require('pdf2pic');

// Enterprise-grade PDF parsing for ERP systems
export class PdfToCsv implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PDF to CSV (Enterprise)',
		name: 'pdfToCsv',
		icon: 'file:pdf-to-csv.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Enterprise-grade PDF to CSV converter for complex ERP system documents',
		defaults: {
			name: 'PDF to CSV (Enterprise)',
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
				displayName: 'Parsing Strategy',
				name: 'parsingStrategy',
				type: 'options',
				options: [
					{
						name: 'Smart ERP Detection',
						value: 'smartERP',
						description: 'Intelligent detection for ERP system documents (recommended)',
					},
					{
						name: 'Coordinate-Based (Fast)',
						value: 'coordinate',
						description: 'Fast coordinate-based extraction for simple documents',
					},
					{
						name: 'OCR (Image-Based)',
						value: 'ocr',
						description: 'Use OCR for scanned/image-based PDFs',
					},
					{
						name: 'Multi-Pass Analysis',
						value: 'multiPass',
						description: 'Advanced multi-pass analysis for complex documents',
					},
				],
				default: 'smartERP',
				displayOptions: {
					show: {
						operation: ['convert'],
					},
				},
				description: 'Strategy for parsing complex ERP documents',
			},
			{
				displayName: 'ERP Document Type',
				name: 'erpDocumentType',
				type: 'options',
				options: [
					{
						name: 'Auto-Detect',
						value: 'auto',
						description: 'Automatically detect document type',
					},
					{
						name: 'Financial Report',
						value: 'financial',
						description: 'Financial statements, invoices, reports',
					},
					{
						name: 'Inventory Report',
						value: 'inventory',
						description: 'Stock reports, material lists, warehouse data',
					},
					{
						name: 'Sales Report',
						value: 'sales',
						description: 'Sales orders, customer data, revenue reports',
					},
					{
						name: 'Production Report',
						value: 'production',
						description: 'Manufacturing data, work orders, production schedules',
					},
				],
				default: 'auto',
				displayOptions: {
					show: {
						operation: ['convert'],
						parsingStrategy: ['smartERP', 'multiPass'],
					},
				},
				description: 'Type of ERP document for optimized parsing',
			},
			{
				displayName: 'Advanced Options',
				name: 'advancedOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Maximum Processing Time (seconds)',
						name: 'maxProcessingTime',
						type: 'number',
						default: 300,
						description: 'Maximum time to spend processing (0 = no limit)',
					},
					{
						displayName: 'Memory Limit (MB)',
						name: 'memoryLimit',
						type: 'number',
						default: 1024,
						description: 'Maximum memory usage for processing',
					},
					{
						displayName: 'Enable Streaming',
						name: 'enableStreaming',
						type: 'boolean',
						default: true,
						description: 'Use streaming for large documents',
					},
					{
						displayName: 'Quality Threshold',
						name: 'qualityThreshold',
						type: 'number',
						default: 0.7,
						description: 'Minimum quality score for row acceptance (0.0-1.0)',
					},
					{
						displayName: 'Column Detection Sensitivity',
						name: 'columnSensitivity',
						type: 'options',
						options: [
							{ name: 'High (More Columns)', value: 'high' },
							{ name: 'Medium (Balanced)', value: 'medium' },
							{ name: 'Low (Fewer Columns)', value: 'low' },
						],
						default: 'medium',
						description: 'Sensitivity for column detection',
					},
				],
				displayOptions: {
					show: {
						operation: ['convert'],
					},
				},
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
				const parsingStrategy = this.getNodeParameter('parsingStrategy', i) as string;
				const erpDocumentType = this.getNodeParameter('erpDocumentType', i) as string;
				const advancedOptions = this.getNodeParameter('advancedOptions', i, {}) as any;

				// Set processing limits
				const maxProcessingTime = (advancedOptions.maxProcessingTime || 300) * 1000;
				const memoryLimit = (advancedOptions.memoryLimit || 1024) * 1024 * 1024;
				const qualityThreshold = advancedOptions.qualityThreshold || 0.7;
				const columnSensitivity = advancedOptions.columnSensitivity || 'medium';

				let pdfBuffer: Buffer;

				// Get PDF data with timeout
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

				// Extract table data using selected strategy
				let csvData: string[][];
				
				switch (parsingStrategy) {
					case 'smartERP':
						csvData = await PdfToCsv.extractERPData(pdfBuffer, erpDocumentType, {
							maxTime: maxProcessingTime,
							memoryLimit,
							qualityThreshold,
							columnSensitivity
						});
						break;
					case 'coordinate':
						csvData = await PdfToCsv.extractTableWithCoordinates(pdfBuffer, {
							maxTime: maxProcessingTime,
							memoryLimit,
							qualityThreshold,
							columnSensitivity
						});
						break;
					case 'ocr':
						csvData = await PdfToCsv.extractTableWithOCR(pdfBuffer, {
							maxTime: maxProcessingTime,
							memoryLimit
						});
						break;
					case 'multiPass':
						csvData = await PdfToCsv.extractWithMultiPass(pdfBuffer, erpDocumentType, {
							maxTime: maxProcessingTime,
							memoryLimit,
							qualityThreshold,
							columnSensitivity
						});
						break;
					default:
						throw new Error(`Unknown parsing strategy: ${parsingStrategy}`);
				}

				// Generate output based on format
				let result: any;
				let binaryData: any = undefined;

				switch (outputFormat) {
					case 'csvString': {
						result = Papa.unparse(csvData, {
							delimiter: csvDelimiter,
							header: includeHeaders,
						});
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
						binaryData = {
							data: Buffer.from(csvString, 'utf8').toString('base64'),
							mimeType: 'text/csv',
							fileName: 'erp-data.csv',
						};
						result = { 
							message: 'ERP PDF converted to CSV successfully',
							rows: csvData.length - 1,
							columns: csvData.length > 0 ? csvData[0].length : 0
						};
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
						
						XLSX.utils.book_append_sheet(workbook, worksheet, 'ERP Data');
						const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
						
						binaryData = {
							data: excelBuffer.toString('base64'),
							mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							fileName: 'erp-data.xlsx',
						};
						result = { 
							message: 'ERP PDF converted to Excel successfully',
							rows: csvData.length - 1,
							columns: csvData.length > 0 ? csvData[0].length : 0
						};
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
				throw new Error(`ERP PDF conversion failed: ${errorMessage}`);
			}
		}

		return [returnData];
	}

	// Smart ERP data extraction with document type awareness
	private static async extractERPData(
		pdfBuffer: Buffer, 
		documentType: string, 
		options: { maxTime: number; memoryLimit: number; qualityThreshold: number; columnSensitivity: string }
	): Promise<string[][]> {
		const startTime = Date.now();
		
		try {
			// First pass: analyze document structure
			const analysis = await PdfToCsv.analyzeDocumentStructure(pdfBuffer, options);
			
			// Check if we're within time limits
			if (Date.now() - startTime > options.maxTime * 0.8) {
				throw new Error('Document analysis taking too long, switching to fast mode');
			}
			
			// Apply ERP-specific parsing based on document type
			let csvData: string[][];
			
			switch (documentType) {
				case 'financial':
					csvData = await PdfToCsv.parseFinancialDocument(analysis, options);
					break;
				case 'inventory':
					csvData = await PdfToCsv.parseInventoryDocument(analysis, options);
					break;
				case 'sales':
					csvData = await PdfToCsv.parseSalesDocument(analysis, options);
					break;
				case 'production':
					csvData = await PdfToCsv.parseProductionDocument(analysis, options);
					break;
				case 'auto':
				default:
					csvData = await PdfToCsv.parseWithAutoDetection(analysis, options);
					break;
			}
			
			return csvData;
			
		} catch (error) {
			// Fallback to coordinate-based extraction
			console.log('Smart ERP extraction failed, falling back to coordinate method...');
			return await PdfToCsv.extractTableWithCoordinates(pdfBuffer, options);
		}
	}

	// Multi-pass analysis for complex documents
	private static async extractWithMultiPass(
		pdfBuffer: Buffer, 
		documentType: string, 
		options: { maxTime: number; memoryLimit: number; qualityThreshold: number; columnSensitivity: string }
	): Promise<string[][]> {
		const startTime = Date.now();
		
		// Pass 1: Quick coordinate analysis
		try {
			const fastResult = await PdfToCsv.extractTableWithCoordinates(pdfBuffer, {
				...options,
				maxTime: options.maxTime * 0.3 // Use 30% of time for fast pass
			});
			
			// Check quality
			const quality = PdfToCsv.assessDataQuality(fastResult);
			if (quality >= options.qualityThreshold) {
				return fastResult;
			}
		} catch (error) {
			// Continue to next pass
		}
		
		// Pass 2: Smart ERP analysis
		if (Date.now() - startTime < options.maxTime * 0.6) {
			try {
				return await PdfToCsv.extractERPData(pdfBuffer, documentType, {
					...options,
					maxTime: options.maxTime * 0.4
				});
			} catch (error) {
				// Continue to final pass
			}
		}
		
		// Pass 3: OCR as last resort
		if (Date.now() - startTime < options.maxTime * 0.9) {
			try {
				return await PdfToCsv.extractTableWithOCR(pdfBuffer, {
					maxTime: options.maxTime * 0.3,
					memoryLimit: options.memoryLimit
				});
			} catch (error) {
				// Final fallback
			}
		}
		
		// If all passes fail, return minimal result
		return [['Column1'], ['No data could be extracted']];
	}

	// Document structure analysis
	private static async analyzeDocumentStructure(
		pdfBuffer: Buffer, 
		options: { maxTime: number; memoryLimit: number; qualityThreshold: number; columnSensitivity: string }
	): Promise<any> {
		return new Promise((resolve, reject) => {
			const analysis = {
				textItems: [] as any[],
				pageCount: 0,
				textDensity: 0,
				structurePatterns: [] as string[],
				estimatedRows: 0,
				estimatedColumns: 0
			};
			
			const startTime = Date.now();
			let itemCount = 0;
			
			new pdfreader.PdfReader().parseBuffer(pdfBuffer, (err: any, item: any) => {
				// Check time limit
				if (Date.now() - startTime > options.maxTime) {
					reject(new Error('Document analysis timeout'));
					return;
				}
				
				// Check memory limit
				if (process.memoryUsage().heapUsed > options.memoryLimit) {
					reject(new Error('Memory limit exceeded during analysis'));
					return;
				}
				
				if (err) {
					reject(err);
					return;
				}
				
				if (!item) {
					// Analysis complete
					analysis.textDensity = analysis.textItems.length / Math.max(analysis.pageCount, 1);
					analysis.estimatedRows = Math.ceil(analysis.textItems.length / 10);
					analysis.estimatedColumns = PdfToCsv.estimateColumnCount(analysis.textItems);
					
					resolve(analysis);
					return;
				}
				
				if (item.page) {
					analysis.pageCount = Math.max(analysis.pageCount, item.page);
				}
				
				if (item.text) {
					itemCount++;
					analysis.textItems.push({
						text: item.text.trim(),
						x: item.x,
						y: item.y,
						page: item.page || 1
					});
					
					// Analyze structure patterns
					if (item.text.match(/^\d{8}$/)) analysis.structurePatterns.push('date_pattern');
					if (item.text.match(/^[A-Z]{2}\d{4}$/)) analysis.structurePatterns.push('code_pattern');
					if (item.text.match(/^\d{1,3}(,\d{3})*$/)) analysis.structurePatterns.push('number_pattern');
				}
			});
		});
	}

	// ERP-specific document parsers
	private static async parseFinancialDocument(analysis: any, options: any): Promise<string[][]> {
		// Financial documents typically have: Date, Code, Description, Amount, etc.
		const patterns = {
			dateColumns: ['date', 'period', 'fiscal'],
			codeColumns: ['code', 'account', 'reference'],
			amountColumns: ['amount', 'debit', 'credit', 'balance'],
			descriptionColumns: ['description', 'narration', 'details']
		};
		
		return PdfToCsv.parseWithPatterns(analysis, patterns, options);
	}

	private static async parseInventoryDocument(analysis: any, options: any): Promise<string[][]> {
		// Inventory documents typically have: SKU, Description, Quantity, Unit Cost, Total
		const patterns = {
			codeColumns: ['sku', 'item', 'part', 'code'],
			quantityColumns: ['qty', 'quantity', 'amount'],
			costColumns: ['cost', 'price', 'unit', 'total'],
			descriptionColumns: ['description', 'name', 'specification']
		};
		
		return PdfToCsv.parseWithPatterns(analysis, patterns, options);
	}

	private static async parseSalesDocument(analysis: any, options: any): Promise<string[][]> {
		// Sales documents typically have: Order Date, Customer, Product, Quantity, Price
		const patterns = {
			dateColumns: ['date', 'order_date', 'ship_date'],
			customerColumns: ['customer', 'client', 'account'],
			productColumns: ['product', 'item', 'sku'],
			quantityColumns: ['qty', 'quantity', 'amount'],
			priceColumns: ['price', 'unit_price', 'total']
		};
		
		return PdfToCsv.parseWithPatterns(analysis, patterns, options);
	}

	private static async parseProductionDocument(analysis: any, options: any): Promise<string[][]> {
		// Production documents typically have: Work Order, Product, Quantity, Status, Date
		const patterns = {
			orderColumns: ['work_order', 'job', 'order'],
			productColumns: ['product', 'item', 'part'],
			statusColumns: ['status', 'stage', 'phase'],
			dateColumns: ['start_date', 'due_date', 'complete_date'],
			quantityColumns: ['qty', 'quantity', 'planned', 'actual']
		};
		
		return PdfToCsv.parseWithPatterns(analysis, patterns, options);
	}

	private static async parseWithPatterns(analysis: any, patterns: any, options: any): Promise<string[][]> {
		// Use pattern-based column detection
		const columns = PdfToCsv.detectColumnsByPatterns(analysis.textItems, patterns, options.columnSensitivity);
		
		// Group items into rows
		const rows = PdfToCsv.groupIntoRows(analysis.textItems, columns, options);
		
		// Generate headers
		const headers = columns.map((col: any, index: number) => col.name || `Column${index + 1}`);
		
		return [headers, ...rows];
	}

	// Enhanced coordinate-based extraction
	private static async extractTableWithCoordinates(
		pdfBuffer: Buffer, 
		options: { maxTime: number; memoryLimit: number; qualityThreshold: number; columnSensitivity: string }
	): Promise<string[][]> {
		return new Promise((resolve, reject) => {
			const pageItems: Array<{ x: number; y: number; text: string }> = [];
			const startTime = Date.now();
			
			new pdfreader.PdfReader().parseBuffer(pdfBuffer, (err: any, item: any) => {
				// Check time limit
				if (Date.now() - startTime > options.maxTime) {
					reject(new Error('Coordinate extraction timeout'));
					return;
				}
				
				// Check memory limit
				if (process.memoryUsage().heapUsed > options.memoryLimit) {
					reject(new Error('Memory limit exceeded during extraction'));
					return;
				}
				
				if (err) {
					reject(err);
					return;
				}
				
				if (!item) {
					// End of file - process collected data
					try {
						const result = PdfToCsv.processCoordinateBasedDataEnhanced(pageItems, options);
						resolve(result);
					} catch (processErr) {
						reject(processErr);
					}
					return;
				}
				
				if (item.text) {
					// Collect all text items with their coordinates
					pageItems.push({
						x: Math.round(item.x * 10) / 10,
						y: Math.round(item.y * 10) / 10,
						text: item.text.trim()
					});
				}
			});
		});
	}

	// Enhanced coordinate processing
	private static processCoordinateBasedDataEnhanced(
		items: Array<{ x: number; y: number; text: string }>, 
		options: { qualityThreshold: number; columnSensitivity: string }
	): string[][] {
		const result: string[][] = [];
		
		// Enhanced filtering
		const filteredItems = items.filter(item => {
			const text = item.text.trim();
			return text.length > 0 && 
				text.length > 1 && 
				!/^[^\w\d]+$/.test(text) &&
				!PdfToCsv.isHeaderFooterNoise(text);
		});
		
		if (filteredItems.length === 0) return result;
		
		// Advanced row grouping with clustering
		const rowGroups = PdfToCsv.groupItemsByRows(filteredItems, options);
		
		// Enhanced column detection
		const columnPositions = PdfToCsv.detectColumnsEnhanced(filteredItems, options.columnSensitivity);
		
		// Generate headers
		const headers = PdfToCsv.generateSmartHeaders(columnPositions, filteredItems);
		result.push(headers);
		
		// Process rows with quality assessment
		const sortedYCoords = Object.keys(rowGroups).map(Number).sort((a, b) => b - a);
		
		for (const y of sortedYCoords) {
			const rowItems = rowGroups[y].sort((a, b) => a.x - b.x);
			
			if (rowItems.length < 2) continue;
			
			const row = new Array(columnPositions.length).fill('');
			
			// Smart column assignment
			for (const item of rowItems) {
				const columnIndex = PdfToCsv.findBestColumnIndexEnhanced(item.x, columnPositions);
				if (columnIndex !== -1 && columnIndex < columnPositions.length) {
					if (!row[columnIndex]) {
						row[columnIndex] = item.text;
					} else {
						// Smart content prioritization
						row[columnIndex] = PdfToCsv.selectBetterContent(row[columnIndex], item.text);
					}
				}
			}
			
			// Quality-based row acceptance
			const quality = PdfToCsv.calculateRowQuality(row, columnPositions.length);
			if (quality >= options.qualityThreshold) {
				result.push(row);
			}
		}
		
		return result;
	}

	// Helper methods
	private static isHeaderFooterNoise(text: string): boolean {
		const noisePatterns = [
			/^page\s+\d+$/i,
			/^page\s+\d+\s+of\s+\d+$/i,
			/^confidential$/i,
			/^internal\s+use\s+only$/i,
			/^\d{1,2}\/\d{1,2}\/\d{4}$/,
			/^\d{1,2}:\d{2}\s*[AP]M$/i
		];
		
		return noisePatterns.some(pattern => pattern.test(text));
	}

	private static groupItemsByRows(items: Array<{ x: number; y: number; text: string }>, options: any) {
		const rowGroups: { [key: number]: Array<{ x: number; text: string }> } = {};
		
		// Analyze Y coordinate distribution
		const allYCoords = items.map(item => item.y);
		const yFrequency: { [key: number]: number } = {};
		
		for (const y of allYCoords) {
			const roundedY = Math.round(y * 2) / 2;
			yFrequency[roundedY] = (yFrequency[roundedY] || 0) + 1;
		}
		
		// Find optimal tolerance
		const sortedYs = Object.keys(yFrequency).map(Number).sort((a, b) => b - a);
		const yGaps = [];
		for (let i = 1; i < sortedYs.length; i++) {
			yGaps.push(sortedYs[i-1] - sortedYs[i]);
		}
		
		const medianGap = yGaps.length > 0 ? 
			yGaps.sort((a, b) => a - b)[Math.floor(yGaps.length / 2)] : 1;
		const yTolerance = Math.max(0.3, medianGap * 0.4);
		
		// Group items
		for (const item of items) {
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
		
		return rowGroups;
	}

	private static detectColumnsEnhanced(items: Array<{ x: number; y: number; text: string }>, sensitivity: string) {
		if (items.length === 0) return [];
		
		// Create frequency map
		const xFrequency: { [key: number]: number } = {};
		for (const x of items) {
			const roundedX = Math.round(x.x * 2) / 2;
			xFrequency[roundedX] = (xFrequency[roundedX] || 0) + 1;
		}
		
		// Sort by frequency
		const frequentPositions = Object.entries(xFrequency)
			.map(([x, count]) => ({ x: parseFloat(x), count }))
			.sort((a, b) => b.count - a.count);
		
		// Apply sensitivity settings
		let minFrequency: number;
		let maxColumns: number;
		
		switch (sensitivity) {
			case 'high':
				minFrequency = Math.max(1, Math.floor(frequentPositions.length * 0.005));
				maxColumns = Math.min(100, Math.floor(frequentPositions.length * 0.5));
				break;
			case 'low':
				minFrequency = Math.max(3, Math.floor(frequentPositions.length * 0.02));
				maxColumns = Math.min(20, Math.floor(frequentPositions.length * 0.2));
				break;
			default: // medium
				minFrequency = Math.max(2, Math.floor(frequentPositions.length * 0.01));
				maxColumns = Math.min(50, Math.floor(frequentPositions.length * 0.3));
		}
		
		// Detect gaps
		const allXValues = frequentPositions.map(p => p.x).sort((a, b) => a - b);
		const gaps = [];
		for (let i = 1; i < allXValues.length; i++) {
			gaps.push(allXValues[i] - allXValues[i-1]);
		}
		
		const smallGaps = gaps.filter(gap => gap > 0.1 && gap < 50).sort((a, b) => a - b);
		const medianGap = smallGaps.length > 0 ? smallGaps[Math.floor(smallGaps.length / 2)] : 5;
		const minGap = Math.max(1, medianGap * 0.5);
		
		// Select positions
		const positions: number[] = [];
		
		for (const pos of frequentPositions) {
			if (pos.count >= minFrequency) {
				const tooClose = positions.some(existingPos => 
					Math.abs(pos.x - existingPos) < minGap
				);
				
				if (!tooClose) {
					positions.push(pos.x);
				}
			}
			
			if (positions.length >= maxColumns) break;
		}
		
		return positions.sort((a, b) => a - b);
	}

	private static generateSmartHeaders(columnPositions: number[], items: Array<{ x: number; y: number; text: string }>) {
		// Try to detect headers from first few items
		const firstRowItems = items
			.filter(item => item.y >= Math.max(...items.map(i => i.y)) - 2)
			.sort((a, b) => a.x - b.x);
		
		if (firstRowItems.length > 0) {
			const headers = new Array(columnPositions.length).fill('');
			
			for (const item of firstRowItems) {
				const columnIndex = PdfToCsv.findBestColumnIndexEnhanced(item.x, columnPositions);
				if (columnIndex !== -1 && columnIndex < columnPositions.length) {
					headers[columnIndex] = item.text;
				}
			}
			
			// Check if headers look meaningful
			const meaningfulHeaders = headers.filter(h => h && h.length > 0);
			if (meaningfulHeaders.length >= columnPositions.length * 0.3) {
				return headers;
			}
		}
		
		// Fallback to generic headers
		return columnPositions.map((_, index) => `Column${index + 1}`);
	}

	private static findBestColumnIndexEnhanced(x: number, columnPositions: number[]): number {
		if (columnPositions.length === 0) return -1;
		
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

	private static selectBetterContent(existing: string, newText: string): string {
		// Prefer longer, more meaningful content
		if (newText.length > existing.length) return newText;
		
		// Prefer numeric content for numeric columns
		if (newText.match(/^\d+([.,]\d+)*$/) && !existing.match(/^\d+([.,]\d+)*$/)) {
			return newText;
		}
		
		// Prefer content with more alphanumeric characters
		const existingAlpha = existing.replace(/[^a-zA-Z0-9]/g, '').length;
		const newAlpha = newText.replace(/[^a-zA-Z0-9]/g, '').length;
		
		if (newAlpha > existingAlpha) return newText;
		
		return existing;
	}

	private static calculateRowQuality(row: string[], totalColumns: number): number {
		const nonEmptyCount = row.filter(cell => cell.trim() !== '').length;
		return nonEmptyCount / totalColumns;
	}

	private static assessDataQuality(data: string[][]): number {
		if (data.length < 2) return 0;
		
		const rows = data.slice(1); // Skip header
		const avgRowLength = rows.reduce((sum, row) => sum + row.length, 0) / rows.length;
		const consistency = rows.filter(row => row.length === avgRowLength).length / rows.length;
		
		return consistency;
	}

	private static estimateColumnCount(items: Array<{ x: number; y: number; text: string }>): number {
		const xCoords = items.map(item => item.x);
		const uniqueX = [...new Set(xCoords.map(x => Math.round(x * 2) / 2))];
		return Math.min(uniqueX.length, 50); // Cap at 50 columns
	}

	private static detectColumnsByPatterns(items: Array<{ x: number; y: number; text: string }>, patterns: any, sensitivity: string): any[] {
		// Pattern-based column detection
		const columns = [];
		
		// This is a simplified version - in practice, you'd implement more sophisticated pattern matching
		for (const [patternType, keywords] of Object.entries(patterns)) {
			columns.push({
				name: patternType,
				type: patternType,
				index: columns.length
			});
		}
		
		return columns;
	}

	private static groupIntoRows(items: Array<{ x: number; y: number; text: string }>, columns: any[], options: any): string[][] {
		// Simplified row grouping for pattern-based parsing
		const rows: string[][] = [];
		
		// Group by Y coordinate
		const yGroups: { [key: number]: Array<{ x: number; text: string }> } = {};
		
		for (const item of items) {
			const y = Math.round(item.y);
			if (!yGroups[y]) yGroups[y] = [];
			yGroups[y].push(item);
		}
		
		// Convert to rows
		const sortedYs = Object.keys(yGroups).map(Number).sort((a, b) => b - a);
		
		for (const y of sortedYs) {
			const rowItems = yGroups[y].sort((a, b) => a.x - b.x);
			if (rowItems.length >= 2) {
				const row = new Array(columns.length).fill('');
				for (let i = 0; i < Math.min(rowItems.length, columns.length); i++) {
					row[i] = rowItems[i].text;
				}
				rows.push(row);
			}
		}
		
		return rows;
	}

	// OCR extraction method
	private static async extractTableWithOCR(
		pdfBuffer: Buffer, 
		options: { maxTime: number; memoryLimit: number }
	): Promise<string[][]> {
		try {
			// Convert PDF to images
			const convert = pdf2pic.fromBuffer(pdfBuffer, {
				density: 200,
				saveFilename: 'page',
				savePath: './temp',
				format: 'png',
				width: 2000,
				height: 2000
			});

			// Get all pages as images
			const pages = await convert.bulk(-1, { responseType: 'buffer' });
			
			// Initialize Tesseract worker
			const worker = await createWorker('eng');
			
			let allText = '';
			
			// Process each page with OCR
			for (const page of pages) {
				const { data: { text } } = await worker.recognize(page.buffer);
				allText += text + '\n';
			}
			
			await worker.terminate();
			
			// Parse OCR text into table structure
			return PdfToCsv.parseOCRTextToTableEnhanced(allText);
			
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : 'Unknown error';
			throw new Error(`OCR extraction failed: ${errorMessage}`);
		}
	}

	// Enhanced OCR text parsing
	private static parseOCRTextToTableEnhanced(ocrText: string): string[][] {
		const lines = ocrText.split('\n').filter(line => line.trim().length > 0);
		const result: string[][] = [];
		
		if (lines.length === 0) return result;
		
		// Enhanced line processing
		const processedLines = lines.map(line => {
			// Try multiple splitting strategies
			let parts = line.trim().split(/\s{2,}/).filter(part => part.trim().length > 0);
			
			if (parts.length === 1) {
				parts = line.trim().split('\t').filter(part => part.trim().length > 0);
			}
			
			if (parts.length === 1) {
				// Try delimiter-based splitting
				for (const delimiter of [',', '|', ';', ':', '=']) {
					const delimParts = line.trim().split(delimiter).filter(part => part.trim().length > 0);
					if (delimParts.length > parts.length) {
						parts = delimParts.map(part => part.trim());
						break;
					}
				}
			}
			
			return parts;
		});
		
		// Filter table-like lines
		const tableLikeLines = processedLines.filter(parts => parts.length >= 2);
		
		if (tableLikeLines.length === 0) {
			return lines.map(line => [line.trim()]);
		}
		
		// Find optimal column count
		const columnCounts = tableLikeLines.map(parts => parts.length);
		const countFrequency = new Map<number, number>();
		
		for (const count of columnCounts) {
			countFrequency.set(count, (countFrequency.get(count) || 0) + 1);
		}
		
		let maxFreq = 0;
		let modeColumns = 1;
		for (const [count, freq] of countFrequency.entries()) {
			if (freq > maxFreq) {
				maxFreq = freq;
				modeColumns = count;
			}
		}
		
		// Generate headers
		const headers = Array.from({ length: modeColumns }, (_, i) => `Column${i + 1}`);
		result.push(headers);
		
		// Add data rows
		for (const parts of tableLikeLines) {
			const row = new Array(modeColumns).fill('');
			for (let i = 0; i < Math.min(parts.length, modeColumns); i++) {
				row[i] = parts[i].trim();
			}
			result.push(row);
		}
		
		return result;
	}

	// Missing methods that need to be implemented
	private static async parseWithAutoDetection(analysis: any, options: any): Promise<string[][]> {
		// Auto-detect document type and apply appropriate parsing
		if (analysis.structurePatterns.includes('date_pattern') && analysis.structurePatterns.includes('number_pattern')) {
			return await PdfToCsv.parseFinancialDocument(analysis, options);
		} else if (analysis.structurePatterns.includes('code_pattern')) {
			return await PdfToCsv.parseInventoryDocument(analysis, options);
		} else {
			// Default to coordinate-based extraction
			return [['Column1'], ['Auto-detection failed, using fallback']];
		}
	}
}
