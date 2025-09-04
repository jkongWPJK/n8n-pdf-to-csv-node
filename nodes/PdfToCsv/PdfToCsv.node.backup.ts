
import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeOperationError,
	NodeConnectionType,
} from 'n8n-workflow';

import * as Papa from 'papaparse';
import * as XLSX from 'xlsx';
const pdfreader = require('pdfreader');
const { createWorker } = require('tesseract.js');
const pdf2pic = require('pdf2pic');

// Performance monitoring and resource management interfaces
interface PerformanceMetrics {
	startTime: number;
	memoryUsage: { rss: number; heapUsed: number; heapTotal: number; external: number; arrayBuffers: number };
	processingTime?: number;
	memoryPeak?: number;
	operationType: string;
}

interface ProcessingOptions {
	timeout: number;
	memoryLimit: number;
	enableStreaming: boolean;
	ocrWorkerPoolSize: number;
}

// OCR Worker Pool for reusable workers
class OCRWorkerPool {
	private static instance: OCRWorkerPool;
	private workers: any[] = [];
	private busyWorkers = new Set<any>();
	private maxWorkers: number = 2;

	static getInstance(): OCRWorkerPool {
		if (!OCRWorkerPool.instance) {
			OCRWorkerPool.instance = new OCRWorkerPool();
		}
		return OCRWorkerPool.instance;
	}

	async initialize(poolSize: number): Promise<void> {
		this.maxWorkers = poolSize;
		// Initialize workers lazily
	}

	async getWorker(): Promise<any> {
		// Find available worker or create new one
		const availableWorker = this.workers.find(w => !this.busyWorkers.has(w));
		if (availableWorker) {
			this.busyWorkers.add(availableWorker);
			return availableWorker;
		}

		// Create new worker if under limit
		if (this.workers.length < this.maxWorkers) {
			const worker = await createWorker('eng');
			this.workers.push(worker);
			this.busyWorkers.add(worker);
			return worker;
		}

		// Wait for available worker
		return new Promise((resolve) => {
			const checkAvailable = () => {
				const available = this.workers.find(w => !this.busyWorkers.has(w));
				if (available) {
					this.busyWorkers.add(available);
					resolve(available);
				} else {
					setTimeout(checkAvailable, 100);
				}
			};
			checkAvailable();
		});
	}

	releaseWorker(worker: any): void {
		this.busyWorkers.delete(worker);
	}

	async cleanup(): Promise<void> {
		await Promise.all(this.workers.map(worker => worker.terminate()));
		this.workers = [];
		this.busyWorkers.clear();
	}
}

export class PdfToCsv implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PDF to CSV',
		name: 'pdfToCsv',
		icon: 'file:pdf-to-csv.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Convert PDF documents to CSV format while preserving original table structure',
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
						description: 'PDF file from binary data',
					},
					{
						name: 'URL',
						value: 'url',
						description: 'PDF file from URL',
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
			{
				displayName: 'Advanced Options',
				name: 'advancedOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Processing Timeout (seconds)',
						name: 'timeout',
						type: 'number',
						default: 300,
						description: 'Maximum time to spend processing (0 = no timeout)',
					},
					{
						displayName: 'Memory Limit (MB)',
						name: 'memoryLimit',
						type: 'number',
						default: 512,
						description: 'Maximum memory usage for processing',
					},
					{
						displayName: 'Enable Streaming',
						name: 'enableStreaming',
						type: 'boolean',
						default: true,
						description: 'Use streaming processing for large files',
					},
					{
						displayName: 'OCR Worker Pool Size',
						name: 'ocrWorkerPoolSize',
						type: 'number',
						default: 2,
						description: 'Number of OCR workers for parallel processing',
					},
				],
			},
		],
	};

	// Performance monitoring utilities
	private static createPerformanceMetrics(operationType: string): PerformanceMetrics {
		return {
			startTime: Date.now(),
			memoryUsage: process.memoryUsage(),
			operationType,
		};
	}

	private static updatePerformanceMetrics(metrics: PerformanceMetrics): void {
		metrics.processingTime = Date.now() - metrics.startTime;
		const currentMemory = process.memoryUsage();
		metrics.memoryPeak = Math.max(
			metrics.memoryUsage.heapUsed,
			currentMemory.heapUsed
		);
	}

	private static checkMemoryLimit(memoryLimitMB: number): void {
		const currentMemory = process.memoryUsage();
		const memoryLimitBytes = memoryLimitMB * 1024 * 1024;
		if (currentMemory.heapUsed > memoryLimitBytes) {
			throw new Error(`Memory limit exceeded: ${Math.round(currentMemory.heapUsed / 1024 / 1024)}MB > ${memoryLimitMB}MB`);
		}
	}

	private static async withTimeout<T>(
		promise: Promise<T>,
		timeoutMs: number,
		operationName: string
	): Promise<T> {
		if (timeoutMs <= 0) return promise;

		return Promise.race([
			promise,
			new Promise<T>((_, reject) =>
				setTimeout(() => reject(new Error(`Operation ${operationName} timed out after ${timeoutMs}ms`)), timeoutMs)
			),
		]);
	}

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			const metrics = PdfToCsv.createPerformanceMetrics('pdf_conversion');
			
			try {
				const inputType = this.getNodeParameter('inputType', i) as string;
				const outputFormat = this.getNodeParameter('outputFormat', i) as string;
				const csvDelimiter = this.getNodeParameter('csvDelimiter', i) as string;
				const includeHeaders = this.getNodeParameter('includeHeaders', i) as boolean;
				const parsingMethod = this.getNodeParameter('parsingMethod', i) as string;
				
				// Get advanced options with defaults
				const advancedOptions = this.getNodeParameter('advancedOptions', i, {}) as any;
				const processingOptions: ProcessingOptions = {
					timeout: (advancedOptions.timeout || 300) * 1000, // Convert to milliseconds
					memoryLimit: advancedOptions.memoryLimit || 512,
					enableStreaming: advancedOptions.enableStreaming !== false,
					ocrWorkerPoolSize: advancedOptions.ocrWorkerPoolSize || 2,
				};

				// Initialize OCR worker pool
				await OCRWorkerPool.getInstance().initialize(processingOptions.ocrWorkerPoolSize);

				let pdfBuffer: Buffer;

				// Get PDF data with timeout and memory monitoring
				PdfToCsv.checkMemoryLimit(processingOptions.memoryLimit);
				
				if (inputType === 'binaryData') {
					const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
					pdfBuffer = await PdfToCsv.withTimeout(
						this.helpers.getBinaryDataBuffer(i, binaryPropertyName),
						processingOptions.timeout,
						'binary_data_fetch'
					);
				} else {
					const pdfUrl = this.getNodeParameter('pdfUrl', i) as string;
					const response = await PdfToCsv.withTimeout(
						this.helpers.httpRequest({
							method: 'GET',
							url: pdfUrl,
							encoding: 'arraybuffer',
							returnFullResponse: true,
						}),
						processingOptions.timeout,
						'url_fetch'
					);
					pdfBuffer = Buffer.from(response.body);
				}

				// Check memory usage after PDF loading
				PdfToCsv.checkMemoryLimit(processingOptions.memoryLimit);

				// Extract table data using selected parsing method with performance optimizations
				let csvData: string[][];
				
				switch (parsingMethod) {
					case 'coordinate':
						csvData = await PdfToCsv.withTimeout(
							PdfToCsv.extractTableWithPDFReaderOptimized(pdfBuffer, processingOptions),
							processingOptions.timeout,
							'coordinate_extraction'
						);
						break;
					case 'ocr':
						csvData = await PdfToCsv.withTimeout(
							PdfToCsv.extractTableWithOCROptimized(pdfBuffer, processingOptions),
							processingOptions.timeout,
							'ocr_extraction'
						);
						break;
					case 'auto':
					default:
						// Try coordinate-based first, fallback to OCR if it fails or returns poor results
						try {
							csvData = await PdfToCsv.withTimeout(
								PdfToCsv.extractTableWithPDFReaderOptimized(pdfBuffer, processingOptions),
								processingOptions.timeout / 2, // Use half timeout for first attempt
								'coordinate_extraction_auto'
							);
							// Check if coordinate extraction was successful
							if (csvData.length < 2 || (csvData.length > 0 && csvData[0].length < 2)) {
								throw new Error('Coordinate extraction returned insufficient data');
							}
						} catch (coordinateError) {
							console.log('Coordinate extraction failed, falling back to OCR...');
							csvData = await PdfToCsv.withTimeout(
								PdfToCsv.extractTableWithOCROptimized(pdfBuffer, processingOptions),
								processingOptions.timeout / 2, // Use remaining timeout
								'ocr_extraction_fallback'
							);
						}
						break;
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
									maxWidth = Math.max(maxWidth, Math.min(cellLength + 2, 50));
								}
							}
							colWidths.push({ wch: maxWidth });
						}
						worksheet['!cols'] = colWidths;
						
						XLSX.utils.book_append_sheet(workbook, worksheet, 'PDF Data');
						
						const excelBuffer = XLSX.write(workbook, { 
							type: 'buffer', 
							bookType: 'xlsx' 
						});
						
						binaryData = {
							data: excelBuffer.toString('base64'),
							mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							fileName: 'converted.xlsx',
						};
						result = { 
							message: 'PDF converted to Excel successfully',
							rows: csvData.length,
							columns: csvData.length > 0 ? csvData[0].length : 0
						};
						break;
					}
				}

				// Update performance metrics
				PdfToCsv.updatePerformanceMetrics(metrics);

				const executionData: INodeExecutionData = {
					json: {
						...result,
						// Add performance metrics to output
						_performance: {
							processingTimeMs: metrics.processingTime,
							memoryUsageMB: Math.round((metrics.memoryPeak || 0) / 1024 / 1024),
							operationType: metrics.operationType,
						},
					},
				};

				if (binaryData) {
					executionData.binary = { data: binaryData };
				}

				returnData.push(executionData);
			} catch (error) {
				// Update metrics even on error
				PdfToCsv.updatePerformanceMetrics(metrics);
				
				// Cleanup resources on error
				try {
					await OCRWorkerPool.getInstance().cleanup();
				} catch (cleanupError) {
					// Ignore cleanup errors
				}

				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: (error as Error).message,
							_performance: {
								processingTimeMs: metrics.processingTime,
								memoryUsageMB: Math.round((metrics.memoryPeak || 0) / 1024 / 1024),
								operationType: metrics.operationType,
								failed: true,
							},
						},
						pairedItem: {
							item: i,
						},
					});
					continue;
				}
				throw new NodeOperationError(this.getNode(), error as Error, {
					itemIndex: i,
				});
			}
		}

		return [returnData];
	}

	// Optimized coordinate processing with spatial indexing and early termination
	private static async extractTableWithPDFReaderOptimized(
		pdfBuffer: Buffer,
		options: ProcessingOptions
	): Promise<string[][]> {
		return new Promise((resolve, reject) => {
			const pageItems: Array<{ x: number; y: number; text: string }> = [];
			let processedItems = 0;
			const maxItems = 50000; // Early termination for very large documents
			
			new (pdfreader as any).PdfReader().parseBuffer(pdfBuffer, (err: any, item: any) => {
				if (err) {
					reject(err);
					return;
				}
				
				if (!item) {
					// End of file - process collected data with optimizations
					try {
						const result = PdfToCsv.processCoordinateBasedDataOptimized(pageItems, options);
						resolve(result);
					} catch (processErr) {
						reject(processErr);
					}
					return;
				}
				
				if (item.text) {
					processedItems++;
					
					// Early termination for very large documents
					if (processedItems > maxItems) {
						console.warn(`Truncating PDF processing at ${maxItems} items for performance`);
						const result = PdfToCsv.processCoordinateBasedDataOptimized(pageItems, options);
						resolve(result);
						return;
					}
					
					// Memory check periodically
					if (processedItems % 1000 === 0) {
						PdfToCsv.checkMemoryLimit(options.memoryLimit);
					}
					
					pageItems.push({
						x: Math.round(item.x * 10) / 10,
						y: Math.round(item.y * 10) / 10,
						text: item.text.trim()
					});
				}
			});
		});
	}

	// Legacy method for backward compatibility
	private static async extractTableWithPDFReader(pdfBuffer: Buffer): Promise<string[][]> {
		return new Promise((resolve, reject) => {
			const rows: { [key: number]: Array<{ x: number; text: string }> } = {};
			let pageItems: Array<{ x: number; y: number; text: string }> = [];
			
			new (pdfreader as any).PdfReader().parseBuffer(pdfBuffer, (err: any, item: any) => {
				if (err) {
					reject(err);
					return;
				}
				
				if (!item) {
					// End of file - process collected data
					try {
						const result = PdfToCsv.processCoordinateBasedData(pageItems);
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
	
	// Optimized coordinate processing with O(n log n) complexity and spatial indexing
	private static processCoordinateBasedDataOptimized(
		items: Array<{ x: number; y: number; text: string }>,
		options: ProcessingOptions
	): string[][] {
		const result: string[][] = [];
		
		if (items.length === 0) return result;

		// Optimized filtering with compiled regex
		const noiseRegex = /^[^\w\d]+$/;
		const filteredItems = items.filter(item => {
			const text = item.text.trim();
			return text.length > 1 && !noiseRegex.test(text);
		});
		
		if (filteredItems.length === 0) return result;

		// Early quality assessment
		const qualityScore = PdfToCsv.assessDataQuality(filteredItems);
		if (qualityScore < 0.3) {
			console.warn('Low quality data detected, using simplified processing');
			return PdfToCsv.processLowQualityData(filteredItems);
		}

		// Spatial indexing for Y coordinates (rows)
		const yCoordIndex = new Map<number, Array<{ x: number; text: string }>>();
		const yTolerance = PdfToCsv.calculateOptimalTolerance(filteredItems);
		
		// Group items by Y coordinate with spatial indexing (O(n log n) instead of O(n²))
		const sortedByY = [...filteredItems].sort((a, b) => b.y - a.y); // Sort once
		
		for (const item of sortedByY) {
			const roundedY = Math.round(item.y / yTolerance) * yTolerance;
			
			if (!yCoordIndex.has(roundedY)) {
				yCoordIndex.set(roundedY, []);
			}
			yCoordIndex.get(roundedY)!.push({ x: item.x, text: item.text });
		}

		// Efficient column detection using frequency map
		const columnPositions = PdfToCsv.detectColumnPositionsOptimized(filteredItems);
		
		if (columnPositions.length === 0) {
			return [['Column1'], ...filteredItems.map(item => [item.text])];
		}

		// Generate headers
		const headers = columnPositions.map((_, index) => `Column${index + 1}`);
		result.push(headers);

		// Process rows with optimized column assignment
		const sortedYCoords = Array.from(yCoordIndex.keys()).sort((a, b) => b - a);
		
		for (const y of sortedYCoords) {
			const rowItems = yCoordIndex.get(y)!.sort((a, b) => a.x - b.x);
			
			// Skip sparse rows early
			if (rowItems.length < Math.max(1, columnPositions.length * 0.1)) continue;
			
			const row = new Array(columnPositions.length).fill('');
			
			// Optimized column assignment using binary search
			for (const item of rowItems) {
				const columnIndex = PdfToCsv.findBestColumnIndexOptimized(item.x, columnPositions);
				if (columnIndex !== -1 && !row[columnIndex]) {
					row[columnIndex] = item.text;
				}
			}
			
			// Quality filter for rows
			const nonEmptyCount = row.filter(cell => cell.trim()).length;
			if (nonEmptyCount >= Math.max(1, columnPositions.length * 0.15)) {
				result.push(row);
			}
		}

		return result;
	}

	// Helper methods for optimized processing
	private static assessDataQuality(items: Array<{ x: number; y: number; text: string }>): number {
		if (items.length < 10) return 0.1;
		
		const textLengthAvg = items.reduce((sum, item) => sum + item.text.length, 0) / items.length;
		const coordinateVariance = PdfToCsv.calculateCoordinateVariance(items);
		const duplicateRatio = PdfToCsv.calculateDuplicateRatio(items);
		
		// Combine metrics for quality score
		let score = 0.5;
		if (textLengthAvg > 3) score += 0.2;
		if (coordinateVariance > 100) score += 0.2;
		if (duplicateRatio < 0.8) score += 0.1;
		
		return Math.min(1.0, score);
	}

	private static calculateOptimalTolerance(items: Array<{ x: number; y: number; text: string }>): number {
		const yCoords = items.map(item => item.y);
		yCoords.sort((a, b) => a - b);
		
		const gaps: number[] = [];
		for (let i = 1; i < yCoords.length; i++) {
			const gap = yCoords[i] - yCoords[i-1];
			if (gap > 0.1 && gap < 10) gaps.push(gap);
		}
		
		if (gaps.length === 0) return 0.5;
		
		gaps.sort((a, b) => a - b);
		const median = gaps[Math.floor(gaps.length / 2)];
		return Math.max(0.3, median * 0.4);
	}

	private static processLowQualityData(items: Array<{ x: number; y: number; text: string }>): string[][] {
		// Simple fallback for low-quality data
		return [
			['Column1'],
			...items.slice(0, 1000).map(item => [item.text]) // Limit for performance
		];
	}

	private static calculateCoordinateVariance(items: Array<{ x: number; y: number; text: string }>): number {
		const xCoords = items.map(item => item.x);
		const mean = xCoords.reduce((sum, x) => sum + x, 0) / xCoords.length;
		const variance = xCoords.reduce((sum, x) => sum + Math.pow(x - mean, 2), 0) / xCoords.length;
		return variance;
	}

	private static calculateDuplicateRatio(items: Array<{ x: number; y: number; text: string }>): number {
		const textSet = new Set(items.map(item => item.text));
		return textSet.size / items.length;
	}

	// Legacy method for backward compatibility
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
		
		// Second pass: group items by Y coordinate with improved clustering
		for (const item of filteredItems) {
			let foundGroup = false;
			
			// Find existing row group with similar Y coordinate
			for (const existingY of Object.keys(rowGroups).map(Number)) {
				if (Math.abs(item.y - existingY) <= yTolerance) {
					rowGroups[existingY].push({ x: item.x, text: item.text });
					foundGroup = true;
					break;
				}
			}
			
			// Create new row group if none found
			if (!foundGroup) {
				rowGroups[item.y] = [{ x: item.x, text: item.text }];
			}
		}
		
		// Sort rows by Y coordinate (top to bottom in PDF coordinates)
		const sortedYCoords = Object.keys(rowGroups)
			.map(Number)
			.sort((a, b) => b - a); // PDF Y coordinates are bottom-up
		
		// Determine column positions by analyzing X coordinates across all rows
		const allXCoords = filteredItems.map(item => item.x).sort((a, b) => a - b);
		const columnPositions = PdfToCsv.detectColumnPositions(allXCoords);
		

		
		// Generate headers based on detected columns
		const headers = columnPositions.map((_, index) => `Column${index + 1}`);
		result.push(headers);
		
		// Process each row with improved column assignment
		let processedRowCount = 0;
		for (const y of sortedYCoords) {
			const rowItems = rowGroups[y].sort((a, b) => a.x - b.x);
			
			// Skip rows that don't look like data
			if (rowItems.length < 2) continue;
			
			// Create row array
			const row = new Array(columnPositions.length).fill('');
			
			// Assign items to columns with improved logic
			for (const item of rowItems) {
				const columnIndex = PdfToCsv.findBestColumnIndex(item.x, columnPositions);
				if (columnIndex !== -1 && columnIndex < columnPositions.length) {
					// Instead of concatenating, prioritize the most relevant content
					if (!row[columnIndex]) {
						row[columnIndex] = item.text;
					} else {
						// If column already has content, check if new content is more relevant
						const existing = row[columnIndex];
						const newText = item.text;
						
						// Prefer longer, more meaningful content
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
	
	// Optimized column detection with O(n log n) complexity
	private static detectColumnPositionsOptimized(items: Array<{ x: number; y: number; text: string }>): number[] {
		if (items.length === 0) return [];
		
		// Extract and sort X coordinates once
		const xCoords = items.map(item => item.x);
		const uniqueXCoords = [...new Set(xCoords)].sort((a, b) => a - b);
		
		if (uniqueXCoords.length < 2) return [uniqueXCoords[0] || 0];
		
		// Frequency analysis with Map for O(1) lookups
		const xFrequency = new Map<number, number>();
		for (const x of xCoords) {
			const roundedX = Math.round(x * 2) / 2;
			xFrequency.set(roundedX, (xFrequency.get(roundedX) || 0) + 1);
		}
		
		// Convert to array and sort by frequency
		const frequentPositions = Array.from(xFrequency.entries())
			.map(([x, count]) => ({ x, count }))
			.sort((a, b) => b.count - a.count);
		
		// Dynamic gap detection
		const gaps = [];
		for (let i = 1; i < uniqueXCoords.length; i++) {
			gaps.push(uniqueXCoords[i] - uniqueXCoords[i-1]);
		}
		
		const medianGap = gaps.length > 0 ? 
			gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 5;
		const minGap = Math.max(2, medianGap * 0.6);
		
		// Select positions with frequency and spacing constraints
		const positions: number[] = [];
		const minFrequency = Math.max(2, Math.floor(frequentPositions.length * 0.02));
		const maxColumns = Math.min(20, frequentPositions.length);
		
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

	// Optimized binary search for column assignment
	private static findBestColumnIndexOptimized(x: number, columnPositions: number[]): number {
		if (columnPositions.length === 0) return -1;
		if (columnPositions.length === 1) return 0;
		
		let left = 0;
		let right = columnPositions.length - 1;
		let bestIndex = 0;
		let minDistance = Math.abs(x - columnPositions[0]);
		
		while (left <= right) {
			const mid = Math.floor((left + right) / 2);
			const distance = Math.abs(x - columnPositions[mid]);
			
			if (distance < minDistance) {
				minDistance = distance;
				bestIndex = mid;
			}
			
			if (x < columnPositions[mid]) {
				right = mid - 1;
			} else {
				left = mid + 1;
			}
		}
		
		return bestIndex;
	}

	// Legacy column detection for backward compatibility
	private static detectColumnPositions(sortedXCoords: number[]): number[] {
		if (sortedXCoords.length === 0) return [];
		
		// Remove duplicates and create frequency map
		const xFrequency: { [key: number]: number } = {};
		for (const x of sortedXCoords) {
			const roundedX = Math.round(x * 2) / 2; // Round to nearest 0.5 for clustering
			xFrequency[roundedX] = (xFrequency[roundedX] || 0) + 1;
		}
		
		// Get X coordinates sorted by frequency (most common positions first)
		const frequentPositions = Object.entries(xFrequency)
			.map(([x, count]) => ({ x: parseFloat(x), count }))
			.sort((a, b) => b.count - a.count);
		
		// Use dynamic gap detection based on data distribution
		const allXValues = frequentPositions.map(p => p.x).sort((a, b) => a - b);
		const gaps: number[] = [];
		for (let i = 1; i < allXValues.length; i++) {
			gaps.push(allXValues[i] - allXValues[i-1]);
		}
		
		// Find typical gap size (median of smaller gaps)
		const smallGaps = gaps.filter(gap => gap > 0.1 && gap < 50).sort((a, b) => a - b);
		const medianGap = smallGaps.length > 0 ? smallGaps[Math.floor(smallGaps.length / 2)] : 5;
		const minGap = Math.max(2, medianGap * 0.6); // Adaptive minimum gap
		
		// Select column positions using frequency and gap analysis
		const positions: number[] = [];
		
		// Adaptive threshold based on data size
		const minFrequency = Math.max(2, Math.floor(frequentPositions.length * 0.01)); // At least 1% of positions
		const maxColumns = Math.min(50, Math.floor(frequentPositions.length * 0.3)); // Up to 30% of unique positions
		
		for (const pos of frequentPositions) {
			// Only add if it has reasonable frequency and proper spacing
			if (pos.count >= minFrequency) {
				const tooClose = positions.some(existingPos => 
					Math.abs(pos.x - existingPos) < minGap
				);
				
				if (!tooClose) {
					positions.push(pos.x);
				}
			}
			
			// Stop when we have enough columns or frequency drops significantly
			if (positions.length >= maxColumns || 
				(positions.length >= 5 && pos.count < frequentPositions[0].count * 0.05)) {
				break;
			}
		}
		
		// Sort positions left to right
		return positions.sort((a, b) => a - b);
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

	// Optimized OCR processing with worker pooling and parallel page processing
	private static async extractTableWithOCROptimized(
		pdfBuffer: Buffer,
		options: ProcessingOptions
	): Promise<string[][]> {
		const workerPool = OCRWorkerPool.getInstance();
		
		try {
			// Convert PDF to images with optimized settings
			const convert = (pdf2pic as any).fromBuffer(pdfBuffer, {
				density: 150, // Reduced from 200 for performance
				saveFilename: 'page',
				savePath: './temp',
				format: 'png',
				width: 1500, // Reduced from 2000 for performance
				height: 1500,
			});

			// Get all pages as images
			const pages = await convert.bulk(-1, { responseType: 'buffer' });
			
			// Limit pages for performance
			const maxPages = 50;
			const limitedPages = pages.slice(0, maxPages);
			
			if (pages.length > maxPages) {
				console.warn(`Processing limited to ${maxPages} pages for performance`);
			}

			// Parallel OCR processing with worker pool
			const ocrPromises = limitedPages.map(async (page: any, index: number) => {
				const worker = await workerPool.getWorker();
				
				try {
					// Memory check
					if (index % 10 === 0) {
						PdfToCsv.checkMemoryLimit(options.memoryLimit);
					}
					
					const { data: { text } } = await worker.recognize(page.buffer);
					return { pageIndex: index, text };
				} finally {
					workerPool.releaseWorker(worker);
				}
			});

			// Process pages in batches to control memory usage
			const batchSize = Math.max(2, options.ocrWorkerPoolSize);
			const results: Array<{ pageIndex: number; text: string }> = [];
			
			for (let i = 0; i < ocrPromises.length; i += batchSize) {
				const batch = ocrPromises.slice(i, i + batchSize);
				const batchResults = await Promise.all(batch);
				results.push(...batchResults);
				
				// Allow garbage collection between batches
				if (global.gc) {
					global.gc();
				}
			}
			
			// Combine results in order
			results.sort((a, b) => a.pageIndex - b.pageIndex);
			const allText = results.map(r => r.text).join('\n');
			
			// Parse OCR text into table structure with optimization
			return PdfToCsv.parseOCRTextToTableOptimized(allText);
			
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : 'Unknown error';
			throw new Error(`OCR extraction failed: ${errorMessage}`);
		}
	}

	// Optimized OCR text parsing
	private static parseOCRTextToTableOptimized(ocrText: string): string[][] {
		const lines = ocrText.split('\n').filter(line => line.trim().length > 0);
		const result: string[][] = [];
		
		if (lines.length === 0) return result;
		
		// Limit lines for performance
		const maxLines = 5000;
		const limitedLines = lines.slice(0, maxLines);
		
		if (lines.length > maxLines) {
			console.warn(`OCR processing limited to ${maxLines} lines for performance`);
		}

		// Optimized line processing with compiled regex
		const multiSpaceRegex = /\s{2,}/;
		const tabRegex = /\t/;
		const delimiterRegex = /[,|;]/;
		
		const processedLines = limitedLines.map(line => {
			// Try multiple splitting strategies efficiently
			let parts = line.trim().split(multiSpaceRegex).filter(part => part.trim().length > 0);
			
			if (parts.length === 1) {
				parts = line.trim().split(tabRegex).filter(part => part.trim().length > 0);
				
				if (parts.length === 1) {
					// Try delimiter-based splitting
					for (const delimiter of [',', '|', ';']) {
						const delimParts = line.trim().split(delimiter).filter(part => part.trim().length > 0);
						if (delimParts.length > parts.length) {
							parts = delimParts.map(part => part.trim());
							break;
						}
					}
				}
			}
			
			return parts;
		});

		// Filter table-like lines
		const tableLikeLines = processedLines.filter(parts => parts.length >= 2);
		
		if (tableLikeLines.length === 0) {
			return [['Column1'], ...limitedLines.slice(0, 100).map(line => [line.trim()])];
		}

		// Find optimal column count using frequency analysis
		const columnCounts = tableLikeLines.map(parts => parts.length);
		const countFrequency = new Map<number, number>();
		
		for (const count of columnCounts) {
			countFrequency.set(count, (countFrequency.get(count) || 0) + 1);
		}
		
		// Get most frequent column count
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

		// Add data rows with normalization
		for (const parts of tableLikeLines) {
			const row = new Array(modeColumns).fill('');
			for (let i = 0; i < Math.min(parts.length, modeColumns); i++) {
				row[i] = parts[i];
			}
			result.push(row);
		}

		return result;
	}

	// Legacy OCR method for backward compatibility  
	private static async extractTableWithOCR(pdfBuffer: Buffer): Promise<string[][]> {
		try {
			// Convert PDF to images
			const convert = (pdf2pic as any).fromBuffer(pdfBuffer, {
				density: 200, // DPI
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
			return PdfToCsv.parseOCRTextToTable(allText);
			
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : 'Unknown error';
			throw new Error(`OCR extraction failed: ${errorMessage}`);
		}
	}

	// Parse OCR text into table structure
	private static parseOCRTextToTable(ocrText: string): string[][] {
		const lines = ocrText.split('\n').filter(line => line.trim().length > 0);
		const result: string[][] = [];
		
		if (lines.length === 0) return result;
		
		// Analyze line patterns to detect table structure
		const processedLines = lines.map(line => {
			// Split by multiple spaces (common table separator in OCR)
			const parts = line.trim().split(/\s{2,}/).filter(part => part.trim().length > 0);
			
			// Also try splitting by tabs
			if (parts.length === 1) {
				const tabParts = line.trim().split('\t').filter(part => part.trim().length > 0);
				if (tabParts.length > parts.length) {
					return tabParts;
				}
			}
			
			// Try splitting by common delimiters if no clear spacing
			if (parts.length === 1) {
				const delimiters = [',', '|', ';'];
				for (const delimiter of delimiters) {
					const delimParts = line.trim().split(delimiter).filter(part => part.trim().length > 0);
					if (delimParts.length > 1) {
						return delimParts.map(part => part.trim());
					}
				}
			}
			
			return parts;
		});
		
		// Filter out lines that don't look like table rows
		const tableLikeLines = processedLines.filter(parts => parts.length >= 2);
		
		if (tableLikeLines.length === 0) {
			// Fallback: treat each line as a single column
			return lines.map(line => [line.trim()]);
		}
		
		// Find the most common number of columns
		const columnCounts = tableLikeLines.map(parts => parts.length);
		const modeColumns = columnCounts.sort((a, b) => 
			columnCounts.filter(v => v === a).length - columnCounts.filter(v => v === b).length
		).pop() || 1;
		
		// Generate headers
		const headers = Array.from({ length: modeColumns }, (_, i) => `Column${i + 1}`);
		result.push(headers);
		
		// Add data rows, padding or truncating to match column count
		for (const parts of tableLikeLines) {
			const row = new Array(modeColumns).fill('');
			for (let i = 0; i < Math.min(parts.length, modeColumns); i++) {
				row[i] = parts[i].trim();
			}
			result.push(row);
		}
		
		return result;
	}
}
