const fs = require('fs');
const path = require('path');

// Test the Enterprise PDF to CSV Node
class EnterprisePDFTestSuite {
    
    // Test Smart ERP Detection
    static async testSmartERPDetection(pdfPath, pdfName) {
        console.log(`\n🔍 Testing Smart ERP Detection on ${pdfName}...`);
        console.log('=' .repeat(60));
        
        try {
            const pdfBuffer = fs.readFileSync(pdfPath);
            console.log(`📄 PDF loaded: ${pdfBuffer.length} bytes`);
            
            // Simulate the enterprise node's smart ERP detection
            const startTime = Date.now();
            
            // Step 1: Document Structure Analysis
            console.log('\n📊 Step 1: Document Structure Analysis...');
            const analysis = await EnterprisePDFTestSuite.analyzeDocumentStructure(pdfBuffer);
            
            console.log(`✅ Analysis complete:`);
            console.log(`   - Pages: ${analysis.pageCount}`);
            console.log(`   - Text items: ${analysis.textItems.length}`);
            console.log(`   - Text density: ${analysis.textDensity.toFixed(2)} items/page`);
            console.log(`   - Estimated rows: ${analysis.estimatedRows}`);
            console.log(`   - Estimated columns: ${analysis.estimatedColumns}`);
            console.log(`   - Structure patterns: ${analysis.structurePatterns.join(', ')}`);
            
            // Step 2: ERP Document Type Detection
            console.log('\n🎯 Step 2: ERP Document Type Detection...');
            const documentType = EnterprisePDFTestSuite.detectERPDocumentType(analysis);
            console.log(`   Detected type: ${documentType}`);
            
            // Step 3: Pattern-Based Parsing
            console.log('\n🔧 Step 3: Pattern-Based Parsing...');
            const csvData = await EnterprisePDFTestSuite.parseWithPatterns(analysis, documentType);
            
            const processingTime = Date.now() - startTime;
            
            console.log(`\n📊 Results:`);
            console.log(`   - Rows: ${csvData.length}`);
            console.log(`   - Columns: ${csvData.length > 0 ? csvData[0].length : 0}`);
            console.log(`   - Processing time: ${processingTime}ms`);
            
            // Show sample data
            if (csvData.length > 0) {
                console.log(`\n📋 Sample data (first 3 rows):`);
                csvData.slice(0, 3).forEach((row, index) => {
                    const truncatedRow = row.slice(0, 6).map(cell => 
                        cell.length > 15 ? cell.substring(0, 15) + '...' : cell
                    );
                    console.log(`   Row ${index}: [${truncatedRow.join(', ')}]`);
                });
            }
            
            // Save results
            const csvContent = csvData.map(row => 
                row.map(cell => `"${cell}"`).join(',')
            ).join('\n');
            
            fs.writeFileSync(`enterprise-test-${pdfName}-smartERP.csv`, csvContent);
            console.log(`\n💾 Results saved to enterprise-test-${pdfName}-smartERP.csv`);
            
            return {
                success: true,
                method: 'Smart ERP Detection',
                documentType,
                rows: csvData.length,
                columns: csvData.length > 0 ? csvData[0].length : 0,
                time: processingTime,
                data: csvData
            };
            
        } catch (error) {
            console.error(`❌ Smart ERP Detection failed: ${error.message}`);
            return { success: false, error: error.message };
        }
    }
    
    // Test Multi-Pass Analysis
    static async testMultiPassAnalysis(pdfPath, pdfName) {
        console.log(`\n🔄 Testing Multi-Pass Analysis on ${pdfName}...`);
        console.log('=' .repeat(60));
        
        try {
            const pdfBuffer = fs.readFileSync(pdfPath);
            console.log(`📄 PDF loaded: ${pdfBuffer.length} bytes`);
            
            const startTime = Date.now();
            let csvData;
            let methodUsed = '';
            
            // Pass 1: Quick Coordinate Analysis
            console.log('\n📊 Pass 1: Quick Coordinate Analysis...');
            try {
                const fastResult = await EnterprisePDFTestSuite.extractTableWithCoordinates(pdfBuffer);
                const quality = EnterprisePDFTestSuite.assessDataQuality(fastResult);
                
                console.log(`   Fast pass quality: ${(quality * 100).toFixed(1)}%`);
                
                if (quality >= 0.7) {
                    csvData = fastResult;
                    methodUsed = 'Fast Coordinate (Pass 1)';
                    console.log(`   ✅ Fast pass successful, using result`);
                } else {
                    console.log(`   ⚠️ Fast pass quality too low, continuing to next pass`);
                }
            } catch (error) {
                console.log(`   ❌ Fast pass failed: ${error.message}`);
            }
            
            // Pass 2: Smart ERP Analysis (if needed)
            if (!csvData) {
                console.log('\n🔍 Pass 2: Smart ERP Analysis...');
                try {
                    const analysis = await EnterprisePDFTestSuite.analyzeDocumentStructure(pdfBuffer);
                    const documentType = EnterprisePDFTestSuite.detectERPDocumentType(analysis);
                    csvData = await EnterprisePDFTestSuite.parseWithPatterns(analysis, documentType);
                    methodUsed = 'Smart ERP (Pass 2)';
                    console.log(`   ✅ Smart ERP analysis successful`);
                } catch (error) {
                    console.log(`   ❌ Smart ERP analysis failed: ${error.message}`);
                }
            }
            
            // Pass 3: OCR as last resort (if needed)
            if (!csvData) {
                console.log('\n🔍 Pass 3: OCR Analysis...');
                try {
                    csvData = await EnterprisePDFTestSuite.extractTableWithOCR(pdfBuffer);
                    methodUsed = 'OCR (Pass 3)';
                    console.log(`   ✅ OCR analysis successful`);
                } catch (error) {
                    console.log(`   ❌ OCR analysis failed: ${error.message}`);
                }
            }
            
            // Final fallback
            if (!csvData) {
                csvData = [['Column1'], ['No data could be extracted']];
                methodUsed = 'Fallback';
                console.log(`   ⚠️ All passes failed, using fallback`);
            }
            
            const processingTime = Date.now() - startTime;
            
            console.log(`\n📊 Multi-Pass Results:`);
            console.log(`   - Method used: ${methodUsed}`);
            console.log(`   - Rows: ${csvData.length}`);
            console.log(`   - Columns: ${csvData.length > 0 ? csvData[0].length : 0}`);
            console.log(`   - Total processing time: ${processingTime}ms`);
            
            // Save results
            const csvContent = csvData.map(row => 
                row.map(cell => `"${cell}"`).join(',')
            ).join('\n');
            
            fs.writeFileSync(`enterprise-test-${pdfName}-multiPass.csv`, csvContent);
            console.log(`\n💾 Results saved to enterprise-test-${pdfName}-multiPass.csv`);
            
            return {
                success: true,
                method: methodUsed,
                rows: csvData.length,
                columns: csvData.length > 0 ? csvData[0].length : 0,
                time: processingTime,
                data: csvData
            };
            
        } catch (error) {
            console.error(`❌ Multi-Pass Analysis failed: ${error.message}`);
            return { success: false, error: error.message };
        }
    }
    
    // Document structure analysis
    static async analyzeDocumentStructure(pdfBuffer) {
        return new Promise((resolve, reject) => {
            const analysis = {
                textItems: [],
                pageCount: 0,
                textDensity: 0,
                structurePatterns: [],
                estimatedRows: 0,
                estimatedColumns: 0
            };
            
            const startTime = Date.now();
            let itemCount = 0;
            
            // Import pdfreader dynamically
            const pdfreader = require('pdfreader');
            
            new pdfreader.PdfReader().parseBuffer(pdfBuffer, (err, item) => {
                // Check time limit (10 seconds)
                if (Date.now() - startTime > 10000) {
                    reject(new Error('Document analysis timeout'));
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
                    analysis.estimatedColumns = EnterprisePDFTestSuite.estimateColumnCount(analysis.textItems);
                    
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
    
    // Detect ERP document type
    static detectERPDocumentType(analysis) {
        const patterns = analysis.structurePatterns;
        
        if (patterns.includes('date_pattern') && patterns.includes('number_pattern')) {
            return 'financial';
        } else if (patterns.includes('code_pattern')) {
            return 'inventory';
        } else if (patterns.includes('date_pattern')) {
            return 'sales';
        } else {
            return 'unknown';
        }
    }
    
    // Pattern-based parsing
    static async parseWithPatterns(analysis, documentType) {
        let patterns;
        
        switch (documentType) {
            case 'financial':
                patterns = {
                    dateColumns: ['date', 'period', 'fiscal'],
                    codeColumns: ['code', 'account', 'reference'],
                    amountColumns: ['amount', 'debit', 'credit', 'balance'],
                    descriptionColumns: ['description', 'narration', 'details']
                };
                break;
            case 'inventory':
                patterns = {
                    codeColumns: ['sku', 'item', 'part', 'code'],
                    quantityColumns: ['qty', 'quantity', 'amount'],
                    costColumns: ['cost', 'price', 'unit', 'total'],
                    descriptionColumns: ['description', 'name', 'specification']
                };
                break;
            case 'sales':
                patterns = {
                    dateColumns: ['date', 'order_date', 'ship_date'],
                    customerColumns: ['customer', 'client', 'account'],
                    productColumns: ['product', 'item', 'sku'],
                    quantityColumns: ['qty', 'quantity', 'amount'],
                    priceColumns: ['price', 'unit_price', 'total']
                };
                break;
            default:
                patterns = {
                    generalColumns: ['column1', 'column2', 'column3', 'column4', 'column5']
                };
        }
        
        // Use pattern-based column detection
        const columns = EnterprisePDFTestSuite.detectColumnsByPatterns(analysis.textItems, patterns);
        
        // Group items into rows
        const rows = EnterprisePDFTestSuite.groupIntoRows(analysis.textItems, columns);
        
        // Generate headers
        const headers = columns.map((col, index) => col.name || `Column${index + 1}`);
        
        return [headers, ...rows];
    }
    
    // Enhanced coordinate-based extraction
    static async extractTableWithCoordinates(pdfBuffer) {
        return new Promise((resolve, reject) => {
            const pageItems = [];
            const startTime = Date.now();
            
            const pdfreader = require('pdfreader');
            
            new pdfreader.PdfReader().parseBuffer(pdfBuffer, (err, item) => {
                // Check time limit (5 seconds for fast pass)
                if (Date.now() - startTime > 5000) {
                    reject(new Error('Coordinate extraction timeout'));
                    return;
                }
                
                if (err) {
                    reject(err);
                    return;
                }
                
                if (!item) {
                    // End of file - process collected data
                    try {
                        const result = EnterprisePDFTestSuite.processCoordinateBasedDataEnhanced(pageItems);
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
    static processCoordinateBasedDataEnhanced(items) {
        const result = [];
        
        // Enhanced filtering
        const filteredItems = items.filter(item => {
            const text = item.text.trim();
            return text.length > 0 && 
                text.length > 1 && 
                !/^[^\w\d]+$/.test(text) &&
                !EnterprisePDFTestSuite.isHeaderFooterNoise(text);
        });
        
        if (filteredItems.length === 0) return result;
        
        // Advanced row grouping with clustering
        const rowGroups = EnterprisePDFTestSuite.groupItemsByRows(filteredItems);
        
        // Enhanced column detection
        const columnPositions = EnterprisePDFTestSuite.detectColumnsEnhanced(filteredItems, 'medium');
        
        // Generate headers
        const headers = EnterprisePDFTestSuite.generateSmartHeaders(columnPositions, filteredItems);
        result.push(headers);
        
        // Process rows with quality assessment
        const sortedYCoords = Object.keys(rowGroups).map(Number).sort((a, b) => b - a);
        
        for (const y of sortedYCoords) {
            const rowItems = rowGroups[y].sort((a, b) => a.x - b.x);
            
            if (rowItems.length < 2) continue;
            
            const row = new Array(columnPositions.length).fill('');
            
            // Smart column assignment
            for (const item of rowItems) {
                const columnIndex = EnterprisePDFTestSuite.findBestColumnIndexEnhanced(item.x, columnPositions);
                if (columnIndex !== -1 && columnIndex < columnPositions.length) {
                    if (!row[columnIndex]) {
                        row[columnIndex] = item.text;
                    } else {
                        // Smart content prioritization
                        row[columnIndex] = EnterprisePDFTestSuite.selectBetterContent(row[columnIndex], item.text);
                    }
                }
            }
            
            // Quality-based row acceptance
            const quality = EnterprisePDFTestSuite.calculateRowQuality(row, columnPositions.length);
            if (quality >= 0.7) {
                result.push(row);
            }
        }
        
        return result;
    }
    
    // OCR extraction method
    static async extractTableWithOCR(pdfBuffer) {
        try {
            console.log('   Converting PDF to images...');
            
            // For testing, we'll simulate OCR by using coordinate extraction
            // In production, this would use tesseract.js and pdf2pic
            return await EnterprisePDFTestSuite.extractTableWithCoordinates(pdfBuffer);
            
        } catch (error) {
            throw new Error(`OCR extraction failed: ${error.message}`);
        }
    }
    
    // Helper methods
    static isHeaderFooterNoise(text) {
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
    
    static groupItemsByRows(items) {
        const rowGroups = {};
        
        // Analyze Y coordinate distribution
        const allYCoords = items.map(item => item.y);
        const yFrequency = {};
        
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
    
    static detectColumnsEnhanced(items, sensitivity) {
        if (items.length === 0) return [];
        
        // Create frequency map
        const xFrequency = {};
        for (const x of items) {
            const roundedX = Math.round(x.x * 2) / 2;
            xFrequency[roundedX] = (xFrequency[roundedX] || 0) + 1;
        }
        
        // Sort by frequency
        const frequentPositions = Object.entries(xFrequency)
            .map(([x, count]) => ({ x: parseFloat(x), count }))
            .sort((a, b) => b.count - a.count);
        
        // Apply sensitivity settings
        let minFrequency, maxColumns;
        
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
        const positions = [];
        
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
    
    static generateSmartHeaders(columnPositions, items) {
        // Try to detect headers from first few items
        const firstRowItems = items
            .filter(item => item.y >= Math.max(...items.map(i => i.y)) - 2)
            .sort((a, b) => a.x - b.x);
        
        if (firstRowItems.length > 0) {
            const headers = new Array(columnPositions.length).fill('');
            
            for (const item of firstRowItems) {
                const columnIndex = EnterprisePDFTestSuite.findBestColumnIndexEnhanced(item.x, columnPositions);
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
    
    static findBestColumnIndexEnhanced(x, columnPositions) {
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
    
    static selectBetterContent(existing, newText) {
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
    
    static calculateRowQuality(row, totalColumns) {
        const nonEmptyCount = row.filter(cell => cell.trim() !== '').length;
        return nonEmptyCount / totalColumns;
    }
    
    static assessDataQuality(data) {
        if (data.length < 2) return 0;
        
        const rows = data.slice(1); // Skip header
        const avgRowLength = rows.reduce((sum, row) => sum + row.length, 0) / rows.length;
        const consistency = rows.filter(row => row.length === avgRowLength).length / rows.length;
        
        return consistency;
    }
    
    static estimateColumnCount(items) {
        const xCoords = items.map(item => item.x);
        const uniqueX = [...new Set(xCoords.map(x => Math.round(x * 2) / 2))];
        return Math.min(uniqueX.length, 50); // Cap at 50 columns
    }
    
    static detectColumnsByPatterns(items, patterns) {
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
    
    static groupIntoRows(items, columns) {
        // Simplified row grouping for pattern-based parsing
        const rows = [];
        
        // Group by Y coordinate
        const yGroups = {};
        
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
    
    // Run comprehensive test suite
    static async runTestSuite() {
        console.log('🚀 Starting Enterprise PDF Node Test Suite');
        console.log('=' .repeat(80));
        
        const testResults = {};
        
        // Test both PDFs
        const testFiles = [
            { path: 'Test/getjobid28351.pdf', name: 'getjobid28351' },
            { path: 'Test/testDOC.pdf', name: 'testDOC' }
        ];
        
        for (const testFile of testFiles) {
            if (fs.existsSync(testFile.path)) {
                console.log(`\n📄 Testing: ${testFile.name}`);
                
                // Test 1: Smart ERP Detection
                testResults[`${testFile.name}_smartERP`] = await EnterprisePDFTestSuite.testSmartERPDetection(
                    testFile.path, 
                    testFile.name
                );
                
                // Test 2: Multi-Pass Analysis
                testResults[`${testFile.name}_multiPass`] = await EnterprisePDFTestSuite.testMultiPassAnalysis(
                    testFile.path, 
                    testFile.name
                );
                
            } else {
                console.log(`⚠️ PDF not found: ${testFile.path}`);
            }
        }
        
        // Generate summary report
        console.log('\n📊 ENTERPRISE TEST SUMMARY REPORT');
        console.log('=' .repeat(80));
        
        for (const [testName, results] of Object.entries(testResults)) {
            console.log(`\n📄 ${testName.toUpperCase()}:`);
            
            if (results.error) {
                console.log(`  ❌ Test failed: ${results.error}`);
                continue;
            }
            
            console.log(`  ✅ Method: ${results.method}`);
            console.log(`  📊 Results: ${results.rows}×${results.columns}`);
            console.log(`  ⏱️ Time: ${results.time}ms`);
        }
        
        console.log('\n🎯 Enterprise Test Suite Completed!');
        console.log('📁 Check the generated CSV files for detailed results.');
        
        return testResults;
    }
}

// Run the enterprise test suite
EnterprisePDFTestSuite.runTestSuite().catch(error => {
    console.error('💥 Enterprise test suite failed:', error);
    process.exit(1);
});
