// Test current PDF extraction methods on test files
const fs = require('fs');
const path = require('path');

// Import the current extraction methods from the compiled node
const { PdfToCsv } = require('./dist/nodes/PdfToCsv/PdfToCsv.node.js');

console.log('🧪 Testing Current PDF Extraction Methods...\n');

const testFiles = [
    { path: '/mnt/c/users/jie/desktop/PDFtoCSV/Test/getjobid28351.pdf', name: 'Chinese Sales Report' },
    { path: '/mnt/c/users/jie/desktop/PDFtoCSV/Test/testDOC.pdf', name: 'Test Document' }
];

async function testExtractionMethod(filePath, fileName, method) {
    console.log(`\n📄 Testing ${method} extraction on: ${fileName}`);
    console.log('=' .repeat(60));
    
    try {
        const pdfBuffer = fs.readFileSync(filePath);
        console.log(`File size: ${pdfBuffer.length} bytes`);
        
        const startTime = Date.now();
        let result;
        
        if (method === 'coordinate') {
            result = await PdfToCsv.extractTableWithCoordinates(pdfBuffer);
        } else if (method === 'ocr') {
            result = await PdfToCsv.extractTableWithOCR(pdfBuffer);
        }
        
        const extractionTime = Date.now() - startTime;
        
        console.log(`⏱️  Extraction time: ${extractionTime}ms`);
        console.log(`📊 Result dimensions: ${result.length} rows × ${result[0]?.length || 0} columns`);
        
        if (result.length === 0) {
            console.log('❌ No data extracted!');
            return { success: false, rows: 0, cols: 0, time: extractionTime };
        }
        
        console.log(`\n📝 Sample extracted data (first 5 rows):`);
        result.slice(0, 5).forEach((row, idx) => {
            const displayRow = row.map(cell => 
                typeof cell === 'string' && cell.length > 20 
                    ? cell.substring(0, 17) + '...' 
                    : cell || ''
            );
            console.log(`  Row ${idx + 1}: [${displayRow.join(' | ')}]`);
        });
        
        // Analyze data quality
        const nonEmptyRows = result.filter(row => 
            row.some(cell => cell && cell.toString().trim() !== '')
        ).length;
        
        const avgCellsPerRow = result.reduce((sum, row) => {
            return sum + row.filter(cell => cell && cell.toString().trim() !== '').length;
        }, 0) / result.length;
        
        console.log(`\n📊 Data Quality Analysis:`);
        console.log(`- Non-empty rows: ${nonEmptyRows} / ${result.length} (${((nonEmptyRows/result.length)*100).toFixed(1)}%)`);
        console.log(`- Average filled cells per row: ${avgCellsPerRow.toFixed(1)}`);
        console.log(`- Data density: ${((avgCellsPerRow / (result[0]?.length || 1)) * 100).toFixed(1)}%`);
        
        return { 
            success: true, 
            rows: result.length, 
            cols: result[0]?.length || 0, 
            nonEmptyRows,
            avgCellsPerRow,
            time: extractionTime,
            sampleData: result.slice(0, 3)
        };
        
    } catch (error) {
        console.log(`❌ Extraction failed: ${error.message}`);
        return { success: false, error: error.message, time: 0 };
    }
}

async function runTests() {
    const results = {};
    
    for (const testFile of testFiles) {
        if (!fs.existsSync(testFile.path)) {
            console.log(`❌ File not found: ${testFile.path}`);
            continue;
        }
        
        results[testFile.name] = {};
        
        // Test coordinate-based extraction
        console.log(`\n🎯 Testing ${testFile.name}...`);
        results[testFile.name].coordinate = await testExtractionMethod(
            testFile.path, testFile.name, 'coordinate'
        );
        
        // Test OCR extraction (only if coordinate fails or produces poor results)
        const coordResult = results[testFile.name].coordinate;
        if (!coordResult.success || coordResult.rows < 2 || coordResult.avgCellsPerRow < 2) {
            console.log(`\n🔍 Coordinate extraction poor/failed, trying OCR...`);
            results[testFile.name].ocr = await testExtractionMethod(
                testFile.path, testFile.name, 'ocr'
            );
        }
    }
    
    console.log('\n' + '='.repeat(80));
    console.log('📋 EXTRACTION SUMMARY');
    console.log('='.repeat(80));
    
    for (const [fileName, methods] of Object.entries(results)) {
        console.log(`\n📄 ${fileName}:`);
        
        if (methods.coordinate) {
            const coord = methods.coordinate;
            console.log(`  🎯 Coordinate: ${coord.success ? '✅' : '❌'} ` +
                       `(${coord.rows}×${coord.cols}, ${coord.time}ms)`);
            if (coord.success && coord.avgCellsPerRow) {
                console.log(`     Data quality: ${coord.avgCellsPerRow.toFixed(1)} avg cells/row`);
            }
        }
        
        if (methods.ocr) {
            const ocr = methods.ocr;
            console.log(`  🔍 OCR: ${ocr.success ? '✅' : '❌'} ` +
                       `(${ocr.rows}×${ocr.cols}, ${ocr.time}ms)`);
            if (ocr.success && ocr.avgCellsPerRow) {
                console.log(`     Data quality: ${ocr.avgCellsPerRow.toFixed(1)} avg cells/row`);
            }
        }
    }
    
    console.log('\n🔧 Recommended improvements based on test results:');
    
    // Generate improvement recommendations
    for (const [fileName, methods] of Object.entries(results)) {
        if (methods.coordinate && !methods.coordinate.success) {
            console.log(`- ${fileName}: Coordinate extraction failed - need better text grouping`);
        } else if (methods.coordinate && methods.coordinate.avgCellsPerRow < 2) {
            console.log(`- ${fileName}: Low data density - improve column detection`);
        } else if (methods.coordinate && methods.coordinate.rows < 5) {
            console.log(`- ${fileName}: Few rows extracted - improve row detection`);
        }
    }
}

runTests().catch(console.error);